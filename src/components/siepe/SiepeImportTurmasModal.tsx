import React, { useEffect, useState } from "react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  CloudDownload,
  Loader2,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Users,
  Link2,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useSiepeSession } from "@/hooks/useSiepeSession";
import { supabase } from "@/integrations/supabase/client";
import { anoLetivoService } from "@/domains/anoLetivo";
import {
  siepeClient,
  SiepeApiError,
  sincronizarTurmasSiepe,
  type ImportTurmasSiepeResult,
  type SiepeOptionItem,
  type TurmaSiepeParaImportar,
} from "@/domains/siepe";
import { SiepeAuthForm } from "./SiepeAuthForm";

interface SiepeImportTurmasModalProps {
  onSuccess?: () => void;
}

interface TurmaLocalOption {
  id: string;
  nome: string;
  siepe_turma_id?: string | null;
}

type Step = "auth" | "select" | "importing" | "done";

const DESTINO_CRIAR_NOVA = "__CRIAR_NOVA__";

function norm(texto: string): string {
  return (texto || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

export function SiepeImportTurmasModal({ onSuccess }: SiepeImportTurmasModalProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { session, isConnected, loggingIn, login, logout, clearLocalSession, isSharedSession } =
    useSiepeSession("operador");

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("auth");
  const [authError, setAuthError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filtros SIEPE
  const [ano, setAno] = useState<number>(new Date().getFullYear());
  const [anoLetivoId, setAnoLetivoId] = useState<string | null>(null);
  const [turmasLocais, setTurmasLocais] = useState<TurmaLocalOption[]>([]);
  const [cursos, setCursos] = useState<SiepeOptionItem[]>([]);
  const [series, setSeries] = useState<SiepeOptionItem[]>([]);
  const [turmas, setTurmas] = useState<SiepeOptionItem[]>([]);

  const [cursoId, setCursoId] = useState("");
  const [serieId, setSerieId] = useState("");
  const [selectedTurmaIds, setSelectedTurmaIds] = useState<string[]>([]);
  // Mapeamento: siepeTurmaId -> localTurmaId ou DESTINO_CRIAR_NOVA
  const [destinoPorTurma, setDestinoPorTurma] = useState<Record<string, string>>({});

  const [loadingCursos, setLoadingCursos] = useState(false);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [loadingTurmas, setLoadingTurmas] = useState(false);

  // Opções de importação
  const [turnoPadrao, setTurnoPadrao] = useState<
    "Manhã" | "Tarde" | "Noite" | "Integral"
  >("Manhã");
  const [incluirTransferidos, setIncluirTransferidos] = useState(false);
  const [estrategiaDuplicados, setEstrategiaDuplicados] = useState<
    "atualizar" | "ignorar"
  >("atualizar");
  // Padrão seguro: NÃO move alunos já cadastrados em outra turma (preserva histórico)
  const [remanejarTurma, setRemanejarTurma] = useState(false);

  // Progresso e resultado
  const [progressLabel, setProgressLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [resultado, setResultado] = useState<ImportTurmasSiepeResult | null>(null);

  const isManager = [
    "admin",
    "diretor",
    "coordenador",
    "secretario",
    "super_admin",
  ].includes(user?.role || "");

  // Carrega ano letivo ativo e turmas locais existentes ao abrir o modal
  useEffect(() => {
    if (!open || !user?.escola_id) return;

    const loadLocalData = async () => {
      try {
        const ativo = await anoLetivoService.getAtivo(user.escola_id);
        let activeAnoId: string | null = null;
        if (ativo) {
          activeAnoId = ativo.id;
          setAnoLetivoId(ativo.id);
          setAno(ativo.ano);
        }

        let query = (supabase as any)
          .from("turmas")
          .select("id, nome, siepe_turma_id")
          .eq("escola_id", user.escola_id)
          .order("nome", { ascending: true });

        if (activeAnoId) {
          query = query.eq("ano_letivo_id", activeAnoId);
        }

        const { data } = await query;
        setTurmasLocais((data || []) as TurmaLocalOption[]);
      } catch {
        setTurmasLocais([]);
      }
    };

    void loadLocalData();
  }, [open, user?.escola_id]);

  const resetState = () => {
    setStep(isConnected ? "select" : "auth");
    setAuthError(null);
    setErrorMsg(null);
    setCursos([]);
    setSeries([]);
    setTurmas([]);
    setCursoId("");
    setSerieId("");
    setSelectedTurmaIds([]);
    setDestinoPorTurma({});
    setRemanejarTurma(false);
    setProgressLabel("");
    setProgressPct(0);
    setResultado(null);
  };

  // Se já existe sessão SIEPE ativa na aba, pula a tela de login e carrega cursos!
  useEffect(() => {
    if (open && isConnected && step === "auth" && session?.token) {
      setStep("select");
      if (cursos.length === 0) {
        void carregarCursos(session.token, ano);
      }
    }
  }, [open, isConnected, step, session?.token, ano]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenChange = async (nextOpen: boolean) => {
    if (!nextOpen) {
      if (step === "importing") return;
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
      err instanceof Error ? err.message : "Erro ao comunicar com o SIEPE.",
    );
  };

  const carregarCursos = async (token: string, targetAno: number) => {
    setLoadingCursos(true);
    setErrorMsg(null);
    setCursos([]);
    setSeries([]);
    setTurmas([]);
    setCursoId("");
    setSerieId("");
    setSelectedTurmaIds([]);
    setDestinoPorTurma({});
    try {
      const res = await siepeClient.listarCursos(token, targetAno);
      setCursos(res.items || []);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingCursos(false);
    }
  };

  const handleAuthenticate = async (loginStr: string, password: string) => {
    setAuthError(null);
    const nextSession = await login(loginStr, password);
    setStep("select");
    await carregarCursos(nextSession.token, ano);
  };

  const handleCursoChange = async (nextCursoId: string) => {
    if (!session?.token) return;
    setCursoId(nextCursoId);
    setSerieId("");
    setSeries([]);
    setTurmas([]);
    setSelectedTurmaIds([]);
    setDestinoPorTurma({});
    setLoadingSeries(true);
    setErrorMsg(null);
    try {
      const res = await siepeClient.listarSeries(session.token, ano, nextCursoId);
      setSeries(res.items || []);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingSeries(false);
    }
  };

  const handleSerieChange = async (nextSerieId: string) => {
    if (!session?.token) return;
    setSerieId(nextSerieId);
    setTurmas([]);
    setSelectedTurmaIds([]);
    setDestinoPorTurma({});
    setLoadingTurmas(true);
    setErrorMsg(null);
    try {
      const res = await siepeClient.listarTurmas(
        session.token,
        ano,
        cursoId,
        nextSerieId,
      );
      const list = res.items || [];
      setTurmas(list);
      setSelectedTurmaIds([]);

      // Pré-mapeia automaticamente turmas já vinculadas ou com nome igual
      const initialDestinos: Record<string, string> = {};
      for (const t of list) {
        const match =
          turmasLocais.find((l) => l.siepe_turma_id === t.id) ||
          turmasLocais.find((l) => norm(l.nome) === norm(t.nome));
        initialDestinos[t.id] = match ? match.id : DESTINO_CRIAR_NOVA;
      }
      setDestinoPorTurma(initialDestinos);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingTurmas(false);
    }
  };

  const toggleTurma = (id: string) => {
    setSelectedTurmaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleImportar = async () => {
    if (!session?.token || !user?.escola_id || selectedTurmaIds.length === 0) {
      return;
    }

    setStep("importing");
    setErrorMsg(null);
    setProgressPct(5);

    try {
      const cursoNome = cursos.find((c) => c.id === cursoId)?.nome || "";
      const serieNome = series.find((s) => s.id === serieId)?.nome || "";
      const turmasParaImportar: TurmaSiepeParaImportar[] = [];

      // 1. Busca alunos de cada turma selecionada na API SIEPE
      for (let i = 0; i < selectedTurmaIds.length; i++) {
        const tId = selectedTurmaIds[i];
        const tObj = turmas.find((t) => t.id === tId);
        const tNome = tObj?.nome || tId;
        const destino = destinoPorTurma[tId];

        setProgressLabel(
          `Buscando alunos da turma ${tNome} (${i + 1}/${selectedTurmaIds.length})...`,
        );
        setProgressPct(Math.round(((i + 0.5) / (selectedTurmaIds.length * 2)) * 100));

        const alunosRes = await siepeClient.listarAlunos(session.token, {
          ano,
          curso: cursoId,
          serie: serieId,
          turma: tId,
          incluir_transferidos: incluirTransferidos,
        });

        turmasParaImportar.push({
          cursoId,
          cursoNome,
          serieId,
          serieNome,
          turmaId: tId,
          turmaNome: tNome,
          turno: turnoPadrao,
          numeroSala: "S/N",
          destinoTurmaLocalId:
            destino && destino !== DESTINO_CRIAR_NOVA ? destino : null,
          alunos: alunosRes.alunos || [],
        });
      }

      // 2. Persiste no Supabase sem apagar ou sobrescrever histórico local
      const syncResult = await sincronizarTurmasSiepe({
        escolaId: user.escola_id,
        userId: user.id,
        anoLetivoId,
        turmas: turmasParaImportar,
        estrategiaDuplicados,
        remanejarTurma,
        onProgress: (label, current, total) => {
          setProgressLabel(label);
          setProgressPct(50 + Math.round((current / Math.max(total, 1)) * 50));
        },
      });

      setResultado(syncResult);
      setStep("done");

      toast({
        title: "Sincronização SIEPE concluída",
        description: `${syncResult.turmasAtualizadas} vinculada(s), ${syncResult.turmasCriadas} criada(s), ${syncResult.alunosInseridos} aluno(s) novo(s) e ${syncResult.alunosAtualizados} atualizado(s).`,
      });

      onSuccess?.();
    } catch (err) {
      handleApiError(err);
      if (!(err instanceof SiepeApiError && err.isSessionExpired)) {
        setStep("select");
      }
    } finally {
      if (!isSharedSession) {
        await logout();
      }
    }
  };

  if (!isManager) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="gap-2 border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-800"
        >
          <CloudDownload className="h-4 w-4" />
          Importar do SIEPE
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CloudDownload className="h-5 w-5 text-indigo-600" />
            Sincronizar Turmas e Alunos do SIEPE
          </DialogTitle>
          <DialogDescription>
            Vincule turmas do SIEPE às turmas já criadas no sistema (mantendo nomes e
            histórico) ou crie novas turmas.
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="siepe-ano">Ano Letivo</Label>
                <div className="flex gap-1.5">
                  <Input
                    id="siepe-ano"
                    type="number"
                    min={2020}
                    max={2035}
                    value={ano}
                    onChange={(e) => setAno(Number(e.target.value))}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={loadingCursos || !session?.token}
                    onClick={() => session?.token && carregarCursos(session.token, ano)}
                  >
                    Buscar
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Curso</Label>
                <Select
                  value={cursoId}
                  onValueChange={handleCursoChange}
                  disabled={loadingCursos || cursos.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        loadingCursos ? "Carregando cursos..." : "Selecione o curso"
                      }
                    />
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Série</Label>
                <Select
                  value={serieId}
                  onValueChange={handleSerieChange}
                  disabled={!cursoId || loadingSeries || series.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        loadingSeries ? "Carregando séries..." : "Selecione a série"
                      }
                    />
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
                <Label>Turno padrão (somente para turmas novas)</Label>
                <Select
                  value={turnoPadrao}
                  onValueChange={(v) =>
                    setTurnoPadrao(v as "Manhã" | "Tarde" | "Noite" | "Integral")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Manhã">Manhã</SelectItem>
                    <SelectItem value="Tarde">Tarde</SelectItem>
                    <SelectItem value="Noite">Noite</SelectItem>
                    <SelectItem value="Integral">Integral</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Lista de turmas com seletor de destino local */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-slate-500" />
                  Turmas no SIEPE e Destino Local
                  {turmas.length > 0 && (
                    <Badge variant="secondary">
                      {selectedTurmaIds.length}/{turmas.length}
                    </Badge>
                  )}
                </Label>
                {turmas.length > 1 && (
                  <button
                    type="button"
                    className="text-xs text-indigo-600 hover:underline"
                    onClick={() =>
                      setSelectedTurmaIds(
                        selectedTurmaIds.length === turmas.length
                          ? []
                          : turmas.map((t) => t.id),
                      )
                    }
                  >
                    {selectedTurmaIds.length === turmas.length
                      ? "Desmarcar todas"
                      : "Selecionar todas"}
                  </button>
                )}
              </div>

              {loadingTurmas ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500 border rounded-md">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Buscando turmas no SIEPE...
                </div>
              ) : turmas.length > 0 ? (
                <ScrollArea className="h-48 rounded-md border p-2.5">
                  <div className="space-y-2">
                    {turmas.map((t) => {
                      const checked = selectedTurmaIds.includes(t.id);
                      const destino = destinoPorTurma[t.id] || DESTINO_CRIAR_NOVA;
                      return (
                        <div
                          key={t.id}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md border p-2.5 text-sm ${
                            checked ? "bg-indigo-50/40 border-indigo-200" : "bg-white"
                          }`}
                        >
                          <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleTurma(t.id)}
                            />
                            <span className="font-medium text-slate-800 truncate">
                              {t.nome}
                            </span>
                          </label>

                          <div className="flex items-center gap-1.5 sm:w-64 shrink-0">
                            <Link2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <Select
                              value={destino}
                              onValueChange={(val) => {
                                setDestinoPorTurma((prev) => ({ ...prev, [t.id]: val }));
                                if (!checked) {
                                  setSelectedTurmaIds((prev) => [...prev, t.id]);
                                }
                              }}
                            >
                              <SelectTrigger className="h-8 text-xs bg-white">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={DESTINO_CRIAR_NOVA}>
                                  + Criar nova turma ({t.nome})
                                </SelectItem>
                                {turmasLocais.map((local) => (
                                  <SelectItem key={local.id} value={local.id}>
                                    Vincular a: {local.nome}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              ) : (
                <div className="rounded-md border border-dashed py-5 text-center text-xs text-slate-500">
                  Selecione o curso e a série para listar as turmas disponíveis.
                </div>
              )}
            </div>

            <div className="rounded-md border bg-slate-50 p-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label htmlFor="siepe-remanejar" className="cursor-pointer font-medium text-slate-800">
                    Permitir remanejar alunos já cadastrados para outra turma
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    Desligado (recomendado): mantém o histórico de chamadas intacto e
                    adiciona apenas alunos novos na turma vinculada.
                  </p>
                </div>
                <Switch
                  id="siepe-remanejar"
                  checked={remanejarTurma}
                  onCheckedChange={setRemanejarTurma}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                <Label htmlFor="siepe-inc-transf" className="cursor-pointer font-normal">
                  Incluir alunos transferidos (atualiza status para transferido)
                </Label>
                <Switch
                  id="siepe-inc-transf"
                  checked={incluirTransferidos}
                  onCheckedChange={setIncluirTransferidos}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <Label className="font-normal">Dados cadastrais de alunos já existentes</Label>
                <Select
                  value={estrategiaDuplicados}
                  onValueChange={(v) =>
                    setEstrategiaDuplicados(v as "atualizar" | "ignorar")
                  }
                >
                  <SelectTrigger className="w-48 h-8 bg-white text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="atualizar">Atualizar vínculo/situação</SelectItem>
                    <SelectItem value="ignorar">Não alterar existentes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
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
                disabled={selectedTurmaIds.length === 0}
                onClick={handleImportar}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Sincronizar {selectedTurmaIds.length || ""} turma(s)
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "importing" && (
          <div className="py-8 space-y-4 text-center">
            <Loader2 className="h-9 w-9 animate-spin text-indigo-600 mx-auto" />
            <div className="space-y-1">
              <p className="font-medium text-slate-800">{progressLabel || "Sincronizando..."}</p>
              <p className="text-xs text-slate-500">
                Não feche esta janela até a conclusão.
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
                <p className="font-semibold">Sincronização concluída e sessão encerrada!</p>
                <ul className="text-xs space-y-0.5 list-disc list-inside">
                  <li>Turmas vinculadas/atualizadas: <strong>{resultado.turmasAtualizadas}</strong></li>
                  <li>Turmas novas criadas: <strong>{resultado.turmasCriadas}</strong></li>
                  <li>Alunos novos inseridos: <strong>{resultado.alunosInseridos}</strong></li>
                  <li>Alunos existentes atualizados: <strong>{resultado.alunosAtualizados}</strong></li>
                  {resultado.alunosIgnorados > 0 && (
                    <li>Alunos mantidos (ignorados): <strong>{resultado.alunosIgnorados}</strong></li>
                  )}
                </ul>
              </div>
            </div>

            {resultado.erros.length > 0 && (
              <ScrollArea className="h-28 rounded-md border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-900 mb-1">
                  Avisos ({resultado.erros.length}):
                </p>
                <ul className="text-xs text-amber-800 space-y-1">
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
