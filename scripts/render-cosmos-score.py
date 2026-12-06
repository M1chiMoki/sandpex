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
  env=fade(t,.05,.22,dur)
  if voice=='piano':
   env=(1-np.exp(-t*45))*np.exp(-t/(1.65+max(0,78-midi)*.027))*fade(t,.012,.24,dur)
   s=.68*np.sin(v)+.23*np.sin(2.004*v+.7)*np.exp(-t*.88)+.11*np.sin(3.017*v+1.4)*np.exp(-t*1.5)+.055*np.sin(4.035*v+.2)*np.exp(-t*2.7)
   s+=.06*np.sin(v*1.0019+ph)*(1-np.exp(-t*38))*np.exp(-t*.8)
   wet=.58
  elif voice=='glass':
   env=(1-np.exp(-t*12))*np.exp(-t*.66)*fade(t,.025,.5,dur)
   s=.65*np.sin(v+.35*np.sin(v*2.007)*np.exp(-t*.9))+.16*np.sin(v*2.64+.5)*np.exp(-t*1.4)+.065*np.sin(v*4.012+ph)*np.exp(-t*2)
   wet=.74
  elif voice=='arp':
   env=(1-np.exp(-t*20))*np.exp(-t*1.8)*fade(t,.024,.22,dur)
   s=.74*np.sin(v)+.14*np.sin(2*v+.15*np.sin(v*.5))+.07*np.sin(3*v+ph)
   wet=.5
  elif voice=='pulse':
   env=fade(t,.085,.38,dur)*np.exp(-t*.83)
   s=.84*np.sin(v)+.14*np.sin(2*v+.2)+.04*np.sin(3*v)
   wet=.24
  elif voice=='bass':
   env=fade(t,min(1.7,dur*.32),min(2.4,dur*.31),dur)
   s=.8*np.sin(v+ph)+.14*np.sin(2*v+.5)+.045*np.sin(v*3)
   s*=.88+.12*np.sin(TAU*.18*t+ph)
   wet=.27
  elif voice=='strings':
   env=fade(t,min(2.3,dur*.3),min(2.9,dur*.4),dur)
   vibrato=.14*np.sin(TAU*4.15*t+ph)*(1-np.exp(-t))
   s=(.62*np.sin(v+vibrato+ph)+.2*np.sin(v*1.002+ph/2)+.14*np.sin(v*.9987-ph/2)+.13*np.sin(2*v+vibrato)+.055*np.sin(3*v+ph*.5)+.025*np.sin(4*v+ph))
   s*=.78+.22*np.sin(TAU*.095*t+ph)**2
   wet=.58
  elif voice=='choir':
   env=fade(t,min(3.6,dur*.38),min(4,dur*.4),dur)
   s=.55*np.sin(v+ph)+.24*np.sin(2*v+ph/2+.24*np.sin(TAU*.29*t))+ .11*np.sin(3*v+ph)+.046*np.sin(4*v+ph/3)
   s*=.8+.2*np.sin(TAU*.16*t+ph)
   wet=.8
  elif voice=='snare':
   noise=self.rng.normal(0,1,n)
   filt=signal.sosfilt(signal.butter(2,[320,2400],btype='bandpass',fs=SR,output='sos'),noise)
   env=np.exp(-t*10)*fade(t,.008,.08,dur)
   s=.46*filt+.22*np.sin(TAU*145*t)*np.exp(-t*15)
   wet=.48
  else:
   env=fade(t,min(2,dur*.28),min(2.5,dur*.35),dur)
   s=.64*np.sin(v+ph)+.22*np.sin(v*1.003+ph*.7)+.095*np.sin(2*v+np.sin(TAU*.11*t+ph)*.28)+.035*np.sin(3*v+ph*2)
   s*=.78+.22*np.sin(TAU*.11*t+ph)**2
   wet=.64
  l=np.sqrt((1-pan)*.5);r=np.sqrt((1+pan)*.5);a=(s*env*amp).astype(np.float32)
  self.mix[i:i+n,0]+=a*l;self.mix[i:i+n,1]+=a*r
  self.wet[i:i+n,0]+=a*l*wet;self.wet[i:i+n,1]+=a*r*wet
 def chord(self,start,dur,notes,amp,voice='pad'):
  for j,m in enumerate(notes):
   self.event(start+j*.045,dur-j*.045,m,amp,voice,(-1)**j*(.15+.09*(j%3)))
 def finish(self):
  # Diffuse stereo tail with a deterministic, band-limited room impulse.
  rt=3.0;tt=np.arange(int(rt*SR))/SR
  for k in range(2):
   ir=self.rng.normal(0,1,len(tt)).astype(np.float32)
   ir=signal.sosfilt(signal.butter(2,[120,3400],btype='bandpass',fs=SR,output='sos'),ir).astype(np.float32)
   ir*=np.exp(-tt*2.6)*(1-np.exp(-tt*30));ir/=np.sqrt(np.sum(ir**2))+1e-10
   reverb=signal.fftconvolve(self.wet[:,k],ir,mode='full')[:len(self.mix)]
   self.mix[:,k]+=reverb*.42
   for delay,vol in ((.17,.071),(.32,.048),(.51,.033)):
    shift=int((delay+k*.016)*SR);self.mix[shift:,k]+=self.wet[:-shift,1-k]*vol
  del self.wet
  t=np.arange(len(self.mix))/SR
  env=smooth(np.clip(t/1.2,0,1))*smooth(np.clip((self.dur-t)/3.3,0,1))
  self.mix*=env[:,None]
  # Comfortable levels; preserve dynamics rather than a hard compressor.
  rms=np.sqrt(np.mean(self.mix**2));peak=np.max(np.abs(self.mix))
  gain=min(.095/max(rms,1e-5),.72/max(peak,1e-5))
  self.mix*=gain
  subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','48k',str(OUT/f'cosmos-{self.id}.mp3')],input=self.mix.astype('<f4').tobytes(),check=True)
  print(self.id,self.dur,'seconds; RMS',round(float(np.sqrt(np.mean(self.mix**2))),4),'peak',round(float(np.max(np.abs(self.mix))),4),flush=True)

