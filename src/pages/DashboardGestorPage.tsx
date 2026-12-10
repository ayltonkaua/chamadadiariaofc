import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  Clock3,
  FileText,
  Filter,
  Loader2,
  MessageSquareQuote,
  RefreshCw,
  School,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DesempenhoAcademicoChart } from '@/components/dashboard/DesempenhoAcademicoChart';
import { ExportButton } from '@/components/dashboard/ExportButton';
import { FrequenciaPorDisciplinaChart } from '@/components/dashboard/FrequenciaPorDisciplinaChart';
import { GerenciarAvisosModal } from '@/components/portal/GerenciarAvisosModal';
import { GerenciarEstagiosModal } from '@/components/portal/GerenciarEstagiosModal';
import { useAuth } from '@/contexts/AuthContext';
import { useEscolaConfig } from '@/contexts/EscolaConfigContext';
import { useDashboardGestor } from '@/hooks';
import { cn } from '@/lib/utils';

type Tone = 'indigo' | 'emerald' | 'amber' | 'rose';

const SummaryCard = ({
  title,
  value,
  icon: Icon,
  description,
  status,
  tone = 'indigo',
  loading,
}: {
  title: string;
  value: string | number;
  icon: React.ElementType;
  description: string;
  status?: string;
  tone?: Tone;
  loading: boolean;
}) => {
  if (loading) return <Skeleton className="h-32 w-full rounded-xl" />;

  const tones: Record<Tone, string> = {
    indigo: 'bg-primary-soft text-on-primary-soft',
    emerald: 'bg-success-container text-on-success-container',
    amber: 'bg-warning-container text-on-warning-container',
    rose: 'bg-error-container text-on-error-container',
  };

  return (
    <Card className="border-outline-variant/70 bg-surface-container-lowest shadow-none">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div>
          <CardTitle className="font-label text-label-md text-on-surface-variant">{title}</CardTitle>
          {status && <p className="mt-1 font-label text-label-sm text-outline">{status}</p>}
        </div>
        <div className={cn('flex h-10 w-10 items-center justify-center rounded-lg', tones[tone])}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="font-headline text-headline-lg tabular-nums tracking-tight text-on-surface">{value}</div>
        <p className="mt-1.5 font-body text-label-md leading-relaxed text-on-surface-variant">{description}</p>
      </CardContent>
    </Card>
  );
};

const EmptyChart = ({ message }: { message: string }) => (
  <div className="flex h-[260px] items-center justify-center rounded-xl border border-dashed border-outline-variant bg-surface-container-low px-6 text-center font-body text-body-md text-on-surface-variant">
    {message}
  </div>
);

