import {$,el,btn,notice,empty,toast,working,state,init,subscribe,installHeader,query,rpc,copyLink,safeError} from './common.js?v=78';
import {renderGallery,folderUrl,GALLERY_BUCKET} from './gallery.js?v=83';
const params=new URLSearchParams(location.search),folderId=params.get('folder'),initialPath=params.get('photo'),main=$('gallery-main'),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;let generation=0,lastAuth;
async function load(){
 const version=++generation;main.replaceChildren(notice('Загрузка папки…'));
 try{
  if(!uuid.test(folderId||''))throw Error('Папка не найдена');
  const {data:folder}=await query(state.db.from('post_folders').select('*,post:posts!inner(id,title,author_id,status)').eq('id',folderId).maybeSingle());
  if(!folder)throw Error('Папка не найдена или недоступна');
  const post=folder.post;if(!post)throw Error('Пост недоступен');
  if(version!==generation)return;
  document.title=folder.title+' · SandPex';const postUrl='saddit.html?post='+post.id;
  const actions=el('div',{class:'row'},el('a',{class:'btn secondary',href:postUrl},'← К посту'),btn('Поделиться',()=>copyLink(folderUrl(folder.id)),'secondary'));
  const gallery=el('section',{class:'gallery-panel panel'});main.replaceChildren(el('div',{class:'gallery-heading'},el('div',{class:'eyebrow'},'ФОТОАРХИВ SANDPEX'),el('h1',{},folder.title),el('p',{class:'muted'},'Пост: ',el('a',{class:'textlink',href:postUrl},post.title),' · '+folder.image_count+' фото'),actions),gallery);renderGallery(folder,post,gallery,initialPath);
 }catch(e){if(version===generation)main.replaceChildren(notice(safeError(e),'error'),el('a',{class:'btn secondary',href:'saddit.html'},'К воспоминаниям'),btn('Повторить',load))}
}
installHeader();subscribe(()=>{if(!state.ready)return;if(!state.db){main.replaceChildren(notice('Не удалось подключиться к фотоархиву','error'),btn('Повторить',()=>location.reload()));return}const key=JSON.stringify([state.user?.id||'anon',state.profile?.id,state.profile?.verified,state.profile?.restricted,state.admin,state.staff,state.terms,state.confirmed]);if(key!==lastAuth){lastAuth=key;load()}});init();
