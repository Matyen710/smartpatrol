-- V6.2 r4: read registered email addresses only for enabled admins.
-- No copies of email addresses in public tables; no changes to existing users.
begin;
create or replace function public.patrol_admin_member_emails(p_ids uuid[])
returns table(id uuid,email text)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.patrol_is_admin() then
   raise exception 'Akses admin diperlukan' using errcode='42501';
 end if;
 if p_ids is null or cardinality(p_ids) > 500 then
   raise exception 'Senarai akaun tidak sah; had 500 akaun';
 end if;
 return query
   select p.id, u.email::text
   from public.patrol_profiles p
   join auth.users u on u.id=p.id
   where p.id=any(p_ids);
end $$;
revoke all on function public.patrol_admin_member_emails(uuid[]) from public,anon,authenticated;
grant execute on function public.patrol_admin_member_emails(uuid[]) to authenticated;
commit;
