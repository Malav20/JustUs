-- Closes public access to the tables JustUS no longer uses.
--
-- Run this once in the Supabase SQL editor, after every device has version 2. Until then the old
-- version still needs the tables. Nothing is deleted: the rows stay, but only the project itself
-- can read or change them. Playback sync, chat and the call don't use any tables.

do $$
declare
  p record;
begin
  for p in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('rooms', 'chat_messages', 'room_participants')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- With this on and no policies left, the public key can't reach the rows.
alter table if exists public.rooms enable row level security;
alter table if exists public.chat_messages enable row level security;
alter table if exists public.room_participants enable row level security;

-- Shows what is left. Expect rls_on = true and policies = 0 for each table.
select c.relname as table_name,
       c.relrowsecurity as rls_on,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('rooms', 'chat_messages', 'room_participants');
