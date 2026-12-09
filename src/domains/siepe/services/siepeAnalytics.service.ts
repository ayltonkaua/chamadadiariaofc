/**
 * SIEPE Analytics Service
 *
 * Inteligência de cruzamento SIEPE × Chamada Diária:
 * - Matriz de Risco (Frequência SIEPE × Notas do Boletim)
 * - Conciliação de Atestados Aprovados × Faltas por Dia no SIEPE
 * - Agregação Executiva da Escola e Turmas para o DashboardGestorPage
 *   (via RPC agregada no PostgreSQL ou paginação completa — sem limite de 1.000 linhas)
 */

import { supabase } from "@/integrations/supabase/client";
import type {
  AlunoIntervencaoPrioritaria,
  AtestadoLocalResumo,
  ConciliacaoAtestadoItem,
  DisciplinaMediaResumo,
  PainelSiepeEscolaData,
  PendenciaAtestadoEscolaItem,
  RiscoSiepeResultado,
  SiepeMapaData,
  SiepeMapaDia,
  TurmaRankingSiepe,
} from "../types/siepe.types";

export interface NotaSimplesRow {
  aluno_id?: string;
  disciplina_id?: string;
  disciplina_nome?: string;
  valor: number | null;
  nota_lancada?: boolean | null;
  faltas_justificadas?: number | null;
  faltas_nao_justificadas?: number | null;
}

/**
 * Calcula a média por disciplina a partir das notas de trimestres (1-3) do aluno.
 * Ignora registros sem nota lançada (`valor === null` ou `nota_lancada === false`).
 */
export function calcularMediasPorDisciplina(
  notas: NotaSimplesRow[],
): DisciplinaMediaResumo[] {
  const map = new Map<string, { nome: string; soma: number; qtd: number }>();

  for (const n of notas) {
    if (
      n.nota_lancada === false ||
      n.valor === null ||
      n.valor === undefined ||
      isNaN(Number(n.valor))
    ) {
      continue;
    }
    const key = n.disciplina_id || n.disciplina_nome || "desconhecida";
    const nome = n.disciplina_nome || key;
    const current = map.get(key) || { nome, soma: 0, qtd: 0 };
    current.soma += Number(n.valor);
    current.qtd += 1;
    map.set(key, current);
  }

  return Array.from(map.values())
    .filter((item) => item.qtd > 0)
    .map((item) => ({
      disciplina: item.nome,
      media: Number((item.soma / item.qtd).toFixed(1)),
    }));
}

/**
 * Matriz de Risco oficial (Frequência SIEPE × Notas do Boletim):
 * - Crítico: Freq < 75% OU (Freq < 80% E >= 3 disciplinas < 6.0)
 * - Alerta de Frequência: 75% <= Freq < 80% (com < 3 disciplinas < 6.0)
 * - Alerta Pedagógico: Freq >= 80% (ou sem freq.) E >= 3 disciplinas < 6.0
 * - Regular: Freq >= 80% E < 3 disciplinas < 6.0
 */
