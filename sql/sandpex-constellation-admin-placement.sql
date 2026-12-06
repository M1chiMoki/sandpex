-- Administrators can intentionally overlap stars. Other roles retain the minimum separation.
-- Manual placement respects the clicked world location; automatic verified placement stays random.
create or replace function public.constellation_add_star_at(n text,new_x double precision,new_y double precision,new_z double precision) returns text language plpgsql security definer set search_path='' as $$
declare k text:=lower(trim(n));
begin
 if not sandpex_private.constellation_author() then raise exception 'Добавлять звёзды могут подтверждённые игроки и модераторы';end if;
 if sandpex_private.constellation_name(k) is null then raise exception 'Ник отсутствует на обычной карте';end if;
 if new_x is null or new_y is null or new_z is null or not(new_x between -10000000 and 10000000 and new_y between -10000000 and 10000000 and new_z between -10000000 and 10000000) then raise exception 'Приблизьте карту и выберите точку ближе';end if;
 perform pg_catalog.pg_advisory_xact_lock(63007421);
 if exists(select 1 from sandpex_private.constellation_stars where nickname=k) then return k;end if;
 if k='mrsnowpaw' then perform sandpex_private.constellation_place(k);return k;end if;
 if not public.is_admin() and exists(select 1 from sandpex_private.constellation_stars s where (s.x-new_x)^2+(s.y-new_y)^2<60^2) then raise exception 'Здесь слишком близко другая звезда. Выберите немного другое место';end if;
 insert into sandpex_private.constellation_stars(nickname,x,y,z) values(k,new_x,new_y,new_z);
 return k;
end $$;
revoke all on function public.constellation_add_star_at(text,double precision,double precision,double precision) from public,anon,authenticated;
grant execute on function public.constellation_add_star_at(text,double precision,double precision,double precision) to authenticated;
create or replace function public.constellation_move_star(n text, new_x double precision,new_y double precision) returns void language plpgsql security definer set search_path='' as $$
declare k text:=lower(trim(n));
begin
 if not public.is_staff() or not sandpex_private.constellation_author() then raise exception 'Только модераторы и администраторы могут перемещать звёзды';end if;
 if k='mrsnowpaw' then raise exception 'MrSnowPaw остаётся началом координат';end if;
 if new_x is null or new_y is null or not(new_x between -10000000 and 10000000 and new_y between -10000000 and 10000000) then raise exception 'Недопустимые координаты';end if;
 perform pg_catalog.pg_advisory_xact_lock(63007421);
 if sandpex_private.constellation_name(k) is null then raise exception 'Ник не найден';end if;
 if not public.is_admin() and exists(select 1 from sandpex_private.constellation_stars s where s.nickname<>k and (s.x-new_x)^2+(s.y-new_y)^2<60^2) then raise exception 'Оставьте не менее 60 единиц между звёздами';end if;
 update sandpex_private.constellation_stars set x=new_x,y=new_y where nickname=k;
 if not found then raise exception 'Звезда не найдена';end if;
end $$;
revoke all on function public.constellation_move_star(text,double precision,double precision) from public,anon,authenticated;
grant execute on function public.constellation_move_star(text,double precision,double precision) to authenticated;
