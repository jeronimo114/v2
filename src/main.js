import './style.css'
import { supabase } from './supabase'

// --- State Management ---
const state = {
  requisitions: [],
  agents: [],
  attendance: {}, // { agentId: { date: { attended: true, note: '' } } }
  checklists: {},  // { date: { items: [], note: '' } }
  currentView: 'requisitions',
  loading: false
}

// Data fetching
const fetchData = async () => {
  state.loading = true;
  updateLoadingUI();

  try {
    const [reqs, ags, atts, chks] = await Promise.all([
      supabase.from('requisitions').select('*').order('created_at', { ascending: false }),
      supabase.from('agents').select('*'),
      supabase.from('attendance').select('*'),
      supabase.from('checklists').select('*')
    ]);

    state.requisitions = reqs.data || [];
    state.agents = ags.data || [];

    // Transform flat attendance to nested object
    state.attendance = {};
    (atts.data || []).forEach(row => {
      if (!state.attendance[row.agent_id]) state.attendance[row.agent_id] = {};
      state.attendance[row.agent_id][row.attendance_date] = {
        attended: row.attended,
        note: row.note,
        id: row.id // store original id for updates if needed
      };
    });

    // Transform flat checklists to object
    state.checklists = {};
    (chks.data || []).forEach(row => {
      state.checklists[row.check_date] = { items: row.items, note: row.note };
    });

  } catch (error) {
    console.error('Error fetching data:', error);
    alert('Error al cargar datos de Supabase.');
  } finally {
    state.loading = false;
    updateLoadingUI();
    renderView(state.currentView);
  }
}

const updateLoadingUI = () => {
  const container = document.getElementById('content-container');
  if (state.loading && container.innerHTML === '') {
    container.innerHTML = '<div class="empty-state">Conectando con Supabase...</div>';
  }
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

  const titles = {
    requisitions: 'Gestión de Requisiciones',
    agents: 'Registro de Agentes',
    attendance: 'Seguimiento de Asistencia',
    consolidated: 'Consolidados por Requisición',
    export: 'Exportar Datos'
  };
  viewTitle.textContent = titles[view] || 'BPO Services';

  renderView(view);
}

const renderView = (view) => {
  contentContainer.innerHTML = '';
  if (state.loading) {
    contentContainer.innerHTML = '<div class="empty-state">Cargando datos...</div>';
    return;
  }

  switch (view) {
    case 'requisitions': renderRequisitionsView(); break;
    case 'agents': renderAgentsView(); break;
    case 'attendance': renderAttendanceView(); break;
    case 'consolidated': renderConsolidatedView(); break;
    case 'export': renderExportView(); break;
  }
}

