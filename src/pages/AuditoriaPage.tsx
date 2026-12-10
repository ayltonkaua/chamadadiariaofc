import React, { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  Loader2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { listarAuditoria, type AuditLogItem } from "@/domains/auditoria";

const PAGE_SIZE = 25;

const TYPE_BADGES: Record<string, { label: string; className: string }> = {
  auth: { label: "Autenticação", className: "bg-slate-100 text-slate-700 border-slate-200" },
  acesso: { label: "Acesso / Equipe", className: "bg-purple-50 text-purple-700 border-purple-200" },
  academico: { label: "Acadêmico", className: "bg-blue-50 text-blue-700 border-blue-200" },
  atestados: { label: "Atestados", className: "bg-amber-50 text-amber-800 border-amber-200" },
  siepe: { label: "SIEPE", className: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  sistema: { label: "Sistema", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  success: { label: "Sucesso", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  destructive: { label: "Exclusão", className: "bg-red-50 text-red-700 border-red-200" },
  warning: { label: "Alerta", className: "bg-amber-50 text-amber-800 border-amber-200" },
  info: { label: "Info", className: "bg-sky-50 text-sky-700 border-sky-200" },
};

function formatarDataHora(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return format(parseISO(iso), "dd/MM/yyyy HH:mm:ss", { locale: ptBR });
  } catch {
    return iso;
  }
}

function exportarCsv(items: AuditLogItem[]) {
  const header = ["Data/Hora", "Categoria", "Ação", "Usuário", "Detalhes"];
  const rows = items.map((i) => [
    formatarDataHora(i.created_at),
    i.type || "",
    i.action || "",
    i.user_email || "",
    (i.details || "").replace(/\r?\n/g, " "),
  ]);
  const csv = [header, ...rows]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"))
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `auditoria_${format(new Date(), "yyyy-MM-dd")}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default function AuditoriaPage() {
  const { user } = useAuth();
  const [type, setType] = useState("todos");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["audit-logs", user?.escola_id, type, search, dateFrom, dateTo, page],
    queryFn: () =>
      listarAuditoria({
        escolaId: user!.escola_id!,
        type,
        search,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: !!user?.escola_id,
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
  });

  const items = data?.data || [];
  const totalCount = data?.count || 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="app-page max-w-7xl space-y-6">
      <div className="app-page-header sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-headline text-display-md-mobile text-on-surface sm:text-headline-lg">
              Logs e Auditoria
            </h1>
            <p className="mt-1 font-body text-body-md text-on-surface-variant">
              Registro imutável das ações realizadas na sua escola (acessos, equipe,
              chamadas, atestados e sincronizações SIEPE).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={() => void refetch()}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={items.length === 0}
            onClick={() => exportarCsv(items)}
            className="gap-1.5"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
        </div>
      </div>

      <Card className="border-outline-variant/70">
        <CardHeader className="pb-3">
          <CardTitle className="font-headline text-title-lg text-on-surface">Filtros</CardTitle>
          <CardDescription className="font-body text-body-md text-on-surface-variant tabular-nums">
            Exibindo {items.length} de {totalCount} evento(s) registrado(s).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar ação, detalhe ou e-mail..."
                className="pl-9"
              />
            </div>

            <Select
              value={type}
              onValueChange={(v) => {
                setType(v);
                setPage(1);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas as categorias</SelectItem>
                <SelectItem value="auth">Autenticação</SelectItem>
                <SelectItem value="acesso">Acesso / Equipe</SelectItem>
                <SelectItem value="academico">Acadêmico</SelectItem>
                <SelectItem value="atestados">Atestados</SelectItem>
                <SelectItem value="siepe">SIEPE</SelectItem>
                <SelectItem value="sistema">Sistema</SelectItem>
              </SelectContent>
            </Select>

            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Data inicial"
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="Data final"
            />
          </div>

          {isLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="h-5 w-5 animate-spin" />
              Carregando trilha de auditoria...
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-dashed py-12 text-center text-sm text-slate-500">
              Nenhum evento encontrado para os filtros aplicados.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <Table>
                <TableHeader className="bg-slate-50">
                  <TableRow>
                    <TableHead className="w-40">Data / Hora</TableHead>
                    <TableHead className="w-36">Categoria</TableHead>
                    <TableHead>Ação</TableHead>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Detalhes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const badge = TYPE_BADGES[item.type || "sistema"] || TYPE_BADGES.sistema;
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {formatarDataHora(item.created_at)}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[11px] ${badge.className}`}>
                            {badge.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs font-semibold text-slate-800">
                          {item.action}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {item.user_email || "Sistema"}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600 max-w-md truncate" title={item.details || ""}>
                          {item.details || "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>
                Página {page} de {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Anterior
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Próxima
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
