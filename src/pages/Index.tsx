import React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  CloudDownload,
  FileText,
  Lock,
  LogIn,
  MessageCircle,
  ShieldAlert,
  Smartphone,
  WifiOff,
  XCircle,
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { useAuth } from "@/contexts/AuthContext";

const features = [
  {
    icon: Smartphone,
    title: "Chamada Mobile-First & Offline",
    description:
      "Marque presença ou falta com um toque em sala de aula mesmo sem internet. Sincronização automática assim que a conexão volta.",
  },
  {
    icon: CloudDownload,
    title: "Central SIEPE Integrada",
    description:
      "Importe turmas, consolide boletins e faltas em lote e acompanhe indicadores oficiais sem retrabalho em planilhas paralelas.",
  },
  {
    icon: ShieldAlert,
    title: "Busca Ativa Estruturada",
    description:
      "Identifique automaticamente alunos com faltas consecutivas ou risco LDB (<75%) e Pé-de-Meia (<80%), com trilha completa de contatos.",
  },
  {
    icon: FileText,
    title: "Atestados, Atrasos e Histórico PDF",
    description:
      "Gerencie justificativas médicas, registros de atraso e emita históricos individuais em PDF com cabeçalho oficial da escola e ciência.",
  },
  {
    icon: MessageCircle,
    title: "Bot WhatsApp & CRM Escolar",
    description:
      "Automatize comunicados de ausência para responsáveis, faça triagem de justificativas e centralize o atendimento da secretaria.",
  },
  {
    icon: BarChart3,
    title: "Painel do Gestor em Tempo Real",
    description:
      "Acompanhe taxa de frequência por turma e turno, turmas pendentes do dia, mapa de alunos e trilha completa de auditoria.",
  },
];

const steps = [
  {
    number: "01",
    title: "Cadastre sua escola",
    description:
      "Configure o perfil institucional com logo, cores da escola, ano letivo e permissões da equipe (direção, coordenação, secretaria e docentes).",
  },
  {
    number: "02",
    title: "Importe turmas e estudantes",
    description:
      "Traga suas turmas e listas de alunos em poucos cliques via Central SIEPE ou planilha, prontos para o uso imediato em sala.",
  },
  {
    number: "03",
    title: "Opere em segundos no dia a dia",
    description:
      "Professores fazem a chamada no celular em menos de 20 segundos enquanto a gestão monitora alertas e atua na busca ativa.",
  },
];

const faqs = [
  {
    q: "A chamada funciona se a internet da escola cair?",
    a: "Sim. O Chamada Diária foi projetado com arquitetura offline-first: os professores podem realizar chamadas normalmente sem conexão e o sistema envia os dados automaticamente assim que o sinal retornar.",
  },
  {
    q: "Alunos e responsáveis entram por esta mesma tela de login?",
    a: "Não. O login principal é exclusivo para gestores, secretaria, coordenadores, professores e monitores da busca ativa. Alunos e responsáveis utilizam o Portal do Aluno dedicado.",
  },
  {
    q: "Os dados da minha escola ficam isolados de outras escolas?",
    a: "Sim. Cada instituição possui ambiente lógico isolado por políticas de segurança no banco de dados (RLS), em conformidade com a LGPD, com trilha imutável de auditoria para ações sensíveis.",
  },
  {
    q: "O sistema personaliza documentos e visual com a identidade da escola?",
    a: "Sim. Ao configurar o logo, endereço e a cor primária no Perfil da Escola, a interface e os históricos emitidos em PDF adotam automaticamente a identidade visual da sua unidade.",
  },
];

