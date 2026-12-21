-- The registration workflow now writes through the protected intake tables and
-- no longer accesses this legacy ID ledger from the public browser client.
alter table public.farmer_registrations enable row level security;
revoke all on table public.farmer_registrations from public, anon, authenticated;
