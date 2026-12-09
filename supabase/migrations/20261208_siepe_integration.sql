-- ============================================================================
-- Migration: Integração Core SIEPE API v1 (Fases 1, 2 e 3)
-- Idempotente: segura para re-execução
-- ============================================================================

-- 1. Vínculo de Turmas com o SIEPE
ALTER TABLE public.turmas
  ADD COLUMN IF NOT EXISTS siepe_turma_id TEXT,
  ADD COLUMN IF NOT EXISTS siepe_curso_id TEXT,
  ADD COLUMN IF NOT EXISTS siepe_serie_id TEXT,
  ADD COLUMN IF NOT EXISTS siepe_ultima_sync TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_turmas_siepe_unique
  ON public.turmas (escola_id, ano_letivo_id, siepe_turma_id)
  WHERE siepe_turma_id IS NOT NULL;

-- 2. Vínculo e resumo de frequência/resultado SIEPE em Alunos
ALTER TABLE public.alunos
  ADD COLUMN IF NOT EXISTS siepe_id_aluno_matricula TEXT,
  ADD COLUMN IF NOT EXISTS percentual_frequencia_siepe NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS resultado_final_siepe TEXT,
  ADD COLUMN IF NOT EXISTS siepe_ultima_sync TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_alunos_siepe_id_matricula
  ON public.alunos (escola_id, siepe_id_aluno_matricula)
  WHERE siepe_id_aluno_matricula IS NOT NULL;

-- 3. Classificação de componentes curriculares (FGB x Itinerário Formativo)
ALTER TABLE public.disciplinas
  ADD COLUMN IF NOT EXISTS tipo_componente TEXT DEFAULT 'fgb';

-- 4. Faltas consolidadas por disciplina/trimestre e rastreio de origem em Notas
ALTER TABLE public.notas
  ADD COLUMN IF NOT EXISTS faltas_justificadas INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS faltas_nao_justificadas INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ano_letivo INTEGER,
  ADD COLUMN IF NOT EXISTS origem TEXT DEFAULT 'manual';

-- 5. Tabela de auditoria de sincronizações com o SIEPE
CREATE TABLE IF NOT EXISTS public.siepe_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id UUID NOT NULL REFERENCES public.escola_configuracao(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('turmas', 'boletins', 'faltas', 'justificativas')),
  turma_id UUID REFERENCES public.turmas(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'sucesso' CHECK (status IN ('sucesso', 'parcial', 'erro')),
  resumo JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_siepe_sync_logs_escola_created
  ON public.siepe_sync_logs (escola_id, created_at DESC);

ALTER TABLE public.siepe_sync_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Gestores visualizam logs siepe da escola" ON public.siepe_sync_logs;
CREATE POLICY "Gestores visualizam logs siepe da escola"
  ON public.siepe_sync_logs
  FOR SELECT
  USING (
    escola_id IN (
      SELECT ur.escola_id
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'diretor', 'coordenador', 'secretario', 'super_admin')
    )
  );

DROP POLICY IF EXISTS "Gestores inserem logs siepe da escola" ON public.siepe_sync_logs;
CREATE POLICY "Gestores inserem logs siepe da escola"
  ON public.siepe_sync_logs
  FOR INSERT
  WITH CHECK (
    escola_id IN (
      SELECT ur.escola_id
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin', 'diretor', 'coordenador', 'secretario', 'super_admin')
    )
  );
