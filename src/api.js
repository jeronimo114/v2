import { supabase } from './supabase'
import { isColombiaHoliday } from './holidays'
import { computeDayPayroll, computePayrollTotals } from './payroll'
import { buildDailyReportHtml, buildDailyReportPdf } from './reporting'

/**
 * API Layer for BPO Global Services Showcase
 * Centralizes all Supabase interactions and business logic transformations.
 */

// --- WAVES ---
export const getWaves = async () => {
    const { data, error } = await supabase
        .from('training_waves')
        .select('*, training_wave_requisitions(requisition_id)')
        .order('created_at', { ascending: false });
    if (error) throw error;
    return data;
};

export const createWave = async (waveData, requisitionIds, surchargeRules = [], generateChecklistNow = false) => {
    // 1. Create Wave
    const { data: wave, error: waveErr } = await supabase
        .from('training_waves')
        .insert([waveData])
        .select()
        .single();

    if (waveErr) throw waveErr;

    // 2. Associate Requisitions
    if (requisitionIds && requisitionIds.length > 0) {
        const associations = requisitionIds.map(reqId => ({
            wave_id: wave.id,
            requisition_id: reqId
        }));
        const { error: assocErr } = await supabase
            .from('training_wave_requisitions')
            .insert(associations);
        if (assocErr) throw assocErr;
    }

    // 3. Surcharge rules
    if (surchargeRules.length > 0) {
        const rulesToInsert = surchargeRules.map(rule => ({
            ...rule,
            wave_id: wave.id
        }));
        const { error: rulesErr } = await supabase
            .from('surcharge_rules')
            .insert(rulesToInsert);
        if (rulesErr) throw rulesErr;
    }

    // 4. Generate checklist
    if (generateChecklistNow) {
        await generateChecklist(wave.id, wave.start_date, wave.end_date);
    }

    return wave;
};

// --- PARTICIPANTS ---
export const getAgentsByStatus = async (status) => {
    const { data, error } = await supabase
        .from('agents')
        .select('*')
        .eq('lifecycle_status', status);
    if (error) throw error;
    return data;
};

export const getWaveParticipants = async (waveId) => {
    const { data, error } = await supabase
        .from('training_participants')
        .select('*, agents(*)')
        .eq('wave_id', waveId);
    if (error) throw error;
    return data;
};

export const addParticipantToWave = async (waveId, agentId) => {
    // 1. Add to participants
    const { error: partErr } = await supabase
        .from('training_participants')
        .insert([{ wave_id: waveId, agent_id: agentId, status: 'active' }]);
    if (partErr) throw partErr;

    // 2. Update agent status
    const { error: agentErr } = await supabase
        .from('agents')
        .update({ lifecycle_status: 'in_training' })
        .eq('id', agentId);
    if (agentErr) throw agentErr;
};

export const removeParticipantFromWave = async (waveId, agentId) => {
    // 1. Remove from participants
    const { error: partErr } = await supabase
        .from('training_participants')
        .delete()
        .eq('wave_id', waveId)
        .eq('agent_id', agentId);
    if (partErr) throw partErr;

    // 2. Revert agent status
    const { error: agentErr } = await supabase
        .from('agents')
        .update({ lifecycle_status: 'selected' })
        .eq('id', agentId);
    if (agentErr) throw agentErr;
};

// --- DAILY MANAGEMENT ---
export const getDailyReport = async (waveId, date) => {
    const [daily, attendance, quizzes] = await Promise.all([
        supabase.from('training_wave_daily').select('*').eq('wave_id', waveId).eq('date', date).maybeSingle(),
        supabase.from('training_attendance').select('*').eq('wave_id', waveId).eq('date', date),
        supabase.from('training_quiz_results').select('*').eq('wave_id', waveId).eq('date', date)
    ]);

    return {
        daily: daily.data || { topics: '', news: '', checklist: [] },
        attendance: attendance.data || [],
        quizzes: quizzes.data || []
    };
};

