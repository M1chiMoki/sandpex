-- Both increment modes are expressed in minutes, not seconds.
begin;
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
 inc_ms:=case g.time_control when 'blitz' then 60000 when 'long' then 1800000 else 0 end;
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

commit;
