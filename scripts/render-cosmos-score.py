"""Generate seven original SandPex compositions. Requires NumPy, SciPy and ffmpeg."""
import numpy as np
from scipy import signal
from pathlib import Path
import subprocess
SR=32000
TAU=2*np.pi
OUT=Path(__file__).resolve().parents[1]/'assets'
def hz(m): return 440*2**((m-69)/12)
def smooth(t):return t*t*(3-2*t)
def fade(t,a,r,d):
    return smooth(np.clip(t/max(a,.001),0,1))*smooth(np.clip((d-t)/max(r,.001),0,1))
class Piece:
 def __init__(self,id,dur,seed):
  self.id=id; self.dur=dur;self.rng=np.random.default_rng(seed)
  self.mix=np.zeros((round(dur*SR),2),np.float32)
  self.wet=np.zeros_like(self.mix)
 def event(self,start,dur,midi,amp,voice,pan=0):
  if start>=self.dur or start<0 or dur<=0:return
  i=int(start*SR);n=min(round(dur*SR),len(self.mix)-i)
  if n<20:return
  t=np.arange(n,dtype=np.float64)/SR;f=hz(midi);ph=self.rng.uniform(0,TAU);v=TAU*f*t
  # Slow, velvety onset and release on every instrument. Nothing clicks or strikes.
  if voice=='felt':
   env=fade(t,min(.18,dur*.08),min(1.6,dur*.34),dur)*np.exp(-t/(3.7+max(0,74-midi)*.035))
   s=.67*np.sin(v)+.20*np.sin(2.0021*v+.55)*np.exp(-t*.33)+.075*np.sin(3.008*v+1.1)*np.exp(-t*.67)+.021*np.sin(4.015*v)*np.exp(-t*1.1)
   s+=.065*np.sin(v*1.0008+.24)*np.exp(-t*.2)
   wet=.76
  elif voice=='glow':
   env=fade(t,min(1.1,dur*.32),min(2.1,dur*.43),dur)
   breath=.82+.18*np.sin(TAU*.13*t+ph)**2
   s=(.79*np.sin(v+ph)+.14*np.sin(2*v+ph*.7)+.035*np.sin(3*v-ph))*breath
   wet=.87
  elif voice=='legato':
   env=fade(t,min(.85,dur*.28),min(2.25,dur*.43),dur)
   vibrato=.075*np.sin(TAU*2.7*t+ph)*(1-np.exp(-t))
   s=.72*np.sin(v+vibrato+ph)+.17*np.sin(v*1.0016-ph*.6)+.13*np.sin(2*v+vibrato)+.032*np.sin(3*v)
   wet=.76
  elif voice=='bass':
   env=fade(t,min(3.2,dur*.35),min(4.2,dur*.37),dur)
   s=.8*np.sin(v+ph)+.12*np.sin(2*v+.5)+.028*np.sin(v*3)
   s*=.92+.08*np.sin(TAU*.061*t+ph)
   wet=.24
  elif voice=='strings':
   env=fade(t,min(3.4,dur*.39),min(4.8,dur*.43),dur)
   vibrato=.085*np.sin(TAU*3.1*t+ph)*(1-np.exp(-t))
   s=(.53*np.sin(v+vibrato+ph)+.19*np.sin(v*1.0017+ph/2)+.18*np.sin(v*.9987-ph/2)+.14*np.sin(2*v+vibrato)+.055*np.sin(3*v+ph*.5)+.016*np.sin(4*v+ph))
   s*=.82+.18*np.sin(TAU*.056*t+ph)**2
   wet=.75
  elif voice=='choir':
   env=fade(t,min(4.6,dur*.42),min(5.1,dur*.43),dur)
   s=.55*np.sin(v+ph)+.22*np.sin(2*v+ph/2+.11*np.sin(TAU*.17*t))+.075*np.sin(3*v+ph)+.018*np.sin(4*v+ph/3)
   s*=.88+.12*np.sin(TAU*.077*t+ph)
   wet=.89
  else:
   env=fade(t,min(3.5,dur*.40),min(4.6,dur*.43),dur)
   s=.59*np.sin(v+ph)+.20*np.sin(v*1.0017+ph*.7)+.17*np.sin(v*.9988-ph*.4)+.083*np.sin(2*v+np.sin(TAU*.058*t+ph)*.12)+.024*np.sin(3*v+ph*2)
   s*=.85+.15*np.sin(TAU*.063*t+ph)**2
   wet=.81
  l=np.sqrt((1-pan)*.5);r=np.sqrt((1+pan)*.5);a=(s*env*amp).astype(np.float32)
  self.mix[i:i+n,0]+=a*l;self.mix[i:i+n,1]+=a*r
  self.wet[i:i+n,0]+=a*l*wet;self.wet[i:i+n,1]+=a*r*wet
 def chord(self,start,dur,notes,amp,voice='pad'):
  for j,m in enumerate(notes):
   self.event(start+j*.045,dur-j*.045,m,amp,voice,(-1)**j*(.15+.09*(j%3)))
 def finish(self):
  # Diffuse stereo tail with a deterministic, band-limited room impulse.
  rt=5.2;tt=np.arange(int(rt*SR))/SR
  for k in range(2):
   ir=self.rng.normal(0,1,len(tt)).astype(np.float32)
   ir=signal.sosfilt(signal.butter(2,[115,1800],btype='bandpass',fs=SR,output='sos'),ir).astype(np.float32)
   ir*=np.exp(-tt*1.35)*(1-np.exp(-tt*10));ir/=np.sqrt(np.sum(ir**2))+1e-10
   reverb=signal.fftconvolve(self.wet[:,k],ir,mode='full')[:len(self.mix)]
   self.mix[:,k]+=reverb*.63
   for delay,vol in ((.23,.055),(.47,.043),(.78,.027)):
    shift=int((delay+k*.016)*SR);self.mix[shift:,k]+=self.wet[:-shift,1-k]*vol
  del self.wet
  t=np.arange(len(self.mix))/SR
  env=smooth(np.clip(t/3.5,0,1))*smooth(np.clip((self.dur-t)/5,0,1))
  self.mix*=env[:,None]
  # Warm mix: remove inaudible rumble and soften the high-frequency edge.
  sos=signal.butter(2,[32,2300],btype='bandpass',fs=SR,output='sos')
  for k in range(2):self.mix[:,k]=signal.sosfilt(sos,self.mix[:,k])
  # Gentle, consistent loudness with lots of headroom and no hard compression.
  rms=np.sqrt(np.mean(self.mix**2));peak=np.max(np.abs(self.mix))
  gain=min(.064/max(rms,1e-5),.30/max(peak,1e-5))
  self.mix*=gain
  subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','48k',str(OUT/f'cosmos-{self.id}.mp3')],input=self.mix.astype('<f4').tobytes(),check=True)
  print(self.id,self.dur,'seconds; RMS',round(float(np.sqrt(np.mean(self.mix**2))),4),'peak',round(float(np.max(np.abs(self.mix))),4),flush=True)

