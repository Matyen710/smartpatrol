-- SSD PAHANG Smart Patrol V6.4: shared routes (run once, safe to re-run).
-- Existing profiles, sessions, auth and audit data are not changed.
begin;
create table if not exists public.patrol_routes (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(btrim(title)) between 1 and 150),
 target_team text check(target_team is null or char_length(btrim(target_team)) between 1 and 100),
 target_user uuid,
 enabled boolean not null default true,
 checkpoints jsonb not null check(jsonb_typeof(checkpoints)='array' and jsonb_array_length(checkpoints) between 1 and 500),
 checkpoint_count integer generated always as (jsonb_array_length(checkpoints)) stored,
 revision integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((target_team is null) <> (target_user is null))
);
create index if not exists patrol_routes_team_idx on public.patrol_routes(target_team) where enabled;
create index if not exists patrol_routes_member_idx on public.patrol_routes(target_user) where enabled;
alter table public.patrol_routes enable row level security;
revoke all on public.patrol_routes from public, anon, authenticated;
grant select on public.patrol_routes to authenticated;
drop policy if exists patrol_routes_read on public.patrol_routes;
create policy patrol_routes_read on public.patrol_routes for select to authenticated using (
 public.patrol_is_admin() or (
  enabled and exists (
   select 1 from public.patrol_profiles p
   where p.id=auth.uid() and p.enabled and p.role='member'
    and (patrol_routes.target_user=p.id or (patrol_routes.target_user is null and patrol_routes.target_team=p.team))
  )
 )
);
create or replace function public.patrol_route_save(
 p_id uuid,p_revision integer,p_title text,p_team text,p_user uuid,p_enabled boolean,p_checkpoints jsonb
) returns public.patrol_routes
language plpgsql security definer set search_path='' as $$
declare cleaned jsonb; result public.patrol_routes; title_ text; team_ text;
begin
 if not public.patrol_is_admin() then raise exception 'Akses admin diperlukan' using errcode='42501'; end if;
 title_:=btrim(coalesce(p_title,'')); team_:=nullif(btrim(coalesce(p_team,'')),'');
 if char_length(title_) not between 1 and 150 or p_enabled is null then raise exception 'Butiran laluan tidak sah'; end if;
 if (team_ is null)=(p_user is null) then raise exception 'Pilih satu pasukan atau seorang anggota'; end if;
 if team_ is not null and char_length(team_)>100 then raise exception 'Nama pasukan tidak sah'; end if;
 if p_enabled and not exists(select 1 from public.patrol_profiles p where p.enabled and p.role='member'
  and ((p_user is not null and p.id=p_user) or (p_user is null and p.team=team_))) then raise exception 'Penerima aktif tidak dijumpai'; end if;
 cleaned:=public.patrol_validate(p_checkpoints);
 if jsonb_array_length(cleaned)=0 then raise exception 'Tambah checkpoint dahulu'; end if;
 if exists(select 1 from jsonb_array_elements(cleaned) v where (v->>'done')::boolean) then raise exception 'Laluan baharu tidak boleh mempunyai lawatan selesai'; end if;
 if p_id is null then
  insert into public.patrol_routes(title,target_team,target_user,enabled,checkpoints)
   values(title_,team_,p_user,p_enabled,cleaned) returning * into result;
 else
  update public.patrol_routes set title=title_,target_team=team_,target_user=p_user,enabled=p_enabled,
   checkpoints=cleaned,revision=revision+1,updated_at=now()
   where id=p_id and revision=p_revision returning * into result;
  if not found then raise exception 'Laluan telah berubah atau dipadam. Muat semula sebelum menyimpan'; end if;
 end if;
 return result;
end $$;
create or replace function public.patrol_route_delete(p_id uuid,p_revision integer) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.patrol_is_admin() then raise exception 'Akses admin diperlukan' using errcode='42501'; end if;
 delete from public.patrol_routes where id=p_id and revision=p_revision;
 if not found then raise exception 'Laluan telah berubah atau dipadam. Muat semula'; end if;
 return true;
end $$;
revoke all on function public.patrol_route_save(uuid,integer,text,text,uuid,boolean,jsonb),public.patrol_route_delete(uuid,integer) from public,anon,authenticated;
grant execute on function public.patrol_route_save(uuid,integer,text,text,uuid,boolean,jsonb),public.patrol_route_delete(uuid,integer) to authenticated;
commit;
-- RLS protects all coordinates. No public access and members cannot modify routes.
-- A patrol session retains its own checkpoint snapshot if the route is edited/deleted.
