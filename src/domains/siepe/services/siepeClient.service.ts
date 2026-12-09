/**
 * SIEPE Proxy Client Service
 *
 * Comunica-se exclusivamente com a Edge Function `siepe-proxy`.
 * - Nunca persiste senha ou token do SIEPE em disco/localStorage.
 * - Nunca faz retry automático em login (evita bloqueio 429).
 * - Usa `fetch(..., { keepalive: true })` para logout ao fechar a aba.
 */

import { supabase } from "@/integrations/supabase/client";
import type {
  AsyncJobProgress,
  AsyncJobView,
  BoletimAlunosResponse,
  BoletimConsultaRequest,
  BoletimLoteResponse,
  HistoricoTurmaPdfDownload,
  HistoricoTurmaPdfRequest,
  HistoricoTurmaPdfResult,
  SiepeGestaoAlunoItem,
  SiepeGestaoOptionItem,
  SiepeItemsResponse,
  SiepeJustificativaContextoResponse,
  SiepeJustificativaPreviewRequest,
  SiepeJustificativaPreviewResponse,
  SiepeLoginRequest,
  SiepeLoginResponse,
  SiepeMapaResponse,
  SiepeRankingItem,
  SiepeSessionResponse,
} from "../types/siepe.types";

type ProxyAction =
  | "health"
  | "login"
  | "session"
  | "renew"
  | "logout"
  | "boletim_cursos"
  | "boletim_series"
  | "boletim_turmas"
  | "boletim_alunos"
  | "boletim_consultar"
  | "boletim_start_job"
  | "job_status"
  | "operador_gestao_cursos"
  | "operador_gestao_series"
  | "operador_gestao_turmas"
  | "operador_gestao_alunos"
  | "operador_aluno_mapa"
  | "operador_gestao_ranking"
  | "operador_justificativas_contexto"
  | "operador_justificativas_listar"
  | "operador_justificativas_preview"
  | "operador_justificativas_confirmar"
  | "operador_historico_pdf_start"
  | "operador_historico_pdf_download";

interface ProxyEnvelope<T> {
  ok: boolean;
  status: number;
  data?: T;
  code?: string;
  message?: string;
}

export class SiepeApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "SiepeApiError";
    this.code = code;
    this.status = status;
  }

  get isSessionExpired(): boolean {
    return (
      this.code === "session_expired" ||
      this.code === "not_authenticated" ||
      this.status === 401
    );
  }
}

async function invokeProxy<T>(
  action: ProxyAction,
  payload?: Record<string, unknown>,
  siepeToken?: string,
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<ProxyEnvelope<T>>(
    "siepe-proxy",
    {
      body: {
        action,
        siepeToken,
        payload,
      },
    },
  );

  if (error) {
    throw new SiepeApiError(
      "proxy_invoke_error",
      error.message || "Falha ao chamar o serviço siepe-proxy.",
      500,
    );
  }

  if (!data) {
    throw new SiepeApiError(
      "empty_response",
      "Resposta vazia do serviço siepe-proxy.",
      500,
    );
  }

  if (!data.ok) {
    throw new SiepeApiError(
      data.code || `http_${data.status}`,
      data.message || "Erro na comunicação com o SIEPE.",
      data.status || 400,
    );
  }

  return data.data as T;
}

