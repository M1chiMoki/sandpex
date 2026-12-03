-- Additive migration: retain existing records and owner authentication.
begin;
alter table public.profiles add column bio text not null default '' check(length(bio)<=1000), add column avatar_path text, add column role text not null default 'player' check(role in ('player','admin','moder')), add column last_seen_at timestamptz, add column show_online boolean not null default true, add column restricted boolean not null default false;
alter table public.posts add column edited_at timestamptz;
alter table public.map_additions alter column scale set default 1;
update public.map_additions set scale=1,pinned=false where scale<>1 or pinned;
update public.profiles p set role='admin' where exists(select 1 from auth.users u join sandpex_private.admin_allowlist a on lower(a.email)=lower(u.email) join auth.identities i on i.user_id=u.id and i.provider='google' and i.provider_id=a.google_subject where u.id=p.id);
create table sandpex_private.terms_acceptance(user_id uuid primary key references auth.users(id) on delete cascade, version text not null, accepted_at timestamptz not null default now());
create table sandpex_private.staff_audit(id bigint generated always as identity primary key, actor uuid not null, action text not null, subject text not null, reason text not null, created_at timestamptz default now());
alter table sandpex_private.terms_acceptance enable row level security;
alter table sandpex_private.staff_audit enable row level security;
revoke all on sandpex_private.terms_acceptance,sandpex_private.staff_audit from public,anon,authenticated;
create table public.friendships(sender_id uuid references public.profiles on delete cascade, recipient_id uuid references public.profiles on delete cascade, status text not null default 'pending' check(status in ('pending','accepted','declined')), created_at timestamptz default now(), primary key(sender_id,recipient_id),check(sender_id<>recipient_id));
create unique index friendships_pair_idx on public.friendships(least(sender_id,recipient_id),greatest(sender_id,recipient_id));
create index friendships_recipient_idx on public.friendships(recipient_id,status);
create table public.follows(follower_id uuid references public.profiles on delete cascade, followed_id uuid references public.profiles on delete cascade, created_at timestamptz default now(),primary key(follower_id,followed_id),check(follower_id<>followed_id));
create index follows_followed_idx on public.follows(followed_id);
create table public.user_blocks(blocker_id uuid references public.profiles on delete cascade, blocked_id uuid references public.profiles on delete cascade, primary key(blocker_id,blocked_id),check(blocker_id<>blocked_id));
create index user_blocks_blocked_idx on public.user_blocks(blocked_id);
create table public.notifications(id bigint generated always as identity primary key,user_id uuid not null references public.profiles on delete cascade, kind text not null, text text not null, link text not null default '', read_at timestamptz, created_at timestamptz default now());
create index notifications_inbox_idx on public.notifications(user_id,created_at desc);
create index notifications_unread_idx on public.notifications(user_id) where read_at is null;
create table public.support_tickets(id bigint generated always as identity primary key, author_id uuid not null references public.profiles on delete cascade, category text not null check(category in ('nick','verification','post','report','support')), subject text not null check(length(subject) between 1 and 200), reference uuid, status text not null default 'open' check(status in ('open','closed')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index support_reference_idx on public.support_tickets(category,reference) where reference is not null and category in ('nick','verification','post');
create index support_user_idx on public.support_tickets(author_id,updated_at desc);
create index support_open_idx on public.support_tickets(updated_at desc) where status='open';
create table public.support_messages(id bigint generated always as identity primary key, ticket_id bigint not null references public.support_tickets on delete cascade, sender_id uuid references public.profiles on delete set null, staff boolean not null default false, body text not null check(length(body)<=3000), files text[] not null default '{}', created_at timestamptz not null default now());
create index support_messages_ticket_idx on public.support_messages(ticket_id,created_at);
create table public.map_hidden(name text primary key, hidden_at timestamptz default now());
create index on public.posts(author_id,status,created_at desc);
create index on public.comments(author_id);
create index on public.messages(sender_id,recipient_id,created_at desc);
create index on public.messages(recipient_id,sender_id,created_at desc);
create index on public.nick_requests(status);
create index on public.verification_requests(status);

create function public.is_staff() returns boolean language sql stable security definer set search_path='' as $$
 select public.is_admin() or exists(select 1 from public.profiles where id=auth.uid() and role='moder' and not restricted);
$$;
create function public.terms_current() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from sandpex_private.terms_acceptance where user_id=auth.uid() and version='2026-12-03-v3');
$$;
create function public.accept_terms() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then raise exception 'Подтвердите адрес электронной почты';end if;
 insert into sandpex_private.terms_acceptance(user_id,version) values(auth.uid(),'2026-12-03-v3') on conflict(user_id) do update set version=excluded.version,accepted_at=now() where sandpex_private.terms_acceptance.version<>excluded.version;
end;$$;
create or replace function public.is_member() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u join public.profiles p on p.id=u.id where u.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email) ~ '@(gmail\.com|googlemail\.com)$' and not p.restricted) and public.terms_current();
$$;
create or replace function sandpex_private.require_admin() returns void language plpgsql security definer set search_path='' as $$
begin if not public.is_staff() then raise exception 'Недостаточно прав';end if;end;$$;
create function sandpex_private.reject_links(s text) returns void language plpgsql immutable set search_path='' as $$
begin if coalesce(s,'') ~* '(https?\s*:|www\.|ftp\s*:|mailto:|[[:alnum:]_-]+\.[[:alpha:]]{2,}([/?:#[:space:]]|$)|[[:alnum:]_.+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,})' then raise exception 'Ссылки разрешены только в постах и обращениях';end if;end;$$;
create or replace function public.ensure_profile(p_nickname text) returns public.profiles language plpgsql security definer set search_path='' as $$
declare v public.profiles; n text=trim(p_nickname);
begin
 if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and lower(email) ~ '@(gmail\.com|googlemail\.com)$') then raise exception 'Сначала подтвердите Gmail';end if;
 if not public.terms_current() then raise exception 'Примите правила и политику конфиденциальности';end if;
 select * into v from public.profiles where id=auth.uid();if found then return v;end if;
 if n is null or length(n) not between 1 and 32 or n ~ '[[:cntrl:]<>@#]' then raise exception 'Некорректный ник';end if;
 perform sandpex_private.reject_links(n);
 insert into public.profiles(id,nickname,role) values(auth.uid(),n,case when public.is_admin() then 'admin' else 'player' end) returning * into v;return v;