export const upsertDailyReport = async (waveId, date, dailyData, participantsData) => {
    // 1. Wave Daily Info
    const { error: dailyErr } = await supabase
        .from('training_wave_daily')
        .upsert({ ...dailyData, wave_id: waveId, date }, { onConflict: 'wave_id, date' });
    if (dailyErr) throw dailyErr;

    // 2. Attendance & Quizzes (Batch)
    const attendance = participantsData.map(p => ({
        wave_id: waveId,
        agent_id: p.agent_id,
        date,
        attended: p.attended,
        absence_hours: p.absence_hours || 0,
        late_minutes: p.late_minutes || 0,
        note: p.note || ''
    }));

    const quizzes = participantsData.map(p => ({
        wave_id: waveId,
        agent_id: p.agent_id,
        date,
        quiz_taken: p.quiz_taken,
        score: p.quiz_score || 0
    }));

    const { error: attErr } = await supabase.from('training_attendance').upsert(attendance, { onConflict: 'wave_id, agent_id, date' });
    if (attErr) throw attErr;

    const { error: quizErr } = await supabase.from('training_quiz_results').upsert(quizzes, { onConflict: 'wave_id, agent_id, date' });
    if (quizErr) throw quizErr;
};

// --- OUTBOX & EMAILS ---
export const getOutbox = async (waveId) => {
    let query = supabase.from('email_logs').select('*').order('created_at', { ascending: false });
    if (waveId) query = query.eq('wave_id', waveId);
    const { data, error } = await query;
    if (error) throw error;
    return data;
};

export const createOutboxEntry = async (data) => {
    const { data: entry, error } = await supabase
        .from('email_logs')
        .insert([data])
        .select()
        .single();
    if (error) throw error;
    return entry;
};

// --- CLOSURE & METRICS ---
export const closeWave = async (waveId, finalStatusMap) => {
    // finalStatusMap: { agentId: { status, score } }
    const promises = Object.entries(finalStatusMap).map(async ([agentId, data]) => {
        // 1. Update participant
        await supabase.from('training_participants')
            .update({ status: data.status, final_score: data.score })
            .eq('wave_id', waveId)
            .eq('agent_id', agentId);

        // 2. Update agent lifecycle
        const lifecycle = data.status === 'passed' ? 'ready_to_hire' : 'rejected';
        await supabase.from('agents').update({ lifecycle_status: lifecycle }).eq('id', agentId);
    });

    await Promise.all(promises);

    // 3. Mark wave as finished
    await supabase.from('training_waves').update({ status: 'finalizada' }).eq('id', waveId);
};

// --- PAYROLL & CHECKLIST ---
const WORKING_DAYS_DEFAULT_MASK = 63; // Mon-Sat

const toDate = (dateStr) => new Date(`${dateStr}T00:00:00`);

const formatDate = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getDayMask = (date) => {
    const day = date.getDay(); // 0=Sun, 1=Mon
    const index = day === 0 ? 6 : day - 1;
    return 1 << index;
};

export const getWaveDayLogs = async (waveId) => {
    const { data, error } = await supabase
        .from('wave_day_logs')
        .select('*')
        .eq('wave_id', waveId)
        .order('date', { ascending: true });
    if (error) throw error;
    return data || [];
};

export const getSurchargeRules = async (waveId) => {
    const { data, error } = await supabase
        .from('surcharge_rules')
        .select('*')
        .eq('wave_id', waveId)
        .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
};

