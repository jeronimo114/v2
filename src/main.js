import './style.css'
import { supabase } from './supabase'
import * as api from './api'

// --- State Management ---
const state = {
  requisitions: [],
  agents: [], // candidates
  training: {
    waves: [],
    participants: [],
    currentWaveId: null,
    currentDate: new Date().toISOString().split('T')[0],
    daily: { topics: '', news: '', checklist: [] },
    attendance: [],
    quizzes: [],
    outbox: [],
    campaignFilter: 'Todas'
  },
  currentView: 'requisitions',
  loading: false
}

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
    'training-daily': 'Gestión Diaria de Wave',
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
    const [reqs, waves] = await Promise.all([
      supabase.from('requisitions').select('*').order('created_at', { ascending: false }),
      api.getWaves()
    ]);
    state.requisitions = reqs.data || [];
    state.training.waves = waves || [];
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
      <h2 style="margin-bottom: 1rem">Listado de Requisiciones</h2>
      <table class="data-table">
        <thead>
          <tr><th>Campaña</th><th>Cargo</th><th>Fecha</th><th>Cupos</th><th>Acciones</th></tr>
        </thead>
        <tbody>
          ${state.requisitions.map(r => `
            <tr>
              <td><strong>${r.campaign}</strong></td>
              <td>${r.role}</td>
              <td>${r.start_date}</td>
              <td>${r.agents_count}</td>
              <td><button class="btn btn-secondary btn-sm" onclick="window.handleDeleteReq('${r.id}')">Eliminar</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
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
};

// --- 2. WAVES VIEW ---
const renderWavesView = () => {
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
                            ${[...new Set(state.requisitions.map(r => r.campaign))].map(c => `<option value="${c}">${c}</option>`).join('')}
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
                        <input type="text" id="wave-trainer" class="form-control" required>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Horas Diarias</label>
                        <input type="number" id="wave-hours" class="form-control" value="8" required>
                    </div>
                </div>
                <div class="grid grid-2">
                    <div class="form-group">
                        <label class="form-label">Fecha Inicio</label>
                        <input type="date" id="wave-start" class="form-control" required>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Fecha Fin (Estimada)</label>
                        <input type="date" id="wave-end" class="form-control" required>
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
                            <td>
                                <button class="btn btn-secondary btn-sm" onclick="window.handleManageWave('${w.id}')">Gestionar</button>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;

  document.getElementById('wave-form').onsubmit = async (e) => {
    e.preventDefault();
    const reqs = Array.from(document.querySelectorAll('input[name="wave-req"]:checked')).map(i => i.value);
    if (reqs.length === 0) return alert('Seleccione al menos una requisición.');

    const waveData = {
      campaign: document.getElementById('wave-campaign').value,
      wave_code: document.getElementById('wave-code').value,
      trainer: document.getElementById('wave-trainer').value,
      daily_hours: document.getElementById('wave-hours').value,
      start_date: document.getElementById('wave-start').value,
      end_date: document.getElementById('wave-end').value,
    };

    try {
      await api.createWave(waveData, reqs);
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
                <button class="btn btn-primary" onclick="window.navigate('training-daily')">Ir a Gestión Diaria →</button>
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
    contentContainer.innerHTML = '<div class="empty-state">Seleccione una Wave para gestionar la asistencia diaria.</div>';
    return;
  }

  const wave = state.training.waves.find(w => w.id === state.training.currentWaveId);

  // Load existing data for the date
  state.loading = true;
  try {
    const [participants, dayData] = await Promise.all([
      api.getWaveParticipants(wave.id),
      api.getDailyReport(wave.id, state.training.currentDate)
    ]);

    if (participants.length === 0) {
      contentContainer.innerHTML = '<div class="empty-state">Esta wave no tiene participantes asignados. Vaya a la sección de Participantes primero.</div>';
      return;
    }

    // Map existing report data to participants
    const participantsWithData = participants.map(p => {
      const att = dayData.attendance.find(a => a.agent_id === p.agent_id) || {};
      const quiz = dayData.quizzes.find(q => q.agent_id === p.agent_id) || {};
      return {
        ...p,
        attended: att.attended ?? true,
        absence_hours: att.absence_hours || 0,
        late_minutes: att.late_minutes || 0,
        note: att.note || '',
        quiz_taken: quiz.quiz_taken || false,
        quiz_score: quiz.score || 0
      };
    });

    contentContainer.innerHTML = `
            <div class="card" style="display: flex; justify-content: space-between; align-items: flex-end;">
                <div>
                    <h2>Gestión Diaria: ${wave.wave_code}</h2>
                    <p class="text-muted">Fecha de reporte:</p>
                    <input type="date" id="daily-date-picker" class="form-control" value="${state.training.currentDate}" style="width: auto; margin-top: 0.5rem;">
                </div>
                <div style="text-align: right;">
                    <p class="text-muted">Horas Wave: <strong>${wave.daily_hours}h</strong></p>
                    <button class="btn btn-primary" id="save-daily-btn">Guardar Reporte Diario</button>
                </div>
            </div>

            <div class="grid grid-3">
                <div class="card">
                    <label class="form-label">Temas Vistos Hoy</label>
                    <textarea id="daily-topics" class="form-control" rows="3" placeholder="Ej: Introducción a herramientas, CRM, etc.">${dayData.daily.topics || ''}</textarea>
                </div>
                <div class="card">
                    <label class="form-label">Novedades / Observaciones Grupales</label>
                    <textarea id="daily-news" class="form-control" rows="3" placeholder="Novedades generales del grupo...">${dayData.daily.news || ''}</textarea>
                </div>
                <div class="card">
                    <label class="form-label">Checklist de Operación</label>
                    <div id="daily-checklist" style="display: flex; flex-direction: column; gap: 0.5rem;">
                        ${['Ambiente listo', 'Acceso a herramientas', 'Coffee break tomado', 'Material entregado'].map(item => {
      const checked = (dayData.daily.checklist || []).includes(item);
      return `
                                <label style="display: flex; gap: 0.5rem; align-items: center; cursor: pointer; font-size: 0.85rem;">
                                    <input type="checkbox" class="chk-item" value="${item}" ${checked ? 'checked' : ''}>
                                    ${item}
                                </label>
                            `;
    }).join('')}
                    </div>
                </div>
            </div>

            <div class="card">
                <h3 style="margin-bottom: 1rem">Matriz de Asistencia y Quizzes</h3>
                <div class="matrix-overflow">
                    <table class="data-table matrix-table">
                        <thead>
                            <tr>
                                <th>Participante</th>
                                <th>Asistió</th>
                                <th>Ausencia (h)</th>
                                <th>Tarde (m)</th>
                                <th>Quiz</th>
                                <th>Score %</th>
                                <th>Nota</th>
                            </tr>
                        </thead>
                        <tbody id="attendance-matrix-body">
                            ${participantsWithData.map(p => `
                                <tr data-agent-id="${p.agent_id}">
                                    <td style="text-align: left;"><strong>${p.agents.name}</strong></td>
                                    <td>
                                        <label class="switch">
                                            <input type="checkbox" class="att-toggle" ${p.attended ? 'checked' : ''}>
                                            <span class="slider"></span>
                                        </label>
                                    </td>
                                    <td><input type="number" class="form-control att-hours" value="${p.absence_hours}" min="0" max="${wave.daily_hours}" style="width: 70px;"></td>
                                    <td><input type="number" class="form-control att-late" value="${p.late_minutes}" min="0" style="width: 70px;"></td>
                                    <td>
                                        <label class="switch">
                                            <input type="checkbox" class="quiz-toggle" ${p.quiz_taken ? 'checked' : ''}>
                                            <span class="slider" style="background-color: var(--primary)"></span>
                                        </label>
                                    </td>
                                    <td><input type="number" class="form-control quiz-score" value="${p.quiz_score}" min="0" max="100" style="width: 70px;" ${!p.quiz_taken ? 'disabled' : ''}></td>
                                    <td><input type="text" class="form-control att-note" value="${p.note}" placeholder="..."></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

    // Event Listeners
    document.getElementById('daily-date-picker').onchange = (e) => {
      state.training.currentDate = e.target.value;
      renderDailyView();
    };

    document.querySelectorAll('.quiz-toggle').forEach(t => {
      t.onchange = (e) => {
        const tr = e.target.closest('tr');
        tr.querySelector('.quiz-score').disabled = !e.target.checked;
      };
    });

    document.getElementById('save-daily-btn').onclick = async () => {
      const btn = document.getElementById('save-daily-btn');
      btn.disabled = true;
      btn.innerText = 'Guardando...';

      const dailyData = {
        topics: document.getElementById('daily-topics').value,
        news: document.getElementById('daily-news').value,
        checklist: Array.from(document.querySelectorAll('.chk-item:checked')).map(i => i.value)
      };

      const matrixData = Array.from(document.querySelectorAll('#attendance-matrix-body tr')).map(tr => ({
        agent_id: tr.dataset.agentId,
        attended: tr.querySelector('.att-toggle').checked,
        absence_hours: parseFloat(tr.querySelector('.att-hours').value) || 0,
        late_minutes: parseInt(tr.querySelector('.att-late').value) || 0,
        quiz_taken: tr.querySelector('.quiz-toggle').checked,
        quiz_score: parseFloat(tr.querySelector('.quiz-score').value) || 0,
        note: tr.querySelector('.att-note').value
      }));

      try {
        await api.upsertDailyReport(wave.id, state.training.currentDate, dailyData, matrixData);
        alert('Reporte diario guardado con éxito.');
      } catch (err) {
        alert('Error al guardar: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.innerText = 'Guardar Reporte Diario';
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
                                        <td><span class="status-pill ${e.status}">${e.status}</span></td>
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

  const entry = {
    wave_id: wave.id,
    subject: `[Reporte Diario] Wave ${wave.wave_code} - ${state.training.currentDate}`,
    html_body: `
            <div style="font-family: sans-serif; color: #333;">
                <h2 style="color: #6366f1;">Reporte Diario BPO Global Services</h2>
                <p>Wave: <strong>${wave.wave_code}</strong> | Formador: ${wave.trainer}</p>
                <hr>
                <p><strong>Resumen del Día:</strong></p>
                <ul>
                    <li>Asistencia: 100%</li>
                    <li>Novedades: Ninguna reportada</li>
                    <li>Quiz del día: Aprobado (Promedio 92%)</li>
                </ul>
                <p style="color: #666; font-size: 0.8rem;">Este es un correo de prueba generado por el sistema Showcase.</p>
            </div>
        `,
    recipients: ['gerencia@bpo-global.com', 'op@cliente.com'],
    status: 'draft'
  };

  await api.createOutboxEntry(entry);
  renderOutboxView();
};

window.handlePreviewEmail = (id) => {
  const email = state.training.outbox.find(e => e.id === id);
  const container = document.getElementById('email-preview-container');
  container.innerHTML = `
        <div style="margin-bottom: 1rem;">
            <span class="status-pill ${email.status}">${email.status}</span>
            <h3 style="margin-top:0.5rem">${email.subject}</h3>
            <p class="text-muted"><small>Para: ${email.recipients.join(', ')}</small></p>
        </div>
        <div class="email-preview">${email.html_body}</div>
        <div style="margin-top: 1rem; display: flex; gap: 0.5rem;">
            <button class="btn btn-primary btn-sm" onclick="alert('Demo: Correo marcado como enviado.')">Simular Envío</button>
            <button class="btn btn-secondary btn-sm" onclick="alert('Demo: Log borrado.')">Eliminar</button>
        </div>
    `;
};

// --- Global Handlers ---
window.handleDeleteReq = async (id) => {
  if (confirm('¿Eliminar requisición?')) {
    await supabase.from('requisitions').delete().eq('id', id);
    await fetchData();
  }
};

window.handleManageWave = (id) => {
  state.training.currentWaveId = id;
  navigate('training-participants');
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
