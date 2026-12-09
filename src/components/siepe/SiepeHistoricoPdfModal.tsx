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
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FileDown, Loader2, AlertCircle, CheckCircle2, Link2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useSiepeSession } from "@/hooks/useSiepeSession";
import { anoLetivoService } from "@/domains/anoLetivo";
import {
  siepeClient,
  SiepeApiError,
  type HistoricoTurmaPdfResult,
  type SiepeOptionItem,
} from "@/domains/siepe";
import { SiepeAuthForm } from "./SiepeAuthForm";

interface SiepeHistoricoPdfModalProps {
  turmaId?: string;
  turmaNome?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface TurmaSiepeLink {
  siepe_turma_id: string | null;
  siepe_curso_id: string | null;
  siepe_serie_id: string | null;
}

function triggerBase64PdfDownload(base64: string, filename: string) {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function SiepeHistoricoPdfModal({
  turmaId,
  turmaNome,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: SiepeHistoricoPdfModalProps) {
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
  const [step, setStep] = useState<"auth" | "select" | "running" | "done">("auth");
  const [authError, setAuthError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [ano, setAno] = useState<number>(new Date().getFullYear());
  const [turmaLink, setTurmaLink] = useState<TurmaSiepeLink | null>(null);
  const [somenteMatriculados, setSomenteMatriculados] = useState(true);

  // Seleção de vínculo quando a turma local (ex: "1 ano B") ainda não tem siepe_turma_id
  const [cursos, setCursos] = useState<SiepeOptionItem[]>([]);
  const [series, setSeries] = useState<SiepeOptionItem[]>([]);
  const [turmas, setTurmas] = useState<SiepeOptionItem[]>([]);
  const [cursoId, setCursoId] = useState("");
  const [serieId, setSerieId] = useState("");
  const [siepeTurmaId, setSiepeTurmaId] = useState("");
  const [loadingSelect, setLoadingSelect] = useState(false);

  const [progressLabel, setProgressLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [downloadedName, setDownloadedName] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open || !user?.escola_id || !turmaId) return;

    anoLetivoService
      .getAtivo(user.escola_id)
      .then((ativo) => {
        if (ativo?.ano) setAno(ativo.ano);
      })
      .catch(() => {});

    (supabase as any)
      .from("turmas")
      .select("siepe_turma_id, siepe_curso_id, siepe_serie_id")
      .eq("id", turmaId)
      .maybeSingle()
      .then(({ data }: { data: TurmaSiepeLink | null }) => {
        setTurmaLink(data || null);
      })
      .catch(() => {});
  }, [open, turmaId, user?.escola_id]);

  // Se já existe sessão SIEPE ativa na aba, pula a tela de login ao abrir
  useEffect(() => {
    if (!open || !isConnected || step !== "auth" || !session?.token) return;
    if (
      turmaLink?.siepe_turma_id &&
      turmaLink?.siepe_curso_id &&
      turmaLink?.siepe_serie_id
    ) {
      setStep("select");
    } else {
      setStep("select");
      if (cursos.length === 0) {
        void carregarCursos(session.token, ano);
      }
    }
  }, [open, isConnected, step, session?.token, turmaLink, ano]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenChange = async (nextOpen: boolean) => {
    if (!nextOpen) {
      abortRef.current?.abort();
      if (!isSharedSession) {
        await logout();
      }
      setStep(isConnected ? "select" : "auth");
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
      setDownloadedName("");
    }
    setOpen(nextOpen);
  };

  const handleApiError = (err: unknown, fallbackStep: "auth" | "select") => {
    if (err instanceof SiepeApiError && err.isSessionExpired) {
      clearLocalSession();
      setAuthError("Sua sessão no SIEPE expirou. Entre novamente.");
      setStep("auth");
      return;
    }
    setErrorMsg(
      err instanceof Error ? err.message : "Erro ao gerar histórico PDF.",
    );
    setStep(fallbackStep);
  };

  const executarGeracaoPdf = async (
    token: string,
    params: {
      cursoId: string;
      serieId: string;
      siepeTurmaId: string;
      cursoLabel?: string;
      serieLabel?: string;
      turmaLabel?: string;
    },
  ) => {
    const controller = new AbortController();
    abortRef.current = controller;

    setStep("running");
    setErrorMsg(null);
    setProgressPct(10);
    setProgressLabel("Iniciando geração do PDF único no SIEPE...");

    try {
      const job = await siepeClient.iniciarHistoricoTurmaPdf(token, {
        ano,
        curso_id: params.cursoId,
        serie_id: params.serieId,
        turma_id: params.siepeTurmaId,
        curso_label: params.cursoLabel || "",
        serie_label: params.serieLabel || "",
        turma_label: params.turmaLabel || turmaNome || "",
        somente_matriculados: somenteMatriculados,
      });

      await siepeClient.aguardarJob<HistoricoTurmaPdfResult>(token, job.job_id, {
        intervalMs: 1800,
        signal: controller.signal,
        onProgress: (prog) => {
          const pct =
            prog.total > 0
              ? Math.min(85, Math.round((prog.done / prog.total) * 85))
              : 25;
          setProgressPct(Math.max(15, pct));
          setProgressLabel(prog.current_label || "Gerando histórico PDF...");
        },
      });

      setProgressLabel("Baixando PDF gerado...");
      setProgressPct(95);

      const pdf = await siepeClient.baixarHistoricoTurmaPdf(token, job.job_id);

      triggerBase64PdfDownload(pdf.content_base64, pdf.filename);
      setDownloadedName(pdf.filename);
      setProgressPct(100);
      setStep("done");

      toast({
        title: "Histórico PDF baixado",
        description: `Arquivo ${pdf.filename} gerado diretamente do SIEPE.`,
      });
    } catch (err) {
      if (!(err instanceof SiepeApiError && err.code === "cancelled")) {
        handleApiError(err, "select");
      }
    } finally {
      abortRef.current = null;
      if (!isSharedSession) {
        await logout();
      }
    }
  };

  const carregarCursos = async (token: string, targetAno: number) => {
    setLoadingSelect(true);
    setErrorMsg(null);
    setCursos([]);
    setSeries([]);
    setTurmas([]);
    setCursoId("");
    setSerieId("");
    setSiepeTurmaId("");
    try {
      const res = await siepeClient.listarCursos(token, targetAno);
      setCursos(res.items || []);
    } catch (err) {
      handleApiError(err, "select");
    } finally {
      setLoadingSelect(false);
    }
  };

  const handleAuthenticate = async (loginStr: string, password: string) => {
    setAuthError(null);
    setErrorMsg(null);
    const nextSession = await login(loginStr, password);

    if (
      turmaLink?.siepe_turma_id &&
      turmaLink?.siepe_curso_id &&
      turmaLink?.siepe_serie_id
    ) {
      await executarGeracaoPdf(nextSession.token, {
        cursoId: turmaLink.siepe_curso_id,
        serieId: turmaLink.siepe_serie_id,
        siepeTurmaId: turmaLink.siepe_turma_id,
      });
    } else {
      setStep("select");
      await carregarCursos(nextSession.token, ano);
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
      handleApiError(err, "select");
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
      handleApiError(err, "select");
    } finally {
      setLoadingSelect(false);
    }
  };

  const handleVincularEGerar = async () => {
    if (!session?.token || !cursoId || !serieId || !siepeTurmaId) return;

    // Salva o vínculo na turma local (mantendo o nome local, ex: "1 ano B")
    if (turmaId) {
      await (supabase as any)
        .from("turmas")
        .update({
          siepe_turma_id: siepeTurmaId,
          siepe_curso_id: cursoId,
          siepe_serie_id: serieId,
        })
        .eq("id", turmaId);

      setTurmaLink({
        siepe_turma_id: siepeTurmaId,
        siepe_curso_id: cursoId,
        siepe_serie_id: serieId,
      });
    }

    const cursoLabel = cursos.find((c) => c.id === cursoId)?.nome || "";
    const serieLabel = series.find((s) => s.id === serieId)?.nome || "";
    const siepeTurmaLabel = turmas.find((t) => t.id === siepeTurmaId)?.nome || turmaNome;
    await executarGeracaoPdf(session.token, {
      cursoId,
      serieId,
      siepeTurmaId,
      cursoLabel,
      serieLabel,
      turmaLabel: siepeTurmaLabel,
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {!isControlled && (
        <DialogTrigger asChild>
          <Button
            variant="outline"
            className="gap-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            title="Gerar PDF único com o histórico da turma pelo SIEPE"
          >
            <FileDown className="h-4 w-4 text-indigo-600" />
            Histórico PDF
          </Button>
        </DialogTrigger>
      )}

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileDown className="h-5 w-5 text-indigo-600" />
            Histórico Único da Turma (PDF SIEPE)
          </DialogTitle>
          <DialogDescription>
            Gera um PDF único ordenado conforme o SIEPE para{" "}
            <strong>{turmaNome || "esta turma"}</strong>.
          </DialogDescription>
        </DialogHeader>

        {step === "auth" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-md border bg-slate-50 p-3 text-xs">
              <Label htmlFor="siepe-pdf-mat" className="cursor-pointer font-normal">
                Incluir somente alunos matriculados (ignorar transferidos)
              </Label>
              <Switch
                id="siepe-pdf-mat"
                checked={somenteMatriculados}
                onCheckedChange={setSomenteMatriculados}
              />
            </div>

            {errorMsg && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
              </Alert>
            )}

            <SiepeAuthForm
              onAuthenticate={handleAuthenticate}
              loading={loggingIn}
              externalError={authError}
            />
          </div>
        )}

        {step === "select" && (
          <div className="space-y-4">
            <div className="rounded-md border border-indigo-100 bg-indigo-50/70 p-3 text-xs text-indigo-900 flex gap-2">
              <Link2 className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
              <p>
                Selecione a turma correspondente no SIEPE para vincular à{" "}
                <strong>{turmaNome}</strong>. O nome local não será alterado e nas
                próximas vezes o download será em 1 clique.
              </p>
            </div>

            {errorMsg && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Ano</Label>
                <Input
                  type="number"
                  value={ano}
                  onChange={(e) => setAno(Number(e.target.value))}
                  className="h-9"
                />
              </div>
              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Curso no SIEPE</Label>
                <Select
                  value={cursoId}
                  onValueChange={handleCursoChange}
                  disabled={loadingSelect || cursos.length === 0}
                >
                  <SelectTrigger className="h-9">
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
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Série no SIEPE</Label>
                <Select
                  value={serieId}
                  onValueChange={handleSerieChange}
                  disabled={!cursoId || loadingSelect || series.length === 0}
                >
                  <SelectTrigger className="h-9">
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
              <div className="space-y-1">
                <Label className="text-xs">Turma no SIEPE</Label>
                <Select
                  value={siepeTurmaId}
                  onValueChange={setSiepeTurmaId}
                  disabled={!serieId || loadingSelect || turmas.length === 0}
                >
                  <SelectTrigger className="h-9">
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

            <DialogFooter>
              <Button variant="outline" onClick={() => handleOpenChange(false)}>
                Cancelar
              </Button>
              <Button
                disabled={!cursoId || !serieId || !siepeTurmaId || loadingSelect}
                onClick={handleVincularEGerar}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Vincular e Gerar PDF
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
                Aguarde enquanto o SIEPE gera o PDF ({progressPct}%)...
              </p>
            </div>
            <Progress value={progressPct} className="h-2" />
          </div>
        )}

        {step === "done" && (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <div className="text-xs space-y-0.5">
                <p className="font-semibold text-sm">Download concluído!</p>
                <p>Arquivo: {downloadedName}</p>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => handleOpenChange(false)}>Fechar</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
