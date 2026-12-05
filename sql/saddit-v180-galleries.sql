
-- SandPex 1.8.0: preserve published posts, gallery folders, photo replies.
-- The new privileges apply only to publishing, not to role grants or moderator actions.
create or replace function sandpex_private.trusted_publisher(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=p_id and not p.restricted and ((p.verified and p.legend) or p.role in ('admin','moder')));
$$;
revoke all on function sandpex_private.trusted_publisher(uuid) from public,anon,authenticated;

create table public.post_revisions(
 post_id uuid primary key references public.posts(id) on delete cascade,
 title text not null check(length(title) between 1 and 160),
 body text not null check(length(body)<=10000),
 media_paths text[] not null default '{}',
 formatting jsonb not null default '[]',
 media_sizes jsonb not null default '{}',
 updated_at timestamptz not null default now(),
 status text not null default 'pending' check(status in ('pending','rejected')),
 reason text not null default ''
);
alter table public.post_revisions enable row level security;
revoke all on public.post_revisions from public,anon,authenticated;
grant select on public.post_revisions to authenticated;
create policy revision_read on public.post_revisions for select to authenticated using(
 exists(select 1 from public.posts p where p.id=post_id and (p.author_id=(select auth.uid()) or (select public.is_staff())))
);
create index post_revisions_media_lookup on public.post_revisions using gin(media_paths);
alter table public.posts add column media_sizes jsonb not null default '{}';

CREATE OR REPLACE FUNCTION sandpex_private.check_memory_files(p_files text[], p_user uuid, p_post uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare path text;obj record;pictures int=0;videos int=0;sz bigint;max_video bigint=public.memory_limit();unlimited boolean=p_user=auth.uid() and exists(select 1 from public.profiles where id=p_user and role='admin' and not restricted);
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text||':attachment-use',0));
 if (not unlimited and cardinality(p_files)>17) or cardinality(p_files)<>(select count(distinct x) from unnest(p_files) x) then raise exception 'Недопустимый список вложений';end if;
 foreach path in array p_files loop
  if path is null or split_part(path,'/',1)<>p_user::text or exists(select 1 from public.posts where (p_post is null or id<>p_post) and media_paths @> array[path]) or exists(select 1 from public.comments where media_paths @> array[path]) or exists(select 1 from public.post_revisions where (p_post is null or post_id<>p_post) and media_paths @> array[path]) then raise exception 'Неверное вложение';end if;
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
end $function$;
CREATE OR REPLACE FUNCTION public.add_comment_media(p_post uuid, p_parent uuid, p_body text, p_media text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid=sandpex_private.require_member();d int=0;rid uuid;files text[]=coalesce(p_media,'{}');path text;obj jsonb;
begin
 perform sandpex_private.rate('comment',40,interval '1 hour');
 if not exists(select 1 from public.posts where id=p_post and status='approved') then raise exception 'Пост недоступен';end if;
 if cardinality(files)>0 and not sandpex_private.legend_publisher(u) then raise exception 'Фото в комментариях доступны только легендам проекта';end if;
 if cardinality(files)>5 or cardinality(files)<>(select count(distinct x) from unnest(files) x) then raise exception 'До 5 фотографий';end if;
 if p_parent is not null then select depth+1 into d from public.comments where id=p_parent and post_id=p_post;if not found then raise exception 'Неверная ветка';end if;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||':attachment-use',0));
 foreach path in array files loop
  if split_part(path,'/',1)<>u::text or path !~* '\.(png|jpe?g|webp|gif)$' or exists(select 1 from public.posts where media_paths @> array[path]) or exists(select 1 from public.comments where media_paths @> array[path]) or exists(select 1 from public.post_revisions where media_paths @> array[path]) then raise exception 'Неверное вложение';end if;
  select metadata into obj from storage.objects where bucket_id='memories' and name=path and owner_id=u::text;
  if not found or coalesce(obj->>'mimetype','') not in ('image/jpeg','image/png','image/webp','image/gif') or coalesce((obj->>'size')::bigint,0) not between 1 and 15728640 then raise exception 'Фото не найдено или превышает 15 МБ';end if;
 end loop;
 insert into public.comments(post_id,author_id,parent_id,body,depth,media_paths) values(p_post,u,p_parent,trim(coalesce(p_body,'')),d,files) returning id into rid;
 update public.posts set comment_count=comment_count+1 where id=p_post;return rid;
