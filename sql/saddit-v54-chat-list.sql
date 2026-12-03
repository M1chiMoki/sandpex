-- Private per-account pin and clear preferences for conversations.
create table public.chat_preferences (
 user_id uuid not null references public.profiles(id) on delete cascade,
 peer_id uuid not null references public.profiles(id) on delete cascade,
 pinned_at timestamptz,
 cleared_at timestamptz,
 primary key(user_id,peer_id),
 check(user_id<>peer_id)
);
alter table public.chat_preferences enable row level security;
revoke all on public.chat_preferences from public,anon,authenticated;
grant select on public.chat_preferences to authenticated;
create policy own_chat_preferences on public.chat_preferences for select to authenticated using(user_id=(select auth.uid()));
create or replace function public.chat_action(p_peer uuid,p_action text) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();
begin
 if p_peer is null or p_peer=u or not exists(select 1 from public.profiles where id=p_peer) then raise exception 'Диалог недоступен';end if;
 perform sandpex_private.rate('chat_action',80,interval '1 hour');
 if p_action='pin' then
  insert into public.chat_preferences(user_id,peer_id,pinned_at) values(u,p_peer,now())
  on conflict(user_id,peer_id) do update set pinned_at=excluded.pinned_at;
 elsif p_action='unpin' then
  update public.chat_preferences set pinned_at=null where user_id=u and peer_id=p_peer;
 elsif p_action='clear' then
  insert into public.chat_preferences(user_id,peer_id,cleared_at) values(u,p_peer,clock_timestamp())
  on conflict(user_id,peer_id) do update set cleared_at=excluded.cleared_at,pinned_at=null;
 else raise exception 'Неизвестное действие';end if;
end $$;
revoke all on function public.chat_action(uuid,text) from public,anon,authenticated;
grant execute on function public.chat_action(uuid,text) to authenticated;
-- Clearing a conversation hides its earlier history only from the caller.
-- The other participant's messages and copy of the conversation remain intact.
drop policy private_messages on public.messages;
create policy private_messages on public.messages for select to authenticated
using ((select auth.uid()) in(sender_id,recipient_id)
 and not exists(select 1 from public.chat_preferences c where c.user_id=(select auth.uid()) and c.peer_id=case when sender_id=(select auth.uid()) then recipient_id else sender_id end and c.cleared_at is not null and created_at<=c.cleared_at));
create or replace function public.mark_chat_read(p_sender uuid,p_last uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare u uuid=auth.uid(); cutoff timestamptz; cleared timestamptz; n int;
begin
 if u is null or p_sender=u then return 0;end if;
 select cleared_at into cleared from public.chat_preferences where user_id=u and peer_id=p_sender;
 select created_at into cutoff from public.messages where id=p_last and sender_id=p_sender and recipient_id=u and deleted_at is null and (cleared is null or created_at>cleared);
 if not found then return 0;end if;
 update public.messages set read_at=now() where recipient_id=u and sender_id=p_sender and created_at<=cutoff and read_at is null and deleted_at is null and (cleared is null or created_at>cleared);
 get diagnostics n=row_count;return n;
end $$;
