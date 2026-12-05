-- SandPex 1.7.1: compact lobby, leaderboard, draw rating correction.
begin;
create index if not exists chess_leaderboard_rating on public.chess_progress(rating desc,wins desc,user_id) where cleared=3;
create or replace function public.chess_lobby(p_uid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_uid is null or not exists(select 1 from public.profiles where id=p_uid and not restricted) then raise exception 'Профиль недоступен';end if;
 insert into public.chess_progress(user_id) select p_uid where not exists(select 1 from public.chess_progress where user_id=p_uid) on conflict do nothing;
 select jsonb_build_object(
 'progress',(select to_jsonb(p) from public.chess_progress p where p.user_id=p_uid),
 'friends',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nickname',p.nickname,'cleared',coalesce(c.cleared,0),'rating',c.rating) order by p.nickname) from public.friendships f join public.profiles p on p.id=case when f.sender_id=p_uid then f.recipient_id else f.sender_id end left join public.chess_progress c on c.user_id=p.id where f.status='accepted' and p_uid in(f.sender_id,f.recipient_id) and not sandpex_private.blocked_pair(p_uid,p.id)),'[]'::jsonb),
 'invites',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'sender_id',i.sender_id,'recipient_id',i.recipient_id,'nickname',p.nickname,'created_at',i.created_at) order by i.created_at desc) from public.chess_invites i join public.profiles p on p.id=case when i.sender_id=p_uid then i.recipient_id else i.sender_id end where i.status='pending' and p_uid in(i.sender_id,i.recipient_id) and i.created_at>now()-interval '7 days'),'[]'::jsonb),
 'leaderboard',coalesce((select jsonb_agg(to_jsonb(t) order by t.place) from (select row_number() over(order by c.rating desc,c.wins desc,lower(p.nickname),p.id) as place,p.id,p.nickname,c.rating,c.wins from public.chess_progress c join public.profiles p on p.id=c.user_id where c.cleared=3 and not p.restricted order by c.rating desc,c.wins desc,lower(p.nickname),p.id limit 20) t),'[]'::jsonb),
 'games',coalesce((select jsonb_agg(to_jsonb(g) order by g.updated_at desc) from (select id,mode,white_id,black_id,level,status,winner,reason,updated_at,delta_w,delta_b,(select nickname from public.profiles where id=white_id) white_nick,(select nickname from public.profiles where id=black_id) black_nick from public.chess_games where p_uid in(white_id,black_id) and (mode='ranked' or status='active') order by (status='active') desc,updated_at desc limit 25) g),'[]'::jsonb)
 ) into result;
 return result;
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
revoke all on function public.chess_lobby(uuid),public.chess_save(uuid,uuid,integer,jsonb,text,text,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.chess_lobby(uuid),public.chess_save(uuid,uuid,integer,jsonb,text,text,integer,text,uuid) to service_role;
commit;