export const generateChecklist = async (waveId, startDate, endDate) => {
    const { data: wave, error: waveErr } = await supabase
        .from('training_waves')
        .select('*')
        .eq('id', waveId)
        .single();
    if (waveErr) throw waveErr;

    const { data: rules, error: rulesErr } = await supabase
        .from('surcharge_rules')
        .select('*')
        .eq('wave_id', waveId);
    if (rulesErr) throw rulesErr;

    const plannedHours = Number(wave.planned_hours_per_day || wave.daily_hours || 0);
    const workingMask = Number(wave.working_days_mask) || WORKING_DAYS_DEFAULT_MASK;
    const includeHolidays = !!wave.include_holidays;

    const start = toDate(startDate);
    const end = toDate(endDate);
    const logs = [];

    for (let date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
        const dateStr = formatDate(date);
        const isSunday = date.getDay() === 0;
        const isHoliday = isColombiaHoliday(dateStr);
        const isWorkingDay = (workingMask & getDayMask(date)) !== 0;

        if (!isWorkingDay) continue;
        if (isHoliday && !includeHolidays) continue;

        const dayLog = {
            wave_id: waveId,
            date: dateStr,
            is_holiday: isHoliday,
            is_sunday: isSunday,
            planned_hours: plannedHours,
            hours_worked: plannedHours,
            absence_hours: 0,
            notes: '',
            quiz_enabled: false,
            quiz_score: null,
            updated_at: new Date().toISOString()
        };

        const calc = computeDayPayroll({ dayLog, wave, rules, mode: 'ACTUAL' });
        logs.push({
            ...dayLog,
            payable_hours: calc.payableHours,
            base_amount: calc.baseAmount,
            surcharge_amount: calc.surchargeAmount,
            total_amount: calc.totalAmount,
            calculation_json: {
                hourly_rate: calc.hourlyRate,
                day_hours_basis: calc.dayHoursBasis,
                applied_rules: calc.appliedRules,
                headcount: calc.headcount,
                per_agent: calc.perAgent
            }
        });
    }

    if (logs.length === 0) return [];

    const { error: insertErr } = await supabase
        .from('wave_day_logs')
        .upsert(logs, { onConflict: 'wave_id, date' });
    if (insertErr) throw insertErr;

    await computePayroll(waveId, 'PROJECTED');
    await computePayroll(waveId, 'ACTUAL');

    return logs;
};

export const upsertDayLogs = async (waveId, dayLogs) => {
    const { data: wave, error: waveErr } = await supabase
        .from('training_waves')
        .select('*')
        .eq('id', waveId)
        .single();
    if (waveErr) throw waveErr;

    const { data: rules, error: rulesErr } = await supabase
        .from('surcharge_rules')
        .select('*')
        .eq('wave_id', waveId);
    if (rulesErr) throw rulesErr;

    const payload = dayLogs.map((log) => {
        const normalized = {
            wave_id: waveId,
            date: log.date,
            is_holiday: !!log.is_holiday,
            is_sunday: !!log.is_sunday,
            planned_hours: Number(log.planned_hours) || 0,
            hours_worked: Number(log.hours_worked) || 0,
            absence_hours: Number(log.absence_hours) || 0,
            notes: log.notes || '',
            quiz_enabled: !!log.quiz_enabled,
            quiz_score: log.quiz_score === null || log.quiz_score === undefined ? null : Number(log.quiz_score),
            updated_at: new Date().toISOString()
        };

        const calc = computeDayPayroll({ dayLog: normalized, wave, rules, mode: 'ACTUAL' });
        return {
            ...normalized,
            payable_hours: calc.payableHours,
            base_amount: calc.baseAmount,
            surcharge_amount: calc.surchargeAmount,
            total_amount: calc.totalAmount,
            calculation_json: {
                hourly_rate: calc.hourlyRate,
                day_hours_basis: calc.dayHoursBasis,
                applied_rules: calc.appliedRules,
                headcount: calc.headcount,
                per_agent: calc.perAgent
            }
        };
    });

    if (payload.length === 0) return [];

    const { error } = await supabase
        .from('wave_day_logs')
        .upsert(payload, { onConflict: 'wave_id, date' });
    if (error) throw error;

    await computePayroll(waveId, 'PROJECTED');
    await computePayroll(waveId, 'ACTUAL');

    return payload;
};

