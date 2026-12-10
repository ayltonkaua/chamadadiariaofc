import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  FileCheck2,
  Lock,
  Shield,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { Button } from "@/components/ui/button";

const pillars = [
  {
    icon: Lock,
    title: "Isolamento por Escola (RLS)",
    desc: "Cada unidade escolar opera em ambiente lógico isolado no banco de dados.",
  },
  {
    icon: ShieldCheck,
    title: "Auditoria & Rastreabilidade",
    desc: "Ações administrativas, acessos e alterações ficam registrados em trilha imutável.",
  },
  {
    icon: Database,
    title: "Zero Comercialização",
    desc: "Dados de estudantes e docentes nunca são vendidos ou compartilhados com terceiros.",
  },
];

const sections = [
  {
    id: "dados-coletados",
    title: "1. Dados Coletados",
    body: "Coletamos exclusivamente os dados necessários para a operação escolar e acompanhamento pedagógico: identificação da instituição (nome, endereço, telefone, e-mail e logotipo), credenciais de gestores, secretaria, coordenação, docentes e monitores, além dos registros acadêmicos de turmas, frequência diária, notas, atestados médicos e ocorrências de busca ativa.",
  },
  {
    id: "finalidade",
    title: "2. Finalidade do Tratamento",
    body: "As informações são utilizadas estritamente para registro de presença em sala de aula, cálculo de frequência por disciplina e turno, integração e conciliação com o portal SIEPE, emissão de históricos escolares e relatórios gerenciais em PDF, condução da busca ativa contra evasão e envio de comunicados aos responsáveis via WhatsApp quando habilitado pela escola.",
  },
  {
    id: "base-legal",
    title: "3. Base Legal e Conformidade com a LGPD",
    body: "O tratamento de dados ocorre em conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018), especialmente no cumprimento de obrigação legal ou regulatória educacional (LDB — Lei nº 9.394/1996), execução de políticas públicas educacionais e exercício regular de direitos pela instituição de ensino controladora.",
  },
  {
    id: "isolamento-seguranca",
    title: "4. Isolamento por Escola e Segurança da Informação",
    body: "Adotamos controle de acesso baseado em funções (RBAC), políticas de isolamento por linha no banco de dados (Row Level Security), criptografia em trânsito (HTTPS/TLS) e registro imutável de auditoria. Nenhum dado de estudantes ou servidores é acessível por outras instituições cadastradas na plataforma.",
  },
  {
    id: "acesso-perfis",
    title: "5. Acesso de Equipes e Portal do Aluno",
    body: "O painel gerencial e o aplicativo principal são de acesso restrito a servidores autorizados pela direção da escola. Estudantes e responsáveis legais consultam suas informações exclusivamente por meio do Portal do Aluno dedicado, preservando a privacidade de colegas e de registros internos da equipe pedagógica.",
  },
  {
    id: "offline-retencao",
    title: "6. Modo Offline e Retenção de Dados",
    body: "Para garantir continuidade em sala de aula sem conexão, registros temporários podem ser mantidos de forma segura no armazenamento local do dispositivo (IndexedDB) até a sincronização automática com o servidor. Os dados permanecem retidos enquanto durar o vínculo institucional da escola controladora, respeitando prazos legais de guarda documental escolar.",
  },
  {
    id: "direitos-titulares",
    title: "7. Direitos dos Titulares e Canal Institucional",
    body: "A escola controladora e os titulares dos dados (ou seus responsáveis legais) podem solicitar confirmação da existência de tratamento, acesso, correção de dados incompletos ou desatualizados, portabilidade ou eliminação de dados não sujeitos à guarda legal obrigatória, diretamente junto à direção da escola ou pelo canal institucional de suporte do Chamada Diária.",
  },
];

