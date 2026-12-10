/**
 * ExportButton Component
 *
 * Exporta o Relatório Gerencial da escola em PDF profissional (Visualizar/Imprimir ou Baixar)
 * e Excel (.xlsx), levando o cabeçalho oficial da escola e cálculos corrigidos.
 */

import { useState } from "react";
import { Download, Eye, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import {
  calculateBuscaAtivaCoverage,
  classifyClassAttendance,
  exportDashboardExcel,
  exportDashboardPDF,
  formatPercent,
  type DashboardExportData,
  type ExportDiagnostico,
  type ExportKPI,
} from "@/lib/exportUtils";
import { useAuth } from "@/contexts/AuthContext";
import { useEscolaConfig } from "@/contexts/EscolaConfigContext";
import type {
  AlunoFaltasConsecutivasData,
  AlunoRiscoData,
  KpiAdminData,
  KpiData,
  TurmaComparisonData,
} from "@/domains";
import { gestorService } from "@/domains/gestor/services/gestor.service";

interface ExportButtonProps {
  escolaId: string;
  anoLetivoId?: string;
  nomeEscola: string;
  anoLetivo?: string;
  kpis: KpiData | null;
  kpisAdmin: KpiAdminData | null;
  turmasData: TurmaComparisonData[];
  alunosRisco: AlunoRiscoData[];
  alunosConsecutivos: AlunoFaltasConsecutivasData[];
  disabled?: boolean;
}

export function ExportButton({
  escolaId,
  anoLetivoId,
  nomeEscola,
  anoLetivo,
  kpis,
  kpisAdmin,
  turmasData,
  alunosRisco,
  alunosConsecutivos,
  disabled = false,
}: ExportButtonProps) {
  const { user } = useAuth();
  const { config } = useEscolaConfig();
  const [isExporting, setIsExporting] = useState(false);

  const prepareExportData = async (): Promise<DashboardExportData> => {
    const alunosRiscoIds = alunosRisco.map((a) => a.aluno_id);
    const alunosConsecIds = alunosConsecutivos.map((a) => a.aluno_id);
    const alunosComRiscoIds = Array.from(new Set([...alunosRiscoIds, ...alunosConsecIds]));

    const [resumoMensal, buscaAtivaResumo] = await Promise.all([
      gestorService.getResumoMensal(escolaId, anoLetivoId),
      gestorService.getBuscaAtivaResumo(escolaId, alunosComRiscoIds),
    ]);

    const cobertura = calculateBuscaAtivaCoverage({
      alunosRiscoIds,
      alunosConsecutivosIds: alunosConsecIds,
      buscaAtivaMap: buscaAtivaResumo,
    });

    const totalAlunos = kpis?.total_alunos || 0;
    const taxaGeral = kpis?.taxa_presenca_geral ?? null;
    const percentualRisco =
      totalAlunos > 0 ? Number(((alunosRisco.length / totalAlunos) * 100).toFixed(1)) : 0;
    const semChamadaHoje = kpisAdmin?.turmas_sem_chamada || 0;
    const totalPendencias =
      (kpisAdmin?.atestados_pendentes || 0) + (kpisAdmin?.justificativas_a_rever || 0);

    // Diagnóstico operacional coerente com o Painel do Gestor
    let diagnostico: ExportDiagnostico;
    if (
      semChamadaHoje >= 3 ||
      alunosRisco.length >= 10 ||
      (typeof taxaGeral === "number" && taxaGeral < 75)
    ) {
      diagnostico = {
        nivel: "critico",
        titulo: "Operação Crítica — Ação Imediata Recomendada",
        descricao: `${alunosRisco.length} aluno(s) em risco, ${cobertura.semContato} caso(s) prioritário(s) sem contato de Busca Ativa e ${semChamadaHoje} turma(s) sem chamada registrada.`,
      };
    } else if (
      semChamadaHoje > 0 ||
      totalPendencias > 0 ||
      alunosRisco.length > 0 ||
      (typeof taxaGeral === "number" && taxaGeral < 85)
    ) {
      diagnostico = {
        nivel: "atencao",
        titulo: "Operação em Atenção",
        descricao: `Presença geral em ${formatPercent(taxaGeral)} com ${cobertura.semContato} caso(s) aguardando primeiro contato e ${totalPendencias} pendência(s) administrativa(s).`,
      };
    } else {
      diagnostico = {
        nivel: "saudavel",
        titulo: "Operação Saudável",
        descricao: `Presença geral consolidada em ${formatPercent(taxaGeral)} sem alertas críticos abertos no escopo selecionado.`,
      };
    }

    // 6 KPIs executivos com cálculos precisos e cores semânticas
    const exportKpis: ExportKPI[] = [
      {
        label: "Presença Geral",
        value: formatPercent(taxaGeral),
        subtitle: "Meta LDB >= 75% · Pé-de-Meia >= 80%",
        tone:
          typeof taxaGeral === "number"
            ? taxaGeral < 75
              ? "error"
              : taxaGeral < 80
                ? "warning"
                : "success"
            : "primary",
      },
      {
        label: "Estudantes Ativos",
        value: new Intl.NumberFormat("pt-BR").format(totalAlunos),
        subtitle: `${turmasData.length} turma(s) no escopo`,
        tone: "primary",
      },
      {
        label: "Alunos em Risco (5+ faltas)",
        value: alunosRisco.length,
        subtitle: totalAlunos > 0 ? `${formatPercent(percentualRisco)} da escola` : "No período",
        tone: alunosRisco.length > 0 ? "error" : "success",
      },
      {
        label: "3+ Faltas Consecutivas",
        value: alunosConsecutivos.length,
        subtitle: "Alerta imediato de evasão",
        tone: alunosConsecutivos.length > 0 ? "warning" : "success",
      },
      {
        label: "Cobertura Busca Ativa",
        value:
          cobertura.coberturaPercentual !== null
            ? formatPercent(cobertura.coberturaPercentual)
            : "—",
        subtitle: `${cobertura.totalContatados}/${cobertura.totalUnicosMonitorados} casos (${cobertura.totalContatosRegistrados} contatos)`,
        tone:
          cobertura.coberturaPercentual === null
            ? "neutral"
            : cobertura.coberturaPercentual >= 80
              ? "success"
              : cobertura.coberturaPercentual >= 50
                ? "warning"
                : "error",
      },
      {
        label: "Casos Sem Contato BA",
        value: cobertura.semContato,
        subtitle:
          totalPendencias > 0
            ? `+ ${totalPendencias} pendência(s) de atestado`
            : "Fila prioritária de retorno",
        tone: cobertura.semContato > 0 ? "error" : "success",
      },
    ];

    const tabelas: DashboardExportData["tabelas"] = [];

    // 1. Resumo Mensal de Frequência (cálculo corrigido com faltas justificadas separadas)
    if (resumoMensal.length > 0) {
      const somaChamadas = resumoMensal.reduce((acc, m) => acc + m.chamadasRealizadas, 0);
      const somaPresencas = resumoMensal.reduce((acc, m) => acc + m.totalPresencas, 0);
      const somaJustificadas = resumoMensal.reduce(
        (acc, m) => acc + (m.totalFaltasJustificadas || 0),
        0,
      );
      const somaFaltas = resumoMensal.reduce((acc, m) => acc + m.totalFaltas, 0);
      const totalReg = somaPresencas + somaJustificadas + somaFaltas;
      const freqConsolidada =
        totalReg > 0 ? ((somaPresencas + somaJustificadas) / totalReg) * 100 : null;
      const faltasConsolidada = totalReg > 0 ? (somaFaltas / totalReg) * 100 : null;

      tabelas.push({
        titulo: "Evolução Mensal de Frequência (Chamada Diária)",
        data: {
          headers: [
            "Mês / Ano",
            "Chamadas",
            "Presenças",
            "Justificadas",
            "Faltas (FNJ)",
            "% Frequência",
            "% Faltas",
          ],
          rows: resumoMensal.map((m) => [
            m.mes,
            m.chamadasRealizadas,
            m.totalPresencas,
            m.totalFaltasJustificadas ?? 0,
            m.totalFaltas,
            formatPercent(m.taxaPresenca),
            formatPercent(m.percentualFaltas),
          ]),
          foot: [
            "Total Consolidado",
            somaChamadas,
            somaPresencas,
            somaJustificadas,
            somaFaltas,
            formatPercent(freqConsolidada),
            formatPercent(faltasConsolidada),
          ],
        },
      });
    }

    // 2. Frequência por Turma (ordenada da menor presença para a maior para decisão imediata)
    if (turmasData.length > 0) {
      const turmasOrdenadas = [...turmasData].sort(
        (a, b) => (a.taxa_presenca ?? 0) - (b.taxa_presenca ?? 0),
      );
      const mediaTurmas =
        turmasOrdenadas.reduce((acc, t) => acc + (t.taxa_presenca || 0), 0) /
        turmasOrdenadas.length;

      tabelas.push({
        titulo: "Desempenho de Frequência por Turma (Ordenado por Prioridade)",
        data: {
          headers: ["Turma", "Taxa de Presença", "Alunos em Risco", "Situação"],
          rows: turmasOrdenadas.map((t) => {
            const countRisco = alunosRisco.filter(
              (a) => a.turma_nome === t.turma_nome,
            ).length;
            const status = classifyClassAttendance(t.taxa_presenca);
            return [
              t.turma_nome || "—",
              formatPercent(t.taxa_presenca),
              countRisco,
              status.label,
            ];
          }),
          foot: [
            `Média (${turmasOrdenadas.length} turmas)`,
            formatPercent(mediaTurmas),
            alunosRisco.length,
            classifyClassAttendance(mediaTurmas).label,
          ],
        },
      });
    }

    // 3. Alunos em Risco — sempre em nova página dedicada de Busca Ativa (sem quebra feia)
    let startedBuscaAtivaPage = false;

    if (alunosRisco.length > 0) {
      startedBuscaAtivaPage = true;
      tabelas.push({
        titulo: "Alunos em Risco de Evasão (5+ Faltas no Período)",
        startOnNewPage: true,
        pageBanner: "PRIORIDADES DE BUSCA ATIVA E PERMANÊNCIA ESCOLAR",
        data: {
          headers: ["Estudante", "Turma", "Faltas", "Status Busca Ativa", "Último Contato"],
          rows: [...alunosRisco]
            .sort((a, b) => (b.total_faltas || 0) - (a.total_faltas || 0))
            .map((a) => {
              const ba = buscaAtivaResumo.get(a.aluno_id);
              return [
                a.aluno_nome || "—",
                a.turma_nome || "—",
                a.total_faltas || 0,
                ba?.contatado ? "Contatado" : "Sem contato",
                ba?.ultimoContato
                  ? new Date(ba.ultimoContato).toLocaleDateString("pt-BR")
                  : "—",
              ];
            }),
        },
      });
    }

    // 4. Alunos com Faltas Consecutivas
    if (alunosConsecutivos.length > 0) {
      tabelas.push({
        titulo: "Alunos com 3 ou Mais Faltas Consecutivas",
        startOnNewPage: !startedBuscaAtivaPage,
        pageBanner: !startedBuscaAtivaPage
          ? "PRIORIDADES DE BUSCA ATIVA E PERMANÊNCIA ESCOLAR"
          : undefined,
        data: {
          headers: [
            "Estudante",
            "Turma",
            "Faltas Seguidas",
            "Status Busca Ativa",
            "Último Contato",
          ],
          rows: [...alunosConsecutivos]
            .sort(
              (a, b) =>
                (b.contagem_faltas_consecutivas || 0) -
                (a.contagem_faltas_consecutivas || 0),
            )
            .map((a) => {
              const ba = buscaAtivaResumo.get(a.aluno_id);
              return [
                a.aluno_nome || "—",
                a.turma_nome || "—",
                a.contagem_faltas_consecutivas || 0,
                ba?.contatado ? "Contatado" : "Sem contato",
                ba?.ultimoContato
                  ? new Date(ba.ultimoContato).toLocaleDateString("pt-BR")
                  : "—",
              ];
            }),
        },
      });
    }

    return {
      nomeEscola: config?.nome || nomeEscola,
      escola: {
        nome: config?.nome || nomeEscola,
        endereco: config?.endereco,
        telefone: config?.telefone,
        email: config?.email,
        url_logo: config?.url_logo,
        cor_primaria: config?.cor_primaria || "#004687",
      },
      anoLetivo,
      emitidoPor: user?.username || user?.email || undefined,
      diagnostico,
      kpis: exportKpis,
      tabelas,
    };
  };

  const handleExportPDF = async (mode: "download" | "preview") => {
    setIsExporting(true);
    try {
      const data = await prepareExportData();
      await exportDashboardPDF(data, mode);
      toast({
        title: mode === "preview" ? "PDF aberto para impressão" : "PDF Gerencial Exportado!",
        description: "Relatório gerado com cabeçalho oficial da escola e cálculos consolidados.",
      });
    } catch (error) {
      console.error("Erro ao exportar PDF:", error);
      toast({
        title: "Erro ao exportar PDF",
        description: "Não foi possível gerar o relatório. Tente novamente.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      const data = await prepareExportData();
      exportDashboardExcel(data);
      toast({
        title: "Planilha Excel Exportada!",
        description: "O download do arquivo .xlsx foi iniciado.",
      });
    } catch (error) {
      console.error("Erro ao exportar Excel:", error);
      toast({
        title: "Erro ao exportar Excel",
        description: "Não foi possível gerar a planilha. Tente novamente.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={disabled || isExporting}>
          {isExporting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Download className="mr-2 h-4 w-4" />
          )}
          {isExporting ? "Gerando..." : "Exportar Relatório"}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => void handleExportPDF("preview")} disabled={isExporting}>
          <Eye className="mr-2 h-4 w-4 text-primary-container" />
          Visualizar / Imprimir PDF
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void handleExportPDF("download")} disabled={isExporting}>
          <FileText className="mr-2 h-4 w-4 text-primary-container" />
          Baixar Relatório PDF
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void handleExportExcel()} disabled={isExporting}>
          <FileSpreadsheet className="mr-2 h-4 w-4 text-success" />
          Exportar Planilha (Excel)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