end;$$;
create function public.update_profile(p_bio text,p_avatar text,p_online boolean) returns void language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();
begin
 perform sandpex_private.rate('profile',15,interval '1 hour');
 perform sandpex_private.reject_links(p_bio);
 if p_avatar is not null and (split_part(p_avatar,'/',1)<>u::text or not exists(select 1 from storage.objects where bucket_id='avatars' and name=p_avatar and owner_id=u::text)) then raise exception 'Недопустимый аватар';end if;
 update public.profiles set bio=left(coalesce(p_bio,''),1000),avatar_path=p_avatar,show_online=coalesce(p_online,true),last_seen_at=case when p_online then last_seen_at else null end where id=u;
end;$$;
create function public.pulse() returns void language plpgsql security definer set search_path='' as $$
begin if public.is_member() then update public.profiles set last_seen_at=now() where id=auth.uid() and show_online and (last_seen_at is null or last_seen_at<now()-interval '45 seconds');end if;end;$$;
create function sandpex_private.notify(p_user uuid,p_kind text,p_text text,p_link text) returns void language plpgsql security definer set search_path='' as $$
begin if p_user is not null and p_user is distinct from auth.uid() then insert into public.notifications(user_id,kind,text,link) values(p_user,p_kind,left(p_text,240),left(p_link,220));end if;end;$$;
create function public.read_notifications() returns void language sql security definer set search_path='' as $$
 update public.notifications set read_at=now() where user_id=auth.uid() and read_at is null;
