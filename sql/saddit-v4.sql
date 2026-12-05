begin;
alter table public.profiles add column appearance jsonb not null default '{}', add column legend boolean not null default false;
alter table public.posts add column formatting jsonb not null default '[]';
alter table public.support_tickets add column label text not null default 'pending' check(label in ('pending','important','approved','rejected'));
create table sandpex_private.legend_nicks(nick text primary key);
alter table sandpex_private.legend_nicks enable row level security;
revoke all on sandpex_private.legend_nicks from public,anon,authenticated;
insert into sandpex_private.legend_nicks(nick) values ('13ss'),('333444'),('3a6ubhou_oqphuk'),('3a6ubhou_oqphuk8'),('3jlou_kot1k'),('6omiiibajlepka'),('9i_devatka_9i'),('__d_o_t_a__'),('_dark_demon_'),('_ded_keeper_'),('_demon_pro2375d'),('_demon_pro_2375d'),('_do3a_hapko3a_'),('_makro_'),('_matvey_b_kedax'),('_medovik_'),('_mrbupyc_'),('_solnosko_'),('_vongola'),('_voron_'),('_yargev_'),('abananamen'),('alan667'),('alexd_'),('alishkaamaa'),('alisyanyasha'),('alone199600'),('artemkakuz0909'),('astrea_'),('aytist_boga'),('barni__'),('blackwolf_uoiiiu'),('caboh__'),('console_servera'),('cowgi202120'),('csdadmin223'),('dadmainkraft'),('dangerlyoha'),('daniliuiuiui5'),('danya_optimist'),('dark_angel'),('dark_bs'),('dark_proman'),('ded_limoh4ik'),('demon_wolf'),('devka34'),('dima253565'),('dimaosov123'),('dnk'),('dont_worry'),('dr_mariya_yt1'),('droberka'),('dumble00'),('elesavetaroys'),('emirubivatorr'),('enderbroyt2018'),('f1zi_kz'),('firydet'),('fixeye0'),('flaffy'),('flauncher_47265'),('flexbyexd'),('foxygg'),('freaklol'),('gebka_'),('gehuajieh'),('gigobalt'),('goga11242'),('goodoneme'),('haha65'),('icly'),('j0k3r'),('jeiy'),('joshysup'),('kainew_yt'),('kariona_amonoba'),('karpathin'),('kata_wolf'),('kawagame'),('kazak66665'),('kazakov'),('kedpoba9i'),('keeeeek2'),('kehtycuk223'),('keks'),('kisa_v_kedax'),('klauz_'),('kolomka_mimyska'),('kopoho_bupyc_yt'),('kora'),('kotencky'),('kotik_motik'),('kotobanan'),('ktk_kot1k'),('lager'),('laki2006_smail_'),('lavarsky'),('lax3535'),('liker_v_krosax2'),('limon_0_0'),('louisekise'),('lovermiffins'),('luki_man'),('malika'),('mamedov'),('max_2145'),('me_love03'),('medovik_22838'),('mendaly'),('mettatonneo'),('mod'),('mr_timurka_215'),('mr_voloda14'),('mrpof'),('nandisandfit'),('nasstxm'),('nemo_brich'),('neonn34'),('neverno'),('norik2018'),('nura1'),('odin4ka'),('only_lavash'),('orion'),('parta'),('pepsya32_02'),('pomidor'),('pomidorka258'),('poshliyy'),('pro100_igr0k'),('pro_igrok_to4no'),('pro_servera'),('pshedyk222'),('pumpiks'),('pussyfe1zz'),('qppaktop'),('rem9'),('rererego_angel_'),('rlawngm1_'),('romantik1234'),('rost4ik'),('rotenoyt'),('rotoviki'),('rovel'),('s1lver_wolf'),('sad'),('sadfile'),('sadlord'),('sandy'),('sany_play'),('sanya_black_yt'),('sashka_kosh'),('sasuke6732'),('sasuke999'),('sauy'),('sadira'),('sergeistudioyt'),('sneimpvp'),('spellov'),('spellwalker_yt23'),('stup1ed_yt'),('sulik_super05'),('superpro15986'),('swim_person_'),('talkingllq'),('temhota_debila'),('thedarkgalactik'),('tobbikot'),('tricky_fnf'),('tronmc_u3u'),('ttapehb_'),('tteell'),('turbokot_yt'),('ty9aya_nastya'),('tyman777'),('tymaty161008'),('v0n3k'),('vega'),('vendarwin94'),('vfxchenge'),('vizin12345'),('vizin12945'),('vladimat5'),('vladtim13'),('volonter'),('vovanshikkkk'),('vovyop'),('vsevolodpc'),('w_lodu_w'),('wastop5'),('watercolours'),('wf24_drag0n_k1ng'),('x00xp'),('x_galiya_x'),('xder'),('xx_khan_xx'),('xxdimon4ik_2xx'),('xxxmorgeriiitern'),('y_game_y'),('y_keroo'),('ya_whiz'),('yaco_yt'),('yato'),('yolonda'),('yt_ngarr_bs2'),('zigzag_official'),('zloy_malhic');
create function sandpex_private.update_legend() returns trigger language plpgsql security definer set search_path='' as $$
begin new.legend := new.verified and exists(select 1 from sandpex_private.legend_nicks where nick=lower(new.nickname)); return new; end $$;
create trigger profile_legend before insert or update of verified,nickname on public.profiles for each row execute function sandpex_private.update_legend();
update public.profiles set verified=verified;
create table public.map_overrides(name text primary key, x double precision, y double precision, color text, description text, pinned boolean, layer integer, updated_at timestamptz not null default now());
alter table public.map_overrides enable row level security;
revoke all on public.map_overrides from public,anon,authenticated;
grant select on public.map_overrides to anon,authenticated;
create policy map_overrides_read on public.map_overrides for select to anon,authenticated using(true);
create function public.save_map(p_changes jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare r jsonb;n text;cnt int=0;
begin
 if not public.is_admin() or auth.uid() is null then raise exception 'Только ADMIN'; end if;
 if jsonb_typeof(p_changes)<>'array' or jsonb_array_length(p_changes)>1100 then raise exception 'Неверный список';end if;
 for r in select value from jsonb_array_elements(p_changes) loop
 n=lower(trim(r->>'name'));
 if not exists(select 1 from sandpex_private.known_nicks where nick=n) then raise exception 'Ник не найден: %',n;end if;
 if abs((r->>'x')::double precision)>50000 or abs((r->>'y')::double precision)>50000 or length(coalesce(r->>'description',''))>10000 or coalesce(r->>'color','') !~* '^(#[0-9a-f]{6}|#[0-9a-f]{3}|red|blue|gray|black|white|pink|green|purple|orange)$' or (r->>'layer')::int not between -10 and 90 then raise exception 'Неверное оформление'; end if;
 insert into public.map_overrides(name,x,y,color,description,pinned,layer) values(n,(r->>'x')::double precision,(r->>'y')::double precision,r->>'color',coalesce(r->>'description',''),coalesce((r->>'pinned')::boolean,false),(r->>'layer')::int) on conflict(name) do update set x=excluded.x,y=excluded.y,color=excluded.color,description=excluded.description,pinned=excluded.pinned,layer=excluded.layer,updated_at=now();
 cnt=cnt+1;
 end loop;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),'map_edit',cnt::text,'Изменения карты');return cnt;
