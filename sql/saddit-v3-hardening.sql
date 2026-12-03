begin;
-- Bound upload allocation to the account, not only individual file size.
create function public.can_upload_social(p_bucket text) returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.terms_current() then return false;end if;
 if not exists(select 1 from public.profiles where id=auth.uid()) then return false;end if;
 if p_bucket='avatars' then
 if not public.is_member() then return false;end if;
 return (select count(*)<6 from storage.objects where bucket_id='avatars' and owner_id=auth.uid()::text);
 elsif p_bucket='support-media' then
 return (select count(*)<50 from storage.objects where bucket_id='support-media' and owner_id=auth.uid()::text and created_at>now()-interval '24 hours');
 end if;
 return false;
end;$$;
revoke all on function public.can_upload_social(text) from public,anon,authenticated;
grant execute on function public.can_upload_social(text) to authenticated;
drop policy saddit_avatar_upload on storage.objects;
create policy saddit_avatar_upload on storage.objects for insert to authenticated with check(bucket_id='avatars' and (select public.can_upload_social('avatars')) and (storage.foldername(name))[1]=(select auth.uid()::text));
drop policy saddit_support_upload on storage.objects;
create policy saddit_support_upload on storage.objects for insert to authenticated with check(bucket_id='support-media' and (select public.can_upload_social('support-media')) and (storage.foldername(name))[1]=(select auth.uid()::text));
create function public.edit_post_full(p_id uuid,p_title text,p_body text,p_media text[]) returns void language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();r public.posts;f text;files text[]=coalesce(p_media,'{}');
begin
 perform sandpex_private.rate('edit_post',10,interval '1 hour');
 select * into r from public.posts where id=p_id and author_id=u for update;
 if not found then raise exception 'Пост недоступен';end if;
 if cardinality(files)>4 or cardinality(files)<>(select count(distinct x) from unnest(files) as x) then raise exception 'Не более 4 файлов';end if;
 foreach f in array files loop
 if not (f=any(r.media_paths)) and (split_part(f,'/',1)<>u::text or not exists(select 1 from storage.objects where bucket_id='memories' and name=f and owner_id=u::text) or exists(select 1 from public.posts where id<>p_id and f=any(media_paths))) then raise exception 'Неверное вложение';end if;
 end loop;
 if length(trim(coalesce(p_body,'')))=0 and cardinality(files)=0 then raise exception 'Добавьте текст или вложение';end if;
 update public.posts set title=trim(p_title),body=trim(coalesce(p_body,'')),media_paths=files,edited_at=now(),status='pending',reason='',pinned=false,reviewed_at=null where id=p_id;
end;$$;
revoke all on function public.edit_post_full(uuid,text,text,text[]) from public,anon,authenticated;
grant execute on function public.edit_post_full(uuid,text,text,text[]) to authenticated;
commit;
