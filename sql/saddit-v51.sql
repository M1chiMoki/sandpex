begin;
-- Seed the two owners in the existing private allowlist via a private deployment
-- step. Never put personal email addresses in this public migration.
create table if not exists sandpex_private.delegated_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 granted_by uuid not null, granted_at timestamptz not null default now(), revoked_at timestamptz
);
alter table sandpex_private.delegated_admins enable row level security;
revoke all on sandpex_private.delegated_admins from public,anon,authenticated;
-- Identity comes from auth.users and verified TOTP factors, never user metadata.
create or replace function sandpex_private.has_totp(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.mfa_factors where user_id=p_id and factor_type='totp' and status='verified')
$$;
create or replace function sandpex_private.mfa_session() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and auth.jwt()->>'aal'='aal2' and sandpex_private.has_totp(auth.uid())
$$;
create or replace function sandpex_private.require_mfa() returns void language plpgsql security definer set search_path='' as $$
begin if not coalesce(sandpex_private.mfa_session(),false) then raise exception 'Подтверди двухфакторную защиту (TOTP)';end if;end $$;
create or replace function public.can_grant_admin() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(sandpex_private.mfa_session(),false) and exists(
 select 1 from auth.users u join sandpex_private.admin_allowlist a on lower(u.email)=lower(a.email)
 where u.id=auth.uid() and u.email_confirmed_at is not null
 and (a.google_subject is null or exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google' and i.provider_id=a.google_subject and lower(i.identity_data->>'email')=lower(a.email) and i.identity_data->>'email_verified'='true'))
 and not exists(select 1 from public.profiles p where p.id=u.id and p.restricted)
 );
$$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select public.can_grant_admin() or (coalesce(sandpex_private.mfa_session(),false) and exists(
 select 1 from sandpex_private.delegated_admins a join auth.users u on u.id=a.user_id
 join public.profiles p on p.id=u.id
 where u.id=auth.uid() and a.revoked_at is null and p.role='admin' and not p.restricted and u.email_confirmed_at is not null
 ));
$$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path='' as $$
 select public.is_admin() or (coalesce(sandpex_private.mfa_session(),false) and exists(select 1 from public.profiles where id=auth.uid() and role='moder' and not restricted))
$$;
create or replace function sandpex_private.is_owner_profile(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u join sandpex_private.admin_allowlist a on lower(a.email)=lower(u.email) where u.id=p_id and u.email_confirmed_at is not null)
$$;
create or replace function public.account_bootstrap() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('profile',(select to_jsonb(p) from public.profiles p where p.id=auth.uid()),'admin',public.is_admin(),'staff',public.is_staff(),'can_grant_admin',public.can_grant_admin(),'mfa',coalesce(sandpex_private.mfa_session(),false),'mfa_enrolled',sandpex_private.has_totp(auth.uid()),'owner',sandpex_private.is_owner_profile(auth.uid()),'terms',public.terms_current(),'confirmed',exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null),'has_password',exists(select 1 from auth.users where id=auth.uid() and coalesce(encrypted_password,'')<>''))
 where auth.uid() is not null and exists(select 1 from auth.users where id=auth.uid());
$$;
create or replace function public.staff_action(p_target uuid,p_action text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare p public.profiles; owner boolean=public.can_grant_admin();
begin
 if auth.uid() is null or not public.is_staff() or p_target=auth.uid() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Недостаточно прав или нет причины';end if;
 select * into p from public.profiles where id=p_target for update;
 if not found then raise exception 'Профиль не найден';end if;
 if sandpex_private.is_owner_profile(p_target) then raise exception 'Аккаунт владельца защищён';end if;
 perform sandpex_private.require_mfa();
 if p_action in ('admin','moder') and not sandpex_private.has_totp(p_target) then raise exception 'Игрок должен сначала подключить двухфакторную защиту';end if;
 if p_action='admin' then
  if not owner then raise exception 'Выдавать ADMIN могут только владельцы';end if;
  if p.restricted or not exists(select 1 from auth.users where id=p_target and email_confirmed_at is not null and lower(email) ~ '@(gmail\.com|googlemail\.com)$') then raise exception 'Нужен активный профиль с подтверждённым Gmail';end if;
  insert into sandpex_private.delegated_admins(user_id,granted_by) values(p_target,auth.uid()) on conflict(user_id) do update set revoked_at=null,granted_at=now(),granted_by=auth.uid();
  update public.profiles set role='admin' where id=p_target;
 elsif p_action in ('moder','player') then
  if not public.is_admin() then raise exception 'Только ADMIN назначает роли';end if;
  if p.role='admin' and not owner then raise exception 'Снимать ADMIN могут только владельцы';end if;
  update sandpex_private.delegated_admins set revoked_at=now() where user_id=p_target and revoked_at is null;
  update public.profiles set role=p_action where id=p_target;
 elsif p_action in ('ban','unban') then
  if p.role='admin' then raise exception 'Сначала сними роль ADMIN';end if;
  if p.role='moder' and not public.is_admin() then raise exception 'Только ADMIN блокирует модераторов';end if;
  update public.profiles set restricted=(p_action='ban'),last_seen_at=null where id=p_target;
 else raise exception 'Неизвестное действие';end if;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),p_action,p_target::text,left(p_reason,1000));
 perform sandpex_private.notify(p_target,'moderation',case when p_action='admin' then 'Тебе выдана роль ADMIN. Подтверди двухфакторную защиту для доступа.' else 'Решение модерации: '||left(p_reason,180) end,'saddit.html?me=1');
