-- V6.2 r5: stop patrols and remove member login while preserving historical snapshots.
-- Migration does not stop or delete existing accounts/sessions by itself.
begin;
alter table public.patrol_profiles add column if not exists archived_at timestamptz;
alter table public.patrol_profiles add column if not exists auth_user_id uuid;
update public.patrol_profiles set auth_user_id=id where archived_at is null and auth_user_id is null;
-- Replace the original cascading FK with an explicit Auth link.
-- Historical profile rows keep their original IDs, so all session FKs remain intact.
alter table public.patrol_profiles drop constraint if exists patrol_profiles_auth_user_id_fkey;
alter table public.patrol_profiles add constraint patrol_profiles_auth_user_id_fkey
 foreign key(auth_user_id) references auth.users(id) on delete restrict;
alter table public.patrol_profiles drop constraint if exists patrol_profiles_id_fkey;
alter table public.patrol_profiles drop constraint if exists patrol_profiles_archive_state;
alter table public.patrol_profiles add constraint patrol_profiles_archive_state check (
 (archived_at is null and auth_user_id is not null and auth_user_id=id)
 or (archived_at is not null and auth_user_id is null and enabled=false and role='member')
);
create or replace function public.patrol_bind_auth_user() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.archived_at is not null then raise exception 'Profil baharu tidak boleh diarkibkan'; end if;
 new.auth_user_id:=new.id;
 return new;
end $$;
drop trigger if exists patrol_bind_auth_user_before_insert on public.patrol_profiles;
create trigger patrol_bind_auth_user_before_insert before insert on public.patrol_profiles
 for each row execute function public.patrol_bind_auth_user();
alter table public.patrol_sessions add column if not exists ended_by_admin boolean not null default false;
alter table public.patrol_account_audit drop constraint if exists patrol_account_audit_action_check;
alter table public.patrol_account_audit add constraint patrol_account_audit_action_check
 check (action in ('CREATE_MEMBER','UPDATE_MEMBER','ENABLE_MEMBER','DISABLE_MEMBER','DELETE_MEMBER','STOP_PATROL'));
create or replace function public.patrol_start(p_checkpoints jsonb) returns public.patrol_sessions
language plpgsql security definer set search_path='' as $$
declare profile public.patrol_profiles; run public.patrol_sessions; cleaned jsonb;
begin
 select * into profile from public.patrol_profiles where id=auth.uid() and enabled and role='member' for update;
 if not found then raise exception 'Akses anggota diperlukan'; end if;
 cleaned:=public.patrol_validate(p_checkpoints);
 if jsonb_array_length(cleaned)=0 then raise exception 'Import checkpoint dahulu'; end if;
 if exists(select 1 from jsonb_array_elements(cleaned) v where (v->>'done')::boolean) then raise exception 'Sesi baru mesti belum dilawati'; end if;
 insert into public.patrol_sessions(user_id,team,checkpoints) values(profile.id,profile.team,cleaned) returning * into run;
 return run;
end $$;
create or replace function public.patrol_admin_update_member(p_id uuid,p_full_name text,p_team text,p_employee_no text,p_enabled boolean)
returns public.patrol_profiles language plpgsql security definer set search_path='' as $$
declare old_row public.patrol_profiles; result public.patrol_profiles; audit_action text;
begin
 if not public.patrol_is_admin() then raise exception 'Akses admin diperlukan' using errcode='42501'; end if;
 if p_id=auth.uid() or p_enabled is null then raise exception 'Perubahan tidak dibenarkan'; end if;
 if coalesce(char_length(btrim(p_full_name)),0) not between 1 and 150 or coalesce(char_length(btrim(p_team)),0) not between 1 and 100 then raise exception 'Nama atau pasukan tidak sah'; end if;
 select * into old_row from public.patrol_profiles where id=p_id and role='member' and archived_at is null for update;
 if not found then raise exception 'Akaun anggota tidak ditemui'; end if;
 update public.patrol_profiles set full_name=btrim(p_full_name),team=btrim(p_team),employee_no=nullif(upper(btrim(p_employee_no)),''),enabled=p_enabled where id=p_id and role='member' returning * into result;
 audit_action:=case when old_row.enabled and not p_enabled then 'DISABLE_MEMBER' when not old_row.enabled and p_enabled then 'ENABLE_MEMBER' else 'UPDATE_MEMBER' end;
 if not p_enabled then
   update public.patrol_sessions set status='ended',ended_at=now(),updated_at=now(),revision=revision+1,ended_by_admin=true where user_id=p_id and status='active';
 end if;
 insert into public.patrol_account_audit(actor_id,target_id,action) values(auth.uid(),p_id,audit_action);
 return result;
end $$;
create or replace function public.patrol_admin_archive_ready() returns boolean
language sql stable security definer set search_path='' as $$ select public.patrol_is_admin() $$;
create or replace function public.patrol_admin_stop_member(p_id uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare target public.patrol_profiles; stopped integer;
begin
 if auth.uid() is null or not public.patrol_is_admin() then raise exception 'Akses admin diperlukan' using errcode='42501'; end if;
 select * into target from public.patrol_profiles where id=p_id and role='member' and archived_at is null for update;
 if not found then raise exception 'Akaun anggota tidak ditemui'; end if;
 update public.patrol_sessions set status='ended',ended_at=now(),updated_at=now(),revision=revision+1,ended_by_admin=true where user_id=p_id and status='active';
 get diagnostics stopped=row_count;
 if stopped>0 then insert into public.patrol_account_audit(actor_id,target_id,action) values(auth.uid(),p_id,'STOP_PATROL'); end if;
 return stopped;
end $$;
create or replace function public.patrol_admin_delete_member(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare target public.patrol_profiles; actor uuid:=auth.uid(); stopped integer;
begin
 if actor is null or not public.patrol_is_admin() then raise exception 'Akses admin diperlukan' using errcode='42501'; end if;
 if p_id is null or p_id=actor then raise exception 'Akaun ini tidak boleh dipadam'; end if;
 select * into target from public.patrol_profiles where id=p_id and archived_at is null for update;
 if not found or target.role<>'member' then raise exception 'Akaun anggota tidak ditemui'; end if;
 if target.enabled then raise exception 'Nyahaktifkan akses dan simpan dahulu'; end if;
 update public.patrol_sessions set status='ended',ended_at=now(),updated_at=now(),revision=revision+1,ended_by_admin=true where user_id=p_id and status='active';
 get diagnostics stopped=row_count;
 if stopped>0 then insert into public.patrol_account_audit(actor_id,target_id,action) values(actor,p_id,'STOP_PATROL'); end if;
 if exists(select 1 from public.patrol_sessions where user_id=p_id) then
   -- Retain only historical identity required for the reports. Release employee number.
   update public.patrol_profiles set archived_at=now(),auth_user_id=null,enabled=false,employee_no=null,last_seen=null where id=p_id;
 else
   delete from public.patrol_profiles where id=p_id;
 end if;
 delete from auth.users where id=target.auth_user_id;
 if not found then raise exception 'Akaun Auth tidak ditemui'; end if;
 insert into public.patrol_account_audit(actor_id,target_id,action) values(actor,p_id,'DELETE_MEMBER');
 return true;
end $$;
revoke all on function public.patrol_bind_auth_user(),public.patrol_admin_archive_ready(),public.patrol_admin_stop_member(uuid),public.patrol_admin_delete_member(uuid) from public,anon,authenticated;
grant execute on function public.patrol_admin_archive_ready(),public.patrol_admin_stop_member(uuid),public.patrol_admin_delete_member(uuid) to authenticated;
commit;
