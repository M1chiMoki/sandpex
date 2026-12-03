begin;
alter table public.messages add column if not exists pinned_at timestamptz;
alter table public.support_messages add column if not exists pinned_at timestamptz;
create index if not exists messages_pinned_pair on public.messages(sender_id,recipient_id,pinned_at desc) where pinned_at is not null;
create index if not exists support_messages_pinned on public.support_messages(ticket_id,pinned_at desc) where pinned_at is not null;
create or replace function public.pin_chat_message(p_id uuid,p_pin boolean) returns void language plpgsql security definer set search_path='' as $$
declare m public.messages;
begin
 if not public.is_member() then raise exception 'Войди в профиль';end if;
 select * into m from public.messages where id=p_id and auth.uid() in(sender_id,recipient_id) for update;
 if not found or sandpex_private.blocked_pair(m.sender_id,m.recipient_id) then raise exception 'Сообщение недоступно';end if;
 update public.messages set pinned_at=case when p_pin then now() else null end where id=m.id;
end $$;
create or replace function public.pin_support_message(p_id bigint,p_pin boolean) returns void language plpgsql security definer set search_path='' as $$
declare m public.support_messages; t public.support_tickets;
begin
 if auth.uid() is null or not public.terms_current() then raise exception 'Войди в профиль';end if;
 select * into m from public.support_messages where id=p_id;
 select * into t from public.support_tickets where id=m.ticket_id and (author_id=auth.uid() or public.is_staff()) for update;
 if not found or t.status<>'open' then raise exception 'Обращение недоступно или закрыто';end if;
 update public.support_messages set pinned_at=case when p_pin then now() else null end where id=m.id;
end $$;
create or replace function public.set_profile_verification(p_target uuid,p_verified boolean,p_reason text) returns boolean language plpgsql security definer set search_path='' as $$
declare p public.profiles;out_legend boolean;
begin
 if auth.uid() is null or not public.is_staff() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Нужны права модерации и причина';end if;
 select * into p from public.profiles where id=p_target for update;
 if not found then raise exception 'Профиль не найден';end if;
 if p.role in ('admin','moder') and not public.is_admin() then raise exception 'Только ADMIN управляет галочками администрации';end if;
 if p_verified and not exists(select 1 from sandpex_private.known_nicks where nick=lower(p.nickname)) then raise exception 'Ник отсутствует на карте';end if;
 update public.profiles set verified=p_verified where id=p_target returning legend into out_legend;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),case when p_verified then 'verify_profile' else 'revoke_verification' end,p_target::text,left(p_reason,1000));
 perform sandpex_private.notify(p_target,'verification',case when not p_verified then 'Галочка снята' when out_legend then 'Тебе выдана двойная галочка легенды SandPex!' else 'Твой игровой ник подтверждён!' end,'saddit.html?me=1');
 return out_legend;
end $$;
-- Never allow a player to inject a text color by calling RPC directly.
create or replace function sandpex_private.validate_format(p_body text,p_format jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare r jsonb;txt text='';outp jsonb='[]';s jsonb;staff boolean=public.is_staff();
begin
 if p_format is null or p_format='[]' then return '[]';end if;
 if jsonb_typeof(p_format)<>'array' or jsonb_array_length(p_format)>500 or octet_length(p_format::text)>100000 then raise exception 'Слишком сложное оформление';end if;
 for r in select value from jsonb_array_elements(p_format) loop
 if jsonb_typeof(r->'text')<>'string' then raise exception 'Неверный фрагмент';end if;
 s=sandpex_private.safe_style(r->'style')-'nick_color'-'comment_color';
 if not staff then s=s-'color';end if;
 txt=txt||(r->>'text');outp=outp||jsonb_build_array(jsonb_build_object('text',r->>'text','style',s));
 end loop;
 if txt<>trim(coalesce(p_body,'')) then raise exception 'Текст и форматирование не совпадают';end if;return outp;
end $$;
revoke all on function public.pin_chat_message(uuid,boolean),public.pin_support_message(bigint,boolean),public.set_profile_verification(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.pin_chat_message(uuid,boolean),public.pin_support_message(bigint,boolean),public.set_profile_verification(uuid,boolean,text) to authenticated;
commit;