// 1. Requisitions View
const renderRequisitionsView = () => {
  contentContainer.innerHTML = `
    <div class="card">
      <h2 style="margin-bottom: 1.5rem">Nueva Requisición</h2>
      <form id="requisition-form">
        <div class="grid grid-2">
          <div class="form-group">
            <label class="form-label">Perfil / Nombre del cargo</label>
            <input type="text" id="req-role" class="form-control" placeholder="Ej: Agente Bilingüe" required>
          </div>
          <div class="form-group">
            <label class="form-label">Salario</label>
            <input type="number" id="req-salary" class="form-control" placeholder="Ej: 2500000" required>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Descripción del cargo</label>
          <textarea id="req-desc" class="form-control" rows="3" placeholder="Detalles de la posición..."></textarea>
        </div>
        <div class="grid grid-2">
          <div class="form-group">
            <label class="form-label">Cantidad de agentes requeridos</label>
            <input type="number" id="req-count" class="form-control" required min="1">
          </div>
          <div class="form-group">
            <label class="form-label">Fecha de ingreso única</label>
            <input type="date" id="req-date" class="form-control" required>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Objetivo (RRHH)</label>
          <input type="text" id="req-objective" class="form-control" placeholder="Ej: Reemplazo por rotación">
        </div>
        <button type="submit" class="btn btn-primary" id="req-submit">Registrar Requisición</button>
      </form>
    </div>

    <div class="card">
      <h2 style="margin-bottom: 1rem">Requisiciones Activas</h2>
      <div id="requisitions-list">
        ${state.requisitions.length === 0 ? '<p class="empty-state">No hay requisiciones registradas.</p>' : `
          <table class="data-table">
            <thead>
              <tr>
                <th>Cargo</th>
                <th>Fecha Ingreso</th>
                <th>Cupos</th>
                <th>Objetivo</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              ${state.requisitions.map((r) => `
                <tr>
                  <td><strong>${r.role}</strong></td>
                  <td>${r.start_date || r.date || '-'}</td>
                  <td>${r.agents_count || r.count || 0}</td>
                  <td><small>${r.objective || '-'}</small></td>
                  <td><button class="btn btn-secondary btn-sm" onclick="deleteReq('${r.id}')">Eliminar</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
      </div>
    </div>
  `;

  document.getElementById('requisition-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('req-submit');
    btn.disabled = true;
    btn.innerText = 'Guardando...';

    const newReq = {
      role: document.getElementById('req-role').value,
      salary: document.getElementById('req-salary').value,
      description: document.getElementById('req-desc').value,
      agents_count: document.getElementById('req-count').value,
      start_date: document.getElementById('req-date').value,
      objective: document.getElementById('req-objective').value,
    };

    const { error } = await supabase.from('requisitions').insert([newReq]);
    if (error) alert('Error: ' + error.message);
    else await fetchData();
  });
}

// 2. Agents View
const renderAgentsView = () => {
  if (state.requisitions.length === 0 && !state.loading) {
    contentContainer.innerHTML = `<div class="card empty-state">Primero debes crear una requisición para vincular agentes.</div>`;
    return;
  }

  contentContainer.innerHTML = `
    <div class="card">
      <h2 style="margin-bottom: 1.5rem">Registrar Agente</h2>
      <form id="agent-form">
        <div class="grid grid-2">
          <div class="form-group">
            <label class="form-label">Nombre Completo</label>
            <input type="text" id="agent-name" class="form-control" required>
          </div>
          <div class="form-group">
            <label class="form-label">Cédula</label>
            <input type="text" id="agent-id" class="form-control" required>
          </div>
        </div>
        <div class="grid grid-2">
          <div class="form-group">
            <label class="form-label">Correo Electrónico</label>
            <input type="email" id="agent-email" class="form-control" required>
          </div>
          <div class="form-group">
            <label class="form-label">Requisición Asociada</label>
            <select id="agent-req" class="form-control" required>
              <option value="">Seleccione...</option>
              ${state.requisitions.map(r => `<option value="${r.id}">${r.role} (${r.start_date || r.date})</option>`).join('')}
            </select>
          </div>
        </div>
        <button type="submit" class="btn btn-primary" id="agent-submit">Vincular Agente</button>
      </form>
    </div>

    <div class="card">
      <h2 style="margin-bottom: 1rem">Agentes en Formación</h2>
      <div id="agents-list">
        ${state.agents.length === 0 ? '<p class="empty-state">No hay agentes vinculados.</p>' : `
          <table class="data-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Cédula</th>
                <th>Requisición</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              ${state.agents.map((a) => {
    const req = state.requisitions.find(r => r.id == a.requisition_id);
    return `
                <tr>
                  <td><strong>${a.name}</strong></td>
                  <td>${a.id_number}</td>
                  <td>${req ? req.role : 'Desconocida'}</td>
                  <td><button class="btn btn-secondary btn-sm" onclick="deleteAgent('${a.id}')">Eliminar</button></td>
                </tr>`;
  }).join('')}
            </tbody>
          </table>
        `}
      </div>
    </div>
  `;

  document.getElementById('agent-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('agent-submit');
    btn.disabled = true;

    const newAgent = {
      name: document.getElementById('agent-name').value,
      id_number: document.getElementById('agent-id').value,
      email: document.getElementById('agent-email').value,
      requisition_id: document.getElementById('agent-req').value
    };

    const { error } = await supabase.from('agents').insert([newAgent]);
    if (error) alert('Error: ' + error.message);
    else await fetchData();
  });
}

