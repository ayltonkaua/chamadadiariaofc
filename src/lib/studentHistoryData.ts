import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import {
  anoLetivoService,
  perfilAlunoService,
  type ContatoBuscaAtiva,
  type ObservacaoAluno,
} from "@/domains";

export interface StudentBoletimRow {
  disciplina: string;
  notas: {
    1: number | null;
    2: number | null;
    3: number | null;
  };
  totalFJ: number;
  totalFNJ: number;
  mediaFinal: number | null;
  situacao: "Aprovado" | "Recuperação" | "Reprovado" | "Em andamento";
}

export interface StudentMonthlyAttendanceRow {
  monthKey: string;
  monthLabel: string;
  diasLetivos: number;
  presentes: number;
  faltas: number;
  justificadas: number;
  percentual: number;
}

export interface StudentAttendanceSummary {
  totalDias: number;
  presentes: number;
  faltasNaoJustificadas: number;
  faltasJustificadas: number;
  percentualGeral: number | null;
  statusLabel: string;
  statusLevel: "regular" | "atencao" | "critico" | "sem_dados";
  mensal: StudentMonthlyAttendanceRow[];
}

export interface StudentAtestadoSummary {
  data_inicio: string;
  data_fim: string;
  descricao: string;
  status: string;
}

export interface StudentSchoolHeader {
  nome: string;
  endereco: string | null;
  telefone: string | null;
  email: string | null;
  url_logo: string | null;
  cor_primaria: string;
  subtituloInstitucional?: string;
}

export interface StudentHistoryPdfPayload {
  escola: StudentSchoolHeader;
  anoLetivo: string;
  emitidoEm: Date;
  emitidoPor?: string;
  aluno: {
    id: string;
    nome: string;
    matricula: string;
    turmaNome: string;
    turno?: string | null;
    numeroSala?: string | null;
    dataNascimento?: string | null;
    situacao?: string | null;
    nomeResponsavel?: string | null;
    telefoneResponsavel?: string | null;
    endereco?: string | null;
    percentualFrequenciaSiepe?: number | null;
    resultadoFinalSiepe?: string | null;
  };
  boletim: StudentBoletimRow[];
  mediaGeral: number | null;
  frequencia: StudentAttendanceSummary;
  atestados: StudentAtestadoSummary[];
  contatosBuscaAtiva: ContatoBuscaAtiva[];
  observacoes: ObservacaoAluno[];
}

export interface StudentHistoryPdfOptions {
  incluirBoletim: boolean;
  incluirFrequenciaMensal: boolean;
  incluirAtestados: boolean;
  incluirBuscaAtiva?: boolean;
  incluirObservacoes: boolean;
  incluirAssinaturas: boolean;
  subtituloInstitucional?: string;
  observacaoAdicional?: string;
}

export function formatAnoLetivoShort(
  anoAtivo?: { ano?: number | null; nome?: string | null } | null,
  fallbackYear: number = new Date().getFullYear(),
): string {
  if (anoAtivo?.ano && Number.isFinite(Number(anoAtivo.ano))) {
    return String(anoAtivo.ano);
  }
  const nome = anoAtivo?.nome?.trim();
  if (nome) {
    const yearMatch = nome.match(/\b(19|20)\d{2}\b/);
    if (yearMatch) return yearMatch[0];
    return nome;
  }
  return String(fallbackYear);
}

export interface RawNotaRecord {
  valor: number | null;
  nota_lancada?: boolean | null;
  semestre: number;
  faltas_justificadas?: number | null;
  faltas_nao_justificadas?: number | null;
  disciplina?: { nome?: string | null } | null;
}

export interface RawPresencaRecord {
  data: string;
  presente: boolean;
  faltaJustificada: boolean;
}

