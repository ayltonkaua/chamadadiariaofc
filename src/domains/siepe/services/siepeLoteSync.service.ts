/**
 * SIEPE Batch Sync Service (Multi-Turmas)
 *
 * Orquestra a sincronização de Boletins (notas + faltas consolidadas) e
 * Mapas de Frequência (faltas dia a dia) para múltiplas turmas selecionadas
 * em um único fluxo contínuo, com:
 * - Renovação automática da sessão SIEPE entre turmas (evita expiração em lotes longos)
 * - Execução sequencial resiliente (erro em 1 turma não interrompe as demais)
 * - Cancelamento limpo via AbortSignal (preserva tudo que já foi salvo)
 * - Proteção anti-vazamento de turma herdada de `sincronizarBoletimTurmaSiepe`
 */

import { supabase } from "@/integrations/supabase/client";
import { siepeClient, SiepeApiError } from "./siepeClient.service";
import { sincronizarBoletimTurmaSiepe } from "./siepeBoletimSync.service";
import { sincronizarMapasTurmaSiepe } from "./siepeMapaSync.service";
import type { BoletimLoteResponse, ConflitoTurmaSiepeItem } from "../types/siepe.types";

export interface TurmaParaSyncLote {
  id: string;
  nome: string;
  siepe_turma_id: string | null;
  siepe_curso_id: string | null;
  siepe_serie_id: string | null;
  siepe_ultima_sync: string | null;
  totalAlunos: number;
  matriculas: string[];
}

export type StatusItemLote =
  | "aguardando"
  | "processando"
  | "concluida"
  | "parcial"
  | "erro"
  | "cancelada";

export interface ProgressoTurmaLote {
  turmaId: string;
  turmaNome: string;
  status: StatusItemLote;
  etapa: string;
  alunosProcessados: number;
  notasSalvas: number;
  mapasSincronizados: number;
  conflitosTurma: ConflitoTurmaSiepeItem[];
  erros: string[];
}

export interface ResultadoSyncLote {
  turmasConcluidas: number;
  turmasParciais: number;
  turmasComErro: number;
  cancelado: boolean;
  totalAlunosProcessados: number;
  totalNotasSalvas: number;
  totalMapasSincronizados: number;
  totalConflitosTurma: number;
  itens: ProgressoTurmaLote[];
}

/**
 * Carrega todas as turmas ativas da escola com vínculo SIEPE e matrículas locais
 * prontas para seleção no modal de sincronização em lote.
 */
export async function carregarTurmasParaSyncLote(
  escolaId: string,
  anoLetivoId?: string | null,
): Promise<TurmaParaSyncLote[]> {
  let turmasQuery = (supabase as any)
    .from("turmas")
    .select("id, nome, siepe_turma_id, siepe_curso_id, siepe_serie_id, siepe_ultima_sync")
    .eq("escola_id", escolaId)
    .order("nome", { ascending: true });

  if (anoLetivoId) {
    turmasQuery = turmasQuery.eq("ano_letivo_id", anoLetivoId);
  }

  const [{ data: turmasRaw, error: tErr }, { data: alunosRaw, error: aErr }] =
    await Promise.all([
      turmasQuery,
      (supabase as any)
        .from("alunos")
        .select("turma_id, matricula, situacao")
        .eq("escola_id", escolaId),
    ]);

  if (tErr) throw new Error(tErr.message || "Erro ao carregar turmas.");
  if (aErr) throw new Error(aErr.message || "Erro ao carregar alunos.");

  const matriculasPorTurma = new Map<string, string[]>();
  for (const a of (alunosRaw || []) as Array<{
    turma_id: string;
    matricula: string | null;
    situacao: string | null;
  }>) {
    if (a.situacao && a.situacao !== "ativo") continue;
    const mat = String(a.matricula || "").trim();
    const arr = matriculasPorTurma.get(a.turma_id) || [];
    if (mat) arr.push(mat);
    matriculasPorTurma.set(a.turma_id, arr);
  }

  return (
    (turmasRaw || []) as Array<{
      id: string;
      nome: string;
      siepe_turma_id: string | null;
      siepe_curso_id: string | null;
      siepe_serie_id: string | null;
      siepe_ultima_sync: string | null;
    }>
  ).map((t) => {
    const mats = matriculasPorTurma.get(t.id) || [];
    return {
      ...t,
      totalAlunos: mats.length,
      matriculas: mats,
    };
  });
}

