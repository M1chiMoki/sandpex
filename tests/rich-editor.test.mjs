import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// A DOM/Range harness exercises actual editor handlers, including the browser
// focus-scroll failure and a delayed layout scroll. No server is involved.
class NodeMock {
 constructor(tag,attrs={},children=[]){
  this.tagName=tag.toUpperCase();this.nodeType=tag==='#text'?3:tag==='#fragment'?11:1;
  this.attrs={...attrs};this.dataset={};this.style={fontWeight:'',fontStyle:'',textDecoration:'',fontFamily:'',fontSize:'',color:''};this.childNodes=[];this.parentElement=null;
  this.scrollTop=0;this.scrollLeft=0;this.value=attrs.value||'';this.disabled=!!attrs.disabled;this.hidden=!!attrs.hidden;this.checked=false;this.handlers=new Map();
  this.classes=new Set((attrs.class||'').split(' ').filter(Boolean));this.classList={add:k=>this.classes.add(k),remove:k=>this.classes.delete(k)};
  for(const [k,v] of Object.entries(attrs)){if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,s)=>s.toUpperCase())]=String(v);if(k.startsWith('on')&&typeof v==='function')this.addEventListener(k.slice(2),v)}
  this.append(...children);
 }
 get isConnected(){return this===page||!!this.parentElement?.isConnected}
 get textContent(){return this.nodeType===3?this.nodeValue||'':this.childNodes.map(n=>n.textContent).join('')}
 set textContent(v){if(this.nodeType===3)this.nodeValue=String(v);else this.replaceChildren(text(v))}
 get className(){return [...this.classes].join(' ')}
 set className(v){this.classes=new Set(v.split(' '))}
 getAttribute(k){return this.attrs[k]??null}
 setAttribute(k,v){this.attrs[k]=String(v)}
 get children(){return this.childNodes.filter(n=>n.nodeType===1)}
 append(...nodes){for(const node of nodes.flat(Infinity)){if(node==null)continue;const n=node instanceof NodeMock?node:text(node);if(n.nodeType===11){this.append(...n.childNodes.slice());continue}n.remove();n.parentElement=this;this.childNodes.push(n);if(this.tagName==='SELECT'&&!this.value)this.value=n.value}}
 replaceChildren(...nodes){for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];if(this.tagName==='SELECT')this.value='';this.append(...nodes)}
 remove(){if(this.parentElement){const p=this.parentElement;p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentElement=null}}
 replaceWith(n){const p=this.parentElement,i=p.childNodes.indexOf(this);this.remove();p.insert(i,n)}
 insert(i,n){const list=n.nodeType===11?n.childNodes.slice():[n];for(const child of list){child.remove();child.parentElement=this;pInsert(this.childNodes,i++,child)}}
 contains(n){return n===this||this.childNodes.some(c=>c.contains(n))}
 matches(s){if(s.startsWith('.'))return this.classes.has(s.slice(1));if(s==='[data-media-id]')return !!this.dataset.mediaId;if(s==='[data-folder-id]')return !!this.dataset.folderId;if(s==='[data-kind="photo"]')return this.dataset.kind==='photo';return this.tagName===s.toUpperCase()}
 closest(s){return this.matches(s)?this:this.parentElement?.closest(s)||null}
 querySelectorAll(s){return this.childNodes.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)])}
 querySelector(s){return this.querySelectorAll(s)[0]||null}
 addEventListener(name,fn){if(!this.handlers.has(name))this.handlers.set(name,new Set());this.handlers.get(name).add(fn)}
 removeEventListener(name,fn){this.handlers.get(name)?.delete(fn)}
 emit(name){for(const fn of [...(this.handlers.get(name)||[])])fn({preventDefault(){}});this['on'+name]?.({preventDefault(){}})}
 click(){if(!this.disabled)this.emit('click')}
 scrollTo({top,left}){this.scrollTop=top;this.scrollLeft=left}
 focus(opts){focusOptions=opts;this.scrollTop=0;outer.scrollTop=0;page.scrollTop=0;requestAnimationFrame(()=>{this.scrollTop=0;outer.scrollTop=0;page.scrollTop=0})}
}
function pInsert(list,i,n){list.splice(i,0,n)}
const text=v=>{const n=new NodeMock('#text');n.nodeValue=String(v);return n};
const el=(tag,attrs,...children)=>new NodeMock(tag,attrs,children);
class RangeMock{
 constructor(n=null,a=0,b=a,end=n){this.startContainer=n;this.startOffset=a;this.endContainer=end;this.endOffset=b}
 cloneRange(){return new RangeMock(this.startContainer,this.startOffset,this.endOffset,this.endContainer)}
 selectNodeContents(n){this.startContainer=this.endContainer=n;this.startOffset=0;this.endOffset=n.nodeType===3?n.nodeValue.length:n.childNodes.length}
 collapse(start=true){if(start){this.endContainer=this.startContainer;this.endOffset=this.startOffset}else{this.startContainer=this.endContainer;this.startOffset=this.endOffset}}
 getBoundingClientRect(){return {left:125,top:140,width:0,height:18}}
 setStart(n,o){this.startContainer=n;this.startOffset=o}
 setEnd(n,o){this.endContainer=n;this.endOffset=o}
 setStartBefore(n){this.startContainer=n.parentElement;this.startOffset=n.parentElement.childNodes.indexOf(n)}
 setStartAfter(n){this.startContainer=n.parentElement;this.startOffset=n.parentElement.childNodes.indexOf(n)+1}
 insertNode(n){const p=this.startContainer;if(p.nodeType===3){const parent=p.parentElement,i=parent.childNodes.indexOf(p),suffix=text(p.nodeValue.slice(this.startOffset));p.nodeValue=p.nodeValue.slice(0,this.startOffset);parent.insert(i+1,suffix);parent.insert(i+1,n)}else p.insert(this.startOffset,n)}
}
const page=el('html'),outer=el('dialog'),body=el('body');page.append(body);body.append(outer);
let activeRange=null,frames=[],focusOptions,lastDialog;
const selection={get rangeCount(){return activeRange?1:0},get anchorNode(){return activeRange?.startContainer},get focusNode(){return activeRange?.endContainer},getRangeAt(){return activeRange},removeAllRanges(){activeRange=null},addRange(r){activeRange=r}};
function requestAnimationFrame(fn){frames.push(fn)}
function flush(){const next=frames;frames=[];for(const fn of next)fn()}
function dialog(){const d=el('dialog'),b=el('div');body.append(d);d.append(b);lastDialog=d;outer.scrollTop=0;return {body:b,dialog:d,close(){outer.scrollTop=0;d.emit('close');d.remove()}}}
const document={scrollingElement:page,createRange:()=>new RangeMock(),createDocumentFragment:()=>el('#fragment'),createTextNode:text,createTreeWalker(root){const list=root.querySelectorAll('#text');let i=0;return {nextNode(){this.currentNode=list[i++];return !!this.currentNode}}}};
const context={el,videoAttachment:(p,u)=>el('div',{class:'video-attachment'},el('video',{src:u})),btn:(label,fn)=>el('button',{onclick:fn},label),state:{staff:false},emojiPicker:()=>null,toast:()=>{},dialog,fontOptions:{system:'system-ui'},fontLabels:{system:'System'},styleText:n=>n,document,NodeFilter:{SHOW_TEXT:4},getSelection:()=>selection,requestAnimationFrame,setTimeout,clearTimeout};
vm.createContext(context);
const source=fs.readFileSync(new URL('../assets/rich-editor.js',import.meta.url),'utf8').replace(/^import .*;\s*$/gm,'').replace(/export (function|const) /g,'$1 ');
vm.runInContext(source+'\nthis.richEditor=richEditor;',context);
const ed=context.richEditor('First paragraph. Second paragraph. Final paragraph.');
outer.append(ed.row);
const area=ed.row.querySelector('.rich-area');
const button=(root,label)=>root.querySelectorAll('button').find(n=>n.textContent===label);
const items=[{id:'a',type:'image/png',name:'A.png',url:'blob:a',imageWidth:1200,imageHeight:800},{id:'v',type:'video/mp4',name:'V.mp4',url:'blob:v'},{id:'b',type:'image/jpeg',name:'B.jpg',url:'blob:b'},{id:'c',type:'image/png',name:'C.png',url:'blob:c'}];
let listen;ed.bindAlbum({onChange(fn){listen=fn;fn(items,'special')}});flush();
function setupScroll(){area.scrollTop=200;outer.scrollTop=345;page.scrollTop=55;area.scrollLeft=8}
function assertScroll(){assert.equal(area.scrollTop,200);assert.equal(outer.scrollTop,345);assert.equal(page.scrollTop,55);assert.equal(area.scrollLeft,8)}
function selectRange(n,a,b=a){activeRange=new RangeMock(n,a,b);area.emit('mouseup')}
setupScroll();selectRange(area.childNodes[0],0,16);
button(ed.row,'Вставить фото').click();assertScroll();flush();assertScroll();
assert.equal(focusOptions.preventScroll,true);
assert.equal(ed.input.value,'First paragraph.[[photo:1:left:45]]  Second paragraph. Final paragraph.');
assert.equal(area.querySelector('img').style.aspectRatio,'auto 1200 / 800');
const multi=button(ed.row,'Выбрать несколько фото');
assert(multi&&!multi.hidden);
setupScroll();multi.click();const picker=lastDialog;
assertScroll();assert.equal(picker.querySelectorAll('input').length,3,'no video in selection');
assert.equal(picker.querySelectorAll('input')[0].disabled,true,'embedded photo is not duplicated');
assert(button(picker,'Вставить выбранные').disabled);
button(picker,'Выбрать все').click();
assert(button(picker,'Вставить фото (2)'));
button(picker,'Снять выбор').click();assert(button(picker,'Вставить выбранные').disabled);
button(picker,'Выбрать все').click();
button(picker,'Вставить фото (2)').click();assertScroll();flush();assertScroll();
assert.deepEqual(area.querySelectorAll('[data-kind="photo"]').map(n=>n.dataset.mediaId),['a','b','c']);
assert.equal(ed.input.value.replace(/\[\[photo:[^\]]+\]\]/g,'').replace(/ +/g,' '),'First paragraph. Second paragraph. Final paragraph.');
assert.match(ed.input.value,/\[\[photo:3:left:45\]\] \[\[photo:4:left:45\]\]/);
assert(area.contains(selection.focusNode));
const before=ed.input.value;
setupScroll();multi.click();button(lastDialog,'Отмена').click();flush();assertScroll();assert.equal(ed.input.value,before);
listen(items,'classic');flush();assert(multi.hidden);assert.equal(ed.input.value,before,'changing album mode preserves post');
listen(items,'special');flush();assert(!multi.hidden);
console.log('PASS rich editor: single + multi insertion, saved text/caret, nested scroll, delayed focus, cancel, album mode');

