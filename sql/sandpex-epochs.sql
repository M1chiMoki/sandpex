-- Additive map features; no release announcement.
create or replace function public.can_edit_map_identity(n text) returns boolean language sql stable security definer set search_path='' as $$
 select public.terms_current() and (public.is_staff() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.verified and not p.restricted and lower(p.nickname)=lower(n)))
$$;
revoke all on function public.can_edit_map_identity(text) from public;
grant execute on function public.can_edit_map_identity(text) to authenticated;
create table if not exists public.map_aliases (
 nickname text not null check(nickname=lower(nickname) and char_length(nickname) between 1 and 100),
 alias text not null check(char_length(trim(alias)) between 1 and 100 and lower(alias)<>nickname),
 primary key(nickname,alias)
);
create unique index if not exists map_alias_unique on public.map_aliases(lower(alias));
alter table public.map_aliases enable row level security;
create policy "aliases public" on public.map_aliases for select to anon,authenticated using(true);
create policy "aliases add" on public.map_aliases for insert to authenticated with check(public.can_edit_map_identity(nickname));
create policy "aliases remove" on public.map_aliases for delete to authenticated using(public.can_edit_map_identity(nickname));
revoke all on public.map_aliases from anon,authenticated;
grant select on public.map_aliases to anon,authenticated;
grant insert,delete on public.map_aliases to authenticated;
insert into public.map_aliases(nickname,alias) values ('refix','Dr_ReFiX_yT'),('romantik123','ROMANTIK1234'),('vfxchenge2','VFXchenge') on conflict do nothing;
create table if not exists public.map_link_consent(nickname text primary key check(nickname=lower(nickname) and char_length(nickname) between 1 and 100), enabled boolean not null default false);
alter table public.map_link_consent enable row level security;
create policy "consent visible" on public.map_link_consent for select to anon,authenticated using(enabled or public.can_edit_map_identity(nickname));
create policy "consent own add" on public.map_link_consent for insert to authenticated with check(public.terms_current() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.verified and not p.restricted and lower(p.nickname)=nickname));
create policy "consent own update" on public.map_link_consent for update to authenticated using(public.terms_current() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.verified and not p.restricted and lower(p.nickname)=nickname)) with check(public.terms_current() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.verified and not p.restricted and lower(p.nickname)=nickname));
revoke all on public.map_link_consent from anon,authenticated;
grant select on public.map_link_consent to anon,authenticated;
grant insert,update on public.map_link_consent to authenticated;
-- A relationship is private unless both players explicitly opt in.
create table if not exists public.map_connections(a text not null,b text not null,primary key(a,b),check(a<b and a=lower(a) and b=lower(b) and char_length(a) between 1 and 100 and char_length(b) between 1 and 100));
create index if not exists map_connections_b on public.map_connections(b);
alter table public.map_connections enable row level security;
create or replace function public.map_pair_public(x text,y text) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.map_link_consent c where c.nickname=x and c.enabled)
and exists(select 1 from public.map_link_consent c where c.nickname=y and c.enabled)
$$;
revoke all on function public.map_pair_public(text,text) from public;
grant execute on function public.map_pair_public(text,text) to anon,authenticated;
-- Separate policies so anonymous requests never call authenticated-only helpers.
drop policy "consent visible" on public.map_link_consent;
create policy "consent public" on public.map_link_consent for select to anon,authenticated using(enabled);
create policy "consent owner" on public.map_link_consent for select to authenticated using(public.can_edit_map_identity(nickname));
create policy "links public" on public.map_connections for select to anon,authenticated using(public.map_pair_public(a,b));
create policy "links owner" on public.map_connections for select to authenticated using(public.can_edit_map_identity(a) or public.can_edit_map_identity(b));
create policy "links add" on public.map_connections for insert to authenticated with check(public.can_edit_map_identity(a) or public.can_edit_map_identity(b));
create policy "links remove" on public.map_connections for delete to authenticated using(public.can_edit_map_identity(a) or public.can_edit_map_identity(b));
revoke all on public.map_connections from anon,authenticated;
grant select on public.map_connections to anon,authenticated;
grant insert,delete on public.map_connections to authenticated;
create view public.map_public_links with (security_invoker=true) as select a,b from public.map_connections where public.map_pair_public(a,b);
grant select on public.map_public_links to anon,authenticated;
create table if not exists public.site_announcements(id uuid primary key default gen_random_uuid(),title text not null check(char_length(title) between 1 and 120),body text not null check(char_length(body) between 1 and 1500),starts_at timestamptz not null default now(),ends_at timestamptz,active boolean not null default true,check(ends_at is null or ends_at>starts_at));
alter table public.site_announcements enable row level security;
create policy "announcement public" on public.site_announcements for select to anon,authenticated using(active and starts_at<=now() and (ends_at is null or ends_at>now()));
create policy "announcement admin" on public.site_announcements for all to authenticated using(public.is_admin()) with check(public.is_admin() and public.terms_current());
revoke all on public.site_announcements from anon,authenticated;
grant select on public.site_announcements to anon,authenticated;
grant insert,update,delete on public.site_announcements to authenticated;
