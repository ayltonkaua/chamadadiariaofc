import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  ClipboardCheck,
  CloudDownload,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/layout/BrandLogo";

const Login: React.FC = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown > 0) {
      const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const user = await login(email, password);

      if (user) {
        if (user.type === "aluno") {
          navigate("/portal-aluno", { replace: true });
        } else if (user.type === "staff" && user.role) {
          navigate("/dashboard", { replace: true });
        } else {
          setError("Sua conta não está vinculada a um perfil. Contate o suporte.");
        }
      } else {
        setError("E-mail ou senha incorretos. Tente novamente.");
      }
    } catch (err: any) {
      const msg =
        err instanceof Error
          ? err.message
          : "Ocorreu um erro ao fazer login. Tente novamente.";
      if (msg.includes("Muitas tentativas")) setCooldown(60);
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-surface lg:grid-cols-12">
      {/* Painel Institucional Esquerdo (Desktop) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-on-primary lg:col-span-5 lg:flex xl:col-span-6 xl:p-14">
        {/* Camada sutil de profundidade */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 20%, rgba(255,255,255,0.28) 0%, transparent 45%), radial-gradient(circle at 85% 80%, rgba(255,255,255,0.18) 0%, transparent 40%)",
          }}
        />

        {/* Cabeçalho da Marca */}
        <div className="relative z-10">
          <BrandLogo size="lg" subtitle="Gestão de Frequência Escolar" inverted />
        </div>

        {/* Mensagem Principal + Cards de Destaque */}
        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="font-headline text-3xl font-bold leading-tight tracking-tight text-white xl:text-display-md">
            Controle de presença simples para toda a escola
          </h1>
          <p className="font-body text-base leading-relaxed text-white/85">
            Realize chamadas em segundos pelo celular, acompanhe indicadores em tempo real, integre com o SIEPE e coordene a busca ativa.
          </p>

          <div className="grid grid-cols-2 gap-3.5 pt-2">
            <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
              <Zap className="mb-2 h-5 w-5 text-white" />
              <p className="font-headline text-sm font-semibold text-white">Chamada ágil</p>
              <p className="mt-0.5 font-body text-xs text-white/75">
                Toque único por aluno, inclusive offline
              </p>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
              <CloudDownload className="mb-2 h-5 w-5 text-white" />
              <p className="font-headline text-sm font-semibold text-white">Central SIEPE</p>
              <p className="mt-0.5 font-body text-xs text-white/75">
                Frequência, boletins e histórico em PDF
              </p>
            </div>
          </div>
        </div>

        {/* Rodapé Institucional */}
        <footer className="relative z-10 flex items-center justify-between border-t border-white/15 pt-5 text-xs text-white/75">
          <span>Plataforma Chamada Diária · Multi-escolas</span>
          <Link to="/privacidade" className="font-label text-white/90 hover:underline">
            Privacidade e LGPD
          </Link>
        </footer>
      </aside>

      {/* Área de Autenticação (Direita / Mobile) */}
      <main className="flex flex-col justify-between p-5 sm:p-8 lg:col-span-7 xl:col-span-6 xl:p-12">
        {/* Topo */}
        <header className="flex items-center justify-between gap-3">
          <Link to="/" className="lg:hidden">
            <BrandLogo size="sm" subtitle="Gestão Escolar" />
          </Link>

          <Link
            to="/"
            className="hidden items-center gap-1.5 font-label text-sm text-on-surface-variant transition-colors hover:text-primary-container lg:inline-flex"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao início
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container px-3 py-1 font-label text-xs font-semibold text-on-secondary-container">
            <ShieldCheck className="h-3.5 w-3.5" />
            Acesso Escolas
          </span>
        </header>

        {/* Formulário Central */}
        <section className="mx-auto my-auto w-full max-w-[430px] py-8">
          <div className="mb-6 space-y-1.5">
            <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface sm:text-headline-lg">
              Portal das Escolas
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Entre com sua conta institucional para acessar turmas, chamadas e relatórios.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-surface-container-lowest p-6 shadow-[0_8px_24px_rgba(15,23,42,0.05)] sm:p-7">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="font-label text-label-md text-on-surface">
                  E-mail institucional
                </Label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                    aria-hidden="true"
                  />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="gestao@suaescola.com.br"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="password" className="font-label text-label-md text-on-surface">
                    Senha
                  </Label>
                  <button
                    type="button"
                    onClick={() => navigate("/forgot-password")}
                    className="font-label text-xs font-semibold text-primary-container hover:underline"
                  >
                    Esqueci minha senha
                  </button>
                </div>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                    aria-hidden="true"
                  />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Digite sua senha"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10 pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-outline transition-colors hover:bg-surface-container-low hover:text-on-surface"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-error/30 bg-error-container px-3.5 py-2.5 font-label text-xs font-medium text-on-error-container"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Button
                type="submit"
                className="h-11 w-full bg-primary-container font-label text-label-lg text-on-primary shadow-sm hover:bg-primary"
                disabled={isLoading || cooldown > 0}
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                {cooldown > 0
                  ? `Aguarde ${cooldown}s`
                  : isLoading
                    ? "Entrando..."
                    : "Entrar no Sistema"}
              </Button>
            </form>

            <div className="mt-5 border-t border-slate-200/80 pt-5">
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full font-label text-label-md"
                onClick={() => navigate("/register")}
              >
                <Building2 className="h-4 w-4" />
                Cadastrar nova escola ou conta
              </Button>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-surface-container-low/80 p-3 text-xs text-on-surface-variant">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary-container" />
              <p className="leading-relaxed">
                Acesso exclusivo para gestores, secretaria, professores e monitores. Se tiver dificuldades, procure a secretaria escolar.
              </p>
            </div>
          </div>
        </section>

        {/* Rodapé Mobile / Direita */}
        <footer className="flex items-center justify-between text-xs text-on-surface-variant lg:justify-end">
          <Link to="/" className="font-label hover:text-primary-container lg:hidden">
            ← Voltar ao início
          </Link>
          <Link to="/privacidade" className="font-label text-primary-container hover:underline">
            Política de Privacidade (LGPD)
          </Link>
        </footer>
      </main>
    </div>
  );
};

export default Login;
