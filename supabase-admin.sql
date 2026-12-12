-- ============================================================
--  FindIT admin access
-- ============================================================
--
--  Run supabase-database.sql FIRST. It creates the admin_users
--  table and the is_admin() helper used by this file.
--
--  THEN, in Supabase:
--    1. Authentication -> Users -> Add user
--       Create an email + password for the admin.
--    2. Replace admin@example.com below with that email.
--    3. SQL Editor -> New query -> paste -> Run.
--
--  You can now sign in from the Admin button at the bottom of
--  the FindIT sidebar.
--
--  Safe to run more than once.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Grant admin access to an existing login
-- ------------------------------------------------------------

insert into public.admin_users (user_id)
select id
from auth.users
where email = 'rujulkumar18@gmail.com'
on conflict do nothing;

-- ------------------------------------------------------------
-- 2. Check who is an admin
-- ------------------------------------------------------------

select
  u.email,
  a.user_id
from public.admin_users a
join auth.users u on u.id = a.user_id
order by u.email;

-- ------------------------------------------------------------
-- 3. Remove admin access (optional)
-- ------------------------------------------------------------
-- Uncomment and replace the email to revoke access:
--
-- delete from public.admin_users
-- where user_id = (
--   select id from auth.users where email = 'admin@example.com'
-- );
