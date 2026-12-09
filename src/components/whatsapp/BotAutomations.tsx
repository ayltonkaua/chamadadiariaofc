import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  BookOpen,
  Clock,
  Loader2,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import type {
  CustomAutomationDestino,
  CustomAutomationGatilho,
  Turma,
  WhatsAppBotConfig,
  WhatsAppCustomAutomation,
  WhatsAppGroup,
} from '@/domains/whatsappBot';
import { whatsappBotService } from '@/domains/whatsappBot';
import { toast } from 'sonner';

interface BotAutomationsProps {
  config: WhatsAppBotConfig | null;
  savingConfig: boolean;
  onSaveConfig: (cfg: Partial<WhatsAppBotConfig>) => Promise<void>;
  isConnected: boolean;
  escolaId: string;
}

const GATILHO_LABELS: Record<CustomAutomationGatilho, string> = {
  horario_fixo: 'Horário fixo (agendado)',
  falta_dia: 'Aluno faltou no dia',
  faltas_consecutivas: 'Faltas consecutivas',
  manual: 'Somente disparo manual',
};

const DESTINO_LABELS: Record<CustomAutomationDestino, string> = {
  responsavel: 'Responsável do aluno',
  turma: 'Turma específica',
  grupo_whatsapp: 'Grupo do WhatsApp',
};

const DIAS_SEMANA = [
  { value: 1, label: 'Seg' },
  { value: 2, label: 'Ter' },
  { value: 3, label: 'Qua' },
  { value: 4, label: 'Qui' },
  { value: 5, label: 'Sex' },
  { value: 6, label: 'Sáb' },
  { value: 7, label: 'Dom' },
];

const VARIAVEIS = ['{nome}', '{responsavel}', '{turma}', '{faltas}', '{data}'];

interface FormState {
  nome: string;
  ativo: boolean;
  gatilho: CustomAutomationGatilho;
  destino_tipo: CustomAutomationDestino;
  destino_id: string;
  destino_nome: string;
  horario: string;
  dias_semana: number[];
  min_faltas: number;
  mensagem_template: string;
}

const INITIAL_FORM: FormState = {
  nome: '',
  ativo: true,
  gatilho: 'falta_dia',
  destino_tipo: 'responsavel',
  destino_id: '',
  destino_nome: '',
  horario: '18:00',
  dias_semana: [1, 2, 3, 4, 5],
  min_faltas: 2,
  mensagem_template:
    'Olá {responsavel}, informamos que {nome} ({turma}) registrou falta em {data}. Qualquer dúvida, responda esta mensagem.',
};