export function classificarRiscoSiepe(
  frequenciaSiepe: number | null | undefined,
  mediasPorDisciplina: DisciplinaMediaResumo[] = [],
): RiscoSiepeResultado {
  const freq =
    frequenciaSiepe !== null &&
    frequenciaSiepe !== undefined &&
    !isNaN(Number(frequenciaSiepe))
      ? Number(frequenciaSiepe)
      : null;

  const disciplinasAbaixoMedia = mediasPorDisciplina
    .filter((d) => d.media < 6.0)
    .sort((a, b) => a.media - b.media);

  const qtdAbaixo6 = disciplinasAbaixoMedia.length;

  if (freq === null && mediasPorDisciplina.length === 0) {
    return {
      nivel: "sem_dados",
      label: "Sem dados SIEPE",
      descricao: "Sincronize o boletim ou mapa do SIEPE para calcular o risco.",
      score: 0,
      motivos: [],
      disciplinasAbaixoMedia: [],
    };
  }

  const motivos: string[] = [];

  if (freq !== null && freq < 75) {
    motivos.push(`Frequência SIEPE crítica (${freq.toFixed(1)}% — abaixo de 75% LDB)`);
  } else if (freq !== null && freq < 80) {
    motivos.push(
      `Frequência SIEPE em alerta (${freq.toFixed(1)}% — risco Pé-de-Meia 80%)`,
    );
  }

  if (qtdAbaixo6 >= 3) {
    const lista = disciplinasAbaixoMedia
      .slice(0, 4)
      .map((d) => `${d.disciplina} (${d.media.toFixed(1)})`)
      .join(", ");
    motivos.push(`${qtdAbaixo6} disciplinas abaixo de 6,0: ${lista}`);
  }

  if (
    (freq !== null && freq < 75) ||
    (freq !== null && freq < 80 && qtdAbaixo6 >= 3)
  ) {
    const deficitFreq = freq !== null ? Math.max(0, 85 - freq) * 2 : 0;
    const score = Math.min(100, Math.round(70 + deficitFreq + qtdAbaixo6 * 3));
    return {
      nivel: "critico",
      label: "Crítico",
      descricao:
        freq !== null && freq < 75
          ? "Risco LDB (< 75%): intervenção imediata recomendada."
          : "Frequência < 80% combinada com 3+ disciplinas abaixo da média.",
      score,
      motivos,
      disciplinasAbaixoMedia,
    };
  }

  if (freq !== null && freq < 80) {
    const score = Math.min(69, Math.round(50 + (80 - freq) * 3 + qtdAbaixo6 * 2));
    return {
      nivel: "alerta_frequencia",
      label: "Alerta de Frequência",
      descricao: "Entre 75% e 80% — risco de perder Pé-de-Meia e entrar em reprovação.",
      score,
      motivos,
      disciplinasAbaixoMedia,
    };
  }

  if (qtdAbaixo6 >= 3) {
    const score = Math.min(60, 35 + qtdAbaixo6 * 4);
    return {
      nivel: "alerta_pedagogico",
      label: "Alerta Pedagógico",
      descricao: `${qtdAbaixo6} disciplinas abaixo da média 6,0.`,
      score,
      motivos,
      disciplinasAbaixoMedia,
    };
  }

  return {
    nivel: "regular",
    label: "Regular",
    descricao: "Frequência e desempenho dentro do esperado.",
    score: 10,
    motivos: [],
    disciplinasAbaixoMedia,
  };
}

/**
 * Concilia atestados aprovados no Chamada Diária com `faltas_por_dia[]` do SIEPE.
 */
export function conciliarAtestadosComMapa(
  atestados: AtestadoLocalResumo[],
  faltasPorDia: SiepeMapaDia[],
): ConciliacaoAtestadoItem[] {
  const aprovados = (atestados || []).filter(
    (a) => (a.status || "").toLowerCase() === "aprovado" && a.data_inicio && a.data_fim,
  );
  if (aprovados.length === 0 || !faltasPorDia || faltasPorDia.length === 0) {
    return [];
  }

  const pendencias: ConciliacaoAtestadoItem[] = [];

  for (const dia of faltasPorDia) {
    if (!dia.data || Number(dia.nao_justificadas || 0) <= 0) continue;

    const match = aprovados.find(
      (a) => dia.data >= a.data_inicio.slice(0, 10) && dia.data <= a.data_fim.slice(0, 10),
    );
    if (match) {
      pendencias.push({
        data: dia.data,
        aulasNaoJustificadas: Number(dia.nao_justificadas || 0),
        aulasJustificadas: Number(dia.justificadas || 0),
        atestadoId: match.id,
        atestadoInicio: match.data_inicio.slice(0, 10),
        atestadoFim: match.data_fim.slice(0, 10),
        atestadoDescricao: match.descricao || "Atestado aprovado no Chamada Diária",
      });
    }
  }

  return pendencias.sort((a, b) => b.data.localeCompare(a.data));
}

async function fetchNotasAgregadasPorAluno(escolaId: string): Promise<
  Map<string, { medias: DisciplinaMediaResumo[]; fnj: number; fj: number }>
