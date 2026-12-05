-- Additive SandPex chess migration. No existing social tables or permissions are replaced.
begin;
create table if not exists public.chess_progress (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 cleared smallint not null default 0 check(cleared between 0 and 3),
 rating integer not null default 300 check(rating>=0),
 wins integer not null default 0, losses integer not null default 0, draws integer not null default 0
);
create table if not exists public.chess_games (
 id uuid primary key default gen_random_uuid(),
 mode text not null check(mode in ('training','ranked')),
 white_id uuid not null references public.profiles(id) on delete cascade,
 black_id uuid references public.profiles(id) on delete cascade,
 level smallint check(level between 1 and 3),
 status text not null default 'active' check(status in ('active','finished')),
 history jsonb not null default '[]'::jsonb check(jsonb_typeof(history)='array'),
 revision integer not null default 0,
 winner text check(winner in ('w','b','draw')),
 reason text, draw_by uuid, bonus_w integer not null default 0, bonus_b integer not null default 0,
 delta_w integer, delta_b integer,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check((mode='training' and black_id is null and level is not null) or (mode='ranked' and black_id is not null and black_id<>white_id and level is null))
);
create index if not exists chess_games_white on public.chess_games(white_id,status,updated_at desc);
create index if not exists chess_games_black on public.chess_games(black_id,status,updated_at desc);
create table if not exists public.chess_invites (
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted','declined','cancelled')),
 game_id uuid references public.chess_games(id) on delete set null,
 created_at timestamptz not null default now(),
 check(sender_id<>recipient_id)
);
create unique index if not exists chess_invite_pair on public.chess_invites(least(sender_id,recipient_id),greatest(sender_id,recipient_id)) where status='pending';
create index if not exists chess_invite_recipient on public.chess_invites(recipient_id,status);
alter table public.chess_progress enable row level security;
alter table public.chess_games enable row level security;
alter table public.chess_invites enable row level security;
revoke all on public.chess_progress, public.chess_games, public.chess_invites from public,anon,authenticated;
grant select on public.chess_progress to authenticated;
grant select,insert,update,delete on public.chess_progress,public.chess_games,public.chess_invites to service_role;
drop policy if exists chess_progress_own on public.chess_progress;
create policy chess_progress_own on public.chess_progress for select to authenticated using(user_id=(select auth.uid()));
-- These functions are callable only from the authenticated Edge Function's service client.
create or replace function public.chess_lobby(p_uid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_uid is null or not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 insert into public.chess_progress(user_id) values(p_uid) on conflict do nothing;
 select jsonb_build_object(
 'progress',(select to_jsonb(p) from public.chess_progress p where p.user_id=p_uid),
 'friends',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname,'cleared',coalesce(c.cleared,0),'rating',c.rating) order by p.nickname) from public.friendships f join public.profiles p on p.id=case when f.sender_id=p_uid then f.recipient_id else f.sender_id end left join public.chess_progress c on c.user_id=p.id where f.status='accepted' and p_uid in(f.sender_id,f.recipient_id) and not sandpex_private.blocked_pair(p_uid,p.id)),'[]'::jsonb),
 'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'sender_id',i.sender_id,'recipient_id',i.recipient_id,'nickname',p.nickname,'created_at',i.created_at) order by i.created_at desc) from public.chess_invites i join public.profiles p on p.id=case when i.sender_id=p_uid then i.recipient_id else i.sender_id end where i.status='pending' and p_uid in(i.sender_id,i.recipient_id) and i.created_at>now()-interval '7 days'),'[]'::jsonb),
 'games',coalesce((select jsonb_agg(to_jsonb(g) order by g.updated_at desc) from (select id,mode,white_id,black_id,level,status,winner,reason,updated_at,delta_w,delta_b,(select nickname from public.profiles where id=white_id) white_nick,(select nickname from public.profiles where id=black_id) black_nick from public.chess_games where p_uid in(white_id,black_id) order by (status='active') desc,updated_at desc limit 25) g),'[]'::jsonb)
 ) into result;
 return result;
