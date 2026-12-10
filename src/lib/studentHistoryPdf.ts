import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import type {
  StudentHistoryPdfOptions,
  StudentHistoryPdfPayload,
} from "./studentHistoryData";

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

function formatDateBr(value?: string | null): string {
  if (!value) return "—";
  if (value.includes("/")) return value;
  try {
    return format(parseISO(value), "dd/MM/yyyy");
  } catch {
    return value;
  }
}

function formatNote(value: number | null): string {
  if (value === null || Number.isNaN(value)) return "—";
  return value.toFixed(1).replace(".", ",");
}

function formatPercent(value: number | null): string {
  if (value === null || Number.isNaN(value)) return "—";
  return `${value.toFixed(1).replace(".", ",")}%`;
}

function getSchoolInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || "CD").toUpperCase();
}

async function loadImageAsPngDataUrl(url: string): Promise<{
  dataUrl: string;
  width: number;
  height: number;
} | null> {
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

function buildDocumentCode(alunoId: string, date: Date): string {
  const shortId = alunoId.replace(/-/g, "").slice(0, 6).toUpperCase();
  const stamp = format(date, "yyMMdd");
  return `CD-${stamp}-${shortId}`;
}

export async function generateStudentHistoryPdf(
  payload: StudentHistoryPdfPayload,
  options: StudentHistoryPdfOptions,
  outputMode: "download" | "preview" = "download",
): Promise<void> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const primaryRgb = hexToRgb(payload.escola.cor_primaria);
  const primarySoftRgb = mixWithWhite(primaryRgb, 0.9);
  const slateDark: RGB = [25, 28, 32];
  const slateMuted: RGB = [90, 98, 110];
  const borderColor: RGB = [212, 218, 228];

  const schoolName = payload.escola.nome?.trim() || "Instituição de Ensino";
  const subtituloInstitucional =
    options.subtituloInstitucional?.trim() ||
    payload.escola.subtituloInstitucional?.trim() ||
    "";
  const docCode = buildDocumentCode(payload.aluno.id, payload.emitidoEm);

  // Carrega logo da escola se existir
  const logoImage = payload.escola.url_logo
    ? await loadImageAsPngDataUrl(payload.escola.url_logo)
    : null;

  // =========================================================================
  // 1. CABEÇALHO OFICIAL DA ESCOLA
  // =========================================================================
  doc.setFillColor(...primaryRgb);
  doc.rect(0, 0, pageWidth, 4, "F");

  let y = 11;
  const logoBoxSize = 18;

  if (logoImage) {
    const ratio = Math.min(
      logoBoxSize / logoImage.width,
      logoBoxSize / logoImage.height,
    );
    const drawW = logoImage.width * ratio;
    const drawH = logoImage.height * ratio;
    const offsetX = marginX + (logoBoxSize - drawW) / 2;
    const offsetY = y + (logoBoxSize - drawH) / 2;
    doc.addImage(logoImage.dataUrl, "PNG", offsetX, offsetY, drawW, drawH);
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

  let textY = y + 4.5;
  if (subtituloInstitucional) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...primaryRgb);
    doc.text(subtituloInstitucional.toUpperCase(), headerTextX, textY, {
      maxWidth: headerMaxW,
    });
    textY += 4.2;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...slateDark);
  const wrappedSchoolName = doc.splitTextToSize(schoolName, headerMaxW);
  doc.text(wrappedSchoolName.slice(0, 2), headerTextX, textY);
  textY += Math.min(wrappedSchoolName.length, 2) * 5;

  const contactParts = [
    payload.escola.endereco,
    payload.escola.telefone ? `Tel: ${payload.escola.telefone}` : null,
    payload.escola.email,
  ].filter(Boolean);

  if (contactParts.length > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...slateMuted);
    const contactLines = doc.splitTextToSize(contactParts.join("  ·  "), headerMaxW);
    doc.text(contactLines.slice(0, 2), headerTextX, textY);
  }

  // Selo de Ano Letivo à direita (sempre exibe o ano completo sem truncar)
  const anoLetivoDisplay = String(payload.anoLetivo || new Date().getFullYear()).trim();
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

  // Faixa de Título do Documento
  doc.setFillColor(...primarySoftRgb);
  doc.roundedRect(marginX, y, contentWidth, 9.5, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...primaryRgb);
  doc.text("HISTÓRICO DO ESTUDANTE — FREQUÊNCIA E RENDIMENTO ESCOLAR", marginX + 3.5, y + 6.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...slateMuted);
  doc.text(
    `Emitido em ${format(payload.emitidoEm, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}`,
    pageWidth - marginX - 3.5,
    y + 6.2,
    { align: "right" },
  );

  y += 13;

  // =========================================================================
  // 2. IDENTIFICAÇÃO DO ESTUDANTE
  // =========================================================================
  doc.setDrawColor(...borderColor);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentWidth, 27, 2, 2, "FD");

  const col1X = marginX + 3.5;
  const col2X = marginX + contentWidth * 0.56;
  const col3X = marginX + contentWidth * 0.80;

  const drawField = (label: string, val: string, x: number, fy: number, maxW: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(...slateMuted);
    doc.text(label.toUpperCase(), x, fy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.setTextColor(...slateDark);
    const trimmed = doc.splitTextToSize(val || "—", maxW)[0] || "—";
    doc.text(trimmed, x, fy + 4.1);
  };

  drawField("Estudante", payload.aluno.nome, col1X, y + 5, contentWidth * 0.51);
  drawField("Matrícula", payload.aluno.matricula, col2X, y + 5, contentWidth * 0.22);
  drawField(
    "Situação",
    (payload.aluno.situacao || "Ativo").toUpperCase(),
    col3X,
    y + 5,
    contentWidth * 0.18,
  );

  const turmaLabel = [
    payload.aluno.turmaNome,
    payload.aluno.turno ? `(${payload.aluno.turno})` : null,
  ]
    .filter(Boolean)
    .join(" ");

  drawField("Turma / Turno", turmaLabel, col1X, y + 14, contentWidth * 0.51);
  drawField(
    "Data de Nascimento",
    formatDateBr(payload.aluno.dataNascimento),
    col2X,
    y + 14,
    contentWidth * 0.22,
  );
  drawField(
    "Telefone",
    payload.aluno.telefoneResponsavel || "—",
    col3X,
    y + 14,
    contentWidth * 0.18,
  );

  drawField(
    "Responsável Legal",
    payload.aluno.nomeResponsavel || "Não informado",
    col1X,
    y + 22.5,
    contentWidth * 0.51,
  );
  drawField(
    "Endereço",
    payload.aluno.endereco || "Não informado",
    col2X,
    y + 22.5,
    contentWidth * 0.42,
  );

  y += 31;

  // =========================================================================
  // 3. RESUMO CONSOLIDADO (4 KPIs)
  // =========================================================================
  const kpiGap = 3;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiH = 16.5;

  const statusToneColor: RGB =
    payload.frequencia.statusLevel === "critico"
      ? [186, 26, 26]
      : payload.frequencia.statusLevel === "atencao"
        ? [144, 77, 0]
        : payload.frequencia.statusLevel === "regular"
          ? [0, 110, 45]
          : slateMuted;

  const kpis = [
    {
      label: "FREQUÊNCIA (CHAMADA)",
      value: formatPercent(payload.frequencia.percentualGeral),
      sub:
        payload.frequencia.totalDias > 0
          ? `${payload.frequencia.presentes}/${payload.frequencia.totalDias} dias letivos`
          : "Sem chamadas",
      color: statusToneColor,
    },
    {
      label: "FREQUÊNCIA SIEPE",
      value: formatPercent(payload.aluno.percentualFrequenciaSiepe ?? null),
      sub: payload.aluno.resultadoFinalSiepe || "Sincronização oficial",
      color: primaryRgb,
    },
    {
      label: "FALTAS (FNJ / FJ)",
      value: `${payload.frequencia.faltasNaoJustificadas} / ${payload.frequencia.faltasJustificadas}`,
      sub: "Não justif. / Justificadas",
      color:
        payload.frequencia.faltasNaoJustificadas > 0 ? [186, 26, 26] as RGB : slateDark,
    },
    {
      label: "MÉDIA GERAL",
      value: formatNote(payload.mediaGeral),
      sub: payload.frequencia.statusLabel,
      color:
        payload.mediaGeral !== null && payload.mediaGeral < 6
          ? ([186, 26, 26] as RGB)
          : primaryRgb,
    },
  ];

  kpis.forEach((kpi, i) => {
    const kx = marginX + i * (kpiW + kpiGap);
    doc.setFillColor(249, 249, 255);
    doc.setDrawColor(...borderColor);
    doc.roundedRect(kx, y, kpiW, kpiH, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(...slateMuted);
    doc.text(kpi.label, kx + 3, y + 4.5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...kpi.color);
    doc.text(kpi.value, kx + 3, y + 10.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(...slateMuted);
    const subTrimmed = doc.splitTextToSize(kpi.sub, kpiW - 5)[0] || "";
    doc.text(subTrimmed, kx + 3, y + 14.5);
  });

  y += kpiH + 6;

  const drawContinuationHeader = (sectionBanner?: string) => {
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
      `${payload.aluno.nome}  ·  Matrícula ${payload.aluno.matricula}  ·  Ano Letivo ${anoLetivoDisplay}`,
      pageWidth - marginX,
      9.5,
      { align: "right" },
    );
    doc.setDrawColor(...borderColor);
    doc.setLineWidth(0.25);
    doc.line(marginX, 12, pageWidth - marginX, 12);

    if (sectionBanner) {
      doc.setFillColor(...primarySoftRgb);
      doc.roundedRect(marginX, 15, contentWidth, 8.5, 2, 2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...primaryRgb);
      doc.text(sectionBanner, marginX + 3.5, 20.5);
      return 28;
    }
    return 18;
  };

  const startFreshPage = (sectionBanner?: string) => {
    doc.addPage();
    y = drawContinuationHeader(sectionBanner);
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 17) {
      startFreshPage();
    }
  };

  const drawSectionTitle = (title: string, minBlockHeight = 20) => {
    ensureSpace(minBlockHeight);
    doc.setFillColor(...primaryRgb);
    doc.rect(marginX, y - 3.2, 2.2, 4.4, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.8);
    doc.setTextColor(...slateDark);
    doc.text(title, marginX + 4.5, y);
    y += 3.8;
  };

  const commonTablePagination = {
    rowPageBreak: "avoid" as const,
    margin: { top: 20, bottom: 18, left: marginX, right: marginX },
    didDrawPage: (hookData: { pageNumber: number }) => {
      if (hookData.pageNumber > 1) {
        drawContinuationHeader();
      }
    },
  };

  // =========================================================================
  // 4. PÁGINA 1 — BOLETIM DE NOTAS E FALTAS POR DISCIPLINA
  // =========================================================================
  if (options.incluirBoletim) {
    drawSectionTitle("Boletim de Notas e Faltas por Disciplina", 24);

    if (payload.boletim.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8.5);
      doc.setTextColor(...slateMuted);
      doc.text("Nenhuma nota lançada até o momento para este estudante.", marginX, y + 4);
      y += 10;
    } else {
      const totalFJ = payload.boletim.reduce((acc, r) => acc + r.totalFJ, 0);
      const totalFNJ = payload.boletim.reduce((acc, r) => acc + r.totalFNJ, 0);

      autoTable(doc, {
        ...commonTablePagination,
        startY: y,
        head: [["Disciplina", "1ª Un.", "2ª Un.", "3ª Un.", "Média", "FJ", "FNJ", "Situação"]],
        body: payload.boletim.map((row) => [
          row.disciplina,
          formatNote(row.notas[1]),
          formatNote(row.notas[2]),
          formatNote(row.notas[3]),
          formatNote(row.mediaFinal),
          String(row.totalFJ),
          String(row.totalFNJ),
          row.situacao,
        ]),
        foot: [
          [
            "Resumo Geral",
            "",
            "",
            "",
            formatNote(payload.mediaGeral),
            String(totalFJ),
            String(totalFNJ),
            "",
          ],
        ],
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
          halign: "center",
        },
        footStyles: {
          fillColor: primarySoftRgb,
          textColor: primaryRgb,
          fontStyle: "bold",
          halign: "center",
        },
        alternateRowStyles: {
          fillColor: [250, 251, 255],
        },
        columnStyles: {
          0: { halign: "left", cellWidth: 56 },
          1: { halign: "center", cellWidth: 16 },
          2: { halign: "center", cellWidth: 16 },
          3: { halign: "center", cellWidth: 16 },
          4: { halign: "center", cellWidth: 17, fontStyle: "bold" },
          5: { halign: "center", cellWidth: 13 },
          6: { halign: "center", cellWidth: 13 },
          7: { halign: "center" },
        },
        didParseCell: (data) => {
          if (data.section === "head" && data.column.index === 0) {
            data.cell.styles.halign = "left";
          }
          if (data.section === "foot" && data.column.index === 0) {
            data.cell.styles.halign = "left";
          }
          if (data.section === "body") {
            const rawText = String(data.cell.raw || "");
            if ([1, 2, 3, 4].includes(data.column.index) && rawText !== "—") {
              const numeric = parseFloat(rawText.replace(",", "."));
              if (!Number.isNaN(numeric) && numeric < 6) {
                data.cell.styles.textColor = [186, 26, 26];
                data.cell.styles.fontStyle = "bold";
              }
            }
            if (data.column.index === 7) {
              if (rawText === "Aprovado") {
                data.cell.styles.textColor = [0, 110, 45];
                data.cell.styles.fontStyle = "bold";
              } else if (rawText === "Recuperação") {
                data.cell.styles.textColor = [144, 77, 0];
                data.cell.styles.fontStyle = "bold";
              } else if (rawText === "Reprovado") {
                data.cell.styles.textColor = [186, 26, 26];
                data.cell.styles.fontStyle = "bold";
              }
            }
          }
        },
      });

      y = ((doc as any).lastAutoTable?.finalY ?? y + 20) + 7;
    }
  }

  // =========================================================================
  // 5. PÁGINA 2 DEDICADA — CHAMADA DIÁRIA, BUSCA ATIVA E TERMO DE CIÊNCIA
  //    Sempre inicia em nova página limpa para nunca quebrar blocos ao meio
  // =========================================================================
  const incluirBuscaAtiva = options.incluirBuscaAtiva !== false;
  const hasPage2Content =
    options.incluirFrequenciaMensal ||
    (options.incluirAtestados && payload.atestados.length > 0) ||
    (incluirBuscaAtiva && payload.contatosBuscaAtiva.length > 0) ||
    (options.incluirObservacoes && payload.observacoes.length > 0) ||
    Boolean(options.observacaoAdicional?.trim()) ||
    options.incluirAssinaturas;

  if (hasPage2Content && options.incluirBoletim) {
    startFreshPage("CHAMADA DIÁRIA, BUSCA ATIVA E TERMO DE CIÊNCIA");
  }

  // Resumo Mensal de Frequência (Chamada Diária)
  if (options.incluirFrequenciaMensal) {
    drawSectionTitle("Resumo Mensal de Frequência (Chamada Diária)", 26);

    if (payload.frequencia.mensal.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8.5);
      doc.setTextColor(...slateMuted);
      doc.text("Nenhuma chamada diária registrada até o momento.", marginX, y + 4);
      y += 10;
    } else {
      autoTable(doc, {
        ...commonTablePagination,
        startY: y,
        head: [["Mês / Ano", "Dias Letivos", "Presenças", "Faltas", "Justificadas", "Frequência"]],
        body: payload.frequencia.mensal.map((m) => [
          m.monthLabel,
          String(m.diasLetivos),
          String(m.presentes),
          String(m.faltas),
          String(m.justificadas),
          formatPercent(m.percentual),
        ]),
        foot: [
          [
            "Total Consolidado",
            String(payload.frequencia.totalDias),
            String(payload.frequencia.presentes),
            String(payload.frequencia.faltasNaoJustificadas),
            String(payload.frequencia.faltasJustificadas),
            formatPercent(payload.frequencia.percentualGeral),
          ],
        ],
        theme: "grid",
        styles: {
          fontSize: 8,
          cellPadding: 2.2,
          textColor: slateDark,
          lineColor: borderColor,
          lineWidth: 0.2,
          halign: "center",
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
        columnStyles: {
          0: { halign: "left", cellWidth: 42 },
          5: { fontStyle: "bold" },
        },
        didParseCell: (data) => {
          if ((data.section === "head" || data.section === "foot") && data.column.index === 0) {
            data.cell.styles.halign = "left";
          }
          if (data.section === "body" && data.column.index === 5) {
            const numeric = parseFloat(String(data.cell.raw || "").replace("%", "").replace(",", "."));
            if (!Number.isNaN(numeric)) {
              if (numeric < 75) data.cell.styles.textColor = [186, 26, 26];
              else if (numeric < 80) data.cell.styles.textColor = [144, 77, 0];
              else data.cell.styles.textColor = [0, 110, 45];
            }
          }
        },
      });

      y = ((doc as any).lastAutoTable?.finalY ?? y + 20) + 7;
    }
  }

  // Registros de Acompanhamento da Busca Ativa
  if (incluirBuscaAtiva && payload.contatosBuscaAtiva.length > 0) {
    drawSectionTitle("Histórico de Contatos e Acompanhamento — Busca Ativa", 24);

    autoTable(doc, {
      ...commonTablePagination,
      startY: y,
      head: [["Data", "Canal", "Monitor / Responsável", "Registro / Justificativa"]],
      body: payload.contatosBuscaAtiva.slice(0, 12).map((c) => [
        formatDateBr(c.data_contato),
        (c.forma_contato || "Contato").toUpperCase(),
        c.monitor_responsavel || "Equipe Escolar",
        c.justificativa_faltas || "—",
      ]),
      theme: "grid",
      styles: {
        fontSize: 7.8,
        cellPadding: 2.2,
        textColor: slateDark,
        lineColor: borderColor,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: primaryRgb,
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      columnStyles: {
        0: { cellWidth: 24 },
        1: { cellWidth: 26 },
        2: { cellWidth: 42 },
      },
    });

    y = ((doc as any).lastAutoTable?.finalY ?? y + 18) + 7;
  }

  // Atestados Aprovados (Opcional)
  if (options.incluirAtestados && payload.atestados.length > 0) {
    drawSectionTitle("Atestados Médicos / Justificativas Aprovadas", 22);

    autoTable(doc, {
      ...commonTablePagination,
      startY: y,
      head: [["Período", "Descrição / Motivo"]],
      body: payload.atestados.map((a) => [
        `${formatDateBr(a.data_inicio)} a ${formatDateBr(a.data_fim)}`,
        a.descricao || "Atestado aprovado",
      ]),
      theme: "grid",
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: slateDark,
        lineColor: borderColor,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: primaryRgb,
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      columnStyles: {
        0: { cellWidth: 46 },
      },
    });

    y = ((doc as any).lastAutoTable?.finalY ?? y + 18) + 7;
  }

  // Observações Pedagógicas (Opcional)
  if (options.incluirObservacoes && payload.observacoes.length > 0) {
    drawSectionTitle("Observações Pedagógicas Registradas", 22);

    autoTable(doc, {
      ...commonTablePagination,
      startY: y,
      head: [["Data", "Registro", "Detalhes"]],
      body: payload.observacoes.map((obs) => [
        formatDateBr(obs.data_observacao || obs.created_at),
        obs.titulo || "Observação",
        obs.descricao || "—",
      ]),
      theme: "grid",
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: slateDark,
        lineColor: borderColor,
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: primaryRgb,
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      columnStyles: {
        0: { cellWidth: 26 },
        1: { cellWidth: 46, fontStyle: "bold" },
      },
    });

    y = ((doc as any).lastAutoTable?.finalY ?? y + 18) + 7;
  }

  // Observação adicional digitada na impressão
  if (options.observacaoAdicional?.trim()) {
    const lines = doc.splitTextToSize(options.observacaoAdicional.trim(), contentWidth - 7);
    const boxH = Math.max(12, lines.length * 4.2 + 5);
    ensureSpace(boxH + 14);
    drawSectionTitle("Encaminhamentos / Observação do Atendimento", boxH + 10);
    doc.setFillColor(249, 249, 255);
    doc.setDrawColor(...borderColor);
    doc.roundedRect(marginX, y, contentWidth, boxH, 2, 2, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(...slateDark);
    doc.text(lines, marginX + 3.5, y + 5.2);
    y += boxH + 7;
  }

  // =========================================================================
  // 8. TERMO DE CIÊNCIA E BLOCO INDIVISÍVEL DE ASSINATURAS
  //    (Pai/Responsável por Ciência · Responsável Busca Ativa · Gestor)
  // =========================================================================
  if (options.incluirAssinaturas) {
    // Bloco inteiro precisa de ~62mm: garante que nunca quebre ao meio
    ensureSpace(64);
    drawSectionTitle("Ciência e Assinaturas", 60);

    // Caixa de declaração de ciência do responsável
    doc.setFillColor(249, 249, 255);
    doc.setDrawColor(...borderColor);
    doc.roundedRect(marginX, y, contentWidth, 16.5, 2, 2, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(...slateDark);
    const cienciaText =
      "Declaro estar ciente das informações de frequência escolar e rendimento acadêmico do(a) estudante acima identificado(a), comprometendo-me a acompanhar sua assiduidade e participação nas atividades escolares.";
    doc.text(doc.splitTextToSize(cienciaText, contentWidth - 7), marginX + 3.5, y + 4.8);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.setTextColor(...slateMuted);
    doc.text(
      `Data da ciência: ______ / ______ / ${anoLetivoDisplay}`,
      pageWidth - marginX - 3.5,
      y + 14.2,
      { align: "right" },
    );

    y += 30;

    // 3 colunas de assinatura com espaço confortável
    const sigGap = 7;
    const sigW = (contentWidth - sigGap * 2) / 3;
    const signatures = [
      {
        title: "Pai / Responsável Legal",
        subtitle: payload.aluno.nomeResponsavel
          ? `Ciência · ${payload.aluno.nomeResponsavel}`
          : "Assinatura por Ciência",
        extra: "CPF / RG: _____________________",
      },
      {
        title: "Responsável pela Busca Ativa",
        subtitle: "Acompanhamento de Frequência",
        extra: "Nome / Matrícula: ______________",
      },
      {
        title: "Gestor Escolar",
        subtitle: "Direção / Coordenação",
        extra: "Assinatura e Carimbo",
      },
    ];

    signatures.forEach((sig, idx) => {
      const sx = marginX + idx * (sigW + sigGap);
      doc.setDrawColor(...slateDark);
      doc.setLineWidth(0.3);
      doc.line(sx, y, sx + sigW, y);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(...slateDark);
      doc.text(sig.title, sx + sigW / 2, y + 4.2, { align: "center" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.1);
      doc.setTextColor(...slateMuted);
      const subLine = doc.splitTextToSize(sig.subtitle, sigW)[0] || "";
      doc.text(subLine, sx + sigW / 2, y + 8, { align: "center" });
      doc.text(sig.extra, sx + sigW / 2, y + 11.8, { align: "center" });
    });
  }

  // =========================================================================
  // 9. RODAPÉ INSTITUCIONAL EM TODAS AS PÁGINAS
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
      `${schoolName}  ·  Chamada Diária  ·  Documento ${docCode}`,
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

  const safeStudentName = payload.aluno.nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  const filename = `Historico_${safeStudentName}_${format(payload.emitidoEm, "yyyyMMdd")}.pdf`;

  if (outputMode === "preview") {
    const blobUrl = doc.output("bloburl");
    window.open(String(blobUrl), "_blank", "noopener,noreferrer");
  } else {
    doc.save(filename);
  }
}
