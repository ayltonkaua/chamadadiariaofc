import React, { useEffect, useRef, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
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
  BookOpenCheck,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Link2,
  LogOut,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useSiepeSession } from "@/hooks/useSiepeSession";
import { supabase } from "@/integrations/supabase/client";
import { anoLetivoService } from "@/domains/anoLetivo";
import {
  siepeClient,
  SiepeApiError,
  sincronizarBoletimTurmaSiepe,
  sincronizarMapasTurmaSiepe,
  type ImportBoletimSiepeResult,
  type SiepeOptionItem,
} from "@/domains/siepe";
import { SiepeAuthForm } from "./SiepeAuthForm";

interface SiepeImportBoletimModalProps {
  turmaId?: string;
  turmaNome?: string;
  matriculasLocais?: string[];
  onSuccess?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

type Step = "auth" | "config" | "running" | "done";

interface TurmaSiepeLink {
  siepe_turma_id: string | null;
  siepe_curso_id: string | null;
  siepe_serie_id: string | null;
}

export function SiepeImportBoletimModal({
  turmaId,
  turmaNome,
  matriculasLocais = [],
  onSuccess,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: SiepeImportBoletimModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { session, isConnected, loggingIn, login, logout, clearLocalSession, isSharedSession } =
    useSiepeSession("operador");

  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next);
    controlledOnOpenChange?.(next);
  };
  const [step, setStep] = useState<Step>("auth");
  const [authError, setAuthError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [ano, setAno] = useState<number>(new Date().getFullYear());
  const [turmaLink, setTurmaLink] = useState<TurmaSiepeLink | null>(null);
  const [modoConsulta, setModoConsulta] = useState<"vinculo" | "matriculas" | "manual">("matriculas");

  // Seleção manual caso a turma não tenha vínculo e gestor prefira escolher no SIEPE
  const [cursos, setCursos] = useState<SiepeOptionItem[]>([]);
  const [series, setSeries] = useState<SiepeOptionItem[]>([]);
  const [turmas, setTurmas] = useState<SiepeOptionItem[]>([]);
  const [cursoId, setCursoId] = useState("");
  const [serieId, setSerieId] = useState("");
  const [siepeTurmaId, setSiepeTurmaId] = useState("");
  const [loadingSelect, setLoadingSelect] = useState(false);

  // Opções
  const [criarDisciplinas, setCriarDisciplinas] = useState(true);
  const [incluirItinerarios, setIncluirItinerarios] = useState(true);
  const [sincronizarMapas, setSincronizarMapas] = useState(true);
  const [mapasSincronizadosCount, setMapasSincronizadosCount] = useState(0);

  // Progresso
  const [progressLabel, setProgressLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [resultado, setResultado] = useState<ImportBoletimSiepeResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Verifica se a turma já possui vínculo SIEPE e ano letivo ativo
  useEffect(() => {
    if (!open || !user?.escola_id) return;

    anoLetivoService
      .getAtivo(user.escola_id)
      .then((ativo) => {
        if (ativo?.ano) setAno(ativo.ano);
      })
      .catch(() => {});

    if (turmaId) {
      (supabase as any)
        .from("turmas")
        .select("siepe_turma_id, siepe_curso_id, siepe_serie_id")
        .eq("id", turmaId)
        .maybeSingle()
        .then(({ data }: { data: TurmaSiepeLink | null }) => {
          if (data?.siepe_turma_id && data?.siepe_curso_id && data?.siepe_serie_id) {
            setTurmaLink(data);
            setModoConsulta("vinculo");
          } else {
            setTurmaLink(null);
            setModoConsulta(matriculasLocais.length > 0 ? "matriculas" : "manual");
          }
        })
        .catch(() => {});
    }
  }, [open, turmaId, user?.escola_id, matriculasLocais.length]);

  // Se já existe sessão SIEPE ativa na aba, pula a tela de login ao abrir!
  useEffect(() => {
    if (open && isConnected && step === "auth") {
      setStep("config");
      if (modoConsulta === "manual" && cursos.length === 0 && session?.token) {
        void carregarCursosManuais(session.token, ano);
      }
    }
  }, [open, isConnected, step, modoConsulta, cursos.length, session?.token, ano]);

  const resetState = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStep(isConnected ? "config" : "auth");
    setAuthError(null);
    setErrorMsg(null);
    setCursos([]);
    setSeries([]);
    setTurmas([]);
    setCursoId("");
    setSerieId("");
    setSiepeTurmaId("");
    setProgressLabel("");
    setProgressPct(0);
    setResultado(null);
    setMapasSincronizadosCount(0);
  };

  const handleOpenChange = async (nextOpen: boolean) => {
    if (!nextOpen) {
      abortRef.current?.abort();
      if (!isSharedSession) {
        await logout();
      }
      resetState();
    }
    setOpen(nextOpen);
  };

  const handleApiError = (err: unknown) => {
    if (err instanceof SiepeApiError && err.isSessionExpired) {
      clearLocalSession();
      setAuthError("Sua sessão no SIEPE expirou. Entre novamente.");
      setStep("auth");
      return;
    }
    setErrorMsg(
      err instanceof Error ? err.message : "Erro ao consultar boletins no SIEPE.",
    );
  };

  const carregarCursosManuais = async (token: string, targetAno: number) => {
    setLoadingSelect(true);
    try {
      const res = await siepeClient.listarCursos(token, targetAno);
      setCursos(res.items || []);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingSelect(false);
    }
  };

  const handleAuthenticate = async (loginStr: string, password: string) => {
    setAuthError(null);
    const nextSession = await login(loginStr, password);
    setStep("config");
    if (modoConsulta === "manual") {
      await carregarCursosManuais(nextSession.token, ano);
    }
  };

  const handleModoChange = async (nextModo: "vinculo" | "matriculas" | "manual") => {
    setModoConsulta(nextModo);
    setErrorMsg(null);
    if (nextModo === "manual" && cursos.length === 0 && session?.token) {
      await carregarCursosManuais(session.token, ano);
    }
  };

  const handleCursoChange = async (nextCursoId: string) => {
    if (!session?.token) return;
    setCursoId(nextCursoId);
    setSerieId("");
    setSiepeTurmaId("");
    setSeries([]);
    setTurmas([]);
    setLoadingSelect(true);
    try {
      const res = await siepeClient.listarSeries(session.token, ano, nextCursoId);
      setSeries(res.items || []);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingSelect(false);
    }
  };

  const handleSerieChange = async (nextSerieId: string) => {
    if (!session?.token) return;
    setSerieId(nextSerieId);
    setSiepeTurmaId("");
    setTurmas([]);
    setLoadingSelect(true);
    try {
      const res = await siepeClient.listarTurmas(
        session.token,
        ano,
        cursoId,
        nextSerieId,
      );
      setTurmas(res.items || []);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingSelect(false);
    }
  };

  const canStart =
    modoConsulta === "vinculo"
      ? !!turmaLink?.siepe_turma_id
      : modoConsulta === "matriculas"
        ? matriculasLocais.length > 0
        : !!cursoId && !!serieId && !!siepeTurmaId;

  const handleIniciarImportacao = async () => {
    if (!session?.token || !user?.escola_id || !canStart) return;

    const controller = new AbortController();
    abortRef.current = controller;

    setStep("running");
    setErrorMsg(null);
    setProgressLabel("Iniciando coleta de boletins no SIEPE...");
    setProgressPct(5);

    try {
      const payload =
        modoConsulta === "vinculo" && turmaLink
          ? {
              ano,
              curso: turmaLink.siepe_curso_id || undefined,
              serie: turmaLink.siepe_serie_id || undefined,
              turma: turmaLink.siepe_turma_id || undefined,
              incluir_transferidos: false,
              incluir_itinerarios: incluirItinerarios,
            }
          : modoConsulta === "matriculas"
            ? {
                ano,
                matriculas: matriculasLocais,
                incluir_transferidos: false,
                incluir_itinerarios: incluirItinerarios,
              }
            : {
                ano,
                curso: cursoId,
                serie: serieId,
                turma: siepeTurmaId,
                incluir_transferidos: false,
                incluir_itinerarios: incluirItinerarios,
              };

      // 1. Dispara job assíncrono na API SIEPE
      const job = await siepeClient.iniciarJobBoletim(session.token, payload);

      // 2. Polling a cada 1.8s acompanhando o progresso em tempo real
      const boletimLote = await siepeClient.aguardarJob(
        session.token,
        job.job_id,
        {
          intervalMs: 1800,
          signal: controller.signal,
          onProgress: (prog) => {
            const pct =
              prog.total > 0
                ? Math.min(80, Math.round((prog.done / prog.total) * 80))
                : 15;
            setProgressPct(Math.max(10, pct));
            setProgressLabel(
              prog.current_label ||
                `Coletando boletins (${prog.done}/${prog.total})...`,
            );
          },
        },
      );

      // 3. Se selecionou turma manualmente, salva vínculo para futuras sincronizações
      if (modoConsulta === "manual" && turmaId && siepeTurmaId) {
        await (supabase as any)
          .from("turmas")
          .update({
            siepe_turma_id: siepeTurmaId,
            siepe_curso_id: cursoId,
            siepe_serie_id: serieId,
          })
          .eq("id", turmaId);
      }

      // 4. Persiste notas e faltas no Supabase
      const syncResult = await sincronizarBoletimTurmaSiepe({
        escolaId: user.escola_id,
        userId: user.id,
        turmaId,
        ano,
        boletimLote,
        criarDisciplinasAutomaticamente: criarDisciplinas,
        incluirItinerarios,
        onProgress: (label, current, total) => {
          setProgressLabel(label);
          setProgressPct(
            sincronizarMapas
              ? 60 + Math.round((current / Math.max(total, 1)) * 15)
              : 80 + Math.round((current / Math.max(total, 1)) * 20),
          );
        },
      });

      // 5. Opcional: Sincroniza o Mapa de Frequência em lote de cada aluno da turma (cache 0ms)
      let mapasCount = 0;
      if (sincronizarMapas && turmaId && !controller.signal.aborted) {
        const mapaRes = await sincronizarMapasTurmaSiepe({
          token: session.token,
          escolaId: user.escola_id,
          userId: user.id,
          turmaId,
          ano,
          signal: controller.signal,
          onProgress: (label, done, total) => {
            setProgressLabel(label);
            setProgressPct(75 + Math.round((done / Math.max(total, 1)) * 25));
          },
        });
        mapasCount = mapaRes.alunosSincronizados;
        if (mapaRes.erros.length > 0) {
          syncResult.erros.push(...mapaRes.erros);
        }
      }
      setMapasSincronizadosCount(mapasCount);

      setResultado(syncResult);
      setStep("done");

      toast({
        title: "Sincronização SIEPE concluída",
        description:
          mapasCount > 0
            ? `${syncResult.notasSalvas} notas/faltas e ${mapasCount} mapa(s) de frequência atualizados.`
            : `${syncResult.notasSalvas} registro(s) de notas/faltas salvos para ${syncResult.alunosProcessados} aluno(s).`,
      });

      onSuccess?.();
    } catch (err) {
      if (err instanceof SiepeApiError && err.code === "cancelled") {
        setStep("config");
        return;
      }
      handleApiError(err);
      if (!(err instanceof SiepeApiError && err.isSessionExpired)) {
        setStep("config");
      }
    } finally {
      abortRef.current = null;
      if (!isSharedSession) {
        await logout();
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {!isControlled && (
        <DialogTrigger asChild>
          <Button
            variant="outline"
            className="gap-2 border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-800"
          >
            <BookOpenCheck className="h-4 w-4" />
            Boletins SIEPE
          </Button>
        </DialogTrigger>
      )}

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpenCheck className="h-5 w-5 text-indigo-600" />
            Importar Boletins e Faltas do SIEPE
          </DialogTitle>
          <DialogDescription>
            {turmaNome
              ? `Sincronize notas (1º ao 3º trimestre) e faltas (FJ/FNJ) da turma ${turmaNome}.`
              : "Sincronize notas e faltas por disciplina diretamente do SIEPE."}
          </DialogDescription>
        </DialogHeader>

        {step === "auth" && (
          <SiepeAuthForm
            onAuthenticate={handleAuthenticate}
            loading={loggingIn}
            externalError={authError}
          />
        )}

        {step === "config" && (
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="siepe-boletim-ano">Ano Letivo</Label>
                <Input
                  id="siepe-boletim-ano"
                  type="number"
                  min={2020}
                  max={2035}
                  value={ano}
                  onChange={(e) => setAno(Number(e.target.value))}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Modo de busca</Label>
                <Select
                  value={modoConsulta}
                  onValueChange={(v) =>
                    handleModoChange(v as "vinculo" | "matriculas" | "manual")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {turmaLink?.siepe_turma_id && (
                      <SelectItem value="vinculo">
                        Turma vinculada ao SIEPE (1 clique)
                      </SelectItem>
                    )}
                    {matriculasLocais.length > 0 && (
                      <SelectItem value="matriculas">
                        Matrículas desta turma ({matriculasLocais.length} alunos)
                      </SelectItem>
                    )}
                    <SelectItem value="manual">
                      Selecionar curso/série/turma no SIEPE
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {modoConsulta === "vinculo" && turmaLink && (
              <div className="rounded-md border border-indigo-100 bg-indigo-50/60 p-3 text-xs text-indigo-900 flex items-center gap-2">
                <Link2 className="h-4 w-4 text-indigo-600 shrink-0" />
                <span>
                  Turma já vinculada ao SIEPE (ID {turmaLink.siepe_turma_id}). Basta
                  clicar em <strong>Iniciar Sincronização</strong>.
                </span>
              </div>
            )}

            {modoConsulta === "manual" && (
              <div className="space-y-3 rounded-md border p-3 bg-slate-50/70">
                <div className="space-y-1.5">
                  <Label>Curso</Label>
                  <Select
                    value={cursoId}
                    onValueChange={handleCursoChange}
                    disabled={loadingSelect || cursos.length === 0}
                  >
                    <SelectTrigger className="bg-white">
                      <SelectValue placeholder="Selecione o curso" />
                    </SelectTrigger>
                    <SelectContent>
                      {cursos.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Série</Label>
                    <Select
                      value={serieId}
                      onValueChange={handleSerieChange}
                      disabled={!cursoId || loadingSelect || series.length === 0}
                    >
                      <SelectTrigger className="bg-white">
                        <SelectValue placeholder="Selecione a série" />
                      </SelectTrigger>
                      <SelectContent>
                        {series.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Turma no SIEPE</Label>
                    <Select
                      value={siepeTurmaId}
                      onValueChange={setSiepeTurmaId}
                      disabled={!serieId || loadingSelect || turmas.length === 0}
                    >
                      <SelectTrigger className="bg-white">
                        <SelectValue placeholder="Selecione a turma" />
                      </SelectTrigger>
                      <SelectContent>
                        {turmas.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-md border bg-slate-50 p-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="siepe-auto-disc" className="cursor-pointer font-normal">
                  Criar disciplinas ausentes automaticamente
                </Label>
                <Switch
                  id="siepe-auto-disc"
                  checked={criarDisciplinas}
                  onCheckedChange={setCriarDisciplinas}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="siepe-itinerarios" className="cursor-pointer font-normal">
                  Incluir Itinerários Formativos (Novo Ensino Médio)
                </Label>
                <Switch
                  id="siepe-itinerarios"
                  checked={incluirItinerarios}
                  onCheckedChange={setIncluirItinerarios}
                />
              </div>

              {turmaId && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200">
                  <div>
                    <Label htmlFor="siepe-sync-mapas" className="cursor-pointer font-medium text-slate-800">
                      Sincronizar também Mapa de Frequência da turma
                    </Label>
                    <p className="text-[11px] text-slate-500">
                      Salva o mapa completo no cache (abertura instantânea e conciliação de atestados).
                    </p>
                  </div>
                  <Switch
                    id="siepe-sync-mapas"
                    checked={sincronizarMapas}
                    onCheckedChange={setSincronizarMapas}
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={!canStart}
                onClick={handleIniciarImportacao}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Iniciar Sincronização
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "running" && (
          <div className="py-8 space-y-4 text-center">
            <Loader2 className="h-9 w-9 animate-spin text-indigo-600 mx-auto" />
            <div className="space-y-1">
              <p className="font-medium text-slate-800">{progressLabel}</p>
              <p className="text-xs text-slate-500">
                Consultando boletins em lote no SIEPE... ({progressPct}%)
              </p>
            </div>
            <Progress value={progressPct} className="h-2" />
          </div>
        )}

        {step === "done" && resultado && (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm text-emerald-900">
                <p className="font-semibold">
                  Boletins sincronizados com sucesso!
                </p>
                <ul className="text-xs space-y-0.5 list-disc list-inside">
                  <li>
                    Alunos processados: <strong>{resultado.alunosProcessados}</strong>
                  </li>
                  <li>
                    Notas/faltas salvas: <strong>{resultado.notasSalvas}</strong>
                  </li>
                  {mapasSincronizadosCount > 0 && (
                    <li>
                      Mapas de frequência salvos em cache:{" "}
                      <strong>{mapasSincronizadosCount}</strong>
                    </li>
                  )}
                  {resultado.disciplinasCriadas.length > 0 && (
                    <li>
                      Disciplinas criadas automaticamente:{" "}
                      <strong>{resultado.disciplinasCriadas.length}</strong> (
                      {resultado.disciplinasCriadas.slice(0, 4).join(", ")}
                      {resultado.disciplinasCriadas.length > 4 ? "..." : ""})
                    </li>
                  )}
                </ul>
              </div>
            </div>

            {resultado.alunosNaoEncontrados.length > 0 && (
              <ScrollArea className="h-24 rounded-md border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-900 mb-1">
                  Alunos do SIEPE não encontrados localmente (
                  {resultado.alunosNaoEncontrados.length}):
                </p>
                <ul className="text-xs text-amber-800 space-y-0.5">
                  {resultado.alunosNaoEncontrados.map((nome, idx) => (
                    <li key={idx}>• {nome}</li>
                  ))}
                </ul>
              </ScrollArea>
            )}

            {resultado.erros.length > 0 && (
              <ScrollArea className="h-24 rounded-md border border-red-200 bg-red-50 p-3">
                <p className="text-xs font-semibold text-red-900 mb-1">
                  Erros ({resultado.erros.length}):
                </p>
                <ul className="text-xs text-red-800 space-y-0.5">
                  {resultado.erros.map((err, idx) => (
                    <li key={idx}>• {err}</li>
                  ))}
                </ul>
              </ScrollArea>
            )}

            <DialogFooter>
              <Button onClick={() => handleOpenChange(false)}>Fechar</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
