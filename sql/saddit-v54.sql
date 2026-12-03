-- Saddit 5.4: authors may edit/delete their own messages and edit their comments.
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_at timestamptz;
alter table public.comments add column if not exists edited_at timestamptz;
create index if not exists messages_active_pair_idx on public.messages(sender_id,recipient_id,created_at desc) where deleted_at is null;

-- Preserve an empty tombstone for reliable realtime UPDATE delivery to both participants.
-- The old text is overwritten; a deletion cannot be pinned, edited, or counted as unread.
create or replace function public.delete_chat_message(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();
begin
 update public.messages set body='Сообщение удалено',deleted_at=now(),pinned_at=null,read_at=null,edited_at=null
 where id=p_id and sender_id=u and deleted_at is null;
 if not found then raise exception 'Можно удалить только своё сообщение';end if;
end $$;

create or replace function public.edit_chat_message(p_id uuid,p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();m public.messages;txt text=trim(coalesce(p_body,''));
begin
 if length(txt) not between 1 and 2000 then raise exception 'Сообщение должно содержать от 1 до 2000 символов';end if;
 perform sandpex_private.reject_links(txt);
 perform sandpex_private.rate('edit_message',80,interval '1 hour');
 select * into m from public.messages where id=p_id and sender_id=u and deleted_at is null for update;
 if not found or sandpex_private.blocked_pair(m.sender_id,m.recipient_id) then raise exception 'Можно редактировать только своё доступное сообщение';end if;
 if m.body is distinct from txt then
  update public.messages set body=txt,edited_at=now(),read_at=null where id=m.id;
 end if;
end $$;

create or replace function public.edit_comment(p_id uuid,p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();c public.comments;txt text=trim(coalesce(p_body,''));
begin
 if length(txt)>2000 then raise exception 'Комментарий не длиннее 2000 символов';end if;
 perform sandpex_private.reject_links(txt);
 perform sandpex_private.rate('edit_comment',60,interval '1 hour');
 select m.* into c from public.comments m join public.posts p on p.id=m.post_id where m.id=p_id and m.author_id=u and p.status='approved' for update of m;
 if not found then raise exception 'Можно редактировать только свой комментарий';end if;
 if length(txt)=0 and cardinality(c.media_paths)=0 then raise exception 'Добавь текст комментария';end if;
 if c.body is distinct from txt then
  update public.comments set body=txt,edited_at=now() where id=c.id;
 end if;
end $$;

create or replace function public.pin_chat_message(p_id uuid,p_pin boolean) returns void
language plpgsql security definer set search_path='' as $$
declare m public.messages;
begin
 if not public.is_member() then raise exception 'Войди в профиль';end if;
 select * into m from public.messages where id=p_id and deleted_at is null and auth.uid() in(sender_id,recipient_id) for update;
 if not found or sandpex_private.blocked_pair(m.sender_id,m.recipient_id) then raise exception 'Сообщение недоступно';end if;
 update public.messages set pinned_at=case when p_pin then now() else null end where id=m.id;
end $$;

create or replace function public.mark_chat_read(p_sender uuid,p_last uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare u uuid=auth.uid(); cutoff timestamptz; n int;
begin
 if u is null or p_sender=u then return 0;end if;
 select created_at into cutoff from public.messages where id=p_last and sender_id=p_sender and recipient_id=u and deleted_at is null;
 if not found then return 0;end if;
 update public.messages set read_at=now() where recipient_id=u and sender_id=p_sender and created_at<=cutoff and read_at is null and deleted_at is null;
 get diagnostics n=row_count;return n;
end $$;

revoke all on function public.delete_chat_message(uuid),public.edit_chat_message(uuid,text),public.edit_comment(uuid,text) from public,anon,authenticated;
grant execute on function public.delete_chat_message(uuid),public.edit_chat_message(uuid,text),public.edit_comment(uuid,text) to authenticated;