end;$$;
-- Read only one notification, scoped to the logged-in recipient.
create or replace function public.read_notification(p_id bigint) returns void language sql security definer set search_path='' as $$
 update public.notifications set read_at=now() where id=p_id and user_id=auth.uid() and read_at is null;
$$;
-- Keep existing automatic detection as a default, allow explicit manual badge choice.
create or replace function public.set_profile_badge(p_target uuid,p_badge text,p_reason text) returns boolean language plpgsql security definer set search_path='' as $$
declare p public.profiles; out_legend boolean;
begin
 if auth.uid() is null or not public.is_staff() or length(trim(coalesce(p_reason,'')))<3 or p_badge not in ('none','single','double','auto') then raise exception 'Нужны права модерации, тип галочки и причина';end if;
 select * into p from public.profiles where id=p_target for update;
 if not found then raise exception 'Профиль не найден';end if;
 if (p.role in ('admin','moder') or sandpex_private.is_owner_profile(p_target)) and not public.is_admin() then raise exception 'Только ADMIN управляет галочками администрации';end if;
 perform sandpex_private.require_mfa();
 if p_badge<>'none' and not sandpex_private.has_totp(p_target) then raise exception 'Игрок должен подключить двухфакторную защиту';end if;
 if p_badge<>'none' and not exists(select 1 from sandpex_private.known_nicks where nick=lower(p.nickname)) then raise exception 'Ник отсутствует на карте';end if;
 update public.profiles set verified=(p_badge<>'none') where id=p_target returning legend into out_legend;
 if p_badge<>'auto' then update public.profiles set legend=(p_badge='double') where id=p_target returning legend into out_legend;end if;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),'badge_'||p_badge,p_target::text,left(p_reason,1000));
 perform sandpex_private.notify(p_target,'verification',case when p_badge='none' then 'Галочка снята' when out_legend then 'Тебе выдана двойная галочка легенды SandPex!' else 'Твой игровой ник подтверждён!' end,'saddit.html?me=1');
 return out_legend;
end $$;
create or replace function public.set_profile_verification(p_target uuid,p_verified boolean,p_reason text) returns boolean language sql security invoker set search_path='' as $$
 select public.set_profile_badge(p_target,case when p_verified then 'auto' else 'none' end,p_reason)
$$;
create or replace function public.review_verification_badge(p_id uuid,p_approve boolean,p_reason text,p_badge text) returns void language plpgsql security definer set search_path='' as $$
declare r public.verification_requests; p public.profiles;
begin
 if auth.uid() is null or not public.is_staff() then raise exception 'Недостаточно прав';end if;
 perform sandpex_private.require_mfa();
 select * into r from public.verification_requests where id=p_id and status='pending' for update;
 if not found then raise exception 'Заявка уже обработана';end if;
 select * into p from public.profiles where id=r.author_id;
 if (p.role in ('admin','moder') or sandpex_private.is_owner_profile(p.id)) and not public.is_admin() then raise exception 'Только ADMIN';end if;
 if p_approve then
 if p_badge not in ('auto','single','double') then raise exception 'Выбери галочку';end if;
 perform public.set_profile_badge(r.author_id,p_badge,coalesce(nullif(trim(p_reason),''),'Одобрение заявки'));
 end if;
 update public.verification_requests set status=case when p_approve then 'approved' else 'rejected' end,reason=left(coalesce(p_reason,''),1000),reviewed_at=now() where id=p_id;
