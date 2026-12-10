-- Adiciona controle manual de liberação da Retrospectiva Escolar no Portal do Aluno
ALTER TABLE public.escola_configuracao
  ADD COLUMN IF NOT EXISTS retrospectiva_liberada boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.escola_configuracao.retrospectiva_liberada
  IS 'Controla manualmente se a Retrospectiva Escolar está liberada para os alunos no Portal do Aluno.';
