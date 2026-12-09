import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PlusCircle, CheckCircle, XCircle, Pencil, Trash2, Loader2, Inbox, Search, Calendar as CalendarIcon, Eye, FileText, Send } from "lucide-react";
import { SiepeJustificativaModal, type AtestadoParaSiepe } from "@/components/siepe/SiepeJustificativaModal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { format, parseISO } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageLoading } from "@/components/ui/page-shell";
import { StatusBadge } from "@/components/ui/status-badge";
import { DateRange } from "react-day-picker";
import {
  atestadosService,
  alunoService,
  type Atestado,
  type AtestadoStatus,
  type Aluno
} from "@/domains";

const ITEMS_PER_PAGE = 10;

const AtestadosPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [atestados, setAtestados] = useState<Atestado[]>([]);
  const [alunos, setAlunos] = useState<Aluno[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);

  const [activeTab, setActiveTab] = useState<AtestadoStatus>('pendente');
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);

  const [showFormDialog, setShowFormDialog] = useState(false);
  const [editingAtestado, setEditingAtestado] = useState<Atestado | null>(null);
  const [viewingAtestado, setViewingAtestado] = useState<Atestado | null>(null);
  const [siepeAtestado, setSiepeAtestado] = useState<AtestadoParaSiepe | null>(null);
  const [formData, setFormData] = useState({ aluno_id: "", data_inicio: "", data_fim: "", descricao: "" });

  const fetchAtestados = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);

    try {
      const result = await atestadosService.findPaginated(
        {
          status: activeTab,
          searchTerm: searchTerm || undefined,
          dateFrom: dateRange?.from ? format(dateRange.from, 'yyyy-MM-dd') : undefined,
          dateTo: dateRange?.to ? format(dateRange.to, 'yyyy-MM-dd') : undefined,
        },
        currentPage,
        ITEMS_PER_PAGE
      );

      setAtestados(result.data);
      setTotalCount(result.count);

    } catch (error: any) {
      toast({ title: "Erro ao carregar atestados", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [user, currentPage, activeTab, searchTerm, dateRange, toast]);

  useEffect(() => {
    fetchAtestados();
  }, [fetchAtestados]);

  useEffect(() => {
    const fetchAlunos = async () => {
      if (!user) return;
      try {
        const data = await alunoService.findAll();
        setAlunos(data);
      } catch (err) {
        console.error("Error fetching alunos", err);
      }
    };
    if (showFormDialog) {
      fetchAlunos();
    }
  }, [user, showFormDialog]);

  const totalPages = useMemo(() => Math.ceil(totalCount / ITEMS_PER_PAGE), [totalCount]);

  const openNewForm = () => {
    setEditingAtestado(null);
    setFormData({ aluno_id: "", data_inicio: "", data_fim: "", descricao: "" });
    setShowFormDialog(true);
  };

  const openEditForm = (atestado: Atestado) => {
    setEditingAtestado(atestado);
    setFormData({
      aluno_id: atestado.aluno_id,
      data_inicio: atestado.data_inicio,
      data_fim: atestado.data_fim,
      descricao: atestado.descricao,
    });
    setShowFormDialog(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await atestadosService.upsert({
        id: editingAtestado?.id,
        aluno_id: formData.aluno_id,
        data_inicio: formData.data_inicio,
        data_fim: formData.data_fim,
        descricao: formData.descricao,
        escola_id: user?.escola_id,
        status: editingAtestado?.status || 'pendente'
      });

      toast({ title: "Sucesso", description: `Atestado ${editingAtestado ? 'atualizado' : 'registrado'}.` });
      setShowFormDialog(false);
      fetchAtestados();
    } catch (err: any) {
      toast({ title: "Erro ao Salvar", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (id: string, status: AtestadoStatus) => {
    try {
      await atestadosService.updateStatus(id, status);
      toast({ title: "Status atualizado!" });
      fetchAtestados();
    } catch (error) {
      toast({ title: "Erro ao atualizar", variant: "destructive" });
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Tem certeza que deseja excluir este atestado?")) return;
    try {
      await atestadosService.delete(id);
      toast({ title: "Atestado removido." });
      fetchAtestados();
    } catch (error) {
      toast({ title: "Erro ao deletar", variant: "destructive" });
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'aprovado': return <StatusBadge tone="success">Aprovado</StatusBadge>;
      case 'rejeitado': return <StatusBadge tone="danger">Rejeitado</StatusBadge>;
      default: return <StatusBadge tone="warning">Pendente</StatusBadge>;
    }
  };

  return (
    <div className="app-page">
      <div className="app-page-header">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">Acadêmico</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Gerenciar atestados</h1>
          <p className="mt-1 text-sm text-slate-600">Analise justificativas, períodos de afastamento e pendências.</p>
        </div>
        <Button onClick={openNewForm} className="h-11 w-full sm:w-auto">
          <PlusCircle className="mr-2 h-4 w-4" /> Adicionar Atestado
        </Button>
      </div>

      {/* Filtros */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Filtros e Busca</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input type="search" placeholder="Buscar aluno..." className="pl-8 w-full" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-full sm:w-auto justify-start text-left font-normal">
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateRange?.from ? (dateRange.to ? `${format(dateRange.from, "dd/MM")} - ${format(dateRange.to, "dd/MM")}` : format(dateRange.from, "dd/MM/yy")) : <span>Período</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar initialFocus mode="range" selected={dateRange} onSelect={setDateRange} numberOfMonths={1} />
            </PopoverContent>
          </Popover>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as AtestadoStatus)}>
        <TabsList className="grid w-full grid-cols-3 mb-4">
          <TabsTrigger value="pendente">Pendentes</TabsTrigger>
          <TabsTrigger value="aprovado">Aprovados</TabsTrigger>
          <TabsTrigger value="rejeitado">Rejeitados</TabsTrigger>
        </TabsList>

        {loading ? (
          <PageLoading label="Carregando atestados..." />
        ) : atestados.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Nenhum atestado encontrado"
            description="Não há registros nesta categoria ou no período selecionado."
          />
        ) : (
          <>
            {/* --- VISÃO MOBILE (CARDS) --- */}
            <div className="grid grid-cols-1 gap-4 md:hidden">
              {atestados.map((atestado) => (
                <Card key={atestado.id} className="overflow-hidden shadow-sm border-l-4" style={{ borderLeftColor: atestado.status === 'pendente' ? '#EAB308' : atestado.status === 'aprovado' ? '#16A34A' : '#DC2626' }}>
                  <CardHeader className="pb-2 bg-gray-50/50">
                    <div className="flex justify-between items-start">
                      <div>
                        <CardTitle className="text-base">{atestado.alunos?.nome}</CardTitle>
                        <CardDescription className="text-xs mt-1">{atestado.alunos?.turmas?.nome}</CardDescription>
                      </div>
                      {getStatusBadge(atestado.status)}
                    </div>
                  </CardHeader>
                  <CardContent className="pt-4 pb-3 space-y-2 text-sm">
                    <div className="flex items-center gap-2 text-gray-600">
                      <CalendarIcon className="h-4 w-4 text-primary" />
                      <span>
                        {format(parseISO(atestado.data_inicio), "dd/MM")} até {format(parseISO(atestado.data_fim), "dd/MM/yyyy")}
                      </span>
                    </div>
                    <div className="bg-slate-50 p-2 rounded border text-gray-700 flex gap-2 items-start">
                      <FileText className="h-4 w-4 mt-0.5 text-gray-400 shrink-0" />
                      <span className="italic line-clamp-2">{atestado.descricao}</span>
                    </div>
                  </CardContent>
                  <CardFooter className="bg-gray-50 p-2 flex justify-end gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setViewingAtestado(atestado)}>
                      <Eye className="h-4 w-4 mr-1" /> Ver
                    </Button>
                    {atestado.status === 'aprovado' && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 h-8"
                        onClick={() =>
                          setSiepeAtestado({
                            id: atestado.id,
                            alunoNome: atestado.alunos?.nome || "Aluno",
                            dataInicio: atestado.data_inicio,
                            dataFim: atestado.data_fim,
                            descricao: atestado.descricao || "",
                          })
                        }
                      >
                        <Send className="h-3.5 w-3.5 mr-1" /> SIEPE
                      </Button>
                    )}
                    {atestado.status === 'pendente' ? (
                      <>
                        <Button size="sm" className="bg-green-600 hover:bg-green-700 h-8" onClick={() => handleStatusChange(atestado.id, 'aprovado')}>
                          <CheckCircle className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="destructive" className="h-8" onClick={() => handleStatusChange(atestado.id, 'rejeitado')}>
                          <XCircle className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => handleDelete(atestado.id)}>
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    )}
                  </CardFooter>
                </Card>
              ))}
            </div>

            {/* --- VISÃO DESKTOP (TABELA) --- */}
            <div className="hidden md:block border rounded-lg overflow-hidden bg-white shadow-sm">
              <Table>
                <TableHeader className="bg-gray-50">
                  <TableRow>
                    <TableHead>Aluno</TableHead>
                    <TableHead>Turma</TableHead>
                    <TableHead>Período</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {atestados.map((atestado) => (
                    <TableRow key={atestado.id} className="hover:bg-gray-50/50">
                      <TableCell className="font-medium">{atestado.alunos?.nome || 'Aluno Removido'}</TableCell>
                      <TableCell>{atestado.alunos?.turmas?.nome || '-'}</TableCell>
                      <TableCell>{format(parseISO(atestado.data_inicio), "dd/MM/yy")} a {format(parseISO(atestado.data_fim), "dd/MM/yy")}</TableCell>
                      <TableCell>{getStatusBadge(atestado.status)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" title="Ver detalhes" onClick={() => setViewingAtestado(atestado)}>
                            <Eye className="h-4 w-4 text-gray-500" />
                          </Button>
                          {atestado.status === 'pendente' && (
                            <>
                              <Button variant="ghost" size="icon" title="Aprovar" className="text-green-600 hover:text-green-700 hover:bg-green-50" onClick={() => handleStatusChange(atestado.id, 'aprovado')}>
                                <CheckCircle className="h-4 w-4" />
                              </Button>
                              <Button variant="ghost" size="icon" title="Rejeitar" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => handleStatusChange(atestado.id, 'rejeitado')}>
                                <XCircle className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                          {atestado.status === 'aprovado' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Lançar justificativa no SIEPE"
                              className="text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50"
                              onClick={() =>
                                setSiepeAtestado({
                                  id: atestado.id,
                                  alunoNome: atestado.alunos?.nome || "Aluno",
                                  dataInicio: atestado.data_inicio,
                                  dataFim: atestado.data_fim,
                                  descricao: atestado.descricao || "",
                                })
                              }
                            >
                              <Send className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" title="Editar" onClick={() => openEditForm(atestado)}>
                            <Pencil className="h-4 w-4 text-blue-600" />
                          </Button>
                          <Button variant="ghost" size="icon" title="Excluir" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => handleDelete(atestado.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Paginação */}
            <div className="flex items-center justify-between pt-4">
              <div className="text-xs text-muted-foreground">
                Página {currentPage} de {totalPages || 1} ({totalCount} registros)
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}>
                  Anterior
                </Button>
                <Button size="sm" variant="outline" onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages}>
                  Próxima
                </Button>
              </div>
            </div>
          </>
        )}
      </Tabs>

      {/* Dialog de Cadastro/Edição */}
      <Dialog open={showFormDialog} onOpenChange={setShowFormDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingAtestado ? "Editar Atestado" : "Registrar Novo Atestado"}</DialogTitle>
            <DialogDescription>Preencha as informações abaixo.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="aluno">Aluno</Label>
              <Select value={formData.aluno_id} onValueChange={(value) => setFormData({ ...formData, aluno_id: value })}>
                <SelectTrigger><SelectValue placeholder="Selecione um aluno" /></SelectTrigger>
                <SelectContent>
                  {alunos.map((aluno) => (<SelectItem key={aluno.id} value={aluno.id}>{aluno.nome} - {aluno.matricula}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label htmlFor="data_inicio">Data de Início</Label><Input id="data_inicio" type="date" value={formData.data_inicio} onChange={(e) => setFormData({ ...formData, data_inicio: e.target.value })} required /></div>
              <div className="space-y-2"><Label htmlFor="data_fim">Data de Término</Label><Input id="data_fim" type="date" value={formData.data_fim} onChange={(e) => setFormData({ ...formData, data_fim: e.target.value })} required /></div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="descricao">Motivo</Label>
              <Textarea id="descricao" value={formData.descricao} onChange={(e) => setFormData({ ...formData, descricao: e.target.value })} required placeholder="Descreva o motivo do atestado" />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="ghost" onClick={() => setShowFormDialog(false)}>Cancelar</Button>
              <Button type="submit" disabled={loading}>
                <Loader2 className={`mr-2 h-4 w-4 animate-spin ${!loading && 'hidden'}`} />
                {editingAtestado ? "Atualizar" : "Registrar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog de Visualização */}
      <Dialog open={!!viewingAtestado} onOpenChange={() => setViewingAtestado(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" /> Detalhes do Atestado
            </DialogTitle>
          </DialogHeader>
          {viewingAtestado && (
            <div className="space-y-4 pt-2 text-sm">
              <div className="grid grid-cols-2 gap-4 p-3 bg-slate-50 rounded-lg">
                <div>
                  <Label className="text-xs text-muted-foreground uppercase font-bold">Aluno</Label>
                  <p className="font-medium">{viewingAtestado.alunos?.nome}</p>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground uppercase font-bold">Turma</Label>
                  <p>{viewingAtestado.alunos?.turmas?.nome || '-'}</p>
                </div>
              </div>

              <div className="flex items-center justify-between border-b pb-2">
                <div>
                  <Label className="text-xs text-muted-foreground uppercase font-bold">Período</Label>
                  <p className="flex items-center gap-1">
                    <CalendarIcon className="h-3 w-3" />
                    {format(parseISO(viewingAtestado.data_inicio), "dd/MM/yyyy")} até {format(parseISO(viewingAtestado.data_fim), "dd/MM/yyyy")}
                  </p>
                </div>
                <div className="text-right">
                  <Label className="text-xs text-muted-foreground uppercase font-bold block mb-1">Status</Label>
                  {getStatusBadge(viewingAtestado.status)}
                </div>
              </div>

              <div>
                <Label className="text-xs text-muted-foreground uppercase font-bold">Motivo / Descrição</Label>
                <p className="whitespace-pre-wrap bg-white border p-3 rounded-md mt-1 text-gray-700 min-h-[80px]">
                  {viewingAtestado.descricao}
                </p>
              </div>

              <div className="text-xs text-center text-gray-400 pt-2">
                Enviado em: {format(parseISO(viewingAtestado.created_at), "dd/MM/yyyy 'às' HH:mm")}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button className="w-full" type="button" variant="secondary" onClick={() => setViewingAtestado(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SiepeJustificativaModal
        atestado={siepeAtestado}
        onClose={() => setSiepeAtestado(null)}
      />
    </div>
  );
};

export default AtestadosPage;
