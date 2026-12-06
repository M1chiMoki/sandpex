-- A moderator may move a star along the camera plane and depth, including Z.
create or replace function public.constellation_move_star_3d(n text,new_x double precision,new_y double precision,new_z double precision) returns void language plpgsql security definer set search_path='' as $$
declare k text:=lower(trim(n));
begin
 if not public.is_staff() or not sandpex_private.constellation_author() then raise exception 'Только модераторы и администраторы могут перемещать звёзды';end if;
 if k='mrsnowpaw' then raise exception 'MrSnowPaw остаётся началом координат';end if;
 if new_x is null or new_y is null or new_z is null or not(new_x between -10000000 and 10000000 and new_y between -10000000 and 10000000 and new_z between -10000000 and 10000000) then raise exception 'Недопустимые координаты';end if;
 perform pg_catalog.pg_advisory_xact_lock(63007421);
 if sandpex_private.constellation_name(k) is null then raise exception 'Ник не найден';end if;
 if not public.is_admin() and exists(select 1 from sandpex_private.constellation_stars s where s.nickname<>k and (s.x-new_x)^2+(s.y-new_y)^2<60^2) then raise exception 'Оставьте не менее 60 единиц между звёздами';end if;
 update sandpex_private.constellation_stars set x=new_x,y=new_y,z=new_z where nickname=k;
 if not found then raise exception 'Звезда не найдена';end if;
end $$;
revoke all on function public.constellation_move_star_3d(text,double precision,double precision,double precision) from public,anon,authenticated;
grant execute on function public.constellation_move_star_3d(text,double precision,double precision,double precision) to authenticated;
