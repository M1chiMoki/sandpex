import {el,btn,state,emojiPicker,toast,dialog,videoAttachment} from './common.js?v=78';
import {fontOptions,fontLabels,styleText} from './preferences.js?v=69';
const fontKey=value=>{let v=String(value||'').replace(/["']/g,'').split(',')[0].trim().toLowerCase();return Object.keys(fontOptions).find(k=>fontOptions[k].replace(/["']/g,'').split(',')[0].trim().toLowerCase()===v)||'system'};
const sizes=[12,14,16,18,24,32,36];
const markerRegex=/\[\[(?:photo:(\d{1,6}):(left|right|center|inline):(\d{2,3})|shot:(\d{1,6})|folder:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})|video:(\d{1,6}):(left|right|center|inline):(\d{2,3}))\]\]/g;
const inlineKind=item=>item?.type?.startsWith('image/')?'photo':item?.type?.startsWith('video/')?'video':null;
const isInline=node=>['photo','video'].includes(node?.dataset.kind);
const limitWidth=n=>Math.max(25,Math.min(100,Number(n)||45));
function hexColor(s){if(/^#[0-9a-f]{6}$/i.test(s))return s;const m=String(s).match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);return m?'#'+m.slice(1).map(x=>Number(x).toString(16).padStart(2,'0')).join(''):null}
// One token grammar for the editor and published posts. A URL is matched
// before its internal @ or # characters, so it isn't mistaken for a tag.
export const postTokenRegex=()=>/(post:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|https?:\/\/[^\s]+|@[\p{L}\p{N}_-]{1,32}|#[\p{L}\p{N}_-]{1,60})/giu;
// Read media markers from the complete body, even if a legacy formatting
// run splits a marker. Emit text runs and media at the same top level.
export function postSegments(body,format=[]){
 body=String(body||'');const runs=Array.isArray(format)&&format.length&&format.map(x=>x.text).join('')===body?format:[{text:body,style:{}}];
 let offset=0;const spans=runs.map(r=>{const start=offset;offset+=r.text.length;return {start,end:offset,style:r.style||{}}}),segments=[];
 const plain=(from,to)=>{for(const r of spans){const left=Math.max(from,r.start),right=Math.min(to,r.end);if(left<right)segments.push({text:body.slice(left,right),style:r.style})}};
 const text=(from,to)=>{let pos=from;for(const m of body.slice(from,to).matchAll(postTokenRegex())){const start=from+m.index;plain(pos,start);segments.push({text:m[0],style:spans.find(r=>r.start<=start&&r.end>start)?.style||{}});pos=start+m[0].length}plain(pos,to)};
 let pos=0;for(const m of body.matchAll(markerRegex)){text(pos,m.index);segments.push({marker:m,text:m[0]});pos=m.index+m[0].length}text(pos,body.length);return segments
}
// Resolved mentions are visual highlights, not extra text formatting. Scan
// adjacent text nodes across bold/italic runs, but never inside photos,
// folder links or temporary drag previews.
export function editorTokenRanges(area){
 const result=[],parts=[];let value='';
 const finish=()=>{if(!value)return;for(const m of value.matchAll(postTokenRegex())){const start=m.index,end=start+m[0].length,a=parts.find(p=>p.end>start),b=parts.find(p=>p.end>=end);if(a&&b)result.push({token:m[0],startNode:a.n,startOffset:start-a.start,endNode:b.n,endOffset:end-b.start})}parts.length=0;value=''};
 const walk=n=>{if(n.nodeType===3){const text=n.nodeValue||'',start=value.length;value+=text;if(text)parts.push({n,start,end:value.length});return}
 if(n.nodeType!==1)return;if(n.dataset.mediaId||n.dataset.folderId||n.dataset.dropPreview||n.tagName==='BR'){finish();return}const block=n!==area&&['DIV','P','LI'].includes(n.tagName);if(block)finish();for(const child of n.childNodes)walk(child);if(block)finish()};
 walk(area);finish();return result
}
export function richEditor(initial='',format=[],{lookupMentions=null,renderPreviewText=null}={}){
 const canColor=state.staff===true;
 const area=el('div',{class:'rich-area',contenteditable:'true',role:'textbox','aria-multiline':'true','aria-label':'Текст поста',spellcheck:'true','data-placeholder':'Напиши пост, добавь @ник или #тег…'});
 if(format?.length&&format.map(x=>x.text).join('')===initial){for(const r of postSegments(initial,format))area.append(r.marker?document.createTextNode(r.text):styleText(el('span',{class:'post-text-part'},r.text),canColor?r.style:{...r.style,color:undefined}))}else area.textContent=initial;
 let saved=null,items=[],selected=null,hydrated=false,folderHydrated=false,folderItems=[],boundAlbum=null,dragNodes=[],multiSelected=new Set(),dropMarker=null,dropSignature="",lastDragPoint=null,scrollRevision=0;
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
 const align=el('select',{class:'search','aria-label':'Расположение вложения'},...Object.entries({left:'Слева, текст справа',right:'Справа, текст слева',center:'По центру',inline:'В ряд'}).map(([v,n])=>el('option',{value:v},n)));
 const width=el('input',{type:'range',min:25,max:100,step:5,value:45,'aria-label':'Ширина вложения'}),widthLabel=el('small',{class:'muted'},'45%');
 const controls=el('div',{class:'inline-tools',hidden:true});
 function select(node){selected?.classList.remove('inline-selected');selected=node;node?.classList.add('inline-selected');if(isInline(node)){align.value=node.dataset.align;width.value=node.dataset.width;widthLabel.textContent=width.value+'%'}if(node?.dataset.mediaId){attachment.value=node.dataset.mediaId;updateInsertLabel()}if(node?.dataset.folderId)folderSelect.value=node.dataset.folderId}
 function applyPlacement(node){if(!isInline(node))return;node.className='inline-media inline-'+node.dataset.align+(node===selected?' inline-selected':'');node.style.width=limitWidth(node.dataset.width)+'%'}
 function photoImage(item){
  // Intrinsic dimensions from the album preview reserve the final aspect
  // ratio before decoding, so a late image load does not shift the text.
  const known=item.imageWidth>0&&item.imageHeight>0;
  const img=el('img',{src:item.url,alt:item.name,...(known?{width:item.imageWidth,height:item.imageHeight}:{})});img.draggable=false;
  if(known)img.style.aspectRatio='auto '+item.imageWidth+' / '+item.imageHeight;
  return img;
 }
 function makeNode(item,kind,where='left',w=45){const n=el('span',{contenteditable:'false',class:kind==='shot'?'inline-ref':'inline-media',draggable:true,'data-media-id':item.id,'data-kind':kind,'data-align':where,'data-width':limitWidth(w)});if(kind==='photo')n.append(photoImage(item));else if(kind==='video')n.append(videoAttachment(item.path||item.name,item.url,items.indexOf(item),{local:!item.path,editing:true}));else n.textContent='тык ↗';applyPlacement(n);n.onclick=e=>{e.preventDefault();if(e.ctrlKey||e.metaKey){if(multiSelected.has(n)){multiSelected.delete(n);n.classList.remove('inline-drag-selected')}else{multiSelected.add(n);n.classList.add('inline-drag-selected')}}else{for(const x of multiSelected)x.classList.remove('inline-drag-selected');multiSelected.clear();multiSelected.add(n)}select(n)};n.ondragstart=e=>{dragNodes=multiSelected.has(n)?[...area.querySelectorAll('[data-media-id]')].filter(x=>multiSelected.has(x)):[n];select(n);e.dataTransfer.setData('application/x-sandpex-inline',item.id);e.dataTransfer.effectAllowed='move'};n.ondragend=()=>{dragNodes=[];hideMarker()};return n}
 function insertNodes(nodes,range=usableRange(),snapshot=captureScroll()){
  if(!nodes.length)return;
  keepScroll(()=>{
   // Insert after the current selection, not over it. Inserting a picture
   // must not erase a selected paragraph or nest it in another picture.
   const r=range.cloneRange();r.collapse(false);
   const endpoint=r.endContainer.nodeType===1?r.endContainer:r.endContainer.parentElement;
   const media=endpoint?.closest('[data-media-id]')||endpoint?.closest('[data-folder-id]');
   if(media&&area.contains(media)){r.setStartAfter(media);r.collapse(true)}
   const frag=document.createDocumentFragment();let tail;
   for(const node of nodes){tail=document.createTextNode(' ');frag.append(node,tail)}
   r.insertNode(frag);r.setStartAfter(tail);r.collapse(true);
   restore(r);saveSelection();select(nodes.at(-1));
  },snapshot);
 }
 const folderSelect=el('select',{class:'search','aria-label':'Папка фотографий'});
 const folderLabel=key=>{const f=folderItems.find(f=>(f.ref_key||f.id)===key);return f?'📁 '+(f.title||'Без названия')+' ↗':'Папка недоступна'};
 function makeFolderNode(key){const n=el('span',{contenteditable:'false',class:'inline-ref folder-inline-ref','data-folder-id':key},folderLabel(key));n.onclick=e=>{e.preventDefault();select(n)};return n}
 const folderInsert=btn('Вставить ссылку на папку',()=>{if(folderSelect.value)insertNodes([makeFolderNode(folderSelect.value)])},'secondary',true);
 const folderRemove=btn('Убрать ссылку',()=>{if(selected?.dataset.folderId){selected.remove();selected=null}},'ghost',true);
 for(const b of [folderInsert,folderRemove])b.onmousedown=e=>e.preventDefault();
 const folderControls=el('div',{class:'inline-tools folder-tools',hidden:true},el('div',{class:'row'},folderSelect,folderInsert,folderRemove));
 function bindFolders(next){keepScroll(()=>{folderItems=[...next];const previous=folderSelect.value;folderSelect.replaceChildren(...folderItems.map(f=>el('option',{value:f.ref_key||f.id},f.title||'Без названия')));if(folderItems.some(f=>(f.ref_key||f.id)===previous))folderSelect.value=previous;folderInsert.disabled=!folderItems.length;hydrate(true);for(const n of area.querySelectorAll('[data-folder-id]'))n.textContent=folderLabel(n.dataset.folderId);folderControls.hidden=previewing||!folderItems.length&&!area.querySelector('[data-folder-id]');if(previewing)drawPreview()})}
 let albumMode='classic';
 const insertPhoto=btn('Вставить фото',()=>{const item=items.find(i=>i.id===attachment.value),kind=inlineKind(item);if(!kind){toast('Выбери фото или видео','error');return}const duplicate=[...area.querySelectorAll('[data-media-id]')].some(n=>isInline(n)&&n.dataset.mediaId===item.id);if(duplicate){toast('Это вложение уже в тексте. Перетащи его или вставь ссылку «тык».');return}if(albumMode!=='special'&&kind==='video')boundAlbum.setMode('special');insertNodes([makeNode(item,kind,align.value,width.value)])},'secondary',true);
 function updateInsertLabel(){const item=items.find(i=>i.id===attachment.value);const video=inlineKind(item)==='video';insertPhoto.textContent=video?'Вставить видео':'Вставить фото';insertPhoto.hidden=albumMode!=='special'&&!video}
 attachment.onchange=updateInsertLabel;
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
 align.onchange=()=>{if(isInline(selected)){selected.dataset.align=align.value;applyPlacement(selected)}};
 width.oninput=()=>{widthLabel.textContent=width.value+'%';if(isInline(selected)){selected.dataset.width=width.value;applyPlacement(selected)}};
 controls.append(el('div',{class:'row'},attachment,insertPhoto,insertMultiple,insertRef),el('div',{class:'row'},align,width,widthLabel,remove),el('small',{class:'muted'},'Поставь курсор в текст, вставь фото, видео или ссылку. Нажми на вложение, чтобы изменить положение. Перетаскивай вложения внутри текста.'));
 const types=e=>Array.from(e.dataTransfer?.types||[]);
 const supports=e=>types(e).some(t=>['Files','application/x-sandpex-inline','application/x-sandpex-album','application/x-sandpex-album-list'].includes(t));
 function dropRange(e){let r=document.caretRangeFromPoint?.(e.clientX,e.clientY);if(!r){const p=document.caretPositionFromPoint?.(e.clientX,e.clientY);if(p){r=document.createRange();r.setStart(p.offsetNode,p.offset);r.collapse(true)}}if(!r||!area.contains(r.startContainer)){r=document.createRange();r.selectNodeContents(area);r.collapse(false)}
  const endpoint=r.startContainer.nodeType===1?r.startContainer:r.startContainer.parentElement,media=endpoint?.closest('[data-media-id]')||endpoint?.closest('[data-folder-id]');
  if(media&&area.contains(media)){const b=media.getBoundingClientRect();if(e.clientY>b.bottom||e.clientX>=b.left+b.width/2)r.setStartAfter(media);else r.setStartBefore(media);r.collapse(true)}return r
 }
 // The ghost participates in the same flow as the final photo, including its
 // width, aspect ratio, wrapping and float. It never becomes saved post text.
 function previewSpecs(e){
  const describe=(item,node)=>{if(node?.dataset.kind==='shot')return {kind:'shot',id:item?.id||node.dataset.mediaId};const kind=inlineKind(item)||node?.dataset.kind||'photo';const img=node?.querySelector('img'),w=item?.imageWidth||img?.naturalWidth,h=item?.imageHeight||img?.naturalHeight;return {kind,id:item?.id||node?.dataset.mediaId||'',align:node?.dataset.align||'inline',width:limitWidth(node?.dataset.width||45),ratio:kind==='video'?'16 / 9':w>0&&h>0?w+' / '+h:'4 / 3'}};
  if(types(e).includes('application/x-sandpex-inline'))return dragNodes.filter(n=>area.contains(n)).map(n=>describe(items.find(i=>i.id===n.dataset.mediaId),n));
  if(types(e).includes('Files')){const listed=Array.from(e.dataTransfer?.items||[]).filter(i=>i.kind==='file'),files=listed.length?listed:Array.from(e.dataTransfer?.files||[]);const supported=files.filter(i=>!i.type||i.type==='application/octet-stream'||i.type.startsWith('image/')||i.type.startsWith('video/'));if(files.length&&!supported.length)return [];return (supported.length?supported:[{type:'image/png'}]).slice(0,50).map(i=>describe({type:i.type?.startsWith('video/')?'video/mp4':'image/png'},null))}
  const known=boundAlbum?.getDragItems?.()||[];return known.filter(inlineKind).map(i=>describe(i,[...area.querySelectorAll('[data-media-id]')].find(n=>isInline(n)&&n.dataset.mediaId===i.id)));
 }
 function hideMarker(){let range=null;if(dropMarker?.parentElement){range=document.createRange();range.setStartBefore(dropMarker);range.collapse(true);dropMarker.remove()}dropMarker=null;dropSignature='';lastDragPoint=null;return range}
 function showMarker(e){const specs=previewSpecs(e);if(!specs.length){hideMarker();return}const signature=JSON.stringify(specs);
  // A reflow can move the text underneath a stationary pointer. Keep a
  // preview under the pointer stable instead of chasing its own layout.
  if(dropMarker?.parentElement&&signature===dropSignature){const within=[...dropMarker.children].some(n=>{const b=n.getBoundingClientRect?.();return b&&e.clientX>=b.left-4&&e.clientX<=b.right+4&&e.clientY>=b.top-4&&e.clientY<=b.bottom+4});if(within||lastDragPoint&&Math.abs(e.clientX-lastDragPoint.x)<4&&Math.abs(e.clientY-lastDragPoint.y)<4)return}
  let r=dropRange(e);if(dropMarker?.contains(r.startContainer))return;const snapshot=captureScroll();hideMarker();
  if(!area.contains(r.startContainer))r=dropRange(e);
  dropMarker=el('span',{class:'editor-drop-marker','data-drop-preview':'true',contenteditable:'false','aria-hidden':'true'});
  specs.forEach(spec=>{if(spec.kind==='shot'){dropMarker.append(el('span',{class:'inline-ref editor-drop-ref'},'тык ↗'));return}const ghost=el('span',{class:'inline-media inline-'+spec.align+' editor-drop-image'});ghost.style.width=spec.width+'%';const surface=el('span',{class:'editor-drop-surface'});surface.style.aspectRatio=spec.ratio;ghost.append(surface);dropMarker.append(ghost)});
  r.insertNode(dropMarker);dropSignature=signature;lastDragPoint={x:e.clientX,y:e.clientY};restoreScroll(snapshot);
 }
 function placeDragged(nodes,r,snapshot){if(!nodes.length)return;keepScroll(()=>{const anchor=document.createTextNode('');r.insertNode(anchor);const frag=document.createDocumentFragment();let tail;for(const n of nodes){tail=document.createTextNode(' ');frag.append(n,tail)}const insertion=document.createRange();insertion.setStartBefore(anchor);insertion.collapse(true);insertion.insertNode(frag);anchor.remove();insertion.setStartAfter(tail);insertion.collapse(true);restore(insertion);saveSelection();select(nodes.at(-1))},snapshot)}
 area.addEventListener('keydown',e=>{if(e.key==='Escape')hideMarker()});
 area.ondragover=e=>{if(!supports(e)||area.getAttribute('contenteditable')==='false')return;e.preventDefault();e.dataTransfer.dropEffect=types(e).includes('Files')?'copy':'move';showMarker(e)};
 area.ondragleave=e=>{if(area.contains(e.relatedTarget))return;const b=(area.closest('.rich-scroll')||area).getBoundingClientRect?.();if(b&&e.clientX>b.left&&e.clientX<b.right&&e.clientY>b.top&&e.clientY<b.bottom)return;hideMarker()};
 area.ondrop=e=>{if(!supports(e))return;e.preventDefault();e.stopPropagation();const snapshot=captureScroll(),r=hideMarker()||dropRange(e);if(!boundAlbum||area.getAttribute('contenteditable')==='false')return;try{
  if(types(e).includes('Files')){const files=Array.from(e.dataTransfer.files||[]);if(!files.length)return;const next=boundAlbum.addFiles(files,{inline:true});insertNodes(next.map(i=>makeNode(i,inlineKind(i),'inline',45)),r,snapshot);return}
  if(types(e).includes('application/x-sandpex-inline')){const nodes=dragNodes.length?dragNodes:[...area.querySelectorAll('[data-media-id]')].filter(n=>n.dataset.mediaId===e.dataTransfer.getData('application/x-sandpex-inline')).slice(0,1);if(nodes.some(n=>n.contains(r.startContainer)))return;placeDragged(nodes,r,snapshot);dragNodes=[];return}
  let ids;try{ids=JSON.parse(e.dataTransfer.getData('application/x-sandpex-album-list'))}catch{ids=[e.dataTransfer.getData('application/x-sandpex-album')]}if(!Array.isArray(ids))return;
  const media=items.filter(i=>ids.includes(i.id)&&inlineKind(i));if(!media.length)throw Error('В текст можно перетащить фото или видео');boundAlbum.setMode('special');const existing=[...area.querySelectorAll('[data-media-id]')].filter(isInline);placeDragged(media.map(i=>existing.find(n=>n.dataset.mediaId===i.id)||makeNode(i,inlineKind(i),'inline',45)),r,snapshot)
 }catch(err){toast(err.message,'error')}};
 function hydrate(folder=false){if(folder?folderHydrated:hydrated)return;if(folder)folderHydrated=true;else hydrated=true;const walker=document.createTreeWalker(area,NodeFilter.SHOW_TEXT),texts=[],placed=new Set();while(walker.nextNode())texts.push(walker.currentNode);for(const n of texts){const text=n.nodeValue,frag=document.createDocumentFragment();let pos=0,matched=false;for(const m of text.matchAll(markerRegex)){if(!!m[5]!==folder)continue;let node;if(folder)node=makeFolderNode(m[5]);else{const item=items[Number(m[1]||m[4]||m[6])-1],kind=m[1]?'photo':m[6]?'video':'shot';if(!item||kind!=='shot'&&inlineKind(item)!==kind)continue;const duplicate=kind!=='shot'&&placed.has(item.id);node=makeNode(item,duplicate?'shot':kind,m[2]||m[7],m[3]||m[8]);if(kind!=='shot')placed.add(item.id)}frag.append(document.createTextNode(text.slice(pos,m.index)),node);pos=m.index+m[0].length;matched=true}if(matched){frag.append(document.createTextNode(text.slice(pos)));n.replaceWith(frag)}}}
 function bindAlbum(album){boundAlbum=album;album.onChange((next,mode)=>{keepScroll(()=>{items=[...next];albumMode=mode;controls.hidden=previewing||!items.length;const previous=attachment.value;attachment.replaceChildren(...items.map((x,i)=>el('option',{value:x.id},(i+1)+'. '+x.name)));if(items.some(x=>x.id===previous))attachment.value=previous;updateInsertLabel();insertMultiple.hidden=mode!=='special'||!items.some(i=>i.type.startsWith('image/'));align.hidden=mode!=='special';width.hidden=mode!=='special';widthLabel.hidden=mode!=='special';if(items.length)hydrate();for(const n of area.querySelectorAll('[data-media-id]')){const item=items.find(i=>i.id===n.dataset.mediaId);if(!item){if(n===selected)selected=null;n.remove()}else if(n.dataset.kind==='photo'){const img=n.querySelector('img');if(img&&img.getAttribute('src')!==item.url)img.replaceWith(photoImage(item))}}if(previewing)drawPreview()})})}
 function serialize(){const runs=[];const add=(text,style)=>{if(!text)return;const last=runs.at(-1),key=JSON.stringify(style);if(last&&JSON.stringify(last.style)===key)last.text+=text;else runs.push({text,style})};
  function visit(node,inherit){if(node.nodeType===3){add(node.nodeValue,inherit);return}if(node.nodeType!==1||node.dataset.dropPreview)return;if(node.dataset.folderId){add('[[folder:'+node.dataset.folderId+']]',{});return}if(node.dataset.mediaId){const i=items.findIndex(x=>x.id===node.dataset.mediaId)+1;if(i>0)add(isInline(node)?'[['+node.dataset.kind+':'+i+':'+node.dataset.align+':'+limitWidth(node.dataset.width)+']]':'[[shot:'+i+']]',{});return}const tag=node.tagName,st={...inherit};if(tag==='BR'){add('\n',st);return}if(tag==='B'||tag==='STRONG'||Number(node.style.fontWeight)>=600||node.style.fontWeight==='bold')st.bold=true;if(tag==='I'||tag==='EM'||node.style.fontStyle==='italic')st.italic=true;if(tag==='U'||node.style.textDecoration.includes('underline'))st.underline=true;
   const face=node.getAttribute('face')||node.style.fontFamily;if(face)st.font=fontKey(face);const px=parseFloat(node.style.fontSize);if(px>=12&&px<=36)st.size=px;const fs=Number(node.getAttribute('size'));if(fs>=1&&fs<=7)st.size=sizes[fs-1];const c=hexColor(node.getAttribute('color')||node.style.color);if(c&&canColor)st.color=c;
   if(['DIV','P'].includes(tag)&&runs.length&&!runs.at(-1).text.endsWith('\n'))add('\n',inherit);for(const child of node.childNodes)visit(child,st);
  }for(const child of area.childNodes)visit(child,{});const raw=runs.splice(0);for(const r of raw){const rx=/\*\*\*([^*\n]+)\*\*\*|\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*/g;let index=0;for(const m of r.text.matchAll(rx)){add(r.text.slice(index,m.index),r.style);add(m[1]||m[2]||m[3]||m[4],{...r.style,...(m[1]?{bold:true,italic:true}:m[2]?{bold:true}:m[3]?{underline:true}:{italic:true})});index=m.index+m[0].length}add(r.text.slice(index),r.style)}while(runs.length){runs[0].text=runs[0].text.trimStart();if(runs[0].text)break;runs.shift()}while(runs.length){runs.at(-1).text=runs.at(-1).text.trimEnd();if(runs.at(-1).text)break;runs.pop()}const text=runs.map(r=>r.text).join('');if(text.length>10000)throw Error('Текст не длиннее 10000 символов');if(runs.length>500)throw Error('Слишком много фрагментов форматирования');return {text,runs}}
 const mentionCache=new Map(),pendingNames=new Set(),mentionRequests=new Set();
 const canHighlight=typeof CSS!=='undefined'&&CSS.highlights&&typeof Highlight==='function';
 let mentionTimer=null,mentionObserver=null,disposed=false,composing=false;
 const lookupKey=t=>t.slice(1).toLowerCase();
 function knownProfiles(){return Object.fromEntries([...mentionCache.values()].filter(x=>x.profile).map(x=>[x.profile.id,x.profile]))}
 function paintMentions(){
  const tokens=editorTokenRanges(area);if(!canHighlight)return tokens;
  const pink=new Highlight(),unknown=new Highlight();for(const t of tokens){const isMention=t.token.startsWith('@');const cached=isMention?mentionCache.get(lookupKey(t.token)):null;const active=!isMention||!!cached?.profile;
   if(!active&&!cached)continue;const r=document.createRange();r.setStart(t.startNode,t.startOffset);r.setEnd(t.endNode,t.endOffset);(active?pink:unknown).add(r)
  }CSS.highlights.set('sandpex-editor-active',pink);CSS.highlights.set('sandpex-editor-unknown',unknown);return tokens
 }
 async function refreshMentions(){
  if(disposed||!lookupMentions||composing)return;const tokens=paintMentions(),time=Date.now();
  const names=[...new Set(tokens.filter(t=>t.token.startsWith('@')).map(t=>lookupKey(t.token)))].filter(n=>!pendingNames.has(n)&&(!mentionCache.has(n)||mentionCache.get(n).expires<time)).slice(0,30);
  if(!names.length)return;for(const n of names)pendingNames.add(n);
  const request=(async()=>{try{const profiles=await lookupMentions(names);if(disposed)return;const found=new Map(Object.values(profiles||{}).map(p=>[p.nickname.toLowerCase(),p]));for(const n of names){const profile=found.get(n)||null;mentionCache.set(n,{profile,expires:Date.now()+(profile?300000:20000)})}paintMentions();if(previewing)drawPreview()}catch{}finally{for(const n of names)pendingNames.delete(n)}})();mentionRequests.add(request);try{await request}finally{mentionRequests.delete(request)}
 }
 function scheduleMentions(){if(disposed||!lookupMentions||composing)return;paintMentions();clearTimeout(mentionTimer);mentionTimer=setTimeout(refreshMentions,260)}
 if(lookupMentions){area.addEventListener('input',scheduleMentions);area.addEventListener('compositionstart',()=>{composing=true});area.addEventListener('compositionend',()=>{composing=false;scheduleMentions()});if(typeof MutationObserver==='function'){mentionObserver=new MutationObserver(scheduleMentions);mentionObserver.observe(area,{childList:true,subtree:true,characterData:true})}}
 const previewPanel=el('div',{class:'rich-published-preview post-full',hidden:true,'aria-label':'Предпросмотр публикации'});
 previewPanel.addEventListener('click',e=>{if(e.target.closest?.('a,button')){e.preventDefault();e.stopImmediatePropagation()}},true);
 const scrollArea=el('div',{class:'rich-scroll'},area,previewPanel);
 let previewing=false,previewLoading=false;
 const previewHint=el('span',{class:'muted smalltext'},canHighlight?'Розовые теги активны; неизвестные @ники остаются серыми.':'Теги подсвечиваются в предпросмотре.');
 function drawPreview(){
  const draft=serialize(),grid=el('div',{class:'attachment-grid'}),id='draft-preview';
  for(const [i,item] of items.entries()){const media=el('div',{class:'media-item','data-media-index':i+1,'data-media-kind':inlineKind(item)});if(item.type.startsWith('image/'))media.append(el('div',{class:'media-zoom'},photoImage(item)));else media.append(videoAttachment(item.path||item.name,item.url,i,{local:!item.path}));grid.append(media)}
  const profiles=knownProfiles(),render=t=>renderPreviewText?renderPreviewText(t,profiles):document.createTextNode(t);
  const post={id,body:draft.text,formatting:draft.runs};const folders=folderItems.map(f=>({...f,id:f.id||f.ref_key,post_id:id}));
  previewPanel.replaceChildren(formattedPost(post,render,grid,folders));if(grid.children.length)previewPanel.append(grid)
 }
 const previewButton=btn('Предпросмотр',async()=>{
  if(previewing){const top=scrollArea.scrollTop;previewing=false;previewPanel.hidden=true;area.hidden=false;toolbar.classList.remove('previewing');for(const n of toolbar.children)if(n!==previewButton)n.inert=false;previewButton.textContent='Предпросмотр';previewButton.setAttribute('aria-pressed','false');controls.hidden=!items.length;folderControls.hidden=!folderItems.length&&!area.querySelector('[data-folder-id]');scrollArea.scrollTop=top;return}
  if(previewLoading||area.getAttribute('contenteditable')==='false')return;previewLoading=true;
  try{await refreshMentions();await Promise.all([...mentionRequests]);if(disposed)return;const top=scrollArea.scrollTop;drawPreview();
   previewing=true;area.hidden=true;previewPanel.hidden=false;toolbar.classList.add('previewing');for(const n of toolbar.children)if(n!==previewButton)n.inert=true;controls.hidden=true;folderControls.hidden=true;previewButton.textContent='Вернуться к тексту';previewButton.setAttribute('aria-pressed','true');scrollArea.scrollTop=top
  }catch(e){toast(e.message,'error')}finally{previewLoading=false}
 },'secondary',true);
 previewButton.setAttribute?.('aria-pressed','false');previewButton.onmousedown=e=>e.preventDefault();
 function dispose(){disposed=true;clearTimeout(mentionTimer);mentionObserver?.disconnect();if(canHighlight){CSS.highlights.delete('sandpex-editor-active');CSS.highlights.delete('sandpex-editor-unknown')}}
 const toolbar=el('div',{class:'rich-toolbar'},fonts,size,tool('B','Жирный','bold'),tool('I','Курсив','italic'),tool('U','Подчёркнутый','underline'),canColor?color:null,emojiPicker(char=>command('insertText',char)),tool('Tx','Очистить оформление','removeFormat'),previewButton);
 return {row:el('div',{class:'field'},'Текст поста',el('div',{class:'rich-editor'},toolbar,controls,folderControls,scrollArea,el('div',{class:'rich-help'},previewHint,' · Перетащи фото или видео с компьютера или из альбома прямо в текст. Ctrl + клик по вложению — выбрать несколько.'))),input:{get value(){return serialize().text}},runs:()=>serialize().runs,bindAlbum,bindFolders,refreshMentions,dispose};
}
// Keep media and text in one flow, just like the editor. Inline formatting
// must never wrap an entire group of photos (which changes float/line layout).
export function formattedPost(post,renderText,grid,folders=[]){
 const p=el('div',{class:'formatted-post'}),media=new Map(),placed=new Set();for(const item of grid?.children||[]){const i=Number(item.dataset.mediaIndex);if(i){item.id='shot-'+post.id+'-'+i;media.set(i,item)}}
 const reference=(i)=>{const item=media.get(i);if(!item)return el('span',{class:'muted'},'Вложение недоступно');return el('a',{class:'textlink shot-ref',href:'#'+item.id,title:'Перейти к вложению '+i,onclick:e=>{e.preventDefault();item.scrollIntoView({block:'center',behavior:document.documentElement.dataset.performance==='low'?'instant':'smooth'});item.classList.add('pin-flash');setTimeout(()=>item.classList.remove('pin-flash'),1600)}},'тык ↗')};
 const textPart=(text,style)=>{if(text)p.append(styleText(el('span',{class:'post-text-part'},renderText(text)),style))};
 for(const segment of postSegments(post.body,post.formatting)){
  if(!segment.marker){textPart(segment.text,segment.style);continue}const m=segment.marker;
  if(m[5]){const f=folders.find(f=>f.post_id===post.id&&(f.ref_key||f.id)===m[5]);p.append(f?el('a',{class:'textlink shot-ref folder-post-ref',href:'gallery.html?folder='+encodeURIComponent(f.id)},'📁 '+f.title+' ↗'):el('span',{class:'muted'},'Папка недоступна'));continue}
  const i=Number(m[1]||m[4]||m[6]),item=media.get(i),kind=m[1]?'photo':m[6]?'video':'shot';
  if(kind!=='shot'&&item&&!placed.has(i)&&(!item.dataset.mediaKind||item.dataset.mediaKind===kind)){placed.add(i);const wrapper=el('span',{class:'post-inline inline-'+(m[2]||m[7])});wrapper.style.width=limitWidth(m[3]||m[8])+'%';const img=item.querySelector('img');if(img&&!img.getAttribute('width'))img.loading='eager';wrapper.append(item);p.append(wrapper)}else p.append(reference(i))
 }
 return p
}
