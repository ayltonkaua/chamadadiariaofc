-- CRM de Busca Ativa: casos, SLA, responsáveis e desfechos auditáveis.
-- Esta migration preserva os registros de contato existentes.

ALTER TABLE public.registros_contato_busca_ativa
  ADD COLUMN IF NOT EXISTS status_funil text,
  ADD COLUMN IF NOT EXISTS template_id text,
  ADD COLUMN IF NOT EXISTS resultado_contato text;

CREATE TABLE IF NOT EXISTS public.casos_busca_ativa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id uuid NOT NULL REFERENCES public.escola_configuracao(id) ON DELETE CASCADE,
  aluno_id uuid NOT NULL REFERENCES public.alunos(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'NOVO_ALERTA'
    CHECK (status IN (
      'NOVO_ALERTA',
      'CONTATO_PENDENTE',
      'AGUARDANDO_FAMILIA',
      'CAUSA_IDENTIFICADA',
      'ENCAMINHADO',
      'RETORNO_COMBINADO',
      'EM_OBSERVACAO',
      'RECUPERADO',
      'EVASAO_CONFIRMADA'
    )),
  nivel_risco text NOT NULL DEFAULT 'MEDIO'
    CHECK (nivel_risco IN ('CRITICO', 'ALTO', 'MEDIO', 'OBSERVACAO')),
  score_risco integer NOT NULL DEFAULT 0 CHECK (score_risco BETWEEN 0 AND 100),
  motivos_risco jsonb NOT NULL DEFAULT '[]'::jsonb,
  barreira_principal text,
  responsavel_user_id uuid,
  responsavel_nome text,
  proxima_acao text,
  proximo_follow_up timestamptz,
  primeiro_contato_em timestamptz,
  data_prevista_retorno date,
  retornou_em date,
  recuperado_em date,
  fechado_em timestamptz,
  motivo_fechamento text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, aluno_id)
);

CREATE INDEX IF NOT EXISTS idx_casos_busca_ativa_escola_status
  ON public.casos_busca_ativa (escola_id, status);

CREATE INDEX IF NOT EXISTS idx_casos_busca_ativa_follow_up
  ON public.casos_busca_ativa (escola_id, proximo_follow_up)
  WHERE proximo_follow_up IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_casos_busca_ativa_prioridade
  ON public.casos_busca_ativa (escola_id, score_risco DESC);

CREATE OR REPLACE FUNCTION public.set_casos_busca_ativa_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_casos_busca_ativa_updated_at ON public.casos_busca_ativa;
CREATE TRIGGER trg_casos_busca_ativa_updated_at
BEFORE UPDATE ON public.casos_busca_ativa
FOR EACH ROW EXECUTE FUNCTION public.set_casos_busca_ativa_updated_at();