> {
  const result = new Map<
    string,
    { medias: DisciplinaMediaResumo[]; fnj: number; fj: number }
  >();

  // 1. Tenta RPC agregada no PostgreSQL (mais rápida e sem limite de 1.000 linhas)
  const { data: rpcData, error: rpcError } = await (supabase.rpc as any)(
    "get_painel_siepe_notas_resumo",
    { p_escola_id: escolaId },
  );

  if (!rpcError && Array.isArray(rpcData)) {
    for (const row of rpcData as Array<{
      aluno_id: string;
      disciplina_nome: string;
      media_disciplina: number | null;
      qtd_notas: number;
      total_fnj: number;
      total_fj: number;
    }>) {
      const entry = result.get(row.aluno_id) || { medias: [], fnj: 0, fj: 0 };
      if (
        row.qtd_notas > 0 &&
        row.media_disciplina !== null &&
        row.media_disciplina !== undefined
      ) {
        entry.medias.push({
          disciplina: row.disciplina_nome || "Disciplina",
          media: Number(row.media_disciplina),
        });
      }
      entry.fnj += Number(row.total_fnj || 0);
      entry.fj += Number(row.total_fj || 0);
      result.set(row.aluno_id, entry);
    }
    return result;
  }

  // 2. Fallback paginado (lotes de 1.000) para nunca cortar registros no PostgREST
  const rawPorAluno = new Map<
    string,
    { rows: NotaSimplesRow[]; fnj: number; fj: number }
  >();

  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data: page, error } = await (supabase as any)
      .from("notas")
      .select(
        "aluno_id, disciplina_id, valor, faltas_justificadas, faltas_nao_justificadas, disciplina:disciplinas(nome)",
      )
      .eq("escola_id", escolaId)
      .range(offset, offset + pageSize - 1);

    if (error || !Array.isArray(page) || page.length === 0) break;

    for (const n of page as Array<{
      aluno_id: string;
      disciplina_id: string;
      valor: number | null;
      faltas_justificadas: number | null;
      faltas_nao_justificadas: number | null;
      disciplina: { nome: string } | null;
    }>) {
      const entry = rawPorAluno.get(n.aluno_id) || { rows: [], fnj: 0, fj: 0 };
      entry.rows.push({
        aluno_id: n.aluno_id,
        disciplina_id: n.disciplina_id,
        disciplina_nome: n.disciplina?.nome || "Disciplina",
        valor: n.valor,
      });
      entry.fnj += Number(n.faltas_nao_justificadas || 0);
      entry.fj += Number(n.faltas_justificadas || 0);
      rawPorAluno.set(n.aluno_id, entry);
    }

    if (page.length < pageSize) break;
    offset += pageSize;
  }

  for (const [alunoId, entry] of rawPorAluno.entries()) {
    result.set(alunoId, {
      medias: calcularMediasPorDisciplina(entry.rows),
      fnj: entry.fnj,
      fj: entry.fj,
    });
  }

  return result;
}

/**
 * Carrega a visão executiva SIEPE de toda a escola para o DashboardGestorPage.
 *
 * Caminho rápido (1 única RPC ~25 KB): `get_painel_siepe_dashboard`, que agrega
 * presenças 30d, notas por disciplina e conciliação de atestados direto no Postgres
 * sem trafegar `siepe_mapa_cache` nem linhas cruas de `presencas`.
 */
