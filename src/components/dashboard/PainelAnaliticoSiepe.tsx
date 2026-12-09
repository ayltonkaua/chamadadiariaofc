import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  AlertTriangle,
  BookOpen,
  BookOpenCheck,
  Clock,
  ExternalLink,
  FileCheck2,
  FileDown,
  LogOut,
  Map as MapIcon,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  buscaAtivaService,
  carregarPainelSiepeEscola,
  type AlunoIntervencaoPrioritaria,
  type TurmaRankingSiepe,
} from "@/domains";
import { SiepeRiscoBadge } from "@/components/siepe/SiepeRiscoBadge";
import { SiepeImportBoletimModal } from "@/components/siepe/SiepeImportBoletimModal";
import { SiepeHistoricoPdfModal } from "@/components/siepe/SiepeHistoricoPdfModal";
import { SiepeMapaAlunoModal } from "@/components/siepe/SiepeMapaAlunoModal";
import {
  SiepeJustificativaModal,
  type AtestadoParaSiepe,
} from "@/components/siepe/SiepeJustificativaModal";
import { useSiepeSession } from "@/hooks/useSiepeSession";
import { cn } from "@/lib/utils";

type FiltroKpi = "todos" | "ldb" | "pedemeia" | "pedagogico";

const PAGE_SIZE = 10;

