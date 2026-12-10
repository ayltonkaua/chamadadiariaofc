/**
 * Dashboard - Main Page
 * 
 * Dashboard principal com visual moderno e responsivo.
 * Mobile-first design com cards vibrantes.
 */

import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useEscolaConfig } from "@/contexts/EscolaConfigContext";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InfoCards } from "@/components/dashboard/InfoCards";
import { TurmasCards } from "@/components/TurmasCards";
import OfflineManager from "@/components/offline/OfflineManager";
import { ImportTurmasDialog } from "@/components/turmas/ImportTurmasDialog";
import { getSchoolCache } from "@/lib/offlineStorage";
import { WifiOff, Loader2, RefreshCw, Sunrise, Sun, Moon, LayoutGrid } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { turmaService, type TurmaComContagem } from "@/domains";

const Dashboard: React.FC = () => {
  const { user } = useAuth();
  const { config } = useEscolaConfig();
  const corPrimaria = config?.cor_primaria || "#004687";
  const navigate = useNavigate();
  // Inicializa a tab como vazia, será definida após carregar turmas
  const [turnoTab, setTurnoTab] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [todasTurmas, setTodasTurmas] = useState<TurmaComContagem[]>([]);
  const [isOfflineMode, setIsOfflineMode] = useState(!navigator.onLine);

  useEffect(() => {
    const handleStatus = () => setIsOfflineMode(!navigator.onLine);
    window.addEventListener('online', handleStatus);
    window.addEventListener('offline', handleStatus);
    return () => {
      window.removeEventListener('online', handleStatus);
      window.removeEventListener('offline', handleStatus);
    };
  }, []);

  const carregarDadosOffline = async () => {
    try {
      const dadosOffline = await getSchoolCache(user?.escola_id || '');
      if (dadosOffline && dadosOffline.turmas && dadosOffline.turmas.length > 0) {
        const turmasOffline = dadosOffline.turmas.map((t: any) => {
          const qtdAlunos = dadosOffline.alunos.filter((a: any) => a.turma_id === t.id).length;
          return {
            id: t.id,
            nome: t.nome,
            escola_id: t.escola_id || "offline-id",
            numero_sala: t.numero_sala,
            turno: t.turno || "Sem Turno",
            user_id: t.user_id || null,
            created_at: t.created_at || null,
            _count: { alunos: qtdAlunos },
            alunos: qtdAlunos
          };
        });
        turmasOffline.sort((a: any, b: any) => a.nome.localeCompare(b.nome));
        setTodasTurmas(turmasOffline);
        setIsOfflineMode(true);
      } else {
        setTodasTurmas([]);
      }
    } catch (err) {
      console.error("Erro crítico ao ler offline:", err);
    }
  };

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    if (!navigator.onLine) {
      await carregarDadosOffline();
      setLoading(false);
      return;
    }
    try {
      if (!user) throw new Error("Usuário não autenticado");
      const turmasComContagem = await turmaService.findWithCount(user.escola_id);
      setTodasTurmas(turmasComContagem);
      setIsOfflineMode(false);
    } catch (err) {
      console.warn("Falha ao buscar dados online. Ativando modo offline...", err);
      await carregarDadosOffline();
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const grouped = turmaService.groupByTurno(todasTurmas);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return { text: "Bom dia", icon: Sunrise, color: "text-amber-500" };
    if (hour < 18) return { text: "Boa tarde", icon: Sun, color: "text-orange-500" };
    return { text: "Boa noite", icon: Moon, color: "text-indigo-500" };
  };

  const greeting = getGreeting();
  const GIcon = greeting.icon;

  const allTurnos = [
    { value: "manha", label: "Manhã", count: grouped.manha?.length || 0 },
    { value: "tarde", label: "Tarde", count: grouped.tarde?.length || 0 },
    { value: "noite", label: "Noite", count: grouped.noite?.length || 0 },
    { value: "integral", label: "Integral", count: grouped.integral?.length || 0 },
  ];

  // Filtra apenas turnos com turmas
  const turnosAtivos = allTurnos.filter(t => t.count > 0);

  // Define tab inicial se não definida ou se a atual ficou vazia
  useEffect(() => {
    if (turnosAtivos.length > 0) {
      if (!turnoTab || !turnosAtivos.find(t => t.value === turnoTab)) {
        setTurnoTab(turnosAtivos[0].value);
      }
    }
  }, [turnosAtivos, turnoTab]);

  const turmasFiltradas = turnoTab
    ? (grouped[turnoTab as keyof typeof grouped] || [])
    : [];

  if (loading) {
    return (
      <div className="app-page">
        <div className="app-page-header">
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-52" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-10 w-32 rounded-lg" />
            <Skeleton className="h-10 w-36 rounded-lg" />
          </div>
        </div>
        <div className="app-kpi-grid">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <div className="app-section p-6 space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-40" />
            <div className="flex gap-2">
              <Skeleton className="h-9 w-24 rounded-lg" />
              <Skeleton className="h-9 w-24 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-52 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-page">
      <div className="contents">
        {/* Header */}
        <div className="app-page-header">
          <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <GIcon className="h-4 w-4 text-secondary" />
                <span className="font-label text-label-md text-secondary">{greeting.text}</span>
                {isOfflineMode && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-warning-container px-2.5 py-0.5 font-label text-label-sm text-on-warning-container">
                    <WifiOff size={12} /> Offline
                  </span>
                )}
              </div>
              <h1 className="font-headline text-display-md-mobile text-on-surface sm:text-headline-lg">
                Página Inicial
              </h1>
              <p className="font-body text-body-md text-on-surface-variant">
                Realize chamadas e gerencie suas turmas
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <OfflineManager />
              <ImportTurmasDialog onSuccess={fetchDashboardData} />
            </div>
          </div>
        </div>

        {/* Info Cards */}
        <div>
          <InfoCards />
        </div>

        {/* Turmas Section */}
        <div className="app-section">
          {/* Section Header */}
          <div className="border-b border-outline-variant/50 p-4 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-soft text-on-primary-soft">
                  <LayoutGrid className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-headline text-title-lg text-on-surface">Minhas Turmas</h2>
                  <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                    {todasTurmas.length} turmas encontradas
                  </p>
                </div>
              </div>

              {/* Turno Filter */}
              <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {turnosAtivos.map((tab) => (
                  <button
                    key={tab.value}
                    onClick={() => setTurnoTab(tab.value)}
                    className={`min-h-[40px] whitespace-nowrap rounded-lg border px-3.5 py-2 font-label text-label-md transition-colors duration-state-change ease-state-change ${
                      turnoTab === tab.value
                        ? "border-primary/40 bg-primary-soft text-on-primary-soft"
                        : "border-outline-variant/60 bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Turmas Grid */}
          <div className="p-4 sm:p-6">
            {turmasFiltradas.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-container-low text-outline">
                  <RefreshCw className="h-7 w-7" />
                </div>
                <h3 className="mb-2 font-headline text-title-lg text-on-surface">Nenhuma turma disponível</h3>
                <p className="mb-4 max-w-sm font-body text-body-md text-on-surface-variant">
                  {isOfflineMode
                    ? "Você está offline e não há dados salvos. Conecte-se para baixar."
                    : "Não encontramos turmas vinculadas ao seu perfil."}
                </p>
                <Button variant="outline" onClick={fetchDashboardData}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Tentar Recarregar
                </Button>
              </div>
            ) : (
              <TurmasCards
                turmas={turmasFiltradas}
                loading={false}
                onRefresh={fetchDashboardData}
                turno={turnoTab === "todos" ? undefined : turnoTab}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
