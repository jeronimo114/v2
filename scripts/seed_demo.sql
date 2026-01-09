-- Demo seed data for payroll checklist
-- Assumes base tables already exist.

do $$
declare
  req1 uuid;
  req2 uuid;
  wave_id uuid;
  agent1 uuid;
  agent2 uuid;
  agent3 uuid;
  demo_date date := '2025-03-03';
begin
  insert into requisitions (campaign, role, salary, agents_count, start_date)
  values ('Bolt', 'Agente Bilingue', 2500000, 10, '2025-03-01')
  returning id into req1;

  insert into requisitions (campaign, role, salary, agents_count, start_date)
  values ('Claro', 'Agente Nivel 1', 2100000, 8, '2025-03-01')
  returning id into req2;

  insert into agents (name, id_number, email, requisition_id, lifecycle_status)
  values ('Laura Mejia', '1022334455', 'laura.mejia@demo.com', req1, 'selected')
  returning id into agent1;

  insert into agents (name, id_number, email, requisition_id, lifecycle_status)
  values ('David Rojas', '1099887766', 'david.rojas@demo.com', req1, 'selected')
  returning id into agent2;

  insert into agents (name, id_number, email, requisition_id, lifecycle_status)
  values ('Sofia Alvarez', '1001122334', 'sofia.alvarez@demo.com', req2, 'selected')
  returning id into agent3;

  insert into training_waves (
    campaign,
    wave_code,
    trainer,
    trainer_email,
    area_email,
    daily_hours,
    planned_hours_per_day,
    payroll_headcount,
    working_days_mask,
    include_holidays,
    full_day_hours_threshold,
    salary_reference_source,
    start_date,
    end_date,
    status
  ) values (
    'Bolt',
    'WAVE-2025-DEMO',
    'Ana Torres',
    'ana.torres@demo.com',
    'formacion@demo.com',
    8,
    8,
    12,
    63,
    false,
    8,
    '{"monthly_salary":2200000,"hourly_rate":0,"currency":"COP"}',
    '2025-03-03',
    '2025-03-07',
    'en curso'
  ) returning id into wave_id;

  insert into training_wave_requisitions (wave_id, requisition_id)
  values (wave_id, req1), (wave_id, req2);

  insert into training_participants (wave_id, agent_id, status)
  values
    (wave_id, agent1, 'active'),
    (wave_id, agent2, 'active'),
    (wave_id, agent3, 'active');

  insert into surcharge_rules (wave_id, type, label, multiplier_or_percent, applies_to, active)
  values
    (wave_id, 'SUNDAY', 'Recargo Dominical', 75, 'HOURS', true),
    (wave_id, 'HOLIDAY', 'Recargo Festivo', 100, 'HOURS', true);

  insert into wave_day_logs (
    wave_id,
    date,
    is_holiday,
    is_sunday,
    planned_hours,
    hours_worked,
    absence_hours,
    notes,
    quiz_enabled,
    quiz_score
  ) values
    (wave_id, demo_date, false, false, 8, 8, 0, 'Inicio de entrenamiento', true, 92),
    (wave_id, demo_date + 1, false, false, 8, 7, 1, 'Salida anticipada', false, null),
    (wave_id, demo_date + 2, false, false, 8, 8, 0, 'Dia normal', true, 88),
    (wave_id, demo_date + 3, false, false, 8, 6, 2, 'Ausencia parcial', false, null),
    (wave_id, demo_date + 4, false, false, 8, 8, 0, 'Cierre de semana', true, 95);

  insert into payroll_snapshots (wave_id, snapshot_type, total_amount, breakdown_json)
  values
    (wave_id, 'PROJECTED', 0, '{"demo":true}'),
    (wave_id, 'ACTUAL', 0, '{"demo":true}');

  insert into email_logs (
    wave_id,
    event_type,
    recipients_json,
    subject,
    status,
    html_body
  ) values (
    wave_id,
    'DAILY_REPORT',
    '["ana.torres@demo.com","formacion@demo.com"]'::jsonb,
    '[Reporte Diario] Wave WAVE-2025-DEMO - 2025-03-03',
    'SENT',
    '<p>Demo: Reporte diario generado para la wave WAVE-2025-DEMO.</p>'
  );
end $$;
