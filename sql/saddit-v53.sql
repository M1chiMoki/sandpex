-- Saddit 5.3: read receipts, attachment comments, reposts and public community listings.
alter table public.messages add column if not exists read_at timestamptz;
create index if not exists messages_unread_pair_idx on public.messages(recipient_id,sender_id,created_at) where read_at is null;
create or replace function public.mark_chat_read(p_sender uuid,p_last uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare u uuid=auth.uid(); cutoff timestamptz; n int;
begin
 if u is null or p_sender=u then return 0;end if;
 select created_at into cutoff from public.messages where id=p_last and sender_id=p_sender and recipient_id=u;
 if not found then return 0;end if;
 update public.messages set read_at=now() where recipient_id=u and sender_id=p_sender and created_at<=cutoff and read_at is null;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.mark_chat_read(uuid,uuid) from public,anon,authenticated;
grant execute on function public.mark_chat_read(uuid,uuid) to authenticated;
do $$begin if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='messages') then alter publication supabase_realtime add table public.messages;end if;end$$;

alter table public.comments add column if not exists media_paths text[] not null default '{}';
alter table public.comments drop constraint if exists comments_body_check;
alter table public.comments add constraint comments_body_check check(length(body)<=2000 and (length(trim(body))>0 or cardinality(media_paths)>0));
alter table public.comments add constraint comments_media_count_check check(cardinality(media_paths)<=5);
create index if not exists comments_media_lookup on public.comments using gin(media_paths);
create index if not exists posts_media_lookup on public.posts using gin(media_paths);
create or replace function public.add_comment_media(p_post uuid,p_parent uuid,p_body text,p_media text[]) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();d int=0;rid uuid;files text[]=coalesce(p_media,'{}');path text;obj jsonb;
begin
 perform sandpex_private.rate('comment',40,interval '1 hour');
 if not exists(select 1 from public.posts where id=p_post and status='approved') then raise exception 'Пост недоступен';end if;
 if cardinality(files)>0 and not sandpex_private.legend_publisher(u) then raise exception 'Фото в комментариях доступны только легендам проекта';end if;
 if cardinality(files)>5 or cardinality(files)<>(select count(distinct x) from unnest(files) x) then raise exception 'До 5 фотографий';end if;
 if p_parent is not null then select depth+1 into d from public.comments where id=p_parent and post_id=p_post;if not found then raise exception 'Неверная ветка';end if;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||':attachment-use',0));
 foreach path in array files loop
  if split_part(path,'/',1)<>u::text or path !~* '\.(png|jpe?g|webp|gif)$' or exists(select 1 from public.posts where media_paths @> array[path]) or exists(select 1 from public.comments where media_paths @> array[path]) then raise exception 'Неверное вложение';end if;
  select metadata into obj from storage.objects where bucket_id='memories' and name=path and owner_id=u::text;
  if not found or coalesce(obj->>'mimetype','') not in ('image/jpeg','image/png','image/webp','image/gif') or coalesce((obj->>'size')::bigint,0) not between 1 and 15728640 then raise exception 'Фото не найдено или превышает 15 МБ';end if;
 end loop;
 insert into public.comments(post_id,author_id,parent_id,body,depth,media_paths) values(p_post,u,p_parent,trim(coalesce(p_body,'')),d,files) returning id into rid;
 update public.posts set comment_count=comment_count+1 where id=p_post;return rid;
end $$;
revoke all on function public.add_comment_media(uuid,uuid,text,text[]) from public,anon,authenticated;
grant execute on function public.add_comment_media(uuid,uuid,text,text[]) to authenticated;
-- Keep old clients functional and enforce the same validation.
create or replace function public.add_comment(p_post uuid,p_parent uuid,p_body text) returns uuid language sql security invoker set search_path='' as $$
 select public.add_comment_media(p_post,p_parent,p_body,'{}'::text[])
