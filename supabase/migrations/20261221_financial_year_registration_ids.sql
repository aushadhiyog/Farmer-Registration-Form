-- Replace calendar-year/block-based IDs for future registrations with a shared
-- financial-year sequence. Existing issued IDs and intake rows are not rewritten.
create table if not exists public.agri_registration_financial_year_counters (
  financial_year text primary key check (financial_year ~ '^[0-9]{2}-[0-9]{2}$'),
  last_counter bigint not null default 0 check (last_counter >= 0),
  updated_at timestamptz not null default now()
);

alter table public.agri_registration_financial_year_counters enable row level security;
revoke all on table public.agri_registration_financial_year_counters from public, anon, authenticated;
grant all on table public.agri_registration_financial_year_counters to service_role;

-- Continue the already-running sequence for the current Indian financial year.
-- The current max is 0015, so the next newly issued ID will use 0016.
do $seed$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_year integer;
  v_fy_start date;
  v_fy_end date;
  v_financial_year text;
  v_intake_max bigint := 0;
  v_legacy_max bigint := 0;
  v_start timestamptz;
  v_end timestamptz;
begin
  v_year := extract(year from v_today)::integer;
  if extract(month from v_today) >= 4 then
    v_fy_start := make_date(v_year, 4, 1);
  else
    v_fy_start := make_date(v_year - 1, 4, 1);
  end if;
  v_fy_end := (v_fy_start + interval '1 year')::date;
  v_financial_year := to_char(v_fy_start, 'YY') || '-' || to_char(v_fy_end, 'YY');
  v_start := v_fy_start::timestamp at time zone 'Asia/Kolkata';
  v_end := v_fy_end::timestamp at time zone 'Asia/Kolkata';

  select coalesce(max(counter), 0)
    into v_intake_max
    from public.agri_registration_intakes
    where created_at >= v_start and created_at < v_end;

  if to_regclass('public.farmer_registrations') is not null then
    execute 'select coalesce(max(counter), 0) from public.farmer_registrations where created_at >= $1 and created_at < $2'
      into v_legacy_max using v_start, v_end;
  end if;

  insert into public.agri_registration_financial_year_counters (financial_year, last_counter)
  values (v_financial_year, greatest(v_intake_max, v_legacy_max))
  on conflict (financial_year) do update
    set last_counter = greatest(public.agri_registration_financial_year_counters.last_counter, excluded.last_counter),
        updated_at = now();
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
  v_fy_start date;
  v_fy_end date;
  v_financial_year text;
  v_counter bigint;
  v_form_code text;
  v_name_code text;
  v_registration_id text;
  v_saved_payload jsonb;
begin
  if p_request_key is null then
    raise exception 'A request key is required';
  end if;
  if p_source is null or p_source not in ('farmer', 'collector') then
    raise exception 'Unsupported registration form';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Registration payload must be a JSON object';
  end if;

  -- Hide the server-generated name code from saved form data and returned payloads.
  v_saved_payload := p_payload - '__registration_name_code';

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

  v_name_code := nullif(upper(btrim(p_payload ->> '__registration_name_code')), '');
  -- Compatibility fallback for an in-flight older Edge Function version.
  if v_name_code is null then
    v_name_code := upper(left(regexp_replace(coalesce(p_payload ->> 'fullName', ''), '[^[:alpha:]]', '', 'g'), 5));
  end if;
  if v_name_code is null or v_name_code = '' or position('/' in v_name_code) > 0 then
    raise exception 'The applicant name must contain letters';
  end if;

  v_year := extract(year from (now() at time zone 'Asia/Kolkata'))::integer;
  if extract(month from (now() at time zone 'Asia/Kolkata')) >= 4 then
    v_fy_start := make_date(v_year, 4, 1);
  else
    v_fy_start := make_date(v_year - 1, 4, 1);
  end if;
  v_fy_end := (v_fy_start + interval '1 year')::date;
  v_financial_year := to_char(v_fy_start, 'YY') || '-' || to_char(v_fy_end, 'YY');
  v_form_code := case p_source when 'farmer' then 'FR' else 'CR' end;

  -- One atomic sequence shared by both forms within each financial year.
  insert into public.agri_registration_financial_year_counters (financial_year, last_counter)
    values (v_financial_year, 1)
    on conflict (financial_year) do update
      set last_counter = public.agri_registration_financial_year_counters.last_counter + 1,
          updated_at = now()
    returning last_counter into v_counter;

  v_registration_id := 'VA/' || v_form_code || '/' || v_name_code || '/' || v_financial_year || '/' || lpad(v_counter::text, 4, '0');
  insert into public.agri_registration_intakes (
    request_key, source, registration_id, calendar_year, counter, payload
  ) values (
    p_request_key, p_source, v_registration_id, v_year, v_counter, v_saved_payload
  );

  return query select v_registration_id, v_saved_payload, false;
end;
$function$;

revoke all on function public.register_agri_registration(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.register_agri_registration(uuid, text, jsonb) to service_role;
