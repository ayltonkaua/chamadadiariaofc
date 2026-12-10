/**
 * Gestor (Admin Dashboard) Service
 *
 * Business logic for management dashboard analytics.
 * Note: Uses type assertions for custom RPCs not in generated types.
 */

import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/core';
import type {
    KpiData,
    KpiAdminData,
    TurmaComparisonData,
    AlunoRiscoData,
    AlunoFaltasConsecutivasData,
    UltimaObservacaoData,
    TurmaMetadata,
    UltimaPresenca,
    FrequenciaDisciplinaData,
    FaltasDiaSemanaData,
    DashboardGestorData
} from '../types/gestor.types';

const log = logger.child('GestorService');

async function safeCallRpc(name: string, params?: Record<string, unknown>) {
    try {
        const result = await (supabase.rpc as (name: string, params?: Record<string, unknown>) => ReturnType<typeof supabase.rpc>)(name, params);
        return result;
    } catch (e) {
        log.warn(`RPC ${name} failed`, { error: String(e) });
        return { data: null, error: e };
    }
}

export const gestorService = {
    async getDashboardData(escolaId: string, filtroAnoLetivoId?: string): Promise<DashboardGestorData> {
        log.info('Loading dashboard data', { escolaId, filtroAnoLetivoId });

        const kpiPromise = safeCallRpc('get_escola_kpis', {
            _escola_id: escolaId,
            _ano_letivo_id: filtroAnoLetivoId ? filtroAnoLetivoId : null
        });
        const kpiAdminPromise = safeCallRpc('get_kpis_administrativos', { _escola_id: escolaId });
        const comparativoPromise = safeCallRpc('get_comparativo_turmas', {
            p_escola_id: escolaId,
            p_ano_letivo_id: filtroAnoLetivoId ? filtroAnoLetivoId : null
        });
        const riscoPromise = safeCallRpc('get_alunos_em_risco_anual', {
            limite_faltas: 5,
            _escola_id: escolaId,
            _ano_letivo_id: filtroAnoLetivoId ? filtroAnoLetivoId : null
        });
        const consecPromise = safeCallRpc('get_alunos_faltas_consecutivas', { dias_seguidos: 3, _escola_id: escolaId });
        const obsPromise = safeCallRpc('get_ultimas_observacoes', { limite: 10, _escola_id: escolaId });
        const freqPromise = safeCallRpc('get_frequencia_por_disciplina', {
            p_escola_id: escolaId,
            p_ano_letivo_id: filtroAnoLetivoId ? filtroAnoLetivoId : null
        });

        const turmasPromise = supabase.from('turmas').select('id, nome, turno').eq('escola_id', escolaId).order('nome');
        const faltasDiaSemanaPromise = safeCallRpc('get_faltas_por_dia_semana', {
            _escola_id: escolaId,
            _dias: 15,
            _ano_letivo_id: filtroAnoLetivoId ? filtroAnoLetivoId : null
        });

        const [
            kpiRes,
            kpiAdminRes,
            comparativoResult,
            riscoRes,
            consecRes,
            obsRes,
            turmasListRes,
            faltasDiaSemanaRes,
            freqRes
        ] = await Promise.all([
            kpiPromise,
            kpiAdminPromise,
            comparativoPromise,
            riscoPromise,
            consecPromise,
            obsPromise,
            turmasPromise,
            faltasDiaSemanaPromise,
            freqPromise
        ]);

        if (kpiRes.error) log.warn('get_escola_kpis failed', { error: String(kpiRes.error) });
        if (comparativoResult.error) log.warn('get_comparativo_turmas failed', { error: String(comparativoResult.error) });
        if (turmasListRes.error) log.warn('turmas query failed', { error: String(turmasListRes.error) });

        return {
            kpis: (kpiRes.data as unknown as KpiData) ?? null,
            kpisAdmin: (kpiAdminRes.data as unknown as KpiAdminData) ?? null,
            turmaComparison: (comparativoResult.data as unknown as TurmaComparisonData[]) ?? [],
            alunosRisco: (riscoRes.data as unknown as AlunoRiscoData[]) ?? [],
            alunosConsecutivos: (consecRes.data as unknown as AlunoFaltasConsecutivasData[]) ?? [],
            ultimasObservacoes: (obsRes.data as unknown as UltimaObservacaoData[]) ?? [],
            turmasDisponiveis: (turmasListRes.data as TurmaMetadata[]) ?? [],
            faltasPorDiaSemana: (faltasDiaSemanaRes.data as unknown as FaltasDiaSemanaData[]) ?? [],
            frequenciaDisciplina: (freqRes.data as unknown as FrequenciaDisciplinaData[]) ?? []
        };
    },

    async getUltimasPresencasAluno(alunoId: string): Promise<UltimaPresenca[]> {
        log.debug('Getting ultimas presencas', { alunoId });

        const { data, error } = await safeCallRpc('get_ultimas_presencas_aluno', {
            p_aluno_id: alunoId
        });

        if (error) {
            log.error('Failed to get ultimas presencas', error);
            return [];
        }

        return ((data as unknown as UltimaPresenca[]) ?? []).slice(0, 3);
    },

    async getUltimasPresencasBatch(alunoIds: string[]): Promise<Map<string, UltimaPresenca[]>> {
        if (!alunoIds.length) return new Map();

        const { data, error } = await safeCallRpc('get_ultimas_presencas_batch', {
            p_aluno_ids: alunoIds
        });

        if (error || !data) {
            log.warn('Batch presencas failed, falling back', { error: String(error) });
            return new Map();
        }

        const map = new Map<string, UltimaPresenca[]>();
        for (const row of (data as any[])) {
            const arr = map.get(row.aluno_id) || [];
            arr.push({ data_chamada: row.data_chamada, presente: row.presente });
            map.set(row.aluno_id, arr);
        }
        return map;
    },

    /**
     * Resumo mensal de chamadas para exportação
     * - Paginado em lotes de 1.000 linhas (evita o limite silencioso do Supabase)
     * - Separa faltas justificadas (atestados aprovados) de faltas não justificadas
     */
    async getResumoMensal(escolaId: string, anoLetivoId?: string | null): Promise<{
        mesBase: string;
        mes: string;
        chamadasRealizadas: number;
        totalPresencas: number;
        totalFaltasJustificadas: number;
        totalFaltas: number;
        taxaPresenca: number;
        percentualFaltas: number;
    }[]> {
        log.debug('Getting resumo mensal', { escolaId, anoLetivoId });

        let dataInicio: string | null = null;
        let dataFim: string | null = null;

        if (anoLetivoId) {
            const { data: anoLetivo } = await supabase
                .from('anos_letivos')
                .select('data_inicio, data_fim')
                .eq('id', anoLetivoId)
                .single();
            if (anoLetivo) {
                dataInicio = anoLetivo.data_inicio;
                dataFim = anoLetivo.data_fim;
            }
        }

        const PAGE_SIZE = 1000;
        const MAX_PAGES = 50;
        const allRows: Array<{
            data_chamada: string | null;
            presente: boolean | null;
            falta_justificada: boolean | null;
            turma_id: string | null;
        }> = [];

        for (let page = 0; page < MAX_PAGES; page++) {
            const from = page * PAGE_SIZE;
            const to = from + PAGE_SIZE - 1;

            let query = supabase
                .from('presencas')
                .select('data_chamada, presente, falta_justificada, turma_id')
                .eq('escola_id', escolaId)
                .order('data_chamada', { ascending: true })
                .range(from, to);

            if (dataInicio) query = query.gte('data_chamada', dataInicio);
            if (dataFim) query = query.lte('data_chamada', dataFim);

            const { data, error } = await query;
            if (error) {
                log.error('Failed to fetch presencas for resumo', { error: String(error), page });
                break;
            }
            if (!data || data.length === 0) break;

            allRows.push(...data);
            if (data.length < PAGE_SIZE) break;
        }

        if (allRows.length === 0) return [];

        const mapByMonth = new Map<
            string,
            { presencas: number; justificadas: number; faltasNaoJustificadas: number; rollCalls: Set<string> }
        >();
        const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

        for (const p of allRows) {
            let mesBase = '';
            let dataLocalStr = '';

            if (p.data_chamada && p.data_chamada.includes('T')) {
                const d = new Date(p.data_chamada);
                const spTime = new Intl.DateTimeFormat('en-US', {
                    timeZone: 'America/Sao_Paulo',
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit'
                }).format(d);
                const [mes, dia, ano] = spTime.split('/');
                mesBase = `${ano}-${mes}`;
                dataLocalStr = `${ano}-${mes}-${dia}`;
            } else if (p.data_chamada) {
                mesBase = p.data_chamada.substring(0, 7);
                dataLocalStr = p.data_chamada;
            }

            if (!mesBase) continue;

            if (!mapByMonth.has(mesBase)) {
                mapByMonth.set(mesBase, {
                    presencas: 0,
                    justificadas: 0,
                    faltasNaoJustificadas: 0,
                    rollCalls: new Set(),
                });
            }
            const agg = mapByMonth.get(mesBase)!;
            if (p.presente) {
                agg.presencas++;
            } else if (p.falta_justificada) {
                agg.justificadas++;
            } else {
                agg.faltasNaoJustificadas++;
            }

            if (p.turma_id && dataLocalStr) {
                agg.rollCalls.add(`${dataLocalStr}_${p.turma_id}`);
            }
        }

        const result = Array.from(mapByMonth.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([mesBase, agg]) => {
                const [ano, mes] = mesBase.split('-');
                const mesNum = parseInt(mes, 10);
                const totalRegistros = agg.presencas + agg.justificadas + agg.faltasNaoJustificadas;
                const taxaPresenca =
                    totalRegistros > 0
                        ? ((agg.presencas + agg.justificadas) / totalRegistros) * 100
                        : 0;
                const percentualFaltas =
                    totalRegistros > 0 ? (agg.faltasNaoJustificadas / totalRegistros) * 100 : 0;

                return {
                    mesBase,
                    mes: `${monthNames[mesNum - 1] || mes}/${ano}`,
                    chamadasRealizadas: agg.rollCalls.size,
                    totalPresencas: agg.presencas,
                    totalFaltasJustificadas: agg.justificadas,
                    totalFaltas: agg.faltasNaoJustificadas,
                    taxaPresenca: Number(taxaPresenca.toFixed(1)),
                    percentualFaltas: Number(percentualFaltas.toFixed(1)),
                };
            });

        return result;
    },

    async getBuscaAtivaResumo(escolaId: string, alunoIds: string[]): Promise<Map<string, { contatado: boolean, ultimoContato?: string, totalContatos: number, ultimoStatus?: string, historico: any[] }>> {
        if (!alunoIds.length) return new Map();

        const { data, error } = await supabase
            .from('registros_contato_busca_ativa' as any)
            .select('aluno_id, data_contato, created_at, status_funil, forma_contato, justificativa_faltas, monitor_responsavel, template_id, resultado_contato')
            .eq('escola_id', escolaId)
            .in('aluno_id', alunoIds)
            .order('created_at', { ascending: false });

        if (error) {
            log.warn('Failed to fetch registros busca ativa', { error: String(error) });
            return new Map();
        }

        const map = new Map<string, { contatado: boolean, ultimoContato?: string, totalContatos: number, ultimoStatus?: string, historico: any[] }>();
        for (const row of ((data as any[]) || [])) {
            const existing = map.get(row.aluno_id);
            const contatoConfirmado = row.resultado_contato !== 'WHATSAPP_ABERTO';
            if (!existing) {
                map.set(row.aluno_id, {
                    contatado: contatoConfirmado,
                    ultimoContato: row.created_at || row.data_contato,
                    totalContatos: 1,
                    ultimoStatus: row.status_funil,
                    historico: [row]
                });
            } else {
                existing.contatado = existing.contatado || contatoConfirmado;
                existing.totalContatos++;
                existing.historico.push(row);
            }
        }
        return map;
    },

    async getKpis(escolaId: string): Promise<KpiData | null> {
        const { data, error } = await safeCallRpc('get_escola_kpis', { _escola_id: escolaId });

        if (error) {
            log.error('Failed to get KPIs', error);
            return null;
        }

        return data as unknown as KpiData;
    },

    async getKpisAdmin(escolaId: string): Promise<KpiAdminData | null> {
        const { data, error } = await safeCallRpc('get_kpis_administrativos', { _escola_id: escolaId });

        if (error) {
            log.error('Failed to get admin KPIs', error);
            return null;
        }

        return data as unknown as KpiAdminData;
    }
};
