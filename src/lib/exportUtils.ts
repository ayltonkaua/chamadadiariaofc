/**
 * exportUtils.ts
 *
 * Motor profissional de exportação de relatórios gerenciais em PDF (A4) e Excel (.xlsx)
 * com cabeçalho institucional da escola, logo, KPIs semânticos, paginação sem quebras
 * e bloco de validação da gestão.
 */

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { formatAnoLetivoShort } from "./studentHistoryData";

// =================== Types ===================

export type ExportTone = "primary" | "success" | "warning" | "error" | "neutral";

export interface ExportKPI {
  label: string;
  value: string | number;
  subtitle?: string;
  tone?: ExportTone;
}

export interface ExportTableData {
  headers: string[];
  rows: (string | number)[][];
  foot?: (string | number)[];
}

export interface ExportSchoolMeta {
  nome: string;
  endereco?: string | null;
  telefone?: string | null;
  email?: string | null;
  url_logo?: string | null;
  cor_primaria?: string | null;
}

export interface ExportDiagnostico {
  nivel: "saudavel" | "atencao" | "critico";
  titulo: string;
  descricao: string;
}

export interface DashboardExportTable {
  titulo: string;
  data: ExportTableData;
  startOnNewPage?: boolean;
  pageBanner?: string;
}

export interface DashboardExportData {
  nomeEscola: string;
  escola?: ExportSchoolMeta;
  periodo?: string;
  anoLetivo?: string;
  emitidoPor?: string;
  diagnostico?: ExportDiagnostico;
  kpis: ExportKPI[];
  tabelas: DashboardExportTable[];
  filtros?: {
    turno?: string;
    turmas?: string[];
  };
}

// =================== Helpers ===================

type RGB = [number, number, number];

function hexToRgb(hex?: string | null, fallback: RGB = [0, 70, 135]): RGB {
  if (!hex) return fallback;
  const clean = hex.trim().replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function mixWithWhite(rgb: RGB, ratio: number): RGB {
  return [
    Math.round(rgb[0] + (255 - rgb[0]) * ratio),
    Math.round(rgb[1] + (255 - rgb[1]) * ratio),
    Math.round(rgb[2] + (255 - rgb[2]) * ratio),
  ];
}

function getSchoolInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (name.trim().slice(0, 2) || "CD").toUpperCase();
}

async function loadLogoAsPngDataUrl(
  url: string,
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4500);
    const response = await fetch(url, { mode: "cors", signal: controller.signal });
    window.clearTimeout(timeout);
    if (!response.ok) return null;

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          const maxDim = 256;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          canvas.width = Math.max(1, Math.round((img.width || 100) * scale));
          canvas.height = Math.max(1, Math.round((img.height || 100) * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            URL.revokeObjectURL(objectUrl);
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/png");
          URL.revokeObjectURL(objectUrl);
          resolve({ dataUrl, width: canvas.width, height: canvas.height });
        } catch {
          URL.revokeObjectURL(objectUrl);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      img.src = objectUrl;
    });
  } catch {
    return null;
  }
}

