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
      <div className="app-page-header lg:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft">
            <CloudDownload className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-headline text-display-md-mobile text-on-surface sm:text-headline-lg">
              Central SIEPE
            </h1>
            <p className="mt-1 font-body text-body-md text-on-surface-variant">
              Todas as operações do SIEPE em um só lugar: importação de turmas, boletins e faltas em lote, histórico PDF, mapas e conciliação de atestados.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SiepeSyncLoteModal onSuccess={handleSiepeSyncSuccess} />
          <SiepeImportTurmasModal onSuccess={handleSiepeSyncSuccess} />
          <SiepeHistoricoPdfModal />
        </div>
      </div>

      <PainelAnaliticoSiepe />
    </main>
  );
}