end $function$;
CREATE OR REPLACE FUNCTION public.submit_post(p_title text, p_body text, p_media text[] DEFAULT '{}'::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid=sandpex_private.require_member();rid uuid;files text[]=coalesce(p_media,'{}'); trusted boolean=sandpex_private.trusted_publisher(u);
begin
 perform sandpex_private.rate('post',5,interval '24 hours');
 perform sandpex_private.check_memory_files(files,u);
 if length(trim(coalesce(p_body,'')))=0 and cardinality(files)=0 then raise exception 'Добавьте текст или вложение';end if;
 insert into public.posts(author_id,title,body,media_paths,status,reviewed_at) values(u,trim(p_title),trim(coalesce(p_body,'')),files,case when trusted then 'approved' else 'pending' end,case when trusted then now() else null end) returning id into rid;return rid;
end $function$;
CREATE OR REPLACE FUNCTION public.can_upload_memory()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not public.is_member() then return false;end if;
 if exists(select 1 from public.profiles where id=auth.uid() and role='admin' and not restricted) then return true;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':media',0));
 return (select count(*)<24 from storage.objects where bucket_id='memories' and owner_id=auth.uid()::text and created_at>now()-interval '24 hours')
 and (select coalesce(sum(coalesce((metadata->>'size')::bigint,0)),0)<524288000 from storage.objects where bucket_id='memories' and owner_id=auth.uid()::text);
end $function$;

create or replace function public.can_read_media(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.posts where media_paths @> array[p_name] and (status='approved' or author_id=auth.uid() or public.is_staff()))
 or exists(select 1 from public.comments c join public.posts p on p.id=c.post_id where c.media_paths @> array[p_name] and (p.status='approved' or p.author_id=auth.uid() or public.is_staff()))
 or exists(select 1 from public.post_revisions r join public.posts p on p.id=r.post_id where r.media_paths @> array[p_name] and (p.author_id=auth.uid() or public.is_staff()));
