-- Payroll projection + daily checklist + email logs
create extension if not exists "pgcrypto";

alter table training_waves
  add column if not exists planned_hours_per_day numeric;

alter table training_waves
  add column if not exists working_days_mask integer default 63;

alter table training_waves
  add column if not exists include_holidays boolean default false;

alter table training_waves
  add column if not exists full_day_hours_threshold numeric default 8;

alter table training_waves
  add column if not exists salary_reference_source jsonb;

update training_waves
set planned_hours_per_day = coalesce(planned_hours_per_day, daily_hours)
where planned_hours_per_day is null;

update training_waves
set working_days_mask = coalesce(working_days_mask, 63)
where working_days_mask is null;

alter table training_waves
  alter column planned_hours_per_day set default 8;

create table if not exists wave_day_logs (
  id uuid primary key default gen_random_uuid(),
  wave_id uuid not null references training_waves(id) on delete cascade,
  date date not null,
  is_holiday boolean not null default false,
  is_sunday boolean not null default false,
  planned_hours numeric not null default 0,
  hours_worked numeric not null default 0,
  absence_hours numeric not null default 0,
  notes text,
  quiz_enabled boolean not null default false,
  quiz_score numeric,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  payable_hours numeric not null default 0,
  base_amount numeric not null default 0,
  surcharge_amount numeric not null default 0,
  total_amount numeric not null default 0,
  calculation_json jsonb,
  constraint wave_day_logs_unique unique (wave_id, date)
);

create index if not exists wave_day_logs_wave_id_idx on wave_day_logs (wave_id);
create index if not exists wave_day_logs_date_idx on wave_day_logs (date);

create table if not exists surcharge_rules (
  id uuid primary key default gen_random_uuid(),
  wave_id uuid not null references training_waves(id) on delete cascade,
  type text not null check (type in ('HOLIDAY', 'SUNDAY', 'CUSTOM')),
  label text,
  multiplier_or_percent numeric not null,
  applies_to text not null check (applies_to in ('HOURS', 'DAY')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists surcharge_rules_wave_id_idx on surcharge_rules (wave_id);

create table if not exists payroll_snapshots (
  id uuid primary key default gen_random_uuid(),
  wave_id uuid not null references training_waves(id) on delete cascade,
  snapshot_type text not null check (snapshot_type in ('PROJECTED', 'ACTUAL')),
  computed_at timestamptz not null default now(),
  total_amount numeric not null default 0,
  breakdown_json jsonb
);

create unique index if not exists payroll_snapshots_wave_type_idx on payroll_snapshots (wave_id, snapshot_type);

create table if not exists email_logs (
  id uuid primary key default gen_random_uuid(),
  wave_id uuid not null references training_waves(id) on delete cascade,
  event_type text not null check (event_type in ('DAILY_REPORT', 'WAVE_CREATED', 'CUSTOM')),
  recipients_json jsonb not null default '[]'::jsonb,
  subject text not null,
  status text not null check (status in ('QUEUED', 'SENT', 'FAILED')),
  html_body text,
  pdf_base64 text,
  provider_response jsonb,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists email_logs_wave_id_idx on email_logs (wave_id);
create index if not exists email_logs_created_at_idx on email_logs (created_at desc);
