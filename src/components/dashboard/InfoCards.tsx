/**
 * Info Cards - Dashboard Component
 * 
 * Cards informativos usando cores da escola.
 * Chamadas Hoje = quantidade de turmas com chamada realizada hoje(não total de presenças).
 */

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Users, GraduationCap, CheckCircle, TrendingUp } from "lucide-react";
import { KpiCard } from "@/components/ui/KpiCard";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { getSchoolCache } from "@/lib/offlineStorage";

interface Stats {
  totalAlunos: number;
  totalTurmas: number;
  chamadasHoje: number;
  frequenciaGeral: number;
}

export function InfoCards() {
  const { user } = useAuth();
  const isProfessor = user?.role === 'professor';
  const [stats, setStats] = useState<Stats>({
    totalAlunos: 0,
    totalTurmas: 0,
    chamadasHoje: 0,
    frequenciaGeral: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      setLoading(true);
      const today = format(new Date(), 'yyyy-MM-dd');

      if (navigator.onLine && user?.escola_id) {
        try {
          // 1. Buscar ID do ano letivo ativo
          const { data: anoAtivo } = await supabase
            .from("anos_letivos")
            .select("id")
            .eq("escola_id", user.escola_id)
            .eq("status", "aberto")
            .maybeSingle();

          const anoAtivoId = anoAtivo?.id || null;

          // 2. Buscar turmas do ano ativo OU sem ano (legado)
          let turmasQuery = supabase
            .from("turmas")
            .select("id")
            .eq("escola_id", user.escola_id);

          if (anoAtivoId) {
            // Ano ativo existe: pegar turmas desse ano OU sem ano
            turmasQuery = turmasQuery.or(`ano_letivo_id.eq.${anoAtivoId},ano_letivo_id.is.null`);
          } else {
            // Sem ano ativo: pegar apenas turmas sem ano (legado)
            turmasQuery = turmasQuery.is("ano_letivo_id", null);
          }

          const { data: turmasAtivas } = await turmasQuery;
          const turmaIds = turmasAtivas?.map(t => t.id) || [];
          const turmasCount = turmaIds.length;

          // 2. Contar alunos apenas das turmas ativas
          let alunosCount = 0;
          if (turmaIds.length > 0) {
            const { count } = await supabase
              .from("alunos")
              .select("id", { count: "exact", head: true })
              .eq("escola_id", user.escola_id)
              .in("turma_id", turmaIds);
            alunosCount = count || 0;
          }

          // 3. Busca turmas DISTINTAS com chamada hoje (apenas turmas ativas)
          let turmasComChamadaCount = 0;
          if (turmaIds.length > 0) {
            const { data: chamadasData } = await supabase
              .from("presencas")
              .select("turma_id")
              .eq("data_chamada", today)
              .in("turma_id", turmaIds);

            const turmasComChamada = new Set(chamadasData?.map(p => p.turma_id) || []);
            turmasComChamadaCount = turmasComChamada.size;
          }

          // 4. Get frequency últimos 30 dias (apenas turmas ativas)
          let frequencia = 100;
          if (turmaIds.length > 0) {
            const thirtyDaysAgo = format(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd');
            const { data: presencas } = await supabase
              .from("presencas")
              .select("presente")
              .gte("data_chamada", thirtyDaysAgo)
              .in("turma_id", turmaIds);

            const total = presencas?.length || 0;
            const presentes = presencas?.filter((p: any) => p.presente).length || 0;
            frequencia = total > 0 ? Math.round((presentes / total) * 100) : 100;
          }

          setStats({
            totalAlunos: alunosCount,
            totalTurmas: turmasCount,
            chamadasHoje: turmasComChamadaCount,
            frequenciaGeral: frequencia,
          });
        } catch (error) {
          console.error('Error fetching stats:', error);
        }
      } else {
        try {
          const dadosOffline = await getSchoolCache(user?.escola_id || '');
          if (dadosOffline) {
            setStats({
              totalAlunos: dadosOffline.alunos.length,
              totalTurmas: dadosOffline.turmas.length,
              chamadasHoje: 0,
              frequenciaGeral: 85,
            });
          }
        } catch (err) {
          console.error(err);
        }
      }
      setLoading(false);
    };

    fetchStats();
  }, [user?.escola_id]);

  const cards = [
    {
      title: isProfessor ? "Meus Alunos" : "Total de Alunos",
      value: stats.totalAlunos,
      icon: Users,
    },
    {
      title: isProfessor ? "Minhas Turmas" : "Turmas Ativas",
      value: stats.totalTurmas,
      icon: GraduationCap,
    },
    {
      title: "Chamadas Hoje",
      value: stats.chamadasHoje,
      icon: CheckCircle,
      subtitle: "turmas"
    },
    {
      title: "Frequência (30d)",
      value: `${stats.frequenciaGeral}%`,
      icon: TrendingUp,
      isFrequency: true,
    },
  ];

  return (
    <div className="app-kpi-grid">
      {cards.map((card, index) => (
        <KpiCard
          key={index}
          label={card.title}
          value={card.value}
          subtitle={card.subtitle}
          icon={card.icon}
          loading={loading}
          tone={
            card.isFrequency
              ? stats.frequenciaGeral < 75
                ? "error"
                : stats.frequenciaGeral < 80
                  ? "warning"
                  : "success"
              : "primary"
          }
        />
      ))}
    </div>
  );
}