export function buildBoletimRows(rawNotas: RawNotaRecord[]): {
  rows: StudentBoletimRow[];
  mediaGeral: number | null;
} {
  const map = new Map<
    string,
    {
      disciplina: string;
      notas: { 1: number | null; 2: number | null; 3: number | null };
      totalFJ: number;
      totalFNJ: number;
    }
  >();

  for (const nota of rawNotas) {
    const discNome = nota.disciplina?.nome?.trim() || "Disciplina";
    if (!map.has(discNome)) {
      map.set(discNome, {
        disciplina: discNome,
        notas: { 1: null, 2: null, 3: null },
        totalFJ: 0,
        totalFNJ: 0,
      });
    }

    const item = map.get(discNome)!;
    if (nota.semestre === 1 || nota.semestre === 2 || nota.semestre === 3) {
      const temNota =
        nota.valor !== null &&
        nota.valor !== undefined &&
        nota.nota_lancada !== false;
      item.notas[nota.semestre] = temNota ? Number(nota.valor) : null;
      item.totalFJ += Number(nota.faltas_justificadas || 0);
      item.totalFNJ += Number(nota.faltas_nao_justificadas || 0);
    }
  }

  const rows: StudentBoletimRow[] = Array.from(map.values())
    .map((item) => {
      const validas = [item.notas[1], item.notas[2], item.notas[3]].filter(
        (n): n is number => n !== null,
      );
      const mediaFinal =
        validas.length > 0
          ? Number((validas.reduce((acc, n) => acc + n, 0) / validas.length).toFixed(1))
          : null;

      let situacao: StudentBoletimRow["situacao"] = "Em andamento";
      if (mediaFinal !== null) {
        if (mediaFinal >= 6) situacao = "Aprovado";
        else if (mediaFinal >= 4) situacao = "Recuperação";
        else situacao = "Reprovado";
      }

      return {
        ...item,
        mediaFinal,
        situacao,
      };
    })
    .sort((a, b) => a.disciplina.localeCompare(b.disciplina, "pt-BR"));

  const mediasValidas = rows
    .map((r) => r.mediaFinal)
    .filter((m): m is number => m !== null);

  const mediaGeral =
    mediasValidas.length > 0
      ? Number(
          (mediasValidas.reduce((acc, m) => acc + m, 0) / mediasValidas.length).toFixed(1),
        )
      : null;

  return { rows, mediaGeral };
}

export function classifyAttendanceStatus(percentual: number | null): {
  label: string;
  level: StudentAttendanceSummary["statusLevel"];
} {
  if (percentual === null) {
    return { label: "Sem registros", level: "sem_dados" };
  }
  if (percentual < 75) {
    return { label: "Risco LDB (<75%)", level: "critico" };
  }
  if (percentual < 80) {
    return { label: "Atenção Pé-de-Meia (<80%)", level: "atencao" };
  }
  return { label: "Frequência Regular", level: "regular" };
}

export function buildMonthlyAttendance(
  presencas: RawPresencaRecord[],
): StudentAttendanceSummary {
  const monthMap = new Map<
    string,
    { dias: number; presentes: number; faltas: number; justificadas: number }
  >();

  let presentesTotal = 0;
  let faltasTotal = 0;
  let justificadasTotal = 0;

  for (const p of presencas) {
    if (!p.data || p.data.length < 7) continue;
    const monthKey = p.data.slice(0, 7);
    if (!monthMap.has(monthKey)) {
      monthMap.set(monthKey, { dias: 0, presentes: 0, faltas: 0, justificadas: 0 });
    }
    const bucket = monthMap.get(monthKey)!;
    bucket.dias += 1;

    if (p.presente) {
      bucket.presentes += 1;
      presentesTotal += 1;
    } else if (p.faltaJustificada) {
      bucket.justificadas += 1;
      justificadasTotal += 1;
    } else {
      bucket.faltas += 1;
      faltasTotal += 1;
    }
  }

  const totalDias = presentesTotal + faltasTotal + justificadasTotal;
  // Considera presenças efetivas + faltas justificadas por atestado aprovado na taxa oficial
  const percentualGeral =
    totalDias > 0
      ? Number((((presentesTotal + justificadasTotal) / totalDias) * 100).toFixed(1))
      : null;

  const mensal: StudentMonthlyAttendanceRow[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, stats]) => {
      let monthLabel = monthKey;
      try {
        const parsed = parseISO(`${monthKey}-01`);
        const formatted = format(parsed, "MMM/yyyy", { locale: ptBR });
        monthLabel = formatted.charAt(0).toUpperCase() + formatted.slice(1);
      } catch {
        monthLabel = monthKey;
      }

      const percentual =
        stats.dias > 0
          ? Number((((stats.presentes + stats.justificadas) / stats.dias) * 100).toFixed(1))
          : 0;

      return {
        monthKey,
        monthLabel,
        diasLetivos: stats.dias,
        presentes: stats.presentes,
        faltas: stats.faltas,
        justificadas: stats.justificadas,
        percentual,
      };
    });

  const status = classifyAttendanceStatus(percentualGeral);

  return {
    totalDias,
    presentes: presentesTotal,
    faltasNaoJustificadas: faltasTotal,
    faltasJustificadas: justificadasTotal,
    percentualGeral,
    statusLabel: status.label,
    statusLevel: status.level,
    mensal,
  };
}

