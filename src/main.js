import './style.css'
import { supabase } from './supabase'
import * as api from './api'
import { computeDayPayroll, computePayrollTotals, getHourlyRate } from './payroll'
import { isColombiaHoliday } from './holidays'

// --- State Management ---
const state = {
  requisitions: [],
  agents: [], // candidates
  training: {
    waves: [],
    participants: [],
    currentWaveId: null,
    currentDate: new Date().toISOString().split('T')[0],
    dayLogs: [],
    surchargeRules: [],
    payroll: { projected: null, actual: null },
    outbox: [],
    campaignFilter: 'Todas'
  },
  currentView: 'requisitions',
  loading: false
}

const WORKING_DAYS = [
  { label: 'Lun', bit: 1, index: 0 },
  { label: 'Mar', bit: 2, index: 1 },
  { label: 'Mie', bit: 4, index: 2 },
  { label: 'Jue', bit: 8, index: 3 },
  { label: 'Vie', bit: 16, index: 4 },
  { label: 'Sab', bit: 32, index: 5 },
  { label: 'Dom', bit: 64, index: 6 }
];

const DEFAULT_WORKING_MASK = 63;

const formatCurrency = (value) => {
  const amount = Number(value) || 0;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(amount);
};

const toNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const buildWorkingDaysMask = (checkedInputs) => {
  return checkedInputs.reduce((acc, input) => acc + Number(input.value), 0);
};

const formatDateIso = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getDayMaskForDate = (date) => {
  const day = date.getDay();
  return day === 0 ? 64 : 1 << (day - 1);
};

const getDayLabel = (dateStr) => {
  const date = new Date(`${dateStr}T00:00:00`);
  return new Intl.DateTimeFormat('es-CO', { weekday: 'short' }).format(date);
};

// --- Router ---
const contentContainer = document.getElementById('content-container');
const viewTitle = document.getElementById('view-title');
const navItems = document.querySelectorAll('.nav-item');

const navigate = (view) => {
  state.currentView = view;
  navItems.forEach(item => {
    item.classList.toggle('active', item.dataset.view === view);
  });

  // Update UI title mapping
  const titles = {
    'requisitions': 'Requisiciones',
    'training-waves': 'Waves / Grupos de Formación',
    'training-participants': 'Asignación de Participantes',
    'training-daily': 'Checklist Diario & Nómina',
    'training-closure': 'Cierre y Resultados',
    'training-consolidated': 'Consolidado de Formación',
    'training-outbox': 'Centro de Envíos (Demo)'
  };

  viewTitle.textContent = titles[view] || 'BPO Services';
  renderView(view);
};

// --- View Router ---
const renderView = (view) => {
  contentContainer.innerHTML = '';
  switch (view) {
    case 'requisitions': renderRequisitionsView(); break;
    case 'training-waves': renderWavesView(); break;
    case 'training-participants': renderParticipantsView(); break;
    case 'training-daily': renderDailyView(); break;
    case 'training-closure': renderClosureView(); break;
    case 'training-consolidated': renderConsolidatedView(); break;
    case 'training-outbox': renderOutboxView(); break;
    default: renderRequisitionsView();
  }
};

// --- Global Data Fetching ---
const fetchData = async () => {
  state.loading = true;
  try {
    const [reqs, waves, ags] = await Promise.all([
      supabase.from('requisitions').select('*').order('created_at', { ascending: false }),
      api.getWaves(),
      supabase.from('agents').select('*').order('created_at', { ascending: false })
    ]);
    state.requisitions = reqs.data || [];
    state.training.waves = waves || [];
    state.agents = ags.data || [];
  } catch (error) {
    console.error('Error fetching baseline data:', error);
  } finally {
    state.loading = false;
    renderView(state.currentView);
  }
}