end $$;
create or replace function public.review_verification(p_id uuid,p_approve boolean,p_reason text default '') returns void language sql security invoker set search_path='' as $$
 select public.review_verification_badge(p_id,p_approve,p_reason,'auto')
$$;
create or replace function public.revoke_verification(p_id uuid) returns void language plpgsql security invoker set search_path='' as $$
begin perform public.set_profile_badge(p_id,'none','Снятие подтверждения');end $$;
-- Staff can remove posts from public view, with reason and hierarchy checks.
create or replace function public.moderate_post(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare r public.posts; pr text;
begin
 if auth.uid() is null or not public.is_staff() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Нужны права модерации и причина';end if;
 select * into r from public.posts where id=p_id for update;if not found then raise exception 'Пост не найден';end if;
 select role into pr from public.profiles where id=r.author_id;
 if (pr in ('admin','moder') or sandpex_private.is_owner_profile(r.author_id)) and not public.is_admin() then raise exception 'Только ADMIN';end if;
 if r.status='rejected' then return;end if;
 update public.posts set status='rejected',pinned=false,reason=left(p_reason,1000),reviewed_at=now() where id=p_id;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),'remove_post',p_id::text,left(p_reason,1000));
end $$;
create or replace function public.remove_post(p_id uuid) returns void language sql security invoker set search_path='' as $$
 select public.moderate_post(p_id,'Удалено модерацией')
$$;
create or replace function public.moderate_comment(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare r public.comments; n int; protected boolean;
begin
 if auth.uid() is null or not public.is_staff() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Нужны права модерации и причина';end if;
 select * into r from public.comments where id=p_id for update;if not found then return;end if;
 with recursive children as(select id,author_id from public.comments where id=p_id union all select c.id,c.author_id from public.comments c join children p on c.parent_id=p.id)
 select count(*),coalesce(bool_or(p.role in ('admin','moder') or sandpex_private.is_owner_profile(c.author_id)),false) into n,protected from children c join public.profiles p on p.id=c.author_id;
 if protected and not public.is_admin() then raise exception 'Только ADMIN может удалить эту ветку';end if;
 delete from public.comments where id=p_id;update public.posts set comment_count=greatest(0,comment_count-n) where id=r.post_id;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),'remove_comment',p_id::text,left(p_reason,1000));
end $$;
create or replace function public.remove_comment(p_id uuid) returns void language sql security invoker set search_path='' as $$
 select public.moderate_comment(p_id,'Удалено модерацией')
$$;
revoke all on function sandpex_private.is_owner_profile(uuid) from public,anon,authenticated;
revoke all on function public.can_grant_admin(),public.read_notification(bigint),public.set_profile_badge(uuid,text,text),public.review_verification_badge(uuid,boolean,text,text),public.moderate_post(uuid,text),public.moderate_comment(uuid,text) from public,anon,authenticated;
grant execute on function public.can_grant_admin(),public.read_notification(bigint),public.set_profile_badge(uuid,text,text),public.review_verification_badge(uuid,boolean,text,text),public.moderate_post(uuid,text),public.moderate_comment(uuid,text) to authenticated;
-- The existing notifications SELECT policy scopes Realtime changes to the recipient.
do $$begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then alter publication supabase_realtime add table public.notifications;end if;
end $$;
insert into sandpex_private.known_nicks(nick) values('_spring') on conflict do nothing;
insert into sandpex_private.map_archive_ids(player_id,name) values(1780936270900,'_spring') on conflict do nothing;