$$;
create or replace function public.can_read_media(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.posts where media_paths @> array[p_name] and (status='approved' or author_id=auth.uid() or public.is_staff()))
 or exists(select 1 from public.comments c join public.posts p on p.id=c.post_id where c.media_paths @> array[p_name] and (p.status='approved' or p.author_id=auth.uid() or public.is_staff()))
$$;
create or replace function public.can_remove_orphan_media(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select public.is_member() and split_part(p_name,'/',1)=auth.uid()::text
 and not exists(select 1 from public.posts where media_paths @> array[p_name])
 and not exists(select 1 from public.comments where media_paths @> array[p_name])
$$;
-- Administrators authenticated at AAL2 have no attachment-count or personal upload quota.
-- Actual bucket/project storage capacity and per-file constraints still apply to every account.
create or replace function public.can_upload_memory() returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
 if not public.is_member() then return false;end if;
 if public.is_admin() then return true;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':media',0));
 return (select count(*)<24 from storage.objects where bucket_id='memories' and owner_id=auth.uid()::text and created_at>now()-interval '24 hours')
 and (select coalesce(sum(coalesce((metadata->>'size')::bigint,0)),0)<524288000 from storage.objects where bucket_id='memories' and owner_id=auth.uid()::text);
end $$;
create or replace function sandpex_private.check_memory_files(p_files text[],p_user uuid,p_post uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare path text;obj record;pictures int=0;videos int=0;sz bigint;max_video bigint=public.memory_limit();unlimited boolean=public.is_admin() and p_user=auth.uid();
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text||':attachment-use',0));
 if (not unlimited and cardinality(p_files)>17) or cardinality(p_files)<>(select count(distinct x) from unnest(p_files) x) then raise exception 'Недопустимый список вложений';end if;
 foreach path in array p_files loop
  if path is null or split_part(path,'/',1)<>p_user::text or exists(select 1 from public.posts where (p_post is null or id<>p_post) and media_paths @> array[path]) or exists(select 1 from public.comments where media_paths @> array[path]) then raise exception 'Неверное вложение';end if;
  select metadata into obj from storage.objects where bucket_id='memories' and name=path and owner_id=p_user::text;
  if not found then raise exception 'Вложение не найдено';end if;
  sz=coalesce((obj.metadata->>'size')::bigint,0);
  if sz<=0 then raise exception 'Некорректный размер вложения';end if;
  if path ~* '\.(png|jpe?g|webp|gif)$' and coalesce(obj.metadata->>'mimetype','') in ('image/jpeg','image/png','image/webp','image/gif') then
   pictures=pictures+1;if sz>15728640 then raise exception 'Фото не больше 15 МБ';end if;
  elsif path ~* '\.(mp4|webm|mov)$' and coalesce(obj.metadata->>'mimetype','') in ('video/mp4','video/webm','video/quicktime') then
   videos=videos+1;if sz>max_video then raise exception 'Видео превышает лимит хранилища';end if;
  else raise exception 'Неподдерживаемый тип файла';end if;
 end loop;
 if not unlimited and (pictures>15 or videos>2) then raise exception 'До 15 фото и 2 видео';end if;
