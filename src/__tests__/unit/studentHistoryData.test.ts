import { describe, it, expect } from "vitest";
import {
  buildBoletimRows,
  buildMonthlyAttendance,
  classifyAttendanceStatus,
  formatAnoLetivoShort,
} from "@/lib/studentHistoryData";

describe("studentHistoryData", () => {
  describe("buildBoletimRows", () => {
    it("calcula médias, faltas e situação por disciplina corretamente", () => {
      const { rows, mediaGeral } = buildBoletimRows([
        { valor: 8, semestre: 1, faltas_justificadas: 1, faltas_nao_justificadas: 2, disciplina: { nome: "Matemática" } },
        { valor: 6, semestre: 2, faltas_justificadas: 0, faltas_nao_justificadas: 1, disciplina: { nome: "Matemática" } },
        { valor: 4.5, semestre: 1, faltas_justificadas: 0, faltas_nao_justificadas: 3, disciplina: { nome: "História" } },
        { valor: 3.0, semestre: 1, faltas_justificadas: 0, faltas_nao_justificadas: 4, disciplina: { nome: "Arte" } },
      ]);

      expect(rows).toHaveLength(3);
      // Ordenação alfabética pt-BR
      expect(rows[0].disciplina).toBe("Arte");
      expect(rows[0].mediaFinal).toBe(3.0);
      expect(rows[0].situacao).toBe("Reprovado");

      expect(rows[1].disciplina).toBe("História");
      expect(rows[1].mediaFinal).toBe(4.5);
      expect(rows[1].situacao).toBe("Recuperação");

      expect(rows[2].disciplina).toBe("Matemática");
      expect(rows[2].mediaFinal).toBe(7.0);
      expect(rows[2].totalFJ).toBe(1);
      expect(rows[2].totalFNJ).toBe(3);
      expect(rows[2].situacao).toBe("Aprovado");

      // Média geral: (3.0 + 4.5 + 7.0) / 3 = 4.833... -> 4.8
      expect(mediaGeral).toBe(4.8);
    });

    it("ignora notas não lançadas (nota_lancada: false)", () => {
      const { rows, mediaGeral } = buildBoletimRows([
        { valor: 0, nota_lancada: false, semestre: 1, disciplina: { nome: "Português" } },
      ]);

      expect(rows[0].notas[1]).toBeNull();
      expect(rows[0].mediaFinal).toBeNull();
      expect(rows[0].situacao).toBe("Em andamento");
      expect(mediaGeral).toBeNull();
    });
  });

  describe("buildMonthlyAttendance", () => {
    it("agrupa presenças por mês e considera faltas justificadas na taxa", () => {
      const summary = buildMonthlyAttendance([
        { data: "2026-03-02", presente: true, faltaJustificada: false },
        { data: "2026-03-03", presente: false, faltaJustificada: true },
        { data: "2026-03-04", presente: false, faltaJustificada: false },
        { data: "2026-03-05", presente: true, faltaJustificada: false },
        { data: "2026-04-01", presente: true, faltaJustificada: false },
      ]);

      expect(summary.totalDias).toBe(5);
      expect(summary.presentes).toBe(3);
      expect(summary.faltasJustificadas).toBe(1);
      expect(summary.faltasNaoJustificadas).toBe(1);
      // (3 presentes + 1 justificada) / 5 = 80.0%
      expect(summary.percentualGeral).toBe(80.0);
      expect(summary.statusLevel).toBe("regular");
      expect(summary.mensal).toHaveLength(2);
      expect(summary.mensal[0].monthKey).toBe("2026-03");
      expect(summary.mensal[0].percentual).toBe(75.0);
      expect(summary.mensal[1].monthKey).toBe("2026-04");
      expect(summary.mensal[1].percentual).toBe(100.0);
    });

    it("classifica corretamente LDB (<75%), Pé-de-Meia (<80%) e Regular (>=80%)", () => {
      expect(classifyAttendanceStatus(null).level).toBe("sem_dados");
      expect(classifyAttendanceStatus(74.9).level).toBe("critico");
      expect(classifyAttendanceStatus(75.0).level).toBe("atencao");
      expect(classifyAttendanceStatus(79.9).level).toBe("atencao");
      expect(classifyAttendanceStatus(80.0).level).toBe("regular");
    });
  });

  describe("formatAnoLetivoShort", () => {
    it("retorna o ano numérico sem truncar", () => {
      expect(formatAnoLetivoShort({ ano: 2026, nome: "Ano Letivo 2026" })).toBe("2026");
      expect(formatAnoLetivoShort({ nome: "Ano Letivo 2026" })).toBe("2026");
      expect(formatAnoLetivoShort({ nome: "2025/2" })).toBe("2025");
      expect(formatAnoLetivoShort(null, 2026)).toBe("2026");
    });
  });
});
