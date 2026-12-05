import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {replay,outcome,analyze,record,chooseBot,opposite,positionKey} from './engine.js';
import {validControl,clockRemaining} from './clock.js';
import {flagWinner} from './timeout.js';
const origin='https://m1chimoki.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sq=/^[a-h][1-8]$/;
function safeGame(g:any,uid:string){
 const {bonus_w,bonus_b,delta_w,delta_b,history,...rest}=g;
 const color=g.white_id===uid?'w':'b';
 const safeHistory=history.map(({analysis,...m}:any)=>g.mode==='training'&&m.color===color&&analysis?{...m,analysis}:m);
 return {...rest,server_now:Date.now(),history:safeHistory,...(g.status==='finished'?{bonus:g.winner==='draw'?0:g.white_id===uid?bonus_w:bonus_b,delta:g.white_id===uid?delta_w:delta_b}:{}),color:g.white_id===uid?'w':'b'};
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST'||req.headers.get('origin')&&req.headers.get('origin')!==origin)return reply({error:'Недоступно'},403);
 const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');if(!token)return reply({error:'Войдите в аккаунт'},401);
 const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_ANON_KEY')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 const auth=createClient(url,key,{...opts,global:{headers:{Authorization:'Bearer '+token}}}),admin=createClient(url,service,opts);
 try{
  // Charge the clock through receipt of the complete move, not the later
  // authorization, database, or engine processing time.
  const length=Number(req.headers.get('content-length')||0);if(length>8192)return reply({error:'Слишком большой запрос'},413);
  const reader=req.body?.getReader();let size=0;const chunks:Uint8Array[]=[];
  if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return reply({error:'Слишком большой запрос'},413)}chunks.push(value)}
  const receivedAt=Date.now(),bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  const input=JSON.parse(new TextDecoder().decode(bytes));if(!input||typeof input.action!=='string')throw Error('Некорректный запрос');
  const {data:{user},error:authError}=await auth.auth.getUser(token);if(authError||!user)return reply({error:'Сессия истекла'},401);
  const {data:member,error:memberError}=await auth.rpc('is_member');if(memberError||member!==true)return reply({error:'Войдите в действующий профиль SandPex'},403);
  const uid=user.id,action=input.action;
  const rpc=async(name:string,args:any)=>{const {data,error}=await admin.rpc(name,args);if(error)throw Error(error.message);return data};
  const timed=(g:any)=>g?.mode==='ranked'&&validControl(g.time_control);
  const started=(g:any)=>timed(g)&&!!g.turn_started_at;
  const expired=(g:any,at:number)=>g.status==='active'&&started(g)&&clockRemaining(g,g.clock_turn,at)===0;
  // A polling client adjudicates only after a short server-side grace so
  // a move received before the deadline can finish its rule/bonus calculation.
  // Moves themselves get no extra time.
  const pollCutoff=()=>Date.now()-1200;
  const fetchGame=async(id:string,fields='*')=>{
   const {data,error}=await admin.from('chess_games').select(fields).eq('id',id).or('white_id.eq.'+uid+',black_id.eq.'+uid).maybeSingle();
   if(error||!data)throw Error('Партия недоступна');return data as any;
  };
  const timeout=async(g:any,at:number)=>await rpc('chess_clock_save_v174',{
   p_uid:uid,p_game:g.id,p_revision:g.revision,p_action:'timeout',p_history:g.history,p_winner:null,p_reason:null,
   p_bonus:0,p_color:null,p_draw_by:null,p_received_at:new Date(at).toISOString(),p_flag_winner:flagWinner(g.history,g.clock_turn)
  });
  const expireOwn=async()=>{
   const {data,error}=await admin.from('chess_games').select('*').eq('mode','ranked').eq('status','active').not('time_control','is',null).or('white_id.eq.'+uid+',black_id.eq.'+uid).limit(1).maybeSingle();
   if(error)throw Error(error.message);
   if(data&&expired(data,pollCutoff()))await timeout(data,pollCutoff());
  };
  if(action==='player_stats'){if(!uuid.test(input.target||''))throw Error('Профиль не найден');return reply(await rpc('chess_profile_v175',{p_uid:uid,p_target:input.target}));}
  if(action==='lobby'){await expireOwn();return reply(await rpc('chess_lobby_v174',{p_uid:uid}));}
  if(action==='search'||action==='cancel_search'){
   const control=input.time_control??'standard';
   if(!validControl(control)||input.game!=null&&!uuid.test(input.game))throw Error('Некорректный режим');
   await expireOwn();
   return reply(await rpc('chess_match_v174',{p_uid:uid,p_action:action,p_control:control,p_game:input.game||null}));
  }
  if(['start','invite','accept','decline','cancel','rematch'].includes(action)){
    if(action==='start'&&(!Number.isInteger(input.level)||input.level<1||input.level>6))throw Error('Неизвестный уровень');
    const target=action==='rematch'?input.game:input.target,control=input.time_control??'standard';
    if(action!=='start'&&!uuid.test(target||'')||!validControl(control))throw Error('Некорректный запрос');
    if(action!=='start')await expireOwn();
    return reply(await rpc('chess_control_v174',{p_uid:uid,p_action:action,p_target:target||null,p_level:input.level||null,p_time_control:control}));
  }
  if(!uuid.test(input.game||''))throw Error('Партия не найдена');
  if(action==='get'&&Number.isInteger(input.known_revision)){
   const rev=await fetchGame(input.game,'id,revision,mode,status,white_id,black_id,time_control,clock_w_ms,clock_b_ms,clock_turn,turn_started_at,ready_mask');
   const needsReady=rev.status==='active'&&timed(rev)&&!rev.turn_started_at&&!(rev.ready_mask&(rev.white_id===uid?1:2));
   if(rev.revision===input.known_revision&&!needsReady&&!expired(rev,pollCutoff()))return reply({unchanged:true,revision:rev.revision,server_now:Date.now()});
  }
  let g=await fetchGame(input.game);
  if(action==='get'){
   if(g.status==='active'&&timed(g)&&!g.turn_started_at)g=await rpc('chess_ready_v174',{p_uid:uid,p_game:g.id});
   if(expired(g,pollCutoff()))g=await timeout(g,pollCutoff());
   return reply(safeGame(g,uid));
  }
  if(expired(g,receivedAt))return reply(safeGame(await timeout(g,receivedAt),uid));
  if(g.status!=='active')throw Error('Партия уже завершена');
  if(input.revision!==g.revision)throw Error('Партия изменилась. Обновите её');
  const color=g.white_id===uid?'w':'b';
  let history=g.history.map(({fen,...m}:any)=>m),winner=null,reason=null,bonus=0,drawBy=g.draw_by;
  if(action==='abort'){if(!timed(g)||g.turn_started_at)throw Error('Партия уже началась');}
  else if(action==='resign'){winner=opposite(color);reason='Сдался игрок';}
  else if(action==='offer_draw'){
    if(g.mode==='training'){winner='draw';reason='Согласованная ничья'}else{if(drawBy)throw Error('Нельзя предложить ничью');drawBy=uid;}
  }else if(action==='accept_draw'||action==='decline_draw'){
    if(g.mode!=='ranked'||!drawBy||drawBy===uid)throw Error('Нет предложения ничьей');if(action==='accept_draw'){winner='draw';reason='Согласованная ничья'}drawBy=null;
  }else if(action==='move'){
    if(timed(g)&&!g.turn_started_at)throw Error('Дождитесь подключения соперника');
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
    // Keep only the small private metrics needed for completed ranked statistics.
    const storedAnalysis=g.mode==='ranked'&&analysis?{label:analysis.label,expectedLoss:analysis.expectedLoss}:analysis;
    history=[...history,record(game,move,storedAnalysis)];
    let result=outcome(game);
    if(g.mode==='training'&&!result){
      const bot=chooseBot(game,g.level);if(!bot)throw Error('Бот не смог сделать ход');
      history.push(record(game,bot));result=outcome(game);
    }
    if(result){winner=result.winner;reason=result.reason}drawBy=null;
  }else throw Error('Неизвестное действие');
  const args={p_uid:uid,p_game:g.id,p_revision:g.revision,p_history:history,p_winner:winner,p_reason:reason,p_bonus:bonus,p_color:color,p_draw_by:drawBy};
  const updated=timed(g)?await rpc('chess_clock_save_v174',{...args,p_action:action,p_received_at:new Date(receivedAt).toISOString(),p_flag_winner:flagWinner(g.history,g.clock_turn)}):await rpc('chess_save',args);
  return reply(safeGame(updated,uid));
 }catch(e){return reply({error: e instanceof Error?e.message:'Не удалось выполнить действие'},400)}
});
