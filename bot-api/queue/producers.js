const { supabase } = require('../supabase');
const { formatMessage, sanitizePhone } = require('../utils/formatMessage');
const { enqueueDelivery } = require('./delivery');

function localDate() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

function displayDate(date = localDate()) {
    return new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR');
}

function isoWeekKey(date = new Date()) {
    const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const day = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    return `${utc.getUTCFullYear()}-${String(week).padStart(2, '0')}`;
}

function groupPresences(rows) {
    const map = new Map();
    for (const row of rows || []) {
        if (!map.has(row.aluno_id)) map.set(row.aluno_id, []);
        map.get(row.aluno_id).push(row);
    }
    for (const values of map.values()) {
        values.sort((a, b) => String(b.data_chamada).localeCompare(String(a.data_chamada)));
    }
    return map;
}

function consecutiveAbsences(rows) {
    let count = 0;
    for (const row of rows || []) {
        if (!row.presente && !row.falta_justificada) count++;
        else break;
    }
    return count;
}

async function createRun(escolaId, rule, trigger, metadata = {}) {
    const { data, error } = await supabase
        .from('automation_runs')
        .insert({
            escola_id: escolaId,
            regra_codigo: rule,
            trigger_type: trigger,
            metadata,
        })
        .select('*')
        .single();
    if (error) throw error;
    return data;
}

async function finishRun(run, counts, error) {
    await supabase
        .from('automation_runs')
        .update({
            status: error ? 'failed' : (counts.falhas ? 'partial' : 'completed'),
            ...counts,
            last_error: error?.message || null,
            finished_at: new Date().toISOString(),
        })
        .eq('id', run.id);
}