# Each harmonic/melodic sequence is authored for this project; none uses a reference melody.
def render(id,bar,progression,style,seed):
 dur=bar*len(progression)+5.0;p=Piece(id,dur,seed)
 for i,(bass,chord,motif) in enumerate(progression):
  st=bar*i;phase=i/max(1,len(progression)-1);lift=np.sin(np.pi*phase)**.7;first=i==0;last=i==len(progression)-1
  # Long, overlapping harmonies drift across one another like a slow stellar voyage.
  # Each arrangement differs in texture, but all seven remain gentle and rhythm-free.
  start=max(0,st-.9);length=bar+3.8
  p.event(start,length,bass,.048+.009*lift,'bass')
  # Keep the lead in a comfortable register rather than bright, high chimes.
  melody=[m-12 if m>76 else m for m in motif]
  if style=='dawn':
   p.chord(start,length,chord,.037+.01*lift,'strings')
   if i>0:p.chord(st+bar*.22,bar*.92,chord[1:],.011,'choir')
   for j,m in enumerate(melody[:3]):p.event(st+.85+j*bar*.27,5.6,m,.066,'felt',-.18+.14*(j%3))
  elif style=='blue':
   p.chord(start,length,chord,.041,'choir')
   p.chord(st+.7,bar+1.4,chord[1:],.015,'pad')
   for j,m in enumerate(melody[:3]):p.event(st+bar*(.11+.28*j),5.4,m,.036,'glow',(-1)**j*.32)
   if i in (2,4):p.event(st+bar*.44,4.7,chord[1],.031,'felt',-.2)
  elif style=='flow':
   p.chord(start,length,chord,.036,'pad')
   if i>=2:p.chord(st+bar*.18,bar+.9,chord[1:],.014+.008*lift,'strings')
   seq=[melody[j] for j in (0,2,3) if j<len(melody)]
   for j,m in enumerate(seq):p.event(st+.8+j*bar*.28,4.9,m,.044,'legato',(-1)**j*.25)
  elif style=='pulse':
   # Slow, organic swells instead of rhythmic bass hits or percussion.
   p.chord(start,length,chord,.042,'pad')
   p.chord(st+bar*.22,bar+1.1,chord[1:],.018+.009*lift,'choir')
   for j,m in enumerate(melody[:2]):p.event(st+bar*(.17+.42*j),5.4,m,.042,'felt',.18*(-1)**j)
   if i in (3,5):p.event(st+bar*.50,5.3,chord[-1],.027,'glow',-.31)
  elif style=='giants':
   p.chord(start,length,chord,.038+.015*lift,'strings')
   p.chord(st+bar*.15,bar+1.5,chord[1:],.016+.009*lift,'choir')
   for j,m in enumerate(melody[:3]):p.event(st+.8+j*bar*.29,6.0,m,.039+.006*lift,'legato',-.25+.20*(j%3))
  elif style=='dark':
   # A contemplative, intimate twilight - never a dramatic or menacing cue.
   p.chord(start,length,chord,.039,'choir');p.chord(st+1,bar+1.0,chord[1:],.014,'pad')
   for j,m in enumerate(melody[:2]):p.event(st+.95+j*bar*.43,5.4,m,.05,'felt',(-1)**j*.15)
   if i in (2,4,5):p.event(st+bar*.36,5.8,chord[-1],.024,'glow',.35)
  elif style=='float':
   p.chord(start,length,chord,.037,'pad');p.chord(st+1,bar+1.6,chord[1:],.015+.01*lift,'choir')
   for j,m in enumerate(melody[:3]):p.event(st+.85+j*bar*.27,6.5,m,.06,'felt',.15*(-1)**j)
   if 1<i<len(progression)-1:p.event(st+bar*.55,6.8,chord[-1],.024,'glow',.32)
 p.finish()