export async function fetchStudentHistoryData(params: {
  alunoId: string;
  escolaId: string;
  escola: StudentSchoolHeader;
  emitidoPor?: string;
}): Promise<StudentHistoryPdfPayload> {
  const { alunoId, escolaId, escola, emitidoPor } = params;

  const [
    alunoRes,
    notasRes,
    presencas,
    atestadosRes,
    contatosBuscaAtiva,
    observacoes,
    anoAtivo,
  ] = await Promise.all([
    (supabase as any)
      .from("alunos")
      .select(
        "id, nome, matricula, data_nascimento, situacao, nome_responsavel, telefone_responsavel, endereco, percentual_frequencia_siepe, resultado_final_siepe, turmas:turma_id(nome, turno, numero_sala)",
      )
      .eq("id", alunoId)
      .single(),
    (supabase as any)
      .from("notas")
      .select(
        "valor, nota_lancada, semestre, faltas_justificadas, faltas_nao_justificadas, disciplina:disciplinas(nome)",
      )
      .eq("aluno_id", alunoId),
    perfilAlunoService.getHistoricoPresenca(alunoId),
    (supabase as any)
      .from("atestados")
      .select("data_inicio, data_fim, descricao, status")
      .eq("aluno_id", alunoId)
      .eq("status", "aprovado")
      .order("data_inicio", { ascending: false }),
    perfilAlunoService.getContatosBuscaAtiva(alunoId).catch(() => [] as ContatoBuscaAtiva[]),
    perfilAlunoService.getObservacoes(alunoId).catch(() => [] as ObservacaoAluno[]),
    anoLetivoService.getAtivo(escolaId).catch(() => null),
  ]);

  if (alunoRes.error || !alunoRes.data) {
    throw new Error("Não foi possível carregar os dados do estudante para o PDF.");
  }

  const a = alunoRes.data as any;
  const rawNotas = (notasRes.data || []) as RawNotaRecord[];
  const { rows: boletim, mediaGeral } = buildBoletimRows(rawNotas);
  const frequencia = buildMonthlyAttendance(presencas);
  const atestados = ((atestadosRes.data || []) as StudentAtestadoSummary[]).filter(Boolean);

  return {
    escola,
    anoLetivo: formatAnoLetivoShort(anoAtivo),
    emitidoEm: new Date(),
    emitidoPor,
    aluno: {
      id: a.id,
      nome: a.nome || "Estudante",
      matricula: a.matricula || "—",
      turmaNome: a.turmas?.nome || "Turma não definida",
      turno: a.turmas?.turno || null,
      numeroSala: a.turmas?.numero_sala || null,
      dataNascimento: a.data_nascimento || null,
      situacao: a.situacao || "ativo",
      nomeResponsavel: a.nome_responsavel || null,
      telefoneResponsavel: a.telefone_responsavel || null,
      endereco: a.endereco || null,
      percentualFrequenciaSiepe:
        typeof a.percentual_frequencia_siepe === "number"
          ? a.percentual_frequencia_siepe
          : null,
      resultadoFinalSiepe: a.resultado_final_siepe || null,
    },
    boletim,
    mediaGeral,
    frequencia,
    atestados,
    contatosBuscaAtiva,
    observacoes,
  };
}
