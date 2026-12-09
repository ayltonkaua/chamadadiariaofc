import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatDistanceToNow, parseISO } from "date-fns";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertCircle,
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Layers,
  Link2,
  Loader2,
  LogOut,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useSiepeSession } from "@/hooks/useSiepeSession";
import { anoLetivoService } from "@/domains/anoLetivo";
import {
  carregarTurmasParaSyncLote,
  SiepeApiError,
  sincronizarTurmasEmLoteSiepe,
  type ProgressoTurmaLote,
  type ResultadoSyncLote,
  type TurmaParaSyncLote,
} from "@/domains/siepe";
import { SiepeAuthForm } from "./SiepeAuthForm";

interface SiepeSyncLoteModalProps {
  onSuccess?: () => void;
}

type Step = "auth" | "select" | "running" | "done";

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

export function SiepeSyncLoteModal({ onSuccess }: SiepeSyncLoteModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const {
    session,
    isConnected,
    loggingIn,
    login,
    logout,
    renewSession,
    clearLocalSession,
    isSharedSession,
  } = useSiepeSession("operador");

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("auth");
  const [authError, setAuthError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [ano, setAno] = useState<number>(new Date().getFullYear());
  const [turmas, setTurmas] = useState<TurmaParaSyncLote[]>([]);
  const [loadingTurmas, setLoadingTurmas] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Opções do lote
  const [criarDisciplinas, setCriarDisciplinas] = useState(true);
  const [incluirItinerarios, setIncluirItinerarios] = useState(true);
  const [sincronizarMapas, setSincronizarMapas] = useState(true);

  // Execução ao vivo
  const [etapaGlobal, setEtapaGlobal] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [itensProgresso, setItensProgresso] = useState<ProgressoTurmaLote[]>([]);
  const [resultado, setResultado] = useState<ResultadoSyncLote | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const isManager = [
    "admin",
    "diretor",
    "coordenador",
    "secretario",
    "super_admin",
  ].includes(user?.role || "");

  // Carrega ano letivo ativo + turmas locais ao abrir
  useEffect(() => {
    if (!open || !user?.escola_id) return;

    let cancelled = false;
    const load = async () => {
      setLoadingTurmas(true);
      setErrorMsg(null);
      try {
        const ativo = await anoLetivoService.getAtivo(user.escola_id!);
        if (!cancelled && ativo?.ano) {
          setAno(ativo.ano);
        }
        const lista = await carregarTurmasParaSyncLote(
          user.escola_id!,
          ativo?.id || null,
        );
        if (!cancelled) {
          setTurmas(lista);
          // Pré-seleciona todas as turmas elegíveis
          setSelectedIds(
            lista
              .filter(
                (t) =>
                  (t.siepe_turma_id && t.siepe_curso_id && t.siepe_serie_id) ||
                  t.matriculas.length > 0,
              )
              .map((t) => t.id),
          );
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : "Erro ao carregar turmas.",
          );
        }
      } finally {
        if (!cancelled) setLoadingTurmas(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, user?.escola_id]);

  // Pula autenticação se a sessão SIEPE já estiver ativa na aba
  useEffect(() => {
    if (open && isConnected && step === "auth") {
      setStep("select");
    }
  }, [open, isConnected, step]);

  const turmasSelecionadas = useMemo(
    () => turmas.filter((t) => selectedIds.includes(t.id)),
    [turmas, selectedIds],
  );

  const resetState = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStep(isConnected ? "select" : "auth");
    setAuthError(null);
    setErrorMsg(null);
    setEtapaGlobal("");
    setCurrentIndex(0);
    setItensProgresso([]);
    setResultado(null);
  };

  const handleOpenChange = async (nextOpen: boolean) => {
    if (!nextOpen) {
      if (step === "running") {
        // Permite fechar apenas após cancelar explicitamente
        return;
      }
      if (!isSharedSession) {
        await logout();
      }
      resetState();
    }
    setOpen(nextOpen);
  };

  const handleAuthenticate = async (loginStr: string, password: string) => {
    setAuthError(null);
    setErrorMsg(null);
    await login(loginStr, password);
    setStep("select");
  };

  const toggleTurma = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const selecionarTodas = () => {
    setSelectedIds(
      turmas
        .filter(
          (t) =>
            (t.siepe_turma_id && t.siepe_curso_id && t.siepe_serie_id) ||
            t.matriculas.length > 0,
        )
        .map((t) => t.id),
    );
  };

  const selecionarDesatualizadas = () => {
    const agora = Date.now();
    setSelectedIds(
      turmas
        .filter((t) => {
          const elegivel =
            (t.siepe_turma_id && t.siepe_curso_id && t.siepe_serie_id) ||
            t.matriculas.length > 0;
          if (!elegivel) return false;
          if (!t.siepe_ultima_sync) return true;
          return agora - new Date(t.siepe_ultima_sync).getTime() > SETE_DIAS_MS;
        })
        .map((t) => t.id),
    );
  };

  const handleIniciarLote = async () => {
    if (!session?.token || !user?.escola_id || turmasSelecionadas.length === 0) {
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    setStep("running");
    setErrorMsg(null);
    setCurrentIndex(0);
    setEtapaGlobal(
      `Iniciando sincronização de ${turmasSelecionadas.length} turma(s)...`,
    );

    try {
      const res = await sincronizarTurmasEmLoteSiepe({
        token: session.token,
        getToken: async () => {
          // Renova o token caso falte menos de 4 minutos para expirar
          if (session.expiresAt - Date.now() < 4 * 60 * 1000) {
            return await renewSession();
          }
          return session.token;
        },
        escolaId: user.escola_id,
        userId: user.id,
        ano,
        turmas: turmasSelecionadas,
        criarDisciplinasAutomaticamente: criarDisciplinas,
        incluirItinerarios,
        sincronizarMapas,
        signal: controller.signal,
        onUpdate: (itens, idx, etapa) => {
          setItensProgresso(itens);
          setCurrentIndex(idx);
          setEtapaGlobal(etapa);
        },
      });

      setResultado(res);
      setStep("done");

      toast({
        title: res.cancelado
          ? "Sincronização em lote cancelada"
          : "Sincronização em lote concluída",
        description: `${res.turmasConcluidas + res.turmasParciais} de ${res.itens.length} turma(s) atualizada(s) · ${res.totalNotasSalvas} nota(s)/falta(s) · ${res.totalMapasSincronizados} mapa(s).`,
      });

      onSuccess?.();
    } catch (err) {
      if (err instanceof SiepeApiError && err.isSessionExpired) {
        clearLocalSession();
        setAuthError(
          "Sua sessão no SIEPE expirou durante o lote. Entre novamente para continuar as turmas restantes.",
        );
        setStep("auth");
        onSuccess?.();
        return;
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erro inesperado durante a sincronização em lote.",
      );
      setStep("select");
    } finally {
      abortRef.current = null;
    }
  };

  const formatSync = (iso: string | null) => {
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

  const progressoGlobalPct = useMemo(() => {
    if (itensProgresso.length === 0) return 5;
    const finalizadas = itensProgresso.filter((i) =>
      ["concluida", "parcial", "erro", "cancelada"].includes(i.status),
    ).length;
    return Math.min(
      100,
      Math.max(5, Math.round((finalizadas / itensProgresso.length) * 100)),
    );
  }, [itensProgresso]);

  if (!isManager) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white">
          <Layers className="h-4 w-4" />
          Sincronizar Boletins e Faltas em Lote
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpenCheck className="h-5 w-5 text-indigo-600" />
            Sincronizar Boletins e Faltas em Lote (SIEPE)
          </DialogTitle>
          <DialogDescription>
            Selecione quantas turmas desejar e a aplicação importará boletins,
            notas e mapas de faltas automaticamente uma após a outra.
          </DialogDescription>
        </DialogHeader>

        {step === "auth" && (
          <SiepeAuthForm
            onAuthenticate={handleAuthenticate}
            loading={loggingIn}
            externalError={authError}
          />
        )}

        {step === "select" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-md bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
              <span>Conectado ao SIEPE ({session?.roleLabel || "Operador"})</span>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  setStep("auth");
                }}
                className="inline-flex items-center gap-1 font-medium text-emerald-900 hover:underline"
              >
                <LogOut className="h-3.5 w-3.5" />
                Desconectar
              </button>
            </div>

            {errorMsg && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
              </Alert>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="w-28 space-y-1">
                <Label htmlFor="lote-ano" className="text-xs">
                  Ano letivo
                </Label>
                <Input
                  id="lote-ano"
                  type="number"
                  min={2020}
                  max={2035}
                  value={ano}
                  onChange={(e) => setAno(Number(e.target.value))}
                  className="h-8 text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={selecionarTodas}
                >
                  Selecionar todas ({turmas.length})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={selecionarDesatualizadas}
                >
                  Desatualizadas (&gt;7d)
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs text-slate-600"
                  onClick={() => setSelectedIds([])}
                >
                  Limpar
                </Button>
              </div>
            </div>

            {loadingTurmas ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Carregando turmas da escola...
              </div>
            ) : (
              <ScrollArea className="h-60 rounded-lg border border-slate-200 p-2">
                <div className="space-y-1.5">
                  {turmas.map((t) => {
                    const temVinculo =
                      !!t.siepe_turma_id && !!t.siepe_curso_id && !!t.siepe_serie_id;
                    const elegivel = temVinculo || t.matriculas.length > 0;
                    const checked = selectedIds.includes(t.id);

                    return (
                      <label
                        key={t.id}
                        className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs transition-colors ${
                          checked
                            ? "border-indigo-300 bg-indigo-50/60"
                            : "border-slate-100 hover:bg-slate-50"
                        } ${!elegivel ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Checkbox
                            checked={checked}
                            disabled={!elegivel}
                            onCheckedChange={() => elegivel && toggleTurma(t.id)}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {t.nome}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {t.totalAlunos} aluno(s) · {formatSync(t.siepe_ultima_sync)}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {temVinculo ? (
                            <Badge
                              variant="outline"
                              className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] gap-1"
                            >
                              <Link2 className="h-3 w-3" />
                              Vínculo SIEPE
                            </Badge>
                          ) : t.matriculas.length > 0 ? (
                            <Badge
                              variant="outline"
                              className="bg-amber-50 text-amber-800 border-amber-200 text-[10px]"
                            >
                              Por matrículas
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] text-slate-400">
                              Sem alunos
                            </Badge>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </ScrollArea>
            )}

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-slate-800">
                    Sincronizar também Mapas de Frequência (faltas dia a dia)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Atualiza o calendário de faltas e a conciliação automática de atestados.
                  </p>
                </div>
                <Switch
                  checked={sincronizarMapas}
                  onCheckedChange={setSincronizarMapas}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="font-medium text-slate-800">
                  Criar disciplinas ausentes automaticamente
                </p>
                <Switch
                  checked={criarDisciplinas}
                  onCheckedChange={setCriarDisciplinas}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="font-medium text-slate-800">
                  Incluir Itinerários Formativos
                </p>
                <Switch
                  checked={incluirItinerarios}
                  onCheckedChange={setIncluirItinerarios}
                />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={turmasSelecionadas.length === 0}
                onClick={() => void handleIniciarLote()}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
              >
                <Layers className="h-4 w-4" />
                Sincronizar {turmasSelecionadas.length} turma(s)
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "running" && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 truncate pr-2">
                  {etapaGlobal || "Sincronizando turmas..."}
                </span>
                <span className="font-bold tabular-nums text-indigo-700 shrink-0">
                  {currentIndex + 1}/{turmasSelecionadas.length} ({progressoGlobalPct}%)
                </span>
              </div>
              <Progress value={progressoGlobalPct} className="h-2.5" />
            </div>

            <ScrollArea className="h-64 rounded-lg border border-slate-200 p-2">
              <div className="space-y-1.5">
                {itensProgresso.map((item) => (
                  <div
                    key={item.turmaId}
                    className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-white px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {item.status === "processando" && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 shrink-0" />
                      )}
                      {item.status === "concluida" && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      )}
                      {item.status === "parcial" && (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      )}
                      {item.status === "erro" && (
                        <XCircle className="h-3.5 w-3.5 text-red-600 shrink-0" />
                      )}
                      {(item.status === "aguardando" ||
                        item.status === "cancelada") && (
                        <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="font-semibold text-slate-800 shrink-0">
                        {item.turmaNome}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 truncate max-w-[60%] text-right">
                      {item.etapa}
                    </span>
                  </div>
                ))}
              </div>
            </ScrollArea>

            <DialogFooter>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => abortRef.current?.abort()}
              >
                Cancelar lote (mantém turmas já salvas)
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "done" && resultado && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5">
                <p className="text-xl font-bold text-emerald-700 tabular-nums">
                  {resultado.turmasConcluidas + resultado.turmasParciais}
                </p>
                <p className="text-[11px] text-emerald-800">Turmas sincronizadas</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-xl font-bold text-slate-800 tabular-nums">
                  {resultado.totalAlunosProcessados}
                </p>
                <p className="text-[11px] text-slate-600">Alunos processados</p>
              </div>
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2.5">
                <p className="text-xl font-bold text-indigo-700 tabular-nums">
                  {resultado.totalNotasSalvas}
                </p>
                <p className="text-[11px] text-indigo-800">Notas / faltas salvas</p>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-2.5">
                <p className="text-xl font-bold text-blue-700 tabular-nums">
                  {resultado.totalMapasSincronizados}
                </p>
                <p className="text-[11px] text-blue-800">Mapas atualizados</p>
              </div>
            </div>

            {resultado.totalConflitosTurma > 0 && (
              <Alert className="border-amber-300 bg-amber-50">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                <AlertDescription className="text-xs text-amber-900">
                  <strong>{resultado.totalConflitosTurma} conflito(s) de turma</strong>{" "}
                  foram bloqueados automaticamente para evitar vazamento de dados entre turmas.
                </AlertDescription>
              </Alert>
            )}

            <ScrollArea className="h-52 rounded-lg border border-slate-200 p-2">
              <div className="space-y-1.5">
                {resultado.itens.map((item) => (
                  <div
                    key={item.turmaId}
                    className="rounded-md border border-slate-100 bg-white px-3 py-2 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {item.turmaNome}
                      </span>
                      <Badge
                        variant="outline"
                        className={
                          item.status === "concluida"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]"
                            : item.status === "parcial"
                              ? "bg-amber-50 text-amber-800 border-amber-200 text-[10px]"
                              : item.status === "erro"
                                ? "bg-red-50 text-red-700 border-red-200 text-[10px]"
                                : "text-[10px]"
                        }
                      >
                        {item.status === "concluida"
                          ? "Concluída"
                          : item.status === "parcial"
                            ? "Parcial"
                            : item.status === "erro"
                              ? "Erro"
                              : "Cancelada"}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500">{item.etapa}</p>
                    {item.erros.length > 0 && (
                      <p className="text-[11px] text-red-600">
                        {item.erros.slice(0, 2).join(" · ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>

            <DialogFooter>
              <Button
                type="button"
                onClick={() => void handleOpenChange(false)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Concluir
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