const Index: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col bg-surface text-on-surface">
      {/* Navegação Superior Sticky */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-surface-container-lowest/95 backdrop-blur">
        <div className="mx-auto flex min-h-[64px] max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#topo" className="shrink-0">
            <BrandLogo size="md" subtitle="Gestão Escolar" />
          </a>

          <nav aria-label="Navegação da página" className="hidden items-center gap-7 md:flex">
            <a
              href="#recursos"
              className="font-label text-label-lg text-on-surface-variant transition-colors hover:text-primary-container"
            >
              Recursos
            </a>
            <a
              href="#como-funciona"
              className="font-label text-label-lg text-on-surface-variant transition-colors hover:text-primary-container"
            >
              Como funciona
            </a>
            <a
              href="#faq"
              className="font-label text-label-lg text-on-surface-variant transition-colors hover:text-primary-container"
            >
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-2">
            {isAuthenticated ? (
              <Button
                onClick={() => navigate("/dashboard")}
                className="bg-primary-container text-on-primary hover:bg-primary"
              >
                Ir para o Painel
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="outline" className="h-10">
                    Entrar
                  </Button>
                </Link>
                <Link to="/register" className="hidden sm:inline-flex">
                  <Button className="h-10 bg-primary-container text-on-primary hover:bg-primary">
                    Cadastrar Escola
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="topo" className="flex-1">
        {/* Seção Hero */}
        <section className="relative overflow-hidden px-4 py-12 sm:px-6 lg:py-20">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Coluna Editorial */}
            <div className="flex flex-col gap-5 lg:col-span-7">
              <div className="inline-flex items-center gap-2 self-start rounded-full border border-primary/20 bg-primary-soft px-3.5 py-1.5 font-label text-label-md text-on-primary-soft">
                <span className="h-2 w-2 rounded-full bg-primary-container" />
                Plataforma completa de frequência e permanência escolar
              </div>

              <h1 className="font-headline text-3xl font-bold tracking-tight text-on-surface sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
                Chamada em segundos, frequência escolar sob controle
              </h1>

              <p className="max-w-xl font-body text-base leading-relaxed text-on-surface-variant sm:text-lg">
                Registre presenças direto pelo celular em sala de aula, sincronize dados com o SIEPE, emita históricos em PDF e coordene a busca ativa em um só lugar.
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
                <Button
                  size="lg"
                  className="h-12 bg-primary-container px-7 font-label text-label-lg text-on-primary shadow-sm hover:bg-primary"
                  onClick={() => navigate(isAuthenticated ? "/dashboard" : "/register")}
                >
                  <Building2 className="h-5 w-5" />
                  {isAuthenticated ? "Acessar meu painel" : "Cadastrar minha escola"}
                </Button>
                {!isAuthenticated && (
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-12 px-7 font-label text-label-lg"
                    onClick={() => navigate("/login")}
                  >
                    <LogIn className="h-5 w-5" />
                    Entrar no sistema
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 font-label text-xs text-on-surface-variant">
                <span className="inline-flex items-center gap-1.5">
                  <WifiOff className="h-3.5 w-3.5 text-primary-container" />
                  Modo offline-first
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CloudDownload className="h-3.5 w-3.5 text-primary-container" />
                  Integração SIEPE
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-primary-container" />
                  Isolamento LGPD por escola
                </span>
              </div>
            </div>

            {/* Prévia Realista do Produto */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200/90 bg-surface-container-lowest p-5 shadow-[0_12px_32px_rgba(15,23,42,0.06)] sm:p-6">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
                  <div>
                    <p className="font-headline text-title-md text-on-surface">1º Ano A · Manhã</p>
                    <p className="font-label text-label-md text-on-surface-variant">
                      Sala 01 · Chamada de Hoje
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-success-container px-3 py-1 font-label text-label-md text-on-success-container tabular-nums">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    94% freq.
                  </span>
                </div>

                <div className="my-4 grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-slate-200/70 bg-surface-container-low/70 p-3">
                    <p className="font-headline text-headline-md text-primary-container tabular-nums">34</p>
                    <p className="font-label text-label-sm text-on-surface-variant">Presentes</p>
                  </div>
                  <div className="rounded-xl border border-error/20 bg-error-container/30 p-3">
                    <p className="font-headline text-headline-md text-error tabular-nums">2</p>
                    <p className="font-label text-label-sm text-on-surface-variant">Faltas</p>
                  </div>
                  <div className="rounded-xl border border-slate-200/70 bg-surface-container-low/70 p-3">
                    <p className="font-headline text-headline-md text-on-surface tabular-nums">36</p>
                    <p className="font-label text-label-sm text-on-surface-variant">Total</p>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-success/25 bg-success-container/25 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                      <span className="font-label text-sm font-medium text-on-surface">
                        Ana Beatriz Silva
                      </span>
                    </div>
                    <span className="font-label text-xs font-semibold text-success">Presente</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-error/25 bg-error-container/30 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <XCircle className="h-4 w-4 shrink-0 text-error" />
                      <span className="font-label text-sm font-medium text-on-surface">
                        Carlos Eduardo Lima
                      </span>
                    </div>
                    <span className="font-label text-xs font-semibold text-error">
                      Falta · Busca Ativa
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-200/80 pt-3.5">
                  <span className="inline-flex items-center gap-1.5 font-label text-xs text-on-surface-variant">
                    <span className="h-2 w-2 rounded-full bg-success" />
                    Sincronização SIEPE ativa
                  </span>
                  <span className="font-mono text-xs font-semibold text-primary-container tabular-nums">
                    21 turmas
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Seção de Recursos */}
        <section
          id="recursos"
          className="border-y border-slate-200/80 bg-surface-container-low/70 px-4 py-14 sm:px-6 lg:py-20"
        >
          <div className="mx-auto max-w-6xl space-y-10">
            <div className="max-w-2xl space-y-2">
              <p className="font-label text-label-sm uppercase tracking-[0.14em] text-primary-container">
                Recursos da plataforma
              </p>
              <h2 className="font-headline text-headline-md tracking-tight text-on-surface sm:text-headline-lg">
                Tudo o que a rotina escolar precisa em uma tela
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Ferramentas pensadas para dar velocidade ao professor em sala e clareza imediata para diretores, coordenadores e secretaria.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {features.map((item) => (
                <article
                  key={item.title}
                  className="flex h-full flex-col gap-3 rounded-xl border border-slate-200/80 bg-surface-container-lowest p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:border-slate-300"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-headline text-title-md text-on-surface">{item.title}</h3>
                  <p className="font-body text-body-md leading-relaxed text-on-surface-variant">
                    {item.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Seção Como Funciona */}
        <section id="como-funciona" className="px-4 py-14 sm:px-6 lg:py-20">
          <div className="mx-auto max-w-6xl space-y-10">
            <div className="max-w-2xl space-y-2">
              <p className="font-label text-label-sm uppercase tracking-[0.14em] text-primary-container">
                Implantação rápida
              </p>
              <h2 className="font-headline text-headline-md tracking-tight text-on-surface sm:text-headline-lg">
                Comece a usar em minutos
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Sem treinamentos longos nem burocracia para colocar sua escola em operação.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {steps.map((step) => (
                <div
                  key={step.number}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-surface-container-lowest p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                >
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft font-mono text-sm font-bold text-on-primary-soft">
                    {step.number}
                  </span>
                  <h3 className="font-headline text-title-md text-on-surface">{step.title}</h3>
                  <p className="font-body text-body-md leading-relaxed text-on-surface-variant">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Seção FAQ */}
        <section
          id="faq"
          className="border-t border-slate-200/80 bg-surface-container-low/60 px-4 py-14 sm:px-6 lg:py-20"
        >
          <div className="mx-auto max-w-3xl space-y-8">
            <div className="space-y-2 text-center">
              <p className="font-label text-label-sm uppercase tracking-[0.14em] text-primary-container">
                Dúvidas frequentes
              </p>
              <h2 className="font-headline text-headline-md tracking-tight text-on-surface sm:text-headline-lg">
                Perguntas Frequentes (FAQ)
              </h2>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-surface-container-lowest px-5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <Accordion type="single" collapsible className="w-full">
                {faqs.map((faq, idx) => (
                  <AccordionItem key={idx} value={`faq-${idx}`} className="border-slate-200/70">
                    <AccordionTrigger className="text-left font-headline text-sm font-semibold text-on-surface hover:no-underline sm:text-base">
                      {faq.q}
                    </AccordionTrigger>
                    <AccordionContent className="font-body text-body-md leading-relaxed text-on-surface-variant">
                      {faq.a}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </div>
        </section>

        {/* Banner CTA Final */}
        <section className="px-4 py-14 sm:px-6">
          <div className="mx-auto max-w-6xl overflow-hidden rounded-2xl bg-primary px-6 py-10 text-on-primary sm:px-10 sm:py-12">
            <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-xl space-y-2">
                <h2 className="font-headline text-headline-md tracking-tight text-white sm:text-headline-lg">
                  Leve o Chamada Diária para a sua escola
                </h2>
                <p className="font-body text-body-md text-white/80">
                  Organize chamadas, reduza a evasão escolar com busca ativa e tenha relatórios prontos em segundos.
                </p>
              </div>
              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                <Button
                  size="lg"
                  className="h-12 bg-white px-7 font-label text-label-lg text-primary hover:bg-white/90"
                  onClick={() => navigate(isAuthenticated ? "/dashboard" : "/login")}
                >
                  {isAuthenticated ? "Abrir Painel" : "Entrar agora"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
                {!isAuthenticated && (
                  <Button
                    size="lg"
                    variant="outline"
                    className="h-12 border-white/30 bg-transparent px-7 font-label text-label-lg text-white hover:bg-white/10 hover:text-white"
                    onClick={() => navigate("/register")}
                  >
                    Criar conta da escola
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Rodapé Institucional */}
      <footer className="border-t border-slate-200/80 bg-surface-container-lowest px-4 py-7 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" subtitle="" />
            <span className="text-xs text-outline">
              · © {new Date().getFullYear()}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5">
            <a href="#faq" className="font-label text-xs text-on-surface-variant hover:text-primary-container">
              FAQ
            </a>
            <Link
              to="/privacidade"
              className="font-label text-xs text-on-surface-variant hover:text-primary-container"
            >
              Política de Privacidade (LGPD)
            </Link>
            <Link
              to="/login"
              className="font-label text-xs font-semibold text-primary-container hover:underline"
            >
              Portal das Escolas
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Index;
