const { supabase } = require('../supabase');
const { formatMessage, sanitizePhone } = require('../utils/formatMessage');
const { enqueueDelivery } = require('./delivery');

function dateBR(date) {
    return new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
    });
}

async function createRun(escolaId, regraCodigo, triggerType, metadata = {}) {
    const { data, error } = await supabase
        .from('automation_runs')
        .insert({
            escola_id: escolaId,
            regra_codigo: regraCodigo,
            trigger_type: triggerType,
            metadata,
        })
        .select('*')
        .single();
    if (error) throw error;
    return data;
}

async function finishRun(run, counts, error = null) {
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

async function evaluateAttendanceSaved(event) {
    const turmaId = event.payload?.turma_id;
    const dataChamada = event.payload?.data_chamada;
    if (!turmaId || !dataChamada) throw new Error('Evento de chamada sem turma ou data');

    const { data: config } = await supabase
        .from('whatsapp_bot_config')
        .select('*')
        .eq('escola_id', event.escola_id)
        .maybeSingle();

    const isScheduledReconciliation = event.payload?.source === 'scheduled_reconciliation';
    const ruleEnabled = isScheduledReconciliation
        ? config?.auto_falta_diaria
        : config?.auto_falta_imediata;
    if (!config?.ativo || !ruleEnabled) {
        return { ignored: true, reason: 'automation_disabled' };
    }
    if (config.tem_aula_hoje === false) {
        return { ignored: true, reason: 'no_class_today' };
    }

    const run = await createRun(
        event.escola_id,
        'absence_immediate',
        'attendance.saved',
        { outbox_event_id: event.id, turma_id: turmaId, data_chamada: dataChamada }
    );
    const counts = { avaliados: 0, enfileirados: 0, enviados: 0, cancelados: 0, falhas: 0 };

    try {
        const { data: faltas, error: faltasError } = await supabase
            .from('presencas')
            .select('aluno_id')
            .eq('escola_id', event.escola_id)
            .eq('turma_id', turmaId)
            .eq('data_chamada', dataChamada)
            .eq('presente', false)
            .eq('falta_justificada', false);
        if (faltasError) throw faltasError;

        const alunoIds = [...new Set((faltas || []).map((item) => item.aluno_id))];
        counts.avaliados = alunoIds.length;
        if (!alunoIds.length) {
            await finishRun(run, counts);
            return counts;
        }

        const { data: alunos, error: alunosError } = await supabase
            .from('alunos')
            .select('id, nome, nome_responsavel, telefone_responsavel, turma_id')
            .eq('escola_id', event.escola_id)
            .eq('situacao', 'ativo')
            .in('id', alunoIds);
        if (alunosError) throw alunosError;

        const toleranceMinutes = isScheduledReconciliation
            ? 0
            : Math.max(
                0,
                Math.min(Number(config.falta_imediata_tolerancia_min ?? 10), 120)
            );
        const scheduledAt = new Date(Date.now() + toleranceMinutes * 60000);
        const template = config.template_falta_diaria ||
            'Olá {responsavel}. Registramos a ausência de {nome} na chamada de hoje ({data}). Esperamos que esteja tudo bem. Caso queira informar o motivo, responda a esta mensagem.';

        for (const aluno of alunos || []) {
            const phone = sanitizePhone(aluno.telefone_responsavel);
            if (!phone) {
                counts.cancelados++;
                continue;
            }

            const { data: existingToday } = await supabase
                .from('notification_deliveries')
                .select('id, status, priority')
                .eq('escola_id', event.escola_id)
                .eq('aluno_id', aluno.id)
                .gte('created_at', `${dataChamada}T00:00:00`)
                .lte('created_at', `${dataChamada}T23:59:59`)
                .in('status', ['planned', 'queued', 'processing', 'sent', 'delivered', 'read'])
                .order('priority', { ascending: true })
                .limit(1);
            const existing = existingToday?.[0];
            if (existing && ['processing', 'sent', 'delivered', 'read'].includes(existing.status)) {
                counts.cancelados++;
                continue;
            }
            if (existing && Number(existing.priority) > 1) {
                await supabase
                    .from('notification_deliveries')
                    .update({
                        status: 'cancelled',
                        cancelled_at: new Date().toISOString(),
                        last_error: 'Substituída pelo alerta de ausência imediata',
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', existing.id);
            }

            const idempotencyKey =
                `absence-immediate-${event.escola_id}-${aluno.id}-${dataChamada}`;
            const message = formatMessage(template, {
                nome: aluno.nome,
                faltas: 1,
                responsavel: aluno.nome_responsavel || 'Responsável',
                data: dateBR(dataChamada),
            });

            const { data: delivery, error: insertError } = await supabase
                .from('notification_deliveries')
                .upsert({
                    escola_id: event.escola_id,
                    automation_run_id: run.id,
                    outbox_event_id: event.id,
                    regra_codigo: 'absence_immediate',
                    aluno_id: aluno.id,
                    turma_id: aluno.turma_id,
                    telefone: phone,
                    mensagem: message,
                    data_referencia: dataChamada,
                    idempotency_key: idempotencyKey,
                    priority: 1,
                    status: 'planned',
                    scheduled_at: scheduledAt.toISOString(),
                    metadata: { legacy_tipo: 'falta_diaria', tolerance_minutes: toleranceMinutes },
                }, {
                    onConflict: 'idempotency_key',
                    ignoreDuplicates: true,
                })
                .select('*')
                .maybeSingle();

            if (insertError) {
                counts.falhas++;
                continue;
            }
            if (!delivery) continue;

            await enqueueDelivery(delivery, toleranceMinutes * 60000);
            counts.enfileirados++;
        }

        await finishRun(run, counts);
        return counts;
    } catch (error) {
        counts.falhas++;
        await finishRun(run, counts, error);
        throw error;
    }
}

async function evaluateOutboxEvent(event) {
    switch (event.event_type) {
        case 'attendance.saved':
            return evaluateAttendanceSaved(event);
        default:
            return { ignored: true, reason: 'unknown_event_type' };
    }
}

module.exports = {
    evaluateOutboxEvent,
    evaluateAttendanceSaved,
};