export async function carregarPainelSiepeEscola(
  escolaId: string,
  anoLetivoId?: string | null,
): Promise<PainelSiepeEscolaData> {
  // 1. Caminho rápido via RPC v2 pré-agregada no PostgreSQL (~90ms)
  const { data: rpcPayload, error: rpcErr } = await (supabase.rpc as any)(
    "get_painel_siepe_dashboard",
    { p_escola_id: escolaId, p_ano_letivo_id: anoLetivoId || null },
  );

  if (!rpcErr && rpcPayload) {
    if (rpcPayload.version === 2 && rpcPayload.kpis) {
      return montarPainelDeRpcV2(rpcPayload);
    }
    if (Array.isArray(rpcPayload.turmas)) {
      return montarPainelDeRpcPayload(rpcPayload);
    }
  }

  // 2. Fallback leve (caso a migration da RPC ainda não tenha sido aplicada):
  //    NUNCA baixa `siepe_mapa_cache` (JSONB pesado) nem 10k `presencas`!
  const [{ data: turmasRaw }, alunosQueryRes, notasAgregadas] = await Promise.all([
    (supabase as any)
      .from("turmas")
      .select("id, nome, siepe_turma_id, siepe_ultima_sync")
      .eq("escola_id", escolaId)
      .order("nome", { ascending: true }),
    (supabase as any)
      .from("alunos")
      .select(
        "id, nome, matricula, turma_id, situacao, siepe_id_aluno_matricula, percentual_frequencia_siepe, siepe_mapa_sync_em, siepe_aulas_fnj, siepe_aulas_fj",
      )
      .eq("escola_id", escolaId),
    fetchNotasAgregadasPorAluno(escolaId),
  ]);

  let alunosRaw = alunosQueryRes.data;
  if (alunosQueryRes.error) {
    const fallback = await (supabase as any)
      .from("alunos")
      .select(
        "id, nome, matricula, turma_id, situacao, siepe_id_aluno_matricula, percentual_frequencia_siepe",
      )
      .eq("escola_id", escolaId);
    alunosRaw = fallback.data;
  }

  const turmas = ((turmasRaw || []) as Array<{
    id: string;
    nome: string;
    siepe_turma_id: string | null;
    siepe_ultima_sync: string | null;
  }>).map((t) => ({ ...t, media_local_30d: null as number | null }));

  const alunos = ((alunosRaw || []) as Array<{
    id: string;
    nome: string;
    matricula: string;
    turma_id: string;
    situacao: string | null;
    siepe_id_aluno_matricula: string | null;
    percentual_frequencia_siepe: number | null;
    siepe_mapa_sync_em?: string | null;
    siepe_aulas_fnj?: number | null;
    siepe_aulas_fj?: number | null;
  }>)
    .filter((a) => !a.situacao || a.situacao === "ativo")
    .map((a) => {
      const notasEntry = notasAgregadas.get(a.id);
      const medias = notasEntry?.medias || [];
      return {
        id: a.id,
        nome: a.nome,
        matricula: a.matricula,
        turma_id: a.turma_id,
        siepe_id_aluno_matricula: a.siepe_id_aluno_matricula,
        percentual_frequencia_siepe: a.percentual_frequencia_siepe,
        tem_mapa_cache: !!a.siepe_mapa_sync_em,
        tem_boletim: medias.length > 0,
        fnj:
          a.siepe_aulas_fnj !== null && a.siepe_aulas_fnj !== undefined
            ? Number(a.siepe_aulas_fnj)
            : notasEntry?.fnj || 0,
        fj:
          a.siepe_aulas_fj !== null && a.siepe_aulas_fj !== undefined
            ? Number(a.siepe_aulas_fj)
            : notasEntry?.fj || 0,
        disciplinas_abaixo_6: medias.filter((d) => d.media < 6.0),
      };
    });

  return montarPainelDeRpcPayload({
    turmas,
    alunos,
    atestados_pendentes: [],
  });
}

function montarPainelDeRpcV2(payload: {
  kpis: PainelSiepeEscolaData["kpis"];
  ranking_turmas: TurmaRankingSiepe[];
  lista_prioritaria: Array<{
    id: string;
    nome: string;
    matricula: string;
    turma_id: string;
    turma_nome: string;
    siepe_id_aluno_matricula: string | null;
    percentual_frequencia_siepe: number | null;
    tem_boletim: boolean;
    fnj: number;
    fj: number;
    disciplinas_abaixo_6: DisciplinaMediaResumo[];
  }>;
  atestados_pendentes?: PendenciaAtestadoEscolaItem[];
}): PainelSiepeEscolaData {
  const listaPrioritaria: AlunoIntervencaoPrioritaria[] = (
    payload.lista_prioritaria || []
  ).map((aluno) => {
    const freq =
      aluno.percentual_frequencia_siepe !== null &&
      aluno.percentual_frequencia_siepe !== undefined
        ? Number(aluno.percentual_frequencia_siepe)
        : null;
    const abaixo6 = Array.isArray(aluno.disciplinas_abaixo_6)
      ? aluno.disciplinas_abaixo_6
      : [];
    const mediasParaRisco: DisciplinaMediaResumo[] =
      abaixo6.length > 0
        ? abaixo6
        : aluno.tem_boletim
          ? [{ disciplina: "Regular", media: 7 }]
          : [];
    return {
      id: aluno.id,
      nome: aluno.nome,
      matricula: aluno.matricula,
      turmaId: aluno.turma_id,
      turmaNome: aluno.turma_nome || "Sem turma",
      siepeIdAlunoMatricula: aluno.siepe_id_aluno_matricula,
      frequenciaSiepe: freq,
      temBoletim: !!aluno.tem_boletim,
      fnj: Number(aluno.fnj || 0),
      fj: Number(aluno.fj || 0),
      risco: classificarRiscoSiepe(freq, mediasParaRisco),
    };
  });

  const rankingTurmas: TurmaRankingSiepe[] = (payload.ranking_turmas || []).map(
    (t) => ({
      ...t,
      mediaFrequenciaSiepe:
        t.mediaFrequenciaSiepe !== null && t.mediaFrequenciaSiepe !== undefined
          ? Number(t.mediaFrequenciaSiepe)
          : null,
      mediaFrequenciaLocal30d:
        t.mediaFrequenciaLocal30d !== null &&
        t.mediaFrequenciaLocal30d !== undefined
          ? Number(t.mediaFrequenciaLocal30d)
          : null,
      divergenciaPercentual:
        t.divergenciaPercentual !== null &&
        t.divergenciaPercentual !== undefined
          ? Number(t.divergenciaPercentual)
          : null,
      matriculas: Array.isArray(t.matriculas) ? t.matriculas : [],
    }),
  );

  return {
    kpis: payload.kpis,
    rankingTurmas,
    listaPrioritaria,
    atestadosPendentes: payload.atestados_pendentes || [],
  };
}

