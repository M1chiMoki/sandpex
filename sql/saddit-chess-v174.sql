-- SandPex 1.7.4: additive, time-controlled ranked matchmaking.
begin;
alter table public.chess_games
 add column if not exists time_control text check(time_control in ('blitz','standard','long')),
 add column if not exists clock_w_ms bigint check(clock_w_ms>=0),
 add column if not exists clock_b_ms bigint check(clock_b_ms>=0),
 add column if not exists clock_turn text check(clock_turn in ('w','b')),
 add column if not exists turn_started_at timestamptz,
 add column if not exists ready_mask smallint not null default 0 check(ready_mask between 0 and 3);
alter table public.chess_invites
 add column if not exists rematch_game_id uuid references public.chess_games(id) on delete cascade,
 add column if not exists time_control text not null default 'standard' check(time_control in ('blitz','standard','long'));
create table if not exists public.chess_match_queue (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 time_control text not null check(time_control in ('blitz','standard','long')),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 previous_game_id uuid references public.chess_games(id) on delete set null
);
alter table public.chess_match_queue enable row level security;
revoke all on public.chess_match_queue from public,anon,authenticated;
grant select,insert,update,delete on public.chess_match_queue to service_role;
create index if not exists chess_v174_queue_expiry on public.chess_match_queue(expires_at);
create index if not exists chess_v174_queue_mode on public.chess_match_queue(time_control,created_at);

create or replace function sandpex_private.chess_queue_counts_v174() returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('blitz',count(*) filter(where q.time_control='blitz'),
 'standard',count(*) filter(where q.time_control='standard'),'long',count(*) filter(where q.time_control='long'))
 from public.chess_match_queue q join public.profiles p on p.id=q.user_id and not p.restricted
 join public.chess_progress c on c.user_id=q.user_id and c.cleared=3 where q.expires_at>now()
$$;
create or replace function sandpex_private.chess_new_ranked_v174(p_white uuid,p_black uuid,p_control text)
returns uuid language plpgsql set search_path='' as $$
declare gid uuid; base_ms bigint;
begin
 base_ms:=case p_control when 'blitz' then 60000 when 'standard' then 600000 when 'long' then 1800000 else null end;
 if base_ms is null then raise exception 'Неизвестный режим';end if;
 -- Clock starts only once both players have opened the board.
 insert into public.chess_games(mode,white_id,black_id,time_control,clock_w_ms,clock_b_ms,clock_turn)
 values('ranked',p_white,p_black,p_control,base_ms,base_ms,'w') returning id into gid;
 return gid;
end $$;
revoke all on function sandpex_private.chess_queue_counts_v174(),sandpex_private.chess_new_ranked_v174(uuid,uuid,text) from public,anon,authenticated;

