create or replace function public.next_user() returns boolean language sql stable security definer set search_path='' as $$
 select public.terms_current() and exists(select 1 from public.profiles p where p.id=auth.uid() and not p.restricted)
$$;
revoke all on function public.next_user() from public;
grant execute on function public.next_user() to authenticated;
create table public.photo_tags(id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,post_id uuid not null references public.posts(id) on delete cascade,photo_path text not null default '',status text not null default 'pending' check(status in ('pending','approved','rejected')),created_at timestamptz not null default now(),unique(user_id,post_id,photo_path));
create index photo_tags_profile on public.photo_tags(user_id,status);
create index photo_tags_queue on public.photo_tags(status,created_at);
alter table public.photo_tags enable row level security;
create or replace function public.can_tag_memory(pid uuid,path text) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.posts p where p.id=pid and p.status='approved' and p.author_id<>auth.uid() and (path='' or (path ~* '\.(jpg|jpeg|png|gif|webp)$' and (path=any(p.media_paths) or exists(select 1 from public.post_folders f where f.post_id=pid and path=any(f.media_paths))))))
$$;
revoke all on function public.can_tag_memory(uuid,text) from public;
grant execute on function public.can_tag_memory(uuid,text) to authenticated;
create policy "tags visible" on public.photo_tags for select to anon,authenticated using(status='approved' and public.can_read_post(post_id));
create policy "tags own or staff" on public.photo_tags for select to authenticated using(user_id=auth.uid() or public.is_staff());
create policy "tags submit" on public.photo_tags for insert to authenticated with check(user_id=auth.uid() and status='pending' and public.next_user() and public.can_tag_memory(post_id,photo_path) and exists(select 1 from public.profiles p where p.id=auth.uid() and (p.verified or p.legend)));
create policy "tags review" on public.photo_tags for update to authenticated using(public.is_staff()) with check(public.is_staff());
create policy "tags remove" on public.photo_tags for delete to authenticated using(user_id=auth.uid() or public.is_staff());
revoke all on public.photo_tags from anon,authenticated;
grant select on public.photo_tags to anon,authenticated;
grant insert(user_id,post_id,photo_path),update(status),delete on public.photo_tags to authenticated;

create table public.saved_posts(user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,post_id uuid not null references public.posts(id) on delete cascade,collection text not null default 'Избранное' check(char_length(collection) between 1 and 80),created_at timestamptz not null default now(),primary key(user_id,post_id,collection));
alter table public.saved_posts enable row level security;
create policy "saved own read" on public.saved_posts for select to authenticated using(user_id=auth.uid());
create policy "saved own insert" on public.saved_posts for insert to authenticated with check(user_id=auth.uid() and public.next_user() and public.can_read_post(post_id));
create policy "saved own delete" on public.saved_posts for delete to authenticated using(user_id=auth.uid());
revoke all on public.saved_posts from anon,authenticated;
grant select,insert,delete on public.saved_posts to authenticated;

create table public.profile_showcase(user_id uuid primary key references public.profiles(id) on delete cascade,accent text not null default '#e62969' check(accent ~ '^#[0-9A-Fa-f]{6}$'),frame boolean not null default false,banner_path text check(banner_path is null or banner_path ~ '^[0-9a-f-]+/[0-9a-f-]+\.(jpg|png|webp)$'),pinned_post uuid references public.posts(id) on delete set null,favorite_posts uuid[] not null default '{}' check(cardinality(favorite_posts)<=12));
alter table public.profile_showcase enable row level security;
create policy "showcase visible" on public.profile_showcase for select to authenticated using(exists(select 1 from public.profiles p where p.id=user_id and not p.restricted));
create policy "showcase public verified" on public.profile_showcase for select to anon using(exists(select 1 from public.profiles p where p.id=user_id and p.verified and not p.restricted));
create policy "showcase own" on public.profile_showcase for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and public.next_user() and (banner_path is null or split_part(banner_path,'/',1)=auth.uid()::text));
revoke all on public.profile_showcase from anon,authenticated;
grant select on public.profile_showcase to anon,authenticated;
grant insert,update,delete on public.profile_showcase to authenticated;

