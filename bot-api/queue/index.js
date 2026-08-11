const os = require('os');
const { Queue, Worker } = require('bullmq');
const { isQueueEnabled, getRedisConnection, closeRedisConnection } = require('./connection');
const { evaluateOutboxEvent } = require('./evaluator');
const {
    bootstrapPendingDeliveries,
    closeDeliveryQueues,
} = require('./delivery');
const { startScheduledAutomations, stopScheduledAutomations } = require('./scheduled');
const { supabase } = require('../supabase');

const EVENTS_QUEUE = 'automation-events';
const workerId = `${os.hostname()}-${process.pid}`;
let eventsQueue = null;
let eventsWorker = null;
let dispatcherTimer = null;
let dispatching = false;

async function markOutbox(id, patch) {
    await supabase
        .from('automation_outbox')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id);
}

async function dispatchOutbox() {
    if (dispatching || !eventsQueue) return;
    dispatching = true;
    try {
        const { data: events, error } = await supabase.rpc('claim_automation_outbox', {
            p_worker_id: workerId,
            p_limit: 50,
        });
        if (error) throw error;

        for (const event of events || []) {
            try {
                await eventsQueue.add(
                    event.event_type,
                    { outboxId: event.id },
                    {
                        jobId: event.event_key.replace(/:/g, '-'),
                        attempts: 5,
                        backoff: { type: 'exponential', delay: 5000, jitter: 0.25 },
                        removeOnComplete: { age: 86400, count: 5000 },
                        removeOnFail: { age: 604800, count: 5000 },
                    }
                );
                await markOutbox(event.id, {
                    status: 'dispatched',
                    dispatched_at: new Date().toISOString(),
                    locked_at: null,
                    locked_by: null,
                    last_error: null,
                });
            } catch (queueError) {
                await markOutbox(event.id, {
                    status: 'pending',
                    locked_at: null,
                    locked_by: null,
                    last_error: queueError.message,
                    available_at: new Date(Date.now() + 30000).toISOString(),
                });
            }
        }
    } catch (error) {
        console.error('[QUEUE] Outbox dispatcher error:', error.message);
    } finally {
        dispatching = false;
    }
}

async function startQueueSystem() {
    if (!isQueueEnabled()) {
        console.warn('[QUEUE] Disabled. Set REDIS_URL and AUTOMATION_QUEUE_ENABLED=true to enable.');
        return false;
    }

    const { error: schemaError } = await supabase
        .from('automation_outbox')
        .select('id')
        .limit(1);
    if (schemaError) {
        throw new Error(`Migração de automações não aplicada: ${schemaError.message}`);
    }

    const connection = getRedisConnection();
    await Promise.race([
        connection.ping(),
        new Promise((_, reject) => setTimeout(
            () => reject(new Error('Timeout ao conectar ao Redis')),
            8000
        )),
    ]);
    eventsQueue = new Queue(EVENTS_QUEUE, { connection });
    eventsWorker = new Worker(
        EVENTS_QUEUE,
        async (job) => {
            const { data: event, error } = await supabase
                .from('automation_outbox')
                .select('*')
                .eq('id', job.data.outboxId)
                .single();
            if (error || !event) throw new Error('Evento da outbox não encontrado');
            return evaluateOutboxEvent(event);
        },
        { connection, concurrency: Number(process.env.AUTOMATION_EVALUATOR_CONCURRENCY || 5) }
    );
    eventsWorker.on('failed', (job, error) => {
        console.error('[QUEUE] Event evaluation failed:', job?.id, error.message);
    });
    eventsWorker.on('error', (error) => {
        console.error('[QUEUE] Events worker error:', error.message);
    });

    await bootstrapPendingDeliveries();
    await startScheduledAutomations();
    await dispatchOutbox();
    dispatcherTimer = setInterval(dispatchOutbox, 10000);
    console.log('[QUEUE] Automation queue started with durable outbox');
    return true;
}

async function stopQueueSystem() {
    if (dispatcherTimer) clearInterval(dispatcherTimer);
    dispatcherTimer = null;
    if (eventsWorker) await eventsWorker.close();
    if (eventsQueue) await eventsQueue.close();
    eventsWorker = null;
    eventsQueue = null;
    await closeDeliveryQueues();
    await stopScheduledAutomations();
    await closeRedisConnection();
}

function getQueueRuntimeStatus() {
    return {
        enabled: isQueueEnabled(),
        workerId,
        eventsWorkerRunning: Boolean(eventsWorker),
        dispatcherRunning: Boolean(dispatcherTimer),
    };
}

module.exports = {
    startQueueSystem,
    stopQueueSystem,
    dispatchOutbox,
    getQueueRuntimeStatus,
};
