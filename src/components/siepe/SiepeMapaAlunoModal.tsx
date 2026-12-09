import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  Send,
  ShieldAlert,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSiepeSession } from "@/hooks/useSiepeSession";
import {
  classificarRiscoSiepe,
  conciliarAtestadosComMapa,
  salvarMapaAlunoCache,
  siepeClient,
  SiepeApiError,
  type AtestadoLocalResumo,
  type DisciplinaMediaResumo,
  type SiepeMapaData,
} from "@/domains/siepe";
import { SiepeAuthForm } from "./SiepeAuthForm";
import { SiepeRiscoBadge } from "./SiepeRiscoBadge";
import {
  SiepeJustificativaModal,
  type AtestadoParaSiepe,
} from "./SiepeJustificativaModal";

interface SiepeMapaAlunoModalProps {
  alunoId: string;
  alunoNome: string;
  matricula?: string | null;
  siepeIdAlunoMatricula?: string | null;
  atestadosAprovados?: AtestadoLocalResumo[];
  mediasDisciplinas?: DisciplinaMediaResumo[];
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function formatarDataDia(isoDate: string): { dataBr: string; diaSemana: string } {
  try {
    const parsed = parseISO(isoDate);
    return {
      dataBr: format(parsed, "dd/MM/yyyy"),
      diaSemana: format(parsed, "EEEE", { locale: ptBR }),
    };
  } catch {
    return { dataBr: isoDate, diaSemana: "" };
  }
}

export function SiepeMapaAlunoModal({
  alunoId,
  alunoNome,
  matricula,
  siepeIdAlunoMatricula,
  atestadosAprovados = [],
  mediasDisciplinas = [],
  trigger,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: SiepeMapaAlunoModalProps) {
  const { session, isConnected, loggingIn, login, logout, clearLocalSession, isSharedSession } =
    useSiepeSession("operador");

  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next);
    controlledOnOpenChange?.(next);
  };
  const [step, setStep] = useState<"auth" | "loading" | "view">("loading");
  const [authError, setAuthError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mapaData, setMapaData] = useState<SiepeMapaData | null>(null);
  const [cacheSyncEm, setCacheSyncEm] = useState<string | null>(null);
  const [atualizandoAoVivo, setAtualizandoAoVivo] = useState(false);

  // Filtros da timeline de dias
  const [filtroMes, setFiltroMes] = useState<string>("todos");
  const [filtroTipo, setFiltroTipo] = useState<
    "todas" | "nao_justificadas" | "justificadas"
  >("todas");

  // Modal de justificativa acionado direto de um dia ou de uma pendência conciliada
  const [justificativaTarget, setJustificativaTarget] =
    useState<AtestadoParaSiepe | null>(null);