function montarPainelDeRpcPayload(payload: {
  turmas: Array<{
    id: string;
    nome: string;
    siepe_turma_id: string | null;
    siepe_ultima_sync: string | null;
    media_local_30d: number | null;
  }>;
  alunos: Array<{
    id: string;
    nome: string;
    matricula: string;
    turma_id: string;
    siepe_id_aluno_matricula: string | null;
    percentual_frequencia_siepe: number | null;
    tem_mapa_cache: boolean;
    tem_boletim: boolean;
    fnj: number;
    fj: number;
    disciplinas_abaixo_6: DisciplinaMediaResumo[];
  }>;
  atestados_pendentes?: PendenciaAtestadoEscolaItem[];
}): PainelSiepeEscolaData {
  const turmas = payload.turmas || [];
  const alunos = payload.alunos || [];
  const atestadosPendentes = payload.atestados_pendentes || [];

  const turmaNomeMap = new Map(turmas.map((t) => [t.id, t.nome]));
  const agoraMs = Date.now();
  const seteDiasMs = 7 * 24 * 60 * 60 * 1000;

  let riscoLdb = 0;
  let riscoPeDeMeia = 0;
  let alertaPedagogico = 0;
  let totalCriticos = 0;

  const alunosPorTurma = new Map<
    string,
    Array<AlunoIntervencaoPrioritaria & { temMapaCache: boolean }>
  >();
  const listaPrioritaria: AlunoIntervencaoPrioritaria[] = [];

  for (const aluno of alunos) {
    const freq =
      aluno.percentual_frequencia_siepe !== null &&
      aluno.percentual_frequencia_siepe !== undefined
        ? Number(aluno.percentual_frequencia_siepe)
        : null;

    const abaixo6 = Array.isArray(aluno.disciplinas_abaixo_6)
      ? aluno.disciplinas_abaixo_6
      : [];
    // Se tem boletim mas 0 abaixo de 6, passa um item simbólico >= 6 para classificar como "regular"
    const mediasParaRisco: DisciplinaMediaResumo[] =
      abaixo6.length > 0
        ? abaixo6
        : aluno.tem_boletim
          ? [{ disciplina: "Regular", media: 7 }]
          : [];

    const risco = classificarRiscoSiepe(freq, mediasParaRisco);

    if (freq !== null && freq < 75) riscoLdb++;
    if (freq !== null && freq < 80) riscoPeDeMeia++;
    if (abaixo6.length >= 3) alertaPedagogico++;
    if (risco.nivel === "critico") totalCriticos++;

    const turmaNome = turmaNomeMap.get(aluno.turma_id) || "Sem turma";
    const item: AlunoIntervencaoPrioritaria = {
      id: aluno.id,
      nome: aluno.nome,
      matricula: aluno.matricula,
      turmaId: aluno.turma_id,
      turmaNome,
      siepeIdAlunoMatricula: aluno.siepe_id_aluno_matricula,
      frequenciaSiepe: freq,
      temBoletim: !!aluno.tem_boletim,
      fnj: Number(aluno.fnj || 0),
      fj: Number(aluno.fj || 0),
      risco,
    };

    const arr = alunosPorTurma.get(aluno.turma_id) || [];
    arr.push({ ...item, temMapaCache: !!aluno.tem_mapa_cache });
    alunosPorTurma.set(aluno.turma_id, arr);

    if (
      risco.nivel === "critico" ||
      risco.nivel === "alerta_frequencia" ||
      risco.nivel === "alerta_pedagogico"
    ) {
      listaPrioritaria.push(item);
    }
  }

  const prioridadeOrdem: Record<string, number> = {
    critico: 0,
    alerta_frequencia: 1,
    alerta_pedagogico: 2,
    regular: 3,
    sem_dados: 4,
  };

  listaPrioritaria.sort((a, b) => {
    const diffNivel =
      prioridadeOrdem[a.risco.nivel] - prioridadeOrdem[b.risco.nivel];
    if (diffNivel !== 0) return diffNivel;
    if (b.risco.score !== a.risco.score) return b.risco.score - a.risco.score;
    return (a.frequenciaSiepe ?? 100) - (b.frequenciaSiepe ?? 100);
  });

  let turmasSincronizadas = 0;
  let turmasDesatualizadas7d = 0;
  let ultimaSyncGeral: string | null = null;

  const rankingTurmas: TurmaRankingSiepe[] = turmas.map((t) => {
    const alunosTurma = alunosPorTurma.get(t.id) || [];
    const comFreq = alunosTurma.filter((a) => a.frequenciaSiepe !== null);
    const mediaFreq =
      comFreq.length > 0
        ? Number(
            (
              comFreq.reduce((acc, a) => acc + (a.frequenciaSiepe || 0), 0) /
              comFreq.length
            ).toFixed(1),
          )
        : null;

    const mediaLocal30d =
      t.media_local_30d !== null && t.media_local_30d !== undefined
        ? Number(t.media_local_30d)
        : null;

    const divergencia =
      mediaFreq !== null && mediaLocal30d !== null
        ? Number(Math.abs(mediaFreq - mediaLocal30d).toFixed(1))
        : null;

    const syncTime = t.siepe_ultima_sync ? new Date(t.siepe_ultima_sync).getTime() : null;
    const desatualizada = !syncTime || agoraMs - syncTime > seteDiasMs;

    if (t.siepe_ultima_sync) {
      turmasSincronizadas++;
      if (!ultimaSyncGeral || t.siepe_ultima_sync > ultimaSyncGeral) {
        ultimaSyncGeral = t.siepe_ultima_sync;
      }
    }
    if (desatualizada) {
      turmasDesatualizadas7d++;
    }

    return {
      id: t.id,
      nome: t.nome,
      siepeTurmaId: t.siepe_turma_id,
      siepeUltimaSync: t.siepe_ultima_sync,
      desatualizadaMais7Dias: desatualizada,
      totalAlunos: alunosTurma.length,
      alunosComFreqSiepe: comFreq.length,
      alunosComMapaCache: alunosTurma.filter((a) => a.temMapaCache).length,
      mediaFrequenciaSiepe: mediaFreq,
      mediaFrequenciaLocal30d: mediaLocal30d,
      divergenciaPercentual: divergencia,
      alunosCriticos: alunosTurma.filter((a) => a.risco.nivel === "critico").length,
      alunosAlertaFreq: alunosTurma.filter(
        (a) => a.risco.nivel === "alerta_frequencia",
      ).length,
      alunosAlertaPedagogico: alunosTurma.filter(
        (a) => a.risco.nivel === "alerta_pedagogico",
      ).length,
      matriculas: alunosTurma.map((a) => a.matricula).filter(Boolean),
    };
  });

  rankingTurmas.sort((a, b) => {
    if (b.alunosCriticos !== a.alunosCriticos) return b.alunosCriticos - a.alunosCriticos;
    return (a.mediaFrequenciaSiepe ?? 101) - (b.mediaFrequenciaSiepe ?? 101);
  });

  return {
    kpis: {
      riscoLdb,
      riscoPeDeMeia,
      alertaPedagogico,
      totalCriticos,
      turmasSincronizadas,
      turmasTotal: turmas.length,
      turmasDesatualizadas7d,
      ultimaSyncGeral,
      atestadosPendentesSiepe: atestadosPendentes.length,
    },
    rankingTurmas,
    listaPrioritaria,
    atestadosPendentes,
  };
}
