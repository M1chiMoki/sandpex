-- AVI is an allowed video attachment, subject to all existing limits.
-- Only change bucket configuration; never change individual storage objects.
update storage.buckets set allowed_mime_types=array_append(allowed_mime_types,'video/x-msvideo')
where id='memories' and allowed_mime_types is not null and not ('video/x-msvideo'=any(allowed_mime_types));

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
  elsif (path ~* '\.(mp4|webm|mov)$' and coalesce(obj.metadata->>'mimetype','') in ('video/mp4','video/webm','video/quicktime')) or (path ~* '\.avi$' and coalesce(obj.metadata->>'mimetype','')='video/x-msvideo') then
   videos=videos+1;if sz>max_video then raise exception 'Видео превышает лимит хранилища';end if;
  else raise exception 'Неподдерживаемый тип файла';end if;
 end loop;
 if not unlimited and (pictures>15 or videos>2) then raise exception 'До 15 фото и 2 видео';end if;
end $function$;
revoke all on function sandpex_private.check_memory_files(text[],uuid,uuid) from public,anon,authenticated;
notify pgrst,'reload schema';
