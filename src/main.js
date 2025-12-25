import './style.css'

// --- State Management ---
const state = {
  requisitions: JSON.parse(localStorage.getItem('bpo_requisitions') || '[]'),
  agents: JSON.parse(localStorage.getItem('bpo_agents') || '[]'),
  attendance: JSON.parse(localStorage.getItem('bpo_attendance') || '{}'),
  checklists: JSON.parse(localStorage.getItem('bpo_checklists') || '{}'),
  currentView: 'requisitions'
}

const saveState = () => {
  localStorage.setItem('bpo_requisitions', JSON.stringify(state.requisitions));
  localStorage.setItem('bpo_agents', JSON.stringify(state.agents));
  localStorage.setItem('bpo_attendance', JSON.stringify(state.attendance));
  localStorage.setItem('bpo_checklists', JSON.stringify(state.checklists));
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

  // Update Title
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

// --- Views Rendering ---
const renderView = (view) => {
  contentContainer.innerHTML = '';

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
        <button type="submit" class="btn btn-primary">Registrar Requisición</button>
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
              ${state.requisitions.map((r, i) => `
                <tr>
                  <td><strong>${r.role}</strong></td>
                  <td>${r.date}</td>
                  <td>${r.count}</td>
                  <td><small>${r.objective || '-'}</small></td>
                  <td><button class="btn btn-secondary btn-sm" onclick="deleteReq(${i})">Eliminar</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
      </div>
    </div>
  `;

  document.getElementById('requisition-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const newReq = {
      id: Date.now(),
      role: document.getElementById('req-role').value,
      salary: document.getElementById('req-salary').value,
      desc: document.getElementById('req-desc').value,
      count: document.getElementById('req-count').value,
      date: document.getElementById('req-date').value,
      objective: document.getElementById('req-objective').value,
    };
    state.requisitions.push(newReq);
    saveState();
    renderView('requisitions');
  });
}

// 2. Agents View
const renderAgentsView = () => {
  if (state.requisitions.length === 0) {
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
              ${state.requisitions.map(r => `<option value="${r.id}">${r.role} (${r.date})</option>`).join('')}
            </select>
          </div>
        </div>
        <button type="submit" class="btn btn-primary">Vincular Agente</button>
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
              ${state.agents.map((a, i) => {
    const req = state.requisitions.find(r => r.id == a.reqId);
    return `
                <tr>
                  <td><strong>${a.name}</strong></td>
                  <td>${a.idNumber}</td>
                  <td>${req ? req.role : 'Desconocida'}</td>
                  <td><button class="btn btn-secondary btn-sm" onclick="deleteAgent(${i})">Eliminar</button></td>
                </tr>`;
  }).join('')}
            </tbody>
          </table>
        `}
      </div>
    </div>
  `;

  document.getElementById('agent-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const newAgent = {
      id: Date.now(),
      name: document.getElementById('agent-name').value,
      idNumber: document.getElementById('agent-id').value,
      email: document.getElementById('agent-email').value,
      reqId: document.getElementById('agent-req').value
    };
    state.agents.push(newAgent);
    saveState();
    renderView('agents');
  });
}

