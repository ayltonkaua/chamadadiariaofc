import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  Archive,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Clock3,
  CloudDownload,
  FileText,
  HandCoins,
  Home,
  LineChart,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { GlobalStudentSearch } from "@/components/layout/GlobalStudentSearch";
import { FEATURE_FLAGS } from "@/config/featureFlags";
import { useAuth } from "@/contexts/AuthContext";
import { useEscolaConfig } from "@/contexts/EscolaConfigContext";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface SidebarProps {
  children: ReactNode;
}

interface NavigationItem {
  title: string;
  icon: LucideIcon;
  href: string;
  roles?: string[];
}

interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

const SIDEBAR_COLLAPSED_KEY = "cd_sidebar_collapsed";

function buildBreadcrumbs(pathname: string): Array<{ label: string; to?: string }> {
  const crumbs: Array<{ label: string; to?: string }> = [
    { label: "Início", to: "/dashboard" },
  ];

  if (pathname === "/dashboard" || pathname === "/") {
    return [{ label: "Página inicial" }];
  }
  if (pathname.startsWith("/gestor/dashboard")) {
    crumbs.push({ label: "Painel do gestor" });
  } else if (pathname.startsWith("/gestor/siepe")) {
    crumbs.push({ label: "Central SIEPE" });
  } else if (pathname.startsWith("/gestor/whatsapp-bot")) {
    crumbs.push({ label: "Bot WhatsApp" });
  } else if (pathname.startsWith("/gestor/programas")) {
    crumbs.push({ label: "Programas sociais" });
  } else if (pathname.startsWith("/busca-ativa")) {
    crumbs.push({ label: "Busca ativa" });
  } else if (pathname.startsWith("/atestados")) {
    crumbs.push({ label: "Atestados" });
  } else if (pathname.startsWith("/registro-atrasos")) {
    crumbs.push({ label: "Registro de atrasos" });
  } else if (pathname.startsWith("/disciplinas")) {
    crumbs.push({ label: "Disciplinas" });
  } else if (pathname.startsWith("/mapa")) {
    crumbs.push({ label: "Mapa de alunos" });
  } else if (pathname.startsWith("/ano-letivo")) {
    crumbs.push({ label: "Ano letivo" });
  } else if (pathname.startsWith("/arquivos")) {
    crumbs.push({ label: "Arquivos" });
  } else if (pathname.startsWith("/gestao-acesso")) {
    crumbs.push({ label: "Gestão de acessos" });
  } else if (pathname.startsWith("/auditoria")) {
    crumbs.push({ label: "Logs e auditoria" });
  } else if (pathname.startsWith("/perfil-escola")) {
    crumbs.push({ label: "Perfil da escola" });
  } else if (pathname.startsWith("/notificacoes")) {
    crumbs.push({ label: "Notificações" });
  } else if (pathname.startsWith("/historico-chamada/")) {
    crumbs.push({ label: "Turmas", to: "/dashboard" });
    crumbs.push({ label: "Histórico de chamadas" });
  } else if (pathname.includes("/alunos/")) {
    crumbs.push({ label: "Turmas", to: "/dashboard" });
    crumbs.push({ label: "Perfil do aluno" });
  } else if (pathname.includes("/alunos") || pathname.startsWith("/gerenciar-alunos/")) {
    crumbs.push({ label: "Turmas", to: "/dashboard" });
    crumbs.push({ label: "Gerenciar alunos" });
  } else {
    crumbs.push({ label: "Painel" });
  }

  return crumbs;
}