end $$;
create function public.admin_add_map(p_name text,p_x double precision,p_y double precision) returns bigint language plpgsql security definer set search_path='' as $$
declare n text=trim(p_name);rid bigint;
begin
 if not public.is_admin() or auth.uid() is null then raise exception 'Только ADMIN';end if;
 if length(n) not between 1 and 32 or n ~ '[[:cntrl:]<>@#]' or abs(p_x)>50000 or abs(p_y)>50000 then raise exception 'Некорректный ник или координаты';end if;
 perform sandpex_private.reject_links(n);
 insert into sandpex_private.known_nicks(nick) values(lower(n));
 insert into public.map_additions(name,x,y) values(n,p_x,p_y) returning id into rid;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),'map_add',n,'Добавление ника');return rid;
end $$;
create function sandpex_private.safe_style(s jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare k text;v jsonb;o jsonb='{}';part text;
begin
 if s is null or jsonb_typeof(s)<>'object' then return o;end if;
 for k,v in select key,value from jsonb_each(s) loop
 part=regexp_replace(k,'^(nick|comment)_','');
 if k !~ '^(nick_|comment_)?(font|color|bold|italic|underline|size)$' then continue;end if;
 if part='font' and v#>>'{}' in ('minecraft','system','arial','serif','mono','verdana','times','pixel','trebuchet','tahoma') then o=o||jsonb_build_object(k,v);
 elsif part='color' and v#>>'{}' ~* '^#[0-9a-f]{6}$' then o=o||jsonb_build_object(k,v);
 elsif part in ('bold','italic','underline') and jsonb_typeof(v)='boolean' then o=o||jsonb_build_object(k,v);
 elsif part='size' and jsonb_typeof(v)='number' and (v#>>'{}')::numeric between 12 and 36 then o=o||jsonb_build_object(k,v);end if;
 end loop;return o;
end $$;
create function public.set_appearance(p_target uuid,p_style jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() or auth.uid() is null then raise exception 'Только ADMIN';end if;
 update public.profiles set appearance=sandpex_private.safe_style(p_style) where id=p_target;
 if not found then raise exception 'Профиль не найден';end if;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),'appearance',p_target::text,'Оформление ника и комментариев');
end $$;
create function sandpex_private.validate_format(p_body text,p_format jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare r jsonb;txt text='';outp jsonb='[]';
begin
 if p_format is null or p_format='[]' then return '[]';end if;
 if jsonb_typeof(p_format)<>'array' or jsonb_array_length(p_format)>500 or octet_length(p_format::text)>100000 then raise exception 'Слишком сложное оформление';end if;
 for r in select value from jsonb_array_elements(p_format) loop
 if jsonb_typeof(r->'text')<>'string' then raise exception 'Неверный фрагмент';end if;
 txt=txt||(r->>'text');outp=outp||jsonb_build_array(jsonb_build_object('text',r->>'text','style',sandpex_private.safe_style(r->'style')));
 end loop;
 if txt<>trim(coalesce(p_body,'')) then raise exception 'Текст и форматирование не совпадают';end if;return outp;
end $$;
create function public.submit_post_v4(p_title text,p_body text,p_media text[],p_format jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid;fmt jsonb=sandpex_private.validate_format(p_body,p_format);
begin rid=public.submit_post(p_title,p_body,p_media);update public.posts set formatting=fmt where id=rid and author_id=auth.uid();return rid;end $$;
create function public.edit_post_v4(p_id uuid,p_title text,p_body text,p_media text[],p_format jsonb) returns void language plpgsql security definer set search_path='' as $$
declare fmt jsonb=sandpex_private.validate_format(p_body,p_format);
begin if p_media is null then perform public.edit_post(p_id,p_title,p_body);else perform public.edit_post_full(p_id,p_title,p_body,p_media);end if;update public.posts set formatting=fmt where id=p_id and author_id=auth.uid();end $$;
-- One request instead of four network round trips. Authentication remains server-validated.
create function public.account_bootstrap() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('profile',(select to_jsonb(p) from public.profiles p where p.id=auth.uid()),'admin',public.is_admin(),'staff',public.is_staff(),'terms',public.terms_current(),'confirmed',exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null),'has_password',exists(select 1 from auth.users where id=auth.uid() and coalesce(encrypted_password,'')<>''))
 where auth.uid() is not null and exists(select 1 from auth.users where id=auth.uid());
$$;
-- Status labels and closure are independent; closing moves tickets into an archive.
update public.support_tickets t set label=coalesce((select status from public.nick_requests where id=t.reference),(select status from public.posts where id=t.reference),(select status from public.verification_requests where id=t.reference),'pending') where t.category in ('nick','post','verification');
create function public.ticket_manage(p_ticket bigint,p_label text,p_closed boolean) returns void language plpgsql security definer set search_path='' as $$
declare t public.support_tickets;
begin
 if not public.is_staff() or auth.uid() is null then raise exception 'Только модерация';end if;
 if p_label not in ('pending','important','approved','rejected') then raise exception 'Неверная метка';end if;
 update public.support_tickets set label=p_label,status=case when p_closed then 'closed' else 'open' end,updated_at=now() where id=p_ticket returning * into t;
 if not found then raise exception 'Обращение не найдено';end if;
 insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),'ticket_manage',p_ticket::text,p_label||' / '||t.status);
 perform sandpex_private.notify(t.author_id,'support','Обновлено обращение #'||p_ticket,'support.html?ticket='||p_ticket);
