import { describe, it, expect } from "vitest";
import {
  calcularMediasPorDisciplina,
  classificarRiscoSiepe,
  conciliarAtestadosComMapa,
} from "@/domains/siepe";

describe("siepeAnalytics", () => {
  describe("classificarRiscoSiepe", () => {
    it("retorna sem_dados quando não há frequência nem notas", () => {
      const res = classificarRiscoSiepe(null, []);
      expect(res.nivel).toBe("sem_dados");
    });

    it("classifica como crítico quando frequência < 75% (LDB)", () => {
      const res = classificarRiscoSiepe(74.9, [{ disciplina: "Matemática", media: 8 }]);
      expect(res.nivel).toBe("critico");
      expect(res.motivos.some((m) => m.includes("75%"))).toBe(true);
    });

    it("classifica como crítico quando frequência < 80% e 3+ disciplinas < 6,0", () => {
      const res = classificarRiscoSiepe(78.5, [
        { disciplina: "Matemática", media: 4.5 },
        { disciplina: "Física", media: 5.0 },
        { disciplina: "Química", media: 5.5 },
      ]);
      expect(res.nivel).toBe("critico");
      expect(res.disciplinasAbaixoMedia).toHaveLength(3);
    });

    it("classifica como alerta_frequencia quando entre 75% e 79.9% com < 3 disciplinas < 6,0", () => {
      const res = classificarRiscoSiepe(77.2, [
        { disciplina: "Matemática", media: 5.0 },
        { disciplina: "Física", media: 5.5 },
        { disciplina: "Português", media: 7.0 },
      ]);
      expect(res.nivel).toBe("alerta_frequencia");
    });

    it("classifica como alerta_pedagogico quando frequência >= 80% e 3+ disciplinas < 6,0", () => {
      const res = classificarRiscoSiepe(91.0, [
        { disciplina: "Matemática", media: 4.0 },
        { disciplina: "Física", media: 5.0 },
        { disciplina: "Química", media: 5.9 },
      ]);
      expect(res.nivel).toBe("alerta_pedagogico");
    });

    it("classifica como regular quando frequência >= 80% e < 3 disciplinas < 6,0", () => {
      const res = classificarRiscoSiepe(88.5, [
        { disciplina: "Matemática", media: 7.5 },
        { disciplina: "Português", media: 8.0 },
      ]);
      expect(res.nivel).toBe("regular");
    });
  });

  describe("calcularMediasPorDisciplina", () => {
    it("agrupa trimestres por disciplina e calcula média", () => {
      const medias = calcularMediasPorDisciplina([
        { disciplina_id: "1", disciplina_nome: "Matemática", valor: 6 },
        { disciplina_id: "1", disciplina_nome: "Matemática", valor: 8 },
        { disciplina_id: "2", disciplina_nome: "História", valor: 5 },
      ]);
      expect(medias).toEqual([
        { disciplina: "Matemática", media: 7 },
        { disciplina: "História", media: 5 },
      ]);
    });

    it("ignora trimestres sem nota lançada (valor null ou nota_lancada false)", () => {
      const medias = calcularMediasPorDisciplina([
        { disciplina_id: "1", disciplina_nome: "Matemática", valor: 8, nota_lancada: true },
        { disciplina_id: "1", disciplina_nome: "Matemática", valor: null, nota_lancada: false },
        { disciplina_id: "2", disciplina_nome: "Artes", valor: 0, nota_lancada: false },
      ]);
      expect(medias).toEqual([{ disciplina: "Matemática", media: 8 }]);
    });
  });

  describe("conciliarAtestadosComMapa", () => {
    it("identifica dias com atestado aprovado localmente e FNJ > 0 no SIEPE", () => {
      const pendencias = conciliarAtestadosComMapa(
        [
          {
            id: "at-1",
            data_inicio: "2026-06-03",
            data_fim: "2026-06-05",
            descricao: "Atestado médico",
            status: "aprovado",
          },
          {
            id: "at-2",
            data_inicio: "2026-06-10",
            data_fim: "2026-06-10",
            descricao: "Pendente",
            status: "pendente",
          },
        ],
        [
          { data: "2026-06-04", justificadas: 0, nao_justificadas: 5, total: 5 },
          { data: "2026-06-05", justificadas: 5, nao_justificadas: 0, total: 5 },
          { data: "2026-06-10", justificadas: 0, nao_justificadas: 5, total: 5 },
        ],
      );

      expect(pendencias).toHaveLength(1);
      expect(pendencias[0]).toMatchObject({
        data: "2026-06-04",
        aulasNaoJustificadas: 5,
        atestadoId: "at-1",
      });
    });
  });
});
