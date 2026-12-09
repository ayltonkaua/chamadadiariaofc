/**
 * SIEPE Mapa Sync Service
 *
 * Sincroniza em lote o Mapa de Frequência (`/api/v1/operador/alunos/{id}/mapa`)
 * de todos os alunos de uma turma e salva o snapshot em `alunos.siepe_mapa_cache`
 * para abertura instantânea (0ms) e conciliação de atestados em escala da escola.
 */

import { supabase } from "@/integrations/supabase/client";
import { registrarAuditoria } from "@/domains/auditoria";
import { siepeClient } from "./siepeClient.service";
import type { SiepeMapaData } from "../types/siepe.types";

export interface SyncMapaTurmaResult {
  alunosSincronizados: number;
  alunosSemVinculo: number;
  erros: string[];
}

export async function salvarMapaAlunoCache(
  alunoId: string,
  mapaData: SiepeMapaData,
  escolaId?: string | null,
): Promise<void> {
  const resumo = mapaData?.resumo;
  const freq =
    resumo?.percentual_frequencia !== null &&
    resumo?.percentual_frequencia !== undefined &&
    !isNaN(Number(resumo.percentual_frequencia))
      ? Number(resumo.percentual_frequencia)
      : null;

  const nowIso = new Date().toISOString();
  const diasComFalta =
    resumo?.dias_com_falta !== undefined ? Number(resumo.dias_com_falta) : null;
  const aulasFnj =
    resumo?.aulas_nao_justificadas !== undefined
      ? Number(resumo.aulas_nao_justificadas)
      : null;
  const aulasFj =
    resumo?.aulas_justificadas !== undefined
      ? Number(resumo.aulas_justificadas)
      : null;

  let resolvedEscolaId = escolaId || null;
  if (!resolvedEscolaId) {
    const { data: alunoRow } = await (supabase as any)
      .from("alunos")
      .select("escola_id")
      .eq("id", alunoId)
      .maybeSingle();
    resolvedEscolaId = alunoRow?.escola_id || null;
  }

  // 1. Grava o JSONB completo na tabela dedicada `siepe_mapas_alunos`
  //    (trigger no Postgres sincroniza `siepe_faltas_diarias` automaticamente)
  if (resolvedEscolaId) {
    await (supabase as any)
      .from("siepe_mapas_alunos")
      .upsert(
        {
          aluno_id: alunoId,
          escola_id: resolvedEscolaId,
          mapa_json: mapaData,
          dias_com_falta: diasComFalta,
          aulas_fnj: aulasFnj,
          aulas_fj: aulasFj,
          updated_at: nowIso,
        },
        { onConflict: "aluno_id" },
      );
  }

  // 2. Atualiza apenas colunas escalares leves em `alunos` (sem inflar `alunos` com JSONB)
  const resumoPayload: Record<string, unknown> = {
    siepe_dias_com_falta: diasComFalta,
    siepe_aulas_fnj: aulasFnj,
    siepe_aulas_fj: aulasFj,
    siepe_mapa_sync_em: nowIso,
    siepe_ultima_sync: nowIso,
  };

  if (freq !== null) {
    resumoPayload.percentual_frequencia_siepe = freq;
  }

  const { error } = await (supabase as any)
    .from("alunos")
    .update(resumoPayload)
    .eq("id", alunoId);

  if (error && freq !== null) {
    await (supabase as any)
      .from("alunos")
      .update({
        percentual_frequencia_siepe: freq,
        siepe_ultima_sync: nowIso,
      })
      .eq("id", alunoId);
  }
}

export async function sincronizarMapasTurmaSiepe(params: {
  token: string;
  escolaId: string;
  userId?: string;
  turmaId: string;
  ano: number;
  signal?: AbortSignal;
  onProgress?: (label: string, done: number, total: number) => void;
}): Promise<SyncMapaTurmaResult> {
  const { token, escolaId, userId, turmaId, ano, signal, onProgress } = params;
  const result: SyncMapaTurmaResult = {
    alunosSincronizados: 0,
    alunosSemVinculo: 0,
    erros: [],
  };

  const { data: alunosDB, error } = await (supabase as any)
    .from("alunos")
    .select("id, nome, matricula, situacao, siepe_id_aluno_matricula")
    .eq("escola_id", escolaId)
    .eq("turma_id", turmaId);

  if (error || !alunosDB) {
    result.erros.push(error?.message || "Não foi possível carregar os alunos da turma.");
    return result;
  }

  const ativos = (
    alunosDB as Array<{
      id: string;
      nome: string;
      matricula: string;
      situacao: string | null;
      siepe_id_aluno_matricula: string | null;
    }>
  ).filter((a) => !a.situacao || a.situacao === "ativo");

  for (let i = 0; i < ativos.length; i++) {
    if (signal?.aborted) break;

    const aluno = ativos[i];
    onProgress?.(
      `Coletando mapa de ${aluno.nome} (${i + 1}/${ativos.length})...`,
      i + 1,
      ativos.length,
    );

    try {
      let studentId = aluno.siepe_id_aluno_matricula || "";

      if (!studentId && aluno.matricula) {
        const resBusca = await siepeClient.listarAlunos(token, {
          ano,
          matricula: aluno.matricula.trim(),
          incluir_transferidos: true,
        });
        const found = resBusca.alunos?.[0];
        if (found?.id_aluno_matricula) {
          studentId = found.id_aluno_matricula;
          await (supabase as any)
            .from("alunos")
            .update({ siepe_id_aluno_matricula: studentId })
            .eq("id", aluno.id);
        }
      }

      if (!studentId) {
        result.alunosSemVinculo++;
        continue;
      }

      const mapaRes = await siepeClient.consultarMapaAluno(token, studentId);
      if (mapaRes?.data) {
        await salvarMapaAlunoCache(aluno.id, mapaRes.data, escolaId);
        result.alunosSincronizados++;
      }
    } catch (err) {
      result.erros.push(
        `${aluno.nome}: ${err instanceof Error ? err.message : "erro ao consultar mapa"}`,
      );
    }
  }

  await (supabase as any)
    .from("turmas")
    .update({ siepe_ultima_sync: new Date().toISOString() })
    .eq("id", turmaId);

  try {
    await (supabase as any).from("siepe_sync_logs").insert({
      escola_id: escolaId,
      user_id: userId || null,
      tipo: "faltas",
      turma_id: turmaId,
      status:
        result.erros.length === 0
          ? "sucesso"
          : result.alunosSincronizados > 0
            ? "parcial"
            : "erro",
      resumo: {
        ano,
        alunosSincronizados: result.alunosSincronizados,
        alunosSemVinculo: result.alunosSemVinculo,
        errosCount: result.erros.length,
      },
    });
  } catch {
    // best-effort
  }

  void registrarAuditoria({
    escolaId,
    userId,
    type: "siepe",
    action: "Sincronização de mapas de frequência SIEPE",
    entityType: "turma",
    entityId: turmaId,
    details: `${result.alunosSincronizados} mapa(s) sincronizado(s) em cache.`,
    metadata: { ano, ...result, errosCount: result.erros.length },
  });

  return result;
}