// 3. Attendance View
const renderAttendanceView = () => {
  if (state.agents.length === 0) {
    contentContainer.innerHTML = `<div class="card empty-state">No hay agentes registrados para seguir asistencia.</div>`;
    return;
  }

  const today = new Date().toISOString().split('T')[0];

  contentContainer.innerHTML = `
    <div class="top-actions" style="margin-bottom: 2rem; display: flex; align-items: flex-end; gap: 1rem;">
      <div class="form-group" style="margin-bottom: 0">
        <label class="form-label">Día de Seguimiento</label>
        <input type="date" id="attendance-date" class="form-control" value="${today}">
      </div>
      <div class="form-group" style="margin-bottom: 0">
        <label class="form-label">Filtrar por Requisición</label>
         <select id="filter-req" class="form-control">
            <option value="all">Todos los grupos</option>
            ${state.requisitions.map(r => `<option value="${r.id}">${r.role} (${r.start_date})</option>`).join('')}
         </select>
      </div>
    </div>

    <div class="card">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
        <h2>Checklist de Calidad del Día</h2>
        <span class="status-badge" id="date-label">${today}</span>
      </div>
      <div class="checklist-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 1rem;">
        ${['Conexión Estable', 'Herramientas Activas', 'Cámara Encendida', 'Participación', 'Material Entregado'].map((item) => {
    const dayChk = state.checklists[today]?.items || [];
    const isChecked = dayChk.includes(item);
    return `
          <label style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer;">
            <input type="checkbox" class="quality-check" data-item="${item}" ${isChecked ? 'checked' : ''} style="width: 18px; height: 18px;">
            <span style="font-size: 0.9rem;">${item}</span>
          </label>`;
  }).join('')}
      </div>
      <textarea id="checklist-note" class="form-control" placeholder="Nota opcional del día..." rows="2">${state.checklists[today]?.note || ''}</textarea>
    </div>

    <div class="card">
      <h2 style="margin-bottom: 1rem">Marcación de Asistencia</h2>
      <table class="data-table">
        <thead>
          <tr>
            <th>Agente</th>
            <th>Asistencia</th>
            <th>Nota Opcional</th>
            <th>Consolidado</th>
          </tr>
        </thead>
        <tbody id="attendance-tbody">
          ${renderAttendanceRows(today)}
        </tbody>
      </table>
      <div style="margin-top: 1.5rem; display: flex; justify-content: flex-end;">
         <button class="btn btn-primary" id="save-attendance">Guardar Seguimiento Diario</button>
      </div>
    </div>
  `;

  // Attach dynamic row events
  attachAttendanceEvents();

  document.getElementById('save-attendance').addEventListener('click', async () => {
    const selDate = document.getElementById('attendance-date').value;
    const records = [];

    document.querySelectorAll('.attendance-marker.active').forEach(marker => {
      const agentId = marker.dataset.agent;
      const attended = marker.dataset.val === 'true';
      const noteInput = document.querySelector(`.agent-note[data-agent="${agentId}"]`);
      records.push({
        agent_id: agentId,
        attendance_date: selDate,
        attended: attended,
        note: noteInput ? noteInput.value : ''
      });
    });

    if (records.length === 0) { alert('No hay marcaciones para guardar.'); return; }

    // Upsert attendance
    const { error: attError } = await supabase.from('attendance').upsert(records, { onConflict: 'agent_id, attendance_date' });

    // Save Checklist
    const checks = Array.from(document.querySelectorAll('.quality-check'))
      .filter(c => c.checked)
      .map(c => c.dataset.item);
    const dayNote = document.getElementById('checklist-note').value;
    const { error: chkError } = await supabase.from('checklists').upsert({
      check_date: selDate,
      items: checks,
      note: dayNote
    }, { onConflict: 'check_date' });

    if (attError || chkError) alert('Error al guardar datos.');
    else {
      alert('Datos guardados en Supabase.');
      await fetchData();
    }
  });
}

