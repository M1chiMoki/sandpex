-- Shared text drafts; invited authors must accept before sharing or being credited.
create table public.shared_drafts(id uuid primary key default gen_random_uuid(),owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,title text not null default '' check(char_length(title)<=160),body text not null default '' check(char_length(body)<=10000),revision integer not null default 0,updated_at timestamptz not null default now(),published_post uuid references public.posts(id) on delete set null);
create table public.shared_draft_members(draft_id uuid not null references public.shared_drafts(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,accepted boolean not null default false,primary key(draft_id,user_id));
alter table public.shared_drafts enable row level security;
alter table public.shared_draft_members enable row level security;
create or replace function public.can_access_shared_draft(d uuid,write_access boolean default true) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.shared_drafts s where s.id=d and (s.owner_id=auth.uid() or exists(select 1 from public.shared_draft_members m where m.draft_id=d and m.user_id=auth.uid() and (m.accepted or not write_access))))
$$;
revoke all on function public.can_access_shared_draft(uuid,boolean) from public;
grant execute on function public.can_access_shared_draft(uuid,boolean) to authenticated;
create policy "shared draft read" on public.shared_drafts for select to authenticated using(public.can_access_shared_draft(id,false));
create policy "shared draft create" on public.shared_drafts for insert to authenticated with check(public.next_user() and owner_id=auth.uid());
create policy "shared member read" on public.shared_draft_members for select to authenticated using(public.can_access_shared_draft(draft_id,false));
revoke all on public.shared_drafts,public.shared_draft_members from anon,authenticated;
grant select on public.shared_drafts,public.shared_draft_members to authenticated;
grant insert(title,body) on public.shared_drafts to authenticated;
create or replace function public.invite_shared_draft(d uuid,u uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.next_user() or not exists(select 1 from public.shared_drafts s where s.id=d and s.owner_id=auth.uid() and s.published_post is null) or u=auth.uid() or not exists(select 1 from public.profiles p where p.id=u and not p.restricted) then raise exception 'Недоступно';end if;
 if (select count(*) from public.shared_draft_members where draft_id=d)>=10 then raise exception 'Не более 10 соавторов';end if;
 insert into public.shared_draft_members(draft_id,user_id) values(d,u) on conflict do nothing;
end$$;
create or replace function public.accept_shared_draft(d uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.next_user() then raise exception 'Недоступно';end if;update public.shared_draft_members set accepted=true where draft_id=d and user_id=auth.uid();
end$$;
create or replace function public.save_shared_draft(d uuid,rev integer,t text,b text) returns integer language plpgsql security definer set search_path='' as $$
declare next_rev integer;
begin
 if not public.next_user() or not public.can_access_shared_draft(d,true) then raise exception 'Недоступно';end if;
 update public.shared_drafts set title=t,body=b,revision=revision+1,updated_at=now() where id=d and revision=rev and published_post is null returning revision into next_rev;
 if next_rev is null then raise exception 'Черновик изменён соавтором. Скопируйте свои правки и обновите черновик.';end if;
 return next_rev;
end$$;
create table public.post_coauthors(post_id uuid not null references public.posts(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,primary key(post_id,user_id));
alter table public.post_coauthors enable row level security;
create policy "coauthors read" on public.post_coauthors for select to anon,authenticated using(public.can_read_post(post_id));
revoke all on public.post_coauthors from anon,authenticated;
grant select on public.post_coauthors to anon,authenticated;
create or replace function public.publish_shared_draft(d uuid,rev integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare draft public.shared_drafts%rowtype; result jsonb; pid uuid;
begin
 if not public.next_user() then raise exception 'Недоступно';end if;
 select * into draft from public.shared_drafts where id=d and owner_id=auth.uid() and revision=rev and published_post is null for update;
 if not found then raise exception 'Черновик изменён или уже опубликован';end if;
 result:=public.submit_post_v6(draft.title,draft.body,'{}'::text[],'[]'::jsonb,'{}'::jsonb,'{}'::jsonb);
 pid:=(result->>'id')::uuid;
 if pid is null then raise exception 'Пост не создан';end if;
 insert into public.post_coauthors(post_id,user_id) select pid,user_id from public.shared_draft_members where draft_id=d and accepted;
 update public.shared_drafts set published_post=pid where id=d;
 return result;
end$$;
revoke all on function public.invite_shared_draft(uuid,uuid),public.accept_shared_draft(uuid),public.save_shared_draft(uuid,integer,text,text),public.publish_shared_draft(uuid,integer) from public;
grant execute on function public.invite_shared_draft(uuid,uuid),public.accept_shared_draft(uuid),public.save_shared_draft(uuid,integer,text,text),public.publish_shared_draft(uuid,integer) to authenticated;

-- Private attachments in conversations. Access never grants read rights to third parties.
create table public.message_attachments(message_id uuid primary key references public.messages(id) on delete cascade,path text not null unique,name text not null check(char_length(name) between 1 and 200),mime text not null,bytes bigint not null check(bytes between 1 and 26214400));
alter table public.message_attachments enable row level security;
create policy "message attachment participant" on public.message_attachments for select to authenticated using(exists(select 1 from public.messages m where m.id=message_id and m.deleted_at is null and auth.uid() in(m.sender_id,m.recipient_id)));
revoke all on public.message_attachments from anon,authenticated;
grant select on public.message_attachments to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('chat-files','chat-files',false,26214400,array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','application/zip','application/x-zip-compressed','application/x-rar-compressed','application/vnd.rar','application/x-7z-compressed','application/pdf','text/plain','image/jpeg','image/png','image/webp','video/mp4','video/webm','application/octet-stream']);
create or replace function public.can_upload_chat_file() returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.next_user() then return false;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':chat-file',0));
 return (select count(*)<30 from storage.objects where bucket_id='chat-files' and owner_id=auth.uid()::text and created_at>now()-interval '1 day') and (select coalesce(sum(coalesce((metadata->>'size')::bigint,0)),0)<104857600 from storage.objects where bucket_id='chat-files' and owner_id=auth.uid()::text);
end$$;
create or replace function public.can_read_chat_file(p text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.message_attachments a join public.messages m on m.id=a.message_id where a.path=p and m.deleted_at is null and auth.uid() in(m.sender_id,m.recipient_id))
$$;
create or replace function public.can_delete_chat_file(p text) returns boolean language sql stable security definer set search_path='' as $$
select split_part(p,'/',1)=auth.uid()::text and not exists(select 1 from public.message_attachments a join public.messages m on m.id=a.message_id where a.path=p and m.deleted_at is null)
$$;
revoke all on function public.can_upload_chat_file(),public.can_read_chat_file(text),public.can_delete_chat_file(text) from public;
grant execute on function public.can_upload_chat_file(),public.can_read_chat_file(text),public.can_delete_chat_file(text) to authenticated;
create policy "chat file upload" on storage.objects for insert to authenticated with check(bucket_id='chat-files' and (storage.foldername(name))[1]=auth.uid()::text and public.can_upload_chat_file());
create policy "chat file read" on storage.objects for select to authenticated using(bucket_id='chat-files' and ((storage.foldername(name))[1]=auth.uid()::text or public.can_read_chat_file(name)));
create policy "chat file delete" on storage.objects for delete to authenticated using(bucket_id='chat-files' and public.can_delete_chat_file(name));
create or replace function public.send_file_message(recipient uuid,path text,filename text) returns uuid language plpgsql security definer set search_path='' as $$
declare obj storage.objects%rowtype; mid uuid; mime text; sz bigint;
begin
 if not public.next_user() or split_part(path,'/',1)<>auth.uid()::text or char_length(trim(filename)) not between 1 and 200 then raise exception 'Недоступно';end if;
 select * into obj from storage.objects where bucket_id='chat-files' and name=path and owner_id=auth.uid()::text;
 if not found then raise exception 'Файл не найден';end if;
 mime:=coalesce(obj.metadata->>'mimetype','application/octet-stream');sz:=(obj.metadata->>'size')::bigint;
 mid:=public.send_message(recipient,case when mime like 'audio/%' then 'Голосовое сообщение' else 'Файл: '||filename end);
 insert into public.message_attachments(message_id,path,name,mime,bytes) values(mid,path,filename,mime,sz);
 return mid;
end$$;
revoke all on function public.send_file_message(uuid,text,text) from public;
grant execute on function public.send_file_message(uuid,text,text) to authenticated;
