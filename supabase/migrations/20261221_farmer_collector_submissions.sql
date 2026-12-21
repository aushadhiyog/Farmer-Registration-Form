create table if not exists public.agri_registration_counters (
  calendar_year integer primary key,
  last_counter bigint not null default 0 check (last_counter >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.agri_registration_intakes (
  id bigint generated always as identity primary key,
  request_key uuid not null unique,
  source text not null check (source in ('farmer', 'collector')),
  registration_id text not null unique,
  calendar_year integer not null,
  counter bigint not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now()
);

create index if not exists agri_registration_intakes_source_created_idx
  on public.agri_registration_intakes (source, created_at desc);

alter table public.agri_registration_counters enable row level security;
alter table public.agri_registration_intakes enable row level security;
revoke all on table public.agri_registration_counters from public, anon, authenticated;
revoke all on table public.agri_registration_intakes from public, anon, authenticated;
grant all on table public.agri_registration_counters to service_role;
grant all on table public.agri_registration_intakes to service_role;

-- Seed the new counter from the existing ID ledger so the next generated number
-- continues after previously issued Farmer/Collector IDs without altering old rows.
do $seed$
begin
  if to_regclass('public.farmer_registrations') is not null then
    execute $sql$
      insert into public.agri_registration_counters (calendar_year, last_counter)
      select year, greatest(coalesce(max(counter), 0), 0)
      from public.farmer_registrations
      group by year
      on conflict (calendar_year) do update
        set last_counter = greatest(public.agri_registration_counters.last_counter, excluded.last_counter),
            updated_at = now()
    $sql$;
  end if;
end;
$seed$;

create or replace function public.register_agri_registration(
  p_request_key uuid,
  p_source text,
  p_payload jsonb
)
returns table (registration_id text, payload jsonb, already_registered boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_existing_source text;
  v_existing_id text;
  v_existing_payload jsonb;
  v_year integer;
  v_counter bigint;
  v_block text;
  v_registration_id text;
begin
  if p_request_key is null then
    raise exception 'A request key is required';
  end if;
  if p_source not in ('farmer', 'collector') then
    raise exception 'Unsupported registration form';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Registration payload must be a JSON object';
  end if;

  -- Serialize retries using the same idempotency key.
  perform pg_advisory_xact_lock(hashtextextended(p_request_key::text, 0));
  select i.source, i.registration_id, i.payload
    into v_existing_source, v_existing_id, v_existing_payload
    from public.agri_registration_intakes as i
    where i.request_key = p_request_key;
  if found then
    if v_existing_source <> p_source then
      raise exception 'Request key belongs to a different registration form';
    end if;
    return query select v_existing_id, v_existing_payload, true;
    return;
  end if;

  v_year := extract(year from (now() at time zone 'Asia/Kolkata'))::integer;
  v_block := upper(trim(coalesce(p_payload ->> 'block', 'UNKNOWN')));
  v_block := replace(replace(replace(v_block, '/', '-'), chr(92), '-'), chr(10), ' ');
  v_block := replace(v_block, chr(13), ' ');
  v_block := left(trim(v_block), 80);
  if v_block = '' then v_block := 'UNKNOWN'; end if;

  insert into public.agri_registration_counters (calendar_year, last_counter)
    values (v_year, 1)
    on conflict (calendar_year) do update
      set last_counter = public.agri_registration_counters.last_counter + 1,
          updated_at = now()
    returning last_counter into v_counter;

  v_registration_id := 'AUS/' || v_block || '/' || v_year::text || '/' || lpad(v_counter::text, 4, '0');
  insert into public.agri_registration_intakes (
    request_key, source, registration_id, calendar_year, counter, payload
  ) values (
    p_request_key, p_source, v_registration_id, v_year, v_counter, p_payload
  );

  return query select v_registration_id, p_payload, false;
end;
$function$;

revoke all on function public.register_agri_registration(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.register_agri_registration(uuid, text, jsonb) to service_role;