// --- 1. REQUISITIONS VIEW ---
const renderRequisitionsView = () => {
  contentContainer.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Requisiciones Activas</span>
        <span class="kpi-value">${state.requisitions.length}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Cupos Totales</span>
        <span class="kpi-value">${state.requisitions.reduce((acc, r) => acc + (r.agents_count || 0), 0)}</span>
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h2 style="margin-bottom: 1.5rem">Nueva Requisición</h2>
        <form id="requisition-form">
          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Campaña</label>
              <input type="text" id="req-campaign" class="form-control" placeholder="Ej: Bolt, Claro" required>
            </div>
            <div class="form-group">
              <label class="form-label">Perfil / Cargo</label>
              <input type="text" id="req-role" class="form-control" placeholder="Ej: Agente Bilingüe" required>
            </div>
          </div>
          <div class="grid grid-3">
            <div class="form-group">
              <label class="form-label">Salario</label>
              <input type="number" id="req-salary" class="form-control" required>
            </div>
            <div class="form-group">
              <label class="form-label">Cupos</label>
              <input type="number" id="req-count" class="form-control" required min="1">
            </div>
            <div class="form-group">
              <label class="form-label">Fecha Ingreso</label>
              <input type="date" id="req-date" class="form-control" required>
            </div>
          </div>
          <button type="submit" class="btn btn-primary" id="req-submit">Registrar Requisición</button>
        </form>
      </div>

      <div class="card">
        <h2 style="margin-bottom: 1.5rem">Nuevo Candidato / Agente</h2>
        <form id="agent-form">
          <div class="form-group">
            <label class="form-label">Nombre Completo</label>
            <input type="text" id="agent-name" class="form-control" placeholder="Ej: Laura Mejía" required>
          </div>
          <div class="grid grid-2">
            <div class="form-group">
              <label class="form-label">Documento ID</label>
              <input type="text" id="agent-id-num" class="form-control" required>
            </div>
            <div class="form-group">
              <label class="form-label">Correo Electrónico</label>
              <input type="email" id="agent-email" class="form-control" required>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Requisición Asociada</label>
            <select id="agent-req" class="form-control" required>
              <option value="">Seleccione...</option>
              ${state.requisitions.map(r => `<option value="${r.id}">${r.campaign} - ${r.role}</option>`).join('')}
            </select>
          </div>
          <button type="submit" class="btn btn-primary" id="agent-submit">Registrar Candidato</button>
        </form>
      </div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h2 style="margin-bottom: 1rem">Requisiciones Activas</h2>
        <div style="max-height: 400px; overflow-y: auto;">
          <table class="data-table">
            <thead>
              <tr><th>Campaña</th><th>Cargo</th><th>Cupos</th><th>Acciones</th></tr>
            </thead>
            <tbody>
              ${state.requisitions.map(r => `
                <tr>
                  <td><strong>${r.campaign}</strong></td>
                  <td>${r.role}</td>
                  <td>${r.agents_count}</td>
                  <td><button class="btn btn-secondary btn-sm" onclick="window.handleDeleteReq('${r.id}')">Eliminar</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h2 style="margin-bottom: 1rem">Candidatos Registrados</h2>
        <div style="max-height: 400px; overflow-y: auto;">
          <table class="data-table">
            <thead>
              <tr><th>Nombre</th><th>Estado</th><th>Acciones</th></tr>
            </thead>
            <tbody>
              ${state.agents.map(a => `
                <tr>
                  <td><strong>${a.name}</strong><br><small>${a.email}</small></td>
                  <td><span class="status-badge">${a.lifecycle_status}</span></td>
                  <td><button class="btn btn-secondary btn-sm" style="color: var(--accent-danger)" onclick="window.handleDeleteAgent('${a.id}')">Eliminar</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  document.getElementById('requisition-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('req-submit');
    btn.disabled = true;
    btn.innerText = 'Guardando...';

    const newReq = {
      campaign: document.getElementById('req-campaign').value,
      role: document.getElementById('req-role').value,
      salary: document.getElementById('req-salary').value,
      agents_count: document.getElementById('req-count').value,
      start_date: document.getElementById('req-date').value,
    };

    await supabase.from('requisitions').insert([newReq]);
    await fetchData();
  };

  document.getElementById('agent-form').onsubmit = async (e) => {
    e.preventDefault();
    const btn = document.getElementById('agent-submit');
    btn.disabled = true;
    btn.innerText = 'Guardando...';

    const newAgent = {
      name: document.getElementById('agent-name').value,
      id_number: document.getElementById('agent-id-num').value,
      email: document.getElementById('agent-email').value,
      requisition_id: document.getElementById('agent-req').value,
      lifecycle_status: 'selected'
    };

    const { error } = await supabase.from('agents').insert([newAgent]);
    if (error) alert('Error: ' + error.message);
    await fetchData();
  };
};

// --- 2. WAVES VIEW ---
const renderWavesView = () => {
  const campaignOptions = [...new Set(state.requisitions.map(r => r.campaign))];
  const workingDaysHtml = WORKING_DAYS.map(day => `
    <label class="weekday-pill">
      <input type="checkbox" name="working-day" value="${day.bit}" ${DEFAULT_WORKING_MASK & day.bit ? 'checked' : ''}>
      <span>${day.label}</span>
    </label>
  `).join('');

  contentContainer.innerHTML = `
        <div class="kpi-grid">
            <div class="kpi-card">
                <span class="kpi-label">Waves Activas</span>
                <span class="kpi-value">${state.training.waves.filter(w => w.status === 'en curso').length}</span>
            </div>
            <div class="kpi-card">
                <span class="kpi-label">Waves Finalizadas</span>
                <span class="kpi-value">${state.training.waves.filter(w => w.status === 'finalizada').length}</span>
            </div>
        </div>

        <div class="card">
            <h2 style="margin-bottom: 1.5rem">Nueva Wave de Formación</h2>
            <form id="wave-form">
                <div class="grid grid-2">
                    <div class="form-group">
                        <label class="form-label">Campaña</label>
                        <select id="wave-campaign" class="form-control" required>
                            <option value="">Seleccione...</option>
                            ${campaignOptions.map(c => `<option value="${c}">${c}</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Código Wave</label>
                        <input type="text" id="wave-code" class="form-control" placeholder="Ej: WAVE-2024-001" required>
                    </div>
                </div>
                <div class="grid grid-2">
                    <div class="form-group">
                        <label class="form-label">Formador Responsable</label>
                        <input type="text" id="wave-trainer" class="form-control" placeholder="Nombre completo" required>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Correo de Responsable</label>
                        <input type="email" id="wave-trainer-email" class="form-control" placeholder="email@responsable.com">
                    </div>
                </div>
                <div class="grid grid-2">
                    <div class="form-group">
                        <label class="form-label">Correo Área Encargada</label>
                        <input type="email" id="wave-area-email" class="form-control" placeholder="formacion@bpo-global.com">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Horas Planeadas por Día</label>
                        <input type="number" id="wave-hours" class="form-control" value="8" min="1" required>
                    </div>
                </div>
                <div class="grid grid-2">
                    <div class="form-group">
                        <label class="form-label">Umbral Día Completo (h)</label>
                        <input type="number" id="wave-full-day-threshold" class="form-control" value="8" min="1" required>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Salario Mensual Referencia (COP)</label>
                        <input type="number" id="wave-monthly-salary" class="form-control" placeholder="Ej: 2000000">
                    </div>
                </div>
                <div class="grid grid-2">
                    <div class="form-group">
                        <label class="form-label">Tarifa por Hora (Opcional)</label>
                        <input type="number" id="wave-hourly-rate" class="form-control" placeholder="Ej: 12000">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Cantidad de Agentes (Proyección)</label>
                        <input type="number" id="wave-headcount" class="form-control" value="1" min="1" required>
                        <p class="text-muted form-hint">Define el multiplicador para la nómina total.</p>
                    </div>
                </div>
                <div class="grid grid-2">
                    <div class="form-group">
                        <label class="form-label">Rango de Fechas</label>
                        <div class="grid grid-2" style="gap: 0.75rem;">
                            <input type="date" id="wave-start" class="form-control" required>
                            <input type="date" id="wave-end" class="form-control" required>
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Auto desde Requisiciones</label>
                        <label class="inline-check">
                            <input type="checkbox" id="wave-headcount-auto" checked>
                            Actualizar cantidad con los cupos seleccionados
                        </label>
                    </div>
                </div>
                <div class="grid grid-2">
                    <div class="form-group">
                        <label class="form-label">Días Laborales</label>
                        <div class="weekday-grid">
                          ${workingDaysHtml}
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Incluir Festivos</label>
                        <label class="switch switch-inline">
                          <input type="checkbox" id="wave-include-holidays">
                          <span class="slider"></span>
                        </label>
                        <p class="text-muted form-hint">Por defecto se excluyen domingos y festivos.</p>
                    </div>
                </div>
                <div class="form-group">
                    <label class="form-label">Asociar Requisiciones (Selección Múltiple)</label>
                    <div id="wave-reqs-list" style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.5rem; background: var(--glass); padding: 1rem; border-radius: 8px;">
                        ${state.requisitions.map(r => `
                            <label style="display: flex; gap: 0.5rem; align-items: center; cursor: pointer;">
                                <input type="checkbox" name="wave-req" value="${r.id}">
                                <small>${r.campaign} - ${r.role} (${r.start_date})</small>
                            </label>
                        `).join('')}
                    </div>
                </div>
                <div class="form-section">
                    <div class="section-title">Recargos y Extras</div>
                    <div class="grid grid-3">
                        <div class="form-group">
                            <label class="form-label">Recargo Domingo (%)</label>
                            <input type="number" id="surcharge-sunday" class="form-control" value="0" min="0">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Recargo Festivo (%)</label>
                            <input type="number" id="surcharge-holiday" class="form-control" value="0" min="0">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Recargo Personalizado (%)</label>
                            <input type="number" id="surcharge-custom" class="form-control" value="0" min="0">
                        </div>
                    </div>
                    <div class="grid grid-2">
                        <div class="form-group">
                            <label class="form-label">Etiqueta Recargo Personalizado</label>
                            <input type="text" id="surcharge-custom-label" class="form-control" placeholder="Ej: Turno nocturno">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Aplica a</label>
                            <select id="surcharge-custom-applies" class="form-control">
                                <option value="HOURS">Horas</option>
                                <option value="DAY">Día</option>
                            </select>
                        </div>
                    </div>
                    <p class="text-muted form-hint">Valores mayores a 10 se interpretan como porcentaje; menores como multiplicador.</p>
                </div>
                <div class="form-group">
                    <label class="form-label">Checklist</label>
                    <label class="inline-check">
                        <input type="checkbox" id="wave-generate-checklist" checked>
                        Generar checklist al crear la wave
                    </label>
                </div>
                <div class="form-section projection-panel">
                    <div class="section-title">Proyección Nómina Total Wave</div>
                    <div class="projection-grid">
                        <div class="projection-card">
                            <span class="projection-label">Días incluidos</span>
                            <span class="projection-value" id="projection-days">-</span>
                        </div>
                        <div class="projection-card">
                            <span class="projection-label">Horas totales</span>
                            <span class="projection-value" id="projection-hours">-</span>
                        </div>
                        <div class="projection-card">
                            <span class="projection-label">Base estimada</span>
                            <span class="projection-value" id="projection-base">-</span>
                        </div>
                        <div class="projection-card">
                            <span class="projection-label">Recargos</span>
                            <span class="projection-value" id="projection-surcharge">-</span>
                        </div>
                        <div class="projection-card highlight">
                            <span class="projection-label">Proyección total</span>
                            <span class="projection-value" id="projection-total">-</span>
                        </div>
                    </div>
                    <div class="projection-footer text-muted" id="projection-hint">Complete fechas y configuración para ver la proyección.</div>
                </div>
                <button type="submit" class="btn btn-primary" id="wave-submit">Crear Wave</button>
            </form>
        </div>

        <div class="card">
            <h2 style="margin-bottom: 1rem">Historial de Waves</h2>
            <table class="data-table">
                <thead>
                    <tr><th>Campaña</th><th>Código</th><th>Formador</th><th>Fechas</th><th>Estado</th><th>Acciones</th></tr>
                </thead>
                <tbody>
                    ${state.training.waves.map(w => `
                        <tr>
                            <td><strong>${w.campaign}</strong></td>
                            <td>${w.wave_code}</td>
                            <td>${w.trainer}</td>
                            <td><small>${w.start_date} al ${w.end_date}</small></td>
                            <td><span class="status-badge" style="background: ${w.status === 'finalizada' ? 'var(--glass)' : 'rgba(16, 185, 129, 0.2)'}">${w.status}</span></td>
                            <td style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
                                <button class="btn btn-secondary btn-sm" onclick="window.handleManageWave('${w.id}')">Participantes</button>
                                <button class="btn btn-secondary btn-sm" onclick="window.handleChecklistWave('${w.id}')">Checklist</button>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;

  const getSalaryReferenceFromForm = () => ({
    monthly_salary: toNumber(document.getElementById('wave-monthly-salary').value, 0),
    hourly_rate: toNumber(document.getElementById('wave-hourly-rate').value, 0),
    currency: 'COP'
  });

  const getSurchargeRulesFromForm = () => {
    const rules = [];
    const sundaySurcharge = toNumber(document.getElementById('surcharge-sunday').value, 0);
    const holidaySurcharge = toNumber(document.getElementById('surcharge-holiday').value, 0);
    if (sundaySurcharge > 0) {
      rules.push({
        type: 'SUNDAY',
        label: 'Recargo Dominical',
        multiplier_or_percent: sundaySurcharge,
        applies_to: 'HOURS',
        active: true
      });
    }
    if (holidaySurcharge > 0) {
      rules.push({
        type: 'HOLIDAY',
        label: 'Recargo Festivo',
        multiplier_or_percent: holidaySurcharge,
        applies_to: 'HOURS',
        active: true
      });
    }

    const customValue = toNumber(document.getElementById('surcharge-custom').value, 0);
    const customLabel = document.getElementById('surcharge-custom-label').value.trim();
    if (customValue > 0 && customLabel) {
      rules.push({
        type: 'CUSTOM',
        label: customLabel,
        multiplier_or_percent: customValue,
        applies_to: document.getElementById('surcharge-custom-applies').value,
        active: true
      });
    }

    return rules;
  };

  const getSelectedRequisitionCount = () => {
    const selectedIds = Array.from(document.querySelectorAll('input[name="wave-req"]:checked')).map(input => input.value);
    return selectedIds.reduce((acc, id) => {
      const req = state.requisitions.find(item => item.id === id);
      return acc + (req?.agents_count || 0);
    }, 0);
  };

  const computeWaveProjectionFromForm = () => {
    const startDateValue = document.getElementById('wave-start').value;
    const endDateValue = document.getElementById('wave-end').value;
    if (!startDateValue || !endDateValue) {
      return { error: 'Complete el rango de fechas para ver la proyección.' };
    }

    const startDate = new Date(`${startDateValue}T00:00:00`);
    const endDate = new Date(`${endDateValue}T00:00:00`);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return { error: 'Fechas inválidas.' };
    }
    if (startDate > endDate) {
      return { error: 'El rango de fechas es inválido.' };
    }

    const workingDayInputs = Array.from(document.querySelectorAll('input[name="working-day"]:checked'));
    const workingDaysMask = buildWorkingDaysMask(workingDayInputs);
    const plannedHours = toNumber(document.getElementById('wave-hours').value, 0);
    const fullDayThreshold = toNumber(document.getElementById('wave-full-day-threshold').value, plannedHours || 8);
    const includeHolidays = document.getElementById('wave-include-holidays').checked;
    const headcountInput = toNumber(document.getElementById('wave-headcount').value, 0);
    const headcountFallback = getSelectedRequisitionCount();
    const headcount = headcountInput > 0 ? headcountInput : headcountFallback;

    if (!workingDaysMask || plannedHours <= 0) {
      return { error: 'Defina horas planeadas y días laborales.' };
    }

    if (headcount <= 0) {
      return { error: 'Defina la cantidad de agentes para la proyección.' };
    }

    const waveForCalc = {
      planned_hours_per_day: plannedHours,
      full_day_hours_threshold: fullDayThreshold,
      salary_reference_source: getSalaryReferenceFromForm(),
      payroll_headcount: headcount
    };

    const rules = getSurchargeRulesFromForm();
    const dayLogs = [];

    for (let date = new Date(startDate); date <= endDate; date.setDate(date.getDate() + 1)) {
      const dateStr = formatDateIso(date);
      const isSunday = date.getDay() === 0;
      const isHoliday = isColombiaHoliday(dateStr);
      const dayMask = getDayMaskForDate(date);
      if ((workingDaysMask & dayMask) === 0) continue;
      if (isHoliday && !includeHolidays) continue;

      dayLogs.push({
        date: dateStr,
        is_holiday: isHoliday,
        is_sunday: isSunday,
        planned_hours: plannedHours,
        hours_worked: plannedHours,
        absence_hours: 0
      });
    }

    const totals = computePayrollTotals({
      wave: waveForCalc,
      dayLogs,
      rules,
      type: 'PROJECTED'
    });

    const totalHours = dayLogs.reduce((acc, log) => acc + (Number(log.planned_hours) || 0), 0);
    return {
      totals,
      daysIncluded: dayLogs.length,
      totalHours,
      hourlyRate: getHourlyRate(waveForCalc),
      headcount
    };
  };

  const updateProjectionPreview = () => {
    const projection = computeWaveProjectionFromForm();
    const daysEl = document.getElementById('projection-days');
    const hoursEl = document.getElementById('projection-hours');
    const baseEl = document.getElementById('projection-base');
    const surchargeEl = document.getElementById('projection-surcharge');
    const totalEl = document.getElementById('projection-total');
    const hintEl = document.getElementById('projection-hint');

    if (projection.error || !projection.totals) {
      daysEl.textContent = '-';
      hoursEl.textContent = '-';
      baseEl.textContent = '-';
      surchargeEl.textContent = '-';
      totalEl.textContent = '-';
      hintEl.textContent = projection.error || 'Complete fechas y configuración para ver la proyección.';
      return;
    }

    daysEl.textContent = projection.daysIncluded;
    hoursEl.textContent = `${projection.totalHours} h`;
    baseEl.textContent = formatCurrency(projection.totals.baseAmount);
    surchargeEl.textContent = formatCurrency(projection.totals.surchargeAmount);
    totalEl.textContent = formatCurrency(projection.totals.totalAmount);
    hintEl.textContent = `Calculado con ${projection.headcount} agentes, tarifa ${formatCurrency(projection.hourlyRate)} / h y recargos activos.`;
  };

  const projectionInputs = [
    'wave-start',
    'wave-end',
    'wave-hours',
    'wave-full-day-threshold',
    'wave-monthly-salary',
    'wave-hourly-rate',
    'wave-include-holidays',
    'surcharge-sunday',
    'surcharge-holiday',
    'surcharge-custom',
    'surcharge-custom-label',
    'surcharge-custom-applies'
  ];

  projectionInputs.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', updateProjectionPreview);
    el.addEventListener('change', updateProjectionPreview);
  });

  document.querySelectorAll('input[name="working-day"]').forEach((input) => {
    input.addEventListener('change', updateProjectionPreview);
  });

  const headcountInput = document.getElementById('wave-headcount');
  const headcountAutoToggle = document.getElementById('wave-headcount-auto');

  const refreshHeadcountFromReqs = () => {
    if (!headcountAutoToggle.checked) return;
    const count = getSelectedRequisitionCount();
    if (count > 0) {
      headcountInput.value = count;
    }
    updateProjectionPreview();
  };

  headcountInput.addEventListener('input', updateProjectionPreview);
  headcountAutoToggle.addEventListener('change', refreshHeadcountFromReqs);
  document.querySelectorAll('input[name="wave-req"]').forEach((input) => {
    input.addEventListener('change', refreshHeadcountFromReqs);
  });

  refreshHeadcountFromReqs();
  updateProjectionPreview();

  document.getElementById('wave-form').onsubmit = async (e) => {
    e.preventDefault();
    const reqs = Array.from(document.querySelectorAll('input[name="wave-req"]:checked')).map(i => i.value);
    if (reqs.length === 0) return alert('Seleccione al menos una requisición.');

    const workingDayInputs = Array.from(document.querySelectorAll('input[name="working-day"]:checked'));
    const workingDaysMask = buildWorkingDaysMask(workingDayInputs);
    if (workingDaysMask === 0) return alert('Seleccione al menos un día laboral.');

    const plannedHours = toNumber(document.getElementById('wave-hours').value, 8);
    const fullDayThreshold = toNumber(document.getElementById('wave-full-day-threshold').value, plannedHours);
    const headcount = toNumber(document.getElementById('wave-headcount').value, 1);

    const salaryRef = getSalaryReferenceFromForm();

    const waveData = {
      campaign: document.getElementById('wave-campaign').value,
      wave_code: document.getElementById('wave-code').value,
      trainer: document.getElementById('wave-trainer').value,
      trainer_email: document.getElementById('wave-trainer-email').value,
      area_email: document.getElementById('wave-area-email').value,
      daily_hours: plannedHours,
      planned_hours_per_day: plannedHours,
      full_day_hours_threshold: fullDayThreshold,
      payroll_headcount: headcount,
      working_days_mask: workingDaysMask,
      include_holidays: document.getElementById('wave-include-holidays').checked,
      salary_reference_source: salaryRef,
      start_date: document.getElementById('wave-start').value,
      end_date: document.getElementById('wave-end').value,
    };

    const surchargeRules = getSurchargeRulesFromForm();

    const generateChecklistNow = document.getElementById('wave-generate-checklist').checked;

    try {
      await api.createWave(waveData, reqs, surchargeRules, generateChecklistNow);
      const projection = computeWaveProjectionFromForm();
      if (projection && projection.totals) {
        alert(`Wave creada. Proyección total: ${formatCurrency(projection.totals.totalAmount)}.`);
      }
      await fetchData();
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };
};

// --- 3. PARTICIPANTS VIEW ---
const renderParticipantsView = async () => {
  if (!state.training.currentWaveId) {
    contentContainer.innerHTML = '<div class="empty-state">Seleccione una Wave en el listado para asignar participantes.</div>';
    return;
  }

  state.loading = true;
  const wave = state.training.waves.find(w => w.id === state.training.currentWaveId);

  try {
    const [available, current] = await Promise.all([
      api.getAgentsByStatus('selected'),
      api.getWaveParticipants(wave.id)
    ]);

    contentContainer.innerHTML = `
            <div class="card" style="display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <h2>Wave: ${wave.wave_code}</h2>
                    <p class="text-muted">${wave.campaign} | Formador: ${wave.trainer}</p>
                </div>
                <button class="btn btn-primary" onclick="window.navigate('training-daily')">Ir a Checklist Diario →</button>
            </div>

            <div class="grid grid-2">
                <div class="card">
                    <h3 style="margin-bottom: 1rem">Candidatos Seleccionados</h3>
                    <div style="max-height: 400px; overflow-y: auto;">
                        ${available.length === 0 ? '<p class="empty-state">No hay candidatos disponibles.</p>' : `
                            <table class="data-table">
                                <tbody>
                                    ${available.map(a => `
                                        <tr>
                                            <td><strong>${a.name}</strong><br><small>${a.email}</small></td>
                                            <td style="text-align: right;">
                                                <button class="btn btn-secondary btn-sm" onclick="window.handleAddParticipant('${a.id}')">Agregar</button>
                                            </td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        `}
                    </div>
                </div>

                <div class="card">
                    <h3 style="margin-bottom: 1rem">Participantes en Wave (${current.length})</h3>
                    <div style="max-height: 400px; overflow-y: auto;">
                        ${current.length === 0 ? '<p class="empty-state">Aún no hay participantes asignados.</p>' : `
                            <table class="data-table">
                                <tbody>
                                    ${current.map(p => `
                                        <tr>
                                            <td><strong>${p.agents.name}</strong><br><small>${p.agents.id_number}</small></td>
                                            <td style="text-align: right;">
                                                <button class="btn btn-secondary btn-sm" style="color: var(--accent-danger)" onclick="window.handleRemoveParticipant('${p.agent_id}')">Remover</button>
                                            </td>
                                        </tr>
                                    `).join('')}
                                </tbody>
                            </table>
                        `}
                    </div>
                </div>
            </div>
        `;
  } catch (err) {
    console.error(err);
  } finally {
    state.loading = false;
  }
};

// --- 4. DAILY MANAGEMENT VIEW ---
const renderDailyView = async () => {
  if (!state.training.currentWaveId) {
    contentContainer.innerHTML = '<div class="empty-state">Seleccione una Wave para gestionar la nómina diaria.</div>';
    return;
  }

  const wave = state.training.waves.find(w => w.id === state.training.currentWaveId);
  if (!wave) return;

  state.loading = true;
  try {
    const [dayLogs, rules, participants] = await Promise.all([
      api.getWaveDayLogs(wave.id),
      api.getSurchargeRules(wave.id),
      api.getWaveParticipants(wave.id)
    ]);

    if (dayLogs.length === 0) {
      contentContainer.innerHTML = `
        <div class="card">
          <h2>Checklist de Nómina: ${wave.wave_code}</h2>
          <p class="text-muted">No hay checklist generado para el rango ${wave.start_date} al ${wave.end_date}.</p>
          <button class="btn btn-primary" id="generate-checklist-btn">Generar Checklist</button>
        </div>
      `;
      document.getElementById('generate-checklist-btn').onclick = async () => {
        await api.generateChecklist(wave.id, wave.start_date, wave.end_date);
        renderDailyView();
      };
      return;
    }

    if (!dayLogs.find(log => log.date === state.training.currentDate)) {
      state.training.currentDate = dayLogs[0].date;
    }

    const headcountRaw = toNumber(wave.payroll_headcount, 0);
    const headcount = headcountRaw > 0 ? headcountRaw : (participants.length || 1);
    const waveForCalc = { ...wave, payroll_headcount: headcount };

    const projectedTotals = computePayrollTotals({
      wave: waveForCalc,
      dayLogs,
      rules,
      type: 'PROJECTED'
    });
    const actualTotals = computePayrollTotals({
      wave: waveForCalc,
      dayLogs,
      rules,
      type: 'ACTUAL'
    });

    const hourlyRate = getHourlyRate(waveForCalc);
    const workingDaysLabel = WORKING_DAYS.filter(day => (wave.working_days_mask || DEFAULT_WORKING_MASK) & day.bit)
      .map(day => day.label)
      .join(', ');

    state.training.dayLogs = dayLogs;
    state.training.surchargeRules = rules;
    state.training.payroll = { projected: projectedTotals, actual: actualTotals };

    contentContainer.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2>Checklist de Nómina: ${wave.wave_code}</h2>
            <p class="text-muted">${wave.campaign} · ${wave.start_date} al ${wave.end_date}</p>
            <div class="tag-row">
              <span class="tag">Horas plan: ${wave.planned_hours_per_day || wave.daily_hours || 0}h</span>
              <span class="tag">Agentes: ${headcount}</span>
              <span class="tag">Tarifa: ${formatCurrency(hourlyRate)} / h</span>
              <span class="tag">Días: ${workingDaysLabel || 'No definido'}</span>
            </div>
          </div>
          <div class="card-actions">
            <label class="form-label">Fecha Reporte</label>
            <input type="date" id="daily-report-date" class="form-control" value="${state.training.currentDate}">
            <button class="btn btn-secondary" id="recalc-payroll-btn">Recalcular Nómina</button>
            <button class="btn btn-primary" id="send-report-btn">Enviar Reporte Diario</button>
          </div>
        </div>
        <div class="totals-panel">
          <div class="total-card projected">
            <span class="total-label">Nómina Proyectada (Total Wave)</span>
            <span class="total-value">${formatCurrency(projectedTotals.totalAmount)}</span>
            <span class="total-meta">Base: ${formatCurrency(projectedTotals.baseAmount)} · Recargos: ${formatCurrency(projectedTotals.surchargeAmount)}</span>
          </div>
          <div class="total-card actual">
            <span class="total-label">Nómina Real (Total Wave)</span>
            <span class="total-value">${formatCurrency(actualTotals.totalAmount)}</span>
            <span class="total-meta">Base: ${formatCurrency(actualTotals.baseAmount)} · Recargos: ${formatCurrency(actualTotals.surchargeAmount)}</span>
          </div>
        </div>
        <div class="totals-meta">
          Participantes: <strong>${participants.length}</strong> · Headcount nómina: <strong>${headcount}</strong> · Checklist: <strong>${dayLogs.length}</strong> días
        </div>
      </div>

      <div class="card">
        <div class="card-header compact">
          <div>
            <h3>Checklist Diario</h3>
            <p class="text-muted">Edite cada día; los totales se actualizan al instante.</p>
          </div>
          <button class="btn btn-primary btn-sm" id="save-checklist-btn">Guardar Checklist</button>
        </div>
        <div class="matrix-overflow">
          <table class="data-table checklist-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Trabajó</th>
                <th>Horas Plan</th>
                <th>Horas Trab</th>
                <th>Ausencia</th>
                <th>Notas</th>
                <th>Quiz</th>
                <th>Score</th>
                <th>Total Día</th>
              </tr>
            </thead>
            <tbody>
              ${dayLogs.map(log => {
      const dayCalc = computeDayPayroll({ dayLog: log, wave: waveForCalc, rules, mode: 'ACTUAL' });
      const workedChecked = (Number(log.hours_worked) || 0) > 0;
      return `
                <tr class="checklist-row" data-date="${log.date}" data-holiday="${log.is_holiday}" data-sunday="${log.is_sunday}">
                  <td>
                    <div class="day-cell">
                      <div class="day-date">${log.date}</div>
                      <div class="day-tags">
                        <span class="tag tag-weekday">${getDayLabel(log.date)}</span>
                        ${log.is_sunday ? '<span class="tag tag-sunday">Dom</span>' : ''}
                        ${log.is_holiday ? '<span class="tag tag-holiday">Festivo</span>' : ''}
                      </div>
                    </div>
                  </td>
                  <td>
                    <label class="switch">
                      <input type="checkbox" class="worked-toggle" ${workedChecked ? 'checked' : ''}>
                      <span class="slider"></span>
                    </label>
                  </td>
                  <td><input type="number" class="form-control planned-hours" value="${log.planned_hours || 0}" min="0"></td>
                  <td><input type="number" class="form-control worked-hours" value="${log.hours_worked || 0}" min="0"></td>
                  <td><input type="number" class="form-control absence-hours" value="${log.absence_hours || 0}" min="0"></td>
                  <td><input type="text" class="form-control notes-input" value="${log.notes || ''}" placeholder="Notas"></td>
                  <td>
                    <label class="switch">
                      <input type="checkbox" class="quiz-toggle" ${log.quiz_enabled ? 'checked' : ''}>
                      <span class="slider" style="background-color: var(--primary)"></span>
                    </label>
                  </td>
                  <td><input type="number" class="form-control quiz-score" value="${log.quiz_score ?? ''}" min="0" max="100" ${log.quiz_enabled ? '' : 'disabled'}></td>
                  <td><span class="amount-pill" data-role="day-total">${formatCurrency(dayCalc.totalAmount)}</span></td>
                </tr>
              `;
    }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const buildDayLogFromRow = (row) => {
      return {
        date: row.dataset.date,
        is_holiday: row.dataset.holiday === 'true',
        is_sunday: row.dataset.sunday === 'true',
        planned_hours: toNumber(row.querySelector('.planned-hours').value, 0),
        hours_worked: toNumber(row.querySelector('.worked-hours').value, 0),
        absence_hours: toNumber(row.querySelector('.absence-hours').value, 0),
        notes: row.querySelector('.notes-input').value,
        quiz_enabled: row.querySelector('.quiz-toggle').checked,
        quiz_score: row.querySelector('.quiz-score').value === '' ? null : toNumber(row.querySelector('.quiz-score').value, 0)
      };
    };

    const refreshTotals = () => {
      const rows = Array.from(document.querySelectorAll('.checklist-row'));
      const logs = rows.map(buildDayLogFromRow);
      const projected = computePayrollTotals({ wave: waveForCalc, dayLogs: logs, rules, type: 'PROJECTED' });
      const actual = computePayrollTotals({ wave: waveForCalc, dayLogs: logs, rules, type: 'ACTUAL' });

      document.querySelector('.total-card.projected .total-value').textContent = formatCurrency(projected.totalAmount);
      document.querySelector('.total-card.projected .total-meta').textContent = `Base: ${formatCurrency(projected.baseAmount)} · Recargos: ${formatCurrency(projected.surchargeAmount)}`;
      document.querySelector('.total-card.actual .total-value').textContent = formatCurrency(actual.totalAmount);
      document.querySelector('.total-card.actual .total-meta').textContent = `Base: ${formatCurrency(actual.baseAmount)} · Recargos: ${formatCurrency(actual.surchargeAmount)}`;

      rows.forEach((row, index) => {
        const log = logs[index];
        const calc = computeDayPayroll({ dayLog: log, wave: waveForCalc, rules, mode: 'ACTUAL' });
        row.querySelector('[data-role="day-total"]').textContent = formatCurrency(calc.totalAmount);
      });
    };

    document.querySelectorAll('.worked-toggle').forEach(toggle => {
      toggle.onchange = (event) => {
        const row = event.target.closest('tr');
        const plannedInput = row.querySelector('.planned-hours');
        const workedInput = row.querySelector('.worked-hours');
        const absenceInput = row.querySelector('.absence-hours');
        const plannedValue = toNumber(plannedInput.value, 0);
        if (!event.target.checked) {
          workedInput.value = 0;
          absenceInput.value = plannedValue;
        } else {
          workedInput.value = plannedValue;
          absenceInput.value = 0;
        }
        refreshTotals();
      };
    });

    document.querySelectorAll('.quiz-toggle').forEach(toggle => {
      toggle.onchange = (event) => {
        const row = event.target.closest('tr');
        const scoreInput = row.querySelector('.quiz-score');
        scoreInput.disabled = !event.target.checked;
      };
    });

    document.querySelectorAll('.planned-hours, .worked-hours, .absence-hours, .notes-input, .quiz-score').forEach(input => {
      input.oninput = refreshTotals;
    });

    document.getElementById('daily-report-date').onchange = (event) => {
      state.training.currentDate = event.target.value;
    };

    document.getElementById('recalc-payroll-btn').onclick = refreshTotals;

    document.getElementById('send-report-btn').onclick = async () => {
      const btn = document.getElementById('send-report-btn');
      btn.disabled = true;
      btn.innerText = 'Enviando...';
      try {
        await api.sendDailyReport(wave.id, state.training.currentDate);
        alert('Reporte diario enviado (demo).');
      } catch (err) {
        alert('Error al enviar: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.innerText = 'Enviar Reporte Diario';
      }
    };

    document.getElementById('save-checklist-btn').onclick = async () => {
      const btn = document.getElementById('save-checklist-btn');
      btn.disabled = true;
      btn.innerText = 'Guardando...';
      try {
        const rows = Array.from(document.querySelectorAll('.checklist-row'));
        const logs = rows.map(buildDayLogFromRow);
        await api.upsertDayLogs(wave.id, logs);
        alert('Checklist guardado y nómina recalculada.');
        await renderDailyView();
      } catch (err) {
        alert('Error al guardar: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.innerText = 'Guardar Checklist';
      }
    };
  } catch (err) {
    console.error(err);
  } finally {
    state.loading = false;
  }
};
// --- 5. CLOSURE VIEW ---
const renderClosureView = async () => {
  if (!state.training.currentWaveId) {
    contentContainer.innerHTML = '<div class="empty-state">Seleccione una Wave para gestionar el cierre.</div>';
    return;
  }

  const wave = state.training.waves.find(w => w.id === state.training.currentWaveId);
  state.loading = true;

  try {
    const participants = await api.getWaveParticipants(wave.id);

    contentContainer.innerHTML = `
            <div class="card">
                <h2>Cierre de Wave: ${wave.wave_code}</h2>
                <p class="text-muted">Defina el estado final de los participantes para procesar la contratación.</p>
            </div>

            <div class="card">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Participante</th>
                            <th>Estado Final</th>
                            <th>Score Promedio</th>
                            <th>Observaciones</th>
                        </tr>
                    </thead>
                    <tbody id="closure-body">
                        ${participants.map(p => `
                            <tr data-agent-id="${p.agent_id}">
                                <td><strong>${p.agents.name}</strong></td>
                                <td>
                                    <select class="form-control final-status" style="width: auto;">
                                        <option value="active" ${p.status === 'active' ? 'selected' : ''}>En curso (Activo)</option>
                                        <option value="passed" ${p.status === 'passed' ? 'selected' : ''}>Aprobado (Listo para contratar)</option>
                                        <option value="failed" ${p.status === 'failed' ? 'selected' : ''}>Reprobado</option>
                                        <option value="deserted" ${p.status === 'deserted' ? 'selected' : ''}>Deserción</option>
                                    </select>
                                </td>
                                <td><input type="number" class="form-control final-score" value="${p.final_score || 0}" style="width: 80px;"></td>
                                <td><button class="btn btn-secondary btn-sm" onclick="alert('Generando pre-nómina demo...')">Ver Pre-nómina</button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                <div style="margin-top: 2rem; display: flex; justify-content: flex-end; gap: 1rem;">
                    <button class="btn btn-secondary" onclick="window.handleGeneratePayment()">Generar Cuenta de Cobro (Demo)</button>
                    <button class="btn btn-primary" id="finalize-wave-btn">Finalizar Formación y Cerrar Wave</button>
                </div>
            </div>
        `;

    document.getElementById('finalize-wave-btn').onclick = async () => {
      if (!confirm('¿Está seguro de cerrar la wave? Esto marcará a los aprobados para contratación.')) return;

      const statusMap = {};
      Array.from(document.querySelectorAll('#closure-body tr')).forEach(tr => {
        statusMap[tr.dataset.agentId] = {
          status: tr.querySelector('.final-status').value,
          score: parseFloat(tr.querySelector('.final-score').value) || 0
        };
      });

      try {
        await api.closeWave(wave.id, statusMap);
        alert('Wave cerrada exitosamente.');
        await fetchData();
        navigate('training-waves');
      } catch (err) {
        alert('Error al cerrar: ' + err.message);
      }
    };

  } catch (err) {
    console.error(err);
  } finally {
    state.loading = false;
  }
};

// --- 6. CONSOLIDATED VIEW ---
const renderConsolidatedView = async () => {
  contentContainer.innerHTML = `
        <div class="card">
            <h2>Consolidado de Operación</h2>
            <div class="kpi-grid" style="margin-top: 2rem">
                <div class="kpi-card">
                    <span class="kpi-label">Efectividad Selección</span>
                    <span class="kpi-value">92%</span>
                </div>
                <div class="kpi-card" style="border-right-color: var(--accent-success)">
                    <span class="kpi-label">Retención Formación</span>
                    <span class="kpi-value">88%</span>
                </div>
                <div class="kpi-card" style="border-right-color: var(--accent-warning)">
                    <span class="kpi-label">Días de Entrenamiento</span>
                    <span class="kpi-value">4.2</span>
                </div>
            </div>
        </div>

        <div class="card">
            <h3 style="margin-bottom: 1rem">Resumen por Wave</h3>
            <table class="data-table">
                <thead>
                    <tr><th>Wave</th><th>Participantes</th><th>Asistencia %</th><th>Deserción</th><th>Estado</th></tr>
                </thead>
                <tbody>
                    ${state.training.waves.map(w => `
                        <tr>
                            <td><strong>${w.wave_code}</strong></td>
                            <td>8</td>
                            <td>96.5%</td>
                            <td><span class="text-danger">0</span></td>
                            <td>${w.status}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
};

// --- 7. OUTBOX VIEW ---
const renderOutboxView = async () => {
  state.loading = true;
  try {
    const outbox = await api.getOutbox(state.training.currentWaveId);

    contentContainer.innerHTML = `
            <div class="card" style="display: flex; justify-content: space-between; align-items: center;">
                <div>
                    <h2>Centro de Envíos (Demo Outbox)</h2>
                    <p class="text-muted">Logs de comunicaciones generadas para demo comercial.</p>
                </div>
                <button class="btn btn-primary" onclick="window.handleGenerateDailyEmail()">Generar Reporte Diario (Demo)</button>
            </div>

            <div class="grid grid-2">
                <div class="card">
                    <h3 style="margin-bottom: 1rem">Historial de Salida</h3>
                    <div style="max-height: 500px; overflow-y: auto;">
                        <table class="data-table">
                            <thead>
                                <tr><th>Asunto</th><th>Estado</th><th>Fecha</th></tr>
                            </thead>
                            <tbody>
                                ${outbox.length === 0 ? '<tr><td colspan="3" class="empty-state">No hay envíos registrados.</td></tr>' : outbox.map(e => `
                                    <tr style="cursor: pointer" onclick="window.handlePreviewEmail('${e.id}')">
                                        <td><small>${e.subject}</small></td>
                                        <td><span class="status-pill ${String(e.status || '').toLowerCase()}">${e.status}</span></td>
                                        <td><small>${new Date(e.created_at).toLocaleTimeString()}</small></td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
                <div class="card" id="email-preview-container">
                    <div class="empty-state">Seleccione un correo para previsualizar.</div>
                </div>
            </div>
        `;

    state.training.outbox = outbox;
  } catch (err) {
    console.error(err);
  } finally {
    state.loading = false;
  }
};

// --- View Router Handlers (Missing Global Actions) ---
window.handleAddParticipant = async (agentId) => {
  await api.addParticipantToWave(state.training.currentWaveId, agentId);
  renderParticipantsView();
};

window.handleRemoveParticipant = async (agentId) => {
  if (confirm('¿Remover participante de la wave?')) {
    await api.removeParticipantFromWave(state.training.currentWaveId, agentId);
    renderParticipantsView();
  }
};

window.handleGeneratePayment = () => {
  alert('Simulando generación de Cuenta de Cobro...\n\n- Horas totales: 128h\n- Tarifa demo: $12.500/h\n- Total estimado: $1.600.000\n\nRegistro creado en training_payment_requests.');
};

window.handleGenerateDailyEmail = async () => {
  const wave = state.training.waves.find(w => w.id === state.training.currentWaveId);
  if (!wave) return alert('Seleccione una wave primero.');
  try {
    await api.sendDailyReport(wave.id, state.training.currentDate);
    renderOutboxView();
  } catch (err) {
    alert('Error al generar reporte: ' + err.message);
  }
};

window.handlePreviewEmail = (id) => {
  const email = state.training.outbox.find(e => e.id === id);
  const container = document.getElementById('email-preview-container');
  const recipients = Array.isArray(email.recipients_json) ? email.recipients_json : (email.recipients || []);
  const statusClass = String(email.status || '').toLowerCase();
  const pdfLink = email.pdf_base64 ? `
      <a class="btn btn-secondary btn-sm" href="data:application/pdf;base64,${email.pdf_base64}" download="reporte-${email.id}.pdf">Descargar PDF</a>
    ` : '';
  container.innerHTML = `
        <div style="margin-bottom: 1rem;">
            <span class="status-pill ${statusClass}">${email.status}</span>
            <h3 style="margin-top:0.5rem">${email.subject}</h3>
            <p class="text-muted"><small>Para: ${recipients.join(', ') || 'Sin destinatarios'}</small></p>
        </div>
        <div class="email-preview">${email.html_body}</div>
        <div style="margin-top: 1rem; display: flex; gap: 0.5rem;">
            ${pdfLink}
            <button class="btn btn-secondary btn-sm" onclick="alert('Demo: Log borrado.')">Eliminar</button>
        </div>
    `;
};

// --- Global Handlers ---
window.navigate = navigate;

window.handleDeleteReq = async (id) => {
  if (confirm('¿Eliminar requisición?')) {
    await supabase.from('requisitions').delete().eq('id', id);
    await fetchData();
  }
};

window.handleDeleteAgent = async (id) => {
  if (confirm('¿Eliminar candidato?')) {
    await supabase.from('agents').delete().eq('id', id);
    await fetchData();
  }
};

window.handleManageWave = (id) => {
  state.training.currentWaveId = id;
  navigate('training-participants');
};

window.handleChecklistWave = (id) => {
  state.training.currentWaveId = id;
  navigate('training-daily');
};

// --- Initialization ---
navItems.forEach(item => {
  item.addEventListener('click', () => navigate(item.dataset.view));
});

document.getElementById('current-date').textContent = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
}).format(new Date());

fetchData();
navigate('requisitions');
