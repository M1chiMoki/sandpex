-- SandPex 1.7.5: extend training choice and expose completed rating statistics.
begin;
alter table public.chess_games drop constraint chess_games_level_check;
alter table public.chess_games add constraint chess_games_level_check check(level between 1 and 6);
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
  if p_level is null or p_level<1 or p_level>(case when c=3 then 6 else c+1 end) then raise exception 'Сначала пройдите предыдущий уровень';end if;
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

create or replace function public.chess_save(p_uid uuid,p_game uuid,p_revision integer,p_history jsonb,p_winner text,p_reason text,p_bonus integer,p_color text,p_draw_by uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.chess_games; rw integer; rb integer; dw integer; db integer; old_c integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(42386712);
 if not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 select * into g from public.chess_games where id=p_game and (white_id=p_uid or black_id=p_uid) for update;
 if not found or g.status<>'active' or g.revision<>p_revision then raise exception 'Партия изменилась. Обновите её';end if;
 if p_bonus not in(0,5,10) or (p_color is not null and p_color not in('w','b')) then raise exception 'Недопустимый расчёт';end if;
 if g.mode='ranked' and p_bonus>0 then
  if p_color='w' and g.white_id=p_uid then g.bonus_w:=g.bonus_w+p_bonus;
  elsif p_color='b' and g.black_id=p_uid then g.bonus_b:=g.bonus_b+p_bonus;
  else raise exception 'Недопустимый цвет';end if;
 end if;
 if p_winner is not null then
  if p_winner not in('w','b','draw') then raise exception 'Недопустимый результат';end if;
  if g.mode='training' then
   if p_winner='w' and g.level<=3 then update public.chess_progress set cleared=greatest(cleared,g.level) where user_id=g.white_id and cleared>=g.level-1;end if;
  else
   select rating into rw from public.chess_progress where user_id=g.white_id for update;
   select rating into rb from public.chess_progress where user_id=g.black_id for update;
   if p_winner='draw' then
    -- A draw is exactly zero for both players, including any accumulated bonuses.
    g.bonus_w:=0;g.bonus_b:=0;dw:=0;db:=0;
   else
   dw:=case when p_winner='w' then case when rw>=2000 then 10 when rw>=1000 then 20 else 30 end when p_winner='b' then case when rw>=2000 then -50 when rw>=1000 then -40 else -30 end else 0 end+g.bonus_w;
   db:=case when p_winner='b' then case when rb>=2000 then 10 when rb>=1000 then 20 else 30 end when p_winner='w' then case when rb>=2000 then -50 when rb>=1000 then -40 else -30 end else 0 end+g.bonus_b;
   dw:=greatest(-rw,dw);db:=greatest(-rb,db);
   end if;
   update public.chess_progress set rating=rating+dw,wins=wins+(p_winner='w')::integer,losses=losses+(p_winner='b')::integer,draws=draws+(p_winner='draw')::integer where user_id=g.white_id;
   update public.chess_progress set rating=rating+db,wins=wins+(p_winner='b')::integer,losses=losses+(p_winner='w')::integer,draws=draws+(p_winner='draw')::integer where user_id=g.black_id;
  end if;
 end if;
 update public.chess_games set history=p_history,revision=revision+1,updated_at=now(),status=case when p_winner is null then 'active' else 'finished' end,winner=p_winner,reason=p_reason,draw_by=case when p_winner is null then p_draw_by else null end,bonus_w=g.bonus_w,bonus_b=g.bonus_b,delta_w=dw,delta_b=db where id=p_game returning * into g;
 return to_jsonb(g);
end $$;

-- Only the authenticated, membership-checked Edge Function can call this.
-- No move records, private games or current analyses are returned.
create or replace function public.chess_profile_v175(p_uid uuid,p_target uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.chess_progress; metrics jsonb;
begin
 if not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 select c.* into p from public.chess_progress c join public.profiles x on x.id=c.user_id
 where c.user_id=p_target and c.cleared=3 and not x.restricted;
 if not found or sandpex_private.blocked_pair(p_uid,p_target) then raise exception 'Шахматный профиль недоступен';end if;
 select jsonb_build_object('brilliant',count(*) filter(where m->'analysis'->>'label'='brilliant'),
  'analyzed_moves',count(*),
  'accuracy',round(avg(100*exp(-3*(m->'analysis'->>'expectedLoss')::numeric)),1))
 into metrics
 from public.chess_games g cross join lateral jsonb_array_elements(g.history) m
 where g.mode='ranked' and g.status='finished' and g.reason is distinct from 'Партия отменена до начала'
  and (g.white_id=p_target or g.black_id=p_target)
  and m->>'color'=case when g.white_id=p_target then 'w' else 'b' end
  and jsonb_typeof(m->'analysis'->'expectedLoss')='number'
  and (m->'analysis'->>'expectedLoss')::numeric between 0 and 1;
 return jsonb_build_object('rating',p.rating,'wins',p.wins,'losses',p.losses,'draws',p.draws,
 'games',p.wins+p.losses+p.draws)||metrics;
end $$;
revoke all on function public.chess_profile_v175(uuid,uuid) from public,anon,authenticated;
grant execute on function public.chess_profile_v175(uuid,uuid) to service_role;
commit;