// Published renderer uses the same direct text/media flow as the editor,
// including indices above 99, rather than wrapping images in formatted spans.
vm.runInContext('this.formattedPost=formattedPost;',context);
const grid=el('div'),image1=el('div',{'data-media-index':1},el('img',{src:'blob:1',width:1200,height:800})),image101=el('div',{'data-media-index':101},el('img',{src:'blob:101'}));
grid.append(image1,image101);
const bodyText='First [[photo:101:inline:80]] second [[photo:1:left:45]] end';
const published=context.formattedPost({id:'test',body:bodyText,formatting:[{text:bodyText,style:{bold:true}}]},v=>text(v),grid);
assert.equal(published.children.length,5,'direct flow: text/photo/text/photo/text');
assert.equal(published.children[1].children[0],image101);
assert.equal(published.children[1].style.width,'80%');
assert.equal(published.children[3].children[0],image1);
assert.equal(grid.children.length,0);
assert(!published.textContent.includes('[[photo:'));
console.log('PASS published photo flow, formatted text, media indices above 99');

// The draft folder key survives renaming and is resolved only within its own post.
const key='12345678-1234-4123-a123-123456789abc',folder={id:'folder-real-id',post_id:'post-id',ref_key:key,title:'Первый альбом'};
const marker='[[folder:'+key+']]';
const folderEd=context.richEditor('Before '+marker+' after');outer.append(folderEd.row);folderEd.bindFolders([folder]);flush();
const folderArea=folderEd.row.querySelector('.rich-area');
assert.match(folderArea.textContent,/Первый альбом/);
assert.equal(folderEd.input.value,'Before '+marker+' after');
folderEd.bindFolders([{...folder,title:'Новое название'}]);flush();
assert.match(folderArea.textContent,/Новое название/);assert.equal(folderEd.input.value,'Before '+marker+' after');
folderEd.bindFolders([]);flush();assert.match(folderArea.textContent,/Папка недоступна/);
const linkPost=context.formattedPost({id:'post-id',body:marker},text,el('div'),[folder]);
assert.equal(linkPost.querySelector('a').getAttribute('href'),'gallery.html?folder=folder-real-id');
assert(!context.formattedPost({id:'foreign',body:marker},text,el('div'),[folder]).querySelector('a'));
const insertFolderEd=context.richEditor('Here');outer.append(insertFolderEd.row);insertFolderEd.bindFolders([folder]);flush();
button(insertFolderEd.row,'Вставить ссылку на папку').click();flush();assert.equal(insertFolderEd.input.value,'Here'+marker);
console.log('PASS folder draft reference hydration, insertion, renaming, removal and post scoping');

