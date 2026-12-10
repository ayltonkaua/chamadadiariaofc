import React, { useEffect, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Trophy } from "lucide-react";

interface BoletimItem {
  disciplina: string;
  notas: {
    [key: number]: number | null;
    1: number | null;
    2: number | null;
    3: number | null;
  };
  faltas: {
    [key: number]: { fj: number; fnj: number };
    1: { fj: number; fnj: number };
    2: { fj: number; fnj: number };
    3: { fj: number; fnj: number };
  };
  totalFJ: number;
  totalFNJ: number;
  mediaFinal?: number;
  situacao?: string;
}

interface NotaResponse {
  valor: number | null;
  nota_lancada?: boolean | null;
  semestre: number;
  faltas_justificadas?: number | null;
  faltas_nao_justificadas?: number | null;
  disciplina: {
    nome: string;
  } | null;
}

interface ResumoSiepeAluno {
  percentual_frequencia_siepe?: number | null;
  resultado_final_siepe?: string | null;
}

// Aceita alunoId opcional. Se não vier, tenta pegar do usuário logado.
export function BoletimAluno({ alunoId }: { alunoId?: string }) {
  const { user } = useAuth();
  const [boletim, setBoletim] = useState<BoletimItem[]>([]);
  const [resumoSiepe, setResumoSiepe] = useState<ResumoSiepeAluno | null>(null);
  const [loading, setLoading] = useState(true);

  const targetId = alunoId || user?.aluno_id;

  useEffect(() => {
    const fetchNotas = async () => {
      if (!targetId) {
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        const [{ data, error }, { data: alunoData }] = await Promise.all([
          supabase
            .from("notas" as any)
            .select(`
              valor,
              nota_lancada,
              semestre,
              faltas_justificadas,
              faltas_nao_justificadas,
              disciplina:disciplinas(nome)
            `)
            .eq("aluno_id", targetId)
            .returns<NotaResponse[]>(),
          (supabase as any)
            .from("alunos")
            .select("percentual_frequencia_siepe, resultado_final_siepe")
            .eq("id", targetId)
            .maybeSingle(),
        ]);

        if (error) throw error;

        if (alunoData) {
          setResumoSiepe(alunoData as ResumoSiepeAluno);
        }

        if (data) {
          const notasMap = new Map<string, BoletimItem>();

          data.forEach((nota) => {
            const discNome = nota.disciplina?.nome || "Disciplina Removida";

            if (!notasMap.has(discNome)) {
              notasMap.set(discNome, {
                disciplina: discNome,
                notas: { 1: null, 2: null, 3: null },
                faltas: {
                  1: { fj: 0, fnj: 0 },
                  2: { fj: 0, fnj: 0 },
                  3: { fj: 0, fnj: 0 },
                },
                totalFJ: 0,
                totalFNJ: 0,
              });
            }

            const item = notasMap.get(discNome)!;
            if (nota.semestre >= 1 && nota.semestre <= 3) {
              const temNota =
                nota.valor !== null &&
                nota.valor !== undefined &&
                nota.nota_lancada !== false;
              item.notas[nota.semestre] = temNota ? Number(nota.valor) : null;
              const fj = Number(nota.faltas_justificadas || 0);
              const fnj = Number(nota.faltas_nao_justificadas || 0);
              item.faltas[nota.semestre] = { fj, fnj };
              item.totalFJ += fj;
              item.totalFNJ += fnj;
            }
          });

          const boletimArray = Array.from(notasMap.values()).map((item) => {
            const notasValidas = Object.values(item.notas).filter(
              (n): n is number => n !== null,
            );
            const soma = notasValidas.reduce((a, b) => a + b, 0);
            const media =
              notasValidas.length > 0
                ? parseFloat((soma / notasValidas.length).toFixed(1))
                : undefined;

            let situacao = "-";
            if (media !== undefined) {
              if (media >= 6) situacao = "Aprovado";
              else if (media >= 4) situacao = "Recuperação";
              else situacao = "Reprovado";
            }

            return { ...item, mediaFinal: media, situacao };
          });

          setBoletim(
            boletimArray.sort((a, b) => a.disciplina.localeCompare(b.disciplina)),
          );
        }
      } catch (error) {
        console.error("Erro ao buscar boletim:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchNotas();
  }, [targetId]);

  if (loading) {
    return (
      <div className="p-4 space-y-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (!targetId) {
    return (
      <div className="text-center py-8 text-red-500">
        Erro: Aluno não identificado.
      </div>
    );
  }

  if (boletim.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-gray-400 bg-slate-50 rounded-xl border border-dashed mx-4 mb-4">
        <AlertTriangle className="h-10 w-10 mb-2 opacity-20" />
        <p className="text-sm font-medium">Boletim indisponível.</p>
        <p className="text-xs">Nenhuma nota registrada para este aluno ainda.</p>
      </div>
    );
  }

  const possuiFaltasSiepe = boletim.some(
    (item) => item.totalFJ > 0 || item.totalFNJ > 0,
  );

  return (
    <div className="space-y-3">
      {(resumoSiepe?.percentual_frequencia_siepe !== null &&
        resumoSiepe?.percentual_frequencia_siepe !== undefined) ||
      resumoSiepe?.resultado_final_siepe ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary-soft/70 px-3.5 py-2.5 text-xs">
          {resumoSiepe?.percentual_frequencia_siepe !== null &&
            resumoSiepe?.percentual_frequencia_siepe !== undefined && (
              <Badge
                variant="secondary"
                className="border border-primary/20 bg-surface-container-lowest font-label text-on-primary-soft tabular-nums"
              >
                Frequência Geral SIEPE:{" "}
                {Number(resumoSiepe.percentual_frequencia_siepe).toFixed(1)}%
              </Badge>
            )}
          {resumoSiepe?.resultado_final_siepe && (
            <Badge
              variant="outline"
              className="border-slate-200 bg-surface-container-lowest font-label text-on-surface"
            >
              Resultado: {resumoSiepe.resultado_final_siepe}
            </Badge>
          )}
        </div>
      ) : null}

      <div className="app-table-wrap">
        <Table>
          <TableHeader className="bg-surface-container-low/80">
            <TableRow className="border-slate-200/80">
              <TableHead className="w-[34%] font-label text-label-md text-on-surface-variant">
                Disciplina
              </TableHead>
              <TableHead className="text-center font-label text-label-md text-on-surface-variant">
                1ª Un.
              </TableHead>
              <TableHead className="text-center font-label text-label-md text-on-surface-variant">
                2ª Un.
              </TableHead>
              <TableHead className="text-center font-label text-label-md text-on-surface-variant">
                3ª Un.
              </TableHead>
              {possuiFaltasSiepe && (
                <TableHead className="text-center font-label text-label-md text-on-surface-variant">
                  Faltas (FJ/FNJ)
                </TableHead>
              )}
              <TableHead className="text-right font-label text-label-md text-on-surface">
                Média
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {boletim.map((item) => (
              <TableRow
                key={item.disciplina}
                className="border-slate-100 transition-colors hover:bg-surface-container-low/60"
              >
                <TableCell className="font-label text-xs font-semibold text-on-surface sm:text-sm">
                  {item.disciplina}
                </TableCell>
                {[1, 2, 3].map((sem) => {
                  const nota = item.notas[sem];
                  const faltaSem = item.faltas[sem];
                  const totalFaltaSem = faltaSem.fj + faltaSem.fnj;
                  return (
                    <TableCell key={sem} className="text-center tabular-nums">
                      {nota !== null ? (
                        <div className="flex flex-col items-center leading-tight">
                          <span
                            className={`font-label text-sm font-semibold ${nota < 6 ? "text-error" : "text-on-surface"}`}
                          >
                            {nota.toFixed(1)}
                          </span>
                          {totalFaltaSem > 0 && (
                            <span
                              className="font-mono text-[10px] text-outline"
                              title={`FJ: ${faltaSem.fj} | FNJ: ${faltaSem.fnj}`}
                            >
                              {totalFaltaSem}f
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-outline/60">—</span>
                      )}
                    </TableCell>
                  );
                })}
                {possuiFaltasSiepe && (
                  <TableCell className="text-center font-mono text-xs tabular-nums">
                    <span className="text-on-surface-variant">{item.totalFJ}</span>
                    <span className="mx-1 text-outline/50">/</span>
                    <span
                      className={
                        item.totalFNJ > 0
                          ? "font-semibold text-warning"
                          : "text-on-surface-variant"
                      }
                    >
                      {item.totalFNJ}
                    </span>
                  </TableCell>
                )}
                <TableCell className="text-right tabular-nums">
                  {item.mediaFinal !== undefined && (
                    <div className="flex items-center justify-end gap-1.5">
                      <span
                        className={`font-headline text-sm font-bold ${item.mediaFinal >= 6 ? "text-success" : "text-error"}`}
                      >
                        {item.mediaFinal.toFixed(1)}
                      </span>
                      {item.mediaFinal >= 9 && (
                        <Trophy className="h-3.5 w-3.5 text-amber-500" />
                      )}
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