const Sidebar = ({ children }: SidebarProps) => {
  const { user, logout } = useAuth();
  const { config } = useEscolaConfig();
  const location = useLocation();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [hasArquivos, setHasArquivos] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onStatus = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", onStatus);
    window.addEventListener("offline", onStatus);
    return () => {
      window.removeEventListener("online", onStatus);
      window.removeEventListener("offline", onStatus);
    };
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Ignora
      }
      return next;
    });
  };

  useEffect(() => {
    const checkArquivos = async () => {
      if (!user?.escola_id) return;

      try {
        const { count } = await supabase
          .from("anos_letivos")
          .select("id", { count: "exact", head: true })
          .eq("escola_id", user.escola_id)
          .eq("status", "arquivado");

        setHasArquivos((count ?? 0) > 0);
      } catch (error) {
        console.error("Erro ao verificar arquivos:", error);
      }
    };

    void checkArquivos();
  }, [user?.escola_id]);

  const handleSignOut = async () => {
    try {
      await logout();
      navigate("/login");
    } catch (error) {
      console.error("Erro ao fazer logout:", error);
    }
  };

  const navGroups: NavigationGroup[] = [
    {
      label: "Visão geral",
      items: [
        { title: "Página inicial", icon: Home, href: "/dashboard" },
        {
          title: "Painel do gestor",
          icon: LineChart,
          href: "/gestor/dashboard",
          roles: ["admin", "diretor", "super_admin"],
        },
        {
          title: "Central SIEPE",
          icon: CloudDownload,
          href: "/gestor/siepe",
          roles: ["admin", "diretor", "coordenador", "secretario", "super_admin"],
        },
      ],
    },
    {
      label: "Acadêmico",
      items: [
        { title: "Registrar atrasos", icon: Clock3, href: "/registro-atrasos" },
        { title: "Atestados", icon: ClipboardList, href: "/atestados" },
        { title: "Disciplinas", icon: BookOpen, href: "/disciplinas" },
        ...(FEATURE_FLAGS.MAPA_ALUNOS
          ? [{
              title: "Mapa de alunos",
              icon: MapPin,
              href: "/mapa",
              roles: ["admin", "diretor", "coordenador"],
            }]
          : []),
      ],
    },
    {
      label: "Relacionamento",
      items: [
        { title: "Busca ativa", icon: ShieldAlert, href: "/busca-ativa" },
        ...(FEATURE_FLAGS.WHATSAPP_BOT
          ? [{
              title: "WhatsApp",
              icon: MessageCircle,
              href: "/gestor/whatsapp-bot",
              roles: ["admin", "diretor", "coordenador", "secretario"],
            }]
          : []),
        {
          title: "Notificações",
          icon: Bell,
          href: "/notificacoes",
          roles: ["admin", "diretor"],
        },
      ],
    },
    {
      label: "Gestão",
      items: [
        {
          title: "Programas sociais",
          icon: HandCoins,
          href: "/gestor/programas",
          roles: ["admin", "diretor"],
        },
        {
          title: "Ano letivo",
          icon: CalendarDays,
          href: "/ano-letivo",
          roles: ["admin", "diretor", "secretario"],
        },
        ...(hasArquivos
          ? [{
              title: "Arquivos",
              icon: Archive,
              href: "/arquivos",
              roles: ["admin", "diretor", "secretario"],
            }]
          : []),
        {
          title: "Gestão de acessos",
          icon: Shield,
          href: "/gestao-acesso",
          roles: ["admin"],
        },
        {
          title: "Logs e auditoria",
          icon: FileText,
          href: "/auditoria",
          roles: ["admin", "diretor"],
        },
        {
          title: "Perfil da escola",
          icon: Settings,
          href: "/perfil-escola",
          roles: ["admin"],
        },
      ],
    },
  ];

  const isActive = (href: string) => {
    if (href === "/dashboard") return location.pathname === href;
    return location.pathname.startsWith(href);
  };

  const breadcrumbs = useMemo(
    () => buildBreadcrumbs(location.pathname),
    [location.pathname],
  );

  const userDisplayName = user?.username || user?.email || "Usuário";
  const userInitial = userDisplayName.trim().charAt(0).toUpperCase() || "U";

  const renderSidebarContent = (isCompact: boolean, showMobileSearch = false) => (
    <div className="flex h-full flex-col bg-surface-container-lowest text-on-surface-variant">
      {/* Marca da Escola */}
      <div
        className={cn(
          "flex h-14 items-center border-b border-slate-200/80 px-3",
          isCompact ? "justify-center" : "justify-between gap-2.5 px-4",
        )}
      >
        <Link
          to="/dashboard"
          className={cn(
            "flex min-w-0 items-center gap-2.5",
            isCompact && "justify-center",
          )}
          onClick={() => setIsOpen(false)}
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-container text-on-primary shadow-sm">
            {config?.url_logo ? (
              <img src={config.url_logo} alt="" className="h-6 w-6 object-contain" />
            ) : (
              <ClipboardList className="h-4 w-4 text-on-primary" aria-hidden="true" />
            )}
          </div>
          {!isCompact && (
            <div className="min-w-0 flex-1">
              <p className="truncate font-headline text-sm font-bold leading-tight text-on-surface">
                {config?.nome || "Chamada Diária"}
              </p>
              <p className="mt-0.5 font-label text-[11px] text-on-surface-variant">
                Gestão Escolar
              </p>
            </div>
          )}
        </Link>

        {!isCompact && !showMobileSearch && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleCollapsed}
            className="h-8 w-8 shrink-0 text-outline hover:bg-surface-container-low hover:text-on-surface"
            aria-label="Recolher barra lateral"
            title="Recolher menu"
          >
            <PanelLeftClose className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Busca Global no Mobile Drawer */}
      {showMobileSearch && (
        <div className="border-b border-slate-200/60 p-3">
          <GlobalStudentSearch />
        </div>
      )}

      {/* Navegação */}
      <nav
        className={cn(
          "flex-1 space-y-5 overflow-y-auto py-3 scrollbar-thin",
          isCompact ? "px-2" : "px-3",
        )}
        aria-label="Navegação principal"
      >
        {navGroups.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.roles || item.roles.includes(user?.role || ""),
          );
          if (!visibleItems.length) return null;

          return (
            <div key={group.label}>
              {!isCompact ? (
                <p className="mb-1.5 px-3 font-label text-[10px] font-semibold uppercase tracking-[0.14em] text-outline">
                  {group.label}
                </p>
              ) : (
                <div className="mx-2 mb-2 border-t border-slate-200/70 first:hidden" />
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const active = isActive(item.href);

                  const linkEl = (
                    <Link
                      key={`${group.label}-${item.title}`}
                      to={item.href}
                      className={cn(
                        "flex min-h-[40px] items-center rounded-lg font-label text-[13.5px] transition-colors duration-state-change ease-state-change",
                        isCompact ? "justify-center px-0" : "gap-2.5 px-3 py-2",
                        active
                          ? "bg-primary-container font-semibold text-on-primary shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                          : "font-medium text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface",
                      )}
                      onClick={() => setIsOpen(false)}
                      aria-current={active ? "page" : undefined}
                    >
                      <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      {!isCompact && <span className="truncate">{item.title}</span>}
                    </Link>
                  );

                  if (isCompact) {
                    return (
                      <Tooltip key={`${group.label}-${item.title}`} delayDuration={150}>
                        <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                        <TooltipContent side="right" className="font-label text-xs">
                          {item.title}
                        </TooltipContent>
                      </Tooltip>
                    );
                  }

                  return linkEl;
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Rodapé do Usuário */}
      <div className="border-t border-slate-200/80 bg-surface-container-low/50 p-2.5">
        {isCompact ? (
          <div className="flex flex-col items-center gap-1.5">
            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={toggleCollapsed}
                  className="h-9 w-9 text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                  aria-label="Expandir barra lateral"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Expandir menu</TooltipContent>
            </Tooltip>

            <Tooltip delayDuration={150}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleSignOut}
                  className="h-9 w-9 text-error hover:bg-error-container/50 hover:text-on-error-container"
                  aria-label="Sair do sistema"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Sair</TooltipContent>
            </Tooltip>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 px-2 py-1">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft font-headline text-xs font-bold text-on-primary-soft">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-label text-xs font-semibold text-on-surface">
                  {userDisplayName}
                </p>
                <p className="text-[11px] capitalize text-on-surface-variant">
                  {user?.role || "equipe"}
                </p>
              </div>
            </div>
            <Button
              variant="ghost"
              onClick={handleSignOut}
              className="h-9 w-full justify-start gap-2.5 px-2.5 text-xs font-semibold text-error hover:bg-error-container/50 hover:text-on-error-container"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sair da conta
            </Button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-[100dvh] min-h-0 w-full overflow-hidden bg-surface">
      {/* Sidebar Desktop Colapsável */}
      <aside
        className={cn(
          "z-20 hidden shrink-0 flex-col border-r border-slate-200/80 bg-surface-container-lowest transition-[width] duration-surface-enter ease-surface-enter md:flex",
          collapsed ? "w-[72px]" : "w-[256px]",
        )}
      >
        {renderSidebarContent(collapsed, false)}
      </aside>

      <div className="relative flex h-full min-h-0 min-w-0 w-full flex-1 flex-col">
        {/* Header Mobile */}
        <header className="sticky top-0 z-20 flex h-14 items-center border-b border-slate-200/80 bg-surface-container-lowest/95 px-3 backdrop-blur md:hidden">
          <Sheet open={isOpen} onOpenChange={setIsOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="app-touch-target -ml-1 mr-2 text-on-surface"
                aria-label="Abrir menu principal"
              >
                <Menu className="h-6 w-6" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[86vw] max-w-xs border-r border-slate-200 bg-surface-container-lowest p-0">
              {renderSidebarContent(false, true)}
            </SheetContent>
          </Sheet>

          <div className="mr-10 flex min-w-0 flex-1 items-center justify-center gap-2">
            <span className="truncate text-center font-headline text-title-md text-on-surface">
              {config?.nome || "Chamada Diária"}
            </span>
          </div>
        </header>

        {/* Topbar Contextual Desktop */}
        <header className="sticky top-0 z-20 hidden h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-surface-container-lowest/95 px-6 backdrop-blur md:flex">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <div key={`${crumb.label}-${idx}`} className="flex items-center gap-1.5 min-w-0">
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-outline" />}
                  {crumb.to && !isLast ? (
                    <Link
                      to={crumb.to}
                      className="truncate font-label text-xs font-medium text-on-surface-variant transition-colors hover:text-primary-container"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="truncate font-label text-xs font-semibold text-on-surface">
                      {crumb.label}
                    </span>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <div className="w-60 lg:w-72">
              <GlobalStudentSearch />
            </div>

            <div
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-label text-[11px] font-semibold",
                isOnline
                  ? "border-success/25 bg-success-container/60 text-on-success-container"
                  : "border-warning/30 bg-warning-container text-on-warning-container",
              )}
              title={isOnline ? "Conectado à internet" : "Modo offline ativo"}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  isOnline ? "bg-success" : "bg-warning",
                )}
              />
              {isOnline ? "Online" : "Offline"}
            </div>
          </div>
        </header>

        <main className="min-h-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-y-auto p-4 pb-24 [-webkit-overflow-scrolling:touch] md:p-6 md:pb-8">
          {children}
        </main>
      </div>
    </div>
  );
};

export default Sidebar;
