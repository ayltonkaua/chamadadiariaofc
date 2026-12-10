/**
 * Chamada Page - Realizar Chamada
 * 
 * Melhorias v2:
 * - Calendário para selecionar data  
 * - Toast "Rascunho salvo" ao sair
 * - Atestados aprovados são bloqueados com alerta
 * - Footer não cobre conteúdo (padding adequado)
 */

import React, { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Check,
  X,
  FileText,
  Save,
  ArrowLeft,
  Loader2,
  Wifi,
  WifiOff,
  MessageSquare,
  Users,
  CheckCircle,
  XCircle,
  Info,
  CalendarIcon,
  AlertTriangle,
  RotateCcw
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  getSession,
  upsertSession,
  getCachedAlunosByTurma,
  getCachedAtestadosVigentes,
  saveAtestadosCache
} from '@/lib/offlineStorage';
import { getAlunosByTurma } from '@/lib/dataProvider';
import { triggerSync } from '@/lib/SyncManager';
import { useAuth } from '@/contexts/AuthContext';
import { useEscolaConfig } from "@/contexts/EscolaConfigContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import {
  atestadosService,
  presencaService,
  observacoesService,
  turmaService,
  type Aluno,
  type Atestado
} from "@/domains";

type PresencaStatus = "presente" | "falta" | "atestado";

