import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {replay,outcome,analyze,record,chooseBot,opposite,positionKey} from './engine.js';
const origin='https://m1chimoki.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sq=/^[a-h][1-8]$/;
function safeGame(g:any,uid:string){
 const {bonus_w,bonus_b,delta_w,delta_b,history,...rest}=g;
 const color=g.white_id===uid?'w':'b';
 const safeHistory=history.map(({analysis,...m}:any)=>g.mode==='training'&&m.color===color&&analysis?{...m,analysis}:m);
 return {...rest,history:safeHistory,...(g.status==='finished'?{bonus:g.winner==='draw'?0:g.white_id===uid?bonus_w:bonus_b,delta:g.white_id===uid?delta_w:delta_b}:{}),color:g.white_id===uid?'w':'b'};
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST'||req.headers.get('origin')&&req.headers.get('origin')!==origin)return reply({error:'Недоступно'},403);
 const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');if(!token)return reply({error:'Войдите в аккаунт'},401);
 const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_ANON_KEY')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 const auth=createClient(url,key,{...opts,global:{headers:{Authorization:'Bearer '+token}}}),admin=createClient(url,service,opts);
 try{
  const {data:{user},error:authError}=await auth.auth.getUser(token);if(authError||!user)return reply({error:'Сессия истекла'},401);
  const {data:member,error:memberError}=await auth.rpc('is_member');if(memberError||member!==true)return reply({error:'Войдите в действующий профиль SandPex'},403);
  const input=await req.json();if(!input||typeof input.action!=='string')throw Error('Некорректный запрос');
  const uid=user.id,action=input.action;
  const rpc=async(name:string,args:any)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Error(error.message);return data};
  if(action==='lobby')return reply(await rpc('chess_lobby',{p_uid:uid}));
  if(action==='rematch'){
    if(!uuid.test(input.game||''))throw Error('Партия не найдена');
    const {data:previous,error:previousError}=await admin.from('chess_games').select('white_id,black_id').eq('id',input.game).eq('mode','ranked').eq('status','finished').or('white_id.eq.'+uid+',black_id.eq.'+uid).maybeSingle();
    if(previousError||!previous)throw Error('Партия недоступна');
    const opponent=previous.white_id===uid?previous.black_id:previous.white_id;
    // Use existing protected invitations: the other player must accept, and
    // ordinary friendship, blocks, unlock and active-game checks still apply.
    const {data:invite,error:inviteError}=await admin.from('chess_invites').select('id,sender_id,recipient_id').eq('status','pending').gt('created_at',new Date(Date.now()-7*86400000).toISOString()).or('and(sender_id.eq.'+uid+',recipient_id.eq.'+opponent+'),and(sender_id.eq.'+opponent+',recipient_id.eq.'+uid+')').maybeSingle();
    if(inviteError)throw Error('Не удалось проверить приглашение');
    if(invite?.sender_id===uid)return reply({ok:true});
    return reply(await rpc('chess_control',{p_uid:uid,p_action:invite?'accept':'invite',p_target:invite?invite.id:opponent,p_level:null}));
  }
  if(['start','invite','accept','decline','cancel'].includes(action)){
    if(action==='start'&&(!Number.isInteger(input.level)||input.level<1||input.level>3))throw Error('Неизвестный уровень');
    if(action!=='start'&&!uuid.test(input.target||''))throw Error('Некорректный запрос');
    return reply(await rpc('chess_control',{p_uid:uid,p_action:action,p_target:input.target||null,p_level:input.level||null}));
  }
  if(!uuid.test(input.game||''))throw Error('Партия не найдена');
  const memberGame=()=>admin.from('chess_games').select('revision').eq('id',input.game).or('white_id.eq.'+uid+',black_id.eq.'+uid);
  if(action==='get'&&Number.isInteger(input.known_revision)){
    const {data:rev,error:revError}=await memberGame().maybeSingle();
    if(revError||!rev)throw Error('Партия недоступна');
    if(rev.revision===input.known_revision)return reply({unchanged:true,revision:rev.revision});
  }
  const {data:g,error}=await admin.from('chess_games').select('*').eq('id',input.game).or('white_id.eq.'+uid+',black_id.eq.'+uid).maybeSingle();
  if(error||!g)throw Error('Партия недоступна');
  if(action==='get')return reply(safeGame(g,uid));
  if(g.status!=='active')throw Error('Партия уже завершена');
  if(input.revision!==g.revision)throw Error('Партия изменилась. Обновите её');
  const color=g.white_id===uid?'w':'b';
  let history=g.history.map(({fen,...m}:any)=>m),winner=null,reason=null,bonus=0,drawBy=g.draw_by;
  if(action==='resign'){winner=opposite(color);reason='Сдался игрок';}
  else if(action==='offer_draw'){
    if(g.mode==='training'){winner='draw';reason='Согласованная ничья'}else{if(drawBy)throw Error('Нельзя предложить ничью');drawBy=uid;}
  }else if(action==='accept_draw'||action==='decline_draw'){
    if(g.mode!=='ranked'||!drawBy||drawBy===uid)throw Error('Нет предложения ничьей');if(action==='accept_draw'){winner='draw';reason='Согласованная ничья'}drawBy=null;
  }else if(action==='move'){
    const m=input.move;
    if(!m||typeof m.from!=='string'||typeof m.to!=='string'||!sq.test(m.from)||!sq.test(m.to)||m.promotion!==undefined&&!['q','r','b','n'].includes(m.promotion))throw Error('Некорректный ход');
    const priorPositions=new Set<string>(),game=replay(history,priorPositions);if(game.turn()!==color||outcome(game))throw Error('Сейчас не ваш ход');
    const move={from:m.from,to:m.to,...(m.promotion?{promotion:m.promotion}:{})};
    // Training feedback can be calculated locally in a worker. It never grants
    // rating or progress; authoritative move validation and the bot stay here.
    const analysis=g.mode==='ranked'||input.local_analysis!==true?analyze(game,move,history.length):undefined;
    // Ranked feedback is never returned per move. Bonus is calculated by the server.
    // Repeated positions are not bonus-eligible to discourage farming.
    if(g.mode==='ranked'){
       if(!priorPositions.has(positionKey(game)))bonus=analysis!.bonus;
    }
    history=[...history,record(game,move,g.mode==='training'?analysis:undefined)];
    let result=outcome(game);
    if(g.mode==='training'&&!result){
      const bot=chooseBot(game,g.level);if(!bot)throw Error('Бот не смог сделать ход');
      history.push(record(game,bot));result=outcome(game);
    }
    if(result){winner=result.winner;reason=result.reason}drawBy=null;
  }else throw Error('Неизвестное действие');
  const updated=await rpc('chess_save',{p_uid:uid,p_game:g.id,p_revision:g.revision,p_history:history,p_winner:winner,p_reason:reason,p_bonus:bonus,p_color:color,p_draw_by:drawBy});
  return reply(safeGame(updated,uid));
 }catch(e){return reply({error: e instanceof Error?e.message:'Не удалось выполнить действие'},400)}
});
