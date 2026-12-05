-- Preserve existing gallery contents; the non-admin count check remains in
-- the authorized RPC, rather than a blanket table constraint.
alter table public.post_folders drop constraint post_folders_media_paths_check;
alter table public.post_folders add constraint post_folders_media_paths_check check(cardinality(media_paths)>=1);

create or replace function public.create_post_folder(p_post uuid,p_title text,p_paths text[],p_names text[]) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member(); rid uuid; num int=cardinality(p_paths); unlimited boolean;
begin
 if not sandpex_private.trusted_publisher(u) then raise exception 'Папки доступны профилям с двойной галочкой и администрации';end if;
 unlimited=exists(select 1 from public.profiles where id=u and role='admin' and not restricted);
 perform sandpex_private.rate('gallery',10,interval '1 hour');
 perform 1 from public.posts where id=p_post and author_id=u and status='approved' for update;
 if not found then raise exception 'Можно добавить папку только к своему опубликованному посту';end if;
 if num is null or num<1 or p_names is null or cardinality(p_names)<>num or num<>(select count(distinct x) from unnest(p_paths) x) then raise exception 'Неверный список фотографий';end if;
 if not unlimited and num>500 then raise exception 'До 500 фотографий в папке';end if;
 if exists(select 1 from unnest(p_names) n where n is null or length(n) not between 1 and 250) then raise exception 'Недопустимое имя файла';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||':gallery-use',0));
 -- One overlap query and one set-based metadata check instead of a separate
 -- pair of queries for every photo. Ownership/size/type/uniqueness stay intact.
 if exists(select 1 from public.post_folders where media_paths && p_paths)
 or exists(select 1 from unnest(p_paths) x(path) where split_part(x.path,'/',1)<>u::text or x.path !~* '\.(png|jpe?g|webp|gif)$') then raise exception 'Неверное вложение папки';end if;
 if exists(select 1 from unnest(p_paths) x(path)
 left join storage.objects o on o.bucket_id='post-galleries' and o.name=x.path and o.owner_id=u::text
 where o.id is null or coalesce(o.metadata->>'mimetype','') not in ('image/jpeg','image/png','image/webp','image/gif') or coalesce((o.metadata->>'size')::bigint,0) not between 1 and 15728640)
 then raise exception 'Фото не найдено или превышает 15 МБ';end if;
 insert into public.post_folders(post_id,title,media_paths,file_names) values(p_post,trim(p_title),p_paths,p_names) returning id into rid;
 return rid;
end $$;
revoke all on function public.create_post_folder(uuid,text,text[],text[]) from public,anon,authenticated;
grant execute on function public.create_post_folder(uuid,text,text[],text[]) to authenticated;

-- Bounded, case-insensitive lookup uses the existing lower(nickname) index
-- and respects the caller's existing profile RLS.
create or replace function public.find_mention_profiles(p_names text[])
returns table(id uuid,nickname text,verified boolean)
language sql stable security invoker set search_path='' as $$
 select p.id,p.nickname,p.verified from public.profiles p
 where lower(p.nickname) in (select lower(n) from unnest(coalesce(p_names,'{}'::text[])) n where length(n) between 1 and 32 limit 30)
 and (p.verified or auth.uid() is not null)
$$;
revoke all on function public.find_mention_profiles(text[]) from public,anon,authenticated;
grant execute on function public.find_mention_profiles(text[]) to anon,authenticated;

create or replace function sandpex_private.apply_folder_changes(p_post uuid,p_changes jsonb)
returns text[] language plpgsql security definer set search_path='' as $$
declare u uuid; changes jsonb=coalesce(p_changes,'{}'::jsonb);
 new_folders jsonb; renamed jsonb; removed jsonb; item jsonb; folder_id uuid;
 created_folder uuid; paths text[]; orphan_paths text[]='{}';
begin
 if jsonb_typeof(changes)<>'object' then raise exception 'Неверный список папок';end if;
 new_folders=coalesce(changes->'new','[]'::jsonb);
 renamed=coalesce(changes->'rename','[]'::jsonb);
 removed=coalesce(changes->'remove','[]'::jsonb);
 if jsonb_typeof(new_folders)<>'array' or jsonb_typeof(renamed)<>'array' or jsonb_typeof(removed)<>'array' then raise exception 'Неверный список папок';end if;
 if jsonb_array_length(new_folders)=0 and jsonb_array_length(renamed)=0 and jsonb_array_length(removed)=0 then return orphan_paths;end if;
 if jsonb_array_length(new_folders)>10 or jsonb_array_length(renamed)>100 or jsonb_array_length(removed)>100 then raise exception 'Слишком много изменений папок за один раз';end if;
 u=sandpex_private.require_member();
 if octet_length(changes::text)>2000000 and not exists(select 1 from public.profiles where id=u and role='admin' and not restricted) then raise exception 'Слишком большой список папок';end if;
 if not sandpex_private.trusted_publisher(u) then raise exception 'Недостаточно прав для управления папками';end if;
 perform 1 from public.posts where id=p_post and author_id=u and status='approved' for update;
 if not found then raise exception 'Папки можно сохранять только в своём опубликованном посте';end if;
 for item in select value from jsonb_array_elements(renamed) loop
  folder_id=(item->>'id')::uuid;
  update public.post_folders set title=trim(item->>'title') where id=folder_id and post_id=p_post;
  if not found then raise exception 'Папка уже удалена или недоступна';end if;
 end loop;
 for item in select value from jsonb_array_elements(removed) loop
  folder_id=(item#>>'{}')::uuid;
  delete from public.post_folders where id=folder_id and post_id=p_post returning media_paths into paths;
  if not found then raise exception 'Папка уже удалена или недоступна';end if;
  orphan_paths=orphan_paths||paths;
 end loop;
 for item in select value from jsonb_array_elements(new_folders) loop
  if jsonb_typeof(item->'paths') is distinct from 'array' or jsonb_typeof(item->'names') is distinct from 'array' then raise exception 'Неверные вложения папки';end if;
  created_folder=public.create_post_folder(p_post,item->>'title',array(select jsonb_array_elements_text(item->'paths')),array(select jsonb_array_elements_text(item->'names')));
  if item->>'ref_key' is not null then
   update public.post_folders set ref_key=(item->>'ref_key')::uuid where id=created_folder and post_id=p_post;
  end if;
 end loop;
 return orphan_paths;
end $$;
revoke all on function sandpex_private.apply_folder_changes(uuid,jsonb) from public,anon,authenticated;

notify pgrst,'reload schema';
