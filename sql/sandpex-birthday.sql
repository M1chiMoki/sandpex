insert into public.achievement_catalog(code,title,icon,description,chess) values ('birthday','Свидетель истории','🎂','Посетить SandPex 3 декабря, в день рождения проекта',false);
create or replace function public.record_project_visit() returns void language plpgsql security definer set search_path='' as $$
begin
 if public.next_user() and to_char(now() at time zone 'UTC','MM-DD')='12-03' then
 insert into public.earned_achievements(user_id,code) values(auth.uid(),'birthday') on conflict do nothing;
 end if;
end$$;
revoke all on function public.record_project_visit() from public;
grant execute on function public.record_project_visit() to authenticated;
-- Initial awards are calculated from already-existing records, not invented archive dates.
insert into public.earned_achievements(user_id,code)
 select p.id,'first_post' from public.profiles p where not p.restricted and exists(select 1 from public.posts q where q.author_id=p.id and q.status='approved') on conflict do nothing;
insert into public.earned_achievements(user_id,code)
 select p.id,'writer' from public.profiles p where not p.restricted and (select count(*) from public.posts q where q.author_id=p.id and q.status='approved')>=10 on conflict do nothing;
with counts as (
 select p.id,coalesce((select sum((select count(*) from unnest(q.media_paths) x where x ~* '\.(png|jpe?g|gif|webp)$')) from public.posts q where q.author_id=p.id and q.status='approved'),0)+coalesce((select sum(f.image_count) from public.post_folders f join public.posts q on q.id=f.post_id where q.author_id=p.id and q.status='approved'),0) photos
 from public.profiles p where not p.restricted
) insert into public.earned_achievements(user_id,code) select id,code from counts cross join (values('photographer',10),('archivist',100)) c(code,threshold) where photos>=threshold on conflict do nothing;
insert into public.earned_achievements(user_id,code) select p.id,'gallery' from public.profiles p where not p.restricted and exists(select 1 from public.posts q join public.post_folders f on f.post_id=q.id where q.author_id=p.id and q.status='approved' and f.image_count>=50) on conflict do nothing;
insert into public.earned_achievements(user_id,code) select p.id,'heart' from public.profiles p where not p.restricted and coalesce((select sum(q.like_count) from public.posts q where q.author_id=p.id and q.status='approved'),0)+coalesce((select sum(c.like_count) from public.comments c join public.posts q on q.id=c.post_id where c.author_id=p.id and q.status='approved'),0)>=100 on conflict do nothing;
insert into public.earned_achievements(user_id,code) select p.id,'veteran' from public.profiles p join public.archive_discoveries a on a.nickname=lower(p.nickname) where p.verified and not p.restricted and a.first_seen<'2021' on conflict do nothing;
insert into public.earned_achievements(user_id,code) select p.id,'friend' from public.profiles p where not p.restricted and (select count(distinct case when sender_id=p.id then recipient_id else sender_id end) from public.friendships where status='accepted' and p.id in(sender_id,recipient_id))>=5 on conflict do nothing;
insert into public.earned_achievements(user_id,code) select p.id,'grandmaster' from public.profiles p join public.chess_progress c on c.user_id=p.id where not p.restricted and c.cleared=3 and c.rating>=2000 on conflict do nothing;
insert into public.earned_achievements(user_id,code,earned_at) select p.id,'birthday',p.created_at from public.profiles p where not p.restricted and to_char(p.created_at at time zone 'UTC','MM-DD')='12-03' on conflict do nothing;
create view public.video_archive with(security_invoker=true) as select p.id post_id,p.title,p.author_id,p.created_at,media.path from public.posts p cross join lateral unnest(p.media_paths) media(path) where p.status='approved' and media.path ~* '\.(mp4|webm|mov|avi)$';
grant select on public.video_archive to anon,authenticated;
