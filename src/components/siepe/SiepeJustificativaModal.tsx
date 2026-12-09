import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Send,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useSiepeSession } from "@/hooks/useSiepeSession";
import {
  siepeClient,
  SiepeApiError,
  type SiepeGestaoAlunoItem,
  type SiepeGestaoOptionItem,
  type SiepeJustificativaMotivo,
  type SiepeJustificativaPreviewResponse,
} from "@/domains/siepe";
import { SiepeAuthForm } from "./SiepeAuthForm";

export interface AtestadoParaSiepe {
  id: string;
  alunoNome: string;
  dataInicio: string; // YYYY-MM-DD
  dataFim: string; // YYYY-MM-DD
  descricao: string;
}

interface SiepeJustificativaModalProps {
  atestado: AtestadoParaSiepe | null;
  onClose: () => void;
}

function optionValue(item: SiepeGestaoOptionItem): string {
  return String(item.value ?? item.id ?? "");
}

function optionLabel(item: SiepeGestaoOptionItem): string {
  return String(item.label ?? item.nome ?? item.value ?? item.id ?? "");
}

function normalizar(texto: string): string {
  return (texto || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function SiepeJustificativaModal({
  atestado,
  onClose,
}: SiepeJustificativaModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { session, loggingIn, login, logout, clearLocalSession } =
    useSiepeSession("operador");

  const [step, setStep] = useState<"auth" | "form" | "preview" | "done">("auth");
  const [authError, setAuthError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [ano, setAno] = useState<number>(new Date().getFullYear());
  const [cursos, setCursos] = useState<SiepeGestaoOptionItem[]>([]);
  const [series, setSeries] = useState<SiepeGestaoOptionItem[]>([]);
  const [turmas, setTurmas] = useState<SiepeGestaoOptionItem[]>([]);
  const [alunosSiepe, setAlunosSiepe] = useState<SiepeGestaoAlunoItem[]>([]);
  const [motivos, setMotivos] = useState<SiepeJustificativaMotivo[]>([]);

  const [cursoValue, setCursoValue] = useState("");
  const [serieId, setSerieId] = useState("");
  const [turmaValue, setTurmaValue] = useState("");
  const [studentId, setStudentId] = useState("");
  const [motivoId, setMotivoId] = useState("");
  const [atividadeCompensatoria, setAtividadeCompensatoria] = useState(false);
  const [observacao, setObservacao] = useState(atestado?.descricao || "");

  const [loadingStep, setLoadingStep] = useState(false);
  const [previewData, setPreviewData] =
    useState<SiepeJustificativaPreviewResponse["data"] | null>(null);

  const resetAndClose = async () => {
    await logout();
    setStep("auth");
    setAuthError(null);
    setErrorMsg(null);
    setCursos([]);
    setSeries([]);
    setTurmas([]);
    setAlunosSiepe([]);
    setMotivos([]);
    setCursoValue("");
    setSerieId("");
    setTurmaValue("");
    setStudentId("");
    setMotivoId("");
    setPreviewData(null);
    onClose();
  };

  const handleApiError = (err: unknown) => {
    if (err instanceof SiepeApiError && err.isSessionExpired) {
      clearLocalSession();
      setAuthError("Sua sessão no SIEPE expirou. Entre novamente.");
      setStep("auth");
      return;
    }
    setErrorMsg(err instanceof Error ? err.message : "Erro ao comunicar com o SIEPE.");
  };

  const handleAuthenticate = async (loginStr: string, password: string) => {
    setAuthError(null);
    setObservacao(atestado?.descricao || "");
    const nextSession = await login(loginStr, password);
    setStep("form");
    setLoadingStep(true);
    try {
      const res = await siepeClient.listarCursosGestao(nextSession.token, ano);
      setCursos(res.items || []);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStep(false);
    }
  };

  const handleCursoChange = async (nextCurso: string) => {
    if (!session?.token) return;
    setCursoValue(nextCurso);
    setSerieId("");
    setTurmaValue("");
    setStudentId("");
    setMotivoId("");
    setSeries([]);
    setTurmas([]);
    setAlunosSiepe([]);
    setMotivos([]);
    setLoadingStep(true);
    try {
      const res = await siepeClient.listarSeriesGestao(session.token, ano, nextCurso);
      setSeries(res.items || []);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStep(false);
    }
  };

  const handleSerieChange = async (nextSerie: string) => {
    if (!session?.token) return;
    setSerieId(nextSerie);
    setTurmaValue("");
    setStudentId("");
    setMotivoId("");
    setTurmas([]);
    setAlunosSiepe([]);
    setMotivos([]);
    setLoadingStep(true);
    try {
      const res = await siepeClient.listarTurmasGestao(
        session.token,
        ano,
        cursoValue,
        nextSerie,
      );
      setTurmas(res.items || []);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStep(false);
    }
  };

  const carregarContextoDoAluno = async (
    token: string,
    targetStudentId: string,
    targetTurmaValue: string,
  ) => {
    setLoadingStep(true);
    setErrorMsg(null);
    try {
      const ctx = await siepeClient.carregarContextoJustificativa(token, {
        student_id: targetStudentId,
        ano,
        curso_value: cursoValue,
        serie_id: serieId,
        turma_value: targetTurmaValue,
      });
      const list = ctx.data?.motivos || [];
      setMotivos(list);
      if (list.length > 0) {
        setMotivoId(String(list[0].id));
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStep(false);
    }
  };

  const handleTurmaChange = async (nextTurma: string) => {
    if (!session?.token) return;
    setTurmaValue(nextTurma);
    setStudentId("");
    setMotivoId("");
    setAlunosSiepe([]);
    setMotivos([]);
    setLoadingStep(true);
    try {
      const res = await siepeClient.listarAlunosGestao(session.token, {
        ano,
        curso_value: cursoValue,
        serie_id: serieId,
        turma_value: nextTurma,
      });
      const list = res.items || [];
      setAlunosSiepe(list);

      // Tenta selecionar automaticamente o aluno pelo nome
      if (atestado?.alunoNome) {
        const match = list.find(
          (a) => normalizar(String(a.nome || "")) === normalizar(atestado.alunoNome),
        );
        const matchedId = String(match?.id ?? match?.id_aluno_matricula ?? "");
        if (matchedId) {
          setStudentId(matchedId);
          await carregarContextoDoAluno(session.token, matchedId, nextTurma);
        }
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStep(false);
    }
  };

  const handleAlunoChange = async (nextStudentId: string) => {
    if (!session?.token) return;
    setStudentId(nextStudentId);
    setMotivoId("");
    setMotivos([]);
    await carregarContextoDoAluno(session.token, nextStudentId, turmaValue);
  };

  const handleGerarPreview = async () => {
    if (!session?.token || !atestado || !studentId || !motivoId) return;
    setLoadingStep(true);
    setErrorMsg(null);
    try {
      const res = await siepeClient.criarPreviewJustificativa(session.token, {
        student_id: studentId,
        ano,
        curso_value: cursoValue,
        serie_id: serieId,
        turma_value: turmaValue,
        data_inicio: atestado.dataInicio,
        data_fim: atestado.dataFim,
        motivo_id: motivoId,
        atividade_compensatoria: atividadeCompensatoria,
        observacao: observacao.trim(),
      });
      setPreviewData(res.data);
      setStep("preview");
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStep(false);
    }
  };

  const handleConfirmar = async () => {
    if (!session?.token || !previewData?.preview_token) return;
    setLoadingStep(true);
    setErrorMsg(null);
    try {
      await siepeClient.confirmarJustificativa(
        session.token,
        previewData.preview_token,
      );

      if (user?.escola_id) {
        try {
          await (supabase as any).from("siepe_sync_logs").insert({
            escola_id: user.escola_id,
            user_id: user.id,
            tipo: "justificativas",
            status: "sucesso",
            resumo: {
              atestado_id: atestado?.id,
              aluno: atestado?.alunoNome,
              data_inicio: atestado?.dataInicio,
              data_fim: atestado?.dataFim,
            },
          });
        } catch {
          // best-effort
        }
      }

      setStep("done");
      toast({
        title: "Justificativa lançada no SIEPE",
        description: `O atestado de ${atestado?.alunoNome} foi registrado no SIEPE.`,
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingStep(false);
      await logout();
    }
  };

  return (
    <Dialog open={!!atestado} onOpenChange={(o) => !o && void resetAndClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="h-5 w-5 text-indigo-600" />
            Lançar Justificativa no SIEPE
          </DialogTitle>
          <DialogDescription>
            {atestado && (
              <>
                Aluno: <strong>{atestado.alunoNome}</strong> ({atestado.dataInicio} a{" "}
                {atestado.dataFim})
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {step === "auth" && (
          <SiepeAuthForm
            onAuthenticate={handleAuthenticate}
            loading={loggingIn}
            externalError={authError}
          />
        )}

        {step === "form" && (
          <div className="space-y-3">
            {errorMsg && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Ano</Label>
                <Input
                  type="number"
                  value={ano}
                  onChange={(e) => setAno(Number(e.target.value))}
                  className="h-9"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">Curso</Label>
                <Select
                  value={cursoValue}
                  onValueChange={handleCursoChange}
                  disabled={loadingStep || cursos.length === 0}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Selecione o curso" />
                  </SelectTrigger>
                  <SelectContent>
                    {cursos.map((c) => (
                      <SelectItem key={optionValue(c)} value={optionValue(c)}>
                        {optionLabel(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Série</Label>
                <Select
                  value={serieId}
                  onValueChange={handleSerieChange}
                  disabled={!cursoValue || loadingStep || series.length === 0}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Selecione a série" />
                  </SelectTrigger>
                  <SelectContent>
                    {series.map((s) => (
                      <SelectItem key={optionValue(s)} value={optionValue(s)}>
                        {optionLabel(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Turma</Label>
                <Select
                  value={turmaValue}
                  onValueChange={handleTurmaChange}
                  disabled={!serieId || loadingStep || turmas.length === 0}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Selecione a turma" />
                  </SelectTrigger>
                  <SelectContent>
                    {turmas.map((t) => (
                      <SelectItem key={optionValue(t)} value={optionValue(t)}>
                        {optionLabel(t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Aluno no SIEPE</Label>
              <Select
                value={studentId}
                onValueChange={handleAlunoChange}
                disabled={!turmaValue || loadingStep || alunosSiepe.length === 0}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Selecione o aluno" />
                </SelectTrigger>
                <SelectContent>
                  {alunosSiepe.map((a) => {
                    const id = String(a.id ?? a.id_aluno_matricula ?? "");
                    return (
                      <SelectItem key={id} value={id}>
                        {String(a.nome || id)}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Motivo oficial (SIEPE)</Label>
              <Select
                value={motivoId}
                onValueChange={setMotivoId}
                disabled={!studentId || loadingStep || motivos.length === 0}
              >
                <SelectTrigger className="h-9">
                  <SelectValue
                    placeholder={
                      loadingStep ? "Carregando motivos..." : "Selecione o motivo"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {motivos.map((m) => (
                    <SelectItem key={String(m.id)} value={String(m.id)}>
                      {String(m.nome ?? m.label ?? m.descricao ?? m.id)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between rounded-md border bg-slate-50 p-2.5 text-xs">
              <Label htmlFor="siepe-ativ-comp" className="cursor-pointer font-normal">
                Atividade compensatória
              </Label>
              <Switch
                id="siepe-ativ-comp"
                checked={atividadeCompensatoria}
                onCheckedChange={setAtividadeCompensatoria}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Observação</Label>
              <Textarea
                rows={2}
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => void resetAndClose()}>
                Cancelar
              </Button>
              <Button
                disabled={!studentId || !motivoId || loadingStep}
                onClick={handleGerarPreview}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                {loadingStep ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Validando...
                  </>
                ) : (
                  "Gerar Prévia no SIEPE"
                )}
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "preview" && previewData && (
          <div className="space-y-4">
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                Prévia validada pelo SIEPE — confirme para gravar
              </div>
              <p>
                Período: <strong>{atestado?.dataInicio}</strong> até{" "}
                <strong>{atestado?.dataFim}</strong>
              </p>
              {observacao && <p>Observação: {observacao}</p>}
            </div>

            {errorMsg && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button
                variant="outline"
                disabled={loadingStep}
                onClick={() => setStep("form")}
              >
                Voltar
              </Button>
              <Button
                disabled={loadingStep}
                onClick={handleConfirmar}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {loadingStep ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Gravando no SIEPE...
                  </>
                ) : (
                  "Confirmar Lançamento"
                )}
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "done" && (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <p className="text-sm font-medium">
                Justificativa lançada com sucesso no SIEPE e sessão encerrada!
              </p>
            </div>
            <DialogFooter>
              <Button onClick={() => void resetAndClose()}>Fechar</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