create table public.post_polls(post_id uuid primary key references public.posts(id) on delete cascade,question text not null check(char_length(question) between 1 and 200),options text[] not null check(cardinality(options) between 2 and 8 and array_position(options,null) is null and char_length(array_to_string(options,''))<=800),multiple boolean not null default false);
alter table public.post_polls enable row level security;
create policy "poll read" on public.post_polls for select to anon,authenticated using(public.can_read_post(post_id));
create policy "poll author create" on public.post_polls for insert to authenticated with check(public.next_user() and exists(select 1 from public.posts p where p.id=post_id and p.author_id=auth.uid()));
revoke all on public.post_polls from anon,authenticated;grant select on public.post_polls to anon,authenticated;grant insert on public.post_polls to authenticated;
create table public.poll_votes(post_id uuid not null references public.post_polls(post_id) on delete cascade,user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,choices integer[] not null,primary key(post_id,user_id));
alter table public.poll_votes enable row level security;
create policy "poll vote own" on public.poll_votes for select to authenticated using(user_id=auth.uid());
create or replace function public.vote_poll(pid uuid,choices integer[]) returns void language plpgsql security definer set search_path='' as $$
declare q public.post_polls%rowtype;
begin
 if not public.next_user() or not public.can_read_post(pid) then raise exception 'Недоступно';end if;
 select * into q from public.post_polls where post_id=pid;
 if not found or cardinality(choices)<1 or cardinality(choices)>cardinality(q.options) or (not q.multiple and cardinality(choices)<>1) or exists(select 1 from unnest(choices) v where v is null or v<1 or v>cardinality(q.options)) or cardinality(choices)<>(select count(distinct v) from unnest(choices) v) then raise exception 'Некорректный выбор';end if;
 insert into public.poll_votes(post_id,user_id,choices) values(pid,auth.uid(),choices) on conflict(post_id,user_id) do update set choices=excluded.choices;
end$$;
create or replace function public.poll_totals(pid uuid) returns table(option_no integer,votes bigint) language sql stable security definer set search_path='' as $$
 select v,count(*) from public.poll_votes p cross join lateral unnest(p.choices) v where p.post_id=pid and public.can_read_post(pid) group by v
$$;
revoke all on public.poll_votes from anon,authenticated;grant select on public.poll_votes to authenticated;
revoke all on function public.vote_poll(uuid,integer[]),public.poll_totals(uuid) from public;
grant execute on function public.vote_poll(uuid,integer[]) to authenticated;
grant execute on function public.poll_totals(uuid) to anon,authenticated;

create table public.comment_reactions(comment_id uuid not null references public.comments(id) on delete cascade,user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,emoji text not null check(emoji in ('❤️','👍','😂','🔥','😮','😢')),primary key(comment_id,user_id,emoji));
alter table public.comment_reactions enable row level security;
create policy "comment emoji read" on public.comment_reactions for select to anon,authenticated using(exists(select 1 from public.comments c where c.id=comment_id and public.can_read_post(c.post_id)));
create policy "comment emoji add" on public.comment_reactions for insert to authenticated with check(user_id=auth.uid() and public.next_user() and exists(select 1 from public.comments c where c.id=comment_id and public.can_read_post(c.post_id)));
create policy "comment emoji remove" on public.comment_reactions for delete to authenticated using(user_id=auth.uid());
revoke all on public.comment_reactions from anon,authenticated;grant select on public.comment_reactions to anon,authenticated;grant insert,delete on public.comment_reactions to authenticated;

create table public.message_reactions(message_id uuid not null references public.messages(id) on delete cascade,user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,emoji text not null check(emoji in ('❤️','👍','😂','🔥','😮','😢')),primary key(message_id,user_id,emoji));
alter table public.message_reactions enable row level security;
create policy "message emoji read" on public.message_reactions for select to authenticated using(exists(select 1 from public.messages m where m.id=message_id and m.deleted_at is null and auth.uid() in(m.sender_id,m.recipient_id)));
create policy "message emoji add" on public.message_reactions for insert to authenticated with check(user_id=auth.uid() and public.next_user() and exists(select 1 from public.messages m where m.id=message_id and m.deleted_at is null and auth.uid() in(m.sender_id,m.recipient_id)));
create policy "message emoji remove" on public.message_reactions for delete to authenticated using(user_id=auth.uid());
revoke all on public.message_reactions from anon,authenticated;grant select,insert,delete on public.message_reactions to authenticated;
alter table public.messages add column reply_to uuid references public.messages(id) on delete set null;
create or replace function public.send_reply_message(p_recipient uuid,p_body text,p_reply uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 if not exists(select 1 from public.messages m where m.id=p_reply and m.deleted_at is null and ((m.sender_id=auth.uid() and m.recipient_id=p_recipient) or (m.sender_id=p_recipient and m.recipient_id=auth.uid()))) then raise exception 'Сообщение недоступно';end if;
 mid:=public.send_message(p_recipient,p_body);
 update public.messages set reply_to=p_reply where id=mid and sender_id=auth.uid() and recipient_id=p_recipient;
 return mid;
end$$;
revoke all on function public.send_reply_message(uuid,text,uuid) from public;
grant execute on function public.send_reply_message(uuid,text,uuid) to authenticated;
