-- Run once in a NEW Supabase project SQL editor. No seed records or default credentials.
begin;
create table public.patrol_profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null check(char_length(full_name) between 1 and 150),
 team text not null check(char_length(team) between 1 and 100),
 role text not null default 'member' check(role in ('admin','member')),
 enabled boolean not null default true,
 last_seen timestamptz
);
create table public.patrol_sessions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.patrol_profiles(id),
 team text not null,
 status text not null default 'active' check(status in ('active','ended')),
 started_at timestamptz not null default now(),
 ended_at timestamptz,
 updated_at timestamptz not null default now(),
 revision integer not null default 0,
 checkpoints jsonb not null default '[]'::jsonb
);
create unique index patrol_one_active on public.patrol_sessions(user_id) where status='active';
create index patrol_sessions_recent on public.patrol_sessions(started_at desc,id desc);
alter table public.patrol_profiles enable row level security;
alter table public.patrol_sessions enable row level security;
create function public.patrol_is_admin() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.patrol_profiles where id=auth.uid() and enabled and role='admin')
$$;
create function public.patrol_enabled() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.patrol_profiles where id=auth.uid() and enabled)
$$;
create policy profile_read on public.patrol_profiles for select to authenticated
 using ((id=auth.uid() and enabled) or public.patrol_is_admin());
create policy session_read on public.patrol_sessions for select to authenticated
 using (public.patrol_is_admin() or (user_id=auth.uid() and public.patrol_enabled()));
revoke all on public.patrol_profiles, public.patrol_sessions from anon, authenticated;
grant select on public.patrol_profiles, public.patrol_sessions to authenticated;
-- Validate and canonicalize snapshots, reject malformed or excessively large requests.
create function public.patrol_validate(p jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare v jsonb; result jsonb:='[]'::jsonb; ids text[]:='{}'; identifier text; done boolean; visited timestamptz;
begin
 if p is null or jsonb_typeof(p)<>'array' or octet_length(p::text)>500000 then raise exception 'Senarai tidak sah'; end if;
 if jsonb_array_length(p)>500 then raise exception 'Had 500 checkpoint'; end if;
 for v in select value from jsonb_array_elements(p) loop
  identifier:=v->>'id';
  if jsonb_typeof(v) is distinct from 'object' or identifier is null or char_length(identifier) not between 1 and 100 or identifier=any(ids)
  or coalesce(char_length(btrim(v->>'name')),0) not between 1 and 200
  or jsonb_typeof(v->'lat') is distinct from 'number' or jsonb_typeof(v->'lon') is distinct from 'number'
  or (v->>'lat')::numeric not between -90 and 90 or (v->>'lon')::numeric not between -180 and 180
  or jsonb_typeof(v->'done') is distinct from 'boolean' then raise exception 'Checkpoint tidak sah'; end if;
  ids:=array_append(ids,identifier); done:=(v->>'done')::boolean; visited:=null;
  if done then
   if v->>'visited' is null or coalesce(v->>'method','') not in ('GPS','MANUAL') then raise exception 'Rekod lawatan tidak sah'; end if;
   visited:=(v->>'visited')::timestamptz;
  end if;
  result:=result||jsonb_build_array(jsonb_build_object('id',identifier,'name',btrim(v->>'name'),'lat',v->'lat','lon',v->'lon','done',done,'visited',visited,'method',case when done then v->>'method' else null end));
 end loop;
 return result;
end $$;
create function public.patrol_heartbeat() returns void
language plpgsql security definer set search_path='' as $$
begin
 update public.patrol_profiles set last_seen=now() where id=auth.uid() and enabled;
 if not found then raise exception 'Akses tidak dibenarkan'; end if;
end $$;
create function public.patrol_start(p_checkpoints jsonb) returns public.patrol_sessions
language plpgsql security definer set search_path='' as $$
declare profile public.patrol_profiles; run public.patrol_sessions; cleaned jsonb;
begin
 select * into profile from public.patrol_profiles where id=auth.uid() and enabled and role='member';
 if not found then raise exception 'Akses anggota diperlukan'; end if;
 cleaned:=public.patrol_validate(p_checkpoints);
 if jsonb_array_length(cleaned)=0 then raise exception 'Import checkpoint dahulu'; end if;
 if exists(select 1 from jsonb_array_elements(cleaned) v where (v->>'done')::boolean) then raise exception 'Sesi baru mesti belum dilawati'; end if;
 insert into public.patrol_sessions(user_id,team,checkpoints) values(profile.id,profile.team,cleaned) returning * into run;
 return run;
end $$;
create function public.patrol_sync(p_id uuid,p_revision integer,p_checkpoints jsonb,p_end boolean default false) returns public.patrol_sessions
language plpgsql security definer set search_path='' as $$
declare run public.patrol_sessions; cleaned jsonb;
begin
 if not exists(select 1 from public.patrol_profiles where id=auth.uid() and enabled and role='member') then raise exception 'Akses anggota diperlukan'; end if;
 cleaned:=public.patrol_validate(p_checkpoints);
 update public.patrol_sessions set checkpoints=cleaned,revision=revision+1,updated_at=now(),
 status=case when p_end then 'ended' else 'active' end,ended_at=case when p_end then now() else null end
 where id=p_id and user_id=auth.uid() and status='active' and revision=p_revision returning * into run;
 if not found then raise exception 'Sesi berubah atau sudah tamat. Muat semula rekod'; end if;
 return run;
end $$;
revoke all on function public.patrol_is_admin(),public.patrol_enabled(),public.patrol_validate(jsonb),public.patrol_heartbeat(),public.patrol_start(jsonb),public.patrol_sync(uuid,integer,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.patrol_is_admin(),public.patrol_enabled(),public.patrol_heartbeat(),public.patrol_start(jsonb),public.patrol_sync(uuid,integer,jsonb,boolean) to authenticated;
commit;
-- Provision each account manually AFTER creating it in Authentication > Users.
-- Replace placeholders with the real Auth user UUID, name, assigned team and role.
-- INSERT INTO public.patrol_profiles(id,full_name,team,role)
-- VALUES ('UUID-DARI-AUTH-USERS','NAMA ANGGOTA','TEAM 1','member');
-- For the trusted administrator use role 'admin'. Never grant admin to regular members.