const ChamadaPage: React.FC = () => {
  const { turmaId } = useParams<{ turmaId: string }>();
  const { user } = useAuth();
  const { config } = useEscolaConfig();
  const navigate = useNavigate();

  // Estados
  const [alunos, setAlunos] = useState<Aluno[]>([]);
  const [presencas, setPresencas] = useState<Record<string, PresencaStatus>>({});
  const [atestadosAprovados, setAtestadosAprovados] = useState<Set<string>>(new Set());
  const [atestados, setAtestados] = useState<Record<string, Atestado[]>>({});
  const [turmaNome, setTurmaNome] = useState<string>("");
  const [date, setDate] = useState<Date>(new Date());
  const [calendarCollapsed, setCalendarCollapsed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isSubmittingRef = useRef(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [localEscolaId, setLocalEscolaId] = useState<string | null>(null);
  const hasChangesRef = useRef(false);
  const [showAtestadoAlert, setShowAtestadoAlert] = useState(false);
  const [anoFechado, setAnoFechado] = useState<{ bloqueado: boolean; motivo: string | null }>({ bloqueado: false, motivo: null });
  const [disciplinas, setDisciplinas] = useState<{ id: string; nome: string }[]>([]);
  const [disciplinaSelecionada, setDisciplinaSelecionada] = useState<string>("");

  // Refs para valores atuais (evita stale closure no cleanup)
  const presencasRef = useRef<Record<string, PresencaStatus>>({});
  const dateRef = useRef<Date>(new Date());
  const turmaIdRef = useRef<string | undefined>(turmaId);

  // Modal observação
  const [showObservacao, setShowObservacao] = useState<{ alunoId: string; alunoNome: string } | null>(null);
  const [tituloObservacao, setTituloObservacao] = useState('');
  const [descricaoObservacao, setDescricaoObservacao] = useState('');
  const [salvandoObservacao, setSalvandoObservacao] = useState(false);

  const corPrimaria = config?.cor_primaria || "#004687";
  const hasChangesToastShownRef = useRef(false);

  // Manter refs sincronizados com state
  useEffect(() => {
    presencasRef.current = presencas;
  }, [presencas]);

  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  useEffect(() => {
    turmaIdRef.current = turmaId;
  }, [turmaId]);

  // Salvar rascunho ao sair da página
  useEffect(() => {
    return () => {
      const currentPresencas = presencasRef.current;
      const currentDate = dateRef.current;
      const currentTurmaId = turmaIdRef.current;

      if (hasChangesRef.current && currentTurmaId && Object.keys(currentPresencas).length > 0 && !hasChangesToastShownRef.current) {
        const dateStr = format(currentDate, "yyyy-MM-dd");
        upsertSession(currentTurmaId, dateStr, currentPresencas);
        hasChangesToastShownRef.current = true;
        toast({ title: "Rascunho salvo", description: "Suas alterações foram salvas automaticamente." });
      }
    };
  }, []);

  // Monitor de conexão
  useEffect(() => {
    const handleStatusChange = async () => {
      const status = navigator.onLine;
      setIsOnline(status);
      if (status) {
        const results = await triggerSync();
        const successCount = results.filter(r => r.success).length;
        if (successCount > 0) {
          toast({ title: "Sincronizado", description: `${successCount} registros enviados.` });
        }
      }
    };
    window.addEventListener('online', handleStatusChange);
    window.addEventListener('offline', handleStatusChange);
    return () => {
      window.removeEventListener('online', handleStatusChange);
      window.removeEventListener('offline', handleStatusChange);
    };
  }, []);

  // Estado para indicar carregamento apenas da data (mais leve)
  const [isLoadingDate, setIsLoadingDate] = useState(false);
  const alunosCacheRef = useRef<Aluno[]>([]);
  const atestadosCacheRef = useRef<{ mapa: Record<string, Atestado[]>; aprovados: Set<string> } | null>(null);

  // Carregar dados iniciais (alunos, turma, atestados) - executado apenas uma vez
  const carregarDadosIniciais = useCallback(async () => {
    if (!turmaId) return;
    setIsLoading(true);

    try {
      let listaAlunos: Aluno[] = [];
      let escolaIdEncontrado: string | null = user?.escola_id || null;

      // Buscar nome da turma E verificar se ano está aberto
      if (navigator.onLine) {
        try {
          const turma = await turmaService.getById(turmaId);
          if (turma) setTurmaNome(turma.nome);

          // Verificar se ano letivo está aberto
          const { data: podeEditar } = await (await import('@/integrations/supabase/client')).supabase
            .rpc('pode_editar_chamada', { p_turma_id: turmaId });
          if (podeEditar && !podeEditar.permitido) {
            setAnoFechado({ bloqueado: true, motivo: podeEditar.motivo });
          }
        } catch (err) {
          console.debug("Falha ao carregar metadados da turma", err);
        }
      }

      if (!navigator.onLine) {
        const cached = await getCachedAlunosByTurma(user?.escola_id || '', turmaId);
        listaAlunos = cached as Aluno[];
      } else {
        try {
          const result = await getAlunosByTurma(turmaId, user?.escola_id);
          listaAlunos = result.data as Aluno[];
        } catch {
          const cached = await getCachedAlunosByTurma(user?.escola_id || '', turmaId);
          listaAlunos = cached as Aluno[];
        }
      }

      if (!escolaIdEncontrado && listaAlunos.length > 0) {
        const alunoComEscola = listaAlunos.find(a => a.escola_id);
        if (alunoComEscola) escolaIdEncontrado = alunoComEscola.escola_id!;
      }
      setLocalEscolaId(escolaIdEncontrado);

      // Atestados - buscar APENAS aprovados (cache para todas as datas)
      let mapaAtestados: Record<string, Atestado[]> = {};
      const alunosComAtestadoAprovado = new Set<string>();
      const escolaIdParaAtestados = escolaIdEncontrado || user?.escola_id;

      try {
        if (navigator.onLine) {
          const atestadosVigentes = await atestadosService.getAtestadosVigentes();
          const aprovados = atestadosVigentes.filter(a => a.status === 'aprovado');
          mapaAtestados = atestadosService.groupByAluno(aprovados);
          aprovados.forEach(a => alunosComAtestadoAprovado.add(a.aluno_id));

          if (escolaIdParaAtestados && atestadosVigentes.length > 0) {
            await saveAtestadosCache({
              escola_id: escolaIdParaAtestados,
              atestados: atestadosVigentes.map(a => ({
                id: a.id,
                aluno_id: a.aluno_id,
                data_inicio: a.data_inicio,
                data_fim: a.data_fim,
                status: a.status
              })),
              cached_at: Date.now()
            });
          }
        } else if (escolaIdParaAtestados) {
          const cachedAtestados = await getCachedAtestadosVigentes(escolaIdParaAtestados);
          for (const atestado of cachedAtestados) {
            if (atestado.status === 'aprovado') {
              alunosComAtestadoAprovado.add(atestado.aluno_id);
              if (!mapaAtestados[atestado.aluno_id]) mapaAtestados[atestado.aluno_id] = [];
              mapaAtestados[atestado.aluno_id].push(atestado as unknown as Atestado);
            }
          }
        }
      } catch (err) {
        console.debug("Falha ao carregar cache de atestados", err);
      }

      // Ordenar e cachear alunos
      listaAlunos.sort((a, b) => a.nome.localeCompare(b.nome));
      alunosCacheRef.current = listaAlunos;
      atestadosCacheRef.current = { mapa: mapaAtestados, aprovados: alunosComAtestadoAprovado };

      setAlunos(listaAlunos);
      setAtestados(mapaAtestados);
      setAtestadosAprovados(alunosComAtestadoAprovado);

      // IMPORTANTE: Inicializar presenças na primeira carga (todos presentes por padrão)
      const dateStr = format(date, "yyyy-MM-dd");
      const rascunho = await getSession(turmaId, dateStr);
      const mapaPresencas: Record<string, PresencaStatus> = {};

      if (rascunho && rascunho.turma_id === turmaId) {
        Object.entries(rascunho.presencas).forEach(([id, status]) => {
          if (status) mapaPresencas[id] = status as PresencaStatus;
        });
        listaAlunos.forEach(a => { if (!mapaPresencas[a.id]) mapaPresencas[a.id] = "presente"; });
      } else {
        // Marca todos como presentes por padrão
        listaAlunos.forEach(a => mapaPresencas[a.id] = "presente");
      }

      // Auto-marca alunos com atestado APROVADO
      alunosComAtestadoAprovado.forEach(alunoId => {
        if (listaAlunos.some(al => al.id === alunoId)) {
          mapaPresencas[alunoId] = "atestado";
        }
      });

      setPresencas(mapaPresencas);

    } catch (err) {
      console.error(err);
      toast({ variant: "destructive", title: "Erro ao carregar dados" });
    } finally {
      setIsLoading(false);
    }
  }, [turmaId, user, date]);

  // Carregar apenas dados da data selecionada (rascunho) - rápido
  // Carregar disciplinas
  useEffect(() => {
    async function fetchDisciplinas() {
      if (!user?.escola_id) return;
      try {
        const { data } = await supabase.from('disciplinas').select('id, nome').eq('escola_id', user.escola_id).order('nome');
        if (data && data.length > 0) {
          setDisciplinas(data);
          // Se tiver apenas uma disciplina, seleciona automaticamente
          if (data.length === 1) {
            setDisciplinaSelecionada(data[0].id);
          }
        }
      } catch (e) {
        console.error("Erro ao buscar disciplinas", e);
      }
    }
    fetchDisciplinas();
  }, [user?.escola_id]);

  const carregarDadosDaData = useCallback(async () => {
    if (!turmaId || alunosCacheRef.current.length === 0) return;
    setIsLoadingDate(true);
    hasChangesRef.current = false;

    try {
      const listaAlunos = alunosCacheRef.current;
      const alunosComAtestadoAprovado = atestadosCacheRef.current?.aprovados || new Set<string>();

      // Recuperar rascunho da data
      const dateStr = format(date, "yyyy-MM-dd");
      const rascunho = await getSession(turmaId, dateStr);
      const mapaPresencas: Record<string, PresencaStatus> = {};

      if (rascunho && rascunho.turma_id === turmaId) {
        Object.entries(rascunho.presencas).forEach(([id, status]) => {
          if (status) mapaPresencas[id] = status as PresencaStatus;
        });
        listaAlunos.forEach(a => { if (!mapaPresencas[a.id]) mapaPresencas[a.id] = "presente"; });
      } else {
        listaAlunos.forEach(a => mapaPresencas[a.id] = "presente");
      }

      // Auto-marca alunos com atestado APROVADO
      alunosComAtestadoAprovado.forEach(alunoId => {
        if (listaAlunos.some(al => al.id === alunoId)) {
          mapaPresencas[alunoId] = "atestado";
        }
      });

      setPresencas(mapaPresencas);

    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingDate(false);
    }
  }, [turmaId, date]);

  // Carregar dados iniciais na montagem
  useEffect(() => {
    carregarDadosIniciais();
  }, [carregarDadosIniciais]);

  // Carregar dados da data quando muda (rápido, usa cache)
  useEffect(() => {
    if (alunosCacheRef.current.length > 0) {
      carregarDadosDaData();
    }
  }, [date, carregarDadosDaData]);

  // Auto-save rascunho silencioso (sem toast)
  useEffect(() => {
    if (turmaId && Object.keys(presencas).length > 0 && hasChangesRef.current) {
      const timer = setTimeout(() => {
        const dateStr = format(date, "yyyy-MM-dd");
        upsertSession(turmaId, dateStr, presencas);
        // SEM TOAST aqui - apenas salva silenciosamente
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [presencas, date, turmaId]);

  // Limpar rascunho
  const handleLimparRascunho = useCallback(async () => {
    if (!turmaId) return;

    const dateStr = format(date, "yyyy-MM-dd");
    // Limpa do IndexedDB
    const { deleteSession } = await import('@/lib/offlineStorage');
    await deleteSession(turmaId, dateStr);

    // Reseta para todos presentes
    const novasPresencas: Record<string, PresencaStatus> = {};
    alunos.forEach(a => {
      // Mantém atestados aprovados
      if (atestadosAprovados.has(a.id)) {
        novasPresencas[a.id] = "atestado";
      } else {
        novasPresencas[a.id] = "presente";
      }
    });
    setPresencas(novasPresencas);
    hasChangesRef.current = false;

    toast({ title: "Rascunho redefinido", description: "Status de presença restaurado para o padrão." });
  }, [turmaId, date, alunos, atestadosAprovados]);

  // Toggle status com verificação de atestado aprovado
  const toggleStatus = useCallback((alunoId: string) => {
    if (atestadosAprovados.has(alunoId)) {
      setShowAtestadoAlert(true);
      return;
    }

    hasChangesRef.current = true;
    setPresencas(prev => {
      const atual = prev[alunoId];
      return { ...prev, [alunoId]: atual === "presente" ? "falta" : "presente" };
    });
  }, [atestadosAprovados]);

  const setStatusManual = useCallback((alunoId: string, status: PresencaStatus) => {
    // Se tem atestado aprovado e está tentando mudar, alerta
    if (atestadosAprovados.has(alunoId) && status !== "atestado") {
      setShowAtestadoAlert(true);
      return;
    }

    hasChangesRef.current = true;
    setPresencas(prev => ({ ...prev, [alunoId]: status }));
  }, [atestadosAprovados]);

  // Salvar
  const handleSalvar = async () => {
    if (isSubmittingRef.current) return;

    // Verificar se ano está fechado
    if (anoFechado.bloqueado) {
      toast({
        title: "Ano Letivo Encerrado",
        description: anoFechado.motivo || "Não é possível editar chamadas de anos encerrados.",
        variant: "destructive"
      });
      return;
    }

    isSubmittingRef.current = true;
    setIsSaving(true);

    try {
      const idEscolaFinal = localEscolaId || user?.escola_id;
      if (!idEscolaFinal) {
        toast({ title: "Erro", description: "Escola não identificada", variant: "destructive" });
        return;
      }

      const dataFormatada = format(date, "yyyy-MM-dd");
      const registros = Object.entries(presencas).map(([alunoId, status]) => ({
        alunoId,
        presente: status === "presente",
        faltaJustificada: status === "atestado"
      }));

      const result = await presencaService.salvarChamada({
        turmaId: turmaId!,
        escolaId: idEscolaFinal,
        dataChamada: dataFormatada,
        registros,
        disciplinaId: disciplinaSelecionada || undefined
      });

      // Limpa rascunho após salvar
      hasChangesRef.current = false;

      if (result.syncTriggered) {
        toast({ title: "Chamada Registrada", description: "Dados sincronizados com sucesso.", className: "bg-green-600 text-white border-green-600" });
      } else {
        toast({ title: "Salvo Localmente", description: "Será sincronizado quando houver internet." });
      }

      navigate("/dashboard");
    } catch (error: any) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
    } finally {
      setIsSaving(false);
      isSubmittingRef.current = false;
    }
  };

  const handleSalvarObservacao = async () => {
    if (!showObservacao || !localEscolaId || !user?.id || !turmaId) return;
    setSalvandoObservacao(true);

    try {
      await observacoesService.salvar({
        aluno_id: showObservacao.alunoId,
        turma_id: turmaId,
        escola_id: localEscolaId,
        user_id: user.id,
        data_observacao: format(date, "yyyy-MM-dd"),
        titulo: tituloObservacao.trim(),
        descricao: descricaoObservacao.trim(),
      });

      toast({ title: "Observação salva!" });
      setShowObservacao(null);
      setTituloObservacao("");
      setDescricaoObservacao("");
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setSalvandoObservacao(false);
    }
  };

  // Contadores
  const totalPresentes = Object.values(presencas).filter(s => s === "presente").length;
  const totalFaltas = Object.values(presencas).filter(s => s === "falta").length;
  const totalAtestados = Object.values(presencas).filter(s => s === "atestado").length;

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center flex-col gap-4">
        <Loader2 className="h-8 w-8 animate-spin" style={{ color: corPrimaria }} />
        <p className="text-gray-500">Carregando alunos...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface">
      {/* Cabeçalho Contextual (Task Flow) */}
      <header className="fixed left-0 right-0 top-0 z-20 border-b border-outline-variant/70 bg-surface-container-lowest">
        <div className="mx-auto max-w-4xl px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigate("/dashboard")}
                aria-label="Voltar para Página Inicial"
                className="text-on-surface"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div>
                <h1 className="font-headline text-title-lg text-on-surface">Realizar Chamada</h1>
                <p className="font-label text-label-md text-primary-container">
                  {turmaNome || "Turma"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isOnline ? (
                <Badge variant="success" className="gap-1.5 px-3 py-1 font-label text-label-md">
                  <Wifi size={14} />
                  <span>Online</span>
                </Badge>
              ) : (
                <Badge variant="warning" className="gap-1.5 px-3 py-1 font-label text-label-md">
                  <WifiOff size={14} />
                  <span>Offline</span>
                </Badge>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Conteúdo com padding para header fixo e footer fixo */}
      <div className="pb-28 pt-20">
        {/* Layout com Calendário */}
        <div className="mx-auto max-w-4xl px-4 py-3">
          {/* Alerta de Ano Letivo Fechado */}
          {anoFechado.bloqueado && (
            <Alert variant="destructive" className="mb-4 border-error/40 bg-error-container/50 text-on-error-container">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="font-medium">
                {anoFechado.motivo || "Este ano letivo foi encerrado. Não é possível editar chamadas."}
              </AlertDescription>
            </Alert>
          )}

          {/* Barra de Data + Toggle Calendário */}
          <button
            type="button"
            onClick={() => setCalendarCollapsed(!calendarCollapsed)}
            className="mb-3 flex w-full items-center justify-between gap-2 rounded-xl border border-outline-variant/70 bg-surface-container-lowest p-3.5 transition-colors duration-state-change hover:bg-surface-container-low"
          >
            <div className="flex items-center gap-2.5">
              <CalendarIcon className="h-5 w-5 text-primary-container" />
              <span className="font-body text-title-md text-on-surface">
                {format(date, "EEEE, dd 'de' MMMM 'de' yyyy", { locale: ptBR })}
              </span>
              {isLoadingDate && (
                <Loader2 className="h-4 w-4 animate-spin text-outline" />
              )}
              {format(date, "yyyy-MM-dd") !== format(new Date(), "yyyy-MM-dd") && (
                <Badge variant="warning" className="text-label-sm">Retroativa</Badge>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-on-surface-variant">
              <span className="hidden font-label text-label-md sm:inline">
                {calendarCollapsed ? "Mostrar calendário" : "Ocultar calendário"}
              </span>
              <svg
                className={`h-4 w-4 transition-transform ${calendarCollapsed ? '' : 'rotate-180'}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          </button>

          {/* Calendário */}
          {!calendarCollapsed && (
            <div className="mb-4 rounded-xl border border-outline-variant/70 bg-surface-container-lowest p-4">
              {(config.tipo_chamada === 'disciplina' || !config.tipo_chamada) && disciplinas.length > 0 && (
                <div className="mb-4">
                  <label className="mb-1.5 block font-label text-label-md text-on-surface-variant">Disciplina</label>
                  <Select value={disciplinaSelecionada} onValueChange={setDisciplinaSelecionada}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Selecione a disciplina" />
                    </SelectTrigger>
                    <SelectContent>
                      {disciplinas.map(d => (
                        <SelectItem key={d.id} value={d.id}>{d.nome}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex w-full flex-1 justify-center">
                  <Calendar
                    mode="single"
                    selected={date}
                    onSelect={(newDate) => {
                      if (newDate) {
                        setDate(newDate);
                      }
                    }}
                    locale={ptBR}
                    disabled={(d) => d > new Date()}
                    className="rounded-md border-0"
                  />
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-48">
                  <Button
                    variant="outline"
                    onClick={() => setDate(new Date())}
                    className="w-full justify-center gap-2"
                    disabled={format(date, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd")}
                  >
                    <CalendarIcon className="h-4 w-4" />
                    Ir para Hoje
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleLimparRascunho}
                    className="w-full justify-center gap-2 border-warning/60 text-warning hover:bg-warning-container/60"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Limpar Rascunho
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Instruções */}
        <div className="mx-auto max-w-4xl px-4 pb-3">
          <div className="flex items-center gap-2.5 rounded-xl border border-outline-variant/60 bg-primary-soft px-4 py-2.5 font-body text-body-md text-on-surface">
            <Info className="h-4 w-4 shrink-0 text-primary-container" />
            <span>
              Toque em um aluno para alternar entre <strong className="text-success">presente</strong> e <strong className="text-error">falta</strong>
            </span>
          </div>
        </div>

        {/* 3 Contadores */}
        <div className="mx-auto mb-4 max-w-4xl px-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="flex flex-col items-center justify-center rounded-xl border border-success/40 bg-success-container/35 p-3 text-center">
              <div className="mb-0.5 flex items-center justify-center gap-1.5 text-success">
                <CheckCircle className="h-4 w-4" />
                <span className="font-headline text-headline-md tabular-nums">{totalPresentes}</span>
              </div>
              <p className="font-label text-label-md text-success">Presentes</p>
            </div>
            <div className="flex flex-col items-center justify-center rounded-xl border border-error/40 bg-error-container/40 p-3 text-center">
              <div className="mb-0.5 flex items-center justify-center gap-1.5 text-error">
                <XCircle className="h-4 w-4" />
                <span className="font-headline text-headline-md tabular-nums">{totalFaltas}</span>
              </div>
              <p className="font-label text-label-md text-error">Faltas</p>
            </div>
            <div className="flex flex-col items-center justify-center rounded-xl border border-primary-container/30 bg-primary-soft p-3 text-center">
              <div className="mb-0.5 flex items-center justify-center gap-1.5 text-primary-container">
                <FileText className="h-4 w-4" />
                <span className="font-headline text-headline-md tabular-nums">{totalAtestados}</span>
              </div>
              <p className="font-label text-label-md text-primary-container">Atestados</p>
            </div>
          </div>
        </div>

        {/* Lista de Alunos */}
        <div className="mx-auto max-w-4xl px-4">
          <div className="space-y-2.5">
            {alunos.length === 0 ? (
              <div className="rounded-xl border border-outline-variant/60 bg-surface-container-lowest py-12 text-center text-on-surface-variant">
                <Users className="mx-auto mb-3 h-10 w-10 opacity-50" />
                <p className="font-body text-body-md">Nenhum aluno nesta turma</p>
              </div>
            ) : (
              alunos.map((aluno) => {
                const status = presencas[aluno.id];
                const isPresente = status === "presente";
                const isFalta = status === "falta";
                const isAtestado = status === "atestado";
                const temAtestadoAprovado = atestadosAprovados.has(aluno.id);

                return (
                  <div
                    key={aluno.id}
                    onClick={() => toggleStatus(aluno.id)}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors duration-state-change ease-state-change active:scale-[0.99] ${
                      isPresente ? "border-success/50 bg-success-container/25" : ""
                    } ${
                      isFalta ? "border-error/50 bg-error-container/35" : ""
                    } ${
                      isAtestado ? "border-primary-container/50 bg-primary-soft" : ""
                    } ${
                      temAtestadoAprovado ? "ring-2 ring-primary-container/50 ring-offset-1" : ""
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                          isPresente ? "bg-success-container text-on-success-container" : ""
                        } ${
                          isFalta ? "bg-error-container text-on-error-container" : ""
                        } ${
                          isAtestado ? "bg-primary-container text-on-primary" : ""
                        }`}
                      >
                        {isPresente && <Check className="h-5 w-5" />}
                        {isFalta && <X className="h-5 w-5" />}
                        {isAtestado && <FileText className="h-5 w-5" />}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-label text-label-lg text-on-surface">{aluno.nome}</p>
                        <div className="flex items-center gap-2">
                          <p className="font-mono text-mono-md text-on-surface-variant tabular-nums">{aluno.matricula}</p>
                          {temAtestadoAprovado && (
                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                              Atestado aprovado
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1.5" onClick={e => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-on-surface-variant hover:bg-surface-container-lowest"
                        onClick={() => setShowObservacao({ alunoId: aluno.id, alunoNome: aluno.nome })}
                        aria-label={`Observação de ${aluno.nome}`}
                      >
                        <MessageSquare className="h-4 w-4" />
                      </Button>
                      <Button
                        variant={isAtestado ? "default" : "outline"}
                        size="icon"
                        className="h-9 w-9"
                        onClick={() => setStatusManual(aluno.id, isAtestado ? "presente" : "atestado")}
                        disabled={temAtestadoAprovado}
                        aria-label={`Atestado de ${aluno.nome}`}
                      >
                        <FileText className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Barra Fixa Confirmar Chamada */}
        <footer className="safe-area-bottom fixed bottom-0 left-0 right-0 z-30 border-t border-outline-variant/70 bg-surface-container-lowest p-4">
          <div className="mx-auto max-w-4xl">
            <Button
              onClick={handleSalvar}
              disabled={isSaving || alunos.length === 0 || anoFechado.bloqueado}
              className="h-12 w-full rounded-lg bg-primary-container font-label text-label-lg text-on-primary hover:bg-primary"
            >
              {anoFechado.bloqueado ? (
                <>
                  <AlertTriangle className="mr-2 h-5 w-5" />
                  Ano Letivo Encerrado
                </>
              ) : isSaving ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Salvando...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-5 w-5" />
                  Confirmar Chamada ({alunos.length} alunos)
                </>
              )}
            </Button>
          </div>
        </footer>


        {/* Alert Dialog para atestado aprovado */}
        <AlertDialog open={showAtestadoAlert} onOpenChange={setShowAtestadoAlert}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-blue-500" />
                Atestado Aprovado
              </AlertDialogTitle>
              <AlertDialogDescription>
                Este aluno possui um atestado <strong>aprovado</strong> para esta data.
                O status de atestado não pode ser alterado manualmente.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogAction onClick={() => setShowAtestadoAlert(false)}>
                Entendi
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Modal Observação */}
        <Dialog open={!!showObservacao} onOpenChange={() => setShowObservacao(null)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Observação - {showObservacao?.alunoNome}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <Input
                placeholder="Título da observação"
                value={tituloObservacao}
                onChange={e => setTituloObservacao(e.target.value)}
              />
              <Textarea
                placeholder="Descreva a observação..."
                value={descricaoObservacao}
                onChange={e => setDescricaoObservacao(e.target.value)}
                rows={4}
              />
              <Button onClick={handleSalvarObservacao} disabled={salvandoObservacao} className="w-full">
                {salvandoObservacao ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Salvar Observação
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default ChamadaPage;
