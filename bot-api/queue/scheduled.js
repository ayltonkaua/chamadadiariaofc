const { Queue, Worker } = require('bullmq');
const { getRedisConnection } = require('./connection');
const { supabase } = require('../supabase');
const {
    produceConsecutiveAndRisk,
    produceBuscaAtivaGroups,
    produceMonthlySummary,
} = require('./producers');

const SCHEDULED_QUEUE = 'automation-scheduled';
let scheduledQueue = null;
let scheduledWorker = null;

function todayBR() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

async function produceDailyReconciliation(scheduleLabel) {
    const date = todayBR();
    const { data: configs, error } = await supabase
        .from('whatsapp_bot_config')
        .select('escola_id, horario_falta_diaria, ativo, auto_falta_diaria, auto_falta_imediata')
        .eq('ativo', true)
        .or('auto_falta_diaria.eq.true,auto_falta_imediata.eq.true');
    if (error) throw error;

    let produced = 0;
    for (const config of configs || []) {
        const configuredTime = String(config.horario_falta_diaria || '').slice(0, 5);
        if (config.auto_falta_diaria && configuredTime && configuredTime !== scheduleLabel) {
            continue;
        }

        const { data: calls, error: callsError } = await supabase
            .from('presencas')
            .select('turma_id')
            .eq('escola_id', config.escola_id)
            .eq('data_chamada', date);
        if (callsError) throw callsError;

        const turmaIds = [...new Set((calls || []).map((item) => item.turma_id).filter(Boolean))];
        for (const turmaId of turmaIds) {
            const eventKey = `attendance-reconcile-${config.escola_id}-${turmaId}-${date}`;
            const { error: insertError } = await supabase
                .from('automation_outbox')
                .upsert({
                    escola_id: config.escola_id,
                    event_type: 'attendance.saved',
                    aggregate_type: 'chamada',
                    aggregate_id: `${turmaId}-${date}`,
                    event_key: eventKey,
                    payload: {
                        turma_id: turmaId,
                        data_chamada: date,
                        source: 'scheduled_reconciliation',
                    },
                }, {
                    onConflict: 'event_key',
                    ignoreDuplicates: true,
                });
            if (!insertError) produced++;
        }
    }
    return { produced, date, scheduleLabel };
}

async function startScheduledAutomations() {
    const connection = getRedisConnection();
    scheduledQueue = new Queue(SCHEDULED_QUEUE, { connection });
    scheduledWorker = new Worker(
        SCHEDULED_QUEUE,
        async (job) => {
            if (job.name === 'daily-absence-reconciliation') {
                return produceDailyReconciliation(job.data.scheduleLabel);
            }
            if (job.name === 'consecutive-and-risk') {
                return produceConsecutiveAndRisk();
            }
            if (job.name === 'busca-ativa-groups') {
                return produceBuscaAtivaGroups();
            }
            if (job.name === 'monthly-summary') {
                return produceMonthlySummary();
            }
            return { ignored: true };
        },
        { connection, concurrency: 1 }
    );
    scheduledWorker.on('failed', (job, error) => {
        console.error('[QUEUE] Scheduled automation failed:', job?.name, error.message);
    });

    const schedules = [
        { id: 'daily-absence-1230', pattern: '0 30 12 * * *', scheduleLabel: '12:30' },
        { id: 'daily-absence-1800', pattern: '0 0 18 * * *', scheduleLabel: '18:00' },
        { id: 'daily-absence-2230', pattern: '0 30 22 * * *', scheduleLabel: '22:30' },
    ];

    for (const schedule of schedules) {
        await scheduledQueue.upsertJobScheduler(
            schedule.id,
            {
                pattern: schedule.pattern,
                tz: 'America/Sao_Paulo',
            },
            {
                name: 'daily-absence-reconciliation',
                data: { scheduleLabel: schedule.scheduleLabel },
                opts: {
                    attempts: 3,
                    backoff: { type: 'exponential', delay: 10000 },
                    removeOnComplete: 100,
                    removeOnFail: 500,
                },
            }
        );
    }

    await scheduledQueue.upsertJobScheduler(
        'consecutive-risk-1805',
        { pattern: '0 5 18 * * *', tz: 'America/Sao_Paulo' },
        {
            name: 'consecutive-and-risk',
            data: {},
            opts: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 10000 },
                removeOnComplete: 100,
                removeOnFail: 500,
            },
        }
    );

    await scheduledQueue.upsertJobScheduler(
        'busca-ativa-2100',
        { pattern: '0 0 21 * * *', tz: 'America/Sao_Paulo' },
        {
            name: 'busca-ativa-groups',
            data: {},
            opts: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 10000 },
                removeOnComplete: 100,
                removeOnFail: 500,
            },
        }
    );

    await scheduledQueue.upsertJobScheduler(
        'monthly-summary-25-1000',
        { pattern: '0 0 10 25 * *', tz: 'America/Sao_Paulo' },
        {
            name: 'monthly-summary',
            data: {},
            opts: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 30000 },
                removeOnComplete: 24,
                removeOnFail: 100,
            },
        }
    );
}

async function stopScheduledAutomations() {
    if (scheduledWorker) await scheduledWorker.close();
    if (scheduledQueue) await scheduledQueue.close();
    scheduledWorker = null;
    scheduledQueue = null;
}

module.exports = {
    startScheduledAutomations,
    stopScheduledAutomations,
    produceDailyReconciliation,
};
