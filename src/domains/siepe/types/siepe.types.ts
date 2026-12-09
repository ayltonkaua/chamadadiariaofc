/**
 * Contrato TypeScript da Core SIEPE API v1 + DTOs de sincronização do Chamada Diária.
 */

export type SiepeRole = "professor" | "operador";

export interface SiepeLoginRequest {
  login: string;
  password: string;
  role: SiepeRole;
}

export interface SiepeUserView {
  role: SiepeRole;
  role_label: string;
}

export interface SiepeLoginResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: SiepeUserView;
}

export interface SiepeSessionResponse {
  expires_in: number;
  expires_at: number;
  server_time: number;
  session_key: string;
  user: SiepeUserView;
}

export interface SiepeOptionItem {
  id: string;
  nome: string;
}

export interface SiepeItemsResponse<T = SiepeOptionItem> {
  items: T[];
}

export interface BoletimAlunoListItem {
  id_aluno_matricula: string; // ID interno na turma (8 dígitos)
  matricula: string; // Matrícula do aluno no SIEPE (7 dígitos)
  nome: string;
  data_nascimento: string; // DD/MM/AAAA
  ano: string;
  curso: string;
  serie: string;
  turma: string;
  situacao: string; // Ex.: "Matriculado" | "Transferido"
}

export interface BoletimAlunosResponse {
  ano: number;
  total_encontrados: number;
  total_transferidos_ignorados: number;
  total_retornados: number;
  alunos: BoletimAlunoListItem[];
}

export interface BoletimPeriodo {
  numero: number;
  label: string;
  media: number | null;
  fj: number; // Faltas justificadas
  fnj: number; // Faltas não justificadas
}

export interface BoletimComponente {
  componente: string;
  periodos: BoletimPeriodo[];
  media_anual: number | null;
  nota_recuperacao_final: number | null;
  nota_final: number | null;
  total_fj: number;
  total_fnj: number;
}

export interface BoletimAluno {
  matricula: string; // 7 dígitos
  id_aluno_matricula: string; // 8 dígitos
  ano: number;
  nome: string;
  data_nascimento: string | null; // YYYY-MM-DD
  situacao: string;
  turma: string;
  serie: string;
  curso: string;
  novo_ensino_medio: boolean;
  periodicidade: string;
  percentual_frequencia_geral: number | null;
  resultado_final: string | null;
  observacao: string | null;
  formacao_geral_basica: BoletimComponente[];
  itinerarios_formativos: BoletimComponente[];
}

export interface BoletimErroItem {
  matricula: string;
  id_aluno_matricula: string;
  erro: string;
}

export interface BoletimLoteResponse {
  ano: number;
  total_alunos_turma: number;
  total_transferidos_ignorados: number;
  total_solicitados: number;
  total_retornados: number;
  erros: BoletimErroItem[];
  alunos: BoletimAluno[];
}

export interface BoletimConsultaRequest {
  ano: number;
  curso?: string;
  serie?: string;
  turma?: string;
  matriculas?: string[];
  ids_aluno_matricula?: string[];
  incluir_transferidos?: boolean;
  incluir_itinerarios?: boolean;
}

export type AsyncJobStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export interface AsyncJobProgress {
  done: number;
  total: number;
  current_label: string;
}

export interface AsyncJobView<TResult = unknown> {
  job_id: string;
  kind: string;
  status: AsyncJobStatus;
  created_at: number;
  updated_at: number;
  progress: AsyncJobProgress;
  result?: TResult;
  error?: {
    code: string;
    message: string;
  };
}

export interface SiepeSessionState {
  token: string;
  expiresAt: number;
  roleLabel: string;
  supabaseAccessToken?: string;
}

export interface TurmaSiepeParaImportar {
  cursoId: string;
  cursoNome: string;
  serieId: string;
  serieNome: string;
  turmaId: string;
  turmaNome: string;
  turno: "Manhã" | "Tarde" | "Noite" | "Integral";
  numeroSala: string;
  /** ID da turma já existente no Chamada Diária para vincular (null/undefined = criar nova) */
  destinoTurmaLocalId?: string | null;
  alunos: BoletimAlunoListItem[];
}

export interface ConflitoTurmaSiepeItem {
  nome: string;
  matricula: string;
  turmaAtualNome: string;
  turmaDestinoNome?: string;
}

export interface ImportTurmasSiepeResult {
  turmasCriadas: number;
  turmasAtualizadas: number;
  alunosInseridos: number;
  alunosAtualizados: number;
  alunosIgnorados: number;
  conflitosTurma?: ConflitoTurmaSiepeItem[];
  erros: string[];
}

export interface ImportBoletimSiepeResult {
  alunosProcessados: number;
  alunosNaoEncontrados: string[];
  disciplinasCriadas: string[];
  notasSalvas: number;
  conflitosTurma?: ConflitoTurmaSiepeItem[];
  erros: string[];
}

// --- Fase 4: Gestão / Secretaria (Ranking, Mapa, Justificativas, Histórico PDF) ---

export interface SiepeGestaoOptionItem {
  id?: string;
  value?: string;
  nome?: string;
  label?: string;
  semestres?: Array<{ id?: string; value?: string; nome?: string; label?: string }>;
}

export interface SiepeGestaoAlunoItem {
  id?: string;
  id_aluno_matricula?: string;
  matricula?: string;
  nome?: string;
  situacao?: string;
  [key: string]: unknown;
}

export interface SiepeRankingItem {
  id?: string;
  id_aluno_matricula?: string;
  matricula?: string;
  nome?: string;
  aluno?: string;
  faltas?: number;
  total_faltas?: number;
  faltas_nao_justificadas?: number;
  faltas_justificadas?: number;
  percentual_frequencia?: number | null;
  situacao?: string;
  [key: string]: unknown;
}