  const consultarMapaAoVivo = useCallback(
    async (token: string) => {
      setAtualizandoAoVivo(true);
      setErrorMsg(null);
      if (!mapaData) setStep("loading");

      try {
        let targetStudentId = siepeIdAlunoMatricula || "";

        if (!targetStudentId && matricula) {
          const anoAtual = new Date().getFullYear();
          const alunosRes = await siepeClient.listarAlunos(token, {
            ano: anoAtual,
            matricula: matricula.trim(),
            incluir_transferidos: true,
          });
          const found = alunosRes.alunos?.[0];
          if (found?.id_aluno_matricula) {
            targetStudentId = found.id_aluno_matricula;
            await (supabase as any)
              .from("alunos")
              .update({ siepe_id_aluno_matricula: targetStudentId })
              .eq("id", alunoId);
          }
        }

        if (!targetStudentId) {
          throw new Error(
            "Aluno sem vínculo SIEPE (ID de matrícula não encontrado). Importe a turma ou o boletim pelo SIEPE primeiro.",
          );
        }

        const res = await siepeClient.consultarMapaAluno(token, targetStudentId);
        const freshData = (res.data || {}) as SiepeMapaData;
        setMapaData(freshData);
        setCacheSyncEm(new Date().toISOString());

        await salvarMapaAlunoCache(alunoId, freshData);
        setStep("view");
      } catch (err) {
        if (err instanceof SiepeApiError && err.isSessionExpired) {
          clearLocalSession();
          setAuthError("Sua sessão no SIEPE expirou. Entre novamente.");
          setStep("auth");
        } else {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Não foi possível consultar o mapa de faltas no SIEPE.",
          );
          setStep("view");
        }
      } finally {
        setAtualizandoAoVivo(false);
        if (!isSharedSession) {
          await logout();
        }
      }
    },
    [alunoId, clearLocalSession, isSharedSession, logout, mapaData, matricula, siepeIdAlunoMatricula],
  );

  // Ao abrir: tenta abrir instantaneamente pelo cache salvo no Supabase (0ms, sem login!)
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const loadCacheOrLive = async () => {
      setStep("loading");
      setErrorMsg(null);
      try {
        // 1. Tenta tabela dedicada `siepe_mapas_alunos` (mais leve e rápida)
        const { data: mapaRow } = await (supabase as any)
          .from("siepe_mapas_alunos")
          .select("mapa_json, updated_at")
          .eq("aluno_id", alunoId)
          .maybeSingle();

        if (!cancelled && mapaRow?.mapa_json) {
          setMapaData(mapaRow.mapa_json as SiepeMapaData);
          setCacheSyncEm(mapaRow.updated_at || null);
          setStep("view");
          return;
        }

        // 2. Fallback legado: coluna `siepe_mapa_cache` em `alunos`
        const { data } = await (supabase as any)
          .from("alunos")
          .select("siepe_mapa_cache, siepe_mapa_sync_em")
          .eq("id", alunoId)
          .maybeSingle();

        if (!cancelled && data?.siepe_mapa_cache) {
          setMapaData(data.siepe_mapa_cache as SiepeMapaData);
          setCacheSyncEm(data.siepe_mapa_sync_em || null);
          setStep("view");
          return;
        }
      } catch {
        // Sem cache disponível: segue fluxo ao vivo
      }

      if (cancelled) return;

      if (isConnected && session?.token) {
        await consultarMapaAoVivo(session.token);
      } else {
        setStep("auth");
      }
    };

    void loadCacheOrLive();
    return () => {
      cancelled = true;
    };
  }, [open, alunoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenChange = async (nextOpen: boolean) => {
    if (!nextOpen) {
      if (!isSharedSession) {
        await logout();
      }
      setStep("loading");
      setAuthError(null);
      setErrorMsg(null);
      setMapaData(null);
      setCacheSyncEm(null);
      setFiltroMes("todos");
      setFiltroTipo("todas");
    }
    setOpen(nextOpen);
  };

  const handleAuthenticate = async (loginStr: string, password: string) => {
    setAuthError(null);
    setErrorMsg(null);
    const nextSession = await login(loginStr, password);
    await consultarMapaAoVivo(nextSession.token);
  };

  const handleAtualizarAoVivoClick = async () => {
    if (isConnected && session?.token) {
      await consultarMapaAoVivo(session.token);
    } else {
      setStep("auth");
    }
  };

  const resumo = mapaData?.resumo;
  const trimestres = Array.isArray(mapaData?.trimestres) ? mapaData.trimestres : [];
  const faltasPorMes = Array.isArray(mapaData?.faltas_por_mes)
    ? mapaData.faltas_por_mes
    : [];
  const faltasPorDia = Array.isArray(mapaData?.faltas_por_dia)
    ? mapaData.faltas_por_dia
    : [];

  const freqOficial =
    resumo?.percentual_frequencia !== null &&
    resumo?.percentual_frequencia !== undefined
      ? Number(resumo.percentual_frequencia)
      : null;

  const riscoCalculado = useMemo(
    () => classificarRiscoSiepe(freqOficial, mediasDisciplinas),
    [freqOficial, mediasDisciplinas],
  );

  const pendenciasAtestados = useMemo(
    () => conciliarAtestadosComMapa(atestadosAprovados, faltasPorDia),
    [atestadosAprovados, faltasPorDia],
  );

  const pendenciasPorData = useMemo(
    () => new Map(pendenciasAtestados.map((p) => [p.data, p])),
    [pendenciasAtestados],
  );

  const mesesDisponiveis = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of faltasPorDia) {
      if (!d.data || d.data.length < 7) continue;
      const ym = d.data.slice(0, 7);
      if (!map.has(ym)) {
        try {
          const label = format(parseISO(`${ym}-01`), "MMMM/yyyy", { locale: ptBR });
          map.set(ym, label.charAt(0).toUpperCase() + label.slice(1));
        } catch {
          map.set(ym, ym);
        }
      }
    }
    return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a));
  }, [faltasPorDia]);

  const diasFiltrados = useMemo(() => {
    return [...faltasPorDia]
      .filter((d) => {
        if (filtroMes !== "todos" && !d.data.startsWith(filtroMes)) return false;
        if (filtroTipo === "nao_justificadas" && Number(d.nao_justificadas || 0) <= 0) {
          return false;
        }
        if (filtroTipo === "justificadas" && Number(d.justificadas || 0) <= 0) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.data.localeCompare(a.data));
  }, [faltasPorDia, filtroMes, filtroTipo]);

  const chartData = useMemo(
    () =>
      faltasPorMes
        .filter(
          (m) =>
            m.percentual_frequencia !== null &&
            m.percentual_frequencia !== undefined,
        )
        .map((m) => ({
          nome: (m.nome || `Mês ${m.mes}`).slice(0, 3),
          nomeCompleto: m.nome || `Mês ${m.mes}`,
          frequencia: Number(Number(m.percentual_frequencia).toFixed(1)),
          diasFalta: Number(m.dias_com_falta || 0),
          fnj: Number(m.nao_justificadas || 0),
          fj: Number(m.justificadas || 0),
        })),
    [faltasPorMes],
  );

  const freqCardStyle = useMemo(() => {
    if (freqOficial === null) {
      return {
        border: "border-slate-200 bg-slate-50",
        text: "text-slate-700",
        badge: null as null | { label: string; className: string },
      };
    }
    if (freqOficial < 75) {
      return {
        border: "border-red-200 bg-red-50/80",
        text: "text-red-700",
        badge: { label: "Risco LDB (< 75%)", className: "bg-red-100 text-red-800 border-red-200" },
      };
    }
    if (freqOficial < 85) {
      return {
        border: "border-amber-200 bg-amber-50/80",
        text: "text-amber-700",
        badge: {
          label: "Atenção Pé-de-Meia 80%",
          className: "bg-amber-100 text-amber-800 border-amber-200",
        },
      };
    }
    return {
      border: "border-emerald-200 bg-emerald-50/80",
      text: "text-emerald-700",
      badge: {
        label: "Frequência Regular",
        className: "bg-emerald-100 text-emerald-800 border-emerald-200",
      },
    };
  }, [freqOficial]);

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        {!isControlled && (
          <DialogTrigger asChild>
            {trigger || (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              >
                <MapIcon className="h-4 w-4" />
                Mapa de Faltas SIEPE
              </Button>
            )}
          </DialogTrigger>
        )}

        <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-3 border-b bg-slate-50/60">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <MapIcon className="h-5 w-5 text-indigo-600" />
              Mapa Analítico de Faltas SIEPE
            </DialogTitle>
            <DialogDescription>
              Visão executiva de frequência oficial de <strong>{alunoNome}</strong>
              {matricula ? ` · Matrícula ${matricula}` : ""}.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            {step === "auth" && (
              <div className="max-w-md mx-auto py-4">
                <SiepeAuthForm
                  onAuthenticate={handleAuthenticate}
                  loading={loggingIn}
                  externalError={authError}
                />
              </div>
            )}

            {step === "loading" && (
              <div className="py-16 flex flex-col items-center gap-3 text-slate-600">
                <Loader2 className="h-9 w-9 animate-spin text-indigo-600" />
                <p className="text-sm font-medium">
                  Consultando mapa oficial de frequência no SIEPE...
                </p>
              </div>
            )}

            {step === "view" && (
              <div className="space-y-5">
                {errorMsg ? (
                  <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
                  </Alert>
                ) : (
                  <>
                    {/* 1. FAIXA DE 4 KPIs COM SEMÁFORO */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className={`rounded-xl border p-3.5 ${freqCardStyle.border}`}>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Frequência Oficial SIEPE
                        </p>
                        <p className={`mt-1 text-2xl font-bold tabular-nums ${freqCardStyle.text}`}>
                          {freqOficial !== null ? `${freqOficial.toFixed(1)}%` : "—"}
                        </p>
                        {freqCardStyle.badge && (
                          <Badge
                            variant="outline"
                            className={`mt-2 text-[10px] ${freqCardStyle.badge.className}`}
                          >
                            {freqCardStyle.badge.label}
                          </Badge>
                        )}
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Dias com Falta
                        </p>
                        <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                          {resumo?.dias_com_falta ?? faltasPorDia.length}
                        </p>
                        <p className="mt-2 text-[11px] text-slate-500 flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                          Dias letivos distintos
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Aulas Faltadas
                        </p>
                        <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
                          {resumo?.aulas_faltadas ?? 0}
                        </p>
                        <div className="mt-2 flex items-center gap-1.5 text-[11px]">
                          <Badge
                            variant="outline"
                            className="bg-red-50 text-red-700 border-red-200 px-1.5 py-0"
                          >
                            FNJ: {resumo?.aulas_nao_justificadas ?? 0}
                          </Badge>
                          <Badge
                            variant="outline"
                            className="bg-emerald-50 text-emerald-700 border-emerald-200 px-1.5 py-0"
                          >
                            FJ: {resumo?.aulas_justificadas ?? 0}
                          </Badge>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Status de Risco
                        </p>
                        <div className="mt-2">
                          <SiepeRiscoBadge risco={riscoCalculado} />
                        </div>
                        <p className="mt-2 text-[11px] text-slate-500 line-clamp-2">
                          {riscoCalculado.descricao}
                        </p>
                      </div>
                    </div>

                    {resumo?.divergencia_diario_periodos ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>
                          O SIEPE sinalizou divergência entre o diário de classe e os
                          totais por período.
                        </span>
                      </div>
                    ) : null}

                    {/* 2. CONCILIAÇÃO DE ATESTADOS (CHAMADA DIÁRIA × SIEPE) */}
                    {pendenciasAtestados.length > 0 && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            <FileCheck2 className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                            <div>
                              <h4 className="text-sm font-semibold text-amber-950">
                                Conciliação pendente: {pendenciasAtestados.length} dia(s) com
                                atestado aprovado sem justificativa no SIEPE
                              </h4>
                              <p className="text-xs text-amber-800">
                                Estes dias possuem atestado aprovado no Chamada Diária, mas o
                                SIEPE ainda contabiliza aulas não justificadas.
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          {pendenciasAtestados.map((p) => {
                            const { dataBr } = formatarDataDia(p.data);
                            return (
                              <div
                                key={`${p.atestadoId}-${p.data}`}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-white border border-amber-200 px-3 py-2 text-xs"
                              >
                                <div className="space-y-0.5">
                                  <span className="font-semibold text-slate-800">
                                    {dataBr}
                                  </span>
                                  <span className="text-red-600 font-medium ml-2">
                                    {p.aulasNaoJustificadas} aula(s) FNJ no SIEPE
                                  </span>
                                  <p className="text-[11px] text-slate-500">
                                    Atestado local ({p.atestadoInicio} a {p.atestadoFim}):{" "}
                                    {p.atestadoDescricao}
                                  </p>
                                </div>
                                <Button
                                  size="sm"
                                  className="h-8 gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                                  onClick={() =>
                                    setJustificativaTarget({
                                      id: p.atestadoId,
                                      alunoNome,
                                      dataInicio: p.atestadoInicio,
                                      dataFim: p.atestadoFim,
                                      descricao: p.atestadoDescricao,
                                    })
                                  }
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  Enviar justificativa pendente ao SIEPE
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 3. RESUMO POR TRIMESTRE */}
                    {trimestres.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Resumo por Trimestre
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {trimestres.map((tri) => {
                            const total = Math.max(0, Number(tri.total || 0));
                            const fj = Number(tri.justificadas || 0);
                            const fnj = Number(tri.nao_justificadas || 0);
                            const pctFj = total > 0 ? Math.round((fj / total) * 100) : 0;
                            const pctFnj = total > 0 ? Math.round((fnj / total) * 100) : 0;
                            return (
                              <div
                                key={tri.numero}
                                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-sm font-semibold text-slate-800">
                                    {tri.descricao || `${tri.numero}º Trimestre`}
                                  </span>
                                  <Badge variant="secondary" className="text-xs">
                                    {total} aula(s)
                                  </Badge>
                                </div>

                                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                                  {pctFnj > 0 && (
                                    <div
                                      className="bg-red-500 h-full"
                                      style={{ width: `${pctFnj}%` }}
                                      title={`FNJ: ${fnj}`}
                                    />
                                  )}
                                  {pctFj > 0 && (
                                    <div
                                      className="bg-emerald-500 h-full"
                                      style={{ width: `${pctFj}%` }}
                                      title={`FJ: ${fj}`}
                                    />
                                  )}
                                </div>

                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-red-700 font-medium">
                                    FNJ: {fnj}
                                  </span>
                                  <span className="text-emerald-700 font-medium">
                                    FJ: {fj}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 4. GRÁFICO DE EVOLUÇÃO MENSAL (RECHARTS) */}
                    {chartData.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-800">
                              Evolução Mensal da Frequência (%)
                            </h4>
                            <p className="text-xs text-slate-500">
                              Referências oficiais: 75% (LDB) e 80% (Pé-de-Meia).
                            </p>
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-slate-500">
                            <span className="flex items-center gap-1">
                              <span className="inline-block w-3 border-t-2 border-dashed border-amber-500" />
                              80% Pé-de-Meia
                            </span>
                            <span className="flex items-center gap-1">
                              <span className="inline-block w-3 border-t-2 border-dashed border-red-500" />
                              75% LDB
                            </span>
                          </div>
                        </div>

                        <div className="h-56 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart
                              data={chartData}
                              margin={{ top: 12, right: 16, left: -12, bottom: 0 }}
                            >
                              <defs>
                                <linearGradient id="siepeFreqGrad" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.28} />
                                  <stop offset="95%" stopColor="#4F46E5" stopOpacity={0.02} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                              <XAxis
                                dataKey="nome"
                                tick={{ fontSize: 11, fill: "#64748B" }}
                              />
                              <YAxis
                                domain={[0, 100]}
                                tickFormatter={(v) => `${v}%`}
                                tick={{ fontSize: 11, fill: "#64748B" }}
                              />
                              <Tooltip
                                content={({ active, payload }) => {
                                  if (!active || !payload?.length) return null;
                                  const d = payload[0].payload;
                                  return (
                                    <div className="rounded-lg border bg-white p-2.5 shadow-md text-xs space-y-1">
                                      <p className="font-semibold text-slate-800">
                                        {d.nomeCompleto}
                                      </p>
                                      <p className="text-indigo-700 font-bold">
                                        Frequência: {d.frequencia}%
                                      </p>
                                      <p className="text-slate-600">
                                        Dias com falta: <strong>{d.diasFalta}</strong>
                                      </p>
                                      <p className="text-slate-600">
                                        FNJ: <strong className="text-red-600">{d.fnj}</strong> ·
                                        FJ: <strong className="text-emerald-600">{d.fj}</strong>
                                      </p>
                                    </div>
                                  );
                                }}
                              />
                              <ReferenceLine
                                y={80}
                                stroke="#F59E0B"
                                strokeDasharray="5 5"
                                strokeWidth={1.5}
                              />
                              <ReferenceLine
                                y={75}
                                stroke="#EF4444"
                                strokeDasharray="5 5"
                                strokeWidth={1.5}
                              />
                              <Area
                                type="monotone"
                                dataKey="frequencia"
                                stroke="#4F46E5"
                                strokeWidth={2.5}
                                fill="url(#siepeFreqGrad)"
                                dot={{ r: 4, fill: "#4F46E5" }}
                                activeDot={{ r: 6 }}
                              />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}

                    {/* 5. TIMELINE / CALENDÁRIO DE FALTAS POR DIA */}
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-800">
                            Timeline de Faltas por Dia ({diasFiltrados.length})
                          </h4>
                          <p className="text-xs text-slate-500">
                            Clique em &ldquo;Justificar no SIEPE&rdquo; para lançar atestado
                            diretamente na data.
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Select value={filtroMes} onValueChange={setFiltroMes}>
                            <SelectTrigger className="w-36 h-8 text-xs">
                              <SelectValue placeholder="Mês" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="todos">Todos os meses</SelectItem>
                              {mesesDisponiveis.map(([ym, label]) => (
                                <SelectItem key={ym} value={ym}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          <Select
                            value={filtroTipo}
                            onValueChange={(v) =>
                              setFiltroTipo(
                                v as "todas" | "nao_justificadas" | "justificadas",
                              )
                            }
                          >
                            <SelectTrigger className="w-40 h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="todas">Todas as faltas</SelectItem>
                              <SelectItem value="nao_justificadas">
                                Não justificadas
                              </SelectItem>
                              <SelectItem value="justificadas">Justificadas</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {diasFiltrados.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500 border border-dashed rounded-lg">
                          <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto mb-1.5" />
                          Nenhum dia com falta encontrado para o filtro selecionado.
                        </div>
                      ) : (
                        <ScrollArea className="h-60 pr-2">
                          <div className="space-y-2">
                            {diasFiltrados.map((dia) => {
                              const { dataBr, diaSemana } = formatarDataDia(dia.data);
                              const fnj = Number(dia.nao_justificadas || 0);
                              const fj = Number(dia.justificadas || 0);
                              const pendencia = pendenciasPorData.get(dia.data);

                              return (
                                <div
                                  key={dia.data}
                                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                                    pendencia
                                      ? "border-amber-300 bg-amber-50/70"
                                      : "border-slate-200 bg-slate-50/40"
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {fnj > 0 ? (
                                      <ShieldAlert className="h-4 w-4 text-red-500 shrink-0" />
                                    ) : (
                                      <Clock className="h-4 w-4 text-emerald-600 shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-semibold text-slate-900">
                                          {dataBr}
                                        </span>
                                        <span className="text-slate-500 capitalize">
                                          {diaSemana}
                                        </span>
                                        {pendencia && (
                                          <Badge
                                            variant="outline"
                                            className="bg-amber-100 text-amber-900 border-amber-300 text-[10px]"
                                          >
                                            Atestado local aprovado
                                          </Badge>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    {fnj > 0 && (
                                      <Badge
                                        variant="outline"
                                        className="bg-red-50 text-red-700 border-red-200"
                                      >
                                        {fnj} FNJ
                                      </Badge>
                                    )}
                                    {fj > 0 && (
                                      <Badge
                                        variant="outline"
                                        className="bg-emerald-50 text-emerald-700 border-emerald-200"
                                      >
                                        {fj} FJ
                                      </Badge>
                                    )}
                                    {fnj > 0 && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2.5 text-[11px] gap-1 border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"
                                        onClick={() =>
                                          setJustificativaTarget({
                                            id: pendencia?.atestadoId || `dia-${dia.data}`,
                                            alunoNome,
                                            dataInicio: pendencia?.atestadoInicio || dia.data,
                                            dataFim: pendencia?.atestadoFim || dia.data,
                                            descricao:
                                              pendencia?.atestadoDescricao ||
                                              `Justificativa referente ao dia ${dataBr}`,
                                          })
                                        }
                                      >
                                        <Send className="h-3 w-3" />
                                        Justificar no SIEPE
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </ScrollArea>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {step === "view" && (
            <DialogFooter className="px-6 py-3 border-t bg-slate-50/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="text-[11px] text-slate-500">
                {cacheSyncEm
                  ? `Dados sincronizados ${formatDistanceToNow(parseISO(cacheSyncEm), { addSuffix: true, locale: ptBR })}`
                  : "Dados consultados ao vivo no SIEPE"}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={atualizandoAoVivo}
                  onClick={() => void handleAtualizarAoVivoClick()}
                  className="gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${atualizandoAoVivo ? "animate-spin" : ""}`}
                  />
                  {atualizandoAoVivo ? "Atualizando..." : "Atualizar ao vivo"}
                </Button>
                <Button onClick={() => handleOpenChange(false)}>Fechar</Button>
              </div>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <SiepeJustificativaModal
        atestado={justificativaTarget}
        onClose={() => setJustificativaTarget(null)}
      />
    </>
  );
}
