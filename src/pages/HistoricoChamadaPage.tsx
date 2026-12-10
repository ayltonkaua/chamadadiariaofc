import React from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { useHistoricoChamada } from "@/hooks/useHistoricoChamada";
import { EstatisticasChamada } from "@/components/historico/EstatsticasChamada";
import { TabelaChamadas } from "@/components/historico/TabelaChamadas";

const HistoricoChamadaPage: React.FC = () => {
  const { turmaId } = useParams<{ turmaId: string }>();
  const navigate = useNavigate();
  const { turma, historico, loading, editarChamada, excluirChamada } = useHistoricoChamada(turmaId);

  const voltar = () => {
    navigate("/dashboard");
  };

  return (
    <div className="app-page max-w-6xl">
      <div className="app-page-header sm:items-center">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={voltar} aria-label="Voltar para Página Inicial">
            <ArrowLeft size={20} />
          </Button>
          <div>
            <p className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
              Turmas / Histórico
            </p>
            <h1 className="font-headline text-headline-md text-on-surface sm:text-headline-lg">
              Histórico de Chamadas
              {turma && <span className="text-primary-container"> · {turma.nome}</span>}
            </h1>
          </div>
        </div>
      </div>

      <div className="app-section p-4 sm:p-6">
        {loading ? (
          <div className="py-10 text-center font-body text-body-md text-on-surface-variant">
            Carregando dados...
          </div>
        ) : (
          <TabelaChamadas
            historico={historico}
            onEditarChamada={editarChamada}
            onExcluirChamada={excluirChamada}
          />
        )}
      </div>

      <EstatisticasChamada historico={historico} />
    </div>
  );
};

export default HistoricoChamadaPage;

