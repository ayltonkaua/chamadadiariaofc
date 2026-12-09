-- ============================================================================
-- Migration: SIEPE v2 — Cache do Mapa de Frequência, Notas Nulas e RPC Agregada
-- Idempotente: segura para re-execução
-- ============================================================================

-- 1. Cache estruturado do Mapa de Frequência SIEPE em `alunos`
ALTER TABLE public.alunos
  ADD COLUMN IF NOT EXISTS siepe_mapa_cache JSONB,
  ADD COLUMN IF NOT EXISTS siepe_dias_com_falta INTEGER,
  ADD COLUMN IF NOT EXISTS siepe_aulas_fnj INTEGER,
  ADD COLUMN IF NOT EXISTS siepe_aulas_fj INTEGER,
  ADD COLUMN IF NOT EXISTS siepe_mapa_sync_em TIMESTAMPTZ;

-- 2. Permite gravar faltas (FJ/FNJ) de um trimestre sem nota lançada sem falsificar 0.0
ALTER TABLE public.notas
  ALTER COLUMN valor DROP NOT NULL;

ALTER TABLE public.notas
  ADD COLUMN IF NOT EXISTS nota_lancada BOOLEAN DEFAULT true;

-- 3. RPC agregada no PostgreSQL para o Painel do Gestor (sem limite de 1.000 linhas)
CREATE OR REPLACE FUNCTION public.get_painel_siepe_notas_resumo(p_escola_id UUID)
RETURNS TABLE (
  aluno_id UUID,
  disciplina_id UUID,
  disciplina_nome TEXT,
  media_disciplina NUMERIC,
  qtd_notas INTEGER,
  total_fnj INTEGER,
  total_fj INTEGER
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT
    n.aluno_id,
    n.disciplina_id,
    COALESCE(d.nome, 'Disciplina') AS disciplina_nome,
    ROUND(
      AVG(n.valor) FILTER (WHERE n.valor IS NOT NULL AND COALESCE(n.nota_lancada, true) = true)::numeric,
      1
    ) AS media_disciplina,
    COUNT(n.valor) FILTER (WHERE n.valor IS NOT NULL AND COALESCE(n.nota_lancada, true) = true)::integer AS qtd_notas,
    COALESCE(SUM(n.faltas_nao_justificadas), 0)::integer AS total_fnj,
    COALESCE(SUM(n.faltas_justificadas), 0)::integer AS total_fj
  FROM public.notas n
  LEFT JOIN public.disciplinas d ON d.id = n.disciplina_id
  WHERE n.escola_id = p_escola_id
  GROUP BY n.aluno_id, n.disciplina_id, d.nome;
$$;