// Drop multiple files at the exact caret; move existing album photos without duplicating.
const dragEd=context.richEditor('Left right');outer.append(dragEd.row);
const dragArea=dragEd.row.querySelector('.rich-area');
let dragItems=[],dragListener,dragMode='classic';
const dragAlbum={getDragItems(){return dragItems},onChange(fn){dragListener=fn;fn(dragItems,dragMode)},setMode(m){dragMode=m;dragListener(dragItems,m)},addFiles(files,{inline}){assert.equal(inline,true);dragItems=files.map((f,i)=>({...f,id:'new'+i,url:'blob:new'+i,imageWidth:1200,imageHeight:i?1200:600}));dragMode='special';dragListener(dragItems,dragMode);return dragItems}};
dragEd.bindAlbum(dragAlbum);flush();
const dropEvent=(types,files=[],data={})=>({clientX:125,clientY:149,preventDefault(){this.prevented=true},stopPropagation(){},dataTransfer:{types,files,getData:k=>data[k]||''}});
document.caretRangeFromPoint=()=>new RangeMock(dragArea.childNodes[0],4);
const filesEvent=dropEvent(['Files'],[{type:'image/png',name:'A.png'},{type:'image/jpeg',name:'B.jpg'}]);
dragArea.ondragover(filesEvent);assert(filesEvent.prevented);assert.equal(dragArea.querySelectorAll('.editor-drop-image').length,2);
assert.equal(dragArea.querySelector('.editor-drop-image').style.width,'45%');
assert.equal(dragArea.querySelector('.editor-drop-surface').style.aspectRatio,'4 / 3');
assert.equal(dragEd.input.value,'Left right','the ghost is excluded from serialization');
dragArea.ondrop(filesEvent);flush();assert.equal(dragArea.querySelector('.editor-drop-marker'),null);
assert.equal(dragEd.input.value,'Left[[photo:1:inline:45]] [[photo:2:inline:45]]  right');
assert.equal(dragMode,'special');
document.caretRangeFromPoint=()=>new RangeMock(dragArea,dragArea.childNodes.length);
const albumEvent=dropEvent(['application/x-sandpex-album-list'],[],{'application/x-sandpex-album-list':JSON.stringify(['new0','new1'])});
dragArea.ondragover(albumEvent);assert.deepEqual(dragArea.querySelectorAll('.editor-drop-surface').map(n=>n.style.aspectRatio),['1200 / 600','1200 / 1200']);
dragArea.ondrop(albumEvent);flush();
assert.deepEqual(dragArea.querySelectorAll('[data-kind="photo"]').map(n=>n.dataset.mediaId),['new0','new1']);
assert.match(dragEd.input.value,/right\[\[photo:1:inline:45\]\] \[\[photo:2:inline:45\]\]$/);
assert.equal(dragEd.input.value.replace(/\[\[photo:[^\]]+\]\]/g,'').replace(/ +/g,' ').trim(),'Left right');
console.log('PASS multi-file drop, full-size image ghosts, mode switch and album move without duplicated images or lost text');