# Each harmonic/melodic sequence is authored for this project; none uses a reference melody.
def render(id,bar,progression,style,seed):
 dur=bar*len(progression)+5.0;p=Piece(id,dur,seed)
 for i,(bass,chord,motif) in enumerate(progression):
  st=bar*i;phase=i/max(1,len(progression)-1);lift=np.sin(np.pi*phase)**.7;first=i==0;last=i==len(progression)-1
  if style=='dawn':
   p.event(st,bar+1.2,bass,.085,'bass')
   p.chord(st,bar+2.2,chord,.037+.018*lift,'strings')
   for j,m in enumerate(motif):p.event(st+.55+j*bar/len(motif)*.86,3.8,m,.092+.018*lift,'piano',-.22+.12*(j%4))
   if i>=3 and not last:p.event(st+bar*.66,4,chord[-1]+12,.028,'glass',.4)
  elif style=='blue':
   p.event(st,bar+1,bass,.073,'bass')
   p.chord(st,bar+1.9,chord,.047,'choir')
   for j,m in enumerate(motif):p.event(st+bar*(.11+.77*j/len(motif)),3.2,m,.055,'glass',(-1)**j*.48)
   if i>=2:p.event(st+bar*.43,3.3,chord[1]+12,.066,'piano',-.12)
   if i in (3,4,5):p.chord(st+bar*.17,bar*.7,chord[1:],.022,'strings')
  elif style=='flow':
   p.event(st,bar+1,bass,.066,'bass')
   p.chord(st,bar+1.4,chord,.032,'pad')
   step=bar/12
   for j in range(12):
    pattern=[0,2,1,3,2,1,3,0,2,4,1,3];m=motif[pattern[(j+i%3)%len(pattern)]%len(motif)]
    p.event(st+j*step+(0.055 if j%2 else 0),1.65,m,.048*(.75+.28*(j%3==0))*(.8+.2*lift),'arp',(-1)**j*(.22+.04*(j%4)))
   if i%2:p.event(st+bar*.56,3.7,chord[-1]+12,.046,'glass',.38)
  elif style=='pulse':
   p.chord(st,bar+1.5,chord,.031+.012*lift,'pad')
   for j in range(4):
    p.event(st+j*bar/4,bar/4+.2,bass+(12 if j==3 and i%2 else 0),.095,'pulse',-.02)
    if i>=1 and j in (1,3):p.event(st+j*bar/4+.18,.65,48,.045,'snare',(-1)**j*.22)
   for j,m in enumerate(motif):p.event(st+.3+j*.97,2.4,m,.058,'arp',.28*(-1)**j)
   if i>=3:p.event(st+bar*.57,3,chord[-1]+12,.045,'glass',-.43)
  elif style=='giants':
   p.event(st,bar+2,bass,.10,'bass')
   p.chord(st,bar+2.9,chord,.037+.033*lift,'strings')
   p.chord(st+bar*.17,bar*.88,chord[1:],.019+.022*lift,'choir')
   for j,m in enumerate(motif):p.event(st+.6+j*(bar*.8/len(motif)),4.6,m,.036+.034*lift,'strings',-.22+.22*(j%3))
   if i>1 and not last:p.event(st+bar*.63,4.4,chord[-1]+12,.05,'glass',.35)
  elif style=='dark':
   p.event(st,bar+1.6,bass,.092,'bass')
   p.chord(st,bar+2,chord,.034,'choir')
   for j,m in enumerate(motif):p.event(st+.9+j*bar*.32,bar*.5,m,.055,'piano',(-1)**j*.15)
   if i%2==1:p.event(st+bar*.53,3.5,bass+12,.07,'pulse')
   if i in (2,4):p.event(st+bar*.18,5,chord[-1]+12,.028,'glass',.6)
  elif style=='float':
   p.event(st,bar+1.9,bass,.07,'bass')
   p.chord(st,bar+2.5,chord,.043,'pad');p.chord(st+1,bar+1,chord[1:],.022+.02*lift,'choir')
   for j,m in enumerate(motif):p.event(st+.7+j*bar*.76/len(motif),4.8,m,.078+.018*lift,'piano',.15*(-1)**j)
   if 1<i<len(progression)-1:p.event(st+bar*.61,4.7,chord[-1]+12,.035,'glass',.36)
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
