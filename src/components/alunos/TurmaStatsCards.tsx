import { AlertTriangle, Percent, UserX, Users } from "lucide-react";
import { KpiCard } from "@/components/ui/KpiCard";

interface TurmaStatsCardsProps {
  turmaInfo: {
    nome: string;
    numero_sala: string;
    totalAlunos?: number;
    alunosFaltosos?: number;
    alunosPresentes?: number;
    alunosEmAtencao?: number;
    percentualPresencaHoje?: number;
  } | null;
}

export const TurmaStatsCards = ({ turmaInfo }: TurmaStatsCardsProps) => {
  if (!turmaInfo) return null;

  const chamadaRealizada = turmaInfo.percentualPresencaHoje !== undefined;
  const presencaHoje = turmaInfo.percentualPresencaHoje || 0;
  const presencaTone = !chamadaRealizada
    ? "neutral"
    : presencaHoje >= 75
      ? "success"
      : presencaHoje >= 50
        ? "warning"
        : "error";

  return (
    <div className="app-kpi-grid">
      <KpiCard
        label="Total de alunos"
        value={turmaInfo.totalAlunos || 0}
        icon={Users}
        tone="primary"
      />
      <KpiCard
        label="Em atenção"
        value={turmaInfo.alunosEmAtencao || 0}
        subtitle="30d"
        icon={AlertTriangle}
        tone={(turmaInfo.alunosEmAtencao || 0) > 0 ? "warning" : "neutral"}
      />
      <KpiCard
        label="Faltaram hoje"
        value={chamadaRealizada ? turmaInfo.alunosFaltosos || 0 : "—"}
        subtitle={chamadaRealizada ? undefined : "pendente"}
        icon={UserX}
        tone={chamadaRealizada && (turmaInfo.alunosFaltosos || 0) > 0 ? "error" : "neutral"}
      />
      <KpiCard
        label="Presença hoje"
        value={chamadaRealizada ? `${presencaHoje}%` : "—"}
        subtitle={chamadaRealizada ? undefined : "pendente"}
        icon={Percent}
        tone={presencaTone}
      />
    </div>
  );
};
