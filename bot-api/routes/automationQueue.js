const express = require('express');
const router = express.Router();
const { isQueueEnabled } = require('../queue/connection');
const { getQueueRuntimeStatus, dispatchOutbox } = require('../queue');
const {
    getTenantQueueMetrics,
    pauseTenantQueue,
    resumeTenantQueue,
    enqueueDelivery,
} = require('../queue/delivery');
const { supabase } = require('../supabase');

router.get('/automation/queue/status', async (req, res) => {
    try {
        if (!isQueueEnabled()) {
            return res.json({
                success: true,
                data: { ...getQueueRuntimeStatus(), queue: null },
            });
        }

        const [queue, deliveries, runs, outbox] = await Promise.all([
            getTenantQueueMetrics(req.escolaId),
            supabase
                .from('notification_deliveries')
                .select('status')
                .eq('escola_id', req.escolaId)
                .gte('created_at', new Date(Date.now() - 86400000).toISOString()),
            supabase
                .from('automation_runs')
                .select('*')
                .eq('escola_id', req.escolaId)
                .order('started_at', { ascending: false })
                .limit(10),
            supabase
                .from('automation_outbox')
                .select('status')
                .eq('escola_id', req.escolaId)
                .gte('created_at', new Date(Date.now() - 86400000).toISOString()),
        ]);

        const deliveryStatus = {};
        for (const item of deliveries.data || []) {
            deliveryStatus[item.status] = (deliveryStatus[item.status] || 0) + 1;
        }
        const outboxStatus = {};
        for (const item of outbox.data || []) {
            outboxStatus[item.status] = (outboxStatus[item.status] || 0) + 1;
        }

        res.json({
            success: true,
            data: {
                ...getQueueRuntimeStatus(),
                queue,
                deliveries: deliveryStatus,
                outbox: outboxStatus,
                recentRuns: runs.data || [],
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

router.post('/automation/queue/pause', async (req, res) => {
    try {
        await pauseTenantQueue(req.escolaId);
        res.json({ success: true, message: 'Fila da escola pausada' });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

router.post('/automation/queue/resume', async (req, res) => {
    try {
        await resumeTenantQueue(req.escolaId);
        await dispatchOutbox();
        res.json({ success: true, message: 'Fila da escola retomada' });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

router.post('/automation/deliveries/:id/retry', async (req, res) => {
    try {
        const { data: delivery, error } = await supabase
            .from('notification_deliveries')
            .select('*')
            .eq('id', req.params.id)
            .eq('escola_id', req.escolaId)
            .single();
        if (error || !delivery) {
            return res.status(404).json({ success: false, error: 'Entrega não encontrada' });
        }
        if (!['failed', 'dead_letter', 'uncertain'].includes(delivery.status)) {
            return res.status(409).json({
                success: false,
                error: `Entrega com status ${delivery.status} não pode ser reprocessada`,
            });
        }

        const retryKey = `${delivery.idempotency_key}-retry-${Date.now()}`;
        const { data: retryDelivery, error: cloneError } = await supabase
            .from('notification_deliveries')
            .insert({
                ...delivery,
                id: undefined,
                idempotency_key: retryKey,
                status: 'planned',
                attempts: 0,
                scheduled_at: new Date().toISOString(),
                queued_at: null,
                processing_at: null,
                sent_at: null,
                cancelled_at: null,
                provider_message_id: null,
                last_error: null,
                metadata: { ...delivery.metadata, retry_of: delivery.id },
                created_at: undefined,
                updated_at: undefined,
            })
            .select('*')
            .single();
        if (cloneError) throw cloneError;

        await enqueueDelivery(retryDelivery);
        res.json({ success: true, data: retryDelivery });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

module.exports = router;