$$;
create function sandpex_private.blocked_pair(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.user_blocks where (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a)) or exists(select 1 from public.profiles where id in(a,b) and restricted);
$$;
create function public.social_action(p_target uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member(); r public.friendships;
begin
 if p_target=u or not exists(select 1 from public.profiles where id=p_target) then raise exception 'Профиль недоступен';end if;
 perform sandpex_private.rate('social',40,interval '1 hour');
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(u,p_target)::text||greatest(u,p_target)::text,0));
 if p_action='block' then
 insert into public.user_blocks values(u,p_target) on conflict do nothing;
 delete from public.friendships where (sender_id=u and recipient_id=p_target) or (sender_id=p_target and recipient_id=u);
 delete from public.follows where (follower_id=u and followed_id=p_target) or (follower_id=p_target and followed_id=u);
 return;
 elsif p_action='unblock' then delete from public.user_blocks where blocker_id=u and blocked_id=p_target;return;end if;
 if sandpex_private.blocked_pair(u,p_target) then raise exception 'Взаимодействие недоступно';end if;
 select * into r from public.friendships where (sender_id=u and recipient_id=p_target) or (sender_id=p_target and recipient_id=u);
 if p_action='follow' then insert into public.follows(follower_id,followed_id) values(u,p_target) on conflict do nothing;
 elsif p_action='unfollow' then delete from public.follows where follower_id=u and followed_id=p_target;
 elsif p_action='request' then
 if found then
 if r.status='accepted' or r.status='pending' then raise exception 'Заявка уже существует';end if;
 delete from public.friendships where sender_id=r.sender_id and recipient_id=r.recipient_id;
 end if;
 insert into public.friendships(sender_id,recipient_id) values(u,p_target);
 insert into public.follows(follower_id,followed_id) values(u,p_target) on conflict do nothing;
 perform sandpex_private.notify(p_target,'friend','Новая заявка в друзья','saddit.html?profile='||u::text);
 elsif p_action in ('accept','decline') then
 update public.friendships set status=case when p_action='accept' then 'accepted' else 'declined' end where sender_id=p_target and recipient_id=u and status='pending';
 if not found then raise exception 'Заявка не найдена';end if;
 if p_action='accept' then insert into public.follows(follower_id,followed_id) values(u,p_target),(p_target,u) on conflict do nothing;perform sandpex_private.notify(p_target,'friend','Заявка в друзья принята','saddit.html?profile='||u::text);end if;
 elsif p_action='remove' then delete from public.friendships where (sender_id=u and recipient_id=p_target) or (sender_id=p_target and recipient_id=u);
 else raise exception 'Неизвестное действие';end if;
