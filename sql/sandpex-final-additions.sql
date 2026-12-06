-- Public friend edges require both users to opt in and retain verified, unrestricted profiles.
create or replace function public.map_pair_public(x text,y text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.map_link_consent c join public.profiles p on lower(p.nickname)=c.nickname where c.nickname=x and c.enabled and p.verified and not p.restricted)
 and exists(select 1 from public.map_link_consent c join public.profiles p on lower(p.nickname)=c.nickname where c.nickname=y and c.enabled and p.verified and not p.restricted)
$$;
create or replace function public.public_map_links_for(n text) returns table(a text,b text) language sql stable security definer set search_path='' as $$
 select x.a,x.b from (
 select c.a,c.b from public.map_connections c where (c.a=n or c.b=n) and public.map_pair_public(c.a,c.b)
 union
 select least(lower(p.nickname),lower(q.nickname)),greatest(lower(p.nickname),lower(q.nickname))
 from public.friendships f join public.profiles p on p.id=f.sender_id join public.profiles q on q.id=f.recipient_id
 where f.status='accepted' and n in(lower(p.nickname),lower(q.nickname)) and public.map_pair_public(lower(p.nickname),lower(q.nickname))
 ) x limit 500
$$;
revoke all on function public.public_map_links_for(text) from public;
grant execute on function public.public_map_links_for(text) to anon,authenticated;

create table public.favorite_photos(user_id uuid not null references public.profiles(id) on delete cascade,post_id uuid not null references public.posts(id) on delete cascade,path text not null,bucket text not null check(bucket in ('memories','post-galleries')),created_at timestamptz not null default now(),primary key(user_id,path,bucket));
alter table public.favorite_photos enable row level security;
create or replace function public.valid_favorite_photo(pid uuid,media_path text,media_bucket text) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.posts p where p.id=pid and p.status='approved' and media_path ~* '\.(png|jpe?g|gif|webp)$' and ((media_bucket='memories' and media_path=any(p.media_paths)) or (media_bucket='post-galleries' and exists(select 1 from public.post_folders f where f.post_id=pid and media_path=any(f.media_paths)))))
$$;
revoke all on function public.valid_favorite_photo(uuid,text,text) from public;
grant execute on function public.valid_favorite_photo(uuid,text,text) to anon,authenticated;
create policy "favorite photo visible" on public.favorite_photos for select to anon,authenticated using(public.valid_favorite_photo(post_id,path,bucket) and exists(select 1 from public.profiles p where p.id=user_id and not p.restricted and (auth.uid() is not null or p.verified)));
revoke all on public.favorite_photos from anon,authenticated;
grant select on public.favorite_photos to anon,authenticated;
create or replace function public.toggle_favorite_photo(pid uuid,media_path text,media_bucket text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.next_user() then raise exception 'Недоступно';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':favorites',0));
 delete from public.favorite_photos where user_id=auth.uid() and path=media_path and bucket=media_bucket;
 if found then return false;end if;
 if not public.valid_favorite_photo(pid,media_path,media_bucket) then raise exception 'Фото недоступно';end if;
 if (select count(*) from public.favorite_photos where user_id=auth.uid())>=12 then raise exception 'Не более 12 любимых фотографий';end if;
 insert into public.favorite_photos(user_id,post_id,path,bucket) values(auth.uid(),pid,media_path,media_bucket);
 return true;
end$$;
revoke all on function public.toggle_favorite_photo(uuid,text,text) from public;
grant execute on function public.toggle_favorite_photo(uuid,text,text) to authenticated;
insert into public.achievement_catalog(code,title,icon,description) values
 ('halloween','Ночная история','🎃','Посетить SandPex 31 октября'),
 ('newyear','Новый виток','🎆','Посетить SandPex 31 декабря или 1 января'),
 ('spring','Весенний архив','🌷','Посетить SandPex во время весеннего события');
create or replace function public.record_project_visit() returns void language plpgsql security definer set search_path='' as $$
declare stamp text:=to_char(now() at time zone 'UTC','MM-DD'); event_code text;
begin
 if not public.next_user() then return;end if;
 event_code:=case when stamp='12-03' then 'birthday' when stamp='10-31' then 'halloween' when stamp in ('12-31','01-01') then 'newyear' when stamp>='04-20' and stamp<='05-01' then 'spring' else null end;
 if event_code is not null then insert into public.earned_achievements(user_id,code) values(auth.uid(),event_code) on conflict do nothing;end if;
end$$;
-- Allow only four staged banner uploads; active banner plus temporary replacements.
create or replace function public.can_upload_profile_banner() returns boolean language sql stable security definer set search_path='' as $$
 select public.next_user() and (select count(*) from storage.objects where bucket_id='profile-banners' and owner_id=auth.uid()::text)<4
$$;
revoke all on function public.can_upload_profile_banner() from public;
grant execute on function public.can_upload_profile_banner() to authenticated;
alter policy "profile banner own insert" on storage.objects with check(bucket_id='profile-banners' and (storage.foldername(name))[1]=auth.uid()::text and public.can_upload_profile_banner());
insert into public.achievement_catalog(code,title,icon,description) values('researcher','Исследователь','🔍','Обнаружить скрытую особенность сайта');
create or replace function public.record_archive_discovery() returns void language plpgsql security definer set search_path='' as $$
begin
 if public.next_user() then insert into public.earned_achievements(user_id,code) values(auth.uid(),'researcher') on conflict do nothing;end if;
end$$;
revoke all on function public.record_archive_discovery() from public;
grant execute on function public.record_archive_discovery() to authenticated;
