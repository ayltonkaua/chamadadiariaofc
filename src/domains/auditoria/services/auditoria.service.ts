/**
 * Auditoria Service
 *
 * Registra e consulta trilhas de auditoria imutáveis na tabela `public.audit_logs`.
 * Todas as gravações são best-effort (nunca bloqueiam a operação principal da UI).
 */

import { supabase } from "@/integrations/supabase/client";

export type AuditLogType =
  | "auth"
  | "acesso"
  | "academico"
  | "atestados"
  | "siepe"
  | "sistema";

export interface AuditLogItem {
  id: string;
  escola_id?: string | null;
  user_id?: string | null;
  user_email: string | null;
  type: string | null;
  action: string;
  details: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string | null;
}

export interface RegistrarAuditoriaInput {
  escolaId?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  type: AuditLogType;
  action: string;
  details?: string;
  entityType?: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function registrarAuditoria(
  input: RegistrarAuditoriaInput,
): Promise<void> {
  try {
    let userId = input.userId || null;
    let userEmail = input.userEmail || null;

    if (!userId || !userEmail) {
      const { data } = await supabase.auth.getUser();
      userId = userId || data.user?.id || null;
      userEmail = userEmail || data.user?.email || null;
    }

    const fullPayload = {
      escola_id: input.escolaId || null,
      user_id: userId,
      user_email: userEmail,
      type: input.type,
      action: input.action,
      details: input.details || null,
      entity_type: input.entityType || null,
      entity_id: input.entityId || null,
      metadata: input.metadata || {},
    };

    const { error } = await (supabase as any)
      .from("audit_logs")
      .insert(fullPayload);

    // Fallback seguro caso alguma coluna avançada não exista
    if (error) {
      console.warn("[Auditoria] Falha ao gravar log completo:", error.message);
      const { error: fallbackError } = await (supabase as any)
        .from("audit_logs")
        .insert({
          escola_id: input.escolaId || null,
          user_id: userId,
          user_email: userEmail,
          type: "info",
          action: input.action,
          details: input.details || null,
        });
      if (fallbackError) {
        console.warn("[Auditoria] Falha no fallback de log:", fallbackError.message);
      }
    }
  } catch (err) {
    // Auditoria nunca deve quebrar o fluxo principal do usuário
    console.warn("[Auditoria] Exceção ao gravar log:", err);
  }
}

export async function listarAuditoria(params: {
  escolaId: string;
  type?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ data: AuditLogItem[]; count: number }> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = (supabase as any)
    .from("audit_logs")
    .select("*", { count: "exact" })
    .eq("escola_id", params.escolaId)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (params.type && params.type !== "todos") {
    query = query.eq("type", params.type);
  }
  if (params.dateFrom) {
    query = query.gte("created_at", `${params.dateFrom}T00:00:00`);
  }
  if (params.dateTo) {
    query = query.lte("created_at", `${params.dateTo}T23:59:59`);
  }
  if (params.search && params.search.trim()) {
    const term = params.search.trim();
    query = query.or(
      `action.ilike.%${term}%,details.ilike.%${term}%,user_email.ilike.%${term}%`,
    );
  }

  const { data, count, error } = await query;

  if (error) {
    throw new Error(error.message || "Não foi possível carregar os logs de auditoria.");
  }

  return {
    data: (data || []) as AuditLogItem[],
    count: count ?? 0,
  };
}

export const auditoriaService = {
  registrar: registrarAuditoria,
  listar: listarAuditoria,
};
