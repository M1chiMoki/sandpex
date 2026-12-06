-- Positions are shared; retain existing stars/links. Random XY separation also keeps 2D readable.
create or replace function sandpex_private.constellation_place(n text) returns void language plpgsql security definer set search_path='' as $$
declare k text:=lower(trim(n)); cx double precision;cy double precision;cz double precision;theta double precision;r double precision;radius double precision;amount int;
begin
 if sandpex_private.constellation_name(k) is null then raise exception 'Ник отсутствует на обычной карте';end if;
 perform pg_catalog.pg_advisory_xact_lock(63007421);
 if exists(select 1 from sandpex_private.constellation_stars s where s.nickname=k) then return;end if;
 if k='mrsnowpaw' then insert into sandpex_private.constellation_stars(nickname,x,y,z) values(k,0,0,0);return;end if;
 select count(*) into amount from sandpex_private.constellation_stars;
 radius:=460+125*sqrt(amount::double precision);
 for i in 1..160 loop
  theta:=random()*2*pi();r:=sqrt(220^2+random()*(radius^2-220^2));
  cx:=cos(theta)*r;cy:=sin(theta)*r;cz:=(random()*2-1)*radius*.75;
  if not exists(select 1 from sandpex_private.constellation_stars s where (s.x-cx)^2+(s.y-cy)^2<180^2) then
   insert into sandpex_private.constellation_stars(nickname,x,y,z) values(k,cx,cy,cz);return;
  end if;
  if i%20=0 then radius:=radius*1.6;end if;
 end loop;
 -- Deterministic escape outside the occupied extent guarantees a free location.
 select coalesce(max(abs(s.x)),0)+240 into cx from sandpex_private.constellation_stars s;
 insert into sandpex_private.constellation_stars(nickname,x,y,z) values(k,cx,0,0);
end $$;
create or replace function public.constellation_move_star(n text, new_x double precision,new_y double precision) returns void language plpgsql security definer set search_path='' as $$
declare k text:=lower(trim(n));
begin
 if not public.is_staff() or not sandpex_private.constellation_author() then raise exception 'Только модераторы и администраторы могут перемещать звёзды';end if;
 if k='mrsnowpaw' then raise exception 'MrSnowPaw остаётся началом координат';end if;
 if new_x is null or new_y is null or not(new_x between -10000000 and 10000000 and new_y between -10000000 and 10000000) then raise exception 'Недопустимые координаты';end if;
 perform pg_catalog.pg_advisory_xact_lock(63007421);
 if sandpex_private.constellation_name(k) is null then raise exception 'Ник не найден';end if;
 if exists(select 1 from sandpex_private.constellation_stars s where s.nickname<>k and (s.x-new_x)^2+(s.y-new_y)^2<60^2) then raise exception 'Оставьте не менее 60 единиц между звёздами';end if;
 update sandpex_private.constellation_stars set x=new_x,y=new_y where nickname=k;
 if not found then raise exception 'Звезда не найдена';end if;
end $$;
revoke all on function public.constellation_move_star(text,double precision,double precision) from public,anon,authenticated;
grant execute on function public.constellation_move_star(text,double precision,double precision) to authenticated;
create or replace function sandpex_private.constellation_verified_star() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.verified and not new.restricted and sandpex_private.constellation_name(new.nickname) is not null then
  perform sandpex_private.constellation_place(new.nickname);
 end if;
 return new;
end $$;
revoke all on function sandpex_private.constellation_verified_star() from public,anon,authenticated;
create trigger constellation_verified_star after insert or update of verified,nickname,restricted on public.profiles for each row execute function sandpex_private.constellation_verified_star();
do $$ declare p record;begin
 for p in select nickname from public.profiles where verified and not restricted and sandpex_private.constellation_name(nickname) is not null loop
  perform sandpex_private.constellation_place(p.nickname);
 end loop;
end $$;
-- An invitation opens the correct draft from notifications. Duplicate invites do not spam.
create or replace function public.invite_shared_draft(d uuid,u uuid) returns void language plpgsql security definer set search_path='' as $$
declare owner_nick text;
begin
 if not public.next_user() or not exists(select 1 from public.shared_drafts s where s.id=d and s.owner_id=auth.uid() and s.published_post is null) or u=auth.uid() or not exists(select 1 from public.profiles p where p.id=u and not p.restricted) then raise exception 'Недоступно';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(d::text,63007422));
 if exists(select 1 from public.shared_draft_members where draft_id=d and user_id=u) then return;end if;
 if (select count(*) from public.shared_draft_members where draft_id=d)>=10 then raise exception 'Не более 10 соавторов';end if;
 insert into public.shared_draft_members(draft_id,user_id) values(d,u);
 select nickname into owner_nick from public.profiles where id=auth.uid();
 insert into public.notifications(user_id,kind,text,link) values(u,'shared_draft_invite',owner_nick||' приглашает вас написать совместный пост','saddit.html?draft='||d);
end $$;