export function formatPercent(value?: number | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${Number(value).toFixed(1).replace(".", ",")}%`;
}

export function classifyClassAttendance(taxaPresenca?: number | null): {
  label: string;
  level: "regular" | "atencao" | "critico" | "sem_dados";
} {
  if (taxaPresenca === null || taxaPresenca === undefined || Number.isNaN(taxaPresenca)) {
    return { label: "Sem dados", level: "sem_dados" };
  }
  if (taxaPresenca < 75) return { label: "Crítico (<75%)", level: "critico" };
  if (taxaPresenca < 80) return { label: "Atenção (<80%)", level: "atencao" };
  return { label: "Regular", level: "regular" };
}

export function calculateBuscaAtivaCoverage(params: {
  alunosRiscoIds: string[];
  alunosConsecutivosIds: string[];
  buscaAtivaMap: Map<string, { contatado: boolean; totalContatos: number }>;
}): {
  totalUnicosMonitorados: number;
  totalContatados: number;
  semContato: number;
  totalContatosRegistrados: number;
  coberturaPercentual: number | null;
} {
  const uniqueIds = Array.from(
    new Set([...params.alunosRiscoIds, ...params.alunosConsecutivosIds]),
  );

  let totalContatados = 0;
  let totalContatosRegistrados = 0;

  for (const id of uniqueIds) {
    const ba = params.buscaAtivaMap.get(id);
    if (ba?.contatado) {
      totalContatados += 1;
      totalContatosRegistrados += ba.totalContatos || 0;
    }
  }

  const totalUnicosMonitorados = uniqueIds.length;
  const semContato = Math.max(0, totalUnicosMonitorados - totalContatados);
  const coberturaPercentual =
    totalUnicosMonitorados > 0
      ? Number(((totalContatados / totalUnicosMonitorados) * 100).toFixed(1))
      : null;

  return {
    totalUnicosMonitorados,
    totalContatados,
    semContato,
    totalContatosRegistrados,
    coberturaPercentual,
  };
}

// =================== PDF Export ===================

export async function exportDashboardPDF(
  data: DashboardExportData,
  outputMode: "download" | "preview" = "download",
): Promise<void> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const schoolName = data.escola?.nome?.trim() || data.nomeEscola?.trim() || "Instituição de Ensino";
  const primaryRgb = hexToRgb(data.escola?.cor_primaria);
  const primarySoftRgb = mixWithWhite(primaryRgb, 0.9);
  const slateDark: RGB = [25, 28, 32];
  const slateMuted: RGB = [90, 98, 110];
  const borderColor: RGB = [212, 218, 228];

  const anoLetivoDisplay = formatAnoLetivoShort({ nome: data.anoLetivo });
  const emitidoEm = new Date();
  const docCode = `CD-GEST-${format(emitidoEm, "yyMMdd-HHmm")}`;

  const logoImage = data.escola?.url_logo
    ? await loadLogoAsPngDataUrl(data.escola.url_logo)
    : null;

  // =========================================================================
  // 1. CABEÇALHO OFICIAL DA ESCOLA
  // =========================================================================
  doc.setFillColor(...primaryRgb);
  doc.rect(0, 0, pageWidth, 4, "F");

  let y = 11;
  const logoBoxSize = 18;

  if (logoImage) {
    const ratio = Math.min(logoBoxSize / logoImage.width, logoBoxSize / logoImage.height);
    const drawW = logoImage.width * ratio;
    const drawH = logoImage.height * ratio;
    doc.addImage(
      logoImage.dataUrl,
      "PNG",
      marginX + (logoBoxSize - drawW) / 2,
      y + (logoBoxSize - drawH) / 2,
      drawW,
      drawH,
    );
  } else {
    doc.setFillColor(...primaryRgb);
    doc.roundedRect(marginX, y, logoBoxSize, logoBoxSize, 3, 3, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(
      getSchoolInitials(schoolName),
      marginX + logoBoxSize / 2,
      y + logoBoxSize / 2 + 4,
      { align: "center" },
    );
  }

  const headerTextX = marginX + logoBoxSize + 5;
  const headerMaxW = contentWidth - logoBoxSize - 38;
  let textY = y + 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...slateDark);
  const wrappedName = doc.splitTextToSize(schoolName, headerMaxW);
  doc.text(wrappedName.slice(0, 2), headerTextX, textY);
  textY += Math.min(wrappedName.length, 2) * 5;

  const contactParts = [
    data.escola?.endereco,
    data.escola?.telefone ? `Tel: ${data.escola.telefone}` : null,
    data.escola?.email,
  ].filter(Boolean);

  if (contactParts.length > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...slateMuted);
    doc.text(doc.splitTextToSize(contactParts.join("  ·  "), headerMaxW).slice(0, 2), headerTextX, textY);
  }

  // Selo ANO LETIVO completo (sem corte)
  const badgeW = 30;
  const badgeX = pageWidth - marginX - badgeW;
  doc.setFillColor(...primarySoftRgb);
  doc.setDrawColor(...primaryRgb);
  doc.setLineWidth(0.25);
  doc.roundedRect(badgeX, y + 1, badgeW, 13.5, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(...primaryRgb);
  doc.text("ANO LETIVO", badgeX + badgeW / 2, y + 5.5, { align: "center" });
  doc.setFontSize(anoLetivoDisplay.length > 6 ? 8.5 : 11);
  doc.text(anoLetivoDisplay, badgeX + badgeW / 2, y + 11.4, {
    align: "center",
    maxWidth: badgeW - 3,
  });

  y = Math.max(y + logoBoxSize + 4, textY + 6);

  // Faixa de título do relatório
  doc.setFillColor(...primarySoftRgb);
  doc.roundedRect(marginX, y, contentWidth, 9.5, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...primaryRgb);
  doc.text("RELATÓRIO GERENCIAL DE FREQUÊNCIA E PERMANÊNCIA", marginX + 3.5, y + 6.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...slateMuted);
  doc.text(
    `Emitido em ${format(emitidoEm, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}`,
    pageWidth - marginX - 3.5,
    y + 6.2,
    { align: "right" },
  );

  y += 13;

  // =========================================================================
  // 2. FAIXA DE DIAGNÓSTICO EXECUTIVO
  // =========================================================================
  if (data.diagnostico) {
    const diagColors: Record<
      ExportDiagnostico["nivel"],
      { bg: RGB; border: RGB; text: RGB }
    > = {
      saudavel: { bg: [236, 253, 245], border: [167, 243, 208], text: [0, 110, 45] },
      atencao: { bg: [255, 247, 237], border: [253, 213, 177], text: [144, 77, 0] },
      critico: { bg: [254, 242, 242], border: [254, 202, 202], text: [186, 26, 26] },
    };
    const style = diagColors[data.diagnostico.nivel];
    doc.setFillColor(...style.bg);
    doc.setDrawColor(...style.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, y, contentWidth, 12.5, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...style.text);
    doc.text(data.diagnostico.titulo.toUpperCase(), marginX + 3.5, y + 5.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(...slateDark);
    doc.text(
      doc.splitTextToSize(data.diagnostico.descricao, contentWidth - 7)[0] || "",
      marginX + 3.5,
      y + 10,
    );
    y += 16;
  }

  // =========================================================================
  // 3. INDICADORES PRINCIPAIS (KPI GRID 3 COLUNAS)
  // =========================================================================
  if (data.kpis.length > 0) {
    const toneColorMap: Record<ExportTone, RGB> = {
      primary: primaryRgb,
      success: [0, 110, 45],
      warning: [144, 77, 0],
      error: [186, 26, 26],
      neutral: slateDark,
    };

    const cols = 3;
    const gap = 3;
    const cardW = (contentWidth - gap * (cols - 1)) / cols;
    const cardH = 16.5;

    data.kpis.forEach((kpi, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const kx = marginX + col * (cardW + gap);
      const ky = y + row * (cardH + gap);
      const valColor = toneColorMap[kpi.tone || "primary"];

      doc.setFillColor(249, 249, 255);
      doc.setDrawColor(...borderColor);
      doc.setLineWidth(0.25);
      doc.roundedRect(kx, ky, cardW, cardH, 2, 2, "FD");

      doc.setFillColor(...valColor);
      doc.rect(kx, ky + 2, 1.3, cardH - 4, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.6);
      doc.setTextColor(...slateMuted);
      doc.text(kpi.label.toUpperCase(), kx + 3.8, ky + 4.8, { maxWidth: cardW - 6 });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...valColor);
      doc.text(String(kpi.value), kx + 3.8, ky + 10.6);

      if (kpi.subtitle) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.8);
        doc.setTextColor(...slateMuted);
        doc.text(doc.splitTextToSize(kpi.subtitle, cardW - 6)[0] || "", kx + 3.8, ky + 14.5);
      }
    });

    y += Math.ceil(data.kpis.length / cols) * (cardH + gap) + 4;
  }

  const drawContinuationHeader = (banner?: string) => {
    doc.setFillColor(...primaryRgb);
    doc.rect(0, 0, pageWidth, 3.2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(...slateDark);
    doc.text(schoolName, marginX, 9.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(...slateMuted);
    doc.text(
      `Relatório Gerencial  ·  Ano Letivo ${anoLetivoDisplay}`,
      pageWidth - marginX,
      9.5,
      { align: "right" },
    );
    doc.setDrawColor(...borderColor);
    doc.setLineWidth(0.25);
    doc.line(marginX, 12, pageWidth - marginX, 12);

    if (banner) {
      doc.setFillColor(...primarySoftRgb);
      doc.roundedRect(marginX, 15, contentWidth, 8.5, 2, 2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...primaryRgb);
      doc.text(banner, marginX + 3.5, 20.5);
      return 28;
    }
    return 18;
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 17) {
      doc.addPage();
      y = drawContinuationHeader();
    }
  };

  // =========================================================================
  // 4. TABELAS GERENCIAIS (COM PAGINAÇÃO LIMPA E CORES SEMÂNTICAS)
  // =========================================================================
  for (const tabela of data.tabelas) {
    if (tabela.startOnNewPage) {
      doc.addPage();
      y = drawContinuationHeader(tabela.pageBanner);
    } else {
      ensureSpace(28);
    }

    doc.setFillColor(...primaryRgb);
    doc.rect(marginX, y - 3.2, 2.2, 4.4, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.8);
    doc.setTextColor(...slateDark);
    doc.text(tabela.titulo, marginX + 4.5, y);
    y += 3.8;

    autoTable(doc, {
      startY: y,
      head: [tabela.data.headers],
      body: tabela.data.rows,
      foot: tabela.data.foot ? [tabela.data.foot] : undefined,
      rowPageBreak: "avoid",
      theme: "grid",
      styles: {
        fontSize: 8,
        cellPadding: 2.3,
        textColor: slateDark,
        lineColor: borderColor,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: primaryRgb,
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      footStyles: {
        fillColor: primarySoftRgb,
        textColor: primaryRgb,
        fontStyle: "bold",
      },
      alternateRowStyles: {
        fillColor: [250, 251, 255],
      },
      margin: { top: 20, bottom: 18, left: marginX, right: marginX },
      didDrawPage: (hookData) => {
        if (hookData.pageNumber > 1) {
          drawContinuationHeader();
        }
      },
      didParseCell: (cellData) => {
        if (cellData.section === "body") {
          const text = String(cellData.cell.raw || "");
          if (text === "Contatado" || text === "Regular") {
            cellData.cell.styles.textColor = [0, 110, 45];
            cellData.cell.styles.fontStyle = "bold";
          } else if (text === "Sem contato" || text.startsWith("Crítico")) {
            cellData.cell.styles.textColor = [186, 26, 26];
            cellData.cell.styles.fontStyle = "bold";
          } else if (text.startsWith("Atenção")) {
            cellData.cell.styles.textColor = [144, 77, 0];
            cellData.cell.styles.fontStyle = "bold";
          }
        }
      },
    });

    y = ((doc as any).lastAutoTable?.finalY ?? y + 20) + 8;
  }

  // =========================================================================
  // 5. BLOCO DE VALIDAÇÃO DA GESTÃO (INDIVISÍVEL)
  // =========================================================================
  ensureSpace(36);
  y += 8;
  const sigGap = 14;
  const sigW = (contentWidth - sigGap) / 2;
  const gestorSigs = [
    {
      title: "Gestor Escolar (Direção)",
      subtitle: schoolName,
    },
    {
      title: "Coordenação Pedagógica / Busca Ativa",
      subtitle: data.emitidoPor ? `Emitido por: ${data.emitidoPor}` : "Acompanhamento de Permanência",
    },
  ];

  gestorSigs.forEach((sig, idx) => {
    const sx = marginX + idx * (sigW + sigGap);
    doc.setDrawColor(...slateDark);
    doc.setLineWidth(0.3);
    doc.line(sx, y, sx + sigW, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(...slateDark);
    doc.text(sig.title, sx + sigW / 2, y + 4.5, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(...slateMuted);
    doc.text(doc.splitTextToSize(sig.subtitle, sigW)[0] || "", sx + sigW / 2, y + 8.5, {
      align: "center",
    });
  });

  // =========================================================================
  // 6. RODAPÉ INSTITUCIONAL EM TODAS AS PÁGINAS
  // =========================================================================
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...borderColor);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(...slateMuted);
    doc.text(
      `${schoolName}  ·  Chamada Diária  ·  ${docCode}`,
      marginX,
      pageHeight - 8.5,
    );
    doc.text(
      `Página ${i} de ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 8.5,
      { align: "right" },
    );
  }

  const safeSchool = schoolName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const filename = `Relatorio_Gerencial_${safeSchool}_${format(emitidoEm, "yyyyMMdd_HHmm")}.pdf`;

  if (outputMode === "preview") {
    const blobUrl = doc.output("bloburl");
    window.open(String(blobUrl), "_blank", "noopener,noreferrer");
  } else {
    doc.save(filename);
  }
}

