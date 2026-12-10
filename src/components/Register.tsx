import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

const onboardingSteps = [
  {
    step: "1",
    title: "Cadastro da instituição",
    desc: "Informe o nome oficial da escola e o e-mail do gestor responsável.",
  },
  {
    step: "2",
    title: "Validação de segurança",
    desc: "Nossa equipe verifica e libera o ambiente isolado da sua escola.",
  },
  {
    step: "3",
    title: "Pronto para operar",
    desc: "Importe turmas, personalize o logo e inicie chamadas em segundos.",
  },
];

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(true);

  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Limpa qualquer sessão antiga ao entrar na página de registro
  useEffect(() => {
    const clearSession = async () => {
      await supabase.auth.signOut();
    };
    void clearSession();
  }, []);

  const passwordStrength =
    password.length === 0
      ? null
      : password.length < 6
        ? { label: "Muito curta (mínimo 6 caracteres)", color: "text-error", bar: "w-1/3 bg-error" }
        : password.length < 10
          ? { label: "Boa", color: "text-warning", bar: "w-2/3 bg-amber-500" }
          : { label: "Forte", color: "text-success", bar: "w-full bg-success" };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setIsLoading(true);

    try {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) throw new Error("Por favor, insira um e-mail válido.");
      if (!name.trim()) throw new Error("Informe o nome da escola.");
      if (password.length < 6) throw new Error("A senha deve ter no mínimo 6 caracteres.");
      if (!acceptedPrivacy) {
        throw new Error("Confirme a leitura da Política de Privacidade para continuar.");
      }

      const response = await register(name, email, password);

      if (!response.success) {
        throw new Error(response.error || "Erro ao criar conta.");
      }

      await new Promise((resolve) => setTimeout(resolve, 500));

      // @ts-expect-error RPC generated types are stale for registrar_escola_admin
      const { data: rpcData, error: rpcError } = await supabase.rpc("registrar_escola_admin", {
        nome_escola: name.trim(),
      });

      if (rpcError) {
        console.error("Erro RPC Detalhado:", rpcError);
        if (rpcError.code === "42501" || rpcError.code === "PGRST301") {
          throw new Error("Erro de permissão no servidor. Contate o suporte.");
        }
        throw new Error(rpcError.message || "Erro ao vincular perfil.");
      }

      if (rpcData && (rpcData as any).success === false) {
        throw new Error((rpcData as any).message || "Falha lógica ao vincular.");
      }

      setSuccess("Cadastro realizado! Sua escola foi registrada e aguarda aprovação.");

      await supabase.auth.signOut();

      toast({
        title: "Cadastro enviado!",
        description: "Sua escola foi registrada e aguarda aprovação.",
        duration: 5000,
      });

      setTimeout(() => {
        navigate("/login");
      }, 3000);
    } catch (err: any) {
      console.error("Erro no registro:", err);
      let msg = err.message;
      if (msg.includes("duplicate key") || msg.includes("User already registered")) {
        msg = "Este e-mail já está cadastrado.";
      }
      setError(msg);
      toast({
        title: "Erro no cadastro",
        description: msg,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-surface lg:grid-cols-12">
      {/* Painel Institucional Esquerdo (Desktop) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-on-primary lg:col-span-5 lg:flex xl:col-span-6 xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 20%, rgba(255,255,255,0.28) 0%, transparent 45%), radial-gradient(circle at 85% 80%, rgba(255,255,255,0.18) 0%, transparent 40%)",
          }}
        />

        <div className="relative z-10">
          <BrandLogo size="lg" subtitle="Gestão de Frequência Escolar" inverted />
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 font-label text-xs text-white/90">
            <Sparkles className="h-3.5 w-3.5" />
            Ambiente exclusivo e isolado por escola
          </div>

          <h1 className="font-headline text-3xl font-bold leading-tight tracking-tight text-white xl:text-display-md">
            Leve a gestão de frequência moderna para sua escola
          </h1>

          <p className="font-body text-base leading-relaxed text-white/85">
            Cadastre sua unidade escolar em menos de 1 minuto para habilitar chamada offline, Central SIEPE, Busca Ativa e emissão de históricos em PDF.
          </p>

          <ol className="space-y-3 pt-2">
            {onboardingSteps.map((item) => (
              <li
                key={item.step}
                className="flex items-start gap-3.5 rounded-xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/20 font-mono text-xs font-bold text-white">
                  {item.step}
                </span>
                <div>
                  <p className="font-headline text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 font-body text-xs text-white/75">{item.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <footer className="relative z-10 flex items-center justify-between border-t border-white/15 pt-5 text-xs text-white/75">
          <span>Plataforma Chamada Diária · LGPD</span>
          <Link to="/privacidade" className="font-label text-white/90 hover:underline">
            Política de Privacidade
          </Link>
        </footer>
      </aside>

      {/* Área do Formulário (Direita / Mobile) */}
      <main className="flex flex-col justify-between p-5 sm:p-8 lg:col-span-7 xl:col-span-6 xl:p-12">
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

          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 font-label text-xs font-semibold text-on-primary-soft">
            <ShieldCheck className="h-3.5 w-3.5" />
            Novo Cadastro
          </span>
        </header>

        <section className="mx-auto my-auto w-full max-w-[450px] py-6">
          <div className="mb-5 space-y-1.5">
            <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface sm:text-headline-lg">
              Cadastrar Escola
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Crie a conta administrativa inicial da sua instituição no Chamada Diária.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-surface-container-lowest p-6 shadow-[0_8px_24px_rgba(15,23,42,0.05)] sm:p-7">
            {/* Aviso de aprovação institucional */}
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary-soft/70 p-3.5 text-xs text-on-primary-soft">
              <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="leading-relaxed">
                <strong>Validação institucional:</strong> após o envio, seu cadastro passa por uma aprovação rápida para garantir a segurança dos dados escolares.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="name" className="font-label text-label-md text-on-surface">
                  Nome oficial da escola
                </Label>
                <div className="relative">
                  <Building2
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                    aria-hidden="true"
                  />
                  <Input
                    id="name"
                    placeholder="Ex.: Escola Estadual Monteiro Lobato"
                    className="pl-10"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email" className="font-label text-label-md text-on-surface">
                  E-mail institucional do gestor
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
                    placeholder="direcao@escola.edu.br"
                    className="pl-10"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="font-label text-label-md text-on-surface">
                  Criar senha de acesso
                </Label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-outline"
                    aria-hidden="true"
                  />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Mínimo 6 caracteres"
                    className="pl-10 pr-11"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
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
                {passwordStrength && (
                  <div className="space-y-1 pt-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container">
                      <div className={`h-full transition-all ${passwordStrength.bar}`} />
                    </div>
                    <p className={`font-label text-[11px] ${passwordStrength.color}`}>
                      Força da senha: {passwordStrength.label}
                    </p>
                  </div>
                )}
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs text-on-surface-variant">
                <Checkbox
                  checked={acceptedPrivacy}
                  onCheckedChange={(v) => setAcceptedPrivacy(Boolean(v))}
                  className="mt-0.5"
                />
                <span className="leading-relaxed">
                  Li e concordo com a{" "}
                  <Link
                    to="/privacidade"
                    className="font-semibold text-primary-container hover:underline"
                  >
                    Política de Privacidade (LGPD)
                  </Link>{" "}
                  da plataforma Chamada Diária.
                </span>
              </label>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-error/30 bg-error-container px-3.5 py-2.5 font-label text-xs font-medium text-on-error-container"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-success/30 bg-success-container px-3.5 py-2.5 font-label text-xs font-medium text-on-success-container"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{success}</span>
                </div>
              )}

              <Button
                type="submit"
                className="h-11 w-full bg-primary-container font-label text-label-lg text-on-primary shadow-sm hover:bg-primary"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Registrando escola...
                  </>
                ) : (
                  <>
                    <Building2 className="h-4 w-4" />
                    Cadastrar Escola
                  </>
                )}
              </Button>
            </form>

            <div className="mt-5 flex items-center justify-center border-t border-slate-200/80 pt-4 text-sm text-on-surface-variant">
              <span>Já possui uma conta?</span>
              <Link
                to="/login"
                className="ml-1.5 font-label font-semibold text-primary-container hover:underline"
              >
                Fazer Login
              </Link>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-xl bg-surface-container-low/80 p-3 text-xs text-on-surface-variant">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary-container" />
              <p className="leading-relaxed">
                Professores e membros da equipe não precisam cadastrar uma nova escola — solicite o convite ao diretor ou secretaria.
              </p>
            </div>
          </div>
        </section>

        <footer className="flex items-center justify-between text-xs text-on-surface-variant lg:justify-end">
          <Link to="/" className="font-label hover:text-primary-container lg:hidden">
            ← Voltar ao início
          </Link>
          <Link to="/privacidade" className="font-label text-primary-container hover:underline">
            Privacidade e LGPD
          </Link>
        </footer>
      </main>
    </div>
  );
}
