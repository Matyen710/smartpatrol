-- V6.2: permanent deletion for DISABLED members WITHOUT patrol history only.
-- Existing sessions, members, and configuration are not deleted by this migration.
begin;
alter table public.patrol_account_audit drop constraint if exists patrol_account_audit_action_check;
alter table public.patrol_account_audit add constraint patrol_account_audit_action_check
 check (action in ('CREATE_MEMBER','UPDATE_MEMBER','ENABLE_MEMBER','DISABLE_MEMBER','DELETE_MEMBER'));
create or replace function public.patrol_admin_delete_ready() returns boolean
language sql stable security definer set search_path='' as $$
 select public.patrol_is_admin()
$$;
create or replace function public.patrol_admin_delete_member(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare target public.patrol_profiles; actor uuid:=auth.uid();
begin
 if actor is null or not public.patrol_is_admin() then
   raise exception 'Akses admin diperlukan' using errcode='42501';
 end if;
 if p_id is null or p_id=actor then raise exception 'Akaun ini tidak boleh dipadam'; end if;
 -- Lock profile to serialize deletion with admin enable/update. No member or admin can bypass these checks.
 select * into target from public.patrol_profiles where id=p_id for update;
 if not found or target.role<>'member' then raise exception 'Akaun anggota tidak ditemui'; end if;
 if target.enabled then raise exception 'Nyahaktifkan akses dan simpan dahulu'; end if;
 if exists(select 1 from public.patrol_sessions where user_id=p_id) then
   raise exception 'Akaun mempunyai rekod rondaan. Kekalkan status nyahaktif untuk melindungi rekod.';
 end if;
 -- Existing FK from sessions -> profiles prevents deletion if a concurrent session exists.
 -- Auth user deletion cascades to profile; history and prior account audit are not deleted.
 delete from auth.users where id=p_id;
 if not found then raise exception 'Akaun Auth tidak ditemui'; end if;
 insert into public.patrol_account_audit(actor_id,target_id,action) values(actor,p_id,'DELETE_MEMBER');
 return true;
end $$;
revoke all on function public.patrol_admin_delete_ready(),public.patrol_admin_delete_member(uuid) from public,anon,authenticated;
grant execute on function public.patrol_admin_delete_ready(),public.patrol_admin_delete_member(uuid) to authenticated;
commit;
