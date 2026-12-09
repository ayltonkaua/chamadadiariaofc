/**
 * SIEPE Boletim Sync Service
 *
 * Persiste notas (médias por trimestre) e faltas consolidadas (FJ/FNJ)
 * vindas da Core SIEPE API v1 nas tabelas `disciplinas`, `notas` e `alunos`.
 */

import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "@/domains/auditoria";
import { chunk } from "@/shared";
import type {
  BoletimComponente,
  BoletimLoteResponse,
  ImportBoletimSiepeResult,
} from "../types/siepe.types";

const DISCIPLINA_CORES = [
  "#6366F1",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#14B8A6",
  "#F97316",
  "#3B82F6",
];

function normalizarNome(texto: string): string {
  return (texto || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ");
}

function formatarNomeDisciplina(nome: string): string {
  const clean = nome.trim();
  if (!clean) return clean;
  // Mantém capitalização legível caso venha tudo em CAIXA ALTA do SIEPE
  if (clean === clean.toUpperCase()) {
    const minusculas = new Set(["de", "da", "do", "das", "dos", "e", "em", "a", "o", "para", "com"]);
    return clean
      .toLowerCase()
      .split(/\s+/)
      .map((word, idx) =>
        idx > 0 && minusculas.has(word)
          ? word
          : word.charAt(0).toUpperCase() + word.slice(1),
      )
      .join(" ");
  }
  return clean;
}

export async function sincronizarBoletimTurmaSiepe(params: {
  escolaId: string;
  userId?: string;
  turmaId?: string;
  ano: number;
  boletimLote: BoletimLoteResponse;
  criarDisciplinasAutomaticamente?: boolean;
  incluirItinerarios?: boolean;
  onProgress?: (label: string, current: number, total: number) => void;
}): Promise<ImportBoletimSiepeResult> {
  const {
    escolaId,
    userId,
    turmaId,
    ano,
    boletimLote,
    criarDisciplinasAutomaticamente = true,
    incluirItinerarios = true,
    onProgress,
  } = params;

  const result: ImportBoletimSiepeResult = {
    alunosProcessados: 0,
    alunosNaoEncontrados: [],
    disciplinasCriadas: [],
    notasSalvas: 0,
    conflitosTurma: [],
    erros: [],
  };

  // Propaga eventuais erros individuais reportados pela API SIEPE
  if (Array.isArray(boletimLote.erros) && boletimLote.erros.length > 0) {
    for (const errItem of boletimLote.erros) {
      result.erros.push(
        `SIEPE (matrícula ${errItem.matricula || errItem.id_aluno_matricula}): ${errItem.erro}`,
      );
    }
  }

  if (!boletimLote.alunos || boletimLote.alunos.length === 0) {
    return result;
  }

  onProgress?.("Mapeando disciplinas e alunos...", 0, boletimLote.alunos.length);

  // 1. Coleta todas as disciplinas presentes no lote
  const componentesMap = new Map<string, { nome: string; tipo: "fgb" | "itinerario" }>();

  for (const aluno of boletimLote.alunos) {
    for (const comp of aluno.formacao_geral_basica || []) {
      const key = normalizarNome(comp.componente);
      if (key && !componentesMap.has(key)) {
        componentesMap.set(key, {
          nome: formatarNomeDisciplina(comp.componente),
          tipo: "fgb",
        });
      }
    }
    if (incluirItinerarios) {
      for (const comp of aluno.itinerarios_formativos || []) {
        const key = normalizarNome(comp.componente);
        if (key && !componentesMap.has(key)) {
          componentesMap.set(key, {
            nome: formatarNomeDisciplina(comp.componente),
            tipo: "itinerario",
          });
        }
      }
    }
  }

  // 2. Carrega disciplinas da escola
  const { data: disciplinasDB, error: discErr } = await supabase
    .from("disciplinas")
    .select("id, nome")
    .eq("escola_id", escolaId);

  if (discErr) {
    result.erros.push(`Erro ao carregar disciplinas: ${discErr.message}`);
    return result;
  }

  const discIdPorNorm = new Map<string, string>();
  for (const d of disciplinasDB || []) {
    discIdPorNorm.set(normalizarNome(d.nome), d.id);
  }

  // Cria automaticamente disciplinas ausentes se habilitado
  if (criarDisciplinasAutomaticamente) {
    const novasDisciplinas: Array<Record<string, unknown>> = [];
    let colorIdx = (disciplinasDB || []).length;

    for (const [normKey, info] of componentesMap.entries()) {
      if (!discIdPorNorm.has(normKey)) {
        novasDisciplinas.push({
          escola_id: escolaId,
          nome: info.nome,
          cor: DISCIPLINA_CORES[colorIdx % DISCIPLINA_CORES.length],
          tipo_componente: info.tipo,
        });
        colorIdx++;
      }
    }

    if (novasDisciplinas.length > 0) {
      const { data: criadas, error: createDiscErr } = await (supabase as any)
        .from("disciplinas")
        .insert(novasDisciplinas)
        .select("id, nome");

      if (createDiscErr) {
        result.erros.push(
          `Erro ao criar disciplinas automaticamente: ${createDiscErr.message}`,
        );
      } else {
        for (const d of (criadas || []) as Array<{ id: string; nome: string }>) {
          discIdPorNorm.set(normalizarNome(d.nome), d.id);
          result.disciplinasCriadas.push(d.nome);
        }
      }
    }
  }

  // 3. Carrega alunos da turma alvo (prioridade estrita) e da escola (para detectar conflitos de turma)
  const matriculas = boletimLote.alunos
    .map((a) => String(a.matricula || "").trim())
    .filter(Boolean);

  const [{ data: alunosByMat, error: alunosErr }, turmaAlunosRes] = await Promise.all([
    supabase
      .from("alunos")
      .select("id, matricula, nome, turma_id, turmas:turma_id(nome)")
      .eq("escola_id", escolaId)
      .in("matricula", matriculas),
    turmaId
      ? supabase
          .from("alunos")
          .select("id, matricula, nome, turma_id")
          .eq("escola_id", escolaId)
          .eq("turma_id", turmaId)
      : Promise.resolve({ data: [] as Array<{ id: string; matricula: string; nome: string; turma_id: string }> }),
  ]);

  if (alunosErr) {
    result.erros.push(`Erro ao buscar alunos por matrícula: ${alunosErr.message}`);
    return result;
  }

  const alunoIdPorMatricula = new Map<string, string>();
  const alunoIdPorMatSemZero = new Map<string, string>();
  const alunoIdPorNomeTurma = new Map<string, string>();
  const outroTurmaPorMatricula = new Map<string, { id: string; turmaNome: string }>();

  // Quando há `turmaId`, prioriza estritamente os alunos pertencentes à turma sincronizada
  // para impedir vazamento de notas/frequência para outras turmas (ex.: Módulo III).
  for (const a of turmaAlunosRes.data || []) {
    const mat = String(a.matricula || "").trim();
    if (mat) {
      alunoIdPorMatricula.set(mat, a.id);
      alunoIdPorMatSemZero.set(mat.replace(/^0+/, ""), a.id);
    }
    const nomeNorm = normalizarNome(a.nome);
    if (nomeNorm) {
      alunoIdPorNomeTurma.set(nomeNorm, a.id);
    }
  }

  for (const a of (alunosByMat || []) as Array<{
    id: string;
    matricula: string;
    nome: string;
    turma_id: string;
    turmas?: { nome?: string } | Array<{ nome?: string }> | null;
  }>) {
    const mat = String(a.matricula || "").trim();
    if (!mat) continue;

    if (!turmaId || a.turma_id === turmaId) {
      if (!alunoIdPorMatricula.has(mat)) {
        alunoIdPorMatricula.set(mat, a.id);
        alunoIdPorMatSemZero.set(mat.replace(/^0+/, ""), a.id);
      }
    } else {
      const tObj = Array.isArray(a.turmas) ? a.turmas[0] : a.turmas;
      outroTurmaPorMatricula.set(mat, {
        id: a.id,
        turmaNome: tObj?.nome || "Outra turma",
      });
    }
  }

  // 4. Monta lote de upserts em `notas` e atualizações em `alunos`
  const nowIso = new Date().toISOString();
  const notasPayloadMap = new Map<string, Record<string, unknown>>();
  const alunosAtualizacoes: Array<{ id: string; data: Record<string, unknown> }> = [];

  for (let i = 0; i < boletimLote.alunos.length; i++) {
    const alunoSiepe = boletimLote.alunos[i];
    const matricula = String(alunoSiepe.matricula || "").trim();
    const alunoId =
      alunoIdPorMatricula.get(matricula) ||
      alunoIdPorMatSemZero.get(matricula.replace(/^0+/, "")) ||
      alunoIdPorNomeTurma.get(normalizarNome(alunoSiepe.nome));

    if (!alunoId) {
      const conflito = outroTurmaPorMatricula.get(matricula);
      if (conflito) {
        result.conflitosTurma?.push({
          nome: alunoSiepe.nome,
          matricula,
          turmaAtualNome: conflito.turmaNome,
        });
        result.erros.push(
          `Conflito de turma: ${alunoSiepe.nome} (mat. ${matricula}) está na turma "${conflito.turmaNome}" no Chamada Diária e não foi sobrescrito.`,
        );
      } else {
        result.alunosNaoEncontrados.push(`${alunoSiepe.nome} (${matricula})`);
      }
      continue;
    }

    result.alunosProcessados++;

    const componentes: BoletimComponente[] = [
      ...(alunoSiepe.formacao_geral_basica || []),
      ...(incluirItinerarios ? alunoSiepe.itinerarios_formativos || [] : []),
    ];

    for (const comp of componentes) {
      const discId = discIdPorNorm.get(normalizarNome(comp.componente));
      if (!discId) continue;

      for (const periodo of comp.periodos || []) {
        if (periodo.numero < 1 || periodo.numero > 3) continue;
        // Só grava se houver nota lançada ou faltas registradas no período
        const temNota = periodo.media !== null && periodo.media !== undefined && !isNaN(Number(periodo.media));
        const temFalta = (periodo.fj || 0) > 0 || (periodo.fnj || 0) > 0;
        if (!temNota && !temFalta) continue;

        const key = `${alunoId}__${discId}__${periodo.numero}`;
        notasPayloadMap.set(key, {
          escola_id: escolaId,
          aluno_id: alunoId,
          disciplina_id: discId,
          semestre: periodo.numero,
          valor: temNota ? Number(periodo.media) : null,
          nota_lancada: temNota,
          faltas_justificadas: Number(periodo.fj || 0),
          faltas_nao_justificadas: Number(periodo.fnj || 0),
          ano_letivo: ano,
          origem: "siepe",
        });
      }
    }

    alunosAtualizacoes.push({
      id: alunoId,
      data: {
        siepe_id_aluno_matricula: alunoSiepe.id_aluno_matricula,
        percentual_frequencia_siepe:
          alunoSiepe.percentual_frequencia_geral !== null &&
          alunoSiepe.percentual_frequencia_geral !== undefined
            ? Number(alunoSiepe.percentual_frequencia_geral)
            : null,
        resultado_final_siepe: alunoSiepe.resultado_final || null,
        siepe_ultima_sync: nowIso,
      },
    });
  }

  // 5. Persiste notas em chunks de 100 (com fallback resiliente caso `valor` ainda seja NOT NULL)
  const notasArray = Array.from(notasPayloadMap.values());
  const notasChunks = chunk(notasArray, 100);

  for (let i = 0; i < notasChunks.length; i++) {
    onProgress?.(
      `Salvando notas e faltas (${Math.min((i + 1) * 100, notasArray.length)}/${notasArray.length})...`,
      i + 1,
      notasChunks.length,
    );

    const { error: upsertErr } = await (supabase as any)
      .from("notas")
      .upsert(notasChunks[i], {
        onConflict: "aluno_id, disciplina_id, semestre",
      });

    if (upsertErr) {
      // Fallback: se o banco ainda não aceita valor NULL ou coluna `nota_lancada`,
      // salva apenas os registros com nota efetivamente lançada para não derrubar o lote inteiro
      const somenteComNota = notasChunks[i]
        .filter((row) => row.valor !== null && row.valor !== undefined)
        .map(({ nota_lancada: _nl, ...rest }) => rest);

      if (somenteComNota.length > 0) {
        const { error: retryErr } = await (supabase as any)
          .from("notas")
          .upsert(somenteComNota, {
            onConflict: "aluno_id, disciplina_id, semestre",
          });

        if (retryErr) {
          result.erros.push(`Erro ao salvar lote de notas: ${retryErr.message}`);
        } else {
          result.notasSalvas += somenteComNota.length;
        }
      } else {
        result.erros.push(`Erro ao salvar lote de notas: ${upsertErr.message}`);
      }
    } else {
      result.notasSalvas += notasChunks[i].length;
    }
  }

  // 6. Atualiza resumo SIEPE em cada aluno
  for (const batch of chunk(alunosAtualizacoes, 10)) {
    await Promise.all(
      batch.map(async (upd) => {
        const { error: updErr } = await (supabase as any)
          .from("alunos")
          .update(upd.data)
          .eq("id", upd.id);
        if (updErr) {
          result.erros.push(`Erro ao atualizar resumo do aluno: ${updErr.message}`);
        }
      }),
    );
  }

  // 7. Atualiza timestamp da turma se informada
  if (turmaId) {
    await (supabase as any)
      .from("turmas")
      .update({ siepe_ultima_sync: nowIso })
      .eq("id", turmaId);
  }

  // 8. Registra log de auditoria
  try {
    await (supabase as any).from("siepe_sync_logs").insert({
      escola_id: escolaId,
      user_id: userId || null,
      tipo: "boletins",
      turma_id: turmaId || null,
      status:
        result.erros.length === 0
          ? "sucesso"
          : result.notasSalvas > 0
            ? "parcial"
            : "erro",
      resumo: {
        ano,
        alunosProcessados: result.alunosProcessados,
        alunosNaoEncontrados: result.alunosNaoEncontrados.length,
        disciplinasCriadas: result.disciplinasCriadas.length,
        notasSalvas: result.notasSalvas,
        errosCount: result.erros.length,
      },
    });
  } catch {
    // Log de auditoria é best-effort
  }

  void registrarAuditoria({
    escolaId,
    userId,
    type: "siepe",
    action: "Importação de boletins SIEPE",
    entityType: "turma",
    entityId: turmaId || null,
    details: `${result.alunosProcessados} aluno(s) processado(s), ${result.notasSalvas} nota(s)/falta(s) salva(s).`,
    metadata: {
      ano,
      alunosProcessados: result.alunosProcessados,
      notasSalvas: result.notasSalvas,
      errosCount: result.erros.length,
    },
  });

  return result;
}
