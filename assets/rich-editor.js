import {el,btn,state,emojiPicker,toast,dialog} from './common.js?v=73';
import {fontOptions,fontLabels,styleText} from './preferences.js?v=69';
const fontKey=value=>{let v=String(value||'').replace(/["']/g,'').split(',')[0].trim().toLowerCase();return Object.keys(fontOptions).find(k=>fontOptions[k].replace(/["']/g,'').split(',')[0].trim().toLowerCase()===v)||'system'};
const sizes=[12,14,16,18,24,32,36];
const markerRegex=/\[\[(?:photo:(\d{1,6}):(left|right|center|inline):(\d{2,3})|shot:(\d{1,6}))\]\]/g;
const limitWidth=n=>Math.max(25,Math.min(100,Number(n)||45));
function hexColor(s){if(/^#[0-9a-f]{6}$/i.test(s))return s;const m=String(s).match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);return m?'#'+m.slice(1).map(x=>Number(x).toString(16).padStart(2,'0')).join(''):null}
export function richEditor(initial='',format=[]){
 const canColor=state.staff===true;
 const area=el('div',{class:'rich-area',contenteditable:'true',role:'textbox','aria-multiline':'true','aria-label':'Текст поста',spellcheck:'true','data-placeholder':'Напиши пост, добавь @ник или #тег…'});
 if(format?.length&&format.map(x=>x.text).join('')===initial){for(const r of format)area.append(styleText(el('span',{},r.text),canColor?r.style:{...r.style,color:undefined}))}else area.textContent=initial;
 let saved=null,items=[],selected=null,hydrated=false,scrollRevision=0;
 const saveSelection=()=>{const sel=getSelection();if(sel?.rangeCount&&area.contains(sel.anchorNode)&&area.contains(sel.focusNode))saved=sel.getRangeAt(0).cloneRange()};
 for(const event of ['mouseup','keyup','input','pointerup','blur'])area.addEventListener(event,saveSelection);
 // The editable area and its outer modal can both scroll. Never focus either
 // by scrolling to its top; keep both scroll positions around DOM changes.
 function captureScroll(){
  const nodes=new Set();for(let n=area;n;n=n.parentElement)nodes.add(n);
  if(document.scrollingElement)nodes.add(document.scrollingElement);
  return [...nodes].map(n=>({n,top:n.scrollTop,left:n.scrollLeft}));
 }
 function restoreScroll(snapshot){
  for(const {n,top,left} of snapshot)if(n.isConnected&&(n.scrollTop!==top||n.scrollLeft!==left)){
   if(typeof n.scrollTo==='function')n.scrollTo({top,left,behavior:'instant'});else{n.scrollTop=top;n.scrollLeft=left}
  }
 }
 function keepScroll(fn,snapshot=captureScroll()){
  const revision=++scrollRevision;
  try{return fn()}finally{
   restoreScroll(snapshot);
   // A selection/focus adjustment can be deferred by the browser until layout.
   const root=area.closest('dialog')||area;
   const cancel=()=>{scrollRevision++};
   for(const type of ['wheel','touchstart','pointerdown','keydown'])root.addEventListener(type,cancel,{capture:true,passive:true,once:true});
   requestAnimationFrame(()=>{for(const type of ['wheel','touchstart','pointerdown','keydown'])root.removeEventListener(type,cancel,true);if(revision===scrollRevision&&area.isConnected)restoreScroll(snapshot)});
  }
 }
 const cancelScrollRestore=()=>{scrollRevision++};
 for(const event of ['wheel','touchstart','pointerdown','keydown'])area.addEventListener(event,cancelScrollRestore,{passive:true});
 function usableRange(){
  if(saved&&area.contains(saved.startContainer)&&area.contains(saved.endContainer))return saved.cloneRange();
  const r=document.createRange();r.selectNodeContents(area);r.collapse(false);return r;
 }
 function restore(range=usableRange()){
  area.focus({preventScroll:true});const sel=getSelection();sel.removeAllRanges();sel.addRange(range);return sel;
 }
 function command(name,value=null){keepScroll(()=>{restore();document.execCommand(name,false,value);saveSelection()})}
 const tool=(name,label,cmd)=>{const b=btn(name,()=>command(cmd),'ghost',true);b.title=label;b.onmousedown=e=>e.preventDefault();return b};
 const fonts=el('select',{title:'Шрифт','aria-label':'Шрифт'},...Object.entries(fontLabels).map(([v,n])=>el('option',{value:v},n)));fonts.value='system';fonts.onchange=()=>command('fontName',fontOptions[fonts.value].split(',')[0].replace(/"/g,''));
 const size=el('select',{title:'Размер текста','aria-label':'Размер текста'},...sizes.map((v,i)=>el('option',{value:i+1},v+' px')));size.value='2';size.onchange=()=>command('fontSize',size.value);
 const color=el('input',{type:'color',title:'Цвет текста','aria-label':'Цвет текста',value:'#e81961'});color.onchange=()=>command('foreColor',color.value);
 area.onpaste=e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain').slice(0,10000))};
 const attachment=el('select',{class:'search','aria-label':'Вложение'});
 const align=el('select',{class:'search','aria-label':'Расположение фото'},...Object.entries({left:'Слева, текст справа',right:'Справа, текст слева',center:'По центру',inline:'В ряд'}).map(([v,n])=>el('option',{value:v},n)));
 const width=el('input',{type:'range',min:25,max:100,step:5,value:45,'aria-label':'Ширина фотографии'}),widthLabel=el('small',{class:'muted'},'45%');
 const controls=el('div',{class:'inline-tools',hidden:true});
 function select(node){selected?.classList.remove('inline-selected');selected=node;node?.classList.add('inline-selected');if(node?.dataset.kind==='photo'){align.value=node.dataset.align;width.value=node.dataset.width;widthLabel.textContent=width.value+'%'}if(node)attachment.value=node.dataset.mediaId}
 function applyPlacement(node){if(!node||node.dataset.kind!=='photo')return;node.className='inline-media inline-'+node.dataset.align+(node===selected?' inline-selected':'');node.style.width=limitWidth(node.dataset.width)+'%'}
 function photoImage(item){
  // Intrinsic dimensions from the album preview reserve the final aspect
  // ratio before decoding, so a late image load does not shift the text.
  const known=item.imageWidth>0&&item.imageHeight>0;
  const img=el('img',{src:item.url,alt:item.name,...(known?{width:item.imageWidth,height:item.imageHeight}:{})});img.draggable=false;
  if(known)img.style.aspectRatio='auto '+item.imageWidth+' / '+item.imageHeight;
  return img;
 }
 function makeNode(item,kind,where='left',w=45){const n=el('span',{contenteditable:'false',class:kind==='photo'?'inline-media':'inline-ref',draggable:true,'data-media-id':item.id,'data-kind':kind,'data-align':where,'data-width':limitWidth(w)});if(kind==='photo')n.append(photoImage(item));else n.textContent='тык ↗';applyPlacement(n);n.onclick=e=>{e.preventDefault();select(n)};n.ondragstart=e=>{select(n);e.dataTransfer.setData('application/x-sandpex-inline',item.id);e.dataTransfer.effectAllowed='move'};return n}
 function insertNodes(nodes,range=usableRange(),snapshot=captureScroll()){
  if(!nodes.length)return;
  keepScroll(()=>{
   // Insert after the current selection, not over it. Inserting a picture
   // must not erase a selected paragraph or nest it in another picture.
   const r=range.cloneRange();r.collapse(false);
   const endpoint=r.endContainer.nodeType===1?r.endContainer:r.endContainer.parentElement;
   const media=endpoint?.closest('[data-media-id]');
   if(media&&area.contains(media)){r.setStartAfter(media);r.collapse(true)}
   const frag=document.createDocumentFragment();let tail;
   for(const node of nodes){tail=document.createTextNode(' ');frag.append(node,tail)}
   r.insertNode(frag);r.setStartAfter(tail);r.collapse(true);
   restore(r);saveSelection();select(nodes.at(-1));
  },snapshot);
 }
 const insertPhoto=btn('Вставить фото',()=>{const item=items.find(i=>i.id===attachment.value);if(!item?.type.startsWith('image/')){toast('Выбери фотографию','error');return}insertNodes([makeNode(item,'photo',align.value,width.value)])},'secondary',true);
 const insertRef=btn('Вставить ссылку «тык»',()=>{const item=items.find(i=>i.id===attachment.value);if(item)insertNodes([makeNode(item,'shot')])},'secondary',true);
 const insertMultiple=btn('Выбрать несколько фото',openPhotoPicker,'secondary',true);
 for(const b of [insertPhoto,insertRef,insertMultiple])b.onmousedown=e=>e.preventDefault();
 function openPhotoPicker(){
  const photos=items.filter(i=>i.type.startsWith('image/'));
  if(!photos.length){toast('Сначала добавь фотографии в альбом','error');return}
  const range=usableRange(),snapshot=captureScroll(),placement=align.value,photoWidth=width.value;
  const {body,dialog:d,close}=dialog('Выбрать фотографии');d.classList.add('multi-photo-dialog');
  const used=new Set([...area.querySelectorAll('[data-kind="photo"]')].map(n=>n.dataset.mediaId));
  const checked=new Set(),boxes=new Map(),grid=el('div',{class:'multi-photo-grid',role:'group','aria-label':'Фотографии альбома'});
  const count=el('span',{class:'muted smalltext',role:'status'},'Выбрано: 0');
  let applied=false;
  const apply=btn('Вставить выбранные',()=>{
   applied=true;const ids=new Set(checked);close();
   const chosen=items.filter(i=>ids.has(i.id)&&i.type.startsWith('image/'));
   if(area.isConnected&&chosen.length)insertNodes(chosen.map(i=>makeNode(i,'photo',placement,photoWidth)),range,snapshot);
  },'primary');
  function update(){
   count.textContent='Выбрано: '+checked.size;
   apply.disabled=!checked.size;apply.textContent=checked.size?'Вставить фото ('+checked.size+')':'Вставить выбранные';
  }
  for(const [index,item] of photos.entries()){
   const already=used.has(item.id),box=el('input',{type:'checkbox',disabled:already,'aria-label':'Фото '+(index+1)+': '+item.name});
   boxes.set(item.id,box);box.onchange=()=>{if(box.checked)checked.add(item.id);else checked.delete(item.id);update()};
   grid.append(el('label',{class:'multi-photo-choice'+(already?' already-inserted':'')},el('img',{src:item.url,alt:'',loading:'lazy'}),el('span',{class:'multi-photo-label'},box,el('span',{},item.name,already?el('small',{class:'muted'},'Уже в тексте'):null))));
  }
  const all=btn('Выбрать все',()=>{for(const [id,box] of boxes)if(!box.disabled){box.checked=true;checked.add(id)}update()},'ghost',true);
  const none=btn('Снять выбор',()=>{for(const box of boxes.values())box.checked=false;checked.clear();update()},'ghost',true);
  d.addEventListener('close',()=>{if(!applied&&area.isConnected)keepScroll(()=>{},snapshot)},{once:true});
  body.append(el('p',{class:'muted smalltext'},'Отметь нужные фотографии. Они вставятся в текст в порядке альбома, на месте сохранённого курсора.'),el('div',{class:'row'},all,none,count),grid,el('div',{class:'row spread'},btn('Отмена',close,'ghost'),apply));update();restoreScroll(snapshot);
 }
 const remove=btn('Убрать выбранное',()=>{selected?.remove();selected=null},'ghost',true);
 align.onchange=()=>{if(selected?.dataset.kind==='photo'){selected.dataset.align=align.value;applyPlacement(selected)}};
 width.oninput=()=>{widthLabel.textContent=width.value+'%';if(selected?.dataset.kind==='photo'){selected.dataset.width=width.value;applyPlacement(selected)}};
 controls.append(el('div',{class:'row'},attachment,insertPhoto,insertMultiple,insertRef),el('div',{class:'row'},align,width,widthLabel,remove),el('small',{class:'muted'},'Поставь курсор в текст, вставь одно или несколько фото либо ссылку. Нажми на фото, чтобы изменить положение. Перетаскивай фото внутри текста. Фото, которые не вставлены в текст, остаются вложениями внизу поста.'));
 area.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-sandpex-inline'))e.preventDefault()};
 area.ondrop=e=>{e.preventDefault();if(!selected||!e.dataTransfer.types.includes('application/x-sandpex-inline'))return;const r=document.caretRangeFromPoint?.(e.clientX,e.clientY);if(r&&area.contains(r.startContainer)&&!selected.contains(r.startContainer)){const moved=selected;keepScroll(()=>{r.insertNode(moved);r.setStartAfter(moved);r.collapse(true);restore(r);saveSelection()})}};
 function hydrate(){if(hydrated)return;hydrated=true;const walker=document.createTreeWalker(area,NodeFilter.SHOW_TEXT),texts=[];while(walker.nextNode())texts.push(walker.currentNode);for(const n of texts){const text=n.nodeValue,frag=document.createDocumentFragment();let pos=0,matched=false;for(const m of text.matchAll(markerRegex)){const item=items[Number(m[1]||m[4])-1];if(!item||m[1]&&!item.type.startsWith('image/'))continue;frag.append(document.createTextNode(text.slice(pos,m.index)),makeNode(item,m[1]?'photo':'shot',m[2],m[3]));pos=m.index+m[0].length;matched=true}if(matched){frag.append(document.createTextNode(text.slice(pos)));n.replaceWith(frag)}}}
 function bindAlbum(album){album.onChange((next,mode)=>{keepScroll(()=>{items=[...next];controls.hidden=!items.length;const previous=attachment.value;attachment.replaceChildren(...items.map((x,i)=>el('option',{value:x.id},(i+1)+'. '+x.name)));if(items.some(x=>x.id===previous))attachment.value=previous;insertPhoto.hidden=mode!=='special';insertMultiple.hidden=mode!=='special'||!items.some(i=>i.type.startsWith('image/'));align.hidden=mode!=='special';width.hidden=mode!=='special';widthLabel.hidden=mode!=='special';if(items.length)hydrate();for(const n of area.querySelectorAll('[data-media-id]')){const item=items.find(i=>i.id===n.dataset.mediaId);if(!item){if(n===selected)selected=null;n.remove()}else if(n.dataset.kind==='photo'){const img=n.querySelector('img');if(img&&img.getAttribute('src')!==item.url)img.replaceWith(photoImage(item))}}})})}
 function serialize(){const runs=[];const add=(text,style)=>{if(!text)return;const last=runs.at(-1),key=JSON.stringify(style);if(last&&JSON.stringify(last.style)===key)last.text+=text;else runs.push({text,style})};
  function visit(node,inherit){if(node.nodeType===3){add(node.nodeValue,inherit);return}if(node.nodeType!==1)return;if(node.dataset.mediaId){const i=items.findIndex(x=>x.id===node.dataset.mediaId)+1;if(i>0)add(node.dataset.kind==='photo'?'[[photo:'+i+':'+node.dataset.align+':'+limitWidth(node.dataset.width)+']]':'[[shot:'+i+']]',{});return}const tag=node.tagName,st={...inherit};if(tag==='BR'){add('\n',st);return}if(tag==='B'||tag==='STRONG'||Number(node.style.fontWeight)>=600||node.style.fontWeight==='bold')st.bold=true;if(tag==='I'||tag==='EM'||node.style.fontStyle==='italic')st.italic=true;if(tag==='U'||node.style.textDecoration.includes('underline'))st.underline=true;
   const face=node.getAttribute('face')||node.style.fontFamily;if(face)st.font=fontKey(face);const px=parseFloat(node.style.fontSize);if(px>=12&&px<=36)st.size=px;const fs=Number(node.getAttribute('size'));if(fs>=1&&fs<=7)st.size=sizes[fs-1];const c=hexColor(node.getAttribute('color')||node.style.color);if(c&&canColor)st.color=c;
   if(['DIV','P'].includes(tag)&&runs.length&&!runs.at(-1).text.endsWith('\n'))add('\n',inherit);for(const child of node.childNodes)visit(child,st);
  }for(const child of area.childNodes)visit(child,{});const raw=runs.splice(0);for(const r of raw){const rx=/\*\*\*([^*\n]+)\*\*\*|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*/g;let index=0;for(const m of r.text.matchAll(rx)){add(r.text.slice(index,m.index),r.style);add(m[1]||m[2]||m[3]||m[4],{...r.style,...(m[1]?{bold:true,italic:true}:m[2]?{bold:true}:m[3]?{underline:true}:{italic:true})});index=m.index+m[0].length}add(r.text.slice(index),r.style)}while(runs.length){runs[0].text=runs[0].text.trimStart();if(runs[0].text)break;runs.shift()}while(runs.length){runs.at(-1).text=runs.at(-1).text.trimEnd();if(runs.at(-1).text)break;runs.pop()}const text=runs.map(r=>r.text).join('');if(text.length>10000)throw Error('Текст не длиннее 10000 символов');if(runs.length>500)throw Error('Слишком много фрагментов форматирования');return {text,runs}}
 const toolbar=el('div',{class:'rich-toolbar'},fonts,size,tool('B','Жирный','bold'),tool('I','Курсив','italic'),tool('U','Подчёркнутый','underline'),canColor?color:null,emojiPicker(char=>command('insertText',char)),tool('Tx','Очистить оформление','removeFormat'));
 return {row:el('div',{class:'field'},'Текст поста',el('div',{class:'rich-editor'},toolbar,controls,area,el('div',{class:'rich-help'},'Выдели фрагмент или используй **жирный**, *курсив*, __подчёркнутый__ и ***жирный курсив***.'))),input:{get value(){return serialize().text}},runs:()=>serialize().runs,bindAlbum};
}
// Keep media and text in one flow, just like the editor. Inline formatting
// must never wrap an entire group of photos (which changes float/line layout).
export function formattedPost(post,renderText,grid){
 const p=el('div',{class:'formatted-post'}),media=new Map(),placed=new Set();for(const item of grid?.children||[]){const i=Number(item.dataset.mediaIndex);if(i){item.id='shot-'+post.id+'-'+i;media.set(i,item)}}
 const reference=(i)=>{const item=media.get(i);if(!item)return el('span',{class:'muted'},'Вложение недоступно');return el('a',{class:'textlink shot-ref',href:'#'+item.id,title:'Перейти к вложению '+i,onclick:e=>{e.preventDefault();item.scrollIntoView({block:'center',behavior:'smooth'});item.classList.add('pin-flash');setTimeout(()=>item.classList.remove('pin-flash'),1600)}},'тык ↗')};
 const textPart=(text,style)=>{if(text)p.append(styleText(el('span',{class:'post-text-part'},renderText(text)),style))};
 function render(text,style={}){
  let pos=0;for(const m of String(text).matchAll(markerRegex)){textPart(text.slice(pos,m.index),style);const i=Number(m[1]||m[4]),item=media.get(i);
   if(m[1]&&item&&!placed.has(i)){placed.add(i);const wrapper=el('span',{class:'post-inline inline-'+m[2]});wrapper.style.width=limitWidth(m[3])+'%';const img=item.querySelector('img');if(img&&!img.getAttribute('width'))img.loading='eager';wrapper.append(item);p.append(wrapper)}else p.append(reference(i));pos=m.index+m[0].length
  }textPart(text.slice(pos),style)
 }
 if(post.formatting?.length&&post.formatting.map(x=>x.text).join('')===post.body){for(const r of post.formatting)render(r.text,r.style)}else render(post.body);
 return p
}
