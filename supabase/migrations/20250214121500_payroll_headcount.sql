-- Adds headcount multiplier for payroll totals
alter table training_waves
  add column if not exists payroll_headcount integer default 1;

update training_waves
set payroll_headcount = coalesce(payroll_headcount, 1)
where payroll_headcount is null;