// Formatting runs, media markers and mentions share a single parse across
// both the post and the editable representation, including legacy split runs.
vm.runInContext('this.postSegments=postSegments;this.editorTokenRanges=editorTokenRanges;this.postTokenRegex=postTokenRegex;',context);
const splitBody='A [[photo:1:left:40]] B @MrSmaylik #SandPex';
const splitRuns=[{text:'A [[photo:1:',style:{bold:true}},{text:'left:40]] B @Mr',style:{}},{text:'Smaylik #SandPex',style:{italic:true}}];
assert.equal(splitRuns.map(r=>r.text).join(''),splitBody);
const segments=context.postSegments(splitBody,splitRuns);
assert.equal(segments.map(r=>r.text).join(''),splitBody);
assert.equal(segments.filter(r=>r.marker).length,1);
assert(segments.some(r=>r.text==='@MrSmaylik'));assert(segments.some(r=>r.text==='#SandPex'));
const splitEd=context.richEditor(splitBody,splitRuns);outer.append(splitEd.row);splitEd.bindAlbum({onChange(fn){fn(items,'special')}});flush();
const splitArea=splitEd.row.querySelector('.rich-area'),splitPhoto=splitArea.querySelector('[data-kind="photo"]');
assert.equal(splitPhoto.parentElement,splitArea,'media must be direct child, not nested in a styled text run');
assert.equal(splitPhoto.style.width,'40%');
const splitGrid=el('div',{},el('div',{'data-media-index':1},el('img',{src:'blob:a'})));
const splitPublished=context.formattedPost({id:'split',body:splitBody,formatting:splitRuns},text,splitGrid);
assert.equal(splitPublished.querySelector('.post-inline').style.width,'40%');
const tokens=context.editorTokenRanges(splitArea);assert.deepEqual(Array.from(tokens,x=>x.token),['@MrSmaylik','#SandPex']);
const across=el('div',{},text('@Mr'),el('b',{},'Smaylik'),text(' #SandPex https://example.test/a#not-a-tag'),el('span',{'data-media-id':'x'},'@IGNORE'));
assert.deepEqual(Array.from(context.editorTokenRanges(across),x=>x.token),['@MrSmaylik','#SandPex','https://example.test/a#not-a-tag']);
console.log('PASS shared marker and tag parsing across formatting runs, float width and no false tags inside media or URLs');
// Real range highlighting does not inject formatting or modify the caret.
const registry=new Map();context.CSS={highlights:registry};context.Highlight=Set;
const found={id:'p1',nickname:'MrSmaylik',verified:true};
const queries=[];
const tagEd=context.richEditor('Привет @MrSmaylik @Nobody #SandPex',[],{lookupMentions:async names=>{queries.push(Array.from(names));return {p1:found}}});
outer.append(tagEd.row);await tagEd.refreshMentions();flush();
assert.deepEqual(queries[0],['mrsmaylik','nobody']);
assert.equal(registry.get('sandpex-editor-active').size,2);
assert.equal(registry.get('sandpex-editor-unknown').size,1);
assert.equal(tagEd.input.value,'Привет @MrSmaylik @Nobody #SandPex');await tagEd.refreshMentions();assert.equal(queries.length,1,'known and missing nicknames are cached');
const previewBtn=button(tagEd.row,'Предпросмотр');
await [...previewBtn.handlers.get('click')][0]({preventDefault(){}});
assert(tagEd.row.querySelector('.rich-area').hidden);
assert(!tagEd.row.querySelector('.rich-published-preview').hidden);
assert.equal(tagEd.row.querySelector('.formatted-post').textContent,tagEd.input.value);
await [...previewBtn.handlers.get('click')][0]({preventDefault(){}});
assert(!tagEd.row.querySelector('.rich-area').hidden);
assert.equal(tagEd.input.value,'Привет @MrSmaylik @Nobody #SandPex');
tagEd.dispose();assert(!registry.has('sandpex-editor-active'));
console.log('PASS asynchronous case-insensitive profile validation, pink active tags, unknown mentions, cache and unchanged saved text');

