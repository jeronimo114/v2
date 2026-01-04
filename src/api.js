import { supabase } from './supabase'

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

export const createWave = async (waveData, requisitionIds) => {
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
    let query = supabase.from('training_email_outbox').select('*').order('created_at', { ascending: false });
    if (waveId) query = query.eq('wave_id', waveId);
    const { data, error } = await query;
    if (error) throw error;
    return data;
};

export const createOutboxEntry = async (data) => {
    const { data: entry, error } = await supabase
        .from('training_email_outbox')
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