export default function DashboardGestorPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { config } = useEscolaConfig();
  const corPrimaria = config?.cor_primaria || '#004687';

  const {
    kpis,
    kpisAdmin,
    ultimasObservacoes,
    filteredTurmaData,
    filteredAlunosRisco,
    filteredAlunosConsecutivos,
    chartAusenciasSemana,
    frequenciaDisciplina,
    buscaAtivaResumo,
    turmasDisponiveis,
    filtroTurno,
    setFiltroTurno,
    turmasSelecionadas,
    setTurmasSelecionadas,
    filtroAnoLetivoId,
    setFiltroAnoLetivoId,
    anosLetivosDisponiveis,
    activeTurmaIds,
    hasActiveClassFilter,
    loading,
    statusMsg,
    error,
    lastUpdated,
    refresh,
  } = useDashboardGestor();

  const toggleTurma = (turmaId: string) => {
    setTurmasSelecionadas(
      turmasSelecionadas.includes(turmaId)
        ? turmasSelecionadas.filter(id => id !== turmaId)
        : [...turmasSelecionadas, turmaId],
    );
  };

  const formatPercent = (value?: number | null) =>
    typeof value === 'number' ? `${value.toFixed(1)}%` : '—';

  const formatNumber = (value?: number | null) =>
    typeof value === 'number' ? new Intl.NumberFormat('pt-BR').format(value) : '—';

  const totalPendencias =
    (kpisAdmin?.atestados_pendentes || 0) + (kpisAdmin?.justificativas_a_rever || 0);

  const percentualRisco = kpis?.total_alunos
    ? (filteredAlunosRisco.length / kpis.total_alunos) * 100
    : null;

  const alunosSemContato = filteredAlunosRisco.filter(
    aluno => !buscaAtivaResumo.get(aluno.aluno_id)?.contatado,
  ).length;

  const priorityData = useMemo(() => {
    const rows = new Map<
      string,
      {
        alunoId: string;
        nome: string;
        turma: string;
        faltas?: number;
        consecutivas?: number;
        prioridade: 'Crítica' | 'Alta';
      }
    >();

    filteredAlunosRisco.forEach(aluno => {
      rows.set(aluno.aluno_id, {
        alunoId: aluno.aluno_id,
        nome: aluno.aluno_nome,
        turma: aluno.turma_nome,
        faltas: aluno.total_faltas,
        prioridade: 'Crítica',
      });
    });

    filteredAlunosConsecutivos.forEach(aluno => {
      const existing = rows.get(aluno.aluno_id);
      rows.set(aluno.aluno_id, {
        alunoId: aluno.aluno_id,
        nome: aluno.aluno_nome,
        turma: aluno.turma_nome,
        faltas: existing?.faltas,
        consecutivas: aluno.contagem_faltas_consecutivas,
        prioridade: existing ? 'Crítica' : 'Alta',
      });
    });

    return [...rows.values()].sort((a, b) => {
      if (a.prioridade !== b.prioridade) return a.prioridade === 'Crítica' ? -1 : 1;
      return (b.faltas || b.consecutivas || 0) - (a.faltas || a.consecutivas || 0);
    });
  }, [filteredAlunosConsecutivos, filteredAlunosRisco]);

  const priorityRows = priorityData.slice(0, 10);

  const turmaRanking = useMemo(
    () => [...filteredTurmaData].sort((a, b) => a.taxa_presenca - b.taxa_presenca),
    [filteredTurmaData],
  );

  const health = useMemo(() => {
    const presenca = kpis?.taxa_presenca_geral;
    const semChamada = kpisAdmin?.turmas_sem_chamada || 0;

    if (!kpis || !kpisAdmin) {
      return {
        label: 'Dados insuficientes',
        description: 'Atualize o painel antes de avaliar a saúde da operação.',
        className: 'border-slate-200 bg-slate-100 text-slate-950',
        iconClass: 'bg-white text-slate-600',
        Icon: Activity,
      };
    }

    const critical =
      semChamada >= 3 ||
      filteredAlunosRisco.length >= 10 ||
      (typeof presenca === 'number' && presenca < 75);
    const attention =
      semChamada > 0 ||
      totalPendencias > 0 ||
      filteredAlunosRisco.length > 0 ||
      (typeof presenca === 'number' && presenca < 85);

    if (critical) {
      return {
        label: 'Operação crítica',
        description: 'Existem indicadores que exigem decisão imediata da gestão.',
        className: 'border-rose-200 bg-rose-50 text-rose-950',
        iconClass: 'bg-rose-100 text-rose-700',
        Icon: AlertTriangle,
      };
    }
    if (attention) {
      return {
        label: 'Operação em atenção',
        description: 'Há pendências que devem ser tratadas ainda hoje.',
        className: 'border-amber-200 bg-amber-50 text-amber-950',
        iconClass: 'bg-amber-100 text-amber-700',
        Icon: Clock3,
      };
    }
    return {
      label: 'Operação saudável',
      description: 'Nenhuma exceção crítica foi identificada no escopo atual.',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-950',
      iconClass: 'bg-emerald-100 text-emerald-700',
      Icon: CheckCircle2,
    };
  }, [
    filteredAlunosRisco.length,
    kpis,
    kpisAdmin,
    totalPendencias,
  ]);

  if (loading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-surface">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="font-body text-body-md text-on-surface-variant" aria-live="polite">
          {statusMsg}
        </p>
      </div>
    );
  }

  return (
    <main className="min-h-0 flex-1">
      <div className="app-page">
        <header className="app-page-header">
          <div>
            <p className="mb-1 font-label text-label-sm uppercase tracking-[0.14em] text-primary-container">
              Painel do gestor
            </p>
            <h1 className="font-headline text-display-md-mobile text-on-surface sm:text-headline-lg">
              Visão executiva
            </h1>
            <p className="mt-1 font-body text-body-md text-on-surface-variant">
              Saúde pedagógica e prioridades operacionais da escola.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {lastUpdated && (
              <span className="mr-1 font-mono text-label-md text-on-surface-variant tabular-nums">
                Atualizado às {format(lastUpdated, 'HH:mm')}
              </span>
            )}
            <ExportButton
              escolaId={user?.escola_id || ''}
              anoLetivoId={filtroAnoLetivoId}
              nomeEscola={config?.nome || 'Escola'}
              anoLetivo={anosLetivosDisponiveis.find(a => a.id === filtroAnoLetivoId)?.nome || ''}
              kpis={kpis}
              kpisAdmin={kpisAdmin}
              turmasData={filteredTurmaData}
              alunosRisco={filteredAlunosRisco}
              alunosConsecutivos={filteredAlunosConsecutivos}
              disabled={loading}
            />
            <Button
              variant="outline"
              size="icon"
              className="h-10 w-10 bg-white"
              onClick={refresh}
              aria-label="Atualizar dados do painel"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </header>

        {error && (
          <div
            className="flex flex-col justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 sm:flex-row sm:items-center"
            role="alert"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
            <Button variant="outline" size="sm" className="border-rose-200 bg-white" onClick={refresh}>
              Tentar novamente
            </Button>
          </div>
        )}

        <section className={cn('rounded-2xl border p-5', health.className)} aria-label="Saúde da operação">
          <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
            <div className="flex items-start gap-4">
              <div className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl', health.iconClass)}>
                <health.Icon className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-bold">{health.label}</h2>
                <p className="mt-1 text-sm opacity-80">{health.description}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
              <span>
                <strong className="text-lg tabular-nums">{formatNumber(kpisAdmin?.faltas_hoje)}</strong>{' '}
                faltas hoje
              </span>
              <span>
                <strong className="text-lg tabular-nums">
                  {kpis ? formatNumber(alunosSemContato) : '—'}
                </strong>{' '}
                alunos sem contato
              </span>
              <span>
                <strong className="text-lg tabular-nums">
                  {kpisAdmin ? formatNumber(totalPendencias) : '—'}
                </strong>{' '}
                pendências
              </span>
              <Button
                variant="outline"
                size="sm"
                className="border-current bg-white/70"
                onClick={() =>
                  document.getElementById('fila-prioridades')?.scrollIntoView({ behavior: 'smooth' })
                }
              >
                Ver prioridades <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-none">
          <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Filter className="h-4 w-4 text-indigo-600" /> Escopo da análise
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">
                O ano letivo atualiza todo o painel. Turno e turma segmentam rankings, desempenho e
                a fila de prioridades; os KPIs institucionais permanecem globais.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
              <label className="space-y-1 text-xs font-medium text-slate-600">
                <span>Ano letivo</span>
                <Select value={filtroAnoLetivoId} onValueChange={setFiltroAnoLetivoId}>
                  <SelectTrigger className="h-10 w-full bg-white sm:w-44">
                    <Calendar className="mr-2 h-4 w-4 text-slate-500" />
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {anosLetivosDisponiveis.map(ano => (
                      <SelectItem key={ano.id} value={ano.id}>
                        {ano.nome} ({ano.ano})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-600">
                <span>Turno</span>
                <Select value={filtroTurno} onValueChange={setFiltroTurno}>
                  <SelectTrigger className="h-10 w-full bg-white sm:w-40">
                    <SelectValue placeholder="Turno" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os turnos</SelectItem>
                    <SelectItem value="Manhã">Manhã</SelectItem>
                    <SelectItem value="Tarde">Tarde</SelectItem>
                    <SelectItem value="Noite">Noite</SelectItem>
                    <SelectItem value="Integral">Integral</SelectItem>
                  </SelectContent>
                </Select>
              </label>

              <div className="space-y-1 text-xs font-medium text-slate-600">
                <span className="block">Turmas</span>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      className="h-10 w-full justify-between bg-white font-normal sm:w-[210px]"
                    >
                      {turmasSelecionadas.length > 0
                        ? `${turmasSelecionadas.length} selecionada(s)`
                        : 'Todas as turmas'}
                      <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[240px] p-0">
                    <Command>
                      <CommandInput placeholder="Buscar turma..." />
                      <CommandList>
                        <CommandEmpty>Nenhuma turma encontrada.</CommandEmpty>
                        <CommandGroup>
                          {turmasDisponiveis.map(turma => (
                            <CommandItem
                              key={turma.id}
                              value={turma.nome}
                              onSelect={() => toggleTurma(turma.id)}
                            >
                              <Check
                                className={cn(
                                  'mr-2 h-4 w-4',
                                  turmasSelecionadas.includes(turma.id) ? 'opacity-100' : 'opacity-0',
                                )}
                              />
                              {turma.nome}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              {hasActiveClassFilter && (
                <Button
                  variant="ghost"
                  className="h-10 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  onClick={() => {
                    setTurmasSelecionadas([]);
                    setFiltroTurno('todos');
                  }}
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-col justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Activity className="h-4 w-4" />
              {hasActiveClassFilter
                ? `${activeTurmaIds.length} turma(s) no escopo atual`
                : 'Visão institucional: todas as turmas'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs font-medium text-slate-500">Administração:</span>
              <GerenciarAvisosModal />
              <GerenciarEstagiosModal />
            </div>
          </div>

          {hasActiveClassFilter && activeTurmaIds.length === 0 && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Nenhuma turma corresponde aos filtros selecionados. Ajuste o turno ou limpe os filtros.
            </div>
          )}
        </section>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores principais">
          <SummaryCard
            title="Presença geral"
            value={formatPercent(kpis?.taxa_presenca_geral)}
            icon={TrendingUp}
            status="Meta mínima: 75%"
            description={`${formatNumber(kpis?.total_alunos)} alunos ativos no ano letivo`}
            tone={
              typeof kpis?.taxa_presenca_geral !== 'number'
                ? 'indigo'
                : kpis.taxa_presenca_geral < 75
                  ? 'rose'
                  : kpis.taxa_presenca_geral < 85
                    ? 'amber'
                    : 'emerald'
            }
            loading={loading}
          />
          <SummaryCard
            title="Alunos em risco"
            value={formatNumber(filteredAlunosRisco.length)}
            icon={ShieldAlert}
            status={percentualRisco === null ? 'Sem base comparativa' : `${formatPercent(percentualRisco)} dos alunos`}
            description={`${alunosSemContato} ainda sem registro de contato`}
            tone={filteredAlunosRisco.length > 0 ? 'rose' : 'emerald'}
            loading={loading}
          />
          <SummaryCard
            title="Turmas sem chamada"
            value={formatNumber(kpisAdmin?.turmas_sem_chamada)}
            icon={School}
            status="Cobertura operacional de hoje"
            description={`${formatNumber(kpisAdmin?.faltas_hoje)} faltas registradas hoje`}
            tone={(kpisAdmin?.turmas_sem_chamada || 0) > 0 ? 'amber' : 'emerald'}
            loading={loading}
          />
          <SummaryCard
            title="Pendências para revisão"
            value={kpisAdmin ? formatNumber(totalPendencias) : '—'}
            icon={FileText}
            status="Backlog aguardando validação"
            description={`${formatNumber(kpisAdmin?.atestados_pendentes)} atestados · ${formatNumber(kpisAdmin?.justificativas_a_rever)} justificativas`}
            tone={totalPendencias > 0 ? 'amber' : 'emerald'}
            loading={loading}
          />
        </section>

        <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card className="border-slate-200 shadow-none">
            <CardHeader>
              <CardTitle className="text-lg">Frequência por turma</CardTitle>
              <CardDescription>
                Menores resultados primeiro. A linha pontilhada representa a meta mínima de 75%.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {turmaRanking.length > 0 ? (
                <div className="w-full" style={{ height: Math.max(300, turmaRanking.length * 42) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={turmaRanking}
                      layout="vertical"
                      margin={{ top: 4, right: 54, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        domain={[0, 100]}
                        tickFormatter={value => `${value}%`}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="turma_nome"
                        width={96}
                        tick={{ fontSize: 12, fill: '#475569' }}
                      />
                      <Tooltip
                        formatter={(value: number) => [`${value.toFixed(1)}%`, 'Presença']}
                        cursor={{ fill: '#f8fafc' }}
                      />
                      <ReferenceLine
                        x={75}
                        stroke="#f59e0b"
                        strokeDasharray="5 5"
                        label={{ value: 'Meta', fill: '#b45309', fontSize: 11, position: 'insideTopRight' }}
                      />
                      <Bar dataKey="taxa_presenca" radius={[0, 5, 5, 0]} barSize={20}>
                        {turmaRanking.map(turma => (
                          <Cell
                            key={turma.turma_id || turma.turma_nome}
                            fill={
                              turma.taxa_presenca < 75
                                ? '#e11d48'
                                : turma.taxa_presenca < 85
                                  ? '#f59e0b'
                                  : corPrimaria
                            }
                          />
                        ))}
                        <LabelList
                          dataKey="taxa_presenca"
                          position="right"
                          formatter={(value: number) => `${value.toFixed(1)}%`}
                          className="fill-slate-600 text-[11px]"
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyChart message="Não há dados de frequência para o escopo selecionado." />
              )}
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-none">
            <CardHeader>
              <CardTitle className="text-lg">Faltas por dia da semana</CardTitle>
              <CardDescription>
                Percentual institucional nos últimos 15 dias; filtros de turno e turma não se aplicam.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {chartAusenciasSemana.length > 0 ? (
                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartAusenciasSemana} margin={{ top: 20, right: 20, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="dia_semana_nome" tick={{ fontSize: 12, fill: '#64748b' }} />
                      <YAxis
                        tickFormatter={value => `${value}%`}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                      />
                      <Tooltip
                        formatter={(value: number) => [`${value.toFixed(1)}%`, 'Faltas']}
                        cursor={{ fill: '#f8fafc' }}
                      />
                      <Bar dataKey="percentual_faltas" fill="#e11d48" radius={[5, 5, 0, 0]} barSize={36}>
                        <LabelList
                          dataKey="percentual_faltas"
                          position="top"
                          formatter={(value: number) => `${value.toFixed(1)}%`}
                          className="fill-slate-600 text-[11px]"
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyChart message="Ainda não há dados suficientes para comparar os dias da semana." />
              )}
            </CardContent>
          </Card>
        </section>

        {(config?.tipo_chamada === 'disciplina' || !config?.tipo_chamada) && (
          <FrequenciaPorDisciplinaChart data={frequenciaDisciplina} />
        )}

        <DesempenhoAcademicoChart
          turmasIds={activeTurmaIds}
          hasActiveFilter={hasActiveClassFilter}
        />

        <section className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
          <Card id="fila-prioridades" className="border-slate-200 shadow-none xl:col-span-2">
            <CardHeader className="border-b border-slate-100">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <ShieldAlert className="h-5 w-5 text-rose-600" />
                    Fila de prioridades
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Alunos ordenados por gravidade e situação do contato de Busca Ativa.
                  </CardDescription>
                </div>
                <Badge variant="outline" className="w-fit bg-slate-50 text-slate-700">
                  {priorityData.length} aluno(s)
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {priorityRows.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-slate-50/80">
                        <TableHead>Prioridade</TableHead>
                        <TableHead>Aluno</TableHead>
                        <TableHead>Indicador</TableHead>
                        <TableHead>Busca Ativa</TableHead>
                        <TableHead className="text-right">Ação</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {priorityRows.map(aluno => {
                        const resumo = buscaAtivaResumo.get(aluno.alunoId);
                        return (
                          <TableRow key={aluno.alunoId}>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={
                                  aluno.prioridade === 'Crítica'
                                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                                    : 'border-amber-200 bg-amber-50 text-amber-700'
                                }
                              >
                                {aluno.prioridade}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <p className="font-semibold text-slate-900">{aluno.nome}</p>
                              <p className="text-xs text-slate-500">{aluno.turma}</p>
                            </TableCell>
                            <TableCell className="text-sm text-slate-700">
                              <div className="space-y-1">
                                {typeof aluno.faltas === 'number' && <p>{aluno.faltas} faltas no período</p>}
                                {typeof aluno.consecutivas === 'number' && (
                                  <p>{aluno.consecutivas} faltas consecutivas</p>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              {resumo?.contatado ? (
                                <div>
                                  <Badge
                                    variant="outline"
                                    className="border-emerald-200 bg-emerald-50 text-emerald-700"
                                  >
                                    Em acompanhamento
                                  </Badge>
                                  {resumo.ultimoContato && (
                                    <p className="mt-1 text-xs text-slate-500">
                                      Último em {format(parseISO(resumo.ultimoContato), 'dd/MM/yyyy')}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="border-rose-200 bg-rose-50 text-rose-700"
                                >
                                  Sem contato
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => navigate('/busca-ativa')}
                                aria-label={`Abrir Busca Ativa de ${aluno.nome}`}
                              >
                                Tratar <ArrowRight className="ml-2 h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="flex min-h-52 flex-col items-center justify-center px-6 text-center">
                  <CheckCircle2 className="mb-3 h-9 w-9 text-emerald-500" />
                  <p className="font-semibold text-slate-800">Nenhuma prioridade no escopo atual</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Não há alertas críticos de frequência para tratar.
                  </p>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-4 py-3">
                <span className="text-xs text-slate-500">
                  {priorityData.length > 10
                    ? `Exibindo as 10 prioridades mais urgentes de ${priorityData.length}.`
                    : 'Prioridades consolidadas, sem alunos duplicados.'}
                </span>
                <Button variant="outline" size="sm" className="bg-white" onClick={() => navigate('/busca-ativa')}>
                  Abrir Busca Ativa <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-none">
            <CardHeader className="border-b border-slate-100">
              <CardTitle className="flex items-center gap-2 text-lg">
                <MessageSquareQuote className="h-5 w-5 text-indigo-600" />
                Radar pedagógico
              </CardTitle>
              <CardDescription>Observações recentes que merecem contexto da gestão.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ScrollArea className="h-[520px]">
                <ul className="space-y-3 p-4">
                  {ultimasObservacoes.length > 0 ? (
                    ultimasObservacoes.map((obs, index) => (
                      <li key={`${obs.aluno_nome}-${index}`} className="rounded-xl border border-slate-200 p-4">
                        <div className="mb-2 flex items-start justify-between gap-3">
                          <span className="text-sm font-semibold text-slate-800">{obs.titulo}</span>
                          {(obs.data_criacao || obs.created_at) && (
                            <span className="shrink-0 text-xs text-slate-400">
                              {format(parseISO(obs.data_criacao || obs.created_at || ''), 'dd/MM', {
                                locale: ptBR,
                              })}
                            </span>
                          )}
                        </div>
                        <p className="text-sm leading-relaxed text-slate-600">{obs.descricao}</p>
                        <span className="mt-3 inline-flex rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                          {obs.aluno_nome}
                        </span>
                      </li>
                    ))
                  ) : (
                    <li className="py-16 text-center text-sm text-slate-500">
                      Nenhuma observação recente.
                    </li>
                  )}
                </ul>
              </ScrollArea>
            </CardContent>
          </Card>
        </section>

        {/* Atalho para a Central SIEPE (rota dedicada para carregamento rápido) */}
        <Card className="border-indigo-200 bg-indigo-50/50 shadow-none">
          <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4">
            <div>
              <p className="text-sm font-semibold text-indigo-950">
                Central Analítica SIEPE × Chamada Diária
              </p>
              <p className="text-xs text-indigo-900/75">
                Acesse o painel dedicado para acompanhar frequência oficial SIEPE, boletins, conciliação de atestados e sincronizações.
              </p>
            </div>
            <Button
              size="sm"
              className="bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
              onClick={() => navigate('/gestor/siepe')}
            >
              Abrir Central SIEPE <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
