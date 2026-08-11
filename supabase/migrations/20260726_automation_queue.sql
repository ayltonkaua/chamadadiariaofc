-- ============================================================================
-- Durable automation queue foundation
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.automation_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id uuid NOT NULL REFERENCES public.escola_configuracao(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  event_key text NOT NULL UNIQUE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'dispatched', 'failed')),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_at timestamptz,
  locked_by text,
  dispatched_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_outbox_pending
  ON public.automation_outbox (status, available_at)
  WHERE status IN ('pending', 'processing');
CREATE INDEX IF NOT EXISTS idx_automation_outbox_escola
  ON public.automation_outbox (escola_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.automation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id uuid NOT NULL REFERENCES public.escola_configuracao(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  nome text NOT NULL,
  ativo boolean NOT NULL DEFAULT false,
  gatilho text NOT NULL,
  prioridade integer NOT NULL DEFAULT 5,
  cooldown_minutos integer NOT NULL DEFAULT 0,
  configuracao jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, codigo)
);

CREATE TABLE IF NOT EXISTS public.automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id uuid NOT NULL REFERENCES public.escola_configuracao(id) ON DELETE CASCADE,
  regra_codigo text NOT NULL,
  trigger_type text NOT NULL,
  status text NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'completed', 'partial', 'failed', 'cancelled')),
  avaliados integer NOT NULL DEFAULT 0,
  enfileirados integer NOT NULL DEFAULT 0,
  enviados integer NOT NULL DEFAULT 0,
  cancelados integer NOT NULL DEFAULT 0,
  falhas integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  last_error text
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_escola
  ON public.automation_runs (escola_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id uuid NOT NULL REFERENCES public.escola_configuracao(id) ON DELETE CASCADE,
  automation_run_id uuid REFERENCES public.automation_runs(id) ON DELETE SET NULL,
  outbox_event_id uuid REFERENCES public.automation_outbox(id) ON DELETE SET NULL,
  regra_codigo text NOT NULL,
  aluno_id uuid REFERENCES public.alunos(id) ON DELETE SET NULL,
  turma_id uuid REFERENCES public.turmas(id) ON DELETE SET NULL,
  channel text NOT NULL DEFAULT 'whatsapp'
    CHECK (channel IN ('whatsapp', 'whatsapp_group')),
  telefone text NOT NULL,
  mensagem text NOT NULL,
  data_referencia date,
  idempotency_key text NOT NULL UNIQUE,
  priority integer NOT NULL DEFAULT 5,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN (
      'planned', 'queued', 'processing', 'sent', 'delivered', 'read',
      'cancelled', 'failed', 'dead_letter', 'uncertain'
    )),
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  queued_at timestamptz,
  processing_at timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  cancelled_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  provider_message_id text,
  last_error text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_queue
  ON public.notification_deliveries (escola_id, status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_aluno
  ON public.notification_deliveries (aluno_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_deliveries_run
  ON public.notification_deliveries (automation_run_id);

ALTER TABLE public.whatsapp_bot_config
  ADD COLUMN IF NOT EXISTS auto_falta_imediata boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS falta_imediata_tolerancia_min integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS horario_silencioso_inicio time DEFAULT '20:00',
  ADD COLUMN IF NOT EXISTS horario_silencioso_fim time DEFAULT '07:00',
  ADD COLUMN IF NOT EXISTS limite_mensagens_aluno_dia integer NOT NULL DEFAULT 1;

ALTER TABLE public.automation_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Equipe visualiza regras da escola" ON public.automation_rules;
CREATE POLICY "Equipe visualiza regras da escola"
ON public.automation_rules FOR SELECT TO authenticated
USING (
  escola_id IN (
    SELECT escola_id FROM public.user_roles WHERE user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Gestao administra regras da escola" ON public.automation_rules;
CREATE POLICY "Gestao administra regras da escola"
ON public.automation_rules FOR ALL TO authenticated
USING (
  escola_id IN (
    SELECT escola_id FROM public.user_roles
    WHERE user_id = auth.uid() AND role IN ('super_admin', 'admin', 'diretor', 'coordenador')
  )
)
WITH CHECK (
  escola_id IN (
    SELECT escola_id FROM public.user_roles
    WHERE user_id = auth.uid() AND role IN ('super_admin', 'admin', 'diretor', 'coordenador')
  )
);

DROP POLICY IF EXISTS "Equipe visualiza execucoes da escola" ON public.automation_runs;
CREATE POLICY "Equipe visualiza execucoes da escola"
ON public.automation_runs FOR SELECT TO authenticated
USING (
  escola_id IN (
    SELECT escola_id FROM public.user_roles WHERE user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Equipe visualiza entregas da escola" ON public.notification_deliveries;
CREATE POLICY "Equipe visualiza entregas da escola"
ON public.notification_deliveries FOR SELECT TO authenticated
USING (
  escola_id IN (
    SELECT escola_id FROM public.user_roles WHERE user_id = auth.uid()
  )
);

-- Claim rows safely when more than one dispatcher is running.
CREATE OR REPLACE FUNCTION public.claim_automation_outbox(
  p_worker_id text,
  p_limit integer DEFAULT 50
)
RETURNS SETOF public.automation_outbox
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH selected AS (
    SELECT id
    FROM public.automation_outbox
    WHERE (
      status = 'pending'
      OR (status = 'processing' AND locked_at < now() - interval '5 minutes')
    )
      AND available_at <= now()
    ORDER BY available_at, created_at
    FOR UPDATE SKIP LOCKED
    LIMIT LEAST(GREATEST(p_limit, 1), 200)
  )
  UPDATE public.automation_outbox o
  SET status = 'processing',
      locked_at = now(),
      locked_by = p_worker_id,
      attempts = attempts + 1,
      updated_at = now()
  FROM selected
  WHERE o.id = selected.id
  RETURNING o.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_automation_outbox(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_automation_outbox(text, integer) TO service_role;

-- Attendance is offline-first. The durable event is emitted only after the
-- synchronization transaction has committed its attendance rows.
CREATE OR REPLACE FUNCTION public.emit_attendance_saved_outbox()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_key text;
BEGIN
  v_event_key :=
    'attendance-saved-' || NEW.idempotency_key || '-' ||
    COALESCE(NEW.client_timestamp::text, extract(epoch FROM now())::bigint::text);

  INSERT INTO public.automation_outbox (
    escola_id,
    event_type,
    aggregate_type,
    aggregate_id,
    event_key,
    payload
  ) VALUES (
    NEW.escola_id,
    'attendance.saved',
    'chamada',
    NEW.turma_id::text || '-' || NEW.data_chamada::text,
    v_event_key,
    jsonb_build_object(
      'idempotency_key', NEW.idempotency_key,
      'turma_id', NEW.turma_id,
      'data_chamada', NEW.data_chamada,
      'registros_count', NEW.registros_count,
      'client_timestamp', NEW.client_timestamp
    )
  )
  ON CONFLICT (event_key) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_emit_attendance_saved_outbox
  ON public.chamadas_sync_log;
CREATE TRIGGER trg_emit_attendance_saved_outbox
AFTER INSERT OR UPDATE OF client_timestamp, registros_count
ON public.chamadas_sync_log
FOR EACH ROW EXECUTE FUNCTION public.emit_attendance_saved_outbox();

COMMENT ON TABLE public.automation_outbox IS
  'Transactional outbox for durable automation events.';
COMMENT ON TABLE public.notification_deliveries IS
  'Idempotent source of truth for every outbound automation message.';