const renderAttendanceRows = (date) => {
  return state.agents.map(agent => {
    const att = state.attendance[agent.id]?.[date] || { attended: null, note: '' };
    const history = Object.values(state.attendance[agent.id] || {}).filter(day => day.attended === true).length;

    return `
    <tr>
      <td>
        <div style="display: flex; flex-direction: column;">
          <span style="font-weight: 600;">${agent.name}</span>
          <small style="color: var(--text-muted)">${agent.id_number}</small>
        </div>
      </td>
      <td>
        <div style="display: flex; gap: 0.5rem;">
          <button class="attendance-marker marker-yes ${att.attended === true ? 'active' : ''}" 
                  data-agent="${agent.id}" data-val="true">SÍ</button>
          <button class="attendance-marker marker-no ${att.attended === false ? 'active' : ''}" 
                  data-agent="${agent.id}" data-val="false">NO</button>
        </div>
      </td>
      <td>
        <input type="text" class="form-control agent-note" 
               data-agent="${agent.id}" value="${att.note || ''}" 
               placeholder="Escribir nota..." style="padding: 0.4rem 0.8rem; font-size: 0.85rem">
      </td>
      <td>
        <span class="status-badge">${history} días</span>
      </td>
    </tr>`;
  }).join('');
}

const attachAttendanceEvents = () => {
  document.querySelectorAll('.attendance-marker').forEach(btn => {
    btn.onclick = () => {
      const parent = btn.parentElement;
      parent.querySelectorAll('.attendance-marker').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    };
  });
}

// 4. Consolidated Matrix View
const renderConsolidatedView = () => {
  if (state.requisitions.length === 0) {
    contentContainer.innerHTML = `<div class="card empty-state">No hay datos suficientes para generar consolidados.</div>`;
    return;
  }

  contentContainer.innerHTML = `
    <div class="card">
      <div style="display: flex; gap: 1rem; align-items: flex-end; margin-bottom: 2rem;">
        <div class="form-group" style="margin-bottom: 0; flex: 1;">
          <label class="form-label">Seleccionar Requisición</label>
          <select id="consolidated-req" class="form-control">
            <option value="">Seleccione grupo...</option>
            ${state.requisitions.map(r => `<option value="${r.id}">${r.role} (${r.start_date})</option>`).join('')}
          </select>
        </div>
        <button class="btn btn-secondary" onclick="window.print()">Imprimir Reporte</button>
      </div>
      
      <div id="matrix-container" class="matrix-overflow">
        <p class="empty-state">Selecciona una requisición para ver el detalle de asistencia.</p>
      </div>
    </div>
  `;

  document.getElementById('consolidated-req').addEventListener('change', (e) => {
    const reqId = e.target.value;
    if (!reqId) return;

    const filteredAgents = state.agents.filter(a => a.requisition_id == reqId);
    if (filteredAgents.length === 0) {
      document.getElementById('matrix-container').innerHTML = '<p class="empty-state">No hay agentes vinculados a esta requisición.</p>';
      return;
    }

    const dates = new Set();
    filteredAgents.forEach(a => {
      if (state.attendance[a.id]) {
        Object.keys(state.attendance[a.id]).forEach(d => dates.add(d));
      }
    });

    const sortedDates = Array.from(dates).sort();

    document.getElementById('matrix-container').innerHTML = `
      <table class="data-table matrix-table">
        <thead>
          <tr>
            <th style="position: sticky; left: 0; background: var(--bg-card); z-index: 5;">Agente</th>
            ${sortedDates.map(d => `<th>${d.split('-').slice(1).reverse().join('/')}</th>`).join('')}
            <th>Total Días</th>
          </tr>
        </thead>
        <tbody>
          ${filteredAgents.map(agent => {
      let count = 0;
      return `
            <tr>
              <td style="position: sticky; left: 0; background: var(--bg-card); z-index: 5;">
                <strong>${agent.name}</strong><br>
                <small>${agent.id_number}</small>
              </td>
              ${sortedDates.map(d => {
        const att = state.attendance[agent.id]?.[d];
        const isYes = att?.attended === true;
        if (isYes) count++;
        return `<td>
                  ${att ? (isYes ? '<span class="text-success">✔</span>' : '<span class="text-danger">✖</span>') : '-'}
                </td>`;
      }).join('')}
              <td><strong>${count}</strong></td>
            </tr>`;
    }).join('')}
        </tbody>
      </table>
    `;
  });
}