const PrivacyPolicyPage: React.FC = () => {
  return (
    <div className="flex min-h-screen flex-col bg-surface text-on-surface">
      {/* Header Sticky com Logo Oficial */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-surface-container-lowest/95 backdrop-blur">
        <div className="mx-auto flex min-h-[64px] max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="shrink-0">
            <BrandLogo size="md" subtitle="Privacidade e LGPD" />
          </Link>

          <div className="flex items-center gap-2">
            <Link to="/">
              <Button variant="outline" size="sm" className="gap-1.5">
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Button>
            </Link>
            <Link to="/login" className="hidden sm:inline-flex">
              <Button size="sm" className="bg-primary-container text-on-primary hover:bg-primary">
                Portal das Escolas
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-6xl space-y-8">
          {/* Hero Institucional */}
          <section className="rounded-2xl border border-slate-200/80 bg-surface-container-lowest p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-8">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="max-w-2xl space-y-3">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary-soft px-3.5 py-1 font-label text-xs font-semibold text-on-primary-soft">
                  <Shield className="h-3.5 w-3.5" />
                  LGPD · Lei nº 13.709/2018
                </div>
                <h1 className="font-headline text-2xl font-bold tracking-tight text-on-surface sm:text-headline-lg">
                  Política de Privacidade e Proteção de Dados
                </h1>
                <p className="font-body text-body-md leading-relaxed text-on-surface-variant">
                  Transparência total sobre como o <strong>Chamada Diária</strong> coleta, protege, isola e trata os dados das escolas, equipes pedagógicas e estudantes.
                </p>
              </div>

              <div className="flex shrink-0 flex-col gap-1 rounded-xl border border-slate-200/80 bg-surface-container-low/70 px-4 py-3 text-xs">
                <span className="font-label uppercase tracking-wider text-outline">
                  Última atualização
                </span>
                <span className="font-headline text-sm font-semibold text-on-surface">
                  Dezembro de 2026
                </span>
                <span className="inline-flex items-center gap-1 text-success">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Documento vigente
                </span>
              </div>
            </div>

            {/* 3 Pilares de Confiança */}
            <div className="mt-6 grid grid-cols-1 gap-3 border-t border-slate-200/70 pt-6 md:grid-cols-3">
              {pillars.map((pillar) => (
                <div
                  key={pillar.title}
                  className="flex items-start gap-3 rounded-xl border border-slate-200/70 bg-surface-container-low/50 p-4"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-on-primary-soft">
                    <pillar.icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="font-headline text-sm font-semibold text-on-surface">
                      {pillar.title}
                    </h2>
                    <p className="mt-0.5 font-body text-xs leading-relaxed text-on-surface-variant">
                      {pillar.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Conteúdo + Sumário Lateral */}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Sumário Sticky (Desktop) */}
            <aside className="hidden lg:col-span-4 lg:block">
              <div className="sticky top-24 space-y-4 rounded-xl border border-slate-200/80 bg-surface-container-lowest p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="flex items-center gap-2 border-b border-slate-200/70 pb-3">
                  <FileCheck2 className="h-4 w-4 text-primary-container" />
                  <p className="font-label text-xs font-semibold uppercase tracking-wider text-on-surface">
                    Índice do documento
                  </p>
                </div>
                <nav aria-label="Seções da política de privacidade" className="flex flex-col gap-1">
                  {sections.map((section) => (
                    <a
                      key={section.id}
                      href={`#${section.id}`}
                      className="rounded-lg px-2.5 py-2 font-label text-xs font-medium text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-primary-container"
                    >
                      {section.title}
                    </a>
                  ))}
                </nav>
                <div className="rounded-xl border border-primary/20 bg-primary-soft/60 p-3.5 text-xs text-on-primary-soft">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    <UserCheck className="h-4 w-4" />
                    Compromisso Escolar
                  </div>
                  <p className="leading-relaxed">
                    A instituição de ensino é a controladora dos dados acadêmicos; o Chamada Diária atua como operador tecnológico sob estrita segurança.
                  </p>
                </div>
              </div>
            </aside>

            {/* Cláusulas */}
            <section className="space-y-4 lg:col-span-8">
              {sections.map((section) => (
                <article
                  key={section.id}
                  id={section.id}
                  className="scroll-mt-24 space-y-2 rounded-xl border border-slate-200/80 bg-surface-container-lowest p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6"
                >
                  <h2 className="font-headline text-title-md text-on-surface sm:text-title-lg">
                    {section.title}
                  </h2>
                  <p className="font-body text-body-md leading-relaxed text-on-surface-variant">
                    {section.body}
                  </p>
                </article>
              ))}
            </section>
          </div>
        </div>
      </main>

      {/* Rodapé Institucional com Logo Oficial */}
      <footer className="border-t border-slate-200/80 bg-surface-container-lowest px-4 py-7 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="sm" subtitle="" />
            <span className="text-xs text-outline">· © {new Date().getFullYear()}</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link
              to="/"
              className="font-label text-xs text-on-surface-variant hover:text-primary-container"
            >
              Página Inicial
            </Link>
            <Link
              to="/register"
              className="font-label text-xs text-on-surface-variant hover:text-primary-container"
            >
              Cadastrar Escola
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

export default PrivacyPolicyPage;
