import React, { useState } from "react";
import { Download, Eye, FileText, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useEscolaConfig } from "@/contexts/EscolaConfigContext";
import { useToast } from "@/hooks/use-toast";
import {
  fetchStudentHistoryData,
  type StudentHistoryPdfOptions,
} from "@/lib/studentHistoryData";
import { generateStudentHistoryPdf } from "@/lib/studentHistoryPdf";

interface ImprimirHistoricoModalProps {
  alunoId: string;
  alunoNome: string;
  triggerVariant?: "default" | "outline" | "secondary";
  triggerSize?: "default" | "sm";
  triggerClassName?: string;
}

const SUBTITULO_STORAGE_KEY = "cd_pdf_subtitulo_institucional";

export const ImprimirHistoricoModal: React.FC<ImprimirHistoricoModalProps> = ({
  alunoId,
  alunoNome,
  triggerVariant = "default",
  triggerSize = "sm",
  triggerClassName,
}) => {
  const { user } = useAuth();
  const { config } = useEscolaConfig();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [generatingMode, setGeneratingMode] = useState<"download" | "preview" | null>(null);

  const [incluirBoletim, setIncluirBoletim] = useState(true);
  const [incluirFrequenciaMensal, setIncluirFrequenciaMensal] = useState(true);
  const [incluirBuscaAtiva, setIncluirBuscaAtiva] = useState(true);
  const [incluirAtestados, setIncluirAtestados] = useState(true);
  const [incluirObservacoes, setIncluirObservacoes] = useState(false);
  const [incluirAssinaturas, setIncluirAssinaturas] = useState(true);
  const [subtituloInstitucional, setSubtituloInstitucional] = useState(() => {
    try {
      return localStorage.getItem(SUBTITULO_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [observacaoAdicional, setObservacaoAdicional] = useState("");

  const handleGenerate = async (mode: "download" | "preview") => {
    if (!user?.escola_id) {
      toast({
        title: "Escola não identificada",
        description: "Recarregue a página e tente novamente.",
        variant: "destructive",
      });
      return;
    }

    setGeneratingMode(mode);
    try {
      try {
        localStorage.setItem(SUBTITULO_STORAGE_KEY, subtituloInstitucional.trim());
      } catch {
        // Ignora erro de storage em navegação privada
      }

      const payload = await fetchStudentHistoryData({
        alunoId,
        escolaId: user.escola_id,
        emitidoPor: user.username || user.email || undefined,
        escola: {
          nome: config.nome || "Chamada Diária",
          endereco: config.endereco,
          telefone: config.telefone,
          email: config.email,
          url_logo: config.url_logo,
          cor_primaria: config.cor_primaria || "#004687",
          subtituloInstitucional: subtituloInstitucional.trim() || undefined,
        },
      });

      const options: StudentHistoryPdfOptions = {
        incluirBoletim,
        incluirFrequenciaMensal,
        incluirBuscaAtiva,
        incluirAtestados,
        incluirObservacoes,
        incluirAssinaturas,
        subtituloInstitucional: subtituloInstitucional.trim() || undefined,
        observacaoAdicional: observacaoAdicional.trim() || undefined,
      };

      await generateStudentHistoryPdf(payload, options, mode);

      toast({
        title: mode === "preview" ? "PDF aberto para impressão" : "Histórico gerado em PDF",
        description: `Documento de ${alunoNome} pronto com cabeçalho oficial da escola.`,
      });
      setOpen(false);
    } catch (err: any) {
      console.error("Erro ao gerar histórico em PDF:", err);
      toast({
        title: "Erro ao gerar PDF",
        description: err?.message || "Não foi possível montar o histórico do estudante.",
        variant: "destructive",
      });
    } finally {
      setGeneratingMode(null);
    }
  };

  const isBusy = generatingMode !== null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant={triggerVariant}
          size={triggerSize}
          className={triggerClassName}
        >
          <Printer className="h-4 w-4" />
          Imprimir Histórico (PDF)
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-lg border-slate-200/80 bg-surface-container-lowest">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-on-primary-soft">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="font-headline text-title-lg text-on-surface">
                Imprimir Histórico do Estudante
              </DialogTitle>
              <DialogDescription className="font-body text-label-md text-on-surface-variant">
                {alunoNome} · Documento A4 com cabeçalho oficial da escola
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Seções incluídas */}
          <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-surface-container-low/60 p-3.5">
            <p className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
              Conteúdo do documento
            </p>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-on-surface">
              <Checkbox
                checked={incluirBoletim}
                onCheckedChange={(v) => setIncluirBoletim(Boolean(v))}
              />
              <span>Boletim de notas e faltas por disciplina (1ª, 2ª e 3ª Un.)</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-on-surface">
              <Checkbox
                checked={incluirFrequenciaMensal}
                onCheckedChange={(v) => setIncluirFrequenciaMensal(Boolean(v))}
              />
              <span>
                Resumo mensal de frequência (Chamada Diária){" "}
                <span className="text-xs text-on-surface-variant">· Página 2</span>
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-on-surface">
              <Checkbox
                checked={incluirBuscaAtiva}
                onCheckedChange={(v) => setIncluirBuscaAtiva(Boolean(v))}
              />
              <span>
                Histórico de contatos da Busca Ativa{" "}
                <span className="text-xs text-on-surface-variant">· Página 2</span>
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-on-surface">
              <Checkbox
                checked={incluirAtestados}
                onCheckedChange={(v) => setIncluirAtestados(Boolean(v))}
              />
              <span>Atestados médicos / justificativas aprovadas</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-on-surface">
              <Checkbox
                checked={incluirObservacoes}
                onCheckedChange={(v) => setIncluirObservacoes(Boolean(v))}
              />
              <span>Observações pedagógicas internas</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-on-surface">
              <Checkbox
                checked={incluirAssinaturas}
                onCheckedChange={(v) => setIncluirAssinaturas(Boolean(v))}
              />
              <span>
                Termo de ciência e assinaturas{" "}
                <span className="text-xs text-on-surface-variant">
                  (Pai/Responsável, Busca Ativa e Gestor)
                </span>
              </span>
            </label>
          </div>

          {/* Subtítulo institucional opcional */}
          <div className="space-y-1.5">
            <Label htmlFor="pdf-subtitulo" className="font-label text-label-md text-on-surface">
              Subtítulo institucional <span className="font-normal text-outline">(opcional)</span>
            </Label>
            <Input
              id="pdf-subtitulo"
              placeholder="Ex.: Secretaria de Educação · GRE · Código INEP 26000000"
              value={subtituloInstitucional}
              onChange={(e) => setSubtituloInstitucional(e.target.value)}
            />
          </div>

          {/* Encaminhamento opcional */}
          <div className="space-y-1.5">
            <Label htmlFor="pdf-obs" className="font-label text-label-md text-on-surface">
              Encaminhamento / observação do atendimento{" "}
              <span className="font-normal text-outline">(opcional)</span>
            </Label>
            <Textarea
              id="pdf-obs"
              rows={2}
              placeholder="Ex.: Responsável orientado sobre o risco de infrequência e retorno acompanhado pela Busca Ativa."
              value={observacaoAdicional}
              onChange={(e) => setObservacaoAdicional(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            onClick={() => void handleGenerate("preview")}
            className="w-full sm:w-auto"
          >
            {generatingMode === "preview" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
            Visualizar / Imprimir
          </Button>
          <Button
            type="button"
            disabled={isBusy}
            onClick={() => void handleGenerate("download")}
            className="w-full bg-primary-container text-on-primary hover:bg-primary sm:w-auto"
          >
            {generatingMode === "download" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Baixar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