end;$$;
create or replace function public.send_message(p_recipient uuid,p_body text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();rid uuid;
begin
 perform sandpex_private.rate('message',50,interval '1 hour');perform sandpex_private.reject_links(p_body);
 if sandpex_private.blocked_pair(u,p_recipient) then raise exception 'Сообщения недоступны';end if;
 insert into public.messages(sender_id,recipient_id,body) values(u,p_recipient,trim(p_body)) returning id into rid;
 perform sandpex_private.notify(p_recipient,'message','Новое сообщение','messages.html?peer='||u::text);return rid;
end;$$;
create function sandpex_private.comment_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin perform sandpex_private.reject_links(new.body);return new;end;$$;
create trigger saddit_comment_guard before insert or update of body on public.comments for each row execute function sandpex_private.comment_guard();
create function public.edit_post(p_id uuid,p_title text,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare u uuid=sandpex_private.require_member();
begin perform sandpex_private.rate('edit_post',10,interval '1 hour');
 update public.posts set title=trim(p_title),body=trim(coalesce(p_body,'')),edited_at=now(),status='pending',reason='',pinned=false,reviewed_at=null where id=p_id and author_id=u and (length(trim(coalesce(p_body,'')))>0 or cardinality(media_paths)>0);
 if not found then raise exception 'Пост недоступен или пуст';end if;
end;$$;
create function public.delete_own_post(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin perform sandpex_private.require_member();update public.posts set status='rejected',reason='Удалено автором',pinned=false,reviewed_at=now() where id=p_id and author_id=auth.uid();if not found then raise exception 'Пост недоступен';end if;end;$$;
create function public.profile_stats(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('posts',(select count(*) from public.posts where author_id=p_id and status='approved'),'likes',(select coalesce(sum(like_count),0) from public.posts where author_id=p_id and status='approved'),'friends',(select count(*) from public.friendships where status='accepted' and p_id in(sender_id,recipient_id)),'followers',(select count(*) from public.follows where followed_id=p_id),'following',(select count(*) from public.follows where follower_id=p_id));
$$;
create function public.activity_top() returns table(id uuid,nickname text,verified boolean,role text,avatar_path text,last_seen_at timestamptz,score bigint) language sql stable security definer set search_path='' as $$
 with points as (select author_id,sum(5+like_count+comment_count)::bigint n from public.posts where status='approved' group by author_id union all select c.author_id,count(*)::bigint n from public.comments c join public.posts p on p.id=c.post_id and p.status='approved' group by c.author_id), totals as(select author_id,sum(n)::bigint n from points group by author_id)
 select p.id,p.nickname,p.verified,p.role,p.avatar_path,p.last_seen_at,coalesce(t.n,0) from public.profiles p left join totals t on t.author_id=p.id where not p.restricted order by coalesce(t.n,0) desc,p.created_at limit 10;
$$;
create function public.staff_action(p_target uuid,p_action text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_staff() or p_target=auth.uid() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Недостаточно прав или нет причины';end if;
 if exists(select 1 from public.profiles where id=p_target and role='admin') then raise exception 'Администратор защищён';end if;
 if p_action in ('moder','player') then
 if not public.is_admin() then raise exception 'Только администратор назначает роли';end if;
 update public.profiles set role=p_action where id=p_target;
 elsif p_action in ('ban','unban') then
 if exists(select 1 from public.profiles where id=p_target and role='moder') and not public.is_admin() then raise exception 'Только администратор блокирует модераторов';end if;
 update public.profiles set restricted=(p_action='ban'),last_seen_at=null where id=p_target;
 else raise exception 'Неизвестное действие';end if;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),p_action,p_target::text,left(p_reason,1000));
 perform sandpex_private.notify(p_target,'moderation','Решение модерации: '||left(p_reason,180),'support.html');
end;$$;
create function public.moderate_map(p_name text,p_hide boolean,p_reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_staff() or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Укажите причину';end if;
 if not exists(select 1 from sandpex_private.known_nicks where nick=lower(p_name)) then raise exception 'Ник не найден';end if;
 if p_hide then insert into public.map_hidden(name) values(lower(p_name)) on conflict do nothing;else delete from public.map_hidden where name=lower(p_name);end if;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),case when p_hide then 'hide_map' else 'restore_map' end,lower(p_name),left(p_reason,1000));
end;$$;
-- Admin-only targeted and audited inspection, not unrestricted SELECT.
create function public.inspect_chat(p_first uuid,p_second uuid,p_reason text) returns setof public.messages language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() or p_first=p_second or length(trim(coalesce(p_reason,'')))<10 then raise exception 'Только администратор; обязательна причина проверки';end if;
 perform sandpex_private.rate('chat_audit',30,interval '1 hour');
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),'inspect_chat',p_first::text||':'||p_second::text,left(p_reason,1000));
 return query select m.* from public.messages m join sandpex_private.terms_acceptance a on a.user_id=p_first and a.version='2026-12-03-v3' join sandpex_private.terms_acceptance b on b.user_id=p_second and b.version='2026-12-03-v3' where ((m.sender_id=p_first and m.recipient_id=p_second) or (m.sender_id=p_second and m.recipient_id=p_first)) and m.created_at>=greatest(a.accepted_at,b.accepted_at) order by m.created_at desc limit 200;
end;$$;

create function public.send_support(p_ticket bigint,p_body text,p_files text[] default '{}') returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid=auth.uid(); t public.support_tickets; f text; rid bigint; staff boolean=public.is_staff();
begin
 if u is null or not exists(select 1 from public.profiles where id=u) or not public.terms_current() then raise exception 'Войдите и примите правила';end if;
 perform sandpex_private.rate('support_message',30,interval '1 hour');
 select * into t from public.support_tickets where id=p_ticket for update;
 if not found or (t.author_id<>u and not staff) or t.status='closed' then raise exception 'Обращение недоступно';end if;
 if coalesce(cardinality(p_files),0)>4 or (length(trim(coalesce(p_body,'')))=0 and coalesce(cardinality(p_files),0)=0) then raise exception 'Добавьте сообщение или фото (до 4)';end if;
 foreach f in array coalesce(p_files,'{}') loop
 if split_part(f,'/',1)<>u::text or not exists(select 1 from storage.objects where bucket_id='support-media' and name=f and owner_id=u::text) or exists(select 1 from public.support_messages where f=any(files)) then raise exception 'Некорректное вложение';end if;
 end loop;
 insert into public.support_messages(ticket_id,sender_id,staff,body,files) values(t.id,u,staff,trim(coalesce(p_body,'')),coalesce(p_files,'{}')) returning id into rid;
 update public.support_tickets set updated_at=now() where id=t.id;
 if staff and t.author_id<>u then perform sandpex_private.notify(t.author_id,'support','Ответ поддержки #'||t.id,'support.html?ticket='||t.id);end if;
 return rid;
