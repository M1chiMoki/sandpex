alter table sandpex_private.constellation_stars add column color text check (color is null or color ~ '^#[0-9a-fA-F]{6}$');
create or replace function public.constellation_color_star(n text, new_color text default null) returns void language plpgsql security definer set search_path='' as $$
declare k text:=lower(trim(n));
begin
 if not public.is_staff() or not sandpex_private.constellation_author() then raise exception 'Только модераторы и администраторы могут менять цвет';end if;
 if new_color is not null and new_color !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Недопустимый цвет';end if;
 if sandpex_private.constellation_name(k) is null then raise exception 'Ник не найден';end if;
 update sandpex_private.constellation_stars set color=lower(new_color) where nickname=k;
 if not found then raise exception 'Звезда не найдена';end if;
end $$;
revoke all on function public.constellation_color_star(text,text) from public,anon,authenticated;
grant execute on function public.constellation_color_star(text,text) to authenticated;
create or replace function public.constellation_snapshot() returns jsonb language sql stable security definer set search_path='' as $$
 with stars as materialized(select s.nickname, sandpex_private.constellation_name(s.nickname) name,s.x,s.y,s.z,s.color from sandpex_private.constellation_stars s),
 visible as materialized(select * from stars where name is not null)
 select jsonb_build_object('stars',coalesce((select jsonb_agg(jsonb_build_object('key',nickname,'name',name,'x',x,'y',y,'z',z,'color',color) order by nickname) from visible),'[]'::jsonb),
 'links',coalesce((select jsonb_agg(jsonb_build_object('a',c.a,'b',c.b) order by c.a,c.b) from public.map_connections c join visible v on v.nickname=c.a join visible w on w.nickname=c.b where public.map_pair_public(c.a,c.b)),'[]'::jsonb))
$$;
