/**
 * Edge Function: siepe-proxy
 *
 * Proxy server-to-server autenticado para a Core SIEPE API v1.
 *
 * Regras de segurança:
 * - Valida o JWT do usuário no Supabase e exige perfil de gestão para rotas de operador.
 * - Injeta `X-Client-Key` a partir dos Secrets do Supabase (nunca exposto ao navegador).
 * - Nunca persiste nem loga senhas ou tokens do SIEPE.
 * - Nunca faz retry automático em login (evita bloqueio 429 / too_many_attempts).
 *
 * Secrets necessários no Supabase Dashboard > Edge Functions > Secrets:
 *   - SIEPE_API_BASE_URL (ex.: https://siepedados.chamadadiaria.com.br)
 *   - SIEPE_API_CLIENT_KEY
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MANAGER_ROLES = [
  "admin",
  "diretor",
  "coordenador",
  "secretario",
  "super_admin",
];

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

interface ProxyRequestBody {
  action: ProxyAction;
  siepeToken?: string;
  payload?: Record<string, unknown>;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function callSiepeApi(params: {
  baseUrl: string;
  clientKey?: string;
  path: string;
  method: "GET" | "POST";
  siepeToken?: string;
  body?: Record<string, unknown>;
  timeoutMs?: number;
}) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.clientKey) {
    headers["X-Client-Key"] = params.clientKey;
  }
  if (params.siepeToken) {
    headers["Authorization"] = `Bearer ${params.siepeToken}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? 25000,
  );

  try {
    const res = await fetch(`${params.baseUrl}${params.path}`, {
      method: params.method,
      headers,
      body:
        params.method === "POST" && params.body !== undefined
          ? JSON.stringify(params.body)
          : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    let parsed: Record<string, unknown> | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      const detail = (parsed?.detail as Record<string, unknown> | undefined) ?? undefined;
      const code =
        typeof detail?.code === "string"
          ? detail.code
          : `http_${res.status}`;
      const message =
        typeof detail?.message === "string"
          ? detail.message
          : typeof parsed?.detail === "string"
            ? parsed.detail
            : `Erro HTTP ${res.status} na API SIEPE.`;

      // Retornamos HTTP 200 com envelope estruturado para que o frontend
      // consiga ler exatamente `code` e `message` sem perda no supabase.functions.invoke
      return jsonResponse({
        ok: false,
        status: res.status,
        code,
        message,
      });
    }

    return jsonResponse({
      ok: true,
      status: res.status,
      data: parsed,
    });
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === "AbortError";
    return jsonResponse({
      ok: false,
      status: isAbort ? 504 : 503,
      code: isAbort ? "timeout" : "siepe_unavailable",
      message: isAbort
        ? "Tempo limite excedido ao comunicar com a API SIEPE."
        : "Não foi possível conectar à API SIEPE no momento.",
    });
  } finally {
    clearTimeout(timeout);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { ok: false, status: 405, code: "method_not_allowed", message: "Use POST." },
      405,
    );
  }

  try {
    const SUPABASE_URL =
      Deno.env.get("SUPABASE_URL") || Deno.env.get("PROJECT_URL");
    const SERVICE_ROLE =
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      Deno.env.get("SERVICE_ROLE_KEY");
    const SIEPE_API_BASE_URL = (
      Deno.env.get("SIEPE_API_BASE_URL") ||
      "https://siepedados.chamadadiaria.com.br"
    ).replace(/\/+$/, "");
    const SIEPE_API_CLIENT_KEY = Deno.env.get("SIEPE_API_CLIENT_KEY") || "";

    if (!SUPABASE_URL || !SERVICE_ROLE) {
      return jsonResponse(
        {
          ok: false,
          status: 500,
          code: "server_misconfigured",
          message: "Variáveis de ambiente do Supabase não configuradas.",
        },
        500,
      );
    }

    // 1. Validar JWT do usuário logado no Supabase
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse(
        {
          ok: false,
          status: 401,
          code: "not_authenticated",
          message: "Token de autenticação ausente.",
        },
        401,
      );
    }

    const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE);
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(jwt);

    if (userError || !user) {
      return jsonResponse(
        {
          ok: false,
          status: 401,
          code: "not_authenticated",
          message: "Sessão do usuário inválida ou expirada.",
        },
        401,
      );
    }

    // 2. Verificar permissão de gestão (RBAC)
    const { data: roleRows, error: roleError } = await supabaseAdmin
      .from("user_roles")
      .select("role, escola_id")
      .eq("user_id", user.id);

    const hasManagerRole =
      !roleError &&
      Array.isArray(roleRows) &&
      roleRows.some((r) => MANAGER_ROLES.includes(r.role));

    if (!hasManagerRole) {
      return jsonResponse(
        {
          ok: false,
          status: 403,
          code: "forbidden",
          message:
            "Apenas perfis de gestão (Direção, Coordenação ou Secretaria) podem usar a integração SIEPE.",
        },
        403,
      );
    }

    // 3. Interpretar ação
    const body = (await req.json()) as ProxyRequestBody;
    const { action, siepeToken, payload = {} } = body || {};

    if (!action) {
      return jsonResponse({
        ok: false,
        status: 400,
        code: "invalid_action",
        message: "Campo 'action' é obrigatório.",
      });
    }

    const requireToken = () => {
      if (!siepeToken) {
        return jsonResponse({
          ok: false,
          status: 401,
          code: "not_authenticated",
          message: "Token de sessão SIEPE ausente. Faça login novamente.",
        });
      }
      return null;
    };

    switch (action) {
      case "health":
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/health",
          method: "GET",
          timeoutMs: 10000,
        });

      case "login": {
        const login = String(payload.login ?? "").trim();
        const password = String(payload.password ?? "");
        const role = payload.role === "professor" ? "professor" : "operador";

        if (!login || !password) {
          return jsonResponse({
            ok: false,
            status: 400,
            code: "invalid_credentials",
            message: "Informe login e senha do SIEPE.",
          });
        }

        // Nunca fazer retry automático no login para evitar 429 (too_many_attempts)
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/api/v1/auth/login",
          method: "POST",
          body: { login, password, role },
          timeoutMs: 25000,
        });
      }

      case "session": {
        const err = requireToken();
        if (err) return err;
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/api/v1/session",
          method: "GET",
          siepeToken,
        });
      }

      case "renew": {
        const err = requireToken();
        if (err) return err;
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/api/v1/auth/renew",
          method: "POST",
          siepeToken,
        });
      }

      case "logout": {
        if (!siepeToken) {
          return jsonResponse({ ok: true, status: 200, data: { ok: true } });
        }
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/api/v1/auth/logout",
          method: "POST",
          siepeToken,
          timeoutMs: 10000,
        });
      }

      case "boletim_cursos": {
        const err = requireToken();
        if (err) return err;
        const ano = encodeURIComponent(String(payload.ano ?? new Date().getFullYear()));
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/boletim/cursos?ano=${ano}`,
          method: "GET",
          siepeToken,
        });
      }

      case "boletim_series": {
        const err = requireToken();
        if (err) return err;
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
          curso: String(payload.curso ?? ""),
        });
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/boletim/series?${qs}`,
          method: "GET",
          siepeToken,
        });
      }

      case "boletim_turmas": {
        const err = requireToken();
        if (err) return err;
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
          curso: String(payload.curso ?? ""),
          serie: String(payload.serie ?? ""),
        });
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/boletim/turmas?${qs}`,
          method: "GET",
          siepeToken,
        });
      }

      case "boletim_alunos": {
        const err = requireToken();
        if (err) return err;
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
        });
        if (payload.curso) qs.set("curso", String(payload.curso));
        if (payload.serie) qs.set("serie", String(payload.serie));
        if (payload.turma) qs.set("turma", String(payload.turma));
        if (payload.matricula) qs.set("matricula", String(payload.matricula));
        if (payload.incluir_transferidos) {
          qs.set("incluir_transferidos", "true");
        }
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/boletim/alunos?${qs}`,
          method: "GET",
          siepeToken,
          timeoutMs: 30000,
        });
      }

      case "boletim_consultar": {
        const err = requireToken();
        if (err) return err;
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/api/v1/boletim/consultar",
          method: "POST",
          siepeToken,
          body: payload,
          timeoutMs: 45000,
        });
      }

      case "boletim_start_job": {
        const err = requireToken();
        if (err) return err;
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/api/v1/boletim/jobs",
          method: "POST",
          siepeToken,
          body: payload,
          timeoutMs: 25000,
        });
      }

      case "job_status": {
        const err = requireToken();
        if (err) return err;
        const jobId = encodeURIComponent(String(payload.job_id ?? ""));
        if (!jobId) {
          return jsonResponse({
            ok: false,
            status: 400,
            code: "invalid_job_id",
            message: "job_id é obrigatório.",
          });
        }
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/jobs/${jobId}`,
          method: "GET",
          siepeToken,
          timeoutMs: 15000,
        });
      }

      // --- Fase 4: Gestão / Secretaria (Ranking, Mapa, Justificativas, Histórico PDF) ---

      case "operador_gestao_cursos": {
        const err = requireToken();
        if (err) return err;
        const ano = encodeURIComponent(String(payload.ano ?? new Date().getFullYear()));
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/gestao/cursos?ano=${ano}`,
          method: "GET",
          siepeToken,
        });
      }

      case "operador_gestao_series": {
        const err = requireToken();
        if (err) return err;
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
          curso_value: String(payload.curso_value ?? ""),
        });
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/gestao/series?${qs}`,
          method: "GET",
          siepeToken,
        });
      }

      case "operador_gestao_turmas": {
        const err = requireToken();
        if (err) return err;
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
          curso_value: String(payload.curso_value ?? ""),
          serie_id: String(payload.serie_id ?? ""),
        });
        if (payload.semestre) qs.set("semestre", String(payload.semestre));
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/gestao/turmas?${qs}`,
          method: "GET",
          siepeToken,
        });
      }

      case "operador_gestao_alunos": {
        const err = requireToken();
        if (err) return err;
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
          curso_value: String(payload.curso_value ?? ""),
          serie_id: String(payload.serie_id ?? ""),
          turma_value: String(payload.turma_value ?? ""),
        });
        if (payload.semestre) qs.set("semestre", String(payload.semestre));
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/gestao/alunos?${qs}`,
          method: "GET",
          siepeToken,
          timeoutMs: 30000,
        });
      }

      case "operador_aluno_mapa": {
        const err = requireToken();
        if (err) return err;
        const studentId = encodeURIComponent(String(payload.student_id ?? ""));
        if (!studentId) {
          return jsonResponse({
            ok: false,
            status: 400,
            code: "invalid_student_id",
            message: "student_id é obrigatório.",
          });
        }
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/alunos/${studentId}/mapa`,
          method: "GET",
          siepeToken,
          timeoutMs: 30000,
        });
      }

      case "operador_gestao_ranking": {
        const err = requireToken();
        if (err) return err;
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
          curso_value: String(payload.curso_value ?? ""),
          serie_id: String(payload.serie_id ?? ""),
          turma_value: String(payload.turma_value ?? ""),
          periodo_tipo: String(payload.periodo_tipo ?? "ano"),
          filtro: String(payload.filtro ?? "nao_justificadas"),
        });
        if (payload.semestre) qs.set("semestre", String(payload.semestre));
        if (payload.periodo_numero !== undefined && payload.periodo_numero !== null) {
          qs.set("periodo_numero", String(payload.periodo_numero));
        }
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/gestao/ranking?${qs}`,
          method: "GET",
          siepeToken,
          timeoutMs: 45000,
        });
      }

      case "operador_justificativas_contexto": {
        const err = requireToken();
        if (err) return err;
        const studentId = encodeURIComponent(String(payload.student_id ?? ""));
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
          curso_value: String(payload.curso_value ?? ""),
          serie_id: String(payload.serie_id ?? ""),
          turma_value: String(payload.turma_value ?? ""),
        });
        if (payload.semestre) qs.set("semestre", String(payload.semestre));
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/alunos/${studentId}/justificativas/contexto?${qs}`,
          method: "GET",
          siepeToken,
          timeoutMs: 30000,
        });
      }

      case "operador_justificativas_listar": {
        const err = requireToken();
        if (err) return err;
        const studentId = encodeURIComponent(String(payload.student_id ?? ""));
        const qs = new URLSearchParams({
          ano: String(payload.ano ?? new Date().getFullYear()),
          curso_value: String(payload.curso_value ?? ""),
          serie_id: String(payload.serie_id ?? ""),
          turma_value: String(payload.turma_value ?? ""),
        });
        if (payload.semestre) qs.set("semestre", String(payload.semestre));
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/alunos/${studentId}/justificativas?${qs}`,
          method: "GET",
          siepeToken,
          timeoutMs: 30000,
        });
      }

      case "operador_justificativas_preview": {
        const err = requireToken();
        if (err) return err;
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/api/v1/operador/justificativas/previews",
          method: "POST",
          siepeToken,
          body: payload,
          timeoutMs: 30000,
        });
      }

      case "operador_justificativas_confirmar": {
        const err = requireToken();
        if (err) return err;
        const previewToken = encodeURIComponent(String(payload.preview_token ?? ""));
        if (!previewToken) {
          return jsonResponse({
            ok: false,
            status: 400,
            code: "invalid_preview_token",
            message: "preview_token é obrigatório.",
          });
        }
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: `/api/v1/operador/justificativas/previews/${previewToken}/confirmar`,
          method: "POST",
          siepeToken,
          timeoutMs: 30000,
        });
      }

      case "operador_historico_pdf_start": {
        const err = requireToken();
        if (err) return err;
        return await callSiepeApi({
          baseUrl: SIEPE_API_BASE_URL,
          clientKey: SIEPE_API_CLIENT_KEY,
          path: "/api/v1/operador/turmas/historico/jobs",
          method: "POST",
          siepeToken,
          body: payload,
          timeoutMs: 25000,
        });
      }

      case "operador_historico_pdf_download": {
        const err = requireToken();
        if (err) return err;
        const jobId = encodeURIComponent(String(payload.job_id ?? ""));
        if (!jobId) {
          return jsonResponse({
            ok: false,
            status: 400,
            code: "invalid_job_id",
            message: "job_id é obrigatório.",
          });
        }
        const headers: Record<string, string> = {};
        if (SIEPE_API_CLIENT_KEY) headers["X-Client-Key"] = SIEPE_API_CLIENT_KEY;
        headers["Authorization"] = `Bearer ${siepeToken}`;

        const pdfRes = await fetch(
          `${SIEPE_API_BASE_URL}/api/v1/operador/turmas/historico/jobs/${jobId}/pdf`,
          { method: "GET", headers },
        );

        if (!pdfRes.ok) {
          const text = await pdfRes.text().catch(() => "");
          return jsonResponse({
            ok: false,
            status: pdfRes.status,
            code: `http_${pdfRes.status}`,
            message: text || `Falha ao baixar PDF (HTTP ${pdfRes.status}).`,
          });
        }

        const bytes = new Uint8Array(await pdfRes.arrayBuffer());
        let binary = "";
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        const contentBase64 = btoa(binary);
        const disposition = pdfRes.headers.get("content-disposition") || "";
        const filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
        const filename = filenameMatch?.[1] || `historico_turma_${jobId}.pdf`;

        return jsonResponse({
          ok: true,
          status: 200,
          data: {
            filename,
            content_type: pdfRes.headers.get("content-type") || "application/pdf",
            content_base64: contentBase64,
            size_bytes: bytes.length,
          },
        });
      }

      default:
        return jsonResponse({
          ok: false,
          status: 400,
          code: "unknown_action",
          message: `Ação desconhecida: ${action}`,
        });
    }
  } catch (error) {
    console.error("[siepe-proxy] Erro inesperado:", error);
    return jsonResponse(
      {
        ok: false,
        status: 500,
        code: "internal_error",
        message: "Erro interno no proxy SIEPE.",
      },
      500,
    );
  }
});
