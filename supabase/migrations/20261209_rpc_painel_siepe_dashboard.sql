-- ============================================================================
-- Migration: RPC única leve para o Painel Analítico SIEPE (DashboardGestorPage)
-- Elimina download de `siepe_mapa_cache` (JSONB) e de 10.000 linhas de `presencas`
-- Payload típico: ~20-30 KB em 1 única requisição.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_painel_siepe_dashboard(p_escola_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  WITH presencas_30d AS (
    SELECT
      p.turma_id,
      COUNT(*)::integer AS total_30d,
      COUNT(*) FILTER (WHERE NOT p.presente AND NOT p.falta_justificada)::integer AS faltas_nj_30d
    FROM public.presencas p
    WHERE p.escola_id = p_escola_id
      AND p.data_chamada >= (CURRENT_DATE - INTERVAL '30 days')
    GROUP BY p.turma_id
  ),
  notas_disc AS (
    SELECT
      n.aluno_id,
      COALESCE(d.nome, 'Disciplina') AS disciplina_nome,
      ROUND(
        AVG(n.valor) FILTER (WHERE n.valor IS NOT NULL AND COALESCE(n.nota_lancada, true) = true)::numeric,
        1
      ) AS media_disc,
      COUNT(n.valor) FILTER (WHERE n.valor IS NOT NULL AND COALESCE(n.nota_lancada, true) = true)::integer AS qtd_notas,
      COALESCE(SUM(n.faltas_nao_justificadas), 0)::integer AS fnj,
      COALESCE(SUM(n.faltas_justificadas), 0)::integer AS fj
    FROM public.notas n
    LEFT JOIN public.disciplinas d ON d.id = n.disciplina_id
    WHERE n.escola_id = p_escola_id
    GROUP BY n.aluno_id, n.disciplina_id, d.nome
  ),
  notas_aluno AS (
    SELECT
      nd.aluno_id,
      BOOL_OR(nd.qtd_notas > 0) AS tem_boletim,
      COALESCE(SUM(nd.fnj), 0)::integer AS total_fnj,
      COALESCE(SUM(nd.fj), 0)::integer AS total_fj,
      COALESCE(
        JSONB_AGG(
          JSONB_BUILD_OBJECT('disciplina', nd.disciplina_nome, 'media', nd.media_disc)
          ORDER BY nd.media_disc ASC
        ) FILTER (WHERE nd.qtd_notas > 0 AND nd.media_disc < 6.0),
        '[]'::jsonb
      ) AS disciplinas_abaixo_6
    FROM notas_disc nd
    GROUP BY nd.aluno_id
  ),
  turmas_json AS (
    SELECT COALESCE(
      JSONB_AGG(
        JSONB_BUILD_OBJECT(
          'id', t.id,
          'nome', t.nome,
          'siepe_turma_id', t.siepe_turma_id,
          'siepe_ultima_sync', t.siepe_ultima_sync,
          'media_local_30d',
            CASE
              WHEN COALESCE(p30.total_30d, 0) > 0
              THEN ROUND(((p30.total_30d - p30.faltas_nj_30d)::numeric / p30.total_30d) * 100, 1)
              ELSE NULL
            END
        )
        ORDER BY t.nome ASC
      ),
      '[]'::jsonb
    ) AS items
    FROM public.turmas t
    LEFT JOIN presencas_30d p30 ON p30.turma_id = t.id
    WHERE t.escola_id = p_escola_id
  ),
  alunos_json AS (
    SELECT COALESCE(
      JSONB_AGG(
        JSONB_BUILD_OBJECT(
          'id', a.id,
          'nome', a.nome,
          'matricula', a.matricula,
          'turma_id', a.turma_id,
          'siepe_id_aluno_matricula', a.siepe_id_aluno_matricula,
          'percentual_frequencia_siepe', a.percentual_frequencia_siepe,
          'tem_mapa_cache', (a.siepe_mapa_sync_em IS NOT NULL),
          'tem_boletim', COALESCE(na.tem_boletim, false),
          'fnj', COALESCE(a.siepe_aulas_fnj, na.total_fnj, 0),
          'fj', COALESCE(a.siepe_aulas_fj, na.total_fj, 0),
          'disciplinas_abaixo_6', COALESCE(na.disciplinas_abaixo_6, '[]'::jsonb)
        )
      ),
      '[]'::jsonb
    ) AS items
    FROM public.alunos a
    LEFT JOIN notas_aluno na ON na.aluno_id = a.id
    WHERE a.escola_id = p_escola_id
      AND (a.situacao IS NULL OR a.situacao = 'ativo')
  ),
  atestados_pend AS (
    SELECT COALESCE(
      JSONB_AGG(
        JSONB_BUILD_OBJECT(
          'alunoId', a.id,
          'alunoNome', a.nome,
          'turmaId', a.turma_id,
          'turmaNome', COALESCE(t.nome, 'Sem turma'),
          'data', dia->>'data',
          'aulasNaoJustificadas', COALESCE((dia->>'nao_justificadas')::integer, 0),
          'aulasJustificadas', COALESCE((dia->>'justificadas')::integer, 0),
          'atestadoId', at.id,
          'atestadoInicio', LEFT(at.data_inicio::text, 10),
          'atestadoFim', LEFT(at.data_fim::text, 10),
          'atestadoDescricao', COALESCE(at.descricao, 'Atestado aprovado no Chamada Diária')
        )
        ORDER BY (dia->>'data') DESC
      ),
      '[]'::jsonb
    ) AS items
    FROM public.alunos a
    JOIN public.atestados at
      ON at.aluno_id = a.id
     AND at.escola_id = p_escola_id
     AND LOWER(at.status) = 'aprovado'
    LEFT JOIN public.turmas t ON t.id = a.turma_id
    CROSS JOIN LATERAL JSONB_ARRAY_ELEMENTS(
      COALESCE(a.siepe_mapa_cache->'faltas_por_dia', '[]'::jsonb)
    ) AS dia
    WHERE a.escola_id = p_escola_id
      AND (a.situacao IS NULL OR a.situacao = 'ativo')
      AND a.siepe_mapa_cache IS NOT NULL
      AND COALESCE((dia->>'nao_justificadas')::integer, 0) > 0
      AND (dia->>'data') >= LEFT(at.data_inicio::text, 10)
      AND (dia->>'data') <= LEFT(at.data_fim::text, 10)
  )
  SELECT JSONB_BUILD_OBJECT(
    'turmas', (SELECT items FROM turmas_json),
    'alunos', (SELECT items FROM alunos_json),
    'atestados_pendentes', (SELECT items FROM atestados_pend)
  );
$$;