export interface SiepeMapaResumo {
  percentual_frequencia: number | null;
  dias_com_falta: number;
  aulas_justificadas: number;
  aulas_nao_justificadas: number;
  aulas_faltadas: number;
  divergencia_diario_periodos?: boolean | number | string | null;
}

export interface SiepeMapaTrimestre {
  numero: number;
  descricao: string;
  justificadas: number;
  nao_justificadas: number;
  total: number;
}

export interface SiepeMapaMes {
  mes: number;
  nome: string;
  dias_com_falta: number;
  justificadas: number;
  nao_justificadas: number;
  total: number;
  percentual_frequencia: number | null;
}

export interface SiepeMapaDia {
  data: string; // YYYY-MM-DD
  justificadas: number;
  nao_justificadas: number;
  total: number;
}

export interface SiepeMapaData {
  resumo?: SiepeMapaResumo;
  trimestres?: SiepeMapaTrimestre[];
  faltas_por_mes?: SiepeMapaMes[];
  faltas_por_dia?: SiepeMapaDia[];
  [key: string]: unknown;
}

export interface SiepeMapaResponse {
  data: SiepeMapaData;
}

export type RiscoSiepeNivel =
  | "critico"
  | "alerta_frequencia"
  | "alerta_pedagogico"
  | "regular"
  | "sem_dados";

export interface DisciplinaMediaResumo {
  disciplina: string;
  media: number;
}

export interface RiscoSiepeResultado {
  nivel: RiscoSiepeNivel;
  label: string;
  descricao: string;
  score: number;
  motivos: string[];
  disciplinasAbaixoMedia: DisciplinaMediaResumo[];
}

export interface AtestadoLocalResumo {
  id: string;
  data_inicio: string;
  data_fim: string;
  descricao: string;
  status: string;
}

export interface ConciliacaoAtestadoItem {
  data: string; // YYYY-MM-DD
  aulasNaoJustificadas: number;
  aulasJustificadas: number;
  atestadoId: string;
  atestadoInicio: string;
  atestadoFim: string;
  atestadoDescricao: string;
}

export interface TurmaRankingSiepe {
  id: string;
  nome: string;
  siepeTurmaId: string | null;
  siepeUltimaSync: string | null;
  desatualizadaMais7Dias: boolean;
  totalAlunos: number;
  alunosComFreqSiepe: number;
  alunosComMapaCache: number;
  mediaFrequenciaSiepe: number | null;
  mediaFrequenciaLocal30d: number | null;
  divergenciaPercentual: number | null;
  alunosCriticos: number;
  alunosAlertaFreq: number;
  alunosAlertaPedagogico: number;
  matriculas: string[];
}

export interface AlunoIntervencaoPrioritaria {
  id: string;
  nome: string;
  matricula: string;
  turmaId: string;
  turmaNome: string;
  siepeIdAlunoMatricula: string | null;
  frequenciaSiepe: number | null;
  temBoletim: boolean;
  fnj: number;
  fj: number;
  risco: RiscoSiepeResultado;
}

export interface PendenciaAtestadoEscolaItem extends ConciliacaoAtestadoItem {
  alunoId: string;
  alunoNome: string;
  turmaId: string;
  turmaNome: string;
}

export interface PainelSiepeEscolaData {
  kpis: {
    riscoLdb: number; // < 75%
    riscoPeDeMeia: number; // < 80%
    alertaPedagogico: number; // >= 3 disciplinas < 6.0
    totalCriticos: number;
    turmasSincronizadas: number;
    turmasTotal: number;
    turmasDesatualizadas7d: number;
    ultimaSyncGeral: string | null;
    atestadosPendentesSiepe: number;
  };
  rankingTurmas: TurmaRankingSiepe[];
  listaPrioritaria: AlunoIntervencaoPrioritaria[];
  atestadosPendentes: PendenciaAtestadoEscolaItem[];
}

export interface SiepeJustificativaMotivo {
  id: string;
  nome?: string;
  label?: string;
  descricao?: string;
}

export interface SiepeJustificativaContextoResponse {
  success: boolean;
  data: {
    aluno: Record<string, unknown>;
    nascimento: string | null;
    motivos: SiepeJustificativaMotivo[];
    permissoes: Record<string, unknown>;
    consultado_em?: string;
  };
}

export interface SiepeJustificativaPreviewRequest {
  student_id: string;
  ano: number;
  curso_value: string;
  serie_id: string;
  turma_value: string;
  semestre?: string | null;
  data_inicio: string; // YYYY-MM-DD
  data_fim: string; // YYYY-MM-DD
  motivo_id: string;
  atividade_compensatoria?: boolean;
  observacao?: string;
}

export interface SiepeJustificativaPreviewResponse {
  success: boolean;
  data: {
    preview_token: string;
    resumo?: Record<string, unknown>;
    avisos?: string[];
    [key: string]: unknown;
  };
}

export interface HistoricoTurmaPdfRequest {
  ano: number;
  curso_id: string;
  serie_id: string;
  turma_id: string;
  curso_label?: string;
  serie_label?: string;
  turma_label?: string;
  somente_matriculados?: boolean;
}

export interface HistoricoTurmaPdfResult {
  filename: string;
  size_bytes: number;
  download_url: string;
  resumo: Record<string, unknown>;
}

export interface HistoricoTurmaPdfDownload {
  filename: string;
  content_type: string;
  content_base64: string;
  size_bytes: number;
}