export async function sincronizarTurmasEmLoteSiepe(params: {
  token: string;
  getToken?: () => Promise<string | null>;
  escolaId: string;
  userId?: string;
  ano: number;
  turmas: TurmaParaSyncLote[];
  criarDisciplinasAutomaticamente: boolean;
  incluirItinerarios: boolean;
  sincronizarMapas: boolean;
  signal?: AbortSignal;
  onUpdate?: (
    itens: ProgressoTurmaLote[],
    currentIndex: number,
    etapaGlobal: string,
  ) => void;
}): Promise<ResultadoSyncLote> {
  const {
    escolaId,
    userId,
    ano,
    turmas,
    criarDisciplinasAutomaticamente,
    incluirItinerarios,
    sincronizarMapas,
    signal,
    onUpdate,
  } = params;

  let activeToken = params.token;

  const itens: ProgressoTurmaLote[] = turmas.map((t) => ({
    turmaId: t.id,
    turmaNome: t.nome,
    status: "aguardando",
    etapa: "Na fila...",
    alunosProcessados: 0,
    notasSalvas: 0,
    mapasSincronizados: 0,
    conflitosTurma: [],
    erros: [],
  }));

  const emit = (idx: number, etapaGlobal: string) => {
    onUpdate?.(
      itens.map((it) => ({ ...it })),
      idx,
      etapaGlobal,
    );
  };

  let cancelado = false;

  for (let i = 0; i < turmas.length; i++) {
    if (signal?.aborted) {
      cancelado = true;
      for (let j = i; j < itens.length; j++) {
        itens[j].status = "cancelada";
        itens[j].etapa = "Cancelada pelo usuário";
      }
      emit(i, "Sincronização em lote cancelada.");
      break;
    }

    const turma = turmas[i];
    const item = itens[i];
    item.status = "processando";
    item.etapa = "Preparando consulta no SIEPE...";
    emit(i, `Turma ${i + 1} de ${turmas.length}: ${turma.nome}`);

    try {
      // Renova a sessão SIEPE antes de cada turma (evita expiração em lotes longos)
      if (params.getToken && i > 0) {
        const refreshed = await params.getToken();
        if (refreshed) activeToken = refreshed;
      }

      const temVinculoCompleto =
        !!turma.siepe_turma_id && !!turma.siepe_curso_id && !!turma.siepe_serie_id;

      if (!temVinculoCompleto && turma.matriculas.length === 0) {
        item.status = "erro";
        item.etapa = "Sem vínculo SIEPE e sem alunos com matrícula";
        item.erros.push("Turma sem vínculo SIEPE e sem matrículas cadastradas.");
        emit(i, `Pulando ${turma.nome} (sem matrículas)`);
        continue;
      }

      const payload = temVinculoCompleto
        ? {
            ano,
            curso: turma.siepe_curso_id!,
            serie: turma.siepe_serie_id!,
            turma: turma.siepe_turma_id!,
            incluir_transferidos: false,
            incluir_itinerarios: incluirItinerarios,
          }
        : {
            ano,
            matriculas: turma.matriculas,
            incluir_transferidos: false,
            incluir_itinerarios: incluirItinerarios,
          };

      // 1. Dispara job de boletim no SIEPE
      item.etapa = "Coletando boletins no SIEPE...";
      emit(i, `[${i + 1}/${turmas.length}] ${turma.nome} — Coletando boletins...`);

      const job = await siepeClient.iniciarJobBoletim(activeToken, payload);
      const boletimLote = await siepeClient.aguardarJob<BoletimLoteResponse>(
        activeToken,
        job.job_id,
        {
          intervalMs: 1800,
          signal,
          onProgress: (prog) => {
            item.etapa =
              prog.current_label ||
              `Boletins (${prog.done}/${prog.total || "?"})...`;
            emit(
              i,
              `[${i + 1}/${turmas.length}] ${turma.nome} — ${item.etapa}`,
            );
          },
        },
      );

      if (signal?.aborted) {
        throw new DOMException("Cancelado", "AbortError");
      }

      // 2. Persiste notas e faltas consolidadas
      item.etapa = "Salvando notas e faltas no banco...";
      emit(i, `[${i + 1}/${turmas.length}] ${turma.nome} — Salvando boletins...`);

      const syncBol = await sincronizarBoletimTurmaSiepe({
        escolaId,
        userId,
        turmaId: turma.id,
        ano,
        boletimLote,
        criarDisciplinasAutomaticamente,
        incluirItinerarios,
        onProgress: (label) => {
          item.etapa = label;
          emit(i, `[${i + 1}/${turmas.length}] ${turma.nome} — ${label}`);
        },
      });

      item.alunosProcessados = syncBol.alunosProcessados;
      item.notasSalvas = syncBol.notasSalvas;
      item.conflitosTurma = syncBol.conflitosTurma || [];
      item.erros.push(...syncBol.erros);

      // 3. Opcional: Sincroniza Mapas de Frequência (faltas dia a dia)
      if (sincronizarMapas && !signal?.aborted) {
        item.etapa = "Sincronizando mapas de frequência...";
        emit(
          i,
          `[${i + 1}/${turmas.length}] ${turma.nome} — Coletando mapas de faltas...`,
        );

        const syncMap = await sincronizarMapasTurmaSiepe({
          token: activeToken,
          escolaId,
          userId,
          turmaId: turma.id,
          ano,
          signal,
          onProgress: (label) => {
            item.etapa = label;
            emit(i, `[${i + 1}/${turmas.length}] ${turma.nome} — ${label}`);
          },
        });

        item.mapasSincronizados = syncMap.alunosSincronizados;
        item.erros.push(...syncMap.erros);
      }

      item.status = item.erros.length === 0 ? "concluida" : "parcial";
      item.etapa =
        item.erros.length === 0
          ? `${item.alunosProcessados} alunos · ${item.notasSalvas} notas${sincronizarMapas ? ` · ${item.mapasSincronizados} mapas` : ""}`
          : `Concluída com ${item.erros.length} aviso(s)`;
      emit(i, `[${i + 1}/${turmas.length}] ${turma.nome} finalizada.`);
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        signal?.aborted
      ) {
        cancelado = true;
        item.status = "cancelada";
        item.etapa = "Cancelada pelo usuário";
        for (let j = i + 1; j < itens.length; j++) {
          itens[j].status = "cancelada";
          itens[j].etapa = "Cancelada pelo usuário";
        }
        emit(i, "Sincronização em lote cancelada.");
        break;
      }

      // Se a sessão SIEPE expirou, interrompe para o usuário reautenticar
      if (err instanceof SiepeApiError && err.isSessionExpired) {
        item.status = "erro";
        item.etapa = "Sessão SIEPE expirada";
        item.erros.push("Sua sessão no SIEPE expirou durante o lote.");
        throw err;
      }

      const msg =
        err instanceof Error ? err.message : "Erro inesperado ao sincronizar turma.";
      item.status = "erro";
      item.etapa = msg;
      item.erros.push(msg);
      emit(i, `[${i + 1}/${turmas.length}] Erro em ${turma.nome} — seguindo para próxima...`);
    }
  }

  return {
    turmasConcluidas: itens.filter((i) => i.status === "concluida").length,
    turmasParciais: itens.filter((i) => i.status === "parcial").length,
    turmasComErro: itens.filter((i) => i.status === "erro").length,
    cancelado,
    totalAlunosProcessados: itens.reduce((s, i) => s + i.alunosProcessados, 0),
    totalNotasSalvas: itens.reduce((s, i) => s + i.notasSalvas, 0),
    totalMapasSincronizados: itens.reduce((s, i) => s + i.mapasSincronizados, 0),
    totalConflitosTurma: itens.reduce((s, i) => s + i.conflitosTurma.length, 0),
    itens,
  };
}
