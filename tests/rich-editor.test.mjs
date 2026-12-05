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
 get children(){return this.childNodes.filter(n=>n.nodeType===1)}
 append(...nodes){for(const node of nodes.flat(Infinity)){if(node==null)continue;const n=node instanceof NodeMock?node:text(node);if(n.nodeType===11){this.append(...n.childNodes.slice());continue}n.remove();n.parentElement=this;this.childNodes.push(n);if(this.tagName==='SELECT'&&!this.value)this.value=n.value}}
 replaceChildren(...nodes){for(const n of this.childNodes)n.parentElement=null;this.childNodes=[];if(this.tagName==='SELECT')this.value='';this.append(...nodes)}
 remove(){if(this.parentElement){const p=this.parentElement;p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentElement=null}}
 replaceWith(n){const p=this.parentElement,i=p.childNodes.indexOf(this);this.remove();p.insert(i,n)}
 insert(i,n){const list=n.nodeType===11?n.childNodes.slice():[n];for(const child of list){child.remove();child.parentElement=this;pInsert(this.childNodes,i++,child)}}
 contains(n){return n===this||this.childNodes.some(c=>c.contains(n))}
 matches(s){if(s.startsWith('.'))return this.classes.has(s.slice(1));if(s==='[data-media-id]')return !!this.dataset.mediaId;if(s==='[data-kind="photo"]')return this.dataset.kind==='photo';return this.tagName===s.toUpperCase()}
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
const context={el,btn:(label,fn)=>el('button',{onclick:fn},label),state:{staff:false},emojiPicker:()=>null,toast:()=>{},dialog,fontOptions:{system:'system-ui'},fontLabels:{system:'System'},styleText:n=>n,document,NodeFilter:{SHOW_TEXT:4},getSelection:()=>selection,requestAnimationFrame};
vm.createContext(context);
const source=fs.readFileSync(new URL('../assets/rich-editor.js',import.meta.url),'utf8').replace(/^import .*;\s*$/gm,'').replace(/export function /g,'function ');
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
