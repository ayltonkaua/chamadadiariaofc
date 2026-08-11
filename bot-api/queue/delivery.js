const { Queue, Worker, UnrecoverableError } = require('bullmq');
const { getRedisConnection } = require('./connection');
const { supabase } = require('../supabase');
const { sendMessage, sendMessageToGroup, getStatus } = require('../whatsapp');

const SEND_INTERVAL_MS = Number(process.env.WHATSAPP_SEND_INTERVAL_MS || 20000);
const queues = new Map();
const workers = new Map();

function queueName(escolaId) {
    return `whatsapp-send-${String(escolaId).replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

function getDeliveryQueue(escolaId) {
    if (!queues.has(escolaId)) {
        queues.set(escolaId, new Queue(queueName(escolaId), {
            connection: getRedisConnection(),
            defaultJobOptions: {
                attempts: 8,
                backoff: { type: 'exponential', delay: 30000, jitter: 0.25 },
                removeOnComplete: { age: 86400, count: 2000 },
                removeOnFail: { age: 604800, count: 5000 },
            },
        }));
    }
    ensureDeliveryWorker(escolaId);
    return queues.get(escolaId);
}

async function cancelDelivery(id, reason) {
    await supabase
        .from('notification_deliveries')
        .update({
            status: 'cancelled',
            cancelled_at: new Date().toISOString(),
            last_error: reason,
            updated_at: new Date().toISOString(),
        })
        .eq('id', id);
    return { cancelled: true, reason };
}

async function validateImmediateAbsence(delivery) {
    if (delivery.regra_codigo !== 'absence_immediate') return { valid: true };

    const { data: config } = await supabase
        .from('whatsapp_bot_config')
        .select('ativo, auto_falta_imediata, auto_falta_diaria, tem_aula_hoje')
        .eq('escola_id', delivery.escola_id)
        .maybeSingle();

    if (!config?.ativo || !(config.auto_falta_imediata || config.auto_falta_diaria)) {
        return { valid: false, reason: 'Automação de falta imediata desativada' };
    }
    if (config.tem_aula_hoje === false) {
        return { valid: false, reason: 'Escola marcada como sem aula hoje' };
    }

    const { data: presencas, error } = await supabase
        .from('presencas')
        .select('presente, falta_justificada')
        .eq('escola_id', delivery.escola_id)
        .eq('aluno_id', delivery.aluno_id)
        .eq('data_chamada', delivery.data_referencia);

    if (error) throw error;
    const isStillAbsent = (presencas || []).some(
        (item) => !item.presente && !item.falta_justificada
    );
    const wasCorrected = (presencas || []).some((item) => item.presente);

    if (!isStillAbsent || wasCorrected) {
        return { valid: false, reason: 'Presença corrigida ou falta justificada antes do envio' };
    }
    return { valid: true };
}

async function validateConsecutiveAbsence(delivery, minimum) {
    const { data, error } = await supabase
        .from('presencas')
        .select('presente, falta_justificada, data_chamada')
        .eq('escola_id', delivery.escola_id)
        .eq('aluno_id', delivery.aluno_id)
        .order('data_chamada', { ascending: false })
        .limit(10);
    if (error) throw error;

    let consecutive = 0;
    for (const item of data || []) {
        if (!item.presente && !item.falta_justificada) consecutive++;
        else break;
    }
    return consecutive >= minimum
        ? { valid: true }
        : { valid: false, reason: 'Sequência de faltas não existe mais' };
}

async function validateDelivery(delivery) {
    if (delivery.regra_codigo === 'absence_immediate') {
        return validateImmediateAbsence(delivery);
    }
    if (delivery.regra_codigo === 'consecutive_absence') {
        return validateConsecutiveAbsence(delivery, 2);
    }
    if (delivery.regra_codigo === 'busca_ativa_group') {
        return validateConsecutiveAbsence(delivery, 3);
    }
    return { valid: true };
}

function ensureDeliveryWorker(escolaId) {
    if (workers.has(escolaId)) return workers.get(escolaId);

    const worker = new Worker(
        queueName(escolaId),
        async (job) => {
            const { data: delivery, error } = await supabase
                .from('notification_deliveries')
                .select('*')
                .eq('id', job.data.deliveryId)
                .single();

            if (error || !delivery) {
                throw new UnrecoverableError('Entrega não encontrada no banco');
            }
            if (['sent', 'delivered', 'read', 'cancelled'].includes(delivery.status)) {
                return { skipped: true, status: delivery.status };
            }
            if (delivery.status === 'processing' && job.attemptsStarted > 1) {
                await supabase
                    .from('notification_deliveries')
                    .update({
                        status: 'uncertain',
                        last_error: 'Worker reiniciado durante um envio; revisão manual necessária para evitar duplicidade',
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', delivery.id);
                throw new UnrecoverableError(
                    'Estado de envio incerto após reinício; retry automático bloqueado'
                );
            }

            const validation = await validateDelivery(delivery);
            if (!validation.valid) {
                return cancelDelivery(delivery.id, validation.reason);
            }

            const status = getStatus(escolaId);
            if (!status.connected) {
                throw new Error('WhatsApp desconectado; entrega será tentada novamente');
            }

            await supabase
                .from('notification_deliveries')
                .update({
                    status: 'processing',
                    processing_at: new Date().toISOString(),
                    attempts: delivery.attempts + 1,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', delivery.id)
                .not('status', 'in', '("sent","delivered","read","cancelled")');

            try {
                const result = delivery.channel === 'whatsapp_group'
                    ? await sendMessageToGroup(escolaId, delivery.telefone, delivery.mensagem)
                    : await sendMessage(escolaId, delivery.telefone, delivery.mensagem);

                const { error: sentUpdateError } = await supabase
                    .from('notification_deliveries')
                    .update({
                        status: 'sent',
                        sent_at: new Date().toISOString(),
                        provider_message_id: result?.key?.id || result?.phone || null,
                        last_error: null,
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', delivery.id);
                if (sentUpdateError) {
                    await supabase
                        .from('notification_deliveries')
                        .update({
                            status: 'uncertain',
                            last_error: `Mensagem enviada, mas confirmação local falhou: ${sentUpdateError.message}`,
                            updated_at: new Date().toISOString(),
                        })
                        .eq('id', delivery.id);
                    throw new UnrecoverableError(
                        'Envio externo concluído com persistência incerta; retry automático bloqueado'
                    );
                }

                await supabase.from('whatsapp_logs').insert({
                    escola_id: delivery.escola_id,
                    aluno_id: delivery.aluno_id,
                    telefone: delivery.telefone,
                    mensagem: delivery.mensagem,
                    tipo: delivery.metadata?.legacy_tipo || 'falta_diaria',
                    status: 'enviado',
                });

                return { sent: true };
            } catch (sendError) {
                if (sendError instanceof UnrecoverableError) throw sendError;
                await supabase
                    .from('notification_deliveries')
                    .update({
                        status: 'failed',
                        last_error: sendError.message,
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', delivery.id);
                throw sendError;
            }
        },
        {
            connection: getRedisConnection(),
            concurrency: 1,
            limiter: { max: 1, duration: SEND_INTERVAL_MS },
        }
    );

    worker.on('failed', async (job, error) => {
        if (!job) return;
        const exhausted = job.attemptsMade >= (job.opts.attempts || 1);
        if (exhausted) {
            await supabase
                .from('notification_deliveries')
                .update({
                    status: 'dead_letter',
                    last_error: error.message,
                    updated_at: new Date().toISOString(),
                })
                .eq('id', job.data.deliveryId);
        }
        console.error(`[QUEUE] [${escolaId.substring(0, 8)}] Delivery failed:`, error.message);
    });

    worker.on('error', (error) => {
        console.error(`[QUEUE] [${escolaId.substring(0, 8)}] Worker error:`, error.message);
    });

    workers.set(escolaId, worker);
    return worker;
}

async function enqueueDelivery(delivery, delayMs = 0) {
    const queue = getDeliveryQueue(delivery.escola_id);
    const jobId = delivery.idempotency_key.replace(/:/g, '-');
    await queue.add(
        delivery.regra_codigo,
        { deliveryId: delivery.id, escolaId: delivery.escola_id },
        {
            jobId,
            delay: Math.max(0, delayMs),
            priority: Math.max(1, delivery.priority || 5),
            deduplication: { id: delivery.idempotency_key },
        }
    );
    await supabase
        .from('notification_deliveries')
        .update({
            status: 'queued',
            queued_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        })
        .eq('id', delivery.id)
        .eq('status', 'planned');
}

async function bootstrapPendingDeliveries() {
    const { data } = await supabase
        .from('notification_deliveries')
        .select('*')
        .in('status', ['planned', 'queued', 'failed'])
        .order('scheduled_at', { ascending: true })
        .limit(5000);

    for (const delivery of data || []) {
        const delay = Math.max(0, new Date(delivery.scheduled_at).getTime() - Date.now());
        try {
            await enqueueDelivery(delivery, delay);
        } catch (error) {
            console.error('[QUEUE] Failed to restore delivery:', delivery.id, error.message);
        }
    }
}

async function closeDeliveryQueues() {
    await Promise.all([...workers.values()].map((worker) => worker.close()));
    await Promise.all([...queues.values()].map((queue) => queue.close()));
    workers.clear();
    queues.clear();
}

async function pauseTenantQueue(escolaId) {
    const queue = getDeliveryQueue(escolaId);
    await queue.pause();
}

async function resumeTenantQueue(escolaId) {
    const queue = getDeliveryQueue(escolaId);
    await queue.resume();
}

async function getTenantQueueMetrics(escolaId) {
    const queue = getDeliveryQueue(escolaId);
    const counts = await queue.getJobCounts(
        'waiting',
        'active',
        'delayed',
        'completed',
        'failed',
        'paused'
    );
    return {
        queue: queueName(escolaId),
        counts,
        paused: await queue.isPaused(),
        sendIntervalMs: SEND_INTERVAL_MS,
    };
}

module.exports = {
    getDeliveryQueue,
    enqueueDelivery,
    bootstrapPendingDeliveries,
    closeDeliveryQueues,
    queueName,
    pauseTenantQueue,
    resumeTenantQueue,
    getTenantQueueMetrics,
};
