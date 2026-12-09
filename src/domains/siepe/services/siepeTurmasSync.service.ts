/**
 * SIEPE Turmas & Alunos Sync Service
 *
 * Persiste turmas e alunos vindos do SIEPE no Supabase de forma idempotente,
 * preservando vínculo `siepe_turma_id` e `siepe_id_aluno_matricula`.
 */

import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "@/domains/auditoria";
import { chunk } from "@/shared";
import type {
  ImportTurmasSiepeResult,
  TurmaSiepeParaImportar,
} from "../types/siepe.types";

function normalizarTexto(texto: string): string {
  return (texto || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

/**
 * Converte data DD/MM/AAAA (SIEPE) para YYYY-MM-DD (PostgreSQL DATE).
 */
export function parseDataNascimentoSiepe(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  return `${yyyy}-${mm}-${dd}`;
}

function mapSituacaoSiepe(situacao?: string | null): string {
  const norm = normalizarTexto(situacao || "");
  if (norm.includes("transfer")) return "transferido";
  if (norm.includes("abandono") || norm.includes("evad")) return "evadido";
  if (norm.includes("desist")) return "desistente";
  return "ativo";
}

export async function sincronizarTurmasSiepe(params: {
  escolaId: string;
  userId?: string;
  anoLetivoId: string | null;
  turmas: TurmaSiepeParaImportar[];
  estrategiaDuplicados: "atualizar" | "ignorar";
  /** Se false (padrão seguro), alunos já cadastrados NÃO têm turma_id alterado */
  remanejarTurma?: boolean;
  onProgress?: (label: string, current: number, total: number) => void;
}): Promise<ImportTurmasSiepeResult> {
  const {
    escolaId,
    userId,
    anoLetivoId,
    turmas,
    estrategiaDuplicados,
    remanejarTurma = false,
    onProgress,
  } = params;

  const result: ImportTurmasSiepeResult = {
    turmasCriadas: 0,
    turmasAtualizadas: 0,
    alunosInseridos: 0,
    alunosAtualizados: 0,
    alunosIgnorados: 0,
    conflitosTurma: [],
    erros: [],
  };

  if (turmas.length === 0) return result;

  // Carrega turmas existentes na escola (e ano letivo, se houver)
  let turmasQuery = (supabase as any)
    .from("turmas")
    .select("id, nome, siepe_turma_id, ano_letivo_id")
    .eq("escola_id", escolaId);

  if (anoLetivoId) {
    turmasQuery = turmasQuery.eq("ano_letivo_id", anoLetivoId);
  }

  const { data: turmasExistentes, error: turmasErr } = await turmasQuery;
  if (turmasErr) {
    result.erros.push(`Erro ao consultar turmas existentes: ${turmasErr.message}`);
    return result;
  }

  const existentesList = (turmasExistentes || []) as Array<{
    id: string;
    nome: string;
    siepe_turma_id?: string | null;
    ano_letivo_id?: string | null;
  }>;

  const nowIso = new Date().toISOString();

  for (let i = 0; i < turmas.length; i++) {
    const item = turmas[i];
    onProgress?.(`Sincronizando turma ${item.turmaNome}...`, i + 1, turmas.length);

    // 1. Localiza turma existente: prioridade para destinoTurmaLocalId escolhido pelo gestor,
    //    depois siepe_turma_id ou nome normalizado
    const existente =
      (item.destinoTurmaLocalId
        ? existentesList.find((t) => t.id === item.destinoTurmaLocalId)
        : undefined) ||
      existentesList.find((t) => t.siepe_turma_id === item.turmaId) ||
      existentesList.find(
        (t) => normalizarTexto(t.nome) === normalizarTexto(item.turmaNome),
      );

    let localTurmaId: string;

    if (existente) {
      localTurmaId = existente.id;
      const { error: updateTurmaErr } = await (supabase as any)
        .from("turmas")
        .update({
          siepe_turma_id: item.turmaId,
          siepe_curso_id: item.cursoId,
          siepe_serie_id: item.serieId,
          siepe_ultima_sync: nowIso,
        })
        .eq("id", localTurmaId);

      if (updateTurmaErr) {
        result.erros.push(
          `Erro ao vincular turma ${item.turmaNome}: ${updateTurmaErr.message}`,
        );
        continue;
      }
      result.turmasAtualizadas++;
    } else {
      const { data: novaTurma, error: insertTurmaErr } = await (supabase as any)
        .from("turmas")
        .insert({
          escola_id: escolaId,
          ano_letivo_id: anoLetivoId,
          nome: item.turmaNome,
          numero_sala: item.numeroSala || "S/N",
          turno: item.turno,
          user_id: userId || null,
          siepe_turma_id: item.turmaId,
          siepe_curso_id: item.cursoId,
          siepe_serie_id: item.serieId,
          siepe_ultima_sync: nowIso,
        })
        .select("id")
        .single();

      if (insertTurmaErr || !novaTurma) {
        result.erros.push(
          `Erro ao criar turma ${item.turmaNome}: ${insertTurmaErr?.message || "sem retorno"}`,
        );
        continue;
      }

      localTurmaId = novaTurma.id;
      result.turmasCriadas++;
    }

    // 2. Sincroniza alunos da turma por matrícula (7 dígitos)
    const matriculas = item.alunos
      .map((a) => String(a.matricula || "").trim())
      .filter(Boolean);

    if (matriculas.length === 0) continue;

    const { data: alunosExistentes, error: checkAlunosErr } = await (supabase as any)
      .from("alunos")
      .select("id, matricula, turma_id, turmas:turma_id(nome)")
      .eq("escola_id", escolaId)
      .in("matricula", matriculas);

    if (checkAlunosErr) {
      result.erros.push(
        `Erro ao verificar alunos de ${item.turmaNome}: ${checkAlunosErr.message}`,
      );
      continue;
    }

    const existentesMap = new Map<
      string,
      { id: string; turma_id: string; turmaNome: string }
    >();
    for (const a of (alunosExistentes || []) as Array<{
      id: string;
      matricula: string;
      turma_id: string;
      turmas?: { nome?: string } | Array<{ nome?: string }> | null;
    }>) {
      const mat = String(a.matricula).trim();
      const tObj = Array.isArray(a.turmas) ? a.turmas[0] : a.turmas;
      const entry = {
        id: a.id,
        turma_id: a.turma_id,
        turmaNome: tObj?.nome || "Outra turma",
      };
      // Prioriza o registro que já está na turma destino (caso haja matrícula duplicada)
      if (!existentesMap.has(mat) || a.turma_id === localTurmaId) {
        existentesMap.set(mat, entry);
      }
    }

    const novosAlunos: Array<Record<string, unknown>> = [];
    const alunosParaAtualizar: Array<{ id: string; data: Record<string, unknown> }> = [];

    for (const alunoSiepe of item.alunos) {
      const matricula = String(alunoSiepe.matricula || "").trim();
      if (!matricula) continue;

      const nomeLimpo = (alunoSiepe.nome || "").replace(/\s+/g, " ").trim();
      const dataNasc = parseDataNascimentoSiepe(alunoSiepe.data_nascimento);
      const situacao = mapSituacaoSiepe(alunoSiepe.situacao);
      const existing = existentesMap.get(matricula);

      if (existing) {
        // Proteção anti-vazamento: aluno já existe em OUTRA turma e remanejamento está desativado
        if (existing.turma_id !== localTurmaId && !remanejarTurma) {
          result.alunosIgnorados++;
          result.conflitosTurma?.push({
            nome: nomeLimpo,
            matricula,
            turmaAtualNome: existing.turmaNome,
            turmaDestinoNome: item.turmaNome,
          });
          result.erros.push(
            `Conflito de turma: ${nomeLimpo} (mat. ${matricula}) está em "${existing.turmaNome}" no Chamada Diária (SIEPE: ${item.turmaNome}). Ative "Remanejar turma" ou transfira manualmente.`,
          );
          continue;
        }

        if (estrategiaDuplicados === "atualizar") {
          const updateData: Record<string, unknown> = {
            nome: nomeLimpo,
            situacao,
            siepe_id_aluno_matricula: alunoSiepe.id_aluno_matricula,
            siepe_ultima_sync: nowIso,
          };
          if (remanejarTurma) {
            updateData.turma_id = localTurmaId;
          }
          if (dataNasc) {
            updateData.data_nascimento = dataNasc;
          }
          alunosParaAtualizar.push({ id: existing.id, data: updateData });
        } else {
          result.alunosIgnorados++;
        }
      } else {
        novosAlunos.push({
          escola_id: escolaId,
          turma_id: localTurmaId,
          matricula,
          nome: nomeLimpo,
          data_nascimento: dataNasc,
          situacao,
          siepe_id_aluno_matricula: alunoSiepe.id_aluno_matricula,
          siepe_ultima_sync: nowIso,
        });
      }
    }

    // Inserção em lotes de 50
    for (const batch of chunk(novosAlunos, 50)) {
      const { error: insertErr } = await (supabase as any)
        .from("alunos")
        .insert(batch);
      if (insertErr) {
        result.erros.push(
          `Erro ao inserir alunos em ${item.turmaNome}: ${insertErr.message}`,
        );
      } else {
        result.alunosInseridos += batch.length;
      }
    }

    // Atualização em paralelo controlado (lotes de 10)
    for (const batch of chunk(alunosParaAtualizar, 10)) {
      const outcomes = await Promise.all(
        batch.map(async (upd) => {
          const { error: updErr } = await (supabase as any)
            .from("alunos")
            .update(upd.data)
            .eq("id", upd.id);
          return updErr;
        }),
      );

      for (const updErr of outcomes) {
        if (updErr) {
          result.erros.push(
            `Erro ao atualizar aluno em ${item.turmaNome}: ${updErr.message}`,
          );
        } else {
          result.alunosAtualizados++;
        }
      }
    }
  }

  // Registra log de auditoria (não bloqueia em caso de erro de permissão)
  try {
    await (supabase as any).from("siepe_sync_logs").insert({
      escola_id: escolaId,
      user_id: userId || null,
      tipo: "turmas",
      status:
        result.erros.length === 0
          ? "sucesso"
          : result.alunosInseridos + result.alunosAtualizados > 0
            ? "parcial"
            : "erro",
      resumo: {
        turmasCriadas: result.turmasCriadas,
        turmasAtualizadas: result.turmasAtualizadas,
        alunosInseridos: result.alunosInseridos,
        alunosAtualizados: result.alunosAtualizados,
        alunosIgnorados: result.alunosIgnorados,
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
    action: "Sincronização de turmas SIEPE",
    details: `${result.turmasAtualizadas} vinculada(s), ${result.turmasCriadas} criada(s), ${result.alunosInseridos} aluno(s) novo(s), ${result.alunosAtualizados} atualizado(s).`,
    metadata: { ...result, errosCount: result.erros.length },
  });

  return result;
}