export const computePayroll = async (waveId, snapshotType) => {
    const [waveResult, dayLogsResult, rulesResult] = await Promise.all([
        supabase.from('training_waves').select('*').eq('id', waveId).single(),
        supabase.from('wave_day_logs').select('*').eq('wave_id', waveId),
        supabase.from('surcharge_rules').select('*').eq('wave_id', waveId)
    ]);

    if (waveResult.error) throw waveResult.error;
    if (dayLogsResult.error) throw dayLogsResult.error;
    if (rulesResult.error) throw rulesResult.error;

    const totals = computePayrollTotals({
        wave: waveResult.data,
        dayLogs: dayLogsResult.data || [],
        rules: rulesResult.data || [],
        type: snapshotType
    });

    const { error } = await supabase
        .from('payroll_snapshots')
        .upsert({
            wave_id: waveId,
            snapshot_type: snapshotType,
            total_amount: totals.totalAmount,
            breakdown_json: totals,
            computed_at: new Date().toISOString()
        }, { onConflict: 'wave_id, snapshot_type' });
    if (error) throw error;

    return totals;
};

export const sendDailyReport = async (waveId, date) => {
    const [waveResult, dayLogResult, participantsResult, dayLogsResult, rulesResult] = await Promise.all([
        supabase.from('training_waves').select('*').eq('id', waveId).single(),
        supabase.from('wave_day_logs').select('*').eq('wave_id', waveId).eq('date', date).maybeSingle(),
        supabase.from('training_participants').select('*').eq('wave_id', waveId),
        supabase.from('wave_day_logs').select('*').eq('wave_id', waveId),
        supabase.from('surcharge_rules').select('*').eq('wave_id', waveId)
    ]);

    if (waveResult.error) throw waveResult.error;
    if (dayLogResult.error) throw dayLogResult.error;
    if (participantsResult.error) throw participantsResult.error;
    if (dayLogsResult.error) throw dayLogsResult.error;
    if (rulesResult.error) throw rulesResult.error;

    const wave = waveResult.data;
    const dayLog = dayLogResult.data;
    const participantsCount = (participantsResult.data || []).length;
    const headcountRaw = Number(wave.payroll_headcount);
    const headcount = headcountRaw > 0 ? headcountRaw : (participantsCount || 1);
    const waveForCalc = { ...wave, payroll_headcount: headcount };

    if (!dayLog) {
        throw new Error('No hay registro de checklist para la fecha seleccionada.');
    }

    const projectedTotals = computePayrollTotals({
        wave: waveForCalc,
        dayLogs: dayLogsResult.data || [],
        rules: rulesResult.data || [],
        type: 'PROJECTED'
    });
    const actualTotals = computePayrollTotals({
        wave: waveForCalc,
        dayLogs: dayLogsResult.data || [],
        rules: rulesResult.data || [],
        type: 'ACTUAL'
    });

    const htmlBody = buildDailyReportHtml({
        wave,
        dayLog,
        headcount,
        participantsCount,
        projectedTotals,
        actualTotals
    });

    const pdfBase64 = buildDailyReportPdf({
        wave,
        dayLog,
        headcount,
        participantsCount,
        projectedTotals,
        actualTotals
    });

    const recipients = [wave.trainer_email, wave.area_email].filter(Boolean);
    const subject = `[Reporte Diario] Wave ${wave.wave_code} - ${date}`;

    const { data: log, error } = await supabase
        .from('email_logs')
        .insert([{
            wave_id: waveId,
            event_type: 'DAILY_REPORT',
            recipients_json: recipients,
            subject,
            status: 'SENT',
            html_body: htmlBody,
            pdf_base64: pdfBase64,
            provider_response: { demo: true, delivered_at: new Date().toISOString() },
            sent_at: new Date().toISOString()
        }])
        .select()
        .single();
    if (error) throw error;

    return log;
};