create or replace function public.request_verification(p_evidence text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();rid uuid;
begin
 perform sandpex_private.require_mfa();
 perform sandpex_private.rate('verify',2,interval '24 hours');
 if exists(select 1 from public.profiles where id=u and verified) then raise exception 'Профиль уже подтверждён';end if;
 if not exists(select 1 from public.profiles p join sandpex_private.known_nicks n on n.nick=lower(p.nickname) where p.id=u) then raise exception 'Ник пока отсутствует на карте';end if;
 insert into public.verification_requests(author_id,evidence) values(u,trim(p_evidence)) returning id into rid;return rid;
end $$;
-- Friend relationships are not counted as subscriptions.
create or replace function sandpex_private.is_friend(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.friendships where status='accepted' and ((sender_id=a and recipient_id=b) or (sender_id=b and recipient_id=a)))
$$;
create or replace function public.profile_stats(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('posts',(select count(*) from public.posts where author_id=p_id and status='approved'),'likes',(select coalesce(sum(like_count),0) from public.posts where author_id=p_id and status='approved'),'friends',(select count(*) from public.friendships where status='accepted' and p_id in(sender_id,recipient_id)),'followers',(select count(*) from public.follows f where followed_id=p_id and not sandpex_private.is_friend(f.follower_id,f.followed_id)),'following',(select count(*) from public.follows f where follower_id=p_id and not sandpex_private.is_friend(f.follower_id,f.followed_id)));
$$;
create or replace function public.dashboard_stats() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('posts',(select count(*) from public.posts where status='approved'),'profiles',(select count(*) from public.profiles),'reputation',(select coalesce(sum(like_count),0) from public.posts where status='approved'),'followers',(select count(*) from public.follows f where not sandpex_private.is_friend(f.follower_id,f.followed_id)),'unread',(select count(*) from public.notifications where user_id=auth.uid() and read_at is null),'requests',case when public.is_staff() then (select count(*) from public.support_tickets where status='open') else 0 end);
$$;
create or replace function public.site_clock() returns timestamptz language sql stable set search_path='' as $$select now()$$;
create or replace function public.memory_limit() returns bigint language sql stable security definer set search_path='' as $$
 select least(209715200,coalesce(file_size_limit,52428800)) from storage.buckets where id='memories'
$$;
-- Free-tier maximum 50 MiB; a later project upgrade may raise this bucket to 200 MiB.
update storage.buckets set file_size_limit=greatest(coalesce(file_size_limit,0),52428800) where id='memories' and coalesce(file_size_limit,0)<52428800;
create or replace function sandpex_private.check_memory_files(p_files text[],p_user uuid,p_post uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare path text; obj record; pictures int=0; videos int=0; sz bigint; max_video bigint=public.memory_limit();
begin
 if cardinality(p_files)>17 or cardinality(p_files)<>(select count(distinct x) from unnest(p_files) as x) then raise exception 'До 15 фото и 2 видео';end if;
 foreach path in array p_files loop
  if path is null or split_part(path,'/',1)<>p_user::text or exists(select 1 from public.posts where (p_post is null or id<>p_post) and path=any(media_paths)) then raise exception 'Неверное вложение';end if;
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
 if pictures>15 or videos>2 then raise exception 'До 15 фото и 2 видео';end if;
end $$;
create or replace function sandpex_private.legend_publisher(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=p_id and verified and legend and not restricted)
$$;
create or replace function public.submit_post(p_title text,p_body text,p_media text[] default '{}') returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();rid uuid;files text[]=coalesce(p_media,'{}'); trusted boolean=sandpex_private.legend_publisher(u);
begin
 perform sandpex_private.rate('post',5,interval '24 hours');
 perform sandpex_private.check_memory_files(files,u);
 if length(trim(coalesce(p_body,'')))=0 and cardinality(files)=0 then raise exception 'Добавьте текст или вложение';end if;
 insert into public.posts(author_id,title,body,media_paths,status,reviewed_at) values(u,trim(p_title),trim(coalesce(p_body,'')),files,case when trusted then 'approved' else 'pending' end,case when trusted then now() else null end) returning id into rid;return rid;
end $$;
create or replace function public.edit_post_full(p_id uuid,p_title text,p_body text,p_media text[]) returns void language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();r public.posts;files text[];trusted boolean=sandpex_private.legend_publisher(u);
begin
 perform sandpex_private.rate('edit_post',10,interval '1 hour');
 select * into r from public.posts where id=p_id and author_id=u for update;
 if not found then raise exception 'Пост недоступен';end if;
 files=coalesce(p_media,r.media_paths);
 if p_media is not null then perform sandpex_private.check_memory_files(files,u,p_id);end if;
 if length(trim(coalesce(p_body,'')))=0 and cardinality(files)=0 then raise exception 'Добавьте текст или вложение';end if;
 -- A post rejected by moderation cannot be restored by its author without review.
 trusted=trusted and r.status<>'rejected' and not (r.status='pending' and r.reason<>'');
 update public.posts set title=trim(p_title),body=trim(coalesce(p_body,'')),media_paths=files,edited_at=now(),status=case when trusted then 'approved' else 'pending' end,reason='',pinned=case when trusted then pinned else false end,reviewed_at=case when trusted then now() else null end where id=p_id;
end $$;
create or replace function public.edit_post(p_id uuid,p_title text,p_body text) returns void language sql security invoker set search_path='' as $$
 select public.edit_post_full(p_id,p_title,p_body,null)
$$;
-- Prevent a previously rejected legend post from being re-approved by a second edit.
create or replace function sandpex_private.legend_post_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status in ('rejected','pending') and new.status='pending' and old.reason<>'' then new.reason=old.reason;end if;
 if old.reason<>'' and old.status='pending' and new.status='approved' and old.author_id=auth.uid() and not public.is_staff() then new.status='pending';new.reason=old.reason;new.reviewed_at=null;end if;
 return new;
end $$;
create trigger legend_post_review_guard before update of status on public.posts for each row execute function sandpex_private.legend_post_guard();
create or replace function sandpex_private.ticket_from_request() returns trigger language plpgsql security definer set search_path='' as $$
declare cat text;sub text;tid bigint;
begin
 cat=case tg_table_name when 'nick_requests' then 'nick' when 'verification_requests' then 'verification' else 'post' end;
 sub=case cat when 'nick' then 'Добавить ник '||(to_jsonb(new)->>'nickname') when 'verification' then 'Верификация профиля' else 'Пост: '||(to_jsonb(new)->>'title') end;
 if tg_op='INSERT' then
  if new.status='pending' then insert into public.support_tickets(author_id,category,subject,reference) values(new.author_id,cat,left(sub,200),new.id) returning id into tid;end if;
 elsif old.status is distinct from new.status then
  select id into tid from public.support_tickets where category=cat and reference=new.id;
  if new.status<>'pending' then
   perform sandpex_private.notify(new.author_id,'moderation',sub||': '||case when new.status='approved' then 'одобрено' else 'отклонено' end,case when tid is not null then 'support.html?ticket='||tid else 'saddit.html?me=1' end);
   if tid is not null then
    insert into public.support_messages(ticket_id,sender_id,staff,body) values(tid,auth.uid(),public.is_staff(),case when new.status='approved' then 'Одобрено.' else 'Отклонено.' end||' '||coalesce(new.reason,''));
    update public.support_tickets set status='closed',updated_at=now() where id=tid;
   end if;
  elsif tid is not null then update public.support_tickets set status='open',updated_at=now() where id=tid;
  else insert into public.support_tickets(author_id,category,subject,reference) values(new.author_id,cat,left(sub,200),new.id);end if;
 end if;
 return new;
end $$;
create or replace function public.review_post(p_id uuid,p_approve boolean,p_reason text default '') returns void language plpgsql security definer set search_path='' as $$
declare r public.posts; pr text;
begin
 if not public.is_staff() then raise exception 'Недостаточно прав';end if;
 select * into r from public.posts where id=p_id and status='pending' for update;
 if not found then raise exception 'Заявка уже обработана';end if;
 select role into pr from public.profiles where id=r.author_id;
 if pr in ('admin','moder') and not public.is_admin() then raise exception 'Только ADMIN';end if;
 update public.posts set status=case when p_approve then 'approved' else 'rejected' end,reason=left(coalesce(p_reason,''),1000),reviewed_at=now(),pinned=false where id=p_id;
end $$;
create or replace function public.set_post_pin(p_id uuid,p_pinned boolean) returns void language plpgsql security definer set search_path='' as $$
begin if not public.is_staff() then raise exception 'Недостаточно прав';end if;update public.posts set pinned=p_pinned where id=p_id and status='approved';end $$;
revoke all on function sandpex_private.has_totp(uuid),sandpex_private.mfa_session(),sandpex_private.require_mfa(),sandpex_private.is_friend(uuid,uuid),sandpex_private.check_memory_files(text[],uuid,uuid),sandpex_private.legend_publisher(uuid),sandpex_private.legend_post_guard() from public,anon,authenticated;
revoke all on function public.site_clock(),public.memory_limit() from public,anon,authenticated;
grant execute on function public.site_clock(),public.memory_limit() to anon,authenticated;
commit;
