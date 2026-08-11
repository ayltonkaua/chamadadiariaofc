export { gestorService } from './services/gestor.service';
export { buscaAtivaService } from './services/buscaAtiva.service';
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
} from './types/gestor.types';
export type {
    AlunoCasoBuscaAtiva,
    BuscaAtivaStatus,
    CasoBuscaAtiva,
    NivelRisco,
    PresencaBuscaAtiva,
    ResumoBuscaAtiva
} from './types/buscaAtiva.types';
export {
    BARREIRAS_BUSCA_ATIVA,
    STATUS_LABELS
} from './types/buscaAtiva.types';