end $$;
create function sandpex_private.audit_request() returns trigger language plpgsql security definer set search_path='' as $$
declare cat text;
begin
 cat=case tg_table_name when 'nick_requests' then 'nick' when 'verification_requests' then 'verification' else 'post' end;
 if old.status is distinct from new.status then
 update public.support_tickets set label=new.status where category=cat and reference=new.id;
 if public.is_staff() and auth.uid() is not null then insert into sandpex_private.staff_audit(actor,action,subject,reason) values(auth.uid(),cat||'_'||new.status,new.id::text,coalesce(new.reason,''));end if;
 end if;
 return new;
end $$;
create trigger v4_audit_nick after update of status on public.nick_requests for each row execute function sandpex_private.audit_request();
create trigger v4_audit_post after update of status on public.posts for each row execute function sandpex_private.audit_request();
create trigger v4_audit_verify after update of status on public.verification_requests for each row execute function sandpex_private.audit_request();
create function public.audit_log(p_before bigint default null) returns table(id bigint,actor uuid,actor_name text,action text,subject text,reason text,created_at timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() or auth.uid() is null then raise exception 'Только ADMIN';end if;
 return query select a.id,a.actor,coalesce(p.nickname,'Удалённый профиль'),a.action,a.subject,a.reason,a.created_at from sandpex_private.staff_audit a left join public.profiles p on p.id=a.actor where p_before is null or a.id<p_before order by a.id desc limit 100;
end $$;
-- Batch count requests, for header and forum sidebars.
create function public.dashboard_stats() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('posts',(select count(*) from public.posts where status='approved'),'profiles',(select count(*) from public.profiles),'reputation',(select coalesce(sum(like_count),0) from public.posts where status='approved'),'followers',(select count(*) from public.follows),'unread',(select count(*) from public.notifications where user_id=auth.uid() and read_at is null),'requests',case when public.is_staff() then (select count(*) from public.support_tickets where status='open') else 0 end);
$$;
create index if not exists support_status_updated_idx on public.support_tickets(status,updated_at desc);
create index if not exists profiles_legend_idx on public.profiles(legend) where legend;
do $$declare f record;begin for f in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['save_map','admin_add_map','set_appearance','submit_post_v4','edit_post_v4','account_bootstrap','ticket_manage','audit_log','dashboard_stats']) loop execute format('revoke all on function %s from public,anon,authenticated',f.sig);execute format('grant execute on function %s to authenticated',f.sig);if f.proname='dashboard_stats' then execute format('grant execute on function %s to anon',f.sig);end if;end loop;end $$;
revoke all on all functions in schema sandpex_private from public,anon,authenticated;
commit;