export const siepeClient = {
  /**
   * Abre sessão efêmera no SIEPE.
   * Sem retry automático para não disparar bloqueio 429 (too_many_attempts).
   */
  async login(req: SiepeLoginRequest): Promise<SiepeLoginResponse> {
    return invokeProxy<SiepeLoginResponse>("login", {
      login: req.login,
      password: req.password,
      role: req.role,
    });
  },

  async checkSession(siepeToken: string): Promise<SiepeSessionResponse> {
    return invokeProxy<SiepeSessionResponse>("session", undefined, siepeToken);
  },

  async renewSession(siepeToken: string): Promise<SiepeSessionResponse> {
    return invokeProxy<SiepeSessionResponse>("renew", undefined, siepeToken);
  },

  async logout(siepeToken: string): Promise<{ ok: boolean }> {
    if (!siepeToken) return { ok: true };
    try {
      return await invokeProxy<{ ok: boolean }>("logout", undefined, siepeToken);
    } catch {
      return { ok: false };
    }
  },

  /**
   * Encerra a sessão SIEPE no fechamento da aba usando fetch(..., { keepalive: true }),
   * preservando os headers Authorization/apikey exigidos pela Edge Function.
   */
  logoutKeepalive(siepeToken: string, supabaseAccessToken?: string): void {
    if (!siepeToken) return;
    const baseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!baseUrl || !anonKey) return;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      apikey: anonKey,
    };
    if (supabaseAccessToken) {
      headers["Authorization"] = `Bearer ${supabaseAccessToken}`;
    }

    try {
      void fetch(`${baseUrl.replace(/\/+$/, "")}/functions/v1/siepe-proxy`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "logout",
          siepeToken,
        }),
        keepalive: true,
      });
    } catch {
      // Melhor esforço no fechamento da aba
    }
  },

  async listarCursos(
    siepeToken: string,
    ano: number,
  ): Promise<SiepeItemsResponse> {
    return invokeProxy<SiepeItemsResponse>("boletim_cursos", { ano }, siepeToken);
  },

  async listarSeries(
    siepeToken: string,
    ano: number,
    curso: string,
  ): Promise<SiepeItemsResponse> {
    return invokeProxy<SiepeItemsResponse>(
      "boletim_series",
      { ano, curso },
      siepeToken,
    );
  },

  async listarTurmas(
    siepeToken: string,
    ano: number,
    curso: string,
    serie: string,
  ): Promise<SiepeItemsResponse> {
    return invokeProxy<SiepeItemsResponse>(
      "boletim_turmas",
      { ano, curso, serie },
      siepeToken,
    );
  },

  async listarAlunos(
    siepeToken: string,
    params: {
      ano: number;
      curso?: string;
      serie?: string;
      turma?: string;
      matricula?: string;
      incluir_transferidos?: boolean;
    },
  ): Promise<BoletimAlunosResponse> {
    return invokeProxy<BoletimAlunosResponse>(
      "boletim_alunos",
      params as Record<string, unknown>,
      siepeToken,
    );
  },

  async consultarBoletimSincrono(
    siepeToken: string,
    payload: BoletimConsultaRequest,
  ): Promise<BoletimLoteResponse> {
    return invokeProxy<BoletimLoteResponse>(
      "boletim_consultar",
      payload as unknown as Record<string, unknown>,
      siepeToken,
    );
  },

  async iniciarJobBoletim(
    siepeToken: string,
    payload: BoletimConsultaRequest,
  ): Promise<AsyncJobView<BoletimLoteResponse>> {
    return invokeProxy<AsyncJobView<BoletimLoteResponse>>(
      "boletim_start_job",
      payload as unknown as Record<string, unknown>,
      siepeToken,
    );
  },

  async consultarJob<T = BoletimLoteResponse>(
    siepeToken: string,
    jobId: string,
  ): Promise<AsyncJobView<T>> {
    return invokeProxy<AsyncJobView<T>>(
      "job_status",
      { job_id: jobId },
      siepeToken,
    );
  },

  /**
   * Faz polling em `GET /api/v1/jobs/{job_id}` a cada ~1.8s até concluir ou falhar.
   */
  async aguardarJob<T = BoletimLoteResponse>(
    siepeToken: string,
    jobId: string,
    options?: {
      intervalMs?: number;
      signal?: AbortSignal;
      onProgress?: (progress: AsyncJobProgress) => void;
    },
  ): Promise<T> {
    const intervalMs = options?.intervalMs ?? 1800;

    while (true) {
      if (options?.signal?.aborted) {
        throw new SiepeApiError("cancelled", "Operação cancelada pelo usuário.", 499);
      }

      const job = await this.consultarJob<T>(siepeToken, jobId);

      if (job.progress) {
        options?.onProgress?.(job.progress);
      }

      if (job.status === "completed") {
        if (job.result === undefined) {
          throw new SiepeApiError(
            "empty_job_result",
            "Job concluído sem retorno de dados.",
            500,
          );
        }
        return job.result;
      }

      if (job.status === "failed" || job.status === "cancelled") {
        throw new SiepeApiError(
          job.error?.code || "job_failed",
          job.error?.message || "Falha ao processar operação no SIEPE.",
          500,
        );
      }

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, intervalMs);
        options?.signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(
              new SiepeApiError("cancelled", "Operação cancelada pelo usuário.", 499),
            );
          },
          { once: true },
        );
      });
    }
  },

  // --- Fase 4: Gestão / Secretaria ---

  async listarCursosGestao(
    siepeToken: string,
    ano: number,
  ): Promise<SiepeItemsResponse<SiepeGestaoOptionItem>> {
    return invokeProxy<SiepeItemsResponse<SiepeGestaoOptionItem>>(
      "operador_gestao_cursos",
      { ano },
      siepeToken,
    );
  },

  async listarSeriesGestao(
    siepeToken: string,
    ano: number,
    cursoValue: string,
  ): Promise<SiepeItemsResponse<SiepeGestaoOptionItem>> {
    return invokeProxy<SiepeItemsResponse<SiepeGestaoOptionItem>>(
      "operador_gestao_series",
      { ano, curso_value: cursoValue },
      siepeToken,
    );
  },

  async listarTurmasGestao(
    siepeToken: string,
    ano: number,
    cursoValue: string,
    serieId: string,
    semestre?: string,
  ): Promise<SiepeItemsResponse<SiepeGestaoOptionItem>> {
    return invokeProxy<SiepeItemsResponse<SiepeGestaoOptionItem>>(
      "operador_gestao_turmas",
      { ano, curso_value: cursoValue, serie_id: serieId, semestre },
      siepeToken,
    );
  },

  async listarAlunosGestao(
    siepeToken: string,
    params: {
      ano: number;
      curso_value: string;
      serie_id: string;
      turma_value: string;
      semestre?: string;
    },
  ): Promise<SiepeItemsResponse<SiepeGestaoAlunoItem>> {
    return invokeProxy<SiepeItemsResponse<SiepeGestaoAlunoItem>>(
      "operador_gestao_alunos",
      params as unknown as Record<string, unknown>,
      siepeToken,
    );
  },

  async consultarMapaAluno(
    siepeToken: string,
    studentId: string,
  ): Promise<SiepeMapaResponse> {
    return invokeProxy<SiepeMapaResponse>(
      "operador_aluno_mapa",
      { student_id: studentId },
      siepeToken,
    );
  },

  async consultarRankingFaltas(
    siepeToken: string,
    params: {
      ano: number;
      curso_value: string;
      serie_id: string;
      turma_value: string;
      semestre?: string;
      periodo_tipo?: "ano" | "trimestre" | "mes";
      periodo_numero?: number;
      filtro?: "nao_justificadas" | "justificadas" | "todas";
    },
  ): Promise<SiepeItemsResponse<SiepeRankingItem>> {
    return invokeProxy<SiepeItemsResponse<SiepeRankingItem>>(
      "operador_gestao_ranking",
      params as unknown as Record<string, unknown>,
      siepeToken,
    );
  },

  async carregarContextoJustificativa(
    siepeToken: string,
    params: {
      student_id: string;
      ano: number;
      curso_value: string;
      serie_id: string;
      turma_value: string;
      semestre?: string;
    },
  ): Promise<SiepeJustificativaContextoResponse> {
    return invokeProxy<SiepeJustificativaContextoResponse>(
      "operador_justificativas_contexto",
      params as unknown as Record<string, unknown>,
      siepeToken,
    );
  },

  async listarJustificativasAluno(
    siepeToken: string,
    params: {
      student_id: string;
      ano: number;
      curso_value: string;
      serie_id: string;
      turma_value: string;
      semestre?: string;
    },
  ): Promise<Record<string, unknown>> {
    return invokeProxy<Record<string, unknown>>(
      "operador_justificativas_listar",
      params as unknown as Record<string, unknown>,
      siepeToken,
    );
  },

  async criarPreviewJustificativa(
    siepeToken: string,
    payload: SiepeJustificativaPreviewRequest,
  ): Promise<SiepeJustificativaPreviewResponse> {
    return invokeProxy<SiepeJustificativaPreviewResponse>(
      "operador_justificativas_preview",
      payload as unknown as Record<string, unknown>,
      siepeToken,
    );
  },

  async confirmarJustificativa(
    siepeToken: string,
    previewToken: string,
  ): Promise<Record<string, unknown>> {
    return invokeProxy<Record<string, unknown>>(
      "operador_justificativas_confirmar",
      { preview_token: previewToken },
      siepeToken,
    );
  },

  async iniciarHistoricoTurmaPdf(
    siepeToken: string,
    payload: HistoricoTurmaPdfRequest,
  ): Promise<AsyncJobView<HistoricoTurmaPdfResult>> {
    return invokeProxy<AsyncJobView<HistoricoTurmaPdfResult>>(
      "operador_historico_pdf_start",
      payload as unknown as Record<string, unknown>,
      siepeToken,
    );
  },

  async baixarHistoricoTurmaPdf(
    siepeToken: string,
    jobId: string,
  ): Promise<HistoricoTurmaPdfDownload> {
    return invokeProxy<HistoricoTurmaPdfDownload>(
      "operador_historico_pdf_download",
      { job_id: jobId },
      siepeToken,
    );
  },
};
