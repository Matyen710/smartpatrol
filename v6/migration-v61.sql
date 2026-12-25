-- V6.1 migration. Run once in the existing Singapore project.
begin;
alter table public.patrol_profiles add column if not exists employee_no text check (employee_no is null or char_length(employee_no) between 1 and 40);
create unique index if not exists patrol_employee_no_unique on public.patrol_profiles(upper(employee_no)) where employee_no is not null;
create table if not exists public.patrol_account_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null,
 target_id uuid not null,
 action text not null check(action in ('CREATE_MEMBER','UPDATE_MEMBER','ENABLE_MEMBER','DISABLE_MEMBER')),
 created_at timestamptz not null default now()
);
alter table public.patrol_account_audit enable row level security;
revoke all on public.patrol_account_audit from public,anon,authenticated;
grant select on public.patrol_account_audit to authenticated;
drop policy if exists patrol_account_audit_admin on public.patrol_account_audit;
create policy patrol_account_audit_admin on public.patrol_account_audit for select to authenticated using(public.patrol_is_admin());
create or replace function public.patrol_admin_ready() returns boolean language sql stable security definer set search_path='' as $$
 select public.patrol_is_admin()
$$;
create or replace function public.patrol_admin_add_member(p_id uuid,p_full_name text,p_team text,p_employee_no text)
returns public.patrol_profiles language plpgsql security definer set search_path='' as $$
declare result public.patrol_profiles;
begin
 if not public.patrol_is_admin() then raise exception 'Akses admin diperlukan' using errcode='42501'; end if;
 if p_id is null or not exists(select 1 from auth.users where id=p_id) then raise exception 'Akaun Auth tidak ditemui'; end if;
 if coalesce(char_length(btrim(p_full_name)),0) not between 1 and 150 or coalesce(char_length(btrim(p_team)),0) not between 1 and 100 then raise exception 'Nama atau pasukan tidak sah'; end if;
 insert into public.patrol_profiles(id,full_name,team,role,enabled,employee_no)
 values(p_id,btrim(p_full_name),btrim(p_team),'member',true,nullif(upper(btrim(p_employee_no)),'')) returning * into result;
 insert into public.patrol_account_audit(actor_id,target_id,action) values(auth.uid(),p_id,'CREATE_MEMBER');
 return result;
end $$;
create or replace function public.patrol_admin_update_member(p_id uuid,p_full_name text,p_team text,p_employee_no text,p_enabled boolean)
returns public.patrol_profiles language plpgsql security definer set search_path='' as $$
declare old_row public.patrol_profiles; result public.patrol_profiles; audit_action text;
begin
 if not public.patrol_is_admin() then raise exception 'Akses admin diperlukan' using errcode='42501'; end if;
 if p_id=auth.uid() or p_enabled is null then raise exception 'Perubahan tidak dibenarkan'; end if;
 if coalesce(char_length(btrim(p_full_name)),0) not between 1 and 150 or coalesce(char_length(btrim(p_team)),0) not between 1 and 100 then raise exception 'Nama atau pasukan tidak sah'; end if;
 select * into old_row from public.patrol_profiles where id=p_id and role='member' for update;
 if not found then raise exception 'Akaun anggota tidak ditemui'; end if;
 update public.patrol_profiles set full_name=btrim(p_full_name),team=btrim(p_team),employee_no=nullif(upper(btrim(p_employee_no)),''),enabled=p_enabled where id=p_id and role='member' returning * into result;
 audit_action:=case when old_row.enabled and not p_enabled then 'DISABLE_MEMBER' when not old_row.enabled and p_enabled then 'ENABLE_MEMBER' else 'UPDATE_MEMBER' end;
 if not p_enabled then
   update public.patrol_sessions set status='ended',ended_at=now(),updated_at=now(),revision=revision+1 where user_id=p_id and status='active';
 end if;
 insert into public.patrol_account_audit(actor_id,target_id,action) values(auth.uid(),p_id,audit_action);
 return result;
end $$;
revoke all on function public.patrol_admin_ready(),public.patrol_admin_add_member(uuid,text,text,text),public.patrol_admin_update_member(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.patrol_admin_ready(),public.patrol_admin_add_member(uuid,text,text,text),public.patrol_admin_update_member(uuid,text,text,text,boolean) to authenticated;
commit;