end $$;
create or replace function public.chess_control(p_uid uuid,p_action text,p_target uuid default null,p_level integer default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.chess_invites; g public.chess_games; c integer; friend_level integer; gid uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(42386712);
 if p_uid is null or not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 insert into public.chess_progress(user_id) values(p_uid) on conflict do nothing;
 select cleared into c from public.chess_progress where user_id=p_uid;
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
  select cleared into friend_level from public.chess_progress where user_id=p_target;
  if coalesce(friend_level,0)<>3 then raise exception 'Друг ещё не прошёл три уровня';end if;
  if exists(select 1 from public.chess_games where mode='ranked' and status='active' and (white_id in(p_uid,p_target) or black_id in(p_uid,p_target))) then raise exception 'У одного из игроков уже есть активная партия';end if;
  update public.chess_invites set status='cancelled' where status='pending' and created_at<=now()-interval '7 days' and (sender_id in(p_uid,p_target) or recipient_id in(p_uid,p_target));
  if exists(select 1 from public.chess_invites where status='pending' and ((sender_id=p_uid and recipient_id=p_target) or (sender_id=p_target and recipient_id=p_uid))) then raise exception 'Приглашение уже существует';end if;
  insert into public.chess_invites(sender_id,recipient_id) values(p_uid,p_target);
  insert into public.notifications(user_id,kind,text,link) values(p_target,'chess','Друг приглашает вас сыграть в шахматы','chess.html');
  return jsonb_build_object('ok',true);
 elsif p_action in ('accept','decline','cancel') then
  select * into i from public.chess_invites where id=p_target and status='pending' for update;
  if not found or (p_action='cancel' and i.sender_id<>p_uid) or (p_action<>'cancel' and i.recipient_id<>p_uid) then raise exception 'Приглашение недоступно';end if;
  if p_action='accept' then
   if i.created_at<=now()-interval '7 days' or c<>3 or not sandpex_private.is_friend(i.sender_id,p_uid) or sandpex_private.blocked_pair(i.sender_id,p_uid) or not exists(select 1 from public.chess_progress where user_id=i.sender_id and cleared=3) then raise exception 'Приглашение больше недоступно';end if;
   if exists(select 1 from public.chess_games where mode='ranked' and status='active' and (white_id in(p_uid,i.sender_id) or black_id in(p_uid,i.sender_id))) then raise exception 'У одного из игроков уже есть активная партия';end if;
   if random()<0.5 then insert into public.chess_games(mode,white_id,black_id) values('ranked',i.sender_id,p_uid) returning id into gid;
   else insert into public.chess_games(mode,white_id,black_id) values('ranked',p_uid,i.sender_id) returning id into gid;end if;
   update public.chess_invites set status='accepted',game_id=gid where id=i.id;
   update public.chess_invites set status='cancelled' where status='pending' and (sender_id in(p_uid,i.sender_id) or recipient_id in(p_uid,i.sender_id));
   insert into public.notifications(user_id,kind,text,link) values(i.sender_id,'chess','Друг принял приглашение. Партия началась!','chess.html?game='||gid::text);
   return jsonb_build_object('game_id',gid);
  else update public.chess_invites set status=case when p_action='cancel' then 'cancelled' else 'declined' end where id=i.id;
   return jsonb_build_object('ok',true);end if;
 end if;
 raise exception 'Неизвестное действие';
end $$;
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
   if p_winner='w' then update public.chess_progress set cleared=greatest(cleared,g.level) where user_id=g.white_id and cleared>=g.level-1;end if;
  else
   select rating into rw from public.chess_progress where user_id=g.white_id for update;
   select rating into rb from public.chess_progress where user_id=g.black_id for update;
   dw:=case when p_winner='w' then case when rw>=2000 then 10 when rw>=1000 then 20 else 30 end when p_winner='b' then case when rw>=2000 then -50 when rw>=1000 then -40 else -30 end else 0 end+g.bonus_w;
   db:=case when p_winner='b' then case when rb>=2000 then 10 when rb>=1000 then 20 else 30 end when p_winner='w' then case when rb>=2000 then -50 when rb>=1000 then -40 else -30 end else 0 end+g.bonus_b;
   dw:=greatest(-rw,dw);db:=greatest(-rb,db);
   update public.chess_progress set rating=rating+dw,wins=wins+(p_winner='w')::integer,losses=losses+(p_winner='b')::integer,draws=draws+(p_winner='draw')::integer where user_id=g.white_id;
   update public.chess_progress set rating=rating+db,wins=wins+(p_winner='b')::integer,losses=losses+(p_winner='w')::integer,draws=draws+(p_winner='draw')::integer where user_id=g.black_id;
  end if;
 end if;
 update public.chess_games set history=p_history,revision=revision+1,updated_at=now(),status=case when p_winner is null then 'active' else 'finished' end,winner=p_winner,reason=p_reason,draw_by=case when p_winner is null then p_draw_by else null end,bonus_w=g.bonus_w,bonus_b=g.bonus_b,delta_w=dw,delta_b=db where id=p_game returning * into g;
 return to_jsonb(g);
end $$;
revoke all on function public.chess_lobby(uuid),public.chess_control(uuid,text,uuid,integer),public.chess_save(uuid,uuid,integer,jsonb,text,text,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.chess_lobby(uuid),public.chess_control(uuid,text,uuid,integer),public.chess_save(uuid,uuid,integer,jsonb,text,text,integer,text,uuid) to service_role;
commit;
