alter table sandpex_private.constellation_stars add column description text check(description is null or char_length(description)<=180);
create or replace function public.constellation_describe_star(n text, new_description text default null) returns void language plpgsql security definer set search_path='' as $$
declare k text:=lower(trim(n));d text:=nullif(trim(new_description),'');
begin
 if not public.is_admin() or not sandpex_private.constellation_author() then raise exception 'Только администраторы могут менять описание звезды';end if;
 if char_length(d)>180 then raise exception 'Описание должно быть не длиннее 180 символов';end if;
 if sandpex_private.constellation_name(k) is null then raise exception 'Ник не найден';end if;
 update sandpex_private.constellation_stars set description=d where nickname=k;
 if not found then raise exception 'Звезда не найдена';end if;
end $$;
revoke all on function public.constellation_describe_star(text,text) from public,anon,authenticated;
grant execute on function public.constellation_describe_star(text,text) to authenticated;
create or replace function public.constellation_snapshot() returns jsonb language sql stable security definer set search_path='' as $$
 with stars as materialized(select s.nickname, sandpex_private.constellation_name(s.nickname) name,s.x,s.y,s.z,s.color,s.description from sandpex_private.constellation_stars s),
 visible as materialized(select * from stars where name is not null)
 select jsonb_build_object('stars',coalesce((select jsonb_agg(jsonb_build_object('key',nickname,'name',name,'x',x,'y',y,'z',z,'color',color,'description',description) order by nickname) from visible),'[]'::jsonb),
 'links',coalesce((select jsonb_agg(jsonb_build_object('a',c.a,'b',c.b) order by c.a,c.b) from public.map_connections c join visible v on v.nickname=c.a join visible w on w.nickname=c.b where public.map_pair_public(c.a,c.b)),'[]'::jsonb))
$$;