// 3. Attendance View
const renderAttendanceView = () => {
  if (state.agents.length === 0) {
    contentContainer.innerHTML = `<div class="card empty-state">No hay agentes registrados para seguir asistencia.</div>`;
    return;
  }

  // Get current date for marking (today is default)
  const today = new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = [today, (val) => { /* logic to reload view with date */ }];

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
            ${state.requisitions.map(r => `<option value="${r.id}">${r.role} (${r.date})</option>`).join('')}
         </select>
      </div>
    </div>

    <div class="card">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
        <h2>Checklist de Calidad del Día</h2>
        <span class="status-badge" id="date-label">${today}</span>
      </div>
      <div class="checklist-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 1rem;">
        ${['Conexión Estable', 'Herramientas Activas', 'Cámara Encendida', 'Participación', 'Material Entregado'].map((item, idx) => `
          <label style="display: flex; align-items: center; gap: 0.5rem; cursor: pointer;">
            <input type="checkbox" class="quality-check" data-item="${item}" style="width: 18px; height: 18px;">
            <span style="font-size: 0.9rem;">${item}</span>
          </label>
        `).join('')}
      </div>
      <textarea id="checklist-note" class="form-control" placeholder="Nota opcional del día..." rows="2"></textarea>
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
        <tbody>
          ${state.agents.map(agent => {
    const att = state.attendance[agent.id]?.[today] || { attended: null, note: '' };
    const history = Object.values(state.attendance[agent.id] || {}).filter(day => day.attended === true).length;

    return `
            <tr>
              <td>
                <div style="display: flex; flex-direction: column;">
                  <span style="font-weight: 600;">${agent.name}</span>
                  <small style="color: var(--text-muted)">${agent.idNumber}</small>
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
  }).join('')}
        </tbody>
      </table>
      <div style="margin-top: 1.5rem; display: flex; justify-content: flex-end;">
         <button class="btn btn-primary" id="save-attendance">Guardar Seguimiento Diario</button>
      </div>
    </div>
  `;

  // Handle Event Listeners
  const dateInput = document.getElementById('attendance-date');
  dateInput.addEventListener('change', () => {
    // In a real app we would reload with this date's data
    const newDate = dateInput.value;
    document.getElementById('date-label').textContent = newDate;
  });

  document.querySelectorAll('.attendance-marker').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const agentId = btn.dataset.agent;
      const val = btn.dataset.val === 'true';

      // Update UI feedback
      const row = btn.parentElement;
      row.querySelectorAll('.attendance-marker').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  document.getElementById('save-attendance').addEventListener('click', () => {
    const selDate = dateInput.value;

    // Save Attendance
    document.querySelectorAll('.attendance-marker.active').forEach(marker => {
      const agentId = marker.dataset.agent;
      const attended = marker.dataset.val === 'true';
      const noteInput = document.querySelector(`.agent-note[data-agent="${agentId}"]`);
      const note = noteInput ? noteInput.value : '';

      if (!state.attendance[agentId]) state.attendance[agentId] = {};
      state.attendance[agentId][selDate] = { attended, note };
    });

    // Save Checklist
    const checks = Array.from(document.querySelectorAll('.quality-check'))
      .filter(c => c.checked)
      .map(c => c.dataset.item);
    const dayNote = document.getElementById('checklist-note').value;
    state.checklists[selDate] = { items: checks, note: dayNote };

    saveState();
    alert(`Asistencias para el día ${selDate} guardadas correctamente.`);
    renderView('attendance');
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
            ${state.requisitions.map(r => `<option value="${r.id}">${r.role} (${r.date})</option>`).join('')}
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

    const filteredAgents = state.agents.filter(a => a.reqId == reqId);
    if (filteredAgents.length === 0) {
      document.getElementById('matrix-container').innerHTML = '<p class="empty-state">No hay agentes vinculados a esta requisición.</p>';
      return;
    }

    // Get all unique dates from attendance records for these agents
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
                <small>${agent.idNumber}</small>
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

// 4. Export View
const renderExportView = () => {
  contentContainer.innerHTML = `
    <div class="card">
      <h2 style="margin-bottom: 1rem">Consolidado Final</h2>
      <p style="color: var(--text-muted); margin-bottom: 2rem;">Este paquete contiene toda la información de requisiciones, agentes vinculados y su historial de asistencia para ser enviado al sistema de automatización.</p>
      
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
          <div style="font-size: 2rem; font-weight: 700;">${Object.keys(state.attendance).length}</div>
          <div style="font-size: 0.8rem; color: var(--text-muted)">Seguimientos</div>
        </div>
      </div>

      <div class="form-group">
        <label class="form-label">Webhook URL (Opcional para el demo)</label>
        <input type="text" id="webhook-url" class="form-control" placeholder="https://hook.make.com/...">
      </div>
      
      <div style="display: flex; gap: 1rem;">
        <button class="btn btn-primary" id="finalize-all">Finalizar y Enviar a Webhook</button>
        <button class="btn btn-secondary" id="download-json">Descargar JSON</button>
      </div>
    </div>

    <div class="card">
      <h2 style="margin-bottom: 1rem">Previsualización de Datos</h2>
      <pre style="background: #000; padding: 1rem; border-radius: 8px; font-size: 0.85rem; max-height: 400px; overflow: auto; color: #10b981;">
${JSON.stringify({ requisitions: state.requisitions, agents: state.agents, attendance: state.attendance, checklists: state.checklists }, null, 2)}
      </pre>
    </div>
  `;

  document.getElementById('finalize-all').addEventListener('click', async () => {
    const data = {
      timestamp: new Date().toISOString(),
      requisitions: state.requisitions,
      agents: state.agents,
      attendance: state.attendance,
      checklists: state.checklists
    };

    console.log('Final Data Package:', data);
    alert('Paquete de datos generado. En un entorno real, esto se enviaría al webhook especificado.');
  });

  document.getElementById('download-json').addEventListener('click', () => {
    const data = {
      requisitions: state.requisitions,
      agents: state.agents,
      attendance: state.attendance,
      checklists: state.checklists
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bpo_data_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
  });
}

// --- Global Actions ---
window.deleteReq = (index) => {
  if (confirm('¿Seguro que deseas eliminar esta requisición?')) {
    state.requisitions.splice(index, 1);
    saveState();
    renderView('requisitions');
  }
}

window.deleteAgent = (index) => {
  if (confirm('¿Seguro que deseas eliminar este agente?')) {
    state.agents.splice(index, 1);
    saveState();
    renderView('agents');
  }
}

// --- Initialization ---
navItems.forEach(item => {
  item.addEventListener('click', () => navigate(item.dataset.view));
});

document.getElementById('current-date').textContent = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric'
}).format(new Date());

navigate('requisitions');
