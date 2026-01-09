const formatCurrency = (value) => {
  const amount = Number(value) || 0;
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(amount);
};

const formatDate = (dateStr) => {
  if (!dateStr) return '';
  const date = new Date(`${dateStr}T00:00:00`);
  return new Intl.DateTimeFormat('es-CO', {
    year: 'numeric',
    month: 'short',
    day: '2-digit'
  }).format(date);
};

const stripNonAscii = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[^\x00-\x7F]/g, '');

const escapePdfText = (value) =>
  stripNonAscii(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const buildSimplePdf = ({ title, lines }) => {
  const safeTitle = escapePdfText(title);
  const safeLines = lines.map(escapePdfText);

  const contentLines = [
    'BT',
    '/F1 16 Tf',
    '50 760 Td',
    `(${safeTitle}) Tj`,
    'ET',
    'BT',
    '/F1 11 Tf',
    '50 730 Td',
    ...safeLines.flatMap((line, index) => {
      if (index === 0) return [`(${line}) Tj`, '0 -16 Td'];
      return [`(${line}) Tj`, '0 -16 Td'];
    }),
    'ET'
  ].join('\n');

  const objects = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj');
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj'
  );
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj');
  objects.push(
    `5 0 obj\n<< /Length ${contentLines.length} >>\nstream\n${contentLines}\nendstream\nendobj`
  );

  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  objects.forEach((obj) => {
    offsets.push(pdf.length);
    pdf += `${obj}\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n`;
  pdf += '0000000000 65535 f \n';
  offsets.slice(1).forEach((offset) => {
    const padded = String(offset).padStart(10, '0');
    pdf += `${padded} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF`;

  return btoa(pdf);
};

export const buildDailyReportHtml = ({
  wave,
  dayLog,
  headcount,
  participantsCount,
  projectedTotals,
  actualTotals
}) => {
  const reportDate = formatDate(dayLog.date);
  return `
    <div style="font-family: 'Outfit', sans-serif; color: #0f172a;">
      <h2 style="margin-bottom: 0.5rem; color: #4338ca;">Reporte Diario de Formacion</h2>
      <p><strong>Wave:</strong> ${wave.wave_code} | <strong>Campana:</strong> ${wave.campaign}</p>
      <p><strong>Formador:</strong> ${wave.trainer} | <strong>Fecha:</strong> ${reportDate}</p>
      <p><strong>Agentes (proyeccion):</strong> ${headcount}</p>
      <p><strong>Participantes registrados:</strong> ${participantsCount}</p>
      <hr style="margin: 1.5rem 0; border: none; border-top: 1px solid #e2e8f0;">
      <h3 style="margin-bottom: 0.5rem;">Totales de Nomina</h3>
      <ul style="padding-left: 1.25rem; margin: 0 0 1rem;">
        <li><strong>Proyectado:</strong> ${formatCurrency(projectedTotals.totalAmount)}</li>
        <li><strong>Actual:</strong> ${formatCurrency(actualTotals.totalAmount)}</li>
      </ul>
      <h3 style="margin-bottom: 0.5rem;">Resumen del Dia</h3>
      <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem;">
        <thead>
          <tr>
            <th style="text-align: left; padding: 0.5rem; border-bottom: 1px solid #e2e8f0;">Planeadas</th>
            <th style="text-align: left; padding: 0.5rem; border-bottom: 1px solid #e2e8f0;">Trabajadas</th>
            <th style="text-align: left; padding: 0.5rem; border-bottom: 1px solid #e2e8f0;">Ausencia</th>
            <th style="text-align: left; padding: 0.5rem; border-bottom: 1px solid #e2e8f0;">Notas</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="padding: 0.5rem; border-bottom: 1px solid #e2e8f0;">${dayLog.planned_hours}</td>
            <td style="padding: 0.5rem; border-bottom: 1px solid #e2e8f0;">${dayLog.hours_worked}</td>
            <td style="padding: 0.5rem; border-bottom: 1px solid #e2e8f0;">${dayLog.absence_hours}</td>
            <td style="padding: 0.5rem; border-bottom: 1px solid #e2e8f0;">${dayLog.notes || 'Sin novedades'}</td>
          </tr>
        </tbody>
      </table>
      <p style="margin-top: 1rem; color: #64748b; font-size: 0.8rem;">Demo: este correo se genera automaticamente al cerrar el dia.</p>
    </div>
  `;
};

export const buildDailyReportPdf = ({
  wave,
  dayLog,
  headcount,
  participantsCount,
  projectedTotals,
  actualTotals
}) => {
  const title = `Reporte diario Wave ${wave.wave_code}`;
  const lines = [
    `Fecha: ${formatDate(dayLog.date)}`,
    `Campana: ${wave.campaign}`,
    `Formador: ${wave.trainer}`,
    `Agentes proyeccion: ${headcount}`,
    `Participantes registrados: ${participantsCount}`,
    `Proyectado: ${formatCurrency(projectedTotals.totalAmount)}`,
    `Actual: ${formatCurrency(actualTotals.totalAmount)}`,
    `Horas planeadas: ${dayLog.planned_hours}`,
    `Horas trabajadas: ${dayLog.hours_worked}`,
    `Ausencia (h): ${dayLog.absence_hours}`,
    `Notas: ${dayLog.notes || 'Sin novedades'}`
  ];

  return buildSimplePdf({ title, lines });
};
