import {el,btn,state} from './common.js?v=5';
import {fontOptions,fontLabels,styleText} from './preferences.js?v=5';
const fontKey=value=>{let v=String(value||'').replace(/["']/g,'').split(',')[0].trim().toLowerCase();return Object.keys(fontOptions).find(k=>fontOptions[k].replace(/["']/g,'').split(',')[0].trim().toLowerCase()===v)||'system'};
const sizes=[12,14,16,18,24,32,36];
function hexColor(s){if(/^#[0-9a-f]{6}$/i.test(s))return s;const m=String(s).match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);return m?'#'+m.slice(1).map(x=>Number(x).toString(16).padStart(2,'0')).join(''):null}
export function richEditor(initial='',format=[]){
 const canColor=state.staff===true;
 const area=el('div',{class:'rich-area',contenteditable:'true',role:'textbox','aria-multiline':'true','aria-label':'Текст поста',spellcheck:'true','data-placeholder':'Напиши историю, добавь @ник или #тег…'});
 if(format?.length&&format.map(x=>x.text).join('')===initial){for(const r of format)area.append(styleText(el('span',{},r.text),canColor?r.style:{...r.style,color:undefined}))}else area.textContent=initial;
 let saved=null;const saveSelection=()=>{const sel=getSelection();if(sel?.rangeCount&&area.contains(sel.anchorNode)&&area.contains(sel.focusNode))saved=sel.getRangeAt(0).cloneRange()};
 area.addEventListener('mouseup',saveSelection);area.addEventListener('keyup',saveSelection);area.addEventListener('input',saveSelection);
 area.addEventListener('pointerup',saveSelection);area.addEventListener('blur',saveSelection);
 function command(name,value=null){area.focus();if(saved){const sel=getSelection();sel.removeAllRanges();sel.addRange(saved)}document.execCommand(name,false,value);saveSelection()}
 const tool=(name,label,cmd)=>{const b=btn(name,()=>command(cmd),'ghost',true);b.title=label;b.onmousedown=e=>e.preventDefault();return b};
 const fonts=el('select',{title:'Шрифт','aria-label':'Шрифт'},...Object.entries(fontLabels).map(([v,n])=>el('option',{value:v},n)));fonts.value='system';fonts.onchange=()=>command('fontName',fontOptions[fonts.value].split(',')[0].replace(/"/g,''));
 const size=el('select',{title:'Размер текста','aria-label':'Размер текста'},...sizes.map((v,i)=>el('option',{value:i+1},v+' px')));size.value='2';size.onchange=()=>command('fontSize',size.value);
 const color=el('input',{type:'color',title:'Цвет текста','aria-label':'Цвет текста',value:'#e81961'});color.onchange=()=>command('foreColor',color.value);
 area.onpaste=e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain').slice(0,10000))};
 area.ondrop=e=>e.preventDefault();
 function serialize(){const runs=[];const add=(text,style)=>{if(!text)return;const last=runs.at(-1),key=JSON.stringify(style);if(last&&JSON.stringify(last.style)===key)last.text+=text;else runs.push({text,style})};
  function visit(node,inherit){if(node.nodeType===3){add(node.nodeValue,inherit);return}if(node.nodeType!==1)return;const tag=node.tagName,st={...inherit};if(tag==='BR'){add('\n',st);return}if(tag==='B'||tag==='STRONG'||Number(node.style.fontWeight)>=600||node.style.fontWeight==='bold')st.bold=true;if(tag==='I'||tag==='EM'||node.style.fontStyle==='italic')st.italic=true;if(tag==='U'||node.style.textDecoration.includes('underline'))st.underline=true;
   const face=node.getAttribute('face')||node.style.fontFamily;if(face)st.font=fontKey(face);const px=parseFloat(node.style.fontSize);if(px>=12&&px<=36)st.size=px;const fs=Number(node.getAttribute('size'));if(fs>=1&&fs<=7)st.size=sizes[fs-1];const c=hexColor(node.getAttribute('color')||node.style.color);if(c&&canColor)st.color=c;
   if(['DIV','P'].includes(tag)&&runs.length&&!runs.at(-1).text.endsWith('\n'))add('\n',inherit);for(const child of node.childNodes)visit(child,st);
  }for(const child of area.childNodes)visit(child,{});const raw=runs.splice(0);for(const r of raw){const rx=/\*\*\*([^*\n]+)\*\*\*|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*/g;let index=0;for(const m of r.text.matchAll(rx)){add(r.text.slice(index,m.index),r.style);add(m[1]||m[2]||m[3]||m[4],{...r.style,...(m[1]?{bold:true,italic:true}:m[2]?{bold:true}:m[3]?{underline:true}:{italic:true})});index=m.index+m[0].length}add(r.text.slice(index),r.style)}while(runs.length){runs[0].text=runs[0].text.trimStart();if(runs[0].text)break;runs.shift()}while(runs.length){runs.at(-1).text=runs.at(-1).text.trimEnd();if(runs.at(-1).text)break;runs.pop()}const text=runs.map(r=>r.text).join('');if(text.length>10000)throw Error('Текст не длиннее 10000 символов');if(runs.length>500)throw Error('Слишком много фрагментов форматирования');return {text,runs}}
 const toolbar=el('div',{class:'rich-toolbar'},fonts,size,tool('B','Жирный','bold'),tool('I','Курсив','italic'),tool('U','Подчёркнутый','underline'),canColor?color:null,tool('Tx','Очистить оформление','removeFormat'));
 return {row:el('div',{class:'field'},'Текст поста',el('div',{class:'rich-editor'},toolbar,area,el('div',{class:'rich-help'},'Выдели фрагмент или используй **жирный**, *курсив*, __подчёркнутый__ и ***жирный курсив***.'))),input:{get value(){return serialize().text}},runs:()=>serialize().runs};
}
export function formattedPost(post,renderText){const p=el('div',{class:'formatted-post'});if(post.formatting?.length&&post.formatting.map(x=>x.text).join('')===post.body){for(const r of post.formatting)p.append(styleText(el('span',{},renderText(r.text)),r.style))}else p.append(renderText(post.body));return p}
