import React from "react";
import { CloudDownload } from "lucide-react";
import { PainelAnaliticoSiepe } from "@/components/dashboard/PainelAnaliticoSiepe";
import { SiepeImportTurmasModal } from "@/components/siepe/SiepeImportTurmasModal";
import { SiepeSyncLoteModal } from "@/components/siepe/SiepeSyncLoteModal";
import { SiepeHistoricoPdfModal } from "@/components/siepe/SiepeHistoricoPdfModal";
import { queryClient } from "@/providers/query-client";

export default function CentralSiepePage() {
  const handleSiepeSyncSuccess = () => {
    void queryClient.invalidateQueries({ queryKey: ["painel-siepe-escola"] });
  };

  return (
    <main className="app-page max-w-7xl space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <CloudDownload className="h-6 w-6 text-indigo-600" />
            Central SIEPE
          </h1>
          <p className="text-sm text-slate-500">
            Todas as operações do SIEPE em um só lugar: importação de turmas, boletins e faltas em lote, histórico PDF, mapas e conciliação de atestados.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <SiepeSyncLoteModal onSuccess={handleSiepeSyncSuccess} />
          <SiepeImportTurmasModal onSuccess={handleSiepeSyncSuccess} />
          <SiepeHistoricoPdfModal />
        </div>
      </div>

      <PainelAnaliticoSiepe />
    </main>
  );
}
