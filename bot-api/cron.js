/**
 * Cron Jobs — Automações Personalizadas (Multi-Tenant)
 *
 * Todas as automações fixas antigas foram removidas.
 * Este agendador verifica a cada minuto somente as regras ativas criadas pela
 * própria escola na tabela `public.whatsapp_automacoes_custom`.
 */

const cron = require('node-cron');
const { getActiveEscolas } = require('./whatsapp');
const { supabase } = require('./supabase');
const { executeCustomAutomation } = require('./routes/customAutomations');

const runningIds = new Set();

function getNowSaoPaulo() {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        weekday: 'short',
        hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
    const dayMap = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
    return {
        hhmm: `${parts.hour}:${parts.minute}`,
        weekday: dayMap[parts.weekday] || 1,
    };
}

async function tickCustomAutomations() {
    const activeEscolas = getActiveEscolas();
    if (!activeEscolas || activeEscolas.length === 0) return;

    const { hhmm, weekday } = getNowSaoPaulo();

    const { data: regras, error } = await supabase
        .from('whatsapp_automacoes_custom')
        .select('*')
        .in('escola_id', activeEscolas)
        .eq('ativo', true)
        .neq('gatilho', 'manual');

    if (error || !regras || regras.length === 0) return;

    for (const regra of regras) {
        if (!regra.horario) continue;
        const regraHhmm = String(regra.horario).slice(0, 5);
        if (regraHhmm !== hhmm) continue;

        const dias = Array.isArray(regra.dias_semana) ? regra.dias_semana : [1, 2, 3, 4, 5];
        if (!dias.includes(weekday)) continue;

        // Evita disparo duplicado no mesmo minuto
        if (regra.ultimo_disparo) {
            const diffMs = Date.now() - new Date(regra.ultimo_disparo).getTime();
            if (diffMs < 55 * 1000) continue;
        }

        if (runningIds.has(regra.id)) continue;
        runningIds.add(regra.id);

        console.log(`⏰ [CUSTOM-CRON] Executando "${regra.nome}" (${regra.escola_id.substring(0, 8)}) às ${hhmm}`);
        executeCustomAutomation(regra.escola_id, regra)
            .then((res) => {
                console.log(`✅ [CUSTOM-CRON] ${res.message}`);
            })
            .catch((err) => {
                console.error(`❌ [CUSTOM-CRON] Erro em "${regra.nome}":`, err.message);
            })
            .finally(() => {
                runningIds.delete(regra.id);
            });
    }
}

function initCronJobs() {
    cron.schedule(
        '* * * * *',
        () => {
            tickCustomAutomations().catch((err) => {
                console.error('[CUSTOM-CRON] Erro no tick:', err.message);
            });
        },
        { timezone: 'America/Sao_Paulo' }
    );
    console.log('⏰ [CRON] Agendador de Automações Personalizadas iniciado (verificação a cada 1 min, America/Sao_Paulo).');
}

module.exports = { initCronJobs, tickCustomAutomations };
