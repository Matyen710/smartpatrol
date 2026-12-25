-- V6.4.1: member-owned saved routes. Run once after V6.4 migration.
-- Does not modify admin shared routes, profiles, session data or existing policies.
begin;
create table if not exists public.patrol_personal_routes (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 150),
 enabled boolean not null default true,
 checkpoints jsonb not null check(jsonb_typeof(checkpoints)='array' and jsonb_array_length(checkpoints) between 1 and 500),
 checkpoint_count integer generated always as (jsonb_array_length(checkpoints)) stored,
 revision integer not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists patrol_personal_routes_owner_idx on public.patrol_personal_routes(owner_id,updated_at desc);
alter table public.patrol_personal_routes enable row level security;
revoke all on public.patrol_personal_routes from public,anon,authenticated;
grant select on public.patrol_personal_routes to authenticated;
drop policy if exists patrol_personal_routes_read on public.patrol_personal_routes;
create policy patrol_personal_routes_read on public.patrol_personal_routes for select to authenticated using (
 public.patrol_is_admin() or (
 owner_id=auth.uid() and exists (
  select 1 from public.patrol_profiles p where p.id=auth.uid() and p.enabled and p.role='member'
 )
 )
);
create or replace function public.patrol_personal_route_save(
 p_id uuid,p_revision integer,p_title text,p_enabled boolean,p_checkpoints jsonb
) returns public.patrol_personal_routes
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); cleaned jsonb; result public.patrol_personal_routes; title_ text;
begin
 if not exists(select 1 from public.patrol_profiles p where p.id=uid and p.enabled and p.role='member')
 then raise exception 'Akses anggota aktif diperlukan' using errcode='42501'; end if;
 title_:=btrim(coalesce(p_title,''));
 if char_length(title_) not between 1 and 150 or p_enabled is null then raise exception 'Butiran laluan tidak sah'; end if;
 cleaned:=public.patrol_validate(p_checkpoints);
 if jsonb_array_length(cleaned)=0 then raise exception 'Tambah checkpoint dahulu'; end if;
 if exists(select 1 from jsonb_array_elements(cleaned) v where (v->>'done')::boolean)
 then raise exception 'Laluan baharu tidak boleh mempunyai lawatan selesai'; end if;
 if p_id is null then
  insert into public.patrol_personal_routes(owner_id,title,enabled,checkpoints)
   values(uid,title_,p_enabled,cleaned) returning * into result;
 else
  update public.patrol_personal_routes set title=title_,enabled=p_enabled,
   checkpoints=cleaned,revision=revision+1,updated_at=now()
   where id=p_id and owner_id=uid and revision=p_revision returning * into result;
  if not found then raise exception 'Laluan tidak tersedia atau telah berubah. Muat semula sebelum menyimpan'; end if;
 end if;
 return result;
end $$;
create or replace function public.patrol_personal_route_delete(p_id uuid,p_revision integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if not exists(select 1 from public.patrol_profiles p where p.id=uid and p.enabled and p.role='member')
 then raise exception 'Akses anggota aktif diperlukan' using errcode='42501'; end if;
 delete from public.patrol_personal_routes where id=p_id and owner_id=uid and revision=p_revision;
 if not found then raise exception 'Laluan tidak tersedia atau telah berubah. Muat semula'; end if;
 return true;
end $$;
revoke all on function public.patrol_personal_route_save(uuid,integer,text,boolean,jsonb),public.patrol_personal_route_delete(uuid,integer) from public,anon,authenticated;
grant execute on function public.patrol_personal_route_save(uuid,integer,text,boolean,jsonb),public.patrol_personal_route_delete(uuid,integer) to authenticated;
commit;
-- Member-owned data is accessible to its owner and authorized admin only.
-- Mutations via RPC are restricted to the active member owning the route.