end;$$;
create function public.create_ticket(p_category text,p_subject text,p_body text,p_reference uuid default null,p_files text[] default '{}') returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid=auth.uid();tid bigint;
begin
 if u is null or not exists(select 1 from public.profiles where id=u) or not public.terms_current() then raise exception 'Войдите и примите правила';end if;
 if p_category not in ('report','support') then raise exception 'Неверная категория';end if;
 perform sandpex_private.rate('support_ticket',5,interval '24 hours');
 insert into public.support_tickets(author_id,category,subject,reference) values(u,p_category,left(trim(p_subject),200),p_reference) returning id into tid;
 perform public.send_support(tid,p_body,p_files);return tid;
end;$$;
create function public.close_ticket(p_ticket bigint) returns void language plpgsql security definer set search_path='' as $$
declare t public.support_tickets;
begin
 if not public.is_staff() then raise exception 'Недостаточно прав';end if;
 update public.support_tickets set status='closed',updated_at=now() where id=p_ticket and status='open' returning * into t;
 if found then perform sandpex_private.notify(t.author_id,'support','Обращение #'||t.id||' закрыто','support.html?ticket='||t.id);end if;
end;$$;
create function sandpex_private.ticket_from_request() returns trigger language plpgsql security definer set search_path='' as $$
declare cat text;sub text;tid bigint;
begin
 cat=case tg_table_name when 'nick_requests' then 'nick' when 'verification_requests' then 'verification' else 'post' end;
 sub=case cat when 'nick' then 'Добавить ник '||(to_jsonb(new)->>'nickname') when 'verification' then 'Верификация профиля' else 'Пост: '||(to_jsonb(new)->>'title') end;
 if tg_op='INSERT' then
 insert into public.support_tickets(author_id,category,subject,reference) values(new.author_id,cat,left(sub,200),new.id) returning id into tid;
 elsif old.status is distinct from new.status then
 select id into tid from public.support_tickets where category=cat and reference=new.id;
 if new.status<>'pending' then
 perform sandpex_private.notify(new.author_id,'moderation',sub||': '||case when new.status='approved' then 'одобрено' else 'отклонено' end,case when tid is not null then 'support.html?ticket='||tid else 'saddit.html?me=1' end);
 if tid is not null then
 insert into public.support_messages(ticket_id,sender_id,staff,body) values(tid,auth.uid(),true,case when new.status='approved' then 'Одобрено.' else 'Отклонено.' end||' '||coalesce(new.reason,''));
 update public.support_tickets set status='closed',updated_at=now() where id=tid;
 end if;
 elsif tid is not null then update public.support_tickets set status='open',updated_at=now() where id=tid;
 end if;
 end if;
 return new;