// =================== Excel Export ===================

export function exportDashboardExcel(data: DashboardExportData): void {
  const workbook = XLSX.utils.book_new();
  const schoolName = data.escola?.nome || data.nomeEscola || "Escola";

  // Aba 1: Resumo Executivo & KPIs
  const resumoRows: (string | number)[][] = [
    ["Instituição", schoolName],
    ["Ano Letivo", formatAnoLetivoShort({ nome: data.anoLetivo })],
    ["Gerado em", format(new Date(), "dd/MM/yyyy HH:mm")],
    [],
    ["Indicador", "Valor", "Detalhe"],
    ...data.kpis.map((kpi) => [kpi.label, kpi.value, kpi.subtitle || ""]),
  ];
  const kpiSheet = XLSX.utils.aoa_to_sheet(resumoRows);
  XLSX.utils.book_append_sheet(workbook, kpiSheet, "Resumo Executivo");

  // Demais abas por tabela
  data.tabelas.forEach((tabela, idx) => {
    const sheetData: (string | number)[][] = [
      tabela.data.headers,
      ...tabela.data.rows,
      ...(tabela.data.foot ? [tabela.data.foot] : []),
    ];
    const sheet = XLSX.utils.aoa_to_sheet(sheetData);
    const safeName = tabela.titulo
      .replace(/[\\/*?:[\]]/g, "")
      .trim()
      .slice(0, 31) || `Tabela_${idx + 1}`;
    XLSX.utils.book_append_sheet(workbook, sheet, safeName);
  });

  const safeSchool = schoolName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const filename = `Relatorio_Gerencial_${safeSchool}_${format(new Date(), "yyyyMMdd_HHmm")}.xlsx`;
  XLSX.writeFile(workbook, filename);
}
