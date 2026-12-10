import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Users,
  History,
  GraduationCap,
  ClipboardList,
  WifiOff,
  Edit,
  Trash2,
  RefreshCw
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useEscolaConfig } from "@/contexts/EscolaConfigContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { getSchoolCache } from "@/lib/offlineStorage";

// Modais
import { EditTurmaDialog } from "./turmas/EditTurmaDialog";
import { DeleteTurmaDialog } from "./turmas/DeleteTurmaDialog";
import { EmptyState } from "@/components/ui/EmptyState";


// Interface
interface Turma {
  id: string;
  nome: string;
  escola_id: string;
  numero_sala?: string;
  turno?: string;
  _count?: { alunos: number };
  alunos?: number;
  user_id?: string;
}

interface TurmasCardsProps {
  turmas?: Turma[];
  loading?: boolean;
  onRefresh?: () => void;
  turno?: string;
}

// --- SUB-COMPONENTE: CARD VISUAL (MEMOIZED - Phase 3) ---
const TurmaCardItem = React.memo(({
  turma,
  onEdit,
  onDeleteRequest,
  corPrimaria,
  canEdit
}: {
  turma: Turma;
  onEdit: (t: Turma) => void;
  onDeleteRequest: (t: Turma) => void;
  corPrimaria: string;
  canEdit: boolean;
}) => {
  const navigate = useNavigate();
  const qtdAlunos = turma._count?.alunos ?? turma.alunos ?? 0;

  // Estilos dinâmicos baseados na cor da escola
  const borderStyle = { borderLeftColor: corPrimaria, borderLeftWidth: '5px' };

  return (
    <Card
      className="flex h-full flex-col border-outline-variant/70 bg-surface-container-lowest transition-colors duration-state-change ease-state-change hover:border-outline"
      style={borderStyle}
    >
      <CardHeader className="flex flex-row items-start justify-between space-y-0 px-4 pb-2 pt-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <CardTitle className="line-clamp-1 font-headline text-title-lg leading-tight text-on-surface" title={turma.nome}>
            {turma.nome}
          </CardTitle>
          <div className="flex flex-wrap gap-1.5">
            {turma.numero_sala && (
              <span className="rounded-full bg-surface-container-low px-2.5 py-0.5 font-label text-label-sm text-on-surface-variant">
                Sala {turma.numero_sala}
              </span>
            )}
            {turma.turno && (
              <Badge variant="outline" className="border-outline-variant/70 bg-surface-container-low px-2.5 py-0.5 font-label text-label-sm text-on-surface-variant">
                {turma.turno}
              </Badge>
            )}
          </div>
        </div>

        {/* Ações no Topo (Editar/Excluir) - Apenas se tiver permissão */}
        {canEdit && (
          <div className="-mr-1 flex shrink-0">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-lg text-on-surface-variant hover:bg-primary-soft hover:text-on-primary-soft"
              onClick={() => onEdit(turma)}
              aria-label={`Editar turma ${turma.nome}`}
            >
              <Edit className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-lg text-on-surface-variant hover:bg-error-container/60 hover:text-error"
              onClick={() => onDeleteRequest(turma)}
              aria-label={`Excluir turma ${turma.nome}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        )}
      </CardHeader>

      <CardContent className="flex flex-grow flex-col justify-center px-4 py-2">
        <div className="my-1.5 flex items-center gap-3.5 rounded-lg border border-outline-variant/50 bg-surface-container-low/70 p-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-on-primary-soft">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <span className="block font-headline text-headline-md leading-none text-on-surface tabular-nums">
              {qtdAlunos}
            </span>
            <span className="mt-0.5 block font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
              Alunos
            </span>
          </div>
        </div>
      </CardContent>

      <CardFooter className="grid grid-cols-2 gap-2.5 p-4 pt-2">
        <Button
          className="col-span-2 h-11 w-full bg-primary-container font-label text-label-lg text-on-primary hover:bg-primary"
          onClick={() => navigate(`/turmas/${turma.id}/chamada`)}
        >
          <ClipboardList className="h-4 w-4" />
          REALIZAR CHAMADA
        </Button>

        <Button
          variant="outline"
          className="h-10 w-full font-label text-label-md"
          onClick={() => navigate(`/turmas/${turma.id}/alunos`)}
        >
          <GraduationCap className="h-4 w-4" />
          Alunos
        </Button>

        <Button
          variant="outline"
          className="h-10 w-full font-label text-label-md"
          onClick={() => navigate(`/historico-chamada/${turma.id}`)}
        >
          <History className="h-4 w-4" />
          Histórico
        </Button>
      </CardFooter>
    </Card>
  );
});

TurmaCardItem.displayName = 'TurmaCardItem';

// --- COMPONENTE PRINCIPAL ---
export function TurmasCards({ turmas: turmasPai, loading: loadingPai, onRefresh, turno }: TurmasCardsProps) {
  const { user } = useAuth();
  const escolaId = user?.escola_id;

  // --- ADAPTAÇÃO AO SEU CONTEXTO ORIGINAL ---
  // Seu contexto retorna { config, loading, ... }
  const { config } = useEscolaConfig();

  // Pega a cor do objeto 'config' ou usa fallback
  const corPrimaria = config?.cor_primaria || "#004687";

  // Estados locais
  const [localTurmas, setLocalTurmas] = useState<Turma[]>([]);
  const [localLoading, setLocalLoading] = useState(false);
  const [isOfflineMode, setIsOfflineMode] = useState(!navigator.onLine);

  // Controle de Modais
  const [turmaParaEditar, setTurmaParaEditar] = useState<Turma | null>(null);
  const [turmaParaRemover, setTurmaParaRemover] = useState<Turma | null>(null);

  const turmasExibidas = turmasPai || localTurmas;
  const isLoading = loadingPai !== undefined ? loadingPai : localLoading;

  const CACHE_USER_KEY = 'cache_user_id';

  const fetchTurmasLocal = async () => {
    if (turmasPai) return;
    setLocalLoading(true);
    try {
      if (!user?.id) return;

      // NETWORK FIRST: Sempre tenta Supabase primeiro se estiver online
      // RLS já filtra por escola e role automaticamente
      if (navigator.onLine) {
        try {
          let query = supabase
            .from('turmas')
            .select(`id, nome, numero_sala, turno, escola_id, alunos:alunos(count)`)
            .order('nome');

          // Filtro de turno é opcional e pode ser aplicado se necessário
          if (turno) {
            query = query.eq('turno', turno);
          }

          const { data, error } = await query;

          if (error) throw error;

          const formatadas = (data || []).map((t: any) => ({
            id: t.id,
            nome: t.nome,
            escola_id: t.escola_id,
            numero_sala: t.numero_sala,
            turno: t.turno,
            _count: { alunos: t.alunos?.[0]?.count || 0 },
            alunos: t.alunos?.[0]?.count || 0
          }));

          setLocalTurmas(formatadas);
          setIsOfflineMode(false);
          return; // Sucesso, não precisa tentar cache
        } catch (error) {
          console.warn("[TurmasCards] Error fetching online, using cache...", error);
        }
      }

      // FALLBACK: Cache offline apenas se online falhou ou está offline
      console.log("[TurmasCards] OFFLINE - reading from IndexedDB");
      const dadosOffline = await getSchoolCache(user?.escola_id || '');

      if (dadosOffline && dadosOffline.turmas) {
        const turmasFiltradas = dadosOffline.turmas
          .filter((t: any) => (!turno || t.turno === turno))
          .map((t: any) => ({
            id: t.id,
            nome: t.nome,
            escola_id: t.escola_id,
            numero_sala: t.numero_sala,
            turno: t.turno,
            _count: { alunos: 0 },
            alunos: 0
          }));

        setLocalTurmas(turmasFiltradas);
        setIsOfflineMode(true);
      } else {
        setLocalTurmas([]);
        setIsOfflineMode(true);
      }
    } catch (error) {
      console.error("Erro fetch local:", error);
      setLocalTurmas([]);
    } finally {
      setLocalLoading(false);
    }
  };

  useEffect(() => {
    fetchTurmasLocal();
    const handleStatus = () => setIsOfflineMode(!navigator.onLine);
    window.addEventListener('online', handleStatus);
    window.addEventListener('offline', handleStatus);
    return () => {
      window.removeEventListener('online', handleStatus);
      window.removeEventListener('offline', handleStatus);
    };
  }, [user, turno, turmasPai]);

  const handleRefreshGlobal = () => {
    if (onRefresh) onRefresh();
    fetchTurmasLocal();
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse p-2">
        {[1, 2, 3].map((i) => <div key={i} className="h-64 bg-slate-100 rounded-lg"></div>)}
      </div>
    );
  }

  // Verificação de permissão para mostrar botões administrativos
  // Staff (admin, diretor, coordenador, secretario, super_admin, gestor) pode gerenciar
  // Professores NÃO devem ver botões de editar/excluir/importar
  const userRole = (user?.role || '').toLowerCase();
  const isManager = ['admin', 'diretor', 'coordenador', 'secretario', 'super_admin', 'gestor'].includes(userRole);

  // DEBUG: Log para diagnóstico
  console.log('[TurmasCards] turmasPai:', turmasPai ? 'provided' : 'undefined');
  console.log('[TurmasCards] isManager:', isManager);
  console.log('[TurmasCards] userRole:', userRole);
  console.log('[TurmasCards] showImportButton:', isManager); // Agora mostra sempre que isManager for true

  return (
    <>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 px-1 gap-4">
        <div className="flex items-center gap-2">
          {turno && !turmasPai && <h2 className="text-2xl font-bold text-gray-800">Turmas {turno}</h2>}
          {isOfflineMode && (
            <span className="text-xs bg-yellow-100 text-yellow-800 px-3 py-1 rounded-full flex items-center gap-2 border border-yellow-200 font-medium">
              <WifiOff size={14} /> Modo Offline
            </span>
          )}
        </div>
      </div>

      {turmasExibidas.length === 0 ? (
        <EmptyState
          icon={RefreshCw}
          title="Nenhuma turma encontrada"
          description={isManager
            ? "Você ainda não tem turmas cadastradas ou vinculadas neste turno."
            : "Nenhuma turma vinculada ao seu perfil. Entre em contato com a coordenação."}
          action={
            <Button variant="outline" onClick={handleRefreshGlobal}>
              Recarregar Página
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6 animate-in fade-in pb-20">
          {turmasExibidas.map((turma) => (
            <TurmaCardItem
              key={turma.id}
              turma={turma}
              onEdit={setTurmaParaEditar}
              onDeleteRequest={setTurmaParaRemover}
              corPrimaria={corPrimaria}
              canEdit={isManager}
            />
          ))}
        </div>
      )}

      {/* --- MODAIS --- */}
      {turmaParaEditar && (
        <EditTurmaDialog
          open={!!turmaParaEditar}
          onOpenChange={(open) => !open && setTurmaParaEditar(null)}
          turma={turmaParaEditar}
          onSuccess={handleRefreshGlobal}
        />
      )}

      {turmaParaRemover && (
        <DeleteTurmaDialog
          open={!!turmaParaRemover}
          onOpenChange={(open) => !open && setTurmaParaRemover(null)}
          turma={turmaParaRemover}
          onSuccess={handleRefreshGlobal}
        />
      )}
    </>
  );
}