// 5. Export View
const renderExportView = () => {
  contentContainer.innerHTML = `
    <div class="card">
      <h2 style="margin-bottom: 1rem">Consolidado Final</h2>
      <p style="color: var(--text-muted); margin-bottom: 2rem;">Paquete completo con datos de Supabase.</p>
      
      <div class="grid grid-3" style="margin-bottom: 2rem">
        <div class="stat-card" style="background: var(--glass); padding: 1.5rem; border-radius: 12px; text-align: center;">
          <div style="font-size: 2rem; font-weight: 700;">${state.requisitions.length}</div>
          <div style="font-size: 0.8rem; color: var(--text-muted)">Requisiciones</div>
        </div>
        <div class="stat-card" style="background: var(--glass); padding: 1.5rem; border-radius: 12px; text-align: center;">
          <div style="font-size: 2rem; font-weight: 700;">${state.agents.length}</div>
          <div style="font-size: 0.8rem; color: var(--text-muted)">Agentes</div>
        </div>
        <div class="stat-card" style="background: var(--glass); padding: 1.5rem; border-radius: 12px; text-align: center;">
          <div style="font-size: 2rem; font-weight: 700;">${Object.values(state.attendance).reduce((acc, curr) => acc + Object.keys(curr).length, 0)}</div>
          <div style="font-size: 0.8rem; color: var(--text-muted)">Seguimientos</div>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Webhook URL</label>
        <input type="text" id="webhook-url" class="form-control" placeholder="https://hook.make.com/...">
      </div>
      
      <div style="display: flex; gap: 1rem;">
        <button class="btn btn-primary" id="finalize-all">Enviar a Webhook</button>
        <button class="btn btn-secondary" id="download-json">Bajar JSON</button>
      </div>
    </div>

    <div class="card">
      <h2 style="margin-bottom: 1rem">Data Cloud Preview</h2>
      <pre style="background: #000; padding: 1rem; border-radius: 8px; font-size: 0.85rem; max-height: 400px; overflow: auto; color: #10b981;">
${JSON.stringify({ requisitions: state.requisitions, agents: state.agents, attendance: state.attendance, checklists: state.checklists }, null, 2)}
      </pre>
    </div>
  `;

  document.getElementById('finalize-all').addEventListener('click', async (e) => {
    const webhookUrl = document.getElementById('webhook-url').value;
    if (!webhookUrl) return alert('Pon un webhook.');

    const data = {
      timestamp: new Date().toISOString(),
      requisitions: state.requisitions,
      agents: state.agents,
      attendance: state.attendance,
      checklists: state.checklists
    };

    try {
      e.target.innerText = 'Enviando...';
      await fetch(webhookUrl, { method: 'POST', mode: 'no-cors', body: JSON.stringify(data) });
      alert('Enviado.');
    } catch { alert('Error.'); }
    finally { e.target.innerText = 'Enviar a Webhook'; }
  });
}

// --- Global Actions (attached as window properties for the onclick handlers in HTML strings) ---
window.deleteReq = async (id) => {
  if (confirm('Eliminar?')) {
    const { error } = await supabase.from('requisitions').delete().eq('id', id);
    if (error) alert(error.message);
    else await fetchData();
  }
}

window.deleteAgent = async (id) => {
  if (confirm('Eliminar?')) {
    const { error } = await supabase.from('agents').delete().eq('id', id);
    if (error) alert(error.message);
    else await fetchData();
  }
}

// --- Initialization ---
navItems.forEach(item => {
  item.addEventListener('click', () => navigate(item.dataset.view));
});

document.getElementById('current-date').textContent = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
}).format(new Date());

// Kickstart
fetchData();
navigate('requisitions');