# bass, chord voicing, foreground motif (MIDI pitches)
render('first-light',9,[
(42,[54,57,61,64],[73,69,76,71]),(38,[54,57,61,64],[69,66,73]),(45,[57,61,64,71],[76,73,71,69]),(40,[56,59,64,66],[68,71,73]),(42,[54,57,61,68],[73,76,81,78]),(47,[54,59,62,69],[74,71,69]),(38,[54,57,61,66],[73,69,66,71]),(40,[56,59,64,69],[76,73,71]),(42,[54,57,61,64],[69,73,66])],'dawn',104)
render('blue-world',8,[
(50,[54,57,61,64],[78,73,81]),(45,[57,61,64,71],[76,73,71]),(47,[54,59,62,69],[74,78,83]),(43,[55,59,62,66],[78,74,71]),(50,[54,57,61,69],[81,76,78,73]),(45,[57,61,64,66],[76,71,73]),(50,[54,57,61,64],[78,73])],'blue',207)
render('solar-stream',7.5,[
(40,[52,55,59,66],[64,67,71,74,76]),(43,[55,59,62,66],[67,71,74,78,79]),(38,[54,57,62,64],[66,69,74,76,78]),(45,[57,60,64,67],[69,72,76,79,81]),(36,[52,55,60,64],[64,67,72,76,79]),(43,[55,59,62,69],[67,71,74,79,81]),(38,[54,57,62,66],[66,69,74,78,81]),(40,[52,55,59,66],[64,67,71,76,78]),(40,[52,55,59,64],[64,67,71,74,76])],'flow',312)
render('star-pulse',6.5,[
(36,[48,55,60,62],[67,74,72]),(39,[51,58,62,65],[70,77,74]),(43,[55,62,65,69],[74,77,81]),(34,[46,53,58,60],[65,72,70]),(36,[48,55,60,67],[72,79,74,76]),(39,[51,58,63,67],[75,70,72]),(43,[55,62,65,69],[77,74,69]),(36,[48,55,60,62],[72,67,64])],'pulse',416)
render('nebula-giants',10,[
(36,[48,55,60,64],[72,67,69]),(33,[48,52,57,64],[69,72,76]),(41,[53,57,60,67],[77,72,74]),(31,[47,50,55,62],[74,71,67]),(36,[48,55,60,69],[72,76,79,81]),(38,[50,57,62,65],[77,74,81]),(41,[53,57,60,64],[76,72,77]),(43,[55,59,62,69],[79,74,71]),(36,[48,55,60,64],[72,67,64])],'giants',519)
render('far-horizon',7,[
(39,[51,54,58,63],[70,66]),(35,[47,54,59,63],[71,66]),(42,[54,57,61,64],[69,73]),(37,[49,56,61,64],[68,73]),(39,[51,54,58,65],[70,73]),(35,[47,54,59,62],[71,66]),(39,[51,54,58,63],[70,63])],'dark',620)
render('weightless',10,[
(45,[57,61,64,71],[76,73,81,78]),(42,[54,57,61,68],[73,69,76]),(38,[54,57,62,66],[78,74,69]),(40,[56,59,64,69],[76,71,73]),(45,[57,61,64,69],[81,76,73,76]),(47,[54,59,62,66],[78,74,71]),(38,[54,57,61,66],[73,78,69]),(40,[56,59,64,66],[76,73,71]),(45,[57,61,64,71],[73,76,69,81]),(45,[57,61,64,69],[76,73,69])],'float',724)