$$;
create or replace function public.can_remove_orphan_media(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select public.is_member() and split_part(p_name,'/',1)=auth.uid()::text
 and not exists(select 1 from public.posts where media_paths @> array[p_name])
 and not exists(select 1 from public.comments where media_paths @> array[p_name])
 and not exists(select 1 from public.post_revisions where media_paths @> array[p_name]);
$$;

create function sandpex_private.clean_media_sizes(p_sizes jsonb,p_files text[]) returns jsonb language sql immutable set search_path='' as $$
 select coalesce(jsonb_object_agg(k,v),'{}'::jsonb)
 from jsonb_each(case when jsonb_typeof(p_sizes)='object' then p_sizes else '{}'::jsonb end) e(k,v)
 where k=any(p_files) and jsonb_typeof(v)='array' and v::text ~ '^\[[1-9][0-9]{0,4}, [1-9][0-9]{0,4}\]$';
$$;
revoke all on function sandpex_private.clean_media_sizes(jsonb,text[]) from public,anon,authenticated;

create or replace function public.edit_post_v4(p_id uuid,p_title text,p_body text,p_media text[],p_format jsonb) returns void language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member(); r public.posts; prev public.post_revisions; files text[]; sizes jsonb; fmt jsonb=sandpex_private.validate_format(p_body,p_format); trusted boolean=sandpex_private.trusted_publisher(u);
begin
 perform sandpex_private.rate('edit_post',10,interval '1 hour');
 select * into r from public.posts where id=p_id and author_id=u for update;
 if not found or r.reason='Удалено автором' then raise exception 'Пост недоступен';end if;
 select * into prev from public.post_revisions where post_id=p_id;
 files=coalesce(p_media,prev.media_paths,r.media_paths);
 if files is distinct from r.media_paths and (prev.post_id is null or files is distinct from prev.media_paths) then perform sandpex_private.check_memory_files(files,u,p_id);end if;
 if length(trim(coalesce(p_body,'')))=0 and cardinality(files)=0 then raise exception 'Добавь текст или вложение';end if;
 sizes=sandpex_private.clean_media_sizes(coalesce(prev.media_sizes,r.media_sizes),files);
 -- The old, approved post stays live until its ordinary author's revision is approved.
 if r.status='approved' and not trusted then
  insert into public.post_revisions(post_id,title,body,media_paths,formatting,media_sizes) values(p_id,trim(p_title),trim(coalesce(p_body,'')),files,fmt,sizes)
  on conflict(post_id) do update set title=excluded.title,body=excluded.body,media_paths=excluded.media_paths,formatting=excluded.formatting,media_sizes=excluded.media_sizes,updated_at=clock_timestamp(),status='pending',reason='';
  return;
 end if;
 trusted=trusted and r.status<>'rejected' and not (r.status='pending' and r.reason<>'');
 update public.posts set title=trim(p_title),body=trim(coalesce(p_body,'')),media_paths=files,formatting=fmt,media_sizes=sizes,edited_at=now(),
 status=case when trusted then 'approved' else 'pending' end,reason='',pinned=case when trusted then pinned else false end,
 reviewed_at=case when trusted then now() else null end where id=p_id;
 delete from public.post_revisions where post_id=p_id;
end $$;
create or replace function public.edit_post_full(p_id uuid,p_title text,p_body text,p_media text[]) returns void language sql security invoker set search_path='' as $$
 select public.edit_post_v4(p_id,p_title,p_body,p_media,'[]'::jsonb);
$$;
create function public.submit_post_v5(p_title text,p_body text,p_media text[],p_format jsonb,p_sizes jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid;
begin
 rid=public.submit_post_v4(p_title,p_body,p_media,p_format);
 update public.posts set media_sizes=sandpex_private.clean_media_sizes(p_sizes,media_paths) where id=rid and author_id=auth.uid();
 return rid;
end $$;
create function public.edit_post_v5(p_id uuid,p_title text,p_body text,p_media text[],p_format jsonb,p_sizes jsonb) returns text language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member(); result text;
begin
 perform public.edit_post_v4(p_id,p_title,p_body,p_media,p_format);
 if exists(select 1 from public.post_revisions where post_id=p_id and status='pending') then
  update public.post_revisions set media_sizes=sandpex_private.clean_media_sizes(p_sizes,media_paths) where post_id=p_id;return 'revision';
 end if;
 update public.posts set media_sizes=sandpex_private.clean_media_sizes(p_sizes,media_paths) where id=p_id and author_id=u returning status into result;
 return result;
end $$;
create function public.review_post_revision(p_id uuid,p_updated_at timestamptz,p_approve boolean,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare p public.posts;r public.post_revisions;role_name text;
begin
 if not public.is_staff() then raise exception 'Недостаточно прав';end if;
 select * into p from public.posts where id=p_id and status='approved' for update;
 if not found then raise exception 'Пост больше не опубликован';end if;
 select * into r from public.post_revisions where post_id=p_id and status='pending' and updated_at=p_updated_at for update;
 if not found then raise exception 'Правки изменились или уже рассмотрены';end if;
 select role into role_name from public.profiles where id=p.author_id;
 if role_name in ('admin','moder') and not public.is_admin() then raise exception 'Только ADMIN';end if;
 if p_approve then
  update public.posts set title=r.title,body=r.body,media_paths=r.media_paths,formatting=r.formatting,media_sizes=r.media_sizes,edited_at=now(),reviewed_at=now() where id=p_id;
  delete from public.post_revisions where post_id=p_id;
 else
  update public.post_revisions set status='rejected',reason=left(coalesce(p_reason,''),1000) where post_id=p_id;
 end if;
end $$;
create function sandpex_private.clear_unpublished_revision() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='approved' and new.status<>'approved' then delete from public.post_revisions where post_id=new.id;end if;
 return new;
end $$;
revoke all on function sandpex_private.clear_unpublished_revision() from public,anon,authenticated;
create trigger clear_unpublished_revision after update of status on public.posts for each row execute function sandpex_private.clear_unpublished_revision();

-- Separate image galleries. The same post owns each folder; images never inflate the inline album.
create table public.post_folders(
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.posts(id) on delete cascade,
 title text not null check(length(title) between 1 and 120),
 media_paths text[] not null check(cardinality(media_paths) between 1 and 500),
 file_names text[] not null,
 image_count integer generated always as (cardinality(media_paths)) stored,
 created_at timestamptz not null default now(),
 check(cardinality(media_paths)=cardinality(file_names))
);
alter table public.post_folders enable row level security;
revoke all on public.post_folders from public,anon,authenticated;
grant select on public.post_folders to anon,authenticated;
create policy folder_read on public.post_folders for select to anon,authenticated using(public.can_read_post(post_id));
create index post_folders_post on public.post_folders(post_id,created_at);
create index post_folders_media on public.post_folders using gin(media_paths);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('post-galleries','post-galleries',false,15728640,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do nothing;
create function public.can_upload_gallery() returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
 if not public.is_member() or not sandpex_private.trusted_publisher(auth.uid()) then return false;end if;
 if exists(select 1 from public.profiles where id=auth.uid() and role='admin' and not restricted) then return true;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':gallery',0));
 return (select count(*)<500 from storage.objects where bucket_id='post-galleries' and owner_id=auth.uid()::text and created_at>now()-interval '24 hours')
 and (select coalesce(sum(coalesce((metadata->>'size')::bigint,0)),0)<2147483648 from storage.objects where bucket_id='post-galleries' and owner_id=auth.uid()::text);
end $$;
create function public.can_read_gallery_media(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.post_folders f join public.posts p on p.id=f.post_id where f.media_paths @> array[p_name] and (p.status='approved' or p.author_id=auth.uid() or public.is_staff()));
$$;
create function public.can_remove_gallery_media(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select public.is_member() and split_part(p_name,'/',1)=auth.uid()::text and not exists(select 1 from public.post_folders where media_paths @> array[p_name]);
$$;
create policy gallery_upload on storage.objects for insert to authenticated with check(
 bucket_id='post-galleries' and public.can_upload_gallery() and (storage.foldername(name))[1]=auth.uid()::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif)$'
);
create policy gallery_read on storage.objects for select to anon,authenticated using(
 bucket_id='post-galleries' and (public.can_read_gallery_media(name) or (owner_id=auth.uid()::text and public.is_member()))
);
create policy gallery_delete on storage.objects for delete to authenticated using(
 bucket_id='post-galleries' and owner_id=auth.uid()::text and public.can_remove_gallery_media(name)
);
create function public.create_post_folder(p_post uuid,p_title text,p_paths text[],p_names text[]) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member(); rid uuid; path text; obj jsonb; num int=cardinality(p_paths);
begin
 if not sandpex_private.trusted_publisher(u) then raise exception 'Папки доступны профилям с двойной галочкой и администрации';end if;
 perform sandpex_private.rate('gallery',10,interval '1 hour');
 perform 1 from public.posts where id=p_post and author_id=u and status='approved' for update;
 if not found then raise exception 'Можно добавить папку только к своему опубликованному посту';end if;
 if num is null or num not between 1 and 500 or p_names is null or cardinality(p_names)<>num or num<>(select count(distinct x) from unnest(p_paths) x) then raise exception 'До 500 фотографий в папке';end if;
 if exists(select 1 from unnest(p_names) n where n is null or length(n) not between 1 and 250) then raise exception 'Недопустимое имя файла';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||':gallery-use',0));
 foreach path in array p_paths loop
  if split_part(path,'/',1)<>u::text or path !~* '\.(png|jpe?g|webp|gif)$' or exists(select 1 from public.post_folders where media_paths @> array[path]) then raise exception 'Неверное вложение папки';end if;
  select metadata into obj from storage.objects where bucket_id='post-galleries' and name=path and owner_id=u::text;
  if not found or coalesce(obj->>'mimetype','') not in ('image/jpeg','image/png','image/webp','image/gif') or coalesce((obj->>'size')::bigint,0) not between 1 and 15728640 then raise exception 'Фото не найдено или превышает 15 МБ';end if;
 end loop;
 insert into public.post_folders(post_id,title,media_paths,file_names) values(p_post,trim(p_title),p_paths,p_names) returning id into rid;
 return rid;