// Video is a first-class inline attachment with its own persistent marker.
const videoEd=context.richEditor('Before after');outer.append(videoEd.row);videoEd.bindAlbum({onChange(fn){fn(items,'special')}});flush();
const videoArea=videoEd.row.querySelector('.rich-area'),pickerV=videoEd.row.querySelectorAll('select').find(n=>n.getAttribute('aria-label')==='Вложение');
pickerV.value='v';pickerV.onchange();assert(button(videoEd.row,'Вставить видео'));activeRange=new RangeMock(videoArea.childNodes[0],6);videoArea.emit('mouseup');button(videoEd.row,'Вставить видео').click();flush();assert.match(videoEd.input.value,/\[\[video:2:left:45\]\]/);assert(videoArea.querySelector('video'));
const reloadVideo=context.richEditor(videoEd.input.value);outer.append(reloadVideo.row);reloadVideo.bindAlbum({onChange(fn){fn(items,'special')}});flush();assert.equal(reloadVideo.input.value,videoEd.input.value);assert(reloadVideo.row.querySelector('video'));
const videoGrid=el('div'),videoItem=el('div',{'data-media-index':2,'data-media-kind':'video'},el('video'));videoGrid.append(videoItem);
const videoPublished=context.formattedPost({id:'video-post',body:videoEd.input.value},text,videoGrid);
assert.equal(videoGrid.children.length,0);assert(videoPublished.querySelector('video'));assert.equal(videoPublished.children[1].style.width,'45%');
console.log('PASS inline video button, placement, save/reopen and published playback');

const classicVideo=context.richEditor('Video from classic album');outer.append(classicVideo.row);let classicListener,classicMode='classic';classicVideo.bindAlbum({onChange(fn){classicListener=fn;fn(items,classicMode)},setMode(m){classicMode=m;classicListener(items,m)}});flush();
const classicSelect=classicVideo.row.querySelectorAll('select').find(n=>n.getAttribute('aria-label')==='Вложение');classicSelect.value='v';classicSelect.onchange();const classicInsert=button(classicVideo.row,'Вставить видео');assert(!classicInsert.hidden);classicInsert.click();flush();assert.equal(classicMode,'special');assert.match(classicVideo.input.value,/\[\[video:2:left:45\]\]/);
console.log('PASS video insertion automatically enables inline mode from a classic album');