export function PainelAnaliticoSiepe() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { isConnected: siepeConectado, logout: siepeLogout } =
    useSiepeSession("operador");

  const [filtroKpi, setFiltroKpi] = useState<FiltroKpi>("todos");
  const [filtroTurmaId, setFiltroTurmaId] = useState<string>("todas");
  const [buscaAluno, setBuscaAluno] = useState("");
  const [page, setPage] = useState(1);
  const [openingBuscaId, setOpeningBuscaId] = useState<string | null>(null);

  // Modais Singleton (1 instância por tipo em vez de dezenas nas linhas)
  const [mapaTarget, setMapaTarget] = useState<AlunoIntervencaoPrioritaria | null>(
    null,
  );
  const [boletimTarget, setBoletimTarget] = useState<TurmaRankingSiepe | null>(
    null,
  );
  const [pdfTarget, setPdfTarget] = useState<TurmaRankingSiepe | null>(null);
  const [justificativaTarget, setJustificativaTarget] =
    useState<AtestadoParaSiepe | null>(null);

  const {
    data,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["painel-siepe-escola", user?.escola_id],
    queryFn: () => carregarPainelSiepeEscola(user!.escola_id),
    enabled: !!user?.escola_id,
    staleTime: 5 * 60 * 1000, // 5 min: abertura instantânea ao voltar para o painel
    gcTime: 30 * 60 * 1000,
    placeholderData: keepPreviousData,
  });

  const listaFiltrada = useMemo(() => {
    if (!data) return [];
    const termo = buscaAluno.trim().toLowerCase();
    return data.listaPrioritaria.filter((item) => {
      if (filtroTurmaId !== "todas" && item.turmaId !== filtroTurmaId) {
        return false;
      }
      if (
        termo &&
        !item.nome.toLowerCase().includes(termo) &&
        !item.matricula.includes(termo)
      ) {
        return false;
      }
      if (filtroKpi === "ldb") {
        return item.frequenciaSiepe !== null && item.frequenciaSiepe < 75;
      }
      if (filtroKpi === "pedemeia") {
        return item.frequenciaSiepe !== null && item.frequenciaSiepe < 80;
      }
      if (filtroKpi === "pedagogico") {
        return item.risco.disciplinasAbaixoMedia.length >= 3;
      }
      return true;
    });
  }, [data, filtroKpi, filtroTurmaId, buscaAluno]);

  const totalPages = Math.max(1, Math.ceil(listaFiltrada.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const itensPagina = useMemo(
    () => listaFiltrada.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [listaFiltrada, safePage],
  );

  const handleAbrirBuscaAtiva = async (aluno: AlunoIntervencaoPrioritaria) => {
    if (!user?.escola_id || openingBuscaId) return;
    setOpeningBuscaId(aluno.id);
    try {
      await buscaAtivaService.ensureCasos(user.escola_id, [
        {
          alunoId: aluno.id,
          score: aluno.risco.score || 75,
          nivel: aluno.risco.nivel === "critico" ? "vermelho" : "amarelo",
          motivos:
            aluno.risco.motivos.length > 0
              ? aluno.risco.motivos
              : [`Risco SIEPE: ${aluno.risco.label}`],
        },
      ]);
      toast({
        title: "Caso aberto na Busca Ativa",
        description: `${aluno.nome} foi incluído na fila de Busca Ativa com o resumo oficial do SIEPE.`,
      });
      navigate("/busca-ativa");
    } catch {
      toast({
        title: "Erro ao abrir caso",
        description: "Não foi possível abrir o caso na Busca Ativa.",
        variant: "destructive",
      });
    } finally {
      setOpeningBuscaId(null);
    }
  };

  const formatSyncRelativo = (iso: string | null) => {
    if (!iso) return "Nunca sincronizada";
    try {
      return formatDistanceToNow(parseISO(iso), {
        addSuffix: true,
        locale: ptBR,
      });
    } catch {
      return iso;
    }
  };

  if (isLoading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
        <Skeleton className="h-56 rounded-xl" />
      </div>
    );
  }

  if (!data) return null;

  return (
    <section className="space-y-6">
      {/* Cabeçalho da Central SIEPE */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            Central Analítica SIEPE × Chamada Diária
          </h2>
          <p className="text-xs text-slate-500">
            Cruzamento automático de frequência oficial SIEPE e notas do boletim.
            Clique nos cards abaixo para filtrar a fila prioritária.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {siepeConectado && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void siepeLogout()}
              className="gap-1.5 border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sessão SIEPE ativa · Encerrar
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={() => void refetch()}
            className="gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            {isFetching ? "Atualizando..." : "Atualizar painel SIEPE"}
          </Button>
        </div>
      </div>

      {/* 1. CARDS EXECUTIVOS CLICÁVEIS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setFiltroKpi(filtroKpi === "ldb" ? "todos" : "ldb");
            setPage(1);
          }}
          className={cn(
            "text-left rounded-xl border p-4 transition-all bg-white hover:shadow-sm",
            filtroKpi === "ldb"
              ? "border-red-500 ring-2 ring-red-100"
              : "border-slate-200",
          )}
        >
          <div className="flex items-start justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Risco LDB (&lt; 75%)
            </span>
            <span className="p-2 rounded-lg bg-red-50 text-red-600">
              <ShieldAlert className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-red-700">
            {data.kpis.riscoLdb}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Alunos abaixo do mínimo legal no SIEPE
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setFiltroKpi(filtroKpi === "pedemeia" ? "todos" : "pedemeia");
            setPage(1);
          }}
          className={cn(
            "text-left rounded-xl border p-4 transition-all bg-white hover:shadow-sm",
            filtroKpi === "pedemeia"
              ? "border-orange-500 ring-2 ring-orange-100"
              : "border-slate-200",
          )}
        >
          <div className="flex items-start justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Risco Pé-de-Meia (&lt; 80%)
            </span>
            <span className="p-2 rounded-lg bg-orange-50 text-orange-600">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-orange-700">
            {data.kpis.riscoPeDeMeia}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Abaixo da meta mensal de 80% de frequência
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setFiltroKpi(filtroKpi === "pedagogico" ? "todos" : "pedagogico");
            setPage(1);
          }}
          className={cn(
            "text-left rounded-xl border p-4 transition-all bg-white hover:shadow-sm",
            filtroKpi === "pedagogico"
              ? "border-amber-500 ring-2 ring-amber-100"
              : "border-slate-200",
          )}
        >
          <div className="flex items-start justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Alerta Pedagógico
            </span>
            <span className="p-2 rounded-lg bg-amber-50 text-amber-600">
              <BookOpen className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-amber-700">
            {data.kpis.alertaPedagogico}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            3 ou mais disciplinas com média &lt; 6,0
          </p>
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Sincronização SIEPE
            </span>
            <span className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
            {data.kpis.turmasSincronizadas}/{data.kpis.turmasTotal}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data.kpis.turmasDesatualizadas7d > 0 ? (
              <span className="text-amber-700 font-medium">
                {data.kpis.turmasDesatualizadas7d} turma(s) há &gt; 7 dias sem sync
              </span>
            ) : (
              <span className="text-emerald-700 font-medium">
                Todas atualizadas nos últimos 7 dias
              </span>
            )}
          </p>
        </div>
      </div>

      {/* 2. LISTA PRIORITÁRIA DE INTERVENÇÃO (PAGINADA) */}
      <Card className="border-slate-200 bg-white shadow-none">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3">
          <div>
            <CardTitle className="text-base">
              Lista Prioritária de Intervenção ({listaFiltrada.length})
            </CardTitle>
            <CardDescription>
              Ordenada por gravidade do cruzamento Frequência SIEPE × Notas do Boletim.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative w-44">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={buscaAluno}
                onChange={(e) => {
                  setBuscaAluno(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar aluno..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            {filtroKpi !== "todos" && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs text-indigo-700"
                onClick={() => {
                  setFiltroKpi("todos");
                  setPage(1);
                }}
              >
                Limpar filtro
              </Button>
            )}
            <Select
              value={filtroTurmaId}
              onValueChange={(v) => {
                setFiltroTurmaId(v);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-40 h-8 text-xs">
                <SelectValue placeholder="Todas as turmas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as turmas</SelectItem>
                {data.rankingTurmas.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {itensPagina.length === 0 ? (
            <div className="rounded-lg border border-dashed py-8 text-center text-xs text-slate-500">
              Nenhum aluno em alerta para os filtros selecionados.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead>Aluno / Turma</TableHead>
                      <TableHead>Classificação</TableHead>
                      <TableHead className="text-center">Freq. SIEPE</TableHead>
                      <TableHead className="text-center">Notas &lt; 6,0</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itensPagina.map((aluno) => (
                      <TableRow key={aluno.id}>
                        <TableCell>
                          <p className="font-medium text-xs sm:text-sm text-slate-900">
                            {aluno.nome}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {aluno.turmaNome} · Mat. {aluno.matricula}
                          </p>
                        </TableCell>
                        <TableCell>
                          <SiepeRiscoBadge risco={aluno.risco} compact />
                        </TableCell>
                        <TableCell className="text-center text-xs">
                          <span
                            className={cn(
                              "font-bold tabular-nums",
                              aluno.frequenciaSiepe !== null &&
                                aluno.frequenciaSiepe < 75
                                ? "text-red-700"
                                : aluno.frequenciaSiepe !== null &&
                                    aluno.frequenciaSiepe < 80
                                  ? "text-orange-700"
                                  : "text-slate-700",
                            )}
                          >
                            {aluno.frequenciaSiepe !== null
                              ? `${aluno.frequenciaSiepe.toFixed(1)}%`
                              : "—"}
                          </span>
                          {(aluno.fnj > 0 || aluno.fj > 0) && (
                            <p className="text-[10px] text-slate-400">
                              {aluno.fnj} FNJ / {aluno.fj} FJ
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="text-center text-xs">
                          {!aluno.temBoletim ? (
                            <span
                              className="text-[11px] text-slate-400 italic"
                              title="Sincronize o boletim desta turma para calcular notas abaixo de 6,0"
                            >
                              Sem boletim
                            </span>
                          ) : aluno.risco.disciplinasAbaixoMedia.length > 0 ? (
                            <Badge
                              variant="outline"
                              className="bg-amber-50 text-amber-800 border-amber-200"
                              title={aluno.risco.disciplinasAbaixoMedia
                                .map((d) => `${d.disciplina}: ${d.media.toFixed(1)}`)
                                .join(", ")}
                            >
                              {aluno.risco.disciplinasAbaixoMedia.length} disc.
                            </Badge>
                          ) : (
                            <span className="text-emerald-700 font-medium">0</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs text-slate-700"
                              onClick={() =>
                                navigate(
                                  `/turmas/${aluno.turmaId}/alunos/${aluno.id}`,
                                )
                              }
                            >
                              <ExternalLink className="h-3.5 w-3.5 mr-1" />
                              Perfil
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs text-indigo-700 hover:bg-indigo-50"
                              onClick={() => setMapaTarget(aluno)}
                            >
                              <MapIcon className="h-3.5 w-3.5 mr-1" />
                              Mapa
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={openingBuscaId === aluno.id}
                              className="h-7 px-2 text-xs text-red-700 hover:bg-red-50"
                              onClick={() => void handleAbrirBuscaAtiva(aluno)}
                            >
                              <Phone className="h-3.5 w-3.5 mr-1" />
                              Busca Ativa
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    Página {safePage} de {totalPages} ({listaFiltrada.length} alunos)
                  </span>
                  <div className="flex gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Anterior
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Próxima
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* 2b. CONCILIAÇÃO DE ATESTADOS EM ESCALA (VISÃO ESCOLA) */}
      {data.atestadosPendentes.length > 0 && (
        <Card className="border-amber-300 bg-amber-50/70 shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2 text-amber-950">
              <FileCheck2 className="h-5 w-5 text-amber-700" />
              Atestados Aprovados Pendentes no SIEPE ({data.atestadosPendentes.length})
            </CardTitle>
            <CardDescription className="text-amber-900/80">
              Dias com atestado aprovado no Chamada Diária onde o mapa do SIEPE ainda
              registra aulas não justificadas (FNJ).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.atestadosPendentes.slice(0, 10).map((p) => (
              <div
                key={`${p.alunoId}-${p.atestadoId}-${p.data}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-white border border-amber-200 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900">{p.alunoNome}</span>
                  <span className="text-slate-500 ml-1.5">({p.turmaNome})</span>
                  <span className="text-red-600 font-medium ml-2">
                    {p.data} · {p.aulasNaoJustificadas} FNJ
                  </span>
                </div>
                <Button
                  size="sm"
                  className="h-7 gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs shrink-0"
                  onClick={() =>
                    setJustificativaTarget({
                      id: p.atestadoId,
                      alunoNome: p.alunoNome,
                      dataInicio: p.atestadoInicio,
                      dataFim: p.atestadoFim,
                      descricao: p.atestadoDescricao,
                    })
                  }
                >
                  <Send className="h-3 w-3" />
                  Enviar ao SIEPE
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* 3. RANKING VISUAL DE TURMAS (SIEPE) */}
      <Card className="border-slate-200 bg-white shadow-none">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Ranking de Turmas — Frequência SIEPE × Chamada Diária
          </CardTitle>
          <CardDescription>
            Compare a média oficial SIEPE com os últimos 30 dias da Chamada Diária,
            identifique divergências e sincronize boletins/mapas ou gere o histórico PDF.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead>Turma</TableHead>
                  <TableHead className="text-center">SIEPE × Local (30d)</TableHead>
                  <TableHead className="text-center">Críticos</TableHead>
                  <TableHead>Última Sync</TableHead>
                  <TableHead className="text-right">Ações Rápidas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rankingTurmas.map((turma) => (
                  <TableRow key={turma.id}>
                    <TableCell>
                      <p className="font-medium text-sm text-slate-900">
                        {turma.nome}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {turma.totalAlunos} aluno(s) · {turma.alunosComFreqSiepe} SIEPE ·{" "}
                        {turma.alunosComMapaCache} mapa(s) em cache
                      </p>
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex flex-col items-center gap-0.5">
                        {turma.mediaFrequenciaSiepe !== null ? (
                          <span
                            className={cn(
                              "font-bold tabular-nums text-sm",
                              turma.mediaFrequenciaSiepe < 75
                                ? "text-red-700"
                                : turma.mediaFrequenciaSiepe < 85
                                  ? "text-amber-700"
                                  : "text-emerald-700",
                            )}
                          >
                            {turma.mediaFrequenciaSiepe.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Sem sync</span>
                        )}
                        {turma.mediaFrequenciaLocal30d !== null && (
                          <span className="text-[11px] text-slate-500">
                            Local: {turma.mediaFrequenciaLocal30d.toFixed(1)}%
                          </span>
                        )}
                        {turma.divergenciaPercentual !== null &&
                          turma.divergenciaPercentual >= 8 && (
                            <Badge
                              variant="outline"
                              className="bg-amber-50 text-amber-800 border-amber-300 text-[10px] px-1.5 py-0"
                              title="Diferença acima de 8 pontos percentuais entre Chamada Diária e SIEPE"
                            >
                              Δ {turma.divergenciaPercentual.toFixed(1)}%
                            </Badge>
                          )}
                      </div>
                    </TableCell>
                    <TableCell className="text-center">
                      {turma.alunosCriticos > 0 ? (
                        <Badge
                          variant="outline"
                          className="bg-red-50 text-red-700 border-red-200"
                        >
                          {turma.alunosCriticos} crítico(s)
                        </Badge>
                      ) : (
                        <span className="text-xs text-emerald-700 font-medium">0</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <span
                        className={
                          turma.desatualizadaMais7Dias
                            ? "text-amber-700 font-medium"
                            : "text-slate-600"
                        }
                      >
                        {formatSyncRelativo(turma.siepeUltimaSync)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs"
                          onClick={() => setBoletimTarget(turma)}
                        >
                          <BookOpenCheck className="h-3.5 w-3.5" />
                          Boletins SIEPE
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs"
                          onClick={() => setPdfTarget(turma)}
                        >
                          <FileDown className="h-3.5 w-3.5 text-indigo-600" />
                          Histórico PDF
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Modais Singleton */}
      {mapaTarget && (
        <SiepeMapaAlunoModal
          open={!!mapaTarget}
          onOpenChange={(o) => !o && setMapaTarget(null)}
          alunoId={mapaTarget.id}
          alunoNome={mapaTarget.nome}
          matricula={mapaTarget.matricula}
          siepeIdAlunoMatricula={mapaTarget.siepeIdAlunoMatricula}
        />
      )}

      {boletimTarget && (
        <SiepeImportBoletimModal
          open={!!boletimTarget}
          onOpenChange={(o) => !o && setBoletimTarget(null)}
          turmaId={boletimTarget.id}
          turmaNome={boletimTarget.nome}
          matriculasLocais={boletimTarget.matriculas}
          onSuccess={() => void refetch()}
        />
      )}

      {pdfTarget && (
        <SiepeHistoricoPdfModal
          open={!!pdfTarget}
          onOpenChange={(o) => !o && setPdfTarget(null)}
          turmaId={pdfTarget.id}
          turmaNome={pdfTarget.nome}
        />
      )}

      <SiepeJustificativaModal
        atestado={justificativaTarget}
        onClose={() => setJustificativaTarget(null)}
      />
    </section>
  );
}