end $$;
create function public.remove_post_folder(p_id uuid) returns text[] language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member(); paths text[];
begin
 delete from public.post_folders f using public.posts p where f.id=p_id and p.id=f.post_id and p.author_id=u returning f.media_paths into paths;
 if not found then raise exception 'Папка недоступна';end if;
 return paths;
end $$;

alter table public.comments add column reply_image_path text, add column reply_folder_id uuid;
create function public.add_comment_media_v2(p_post uuid,p_parent uuid,p_body text,p_media text[],p_reply_path text,p_reply_folder uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();rid uuid;
begin
 if p_reply_path is not null then
  if p_reply_path !~* '\.(png|jpe?g|webp|gif)$' then raise exception 'Ответить можно только на фото';end if;
  perform 1 from public.posts where id=p_post and status='approved' for update;
  if not found then raise exception 'Пост недоступен';end if;
  if p_reply_folder is null then
   if not exists(select 1 from public.posts where id=p_post and media_paths @> array[p_reply_path]) then raise exception 'Фото не принадлежит посту';end if;
  else
   if not exists(select 1 from public.post_folders where id=p_reply_folder and post_id=p_post and media_paths @> array[p_reply_path]) then raise exception 'Фото не принадлежит этой папке';end if;
  end if;
 elsif p_reply_folder is not null then raise exception 'Выбери фото';end if;
 rid=public.add_comment_media(p_post,p_parent,p_body,p_media);
 update public.comments set reply_image_path=p_reply_path,reply_folder_id=p_reply_folder where id=rid and author_id=u;
 return rid;
end $$;

-- Actual current totals, not stale counters: preserve the existing score formula.
create or replace function public.activity_top() returns table(id uuid,nickname text,verified boolean,role text,avatar_path text,last_seen_at timestamptz,score bigint) language sql stable security definer set search_path='' as $$
 with approved as (select id,author_id from public.posts where status='approved'),
 likes as (select l.post_id,count(*) n from public.post_likes l join approved a on a.id=l.post_id group by l.post_id),
 com as (select c.post_id,count(*) n from public.comments c join approved a on a.id=c.post_id group by c.post_id),
 points as (select a.author_id,sum(5+coalesce(l.n,0)+coalesce(c.n,0))::bigint n from approved a left join likes l on l.post_id=a.id left join com c on c.post_id=a.id group by a.author_id
 union all select c.author_id,count(*)::bigint from public.comments c join approved a on a.id=c.post_id group by c.author_id),
 totals as (select author_id,sum(n)::bigint n from points group by author_id)
 select p.id,p.nickname,p.verified,p.role,p.avatar_path,p.last_seen_at,coalesce(t.n,0) from public.profiles p left join totals t on t.author_id=p.id where not p.restricted order by coalesce(t.n,0) desc,p.created_at,p.id limit 10;
$$;
revoke all on function public.submit_post_v5(text,text,text[],jsonb,jsonb),public.edit_post_v5(uuid,text,text,text[],jsonb,jsonb),public.review_post_revision(uuid,timestamptz,boolean,text),public.can_upload_gallery(),public.can_read_gallery_media(text),public.can_remove_gallery_media(text),public.create_post_folder(uuid,text,text[],text[]),public.remove_post_folder(uuid),public.add_comment_media_v2(uuid,uuid,text,text[],text,uuid) from public,anon,authenticated;
grant execute on function public.submit_post_v5(text,text,text[],jsonb,jsonb),public.edit_post_v5(uuid,text,text,text[],jsonb,jsonb),public.review_post_revision(uuid,timestamptz,boolean,text),public.can_upload_gallery(),public.can_remove_gallery_media(text),public.create_post_folder(uuid,text,text[],text[]),public.remove_post_folder(uuid),public.add_comment_media_v2(uuid,uuid,text,text[],text,uuid) to authenticated;
grant execute on function public.can_read_gallery_media(text) to anon,authenticated;

notify pgrst,'reload schema';
