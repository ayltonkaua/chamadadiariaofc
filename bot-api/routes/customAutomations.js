/**
 * Custom Automations Executor & Routes
 *
 * Executa exclusivamente as automações personalizadas criadas pela escola
 * na tabela `public.whatsapp_automacoes_custom`.
 */

const express = require('express');
const router = express.Router();
const { supabase } = require('../supabase');
const { sendMessage, sendMessageToGroup, isConnected } = require('../whatsapp');
const { formatMessage, sanitizePhone, delay } = require('../utils/formatMessage');

const SEND_DELAY_MS = 8000;

function getTodayIsoBR() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
    return parts; // YYYY-MM-DD
}

async function executeCustomAutomation(escolaId, automation) {
    if (!isConnected(escolaId)) {
        throw new Error('WhatsApp não conectado para esta escola. Escaneie o QR Code primeiro.');
    }

    const todayIso = getTodayIsoBR();
    const todayBr = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    let sent = 0;
    let failed = 0;

    // 1. Destino = Grupo WhatsApp (1 mensagem para o grupo)
    if (automation.destino_tipo === 'grupo_whatsapp') {
        if (!automation.destino_id) {
            throw new Error('Grupo do WhatsApp não configurado nesta automação.');
        }

        let faltasCount = 0;
        if (automation.gatilho === 'falta_dia') {
            const { count } = await supabase
                .from('presencas')
                .select('id', { count: 'exact', head: true })
                .eq('escola_id', escolaId)
                .eq('data_chamada', todayIso)
                .eq('presente', false)
                .eq('falta_justificada', false);
            faltasCount = count || 0;
            if (faltasCount === 0) {
                return { sent: 0, failed: 0, message: 'Nenhuma falta registrada hoje — nada enviado.' };
            }
        }

        const msg = formatMessage(automation.mensagem_template, {
            nome: automation.destino_nome || 'Grupo',
            responsavel: 'Equipe',
            turma: automation.destino_nome || 'Escola',
            faltas: faltasCount,
            data: todayBr,
        });

        try {
            await sendMessageToGroup(escolaId, automation.destino_id, msg);
            await supabase.from('whatsapp_logs').insert({
                escola_id: escolaId,
                telefone: automation.destino_id,
                mensagem: msg,
                tipo: 'automacao_custom',
                status: 'enviado',
            });
            sent = 1;
        } catch (err) {
            await supabase.from('whatsapp_logs').insert({
                escola_id: escolaId,
                telefone: automation.destino_id,
                mensagem: msg,
                tipo: 'automacao_custom',
                status: 'falha',
                erro: err.message,
            });
            failed = 1;
        }
    } else {
        // 2. Destino = Responsável ou Turma específica
        let alunosQuery = supabase
            .from('alunos')
            .select('id, nome, nome_responsavel, telefone_responsavel, turma_id, turmas:turma_id(nome)')
            .eq('escola_id', escolaId)
            .eq('situacao', 'ativo')
            .not('telefone_responsavel', 'is', null);

        if (automation.destino_tipo === 'turma' && automation.destino_id) {
            alunosQuery = alunosQuery.eq('turma_id', automation.destino_id);
        }

        const { data: alunos, error: aErr } = await alunosQuery;
        if (aErr) throw aErr;

        let targets = [];

        if (automation.gatilho === 'falta_dia') {
            const { data: faltasHoje } = await supabase
                .from('presencas')
                .select('aluno_id')
                .eq('escola_id', escolaId)
                .eq('data_chamada', todayIso)
                .eq('presente', false)
                .eq('falta_justificada', false);
            const faltososSet = new Set((faltasHoje || []).map((f) => f.aluno_id));
            targets = (alunos || [])
                .filter((a) => faltososSet.has(a.id))
                .map((a) => ({ aluno: a, faltas: 1 }));
        } else if (automation.gatilho === 'faltas_consecutivas') {
            const minFaltas = Math.max(1, Number(automation.min_faltas || 2));
            for (const aluno of alunos || []) {
                const { data: presencas } = await supabase
                    .from('presencas')
                    .select('presente, falta_justificada')
                    .eq('aluno_id', aluno.id)
                    .eq('escola_id', escolaId)
                    .order('data_chamada', { ascending: false })
                    .limit(minFaltas + 2);

                let consecutivas = 0;
                for (const p of presencas || []) {
                    if (!p.presente && !p.falta_justificada) consecutivas++;
                    else break;
                }
                if (consecutivas >= minFaltas) {
                    targets.push({ aluno, faltas: consecutivas });
                }
            }
        } else {
            // horario_fixo ou manual -> envia para todos os alunos selecionados (turma ou escola)
            targets = (alunos || []).map((a) => ({ aluno: a, faltas: 0 }));
        }

        for (let i = 0; i < targets.length; i++) {
            const { aluno, faltas } = targets[i];
            const phone = sanitizePhone(aluno.telefone_responsavel);
            if (!phone) continue;

            const turmaObj = Array.isArray(aluno.turmas) ? aluno.turmas[0] : aluno.turmas;
            const msg = formatMessage(automation.mensagem_template, {
                nome: aluno.nome,
                responsavel: aluno.nome_responsavel || 'Responsável',
                turma: turmaObj?.nome || '',
                faltas,
                data: todayBr,
            });

            try {
                await sendMessage(escolaId, phone, msg);
                await supabase.from('whatsapp_logs').insert({
                    escola_id: escolaId,
                    aluno_id: aluno.id,
                    telefone: phone,
                    mensagem: msg,
                    tipo: 'automacao_custom',
                    status: 'enviado',
                });
                sent++;
            } catch (err) {
                await supabase.from('whatsapp_logs').insert({
                    escola_id: escolaId,
                    aluno_id: aluno.id,
                    telefone: phone,
                    mensagem: msg,
                    tipo: 'automacao_custom',
                    status: 'falha',
                    erro: err.message,
                });
                failed++;
            }

            if (i < targets.length - 1) {
                await delay(SEND_DELAY_MS);
            }
        }
    }

    await supabase
        .from('whatsapp_automacoes_custom')
        .update({ ultimo_disparo: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', automation.id);

    return {
        sent,
        failed,
        message: `Automação "${automation.nome}": ${sent} enviada(s), ${failed} falha(s).`,
    };
}

router.post('/custom-automations/:id/run', async (req, res) => {
    try {
        const { id } = req.params;
        const { data: automation, error } = await supabase
            .from('whatsapp_automacoes_custom')
            .select('*')
            .eq('id', id)
            .eq('escola_id', req.escolaId)
            .maybeSingle();

        if (error) throw error;
        if (!automation) {
            return res.status(404).json({ success: false, error: 'Automação não encontrada.' });
        }

        const result = await executeCustomAutomation(req.escolaId, automation);
        res.json({ success: true, data: result });
    } catch (err) {
        console.error('[CUSTOM-AUTO] Erro ao executar:', err.message);
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = { router, executeCustomAutomation };