ALTER TABLE public.casos_busca_ativa ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Equipe visualiza casos de busca ativa da escola" ON public.casos_busca_ativa;
CREATE POLICY "Equipe visualiza casos de busca ativa da escola"
ON public.casos_busca_ativa
FOR SELECT
USING (
  escola_id IN (
    SELECT ur.escola_id
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Equipe cria casos de busca ativa da escola" ON public.casos_busca_ativa;
CREATE POLICY "Equipe cria casos de busca ativa da escola"
ON public.casos_busca_ativa
FOR INSERT
WITH CHECK (
  escola_id IN (
    SELECT ur.escola_id
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('super_admin', 'admin', 'diretor', 'coordenador', 'professor', 'secretario')
  )
);

DROP POLICY IF EXISTS "Equipe atualiza casos de busca ativa da escola" ON public.casos_busca_ativa;
CREATE POLICY "Equipe atualiza casos de busca ativa da escola"
ON public.casos_busca_ativa
FOR UPDATE
USING (
  escola_id IN (
    SELECT ur.escola_id
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('super_admin', 'admin', 'diretor', 'coordenador', 'professor', 'secretario')
  )
)
WITH CHECK (
  escola_id IN (
    SELECT ur.escola_id
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('super_admin', 'admin', 'diretor', 'coordenador', 'professor', 'secretario')
  )
);

DROP POLICY IF EXISTS "Gestao exclui casos de busca ativa da escola" ON public.casos_busca_ativa;
CREATE POLICY "Gestao exclui casos de busca ativa da escola"
ON public.casos_busca_ativa
FOR DELETE
USING (
  escola_id IN (
    SELECT ur.escola_id
    FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
      AND ur.role IN ('super_admin', 'admin', 'diretor', 'coordenador')
  )
);

CREATE OR REPLACE FUNCTION public.registrar_acao_busca_ativa(
  p_escola_id uuid,
  p_aluno_id uuid,
  p_forma_contato text,
  p_anotacao text,
  p_status text,
  p_monitor_responsavel text,
  p_barreira_principal text DEFAULT NULL,
  p_responsavel_user_id uuid DEFAULT NULL,
  p_responsavel_nome text DEFAULT NULL,
  p_proxima_acao text DEFAULT NULL,
  p_proximo_follow_up timestamptz DEFAULT NULL,
  p_primeiro_contato_em timestamptz DEFAULT NULL,
  p_data_prevista_retorno date DEFAULT NULL,
  p_retornou_em date DEFAULT NULL,
  p_recuperado_em timestamptz DEFAULT NULL,
  p_fechado_em timestamptz DEFAULT NULL,
  p_motivo_fechamento text DEFAULT NULL,
  p_nivel_risco text DEFAULT NULL,
  p_score_risco integer DEFAULT NULL,
  p_motivos_risco jsonb DEFAULT NULL
)
RETURNS public.casos_busca_ativa
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_caso public.casos_busca_ativa;
BEGIN
  INSERT INTO public.registros_contato_busca_ativa (
    aluno_id,
    escola_id,
    forma_contato,
    justificativa_faltas,
    status_funil,
    data_contato,
    monitor_responsavel,
    resultado_contato
  )
  VALUES (
    p_aluno_id,
    p_escola_id,
    p_forma_contato,
    p_anotacao,
    p_status,
    CURRENT_DATE,
    p_monitor_responsavel,
    CASE WHEN p_status = 'AGUARDANDO_FAMILIA' THEN 'SEM_RESPOSTA'
         ELSE 'ATUALIZACAO_REGISTRADA'
    END
  );

  INSERT INTO public.casos_busca_ativa (
    escola_id,
    aluno_id,
    status,
    nivel_risco,
    score_risco,
    motivos_risco,
    barreira_principal,
    responsavel_user_id,
    responsavel_nome,
    proxima_acao,
    proximo_follow_up,
    primeiro_contato_em,
    data_prevista_retorno,
    retornou_em,
    recuperado_em,
    fechado_em,
    motivo_fechamento
  )
  VALUES (
    p_escola_id,
    p_aluno_id,
    p_status,
    COALESCE(p_nivel_risco, 'MEDIO'),
    COALESCE(p_score_risco, 0),
    COALESCE(p_motivos_risco, '[]'::jsonb),
    p_barreira_principal,
    p_responsavel_user_id,
    p_responsavel_nome,
    p_proxima_acao,
    p_proximo_follow_up,
    p_primeiro_contato_em,
    p_data_prevista_retorno,
    p_retornou_em,
    p_recuperado_em,
    p_fechado_em,
    p_motivo_fechamento
  )
  ON CONFLICT (escola_id, aluno_id) DO UPDATE SET
    status = EXCLUDED.status,
    nivel_risco = COALESCE(p_nivel_risco, casos_busca_ativa.nivel_risco),
    score_risco = COALESCE(p_score_risco, casos_busca_ativa.score_risco),
    motivos_risco = COALESCE(p_motivos_risco, casos_busca_ativa.motivos_risco),
    barreira_principal = COALESCE(EXCLUDED.barreira_principal, casos_busca_ativa.barreira_principal),
    responsavel_user_id = COALESCE(EXCLUDED.responsavel_user_id, casos_busca_ativa.responsavel_user_id),
    responsavel_nome = COALESCE(EXCLUDED.responsavel_nome, casos_busca_ativa.responsavel_nome),
    proxima_acao = EXCLUDED.proxima_acao,
    proximo_follow_up = EXCLUDED.proximo_follow_up,
    primeiro_contato_em = COALESCE(casos_busca_ativa.primeiro_contato_em, EXCLUDED.primeiro_contato_em),
    data_prevista_retorno = COALESCE(EXCLUDED.data_prevista_retorno, casos_busca_ativa.data_prevista_retorno),
    retornou_em = COALESCE(EXCLUDED.retornou_em, casos_busca_ativa.retornou_em),
    recuperado_em = EXCLUDED.recuperado_em,
    fechado_em = EXCLUDED.fechado_em,
    motivo_fechamento = EXCLUDED.motivo_fechamento
  RETURNING * INTO v_caso;

  RETURN v_caso;
END;
$$;

-- O histórico legado permanece em registros_contato_busca_ativa.
-- Casos novos são inicializados pela aplicação apenas para alunos ativos.
-- O backfill automático foi deliberadamente omitido porque bases antigas podem
-- conter contatos órfãos de alunos já excluídos.

COMMENT ON TABLE public.casos_busca_ativa IS
  'Estado atual, SLA e plano de recuperação dos casos de Busca Ativa.';

NOTIFY pgrst, 'reload schema';
