import { describe, it, expect } from "vitest";
import {
  calculateBuscaAtivaCoverage,
  classifyClassAttendance,
  formatPercent,
} from "@/lib/exportUtils";

describe("exportUtils — cálculos do relatório gerencial", () => {
  it("calcula cobertura de Busca Ativa considerando união única de alunos em risco e faltas consecutivas", () => {
    const buscaAtivaMap = new Map([
      ["a1", { contatado: true, totalContatos: 2 }],
      ["a2", { contatado: false, totalContatos: 1 }],
      ["a3", { contatado: true, totalContatos: 3 }],
    ]);

    // a2 aparece nas duas listas, mas deve ser contado apenas 1 vez
    const result = calculateBuscaAtivaCoverage({
      alunosRiscoIds: ["a1", "a2"],
      alunosConsecutivosIds: ["a2", "a3", "a4"],
      buscaAtivaMap,
    });

    expect(result.totalUnicosMonitorados).toBe(4);
    expect(result.totalContatados).toBe(2);
    expect(result.semContato).toBe(2);
    expect(result.totalContatosRegistrados).toBe(5);
    expect(result.coberturaPercentual).toBe(50.0);
  });

  it("classifica corretamente turmas conforme LDB (<75%) e Pé-de-Meia (<80%)", () => {
    expect(classifyClassAttendance(null).level).toBe("sem_dados");
    expect(classifyClassAttendance(72.4).level).toBe("critico");
    expect(classifyClassAttendance(77.5).level).toBe("atencao");
    expect(classifyClassAttendance(88.0).level).toBe("regular");
  });

  it("formata percentuais em padrão pt-BR", () => {
    expect(formatPercent(94.25)).toBe("94,3%");
    expect(formatPercent(null)).toBe("—");
  });
});