async function insertDelivery(payload) {
    if (payload.aluno_id && payload.channel !== 'whatsapp_group' && payload.data_referencia) {
        const dayStart = `${payload.data_referencia}T00:00:00`;
        const dayEnd = `${payload.data_referencia}T23:59:59`;
        const { data: existing } = await supabase
            .from('notification_deliveries')
            .select('id, status, priority')
            .eq('escola_id', payload.escola_id)
            .eq('aluno_id', payload.aluno_id)
            .gte('created_at', dayStart)
            .lte('created_at', dayEnd)
            .in('status', ['planned', 'queued', 'processing', 'sent', 'delivered', 'read'])
            .order('priority', { ascending: true })
            .limit(1);

        const current = existing?.[0];
        if (current) {
            const alreadySent = ['sent', 'delivered', 'read', 'processing'].includes(current.status);
            const currentHasPriority = Number(current.priority) <= Number(payload.priority);
            if (alreadySent || currentHasPriority) return false;

            await supabase
                .from('notification_deliveries')
                .update({
                    status: 'cancelled',
                    cancelled_at: new Date().toISOString(),
                    last_error: `Substituída pela regra prioritária ${payload.regra_codigo}`,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', current.id);
        }
    }

    const { data, error } = await supabase
        .from('notification_deliveries')
        .upsert(payload, {
            onConflict: 'idempotency_key',
            ignoreDuplicates: true,
        })
        .select('*')
        .maybeSingle();
    if (error) throw error;
    if (!data) return false;
    await enqueueDelivery(data);
    return true;
}

async function loadSchoolContext(escolaId, since) {
    const [{ data: alunos, error: alunosError }, { data: presencas, error: presencasError }] =
        await Promise.all([
            supabase
                .from('alunos')
                .select('id, nome, nome_responsavel, telefone_responsavel, turma_id')
                .eq('escola_id', escolaId)
                .eq('situacao', 'ativo')
                .not('telefone_responsavel', 'is', null)
                .limit(10000),
            supabase
                .from('presencas')
                .select('aluno_id, data_chamada, presente, falta_justificada')
                .eq('escola_id', escolaId)
                .gte('data_chamada', since)
                .order('data_chamada', { ascending: false })
                .limit(50000),
        ]);
    if (alunosError) throw alunosError;
    if (presencasError) throw presencasError;
    return { alunos: alunos || [], presencas: presencas || [] };
}

async function produceConsecutiveAndRisk() {
    const { data: configs, error } = await supabase
        .from('whatsapp_bot_config')
        .select('*')
        .eq('ativo', true)
        .eq('auto_consecutiva', true);
    if (error) throw error;

    const today = localDate();
    const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const weekKey = isoWeekKey();
    const summary = { schools: 0, queued: 0, failed: 0 };

    for (const config of configs || []) {
        const run = await createRun(config.escola_id, 'consecutive_and_risk', 'scheduler');
        const counts = { avaliados: 0, enfileirados: 0, enviados: 0, cancelados: 0, falhas: 0 };
        try {
            const { alunos, presencas } = await loadSchoolContext(config.escola_id, since);
            const byStudent = groupPresences(presencas);
            counts.avaliados = alunos.length;

            for (const aluno of alunos) {
                const phone = sanitizePhone(aluno.telefone_responsavel);
                const history = byStudent.get(aluno.id) || [];
                if (!phone || !history.length) continue;

                const consecutive = consecutiveAbsences(history);
                const absences = history.filter(
                    (item) => !item.presente && !item.falta_justificada
                ).length;
                const riskRate = history.length ? (absences / history.length) * 100 : 0;
                let payload = null;

                if (consecutive >= 2) {
                    const threshold = consecutive >= 3 ? 3 : 2;
                    const streakStart = history[Math.min(consecutive - 1, history.length - 1)]
                        ?.data_chamada || today;
                    payload = {
                        regra_codigo: 'consecutive_absence',
                        mensagem: formatMessage(config.template_consecutiva, {
                            nome: aluno.nome,
                            responsavel: aluno.nome_responsavel || 'Responsável',
                            faltas: consecutive,
                            data: displayDate(today),
                        }),
                        idempotency_key:
                            `consecutive-${config.escola_id}-${aluno.id}-${streakStart}-${threshold}`,
                        priority: 2,
                        metadata: { legacy_tipo: 'consecutiva', consecutive },
                    };
                } else if (riskRate > 30 && absences >= 4) {
                    payload = {
                        regra_codigo: 'attendance_risk',
                        mensagem: formatMessage(config.template_risco, {
                            nome: aluno.nome,
                            responsavel: aluno.nome_responsavel || 'Responsável',
                            faltas: absences,
                            data: displayDate(today),
                        }),
                        idempotency_key:
                            `risk-${config.escola_id}-${aluno.id}-${weekKey}`,
                        priority: 4,
                        metadata: { legacy_tipo: 'risco', risk_rate: riskRate, absences },
                    };
                }
                if (!payload) continue;

                const queued = await insertDelivery({
                    escola_id: config.escola_id,
                    automation_run_id: run.id,
                    ...payload,
                    aluno_id: aluno.id,
                    turma_id: aluno.turma_id,
                    telefone: phone,
                    data_referencia: today,
                    status: 'planned',
                });
                if (queued) counts.enfileirados++;
            }
            await finishRun(run, counts);
            summary.schools++;
            summary.queued += counts.enfileirados;
        } catch (runError) {
            counts.falhas++;
            summary.failed++;
            await finishRun(run, counts, runError);
        }
    }
    return summary;
}

async function produceBuscaAtivaGroups() {
    const { data: configs, error } = await supabase
        .from('whatsapp_bot_config')
        .select('*')
        .eq('ativo', true)
        .not('grupo_busca_ativa_id', 'is', null);
    if (error) throw error;

    const since = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
    const weekKey = isoWeekKey();
    const today = localDate();
    const summary = { schools: 0, queued: 0, failed: 0 };

    for (const config of configs || []) {
        const run = await createRun(config.escola_id, 'busca_ativa_group', 'scheduler');
        const counts = { avaliados: 0, enfileirados: 0, enviados: 0, cancelados: 0, falhas: 0 };
        try {
            const { alunos, presencas } = await loadSchoolContext(config.escola_id, since);
            const byStudent = groupPresences(presencas);
            counts.avaliados = alunos.length;

            for (const aluno of alunos) {
                const history = byStudent.get(aluno.id) || [];
                const consecutive = consecutiveAbsences(history);
                if (consecutive < 3) continue;

                const message =
                    `🚨 *Busca Ativa*\n\nO aluno(a) *${aluno.nome}* atingiu ` +
                    `*${consecutive} faltas consecutivas* sem justificativa.\n` +
                    `É necessário registrar uma ação de acompanhamento no CRM.`;

                const queued = await insertDelivery({
                    escola_id: config.escola_id,
                    automation_run_id: run.id,
                    regra_codigo: 'busca_ativa_group',
                    aluno_id: aluno.id,
                    turma_id: aluno.turma_id,
                    channel: 'whatsapp_group',
                    telefone: config.grupo_busca_ativa_id,
                    mensagem: message,
                    data_referencia: today,
                    idempotency_key:
                        `busca-group-${config.escola_id}-${aluno.id}-${weekKey}`,
                    priority: 2,
                    status: 'planned',
                    metadata: { legacy_tipo: 'busca_ativa_grupo', consecutive },
                });
                if (queued) counts.enfileirados++;
            }
            await finishRun(run, counts);
            summary.schools++;
            summary.queued += counts.enfileirados;
        } catch (runError) {
            counts.falhas++;
            summary.failed++;
            await finishRun(run, counts, runError);
        }
    }
    return summary;
}

async function produceMonthlySummary() {
    const { data: configs, error } = await supabase
        .from('whatsapp_bot_config')
        .select('*')
        .eq('ativo', true)
        .eq('auto_mensal', true);
    if (error) throw error;

    const today = localDate();
    const monthKey = today.slice(0, 7);
    const firstDay = `${monthKey}-01`;
    const summary = { schools: 0, queued: 0, failed: 0 };

    for (const config of configs || []) {
        const run = await createRun(config.escola_id, 'monthly_summary', 'scheduler');
        const counts = { avaliados: 0, enfileirados: 0, enviados: 0, cancelados: 0, falhas: 0 };
        try {
            const { alunos, presencas } = await loadSchoolContext(config.escola_id, firstDay);
            const byStudent = groupPresences(presencas);
            counts.avaliados = alunos.length;

            for (const aluno of alunos) {
                const absences = (byStudent.get(aluno.id) || [])
                    .filter((item) => !item.presente).length;
                const phone = sanitizePhone(aluno.telefone_responsavel);
                if (!phone || !absences) continue;

                const queued = await insertDelivery({
                    escola_id: config.escola_id,
                    automation_run_id: run.id,
                    regra_codigo: 'monthly_summary',
                    aluno_id: aluno.id,
                    turma_id: aluno.turma_id,
                    telefone: phone,
                    mensagem: formatMessage(config.template_mensal, {
                        nome: aluno.nome,
                        responsavel: aluno.nome_responsavel || 'Responsável',
                        faltas: absences,
                        data: displayDate(today),
                    }),
                    data_referencia: today,
                    idempotency_key:
                        `monthly-${config.escola_id}-${aluno.id}-${monthKey}`,
                    priority: 8,
                    status: 'planned',
                    metadata: { legacy_tipo: 'mensal', absences, month: monthKey },
                });
                if (queued) counts.enfileirados++;
            }
            await finishRun(run, counts);
            summary.schools++;
            summary.queued += counts.enfileirados;
        } catch (runError) {
            counts.falhas++;
            summary.failed++;
            await finishRun(run, counts, runError);
        }
    }
    return summary;
}

module.exports = {
    produceConsecutiveAndRisk,
    produceBuscaAtivaGroups,
    produceMonthlySummary,
};