create or replace function public.chess_match_v174(p_uid uuid,p_action text,p_control text default 'standard',p_game uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare gid uuid; opponent uuid; prior_opponent uuid; own_rating integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(42386712);
 if p_uid is null or not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 if not exists(select 1 from public.chess_progress where user_id=p_uid and cleared=3) then raise exception 'Сначала пройдите три уровня';end if;
 delete from public.chess_match_queue where expires_at<=now();
 select id into gid from public.chess_games where mode='ranked' and status='active' and p_uid in(white_id,black_id) limit 1;
 if found then
  delete from public.chess_match_queue where user_id=p_uid;
  return jsonb_build_object('game_id',gid,'queue_counts',sandpex_private.chess_queue_counts_v174());
 end if;
 if p_action='cancel_search' then
  delete from public.chess_match_queue where user_id=p_uid;
  return jsonb_build_object('searching',null,'queue_counts',sandpex_private.chess_queue_counts_v174());
 end if;
 if p_action<>'search' or p_control is null or p_control not in('blitz','standard','long') then raise exception 'Неизвестный режим';end if;
 if p_game is not null then
  select case when white_id=p_uid then black_id else white_id end into prior_opponent from public.chess_games
  where id=p_game and mode='ranked' and status='finished' and p_uid in(white_id,black_id);
  if not found then raise exception 'Предыдущая партия недоступна';end if;
 end if;
 insert into public.chess_match_queue(user_id,time_control,expires_at,previous_game_id)
 values(p_uid,p_control,now()+interval '22 seconds',p_game)
 on conflict(user_id) do update set
  time_control=excluded.time_control,expires_at=excluded.expires_at,
  created_at=case when chess_match_queue.time_control<>excluded.time_control then now() else chess_match_queue.created_at end,
  previous_game_id=coalesce(excluded.previous_game_id,chess_match_queue.previous_game_id);
 select rating into own_rating from public.chess_progress where user_id=p_uid;
 select q.user_id into opponent from public.chess_match_queue q
 join public.chess_progress c on c.user_id=q.user_id and c.cleared=3
 join public.profiles p on p.id=q.user_id and not p.restricted
 left join public.chess_games prev on prev.id=q.previous_game_id
 where q.user_id<>p_uid and q.time_control=p_control and q.expires_at>now() and not sandpex_private.blocked_pair(p_uid,q.user_id)
 and not exists(select 1 from public.chess_games g where g.mode='ranked' and g.status='active' and q.user_id in(g.white_id,g.black_id))
 order by (coalesce(q.user_id=prior_opponent,false) or coalesce(p_uid in(prev.white_id,prev.black_id),false)),
 abs(c.rating::bigint-own_rating::bigint),q.created_at limit 1;
 if not found then return jsonb_build_object('searching',p_control,'queue_counts',sandpex_private.chess_queue_counts_v174());end if;
 if random()<0.5 then gid:=sandpex_private.chess_new_ranked_v174(p_uid,opponent,p_control);
 else gid:=sandpex_private.chess_new_ranked_v174(opponent,p_uid,p_control);end if;
 delete from public.chess_match_queue where user_id in(p_uid,opponent);
 update public.chess_invites set status='cancelled' where status='pending' and (sender_id in(p_uid,opponent) or recipient_id in(p_uid,opponent));
 insert into public.notifications(user_id,kind,text,link) values(opponent,'chess','Соперник найден. Открой партию!','chess.html?game='||gid::text);
 return jsonb_build_object('game_id',gid,'queue_counts',sandpex_private.chess_queue_counts_v174());
end $$;

create or replace function public.chess_ready_v174(p_uid uuid,p_game uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.chess_games; mask integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(42386712);
 if not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 select * into g from public.chess_games where id=p_game and p_uid in(white_id,black_id) for update;
 if not found then raise exception 'Партия недоступна';end if;
 if g.status<>'active' or g.time_control is null or g.turn_started_at is not null then return to_jsonb(g);end if;
 mask:=g.ready_mask | (case when g.white_id=p_uid then 1 else 2 end);
 if mask<>g.ready_mask then
  update public.chess_games set ready_mask=mask,turn_started_at=case when mask=3 then clock_timestamp()+interval '1 second' else null end,
  revision=revision+1,updated_at=clock_timestamp() where id=p_game returning * into g;
 end if;
 return to_jsonb(g);
end $$;

-- Existing chess_save is the single rating/progress writer. The wrapper holds
-- the same lock while verifying arrival time and updating both clocks.
create or replace function public.chess_clock_save_v174(p_uid uuid,p_game uuid,p_revision integer,p_action text,
 p_history jsonb,p_winner text,p_reason text,p_bonus integer,p_color text,p_draw_by uuid,p_received_at timestamptz,p_flag_winner text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.chess_games; arrival timestamptz; elapsed bigint; remaining bigint; inc_ms bigint; w_ms bigint;b_ms bigint; next_turn text; next_start timestamptz; result jsonb; flag_reason text;
begin
 perform pg_catalog.pg_advisory_xact_lock(42386712);
 if not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 select * into g from public.chess_games where id=p_game and p_uid in(white_id,black_id) for update;
 if not found then raise exception 'Партия недоступна';end if;
 if g.status<>'active' or g.revision<>p_revision then
  if p_action='timeout' then return to_jsonb(g);end if;
  raise exception 'Партия изменилась. Обновите её';
 end if;
 if g.time_control is null or g.mode<>'ranked' then raise exception 'Нет шахматных часов';end if;
 if p_action not in('move','resign','offer_draw','accept_draw','decline_draw','timeout','abort') then raise exception 'Некорректное действие';end if;
 if g.turn_started_at is null then
  if p_action='timeout' then return to_jsonb(g);end if;
  if p_action='abort' or p_action='resign' then
   update public.chess_games set status='finished',winner='draw',reason='Партия отменена до начала',
    delta_w=0,delta_b=0,bonus_w=0,bonus_b=0,draw_by=null,revision=revision+1,updated_at=clock_timestamp()
    where id=p_game returning * into g;
   return to_jsonb(g);
  end if;
  raise exception 'Дождитесь подключения соперника';
 end if;
 if p_action='abort' then raise exception 'Партия уже началась';end if;
 arrival:=least(coalesce(p_received_at,clock_timestamp()),clock_timestamp());
 elapsed:=greatest(0,floor(extract(epoch from (arrival-g.turn_started_at))*1000)::bigint);
 w_ms:=g.clock_w_ms;b_ms:=g.clock_b_ms;next_turn:=g.clock_turn;next_start:=g.turn_started_at;
 remaining:=case g.clock_turn when 'w' then w_ms else b_ms end;
 inc_ms:=case g.time_control when 'blitz' then 1000 when 'long' then 30000 else 0 end;
 if elapsed>=remaining then
  if p_flag_winner is null or p_flag_winner not in('draw',case g.clock_turn when 'w' then 'b' else 'w' end) then raise exception 'Некорректный результат времени';end if;
  if g.clock_turn='w' then w_ms:=0;else b_ms:=0;end if;
  flag_reason:=case p_flag_winner when 'draw' then 'Время вышло · недостаточно материала' else 'Время вышло' end;
  result:=public.chess_save(p_uid,p_game,p_revision,g.history,p_flag_winner,flag_reason,0,null,null);
  next_start:=null;
 elsif p_action='timeout' then return to_jsonb(g);
 else
  if p_action='move' then
   if p_color is distinct from g.clock_turn or (p_color='w' and g.white_id<>p_uid) or (p_color='b' and g.black_id<>p_uid)
    or jsonb_array_length(p_history)<>jsonb_array_length(g.history)+1 then raise exception 'Сейчас не ваш ход';end if;
   if g.clock_turn='w' then w_ms:=remaining-elapsed+inc_ms;next_turn:='b';else b_ms:=remaining-elapsed+inc_ms;next_turn:='w';end if;
   next_start:=clock_timestamp();
  elsif p_winner is not null then
   if g.clock_turn='w' then w_ms:=remaining-elapsed;else b_ms:=remaining-elapsed;end if;
  end if;
  result:=public.chess_save(p_uid,p_game,p_revision,p_history,p_winner,p_reason,p_bonus,p_color,p_draw_by);
  if p_winner is not null then next_start:=null;end if;
 end if;
 update public.chess_games set clock_w_ms=w_ms,clock_b_ms=b_ms,clock_turn=next_turn,turn_started_at=next_start
 where id=p_game returning * into g;
 return to_jsonb(g);
end $$;
CREATE OR REPLACE FUNCTION public.chess_control_v174(p_uid uuid, p_action text, p_target uuid DEFAULT NULL::uuid, p_level integer DEFAULT NULL::integer, p_time_control text DEFAULT 'standard')
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i public.chess_invites; g public.chess_games; c integer; friend_level integer; gid uuid; opponent uuid; previous_game public.chess_games;
begin
 perform pg_catalog.pg_advisory_xact_lock(42386712);
 if p_uid is null or not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 insert into public.chess_progress(user_id) values(p_uid) on conflict do nothing;
 select cleared into c from public.chess_progress where user_id=p_uid;
 if p_time_control is null or p_time_control not in ('blitz','standard','long') then raise exception 'Неизвестный режим';end if;
 if p_action='rematch' then
  select * into previous_game from public.chess_games where id=p_target and mode='ranked' and status='finished' and p_uid in(white_id,black_id);
  if not found then raise exception 'Партия недоступна'; end if;
  p_time_control:=coalesce(previous_game.time_control,'standard');
  opponent:=case when previous_game.white_id=p_uid then previous_game.black_id else previous_game.white_id end;
  if c<>3 or not exists(select 1 from public.chess_progress c join public.profiles p on p.id=c.user_id where c.user_id=opponent and c.cleared=3 and not p.restricted) or sandpex_private.blocked_pair(p_uid,opponent) then raise exception 'Реванш недоступен';end if;
  if exists(select 1 from public.chess_games where mode='ranked' and status='active' and (white_id in(p_uid,opponent) or black_id in(p_uid,opponent))) then raise exception 'У одного из игроков уже есть активная партия';end if;
  update public.chess_invites set status='cancelled' where status='pending' and created_at<=now()-interval '7 days' and (sender_id in(p_uid,opponent) or recipient_id in(p_uid,opponent));
  select * into i from public.chess_invites where status='pending' and ((sender_id=p_uid and recipient_id=opponent) or (sender_id=opponent and recipient_id=p_uid)) for update;
  if found then
   if i.rematch_game_id is distinct from p_target then raise exception 'Уже есть приглашение. Откройте список приглашений';end if;
   if i.sender_id=p_uid then return jsonb_build_object('ok',true,'invite_id',i.id);end if;
   p_action:='accept';p_target:=i.id;
  else
   delete from public.chess_match_queue where user_id=p_uid;
   insert into public.chess_invites(sender_id,recipient_id,rematch_game_id,time_control) values(p_uid,opponent,previous_game.id,p_time_control) returning id into gid;
   insert into public.notifications(user_id,kind,text,link) values(opponent,'chess','Соперник предлагает реванш','chess.html?game='||previous_game.id::text);
   return jsonb_build_object('ok',true,'invite_id',gid);
  end if;
 end if;
 if p_action='start' then
  if p_level is null or p_level<1 or p_level>least(c+1,3) then raise exception 'Сначала пройдите предыдущий уровень';end if;
  select * into g from public.chess_games where white_id=p_uid and mode='training' and status='active' order by created_at desc limit 1;
  if found then
   if g.level=p_level then return jsonb_build_object('game_id',g.id);end if;
   raise exception 'Завершите или сдайте текущую тренировку';
  end if;
  insert into public.chess_games(mode,white_id,level) values('training',p_uid,p_level) returning id into gid;
  return jsonb_build_object('game_id',gid);
 elsif p_action='invite' then
  if c<>3 then raise exception 'Сначала пройдите три уровня';end if;
  if p_target is null or p_target=p_uid or not sandpex_private.is_friend(p_uid,p_target) or sandpex_private.blocked_pair(p_uid,p_target) then raise exception 'Приглашать можно только друзей';end if;
  select c.cleared into friend_level from public.chess_progress c join public.profiles p on p.id=c.user_id where c.user_id=p_target and not p.restricted;
  if coalesce(friend_level,0)<>3 then raise exception 'Друг ещё не прошёл три уровня';end if;
  if exists(select 1 from public.chess_games where mode='ranked' and status='active' and (white_id in(p_uid,p_target) or black_id in(p_uid,p_target))) then raise exception 'У одного из игроков уже есть активная партия';end if;
  update public.chess_invites set status='cancelled' where status='pending' and created_at<=now()-interval '7 days' and (sender_id in(p_uid,p_target) or recipient_id in(p_uid,p_target));
  if exists(select 1 from public.chess_invites where status='pending' and ((sender_id=p_uid and recipient_id=p_target) or (sender_id=p_target and recipient_id=p_uid))) then raise exception 'Приглашение уже существует';end if;
  delete from public.chess_match_queue where user_id=p_uid;
  insert into public.chess_invites(sender_id,recipient_id,time_control) values(p_uid,p_target,p_time_control);
  insert into public.notifications(user_id,kind,text,link) values(p_target,'chess','Друг приглашает вас сыграть в шахматы','chess.html');
  return jsonb_build_object('ok',true);
 elsif p_action in ('accept','decline','cancel') then
  select * into i from public.chess_invites where id=p_target and status='pending' for update;
  if not found or (p_action='cancel' and i.sender_id<>p_uid) or (p_action<>'cancel' and i.recipient_id<>p_uid) then raise exception 'Приглашение недоступно';end if;
  if p_action='accept' then
   if i.created_at<=now()-interval '7 days' or c<>3 or (i.rematch_game_id is null and not sandpex_private.is_friend(i.sender_id,p_uid)) or sandpex_private.blocked_pair(i.sender_id,p_uid) or not exists(select 1 from public.chess_progress c join public.profiles p on p.id=c.user_id where c.user_id=i.sender_id and c.cleared=3 and not p.restricted) then raise exception 'Приглашение больше недоступно';end if;
   if exists(select 1 from public.chess_games where mode='ranked' and status='active' and (white_id in(p_uid,i.sender_id) or black_id in(p_uid,i.sender_id))) then raise exception 'У одного из игроков уже есть активная партия';end if;
   if i.rematch_game_id is not null then
    select * into previous_game from public.chess_games where id=i.rematch_game_id and mode='ranked' and status='finished' and ((white_id=p_uid and black_id=i.sender_id) or (white_id=i.sender_id and black_id=p_uid));
    if not found then raise exception 'Реванш больше недоступен';end if;
    gid:=sandpex_private.chess_new_ranked_v174(previous_game.black_id,previous_game.white_id,i.time_control);
   elsif random()<0.5 then gid:=sandpex_private.chess_new_ranked_v174(i.sender_id,p_uid,i.time_control);
   else gid:=sandpex_private.chess_new_ranked_v174(p_uid,i.sender_id,i.time_control);end if;
   delete from public.chess_match_queue where user_id in(p_uid,i.sender_id);
   update public.chess_invites set status='accepted',game_id=gid where id=i.id;
   update public.chess_invites set status='cancelled' where status='pending' and (sender_id in(p_uid,i.sender_id) or recipient_id in(p_uid,i.sender_id));
   insert into public.notifications(user_id,kind,text,link) values(i.sender_id,'chess','Друг принял приглашение. Партия началась!','chess.html?game='||gid::text);
   return jsonb_build_object('game_id',gid);
  else update public.chess_invites set status=case when p_action='cancel' then 'cancelled' else 'declined' end where id=i.id;
   return jsonb_build_object('ok',true);end if;
 end if;
 raise exception 'Неизвестное действие';
end $function$;
CREATE OR REPLACE FUNCTION public.chess_lobby_v174(p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if p_uid is null or not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 insert into public.chess_progress(user_id) select p_uid where not exists(select 1 from public.chess_progress where user_id=p_uid) on conflict do nothing;
 select jsonb_build_object(
 'progress',(select to_jsonb(p) from public.chess_progress p where p.user_id=p_uid),
 'friends',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname,'cleared',coalesce(c.cleared,0),'rating',c.rating) order by p.nickname) from public.friendships f join public.profiles p on p.id=case when f.sender_id=p_uid then f.recipient_id else f.sender_id end left join public.chess_progress c on c.user_id=p.id where f.status='accepted' and p_uid in(f.sender_id,f.recipient_id) and not sandpex_private.blocked_pair(p_uid,p.id)),'[]'::jsonb),
 'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'sender_id',i.sender_id,'recipient_id',i.recipient_id,'nickname',p.nickname,'created_at',i.created_at,'rematch_game_id',i.rematch_game_id,'time_control',i.time_control) order by i.created_at desc) from public.chess_invites i join public.profiles p on p.id=case when i.sender_id=p_uid then i.recipient_id else i.sender_id end where i.status='pending' and p_uid in(i.sender_id,i.recipient_id) and i.created_at>now()-interval '7 days'),'[]'::jsonb),
 'leaderboard',coalesce((select jsonb_agg(to_jsonb(t) order by t.place) from (select row_number() over(order by c.rating desc,c.wins desc,lower(p.nickname),p.id) as place,p.id,p.nickname,c.rating,c.wins from public.chess_progress c join public.profiles p on p.id=c.user_id where c.cleared=3 and not p.restricted order by c.rating desc,c.wins desc,lower(p.nickname),p.id limit 20) t),'[]'::jsonb),
 'searching',(select time_control from public.chess_match_queue where user_id=p_uid and expires_at>now()),
 'queue_counts',sandpex_private.chess_queue_counts_v174(),
 'games',coalesce((select jsonb_agg(to_jsonb(g) order by g.updated_at desc) from (select id,mode,white_id,black_id,level,status,winner,reason,updated_at,delta_w,delta_b,time_control,(select nickname from public.profiles where id=white_id) white_nick,(select nickname from public.profiles where id=black_id) black_nick from public.chess_games where p_uid in(white_id,black_id) and (mode='ranked' or status='active') order by (status='active') desc,updated_at desc limit 25) g),'[]'::jsonb)
 ) into result;
 return result;
end $function$;

revoke all on function public.chess_match_v174(uuid,text,text,uuid),public.chess_ready_v174(uuid,uuid),public.chess_clock_save_v174(uuid,uuid,integer,text,jsonb,text,text,integer,text,uuid,timestamptz,text),public.chess_control_v174(uuid,text,uuid,integer,text),public.chess_lobby_v174(uuid) from public,anon,authenticated;
grant execute on function public.chess_match_v174(uuid,text,text,uuid),public.chess_ready_v174(uuid,uuid),public.chess_clock_save_v174(uuid,uuid,integer,text,jsonb,text,text,integer,text,uuid,timestamptz,text),public.chess_control_v174(uuid,text,uuid,integer,text),public.chess_lobby_v174(uuid) to service_role;
commit;
