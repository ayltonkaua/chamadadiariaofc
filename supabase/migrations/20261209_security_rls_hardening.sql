-- ============================================================================
-- Migration: Hardening de Segurança e RLS Multi-Tenant Completo
-- - Garante RLS habilitado em todas as tabelas do schema public
-- - Bloqueia acesso de dados a escolas com status != 'ativo' (pendente/bloqueado)
-- - Restringe `escola_configuracao` contra listagem cross-school
-- Idempotente: segura para re-execução
-- ============================================================================

-- 1. Helpers seguros (SECURITY DEFINER + search_path fixo)
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'super_admin'
  );
$$;

-- Retorna a escola_id do usuário SOMENTE se a escola estiver ATIVA
-- (impede acesso a dados de escolas pendentes/bloqueadas mesmo via REST direto)
CREATE OR REPLACE FUNCTION public.get_user_escola_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT ur.escola_id
      FROM public.user_roles ur
      JOIN public.escola_configuracao ec ON ec.id = ur.escola_id
      WHERE ur.user_id = auth.uid()
        AND (LOWER(COALESCE(ec.status, 'ativo')) IN ('ativo', 'ativa', 'aprovado', 'aprovada', 'active', 'approved') OR ur.role = 'super_admin')
      LIMIT 1
    ),
    (
      SELECT a.escola_id
      FROM public.alunos a
      JOIN public.escola_configuracao ec ON ec.id = a.escola_id
      WHERE a.user_id = auth.uid()
        AND LOWER(COALESCE(ec.status, 'ativo')) IN ('ativo', 'ativa', 'aprovado', 'aprovada', 'active', 'approved')
      LIMIT 1
    )
  );
$$;

-- 2. Habilitar RLS em TODAS as tabelas do schema public
DO $$
DECLARE
  tbl RECORD;
BEGIN
  FOR tbl IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl.tablename);
  END LOOP;
END $$;

-- 3. Proteger `escola_configuracao` contra listagem de outras escolas
--    (permite que o usuário leia a própria escola mesmo pendente para exibir tela de status)
DROP POLICY IF EXISTS "Permitir leitura publica de escolas" ON public.escola_configuracao;
DROP POLICY IF EXISTS "Public read escola_configuracao" ON public.escola_configuracao;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.escola_configuracao;
DROP POLICY IF EXISTS "rls_escola_configuracao_select" ON public.escola_configuracao;

CREATE POLICY "rls_escola_configuracao_select"
  ON public.escola_configuracao
  FOR SELECT
  USING (
    public.is_super_admin()
    OR id IN (
      SELECT ur.escola_id FROM public.user_roles ur WHERE ur.user_id = auth.uid()
      UNION
      SELECT a.escola_id FROM public.alunos a WHERE a.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "rls_escola_configuracao_update" ON public.escola_configuracao;
CREATE POLICY "rls_escola_configuracao_update"
  ON public.escola_configuracao
  FOR UPDATE
  USING (
    public.is_super_admin()
    OR (
      id = public.get_user_escola_id()
      AND EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid()
          AND ur.escola_id = escola_configuracao.id
          AND ur.role IN ('admin', 'diretor')
      )
    )
  );

-- 4. Garantir isolamento estrito por `escola_id` nas tabelas operacionais/complementares
--    que podem estar sem policy explícita
DO $$
DECLARE
  t TEXT;
  tabelas_escola TEXT[] := ARRAY[
    'analises_evasao',
    'uso_ia_diario',
    'whatsapp_bot_config',
    'whatsapp_logs',
    'whatsapp_justificativas',
    'whatsapp_atendimentos',
    'whatsapp_pre_cadastros',
    'casos_busca_ativa',
    'escola_rate_limit',
    'chamadas_sync_log',
    'observacoes_sync_log',
    'change_log',
    'sync_metrics',
    'convites_acesso',
    'transferencias_alunos',
    'oportunidades_estagio',
    'portal_comunicados',
    'portal_estagios',
    'solicitacoes_aluno'
  ];
BEGIN
  FOREACH t IN ARRAY tabelas_escola
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'escola_id'
    ) THEN
      EXECUTE format('DROP POLICY IF EXISTS "rls_%I_tenant_isolation" ON public.%I', t, t);
      EXECUTE format(
        'CREATE POLICY "rls_%I_tenant_isolation" ON public.%I FOR ALL USING (escola_id = public.get_user_escola_id() OR public.is_super_admin()) WITH CHECK (escola_id = public.get_user_escola_id() OR public.is_super_admin())',
        t, t
      );
    END IF;
  END LOOP;
END $$;

-- 5. Remover policies antigas abertas (`USING (true)`) caso existam em tabelas críticas
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'alunos', 'presencas', 'turmas', 'atestados', 'notas',
        'disciplinas', 'registros_atrasos', 'observacoes_alunos',
        'justificativas_faltas', 'escola_configuracao', 'user_roles'
      )
      AND (qual = 'true' OR with_check = 'true')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;
