import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/layout/BrandLogo";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const UpdatePasswordPage: React.FC = () => {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        toast({
          title: "Link inválido ou expirado",
          description: "Por favor, solicite uma nova recuperação de senha.",
          variant: "destructive",
        });
        navigate("/forgot-password");
      }
    });
  }, [navigate, toast]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password.length < 6) {
      setError("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }

    if (password !== confirmPassword) {
      setError("As senhas digitadas não coincidem.");
      return;
    }

    setIsLoading(true);

    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password,
      });

      if (updateErr) throw updateErr;

      await supabase.auth.signOut();

      toast({
        title: "Senha atualizada!",
        description: "Sua senha foi alterada. Faça login novamente.",
      });

      navigate("/login");
    } catch (err: any) {
      setError(err.message || "Erro ao atualizar senha.");
      toast({
        title: "Erro ao atualizar",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-surface lg:grid-cols-12">
      {/* Painel Institucional Esquerdo */}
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

        <div className="relative z-10 max-w-md space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 font-label text-xs font-semibold text-white/95 backdrop-blur-sm">
            <ShieldCheck className="h-4 w-4" />
            Proteção da conta escolar
          </span>
          <h1 className="font-headline text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Crie uma nova senha forte para sua conta.
          </h1>
          <p className="text-sm leading-relaxed text-white/80">
            Após confirmar sua nova senha, sua sessão anterior será encerrada com segurança para você entrar novamente.
          </p>
        </div>

        <p className="relative z-10 text-xs text-white/65">
          © {new Date().getFullYear()} Chamada Diária · Todos os direitos reservados
        </p>
      </aside>

      {/* Formulário Direito */}
      <main className="flex flex-col justify-between px-5 py-8 sm:px-8 lg:col-span-7 lg:px-12 xl:col-span-6">
        <div className="mx-auto w-full max-w-md lg:hidden">
          <BrandLogo size="md" subtitle="Gestão Escolar" />
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-10">
          <div className="rounded-2xl border border-slate-200/80 bg-surface-container-lowest p-7 sm:p-8 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-6">
            <div className="space-y-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft">
                <Lock className="h-5 w-5" />
              </div>
              <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface">
                Definir Nova Senha
              </h2>
              <p className="text-sm text-on-surface-variant">
                Escolha uma senha segura com pelo menos 6 caracteres.
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-error-container/50 p-3 text-xs sm:text-sm text-on-error-container">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label
                  htmlFor="password"
                  className="font-label text-xs font-semibold text-on-surface"
                >
                  Nova Senha
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-outline" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Mínimo 6 caracteres"
                    className="h-11 rounded-xl pl-10 pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-3 text-outline hover:text-on-surface"
                    tabIndex={-1}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="confirmPassword"
                  className="font-label text-xs font-semibold text-on-surface"
                >
                  Confirmar Nova Senha
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-outline" />
                  <Input
                    id="confirmPassword"
                    type={showPassword ? "text" : "password"}
                    placeholder="Repita a nova senha"
                    className="h-11 rounded-xl pl-10"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                  />
                </div>
                {confirmPassword.length > 0 && password === confirmPassword && (
                  <p className="flex items-center gap-1 text-xs text-success font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Senhas conferem
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="h-11 w-full rounded-xl bg-primary font-label text-sm font-semibold text-on-primary hover:bg-primary/90"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Atualizando senha...
                  </>
                ) : (
                  "Atualizar Senha"
                )}
              </Button>
            </form>

            <div className="border-t border-slate-100 pt-4 text-center">
              <Link
                to="/login"
                className="text-xs font-semibold text-primary hover:underline"
              >
                Voltar para o Login
              </Link>
            </div>
          </div>
        </div>

        <footer className="mx-auto w-full max-w-md text-center text-xs text-on-surface-variant">
          Chamada Diária · Gestão Escolar Segura
        </footer>
      </main>
    </div>
  );
};

export default UpdatePasswordPage;
