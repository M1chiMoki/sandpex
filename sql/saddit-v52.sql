begin;
create table if not exists sandpex_private.moderator_approvals(
 target_id uuid primary key references public.profiles(id) on delete cascade,
 first_admin uuid not null, first_reason text not null, requested_at timestamptz not null default now(),
 second_admin uuid, second_reason text, decided_at timestamptz,
 status text not null default 'pending' check(status in ('pending','approved','cancelled')),
 check(second_admin is null or first_admin<>second_admin)
);
alter table sandpex_private.moderator_approvals enable row level security;
revoke all on sandpex_private.moderator_approvals from public,anon,authenticated;
create or replace function sandpex_private.admin_account(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select sandpex_private.has_totp(p_id) and exists(
 select 1 from auth.users u join public.profiles p on p.id=u.id where u.id=p_id and u.email_confirmed_at is not null and not p.restricted
 and ((exists(select 1 from sandpex_private.admin_allowlist a where lower(a.email)=lower(u.email) and (a.google_subject is null or exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google' and i.provider_id=a.google_subject and lower(i.identity_data->>'email')=lower(a.email) and i.identity_data->>'email_verified'='true')))) or
 (p.role='admin' and exists(select 1 from sandpex_private.delegated_admins d where d.user_id=u.id and d.revoked_at is null)))
 );
$$;
create or replace function public.moderator_approval_status(p_target uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r sandpex_private.moderator_approvals;
begin
 if not public.is_admin() then raise exception 'Только ADMIN с 2FA';end if;
 select * into r from sandpex_private.moderator_approvals where target_id=p_target and status='pending' and requested_at>now()-interval '7 days';
 if not found or not sandpex_private.admin_account(r.first_admin) then return jsonb_build_object('pending',false);end if;
 return jsonb_build_object('pending',true,'mine',r.first_admin=auth.uid(),'first_nickname',(select nickname from public.profiles where id=r.first_admin),'requested_at',r.requested_at);
end $$;
create or replace function public.request_moderator(p_target uuid,p_reason text) returns text language plpgsql security definer set search_path='' as $$
declare p public.profiles; r sandpex_private.moderator_approvals; a uuid; u uuid=auth.uid();
begin
 if not public.is_admin() or u is null or u=p_target or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Нужны права ADMIN, 2FA и причина';end if;
 perform sandpex_private.require_mfa();
 select * into p from public.profiles where id=p_target for update;
 if not found then raise exception 'Профиль не найден';end if;
 if sandpex_private.is_owner_profile(p_target) or p.role='admin' then raise exception 'Сначала необходимо снять роль ADMIN';end if;
 if p.role='moder' then return 'already';end if;
 if p.restricted or not sandpex_private.has_totp(p_target) or not exists(select 1 from auth.users where id=p_target and email_confirmed_at is not null) then raise exception 'Игрок должен быть активным и подключить 2FA';end if;
 select * into r from sandpex_private.moderator_approvals where target_id=p_target for update;
 if not found or r.status<>'pending' or r.requested_at<=now()-interval '7 days' or not sandpex_private.admin_account(r.first_admin) then
  insert into sandpex_private.moderator_approvals(target_id,first_admin,first_reason) values(p_target,u,left(p_reason,1000))
  on conflict(target_id) do update set first_admin=u,first_reason=left(p_reason,1000),requested_at=now(),second_admin=null,second_reason=null,decided_at=null,status='pending';
  insert into sandpex_private.staff_audit(actor,action,subject,reason) values(u,'moder_request',p_target::text,left(p_reason,1000));
  for a in select id from public.profiles where id<>u and id<>p_target and sandpex_private.admin_account(id) loop
   perform sandpex_private.notify(a,'moderator_approval','Нужно второе подтверждение MODER для '||p.nickname,'saddit.html?profile='||p_target::text||'&moderate=1');
  end loop;
  return 'pending';
 end if;
 if r.first_admin=u then raise exception 'Заявку должен подтвердить другой администратор';end if;
 update sandpex_private.moderator_approvals set second_admin=u,second_reason=left(p_reason,1000),decided_at=now(),status='approved' where target_id=p_target;
 update public.profiles set role='moder' where id=p_target;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(u,'moder_approve',p_target::text,left(p_reason,1000));
 perform sandpex_private.notify(p_target,'moderation','Два администратора подтвердили твою роль MODER','saddit.html?me=1');
 perform sandpex_private.notify(r.first_admin,'moderator_approval','Назначение MODER для '||p.nickname||' подтверждено','saddit.html?profile='||p_target::text);
 return 'approved';
end $$;
-- Preserve the existing endpoint too; older clients cannot bypass the second approval.
create or replace function public.staff_action(p_target uuid,p_action text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare p public.profiles; owner boolean=public.can_grant_admin();
begin
 if auth.uid() is null or not public.is_staff() or p_target=auth.uid() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Недостаточно прав или нет причины';end if;
 select * into p from public.profiles where id=p_target for update;
 if not found then raise exception 'Профиль не найден';end if;
 if sandpex_private.is_owner_profile(p_target) then raise exception 'Аккаунт владельца защищён';end if;
 perform sandpex_private.require_mfa();
 if p_action='moder' then perform public.request_moderator(p_target,p_reason);return;end if;
 if p_action='admin' and not sandpex_private.has_totp(p_target) then raise exception 'Игрок должен сначала подключить двухфакторную защиту';end if;
 if p_action='admin' then
  if not owner then raise exception 'Выдавать ADMIN могут только владельцы';end if;
  if p.restricted or not exists(select 1 from auth.users where id=p_target and email_confirmed_at is not null and lower(email) ~ '@(gmail\.com|googlemail\.com)$') then raise exception 'Нужен активный профиль с подтверждённым Gmail';end if;
  insert into sandpex_private.delegated_admins(user_id,granted_by) values(p_target,auth.uid()) on conflict(user_id) do update set revoked_at=null,granted_at=now(),granted_by=auth.uid();
  update public.profiles set role='admin' where id=p_target;
 elsif p_action='player' then
  if not public.is_admin() then raise exception 'Только ADMIN назначает роли';end if;
  if p.role='admin' and not owner then raise exception 'Снимать ADMIN могут только владельцы';end if;
  update sandpex_private.delegated_admins set revoked_at=now() where user_id=p_target and revoked_at is null;
  update public.profiles set role=p_action where id=p_target;
 elsif p_action in ('ban','unban') then
  if p.role='admin' then raise exception 'Сначала сними роль ADMIN';end if;
  if p.role='moder' and not public.is_admin() then raise exception 'Только ADMIN блокирует модераторов';end if;
  update public.profiles set restricted=(p_action='ban'),last_seen_at=null where id=p_target;
 else raise exception 'Неизвестное действие';end if;
 update sandpex_private.moderator_approvals set status='cancelled',decided_at=now() where target_id=p_target and status='pending';
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),p_action,p_target::text,left(p_reason,1000));
 perform sandpex_private.notify(p_target,'moderation',case when p_action='admin' then 'Тебе выдана роль ADMIN. Подтверди двухфакторную защиту для доступа.' else 'Решение модерации: '||left(p_reason,180) end,'saddit.html?me=1');
end;$$;
revoke all on function sandpex_private.admin_account(uuid),public.request_moderator(uuid,text),public.moderator_approval_status(uuid) from public,anon,authenticated;
grant execute on function public.request_moderator(uuid,text),public.moderator_approval_status(uuid) to authenticated;
commit;
