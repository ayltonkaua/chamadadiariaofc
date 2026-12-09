/**
 * Domains Module
 * 
 * Central export for all domain services and types.
 */

// Re-export logger from core for convenience
export { logger } from '@/core';

// Alunos
export { alunoService } from './alunos';
export { batchImportAlunos, checkDuplicateMatriculas } from './alunos';
export { perfilAlunoService } from './alunos';
export type { Aluno, AlunoInsert, AlunoUpdate, AlunoResumo, AlunoComTurma } from './alunos';
export type {
    PerfilAluno,
    IndicadoresAluno,
    HistoricoPresenca,
    NotaAluno,
    NotasPorDisciplina,
    TransferenciaAluno,
    ObservacaoAluno,
    ContatoBuscaAtiva,
    PerfilCompletoAluno
} from './alunos';

// Turmas
export { turmaService } from './turmas';
export type { Turma, TurmaInsert, TurmaUpdate, TurmaResumo, TurmaComContagem, TurnoType } from './turmas';

// Chamada / Presenca
export { presencaService } from './chamada';
export type {
    Presenca,
    PresencaInsert,
    StatusPresenca,
    RegistroPresenca,
    ChamadaPayload,
    HistoricoChamada
} from './chamada';

// Escola
export { escolaService } from './escola';
export type { EscolaConfig, EscolaConfigUpdate, EscolaTema } from './escola';

// Alertas
export { alertasService } from './alertas';
export type { AlertaFrequencia, AlertaGerado } from './alertas';

// Beneficios
export { beneficiosService } from './beneficios';
export type { ProgramaSocial, BeneficioRegistro, DadosPagamento } from './beneficios';

// Atestados
export { atestadosService } from './atestados';
export type {
    Atestado,
    AtestadoStatus,
    AtestadoInsert,
    AtestadoFilter,
    AtestadoPaginatedResult
} from './atestados';

// Observacoes
export { observacoesService } from './observacoes';
export type { Observacao } from './observacoes';

// Gestor (Admin Dashboard)
export { buscaAtivaService, gestorService } from './gestor';
export type {
    KpiData,
    KpiAdminData,
    TurmaComparisonData,
    AlunoRiscoData,
    AlunoFaltasConsecutivasData,
    UltimaObservacaoData,
    TurmaMetadata,
    PresencaRecente,
    DashboardGestorData,
    UltimaPresenca,
    FrequenciaDisciplinaData,
    FaltasDiaSemanaData
} from './gestor';
export type {
    AlunoCasoBuscaAtiva,
    BuscaAtivaStatus,
    CasoBuscaAtiva,
    NivelRisco,
    PresencaBuscaAtiva,
    ResumoBuscaAtiva
} from './gestor';
export {
    BARREIRAS_BUSCA_ATIVA,
    STATUS_LABELS
} from './gestor';

// Acesso (User Access Management)
export { acessoService, generateTempPassword } from './acesso';
export type { MembroEquipe, AlunoAcesso, ConviteAcesso } from './acesso';

// Atrasos (Tardy Records)
export { atrasosService } from './atrasos';
export type { RegistroAtraso, RegistroAtrasoInsert, RegistroAtrasoFormatado } from './atrasos';

// Programas Sociais (Social Programs)
export { programasService } from './programas';
export type { ProgramaSocialRow, ProgramaRegistro, MappingColumns } from './programas';

// Ano Letivo (Academic Year Management)
export { anoLetivoService } from './anoLetivo';
export type {
    AnoLetivo,
    AnoLetivoInsert,
    AnoLetivoUpdate,
    AnoLetivoStatus,
    AnoLetivoComStats,
    MigracaoResult
} from './anoLetivo';

// WhatsApp Bot
export { whatsappBotService } from './whatsappBot';
export type {
    WhatsAppBotConfig,
    WhatsAppLog,
    BotStatus,
    QRCodeResponse,
    SendManualPayload,
    SendAlertPayload,
    SendToGroupPayload,
    SendResult,
} from './whatsappBot';


// SIEPE Integration
export {
    siepeClient,
    SiepeApiError,
    sincronizarTurmasSiepe,
    sincronizarBoletimTurmaSiepe,
    parseDataNascimentoSiepe,
    calcularMediasPorDisciplina,
    classificarRiscoSiepe,
    conciliarAtestadosComMapa,
    carregarPainelSiepeEscola,
} from './siepe';
export type {
    SiepeRole,
    SiepeOptionItem,
    SiepeSessionState,
    BoletimAlunoListItem,
    BoletimAlunosResponse,
    BoletimAluno,
    BoletimLoteResponse,
    AsyncJobProgress,
    TurmaSiepeParaImportar,
    ImportTurmasSiepeResult,
    ImportBoletimSiepeResult,
    DisciplinaMediaResumo,
    RiscoSiepeNivel,
    RiscoSiepeResultado,
    PainelSiepeEscolaData,
} from './siepe';


// Auditoria
export {
    auditoriaService,
    registrarAuditoria,
    listarAuditoria,
} from './auditoria';
export type {
    AuditLogItem,
    AuditLogType,
    RegistrarAuditoriaInput,
} from './auditoria';
