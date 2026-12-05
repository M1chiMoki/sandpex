-- Scoped, stable references let a draft link to a folder before it has a server ID.
-- Actual gallery IDs remain server-generated; the reference key is unique only within a post.
alter table public.post_folders add column ref_key uuid;
create unique index post_folders_reference_key on public.post_folders(post_id,ref_key) where ref_key is not null;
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
 if jsonb_array_length(new_folders)>10 or jsonb_array_length(renamed)>100 or jsonb_array_length(removed)>100 or octet_length(changes::text)>2000000 then raise exception 'Слишком много изменений папок за один раз';end if;
 u=sandpex_private.require_member();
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