end $$;
-- Reposts are deduplicated by person. A repost points to the original, not duplicated files.
create table public.post_reposts(post_id uuid not null references public.posts(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,created_at timestamptz not null default now(),primary key(post_id,user_id));
alter table public.post_reposts enable row level security;
revoke all on public.post_reposts from public,anon,authenticated;
grant select on public.post_reposts to anon,authenticated;
create policy reposts_read on public.post_reposts for select to anon,authenticated using(public.can_read_post(post_id) and (auth.uid() is not null or exists(select 1 from public.profiles p where p.id=user_id and p.verified)));
create index post_reposts_user_idx on public.post_reposts(user_id,created_at desc);
alter table public.posts add column if not exists repost_count integer not null default 0 check(repost_count>=0);
create or replace function sandpex_private.adjust_repost_count() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then update public.posts set repost_count=repost_count+1 where id=new.post_id;
 else update public.posts set repost_count=greatest(0,repost_count-1) where id=old.post_id;end if;return null;
end $$;
create trigger repost_count_change after insert or delete on public.post_reposts for each row execute function sandpex_private.adjust_repost_count();
create or replace function public.toggle_repost(p_post uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();n int;active boolean;
begin
 perform sandpex_private.rate('repost',60,interval '1 hour');
 perform 1 from public.posts where id=p_post and status='approved' for update;if not found then raise exception 'Пост недоступен';end if;
 delete from public.post_reposts where post_id=p_post and user_id=u;get diagnostics n=row_count;
 active=n=0;if active then insert into public.post_reposts(post_id,user_id) values(p_post,u);end if;
 select repost_count into n from public.posts where id=p_post;return jsonb_build_object('active',active,'count',n);
end $$;
revoke all on function public.toggle_repost(uuid) from public,anon,authenticated;
grant execute on function public.toggle_repost(uuid) to authenticated;

-- Only accepted friend relationships are exposed, not private or pending requests.
-- For unsigned visitors, only verified profiles and their public activity are returned.
create or replace function public.profile_people(p_id uuid,p_kind text,p_offset int default 0)
returns table(id uuid,amount bigint) language sql stable security definer set search_path='' as $$
 with eligible as (select p.id from public.profiles p where p.id=p_id and (auth.uid() is not null or p.verified)),
 entries as (
 select case when f.sender_id=p_id then f.recipient_id else f.sender_id end as uid,1::bigint as n from public.friendships f where p_kind='friends' and f.status='accepted' and p_id in(f.sender_id,f.recipient_id)
 union all select f.follower_id,1 from public.follows f where p_kind='followers' and f.followed_id=p_id and not sandpex_private.is_friend(f.follower_id,f.followed_id)
 union all select f.followed_id,1 from public.follows f where p_kind='following' and f.follower_id=p_id and not sandpex_private.is_friend(f.follower_id,f.followed_id)
 union all select l.user_id,count(*) from public.post_likes l join public.posts a on a.id=l.post_id where p_kind='likes' and a.author_id=p_id and a.status='approved' group by l.user_id
 )
 select p.id,e.n from entries e join public.profiles p on p.id=e.uid where exists(select 1 from eligible) and (auth.uid() is not null or p.verified)
 order by e.n desc,lower(p.nickname),p.id limit 50 offset greatest(0,least(coalesce(p_offset,0),10000))
$$;
create or replace function public.community_people(p_kind text,p_offset int default 0)
returns table(id uuid,amount bigint) language sql stable security definer set search_path='' as $$
 with scores as (
 select author_id uid,sum(like_count)::bigint n from public.posts where p_kind='likes' and status='approved' group by author_id
 union all select followed_id,count(*) from public.follows f where p_kind='subscriptions' and not sandpex_private.is_friend(f.follower_id,f.followed_id) group by followed_id
 )
 select p.id,coalesce(s.n,0) from public.profiles p left join scores s on s.uid=p.id
 where p_kind in ('members','likes','subscriptions') and not p.restricted and (auth.uid() is not null or p.verified) and (p_kind='members' or coalesce(s.n,0)>0)
 order by coalesce(s.n,0) desc,lower(p.nickname),p.id limit 50 offset greatest(0,least(coalesce(p_offset,0),10000))
$$;
revoke all on function public.profile_people(uuid,text,int),public.community_people(text,int) from public,anon,authenticated;
grant execute on function public.profile_people(uuid,text,int),public.community_people(text,int) to anon,authenticated;
-- Adjust only original positions, never overwrite a later edit by the owner.
update public.map_overrides set x=-738.0 where player_id=1780928081766 and x=-661.789 and y=-43;
update public.map_overrides set x=-570.0 where player_id=1780936073941 and x=-483.836 and y=-43;
update public.map_overrides set x=-419.0 where player_id=1780936270900 and x=-305.0 and y=-43;
