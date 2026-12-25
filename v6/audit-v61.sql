-- V6.1 audit: test actual RLS with a temporary foreign session, then rollback.
begin;
with dummy as (
 insert into public.patrol_sessions(user_id,team,status,ended_at)
 select id,'AUDIT TEMPORARY','ended',now() from public.patrol_profiles where role='admin' and enabled limit 1
 returning id
) select set_config('patrol.audit_session_id',id::text,true) from dummy;
select set_config('request.jwt.claims',jsonb_build_object('sub',id::text,'role','authenticated')::text,true)
from public.patrol_profiles where full_name='ANGGOTA UJIAN 01' and role='member' and enabled limit 1;
set local role authenticated;
select
 case when auth.uid() is not null and not public.patrol_is_admin() and count(*)=1 and count(*) filter(where p.id=auth.uid())=1 then 'LULUS' else 'GAGAL' end as "PROFIL SENDIRI",
 case when nullif(current_setting('patrol.audit_session_id',true),'') is not null and auth.uid() is not null and not exists(select 1 from public.patrol_sessions where id=current_setting('patrol.audit_session_id',true)::uuid) then 'LULUS' else 'GAGAL' end as "SESI SILANG TERSEKAT",
 case when not has_table_privilege('anon','public.patrol_profiles','SELECT') and not has_table_privilege('anon','public.patrol_sessions','SELECT') and not has_table_privilege('anon','public.patrol_account_audit','SELECT') then 'LULUS' else 'GAGAL' end as "AKSES ANON TERSEKAT",
 case when not has_table_privilege('authenticated','public.patrol_profiles','INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated','public.patrol_sessions','INSERT,UPDATE,DELETE') and not has_table_privilege('authenticated','public.patrol_account_audit','INSERT,UPDATE,DELETE') then 'LULUS' else 'GAGAL' end as "TULIS LANGSUNG TERSEKAT",
 case when not public.patrol_admin_ready() and not exists(select 1 from public.patrol_account_audit) then 'LULUS' else 'GAGAL' end as "AUDIT ADMIN TERSEKAT"
from public.patrol_profiles p;
rollback;