end;$$;
create trigger saddit_nick_ticket after insert or update of status on public.nick_requests for each row execute function sandpex_private.ticket_from_request();
create trigger saddit_verify_ticket after insert or update of status on public.verification_requests for each row execute function sandpex_private.ticket_from_request();
create trigger saddit_post_ticket after insert or update of status on public.posts for each row execute function sandpex_private.ticket_from_request();
insert into public.support_tickets(author_id,category,subject,reference,status) select author_id,'nick','Добавить ник '||nickname,id,case when status='pending' then 'open' else 'closed' end from public.nick_requests;
insert into public.support_tickets(author_id,category,subject,reference,status) select author_id,'verification','Верификация профиля',id,case when status='pending' then 'open' else 'closed' end from public.verification_requests;
insert into public.support_tickets(author_id,category,subject,reference,status) select author_id,'post',left('Пост: '||title,200),id,case when status='pending' then 'open' else 'closed' end from public.posts;
create function sandpex_private.comment_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin perform sandpex_private.notify((select author_id from public.posts where id=new.post_id),'comment','Новый комментарий к посту','saddit.html?post='||new.post_id);if new.parent_id is not null then perform sandpex_private.notify((select author_id from public.comments where id=new.parent_id),'reply','Ответ на комментарий','saddit.html?post='||new.post_id||'#comment-'||new.id);end if;return new;end;$$;
create trigger saddit_comment_notice after insert on public.comments for each row execute function sandpex_private.comment_notice();
-- Staff may moderate pending posts and requests, but direct message RLS is unchanged.
drop policy requests_private on public.nick_requests;
create policy requests_private on public.nick_requests for select to authenticated using(author_id=(select auth.uid()) or (select public.is_staff()));
drop policy verify_private on public.verification_requests;
create policy verify_private on public.verification_requests for select to authenticated using(author_id=(select auth.uid()) or (select public.is_staff()));
drop policy posts_read on public.posts;
create policy posts_read on public.posts for select to anon,authenticated using(status='approved' or author_id=(select auth.uid()) or (select public.is_staff()));
create or replace function public.can_read_post(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.posts where id=p_id and (status='approved' or author_id=auth.uid() or public.is_staff()));$$;
create or replace function public.can_read_media(p_name text) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.posts where p_name=any(media_paths) and (status='approved' or author_id=auth.uid() or public.is_staff()));$$;
do $$declare t text;begin foreach t in array array['friendships','follows','user_blocks','notifications','support_tickets','support_messages','map_hidden'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);execute format('grant select on public.%I to authenticated',t);end loop;end;$$;
grant select on public.map_hidden to anon;
create policy friend_participants on public.friendships for select to authenticated using((select auth.uid()) in(sender_id,recipient_id));
create policy follow_participants on public.follows for select to authenticated using((select auth.uid()) in(follower_id,followed_id));
create policy blocks_owner on public.user_blocks for select to authenticated using(blocker_id=(select auth.uid()));
create policy notifications_owner on public.notifications for select to authenticated using(user_id=(select auth.uid()));
create policy ticket_participants on public.support_tickets for select to authenticated using(author_id=(select auth.uid()) or (select public.is_staff()));
create policy ticket_message_participants on public.support_messages for select to authenticated using(exists(select 1 from public.support_tickets t where t.id=ticket_id and (t.author_id=(select auth.uid()) or (select public.is_staff()))));
create policy map_hidden_read on public.map_hidden for select to anon,authenticated using(true);
-- Buckets: public avatars are deliberate user profile images; support evidence is private.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('avatars','avatars',true,2097152,array['image/jpeg','image/png','image/webp']),('support-media','support-media',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create policy saddit_avatar_upload on storage.objects for insert to authenticated with check(bucket_id='avatars' and (select public.is_member()) and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy saddit_avatar_read on storage.objects for select to authenticated using(bucket_id='avatars' and owner_id=(select auth.uid()::text));
create policy saddit_avatar_delete on storage.objects for delete to authenticated using(bucket_id='avatars' and owner_id=(select auth.uid()::text) and not exists(select 1 from public.profiles p where p.avatar_path=name));
create policy saddit_support_upload on storage.objects for insert to authenticated with check(bucket_id='support-media' and (select public.terms_current()) and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy saddit_support_read on storage.objects for select to authenticated using(bucket_id='support-media' and (owner_id=(select auth.uid()::text) or exists(select 1 from public.support_messages m join public.support_tickets t on t.id=m.ticket_id where name=any(m.files) and (t.author_id=(select auth.uid()) or (select public.is_staff())))));
create policy saddit_support_delete_orphan on storage.objects for delete to authenticated using(bucket_id='support-media' and owner_id=(select auth.uid()::text) and not exists(select 1 from public.support_messages m where name=any(m.files)));
-- Only intended RPCs callable; new private functions inaccessible.
do $$declare f record;begin for f in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['is_staff','terms_current','accept_terms','update_profile','pulse','read_notifications','social_action','edit_post','delete_own_post','profile_stats','activity_top','staff_action','moderate_map','inspect_chat','send_support','create_ticket','close_ticket']) loop execute format('revoke all on function %s from public,anon,authenticated',f.sig);execute format('grant execute on function %s to authenticated',f.sig);if f.proname in ('is_staff','activity_top','profile_stats') then execute format('grant execute on function %s to anon',f.sig);end if;end loop;end;$$;
revoke all on all functions in schema sandpex_private from public,anon,authenticated;
commit;