export default function BotAutomations({
  config,
  savingConfig,
  onSaveConfig,
  isConnected,
  escolaId,
}: BotAutomationsProps) {
  const [automacoes, setAutomacoes] = useState<WhatsAppCustomAutomation[]>([]);
  const [loading, setLoading] = useState(true);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [grupos, setGrupos] = useState<WhatsAppGroup[]>([]);
  const [conhecimentoEscola, setConhecimentoEscola] = useState(
    config?.conhecimento_escola || '',
  );

  useEffect(() => {
    setConhecimentoEscola(config?.conhecimento_escola || '');
  }, [config?.conhecimento_escola]);

  const handleSaveConhecimento = async () => {
    try {
      await onSaveConfig({ conhecimento_escola: conhecimentoEscola.trim() });
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar base de conhecimento.');
    }
  };

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadAutomacoes = useCallback(async () => {
    if (!escolaId) return;
    setLoading(true);
    try {
      const list = await whatsappBotService.getCustomAutomations(escolaId);
      setAutomacoes(list);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar automações.');
    } finally {
      setLoading(false);
    }
  }, [escolaId]);

  useEffect(() => {
    void loadAutomacoes();
  }, [loadAutomacoes]);

  useEffect(() => {
    if (!escolaId) return;
    whatsappBotService
      .getTurmas(escolaId)
      .then(setTurmas)
      .catch(() => {});
  }, [escolaId]);

  useEffect(() => {
    if (!escolaId) return;
    if (isConnected) {
      whatsappBotService
        .getWhatsAppGroups(escolaId)
        .then(setGrupos)
        .catch(() => {
          if (config?.grupos_favoritos?.length) {
            setGrupos(
              config.grupos_favoritos.map((g) => ({
                id: g.id,
                name: g.name,
                participants: 0,
              })),
            );
          }
        });
    } else if (config?.grupos_favoritos?.length) {
      setGrupos(
        config.grupos_favoritos.map((g) => ({
          id: g.id,
          name: g.name,
          participants: 0,
        })),
      );
    }
  }, [escolaId, isConnected, config?.grupos_favoritos]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item: WhatsAppCustomAutomation) => {
    setEditingId(item.id);
    setForm({
      nome: item.nome,
      ativo: item.ativo,
      gatilho: item.gatilho,
      destino_tipo: item.destino_tipo,
      destino_id: item.destino_id || '',
      destino_nome: item.destino_nome || '',
      horario: (item.horario || '18:00').slice(0, 5),
      dias_semana: item.dias_semana?.length ? item.dias_semana : [1, 2, 3, 4, 5],
      min_faltas: item.min_faltas ?? 2,
      mensagem_template: item.mensagem_template,
    });
    setModalOpen(true);
  };

  const toggleDia = (dia: number) => {
    setForm((prev) => ({
      ...prev,
      dias_semana: prev.dias_semana.includes(dia)
        ? prev.dias_semana.filter((d) => d !== dia)
        : [...prev.dias_semana, dia].sort((a, b) => a - b),
    }));
  };

  const handleSave = async () => {
    if (!form.nome.trim()) {
      toast.error('Informe um nome para a automação.');
      return;
    }
    if (!form.mensagem_template.trim()) {
      toast.error('Informe a mensagem da automação.');
      return;
    }
    if (
      (form.destino_tipo === 'grupo_whatsapp' || form.destino_tipo === 'turma') &&
      !form.destino_id
    ) {
      toast.error('Selecione o destino (turma ou grupo do WhatsApp).');
      return;
    }

    let destinoNome = form.destino_nome || null;
    if (form.destino_tipo === 'turma') {
      destinoNome = turmas.find((t) => t.id === form.destino_id)?.nome || destinoNome;
    } else if (form.destino_tipo === 'grupo_whatsapp') {
      destinoNome = grupos.find((g) => g.id === form.destino_id)?.name || destinoNome;
    } else {
      destinoNome = 'Responsável do aluno';
    }

    const payload = {
      nome: form.nome.trim(),
      ativo: form.ativo,
      gatilho: form.gatilho,
      destino_tipo: form.destino_tipo,
      destino_id: form.destino_tipo === 'responsavel' ? null : form.destino_id || null,
      destino_nome: destinoNome,
      horario: form.gatilho === 'manual' ? null : `${form.horario}:00`,
      dias_semana: form.dias_semana.length ? form.dias_semana : [1, 2, 3, 4, 5],
      min_faltas: form.gatilho === 'faltas_consecutivas' ? Math.max(1, form.min_faltas) : null,
      mensagem_template: form.mensagem_template.trim(),
    };

    setSaving(true);
    try {
      if (editingId) {
        await whatsappBotService.updateCustomAutomation(editingId, payload);
        toast.success('Automação atualizada!');
      } else {
        await whatsappBotService.createCustomAutomation(escolaId, payload);
        toast.success('Automação personalizada criada!');
      }
      setModalOpen(false);
      await loadAutomacoes();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar automação.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAtivo = async (item: WhatsAppCustomAutomation) => {
    try {
      const updated = await whatsappBotService.updateCustomAutomation(item.id, {
        ativo: !item.ativo,
      });
      setAutomacoes((prev) => prev.map((a) => (a.id === item.id ? updated : a)));
      toast.success(updated.ativo ? 'Automação ativada.' : 'Automação pausada.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao alterar status.');
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await whatsappBotService.deleteCustomAutomation(id);
      setAutomacoes((prev) => prev.filter((a) => a.id !== id));
      toast.success('Automação excluída.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao excluir automação.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleRunNow = async (item: WhatsAppCustomAutomation) => {
    if (!isConnected) {
      toast.error('Conecte o WhatsApp da escola antes de executar.');
      return;
    }
    setRunningId(item.id);
    try {
      const res = await whatsappBotService.runCustomAutomationNow(escolaId, item.id);
      toast.success(
        res.message ||
          `Execução concluída: ${res.sent || 0} enviada(s), ${res.failed || 0} falha(s).`,
      );
      await loadAutomacoes();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao executar automação.');
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Zap className="h-5 w-5 text-indigo-600" />
            Automações Personalizadas
          </h2>
          <p className="text-sm text-slate-600">
            Crie suas próprias regras de envio (horário, faltas ou disparo manual). Nenhuma automação fixa roda sem você criar.
          </p>
        </div>
        <Button onClick={openCreateModal} className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white">
          <Plus className="h-4 w-4" />
          Nova Automação
        </Button>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Carregando suas automações...
        </div>
      ) : automacoes.length === 0 ? (
        <Card className="border-dashed border-slate-300 bg-white shadow-none">
          <CardContent className="py-12 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              Nenhuma automação personalizada criada ainda
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Todas as automações fixas antigas foram desativadas. Clique em &quot;Nova Automação&quot; para configurar exatamente o que, quando e para quem o bot deve enviar.
            </p>
            <Button onClick={openCreateModal} variant="outline" size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" />
              Criar primeira automação
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {automacoes.map((item) => (
            <Card key={item.id} className="border-slate-200 bg-white shadow-none">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="text-base truncate">{item.nome}</CardTitle>
                    <CardDescription className="text-xs mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[11px]">
                        {GATILHO_LABELS[item.gatilho]}
                      </Badge>
                      <Badge variant="outline" className="text-[11px] bg-slate-50">
                        <Users className="h-3 w-3 mr-1" />
                        {item.destino_nome || DESTINO_LABELS[item.destino_tipo]}
                      </Badge>
                      {item.gatilho !== 'manual' && item.horario && (
                        <Badge variant="outline" className="text-[11px] bg-indigo-50 text-indigo-700 border-indigo-200">
                          <Clock className="h-3 w-3 mr-1" />
                          {item.horario.slice(0, 5)}
                        </Badge>
                      )}
                    </CardDescription>
                  </div>
                  <Switch
                    checked={item.ativo}
                    onCheckedChange={() => void handleToggleAtivo(item)}
                    aria-label={`Ativar ou pausar ${item.nome}`}
                  />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-slate-600 bg-slate-50 rounded-lg border border-slate-100 p-2.5 whitespace-pre-wrap line-clamp-3">
                  {item.mensagem_template}
                </p>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-400">
                    {item.ultimo_disparo
                      ? `Último disparo: ${new Date(item.ultimo_disparo).toLocaleString('pt-BR')}`
                      : 'Nunca executada'}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      disabled={runningId === item.id || !isConnected}
                      onClick={() => void handleRunNow(item)}
                      title={!isConnected ? 'Conecte o WhatsApp primeiro' : 'Executar agora'}
                    >
                      {runningId === item.id ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3" />
                      )}
                      Executar
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => openEditModal(item)}
                      title="Editar"
                    >
                      <Pencil className="h-3.5 w-3.5 text-slate-600" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-red-600 hover:bg-red-50"
                      disabled={deletingId === item.id}
                      onClick={() => void handleDelete(item.id)}
                      title="Excluir"
                    >
                      {deletingId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card className="border-slate-200 bg-white shadow-none">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2 text-slate-800">
                <BookOpen className="h-4 w-4 text-indigo-600" />
                Base de Conhecimento do Agente IA (FAQ da Escola)
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                Informações que o assistente do WhatsApp usa para responder dúvidas gerais dos responsáveis (horários, fardamento, documentos, calendário e avisos).
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => void handleSaveConhecimento()}
              disabled={savingConfig}
              className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
            >
              {savingConfig ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Salvar Base
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          <Textarea
            value={conhecimentoEscola}
            onChange={(e) => setConhecimentoEscola(e.target.value)}
            rows={5}
            placeholder={
              'Ex.:\n- Horários: Manhã 07:30 às 12:00 | Tarde 13:00 às 17:30 | Noite 18:30 às 22:00\n- Secretaria: atendimento presencial de segunda a sexta, 08:00 às 17:00\n- Fardamento obrigatório: farda da rede estadual e calçado fechado\n- Declaração de matrícula: pronta em até 2 dias úteis na secretaria\n- Reunião de pais: 20/05 às 16h no auditório'
            }
            className="text-sm"
          />
          <p className="text-[11px] text-slate-500">
            O agente já consulta automaticamente faltas (SIEPE e chamada), boletim, benefícios e se há aula hoje. Use este espaço para regras e avisos internos da escola.
          </p>
        </CardContent>
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingId ? 'Editar Automação Personalizada' : 'Nova Automação Personalizada'}
            </DialogTitle>
            <DialogDescription>
              Configure gatilho, destino, horário e o texto exato que será enviado.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="auto-nome">Nome da automação</Label>
              <Input
                id="auto-nome"
                value={form.nome}
                onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                placeholder="Ex.: Aviso de falta diária às 18h"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Gatilho</Label>
                <Select
                  value={form.gatilho}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, gatilho: v as CustomAutomationGatilho }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="falta_dia">Aluno faltou no dia</SelectItem>
                    <SelectItem value="faltas_consecutivas">Faltas consecutivas</SelectItem>
                    <SelectItem value="horario_fixo">Horário fixo (aviso agendado)</SelectItem>
                    <SelectItem value="manual">Somente disparo manual</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Destino</Label>
                <Select
                  value={form.destino_tipo}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      destino_tipo: v as CustomAutomationDestino,
                      destino_id: '',
                      destino_nome: '',
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="responsavel">Responsável do aluno</SelectItem>
                    <SelectItem value="turma">Turma específica</SelectItem>
                    <SelectItem value="grupo_whatsapp">Grupo do WhatsApp</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {form.destino_tipo === 'turma' && (
              <div className="space-y-1.5">
                <Label>Selecione a turma</Label>
                <Select
                  value={form.destino_id}
                  onValueChange={(v) => setForm((f) => ({ ...f, destino_id: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha uma turma..." />
                  </SelectTrigger>
                  <SelectContent>
                    {turmas.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.nome} ({t.alunos_com_telefone} com tel.)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {form.destino_tipo === 'grupo_whatsapp' && (
              <div className="space-y-1.5">
                <Label>Selecione o grupo do WhatsApp</Label>
                <Select
                  value={form.destino_id}
                  onValueChange={(v) => setForm((f) => ({ ...f, destino_id: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha um grupo..." />
                  </SelectTrigger>
                  <SelectContent>
                    {grupos.map((g) => (
                      <SelectItem key={g.id} value={g.id}>
                        {g.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {form.gatilho !== 'manual' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="auto-horario">Horário de disparo</Label>
                  <Input
                    id="auto-horario"
                    type="time"
                    value={form.horario}
                    onChange={(e) => setForm((f) => ({ ...f, horario: e.target.value }))}
                  />
                </div>

                {form.gatilho === 'faltas_consecutivas' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="auto-min-faltas">Mínimo de faltas seguidas</Label>
                    <Input
                      id="auto-min-faltas"
                      type="number"
                      min={1}
                      max={30}
                      value={form.min_faltas}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, min_faltas: Number(e.target.value) || 2 }))
                      }
                    />
                  </div>
                )}
              </div>
            )}

            {form.gatilho !== 'manual' && (
              <div className="space-y-1.5">
                <Label>Dias da semana</Label>
                <div className="flex flex-wrap gap-1.5">
                  {DIAS_SEMANA.map((d) => {
                    const active = form.dias_semana.includes(d.value);
                    return (
                      <button
                        key={d.value}
                        type="button"
                        onClick={() => toggleDia(d.value)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="auto-msg">Mensagem</Label>
                <div className="flex flex-wrap gap-1">
                  {VARIAVEIS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          mensagem_template: `${f.mensagem_template}${f.mensagem_template.endsWith(' ') ? '' : ' '}${v}`,
                        }))
                      }
                      className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 hover:bg-indigo-100 text-slate-700 font-mono"
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
              <Textarea
                id="auto-msg"
                rows={4}
                value={form.mensagem_template}
                onChange={(e) =>
                  setForm((f) => ({ ...f, mensagem_template: e.target.value }))
                }
                placeholder="Digite o texto que o bot vai enviar..."
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void handleSave()}
              disabled={saving}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editingId ? 'Salvar Alterações' : 'Criar Automação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
