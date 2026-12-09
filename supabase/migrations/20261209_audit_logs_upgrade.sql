-- ============================================================================
-- Migration: Evolução da tabela `audit_logs` (Auditoria Imutável Multi-Tenant)
-- Idempotente: segura para re-execução
-- ============================================================================

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS escola_id UUID REFERENCES public.escola_configuracao(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS entity_type TEXT,
  ADD COLUMN IF NOT EXISTS entity_id TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_audit_logs_escola_created
  ON public.audit_logs (escola_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_type_created
  ON public.audit_logs (escola_id, type, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Remove policies antigas permissivas, se houver
DROP POLICY IF EXISTS "Enable read access for all users" ON public.audit_logs;
DROP POLICY IF EXISTS "Enable insert for authenticated users only" ON public.audit_logs;
DROP POLICY IF EXISTS "rls_audit_logs_select" ON public.audit_logs;
DROP POLICY IF EXISTS "rls_audit_logs_insert" ON public.audit_logs;

-- SELECT: apenas admin, diretor e super_admin da própria escola
CREATE POLICY "rls_audit_logs_select"
  ON public.audit_logs
  FOR SELECT
  USING (
    public.is_super_admin()
    OR (
      escola_id = public.get_user_escola_id()
      AND EXISTS (
        SELECT 1
        FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.escola_id = audit_logs.escola_id
          AND ur.role IN ('admin', 'diretor', 'super_admin')
      )
    )
  );

-- INSERT: qualquer usuário autenticado gravando na própria escola (ou super_admin)
CREATE POLICY "rls_audit_logs_insert"
  ON public.audit_logs
  FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (
      public.is_super_admin()
      OR escola_id = public.get_user_escola_id()
      OR escola_id IN (
        SELECT ur.escola_id FROM public.user_roles ur WHERE ur.user_id = auth.uid()
      )
    )
  );

-- Imutabilidade garantida: NENHUMA policy de UPDATE ou DELETE é criada em `audit_logs`
