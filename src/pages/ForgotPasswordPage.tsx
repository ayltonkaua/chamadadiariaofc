import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/layout/BrandLogo";
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + "/update-password",
      });

      if (error) throw error;

      setSent(true);
      toast({
        title: "E-mail enviado!",
        description:
          "Se houver uma conta com este e-mail, você receberá um link para redefinir sua senha.",
      });
    } catch (error: any) {
      toast({
        title: "Erro ao enviar",
        description: error.message || "Tente novamente mais tarde.",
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

        <div className="relative z-10 max-w-md space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 font-label text-xs font-semibold text-white/95 backdrop-blur-sm">
            <ShieldCheck className="h-4 w-4" />
            Recuperação segura de acesso
          </span>
          <h1 className="font-headline text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Recupere sua senha com rapidez e segurança.
          </h1>
          <p className="text-sm leading-relaxed text-white/80">
            Enviaremos um link temporário e criptografado diretamente para o e-mail vinculado à sua conta institucional na Chamada Diária.
          </p>
        </div>

        <p className="relative z-10 text-xs text-white/65">
          © {new Date().getFullYear()} Chamada Diária · Todos os direitos reservados
        </p>
      </aside>

      {/* Painel do Formulário (Direito / Mobile) */}
      <main className="flex flex-col justify-between px-5 py-8 sm:px-8 lg:col-span-7 lg:px-12 xl:col-span-6">
        <div className="mx-auto flex w-full max-w-md items-center justify-between">
          <div className="lg:hidden">
            <BrandLogo size="md" subtitle="Gestão Escolar" />
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 font-label text-xs font-semibold text-on-surface-variant hover:text-primary transition-colors ml-auto"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para o login
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-10">
          <div className="rounded-2xl border border-slate-200/80 bg-surface-container-lowest p-7 sm:p-8 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
            {sent ? (
              <div className="space-y-5 text-center py-2">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-success-container text-on-success-container">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-headline text-2xl font-bold text-on-surface">
                    Verifique seu e-mail
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Se existir uma conta vinculada a{" "}
                    <strong className="text-on-surface">{email}</strong>, você receberá um link para criar sua nova senha.
                  </p>
                </div>
                <p className="rounded-xl bg-surface-container-low p-3 text-xs text-on-surface-variant">
                  Dica: caso não encontre na caixa de entrada em 2 minutos, confira a pasta de spam ou lixo eletrônico.
                </p>
                <div className="flex flex-col gap-2.5 pt-2">
                  <Button
                    type="button"
                    onClick={() => navigate("/login")}
                    className="h-11 w-full rounded-xl bg-primary font-label text-sm font-semibold text-on-primary hover:bg-primary/90"
                  >
                    Voltar para o Login
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setSent(false)}
                    className="h-10 w-full rounded-xl font-label text-xs font-semibold text-on-surface-variant"
                  >
                    Tentar com outro e-mail
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <h2 className="font-headline text-2xl font-bold tracking-tight text-on-surface">
                    Recuperar Senha
                  </h2>
                  <p className="text-sm text-on-surface-variant">
                    Informe o e-mail cadastrado na sua escola para receber as instruções de redefinição.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="email"
                      className="font-label text-xs font-semibold text-on-surface"
                    >
                      E-mail cadastrado
                    </Label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-3.5 h-4 w-4 text-outline" />
                      <Input
                        id="email"
                        type="email"
                        placeholder="nome@escola.gov.br"
                        className="h-11 rounded-xl pl-10"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        autoComplete="email"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="h-11 w-full rounded-xl bg-primary font-label text-sm font-semibold text-on-primary hover:bg-primary/90"
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Enviando link...
                      </>
                    ) : (
                      "Enviar Link de Recuperação"
                    )}
                  </Button>
                </form>

                <div className="border-t border-slate-100 pt-4 text-center">
                  <p className="text-xs text-on-surface-variant">
                    Lembrou a senha?{" "}
                    <Link
                      to="/login"
                      className="font-semibold text-primary hover:underline"
                    >
                      Fazer login
                    </Link>
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        <footer className="mx-auto w-full max-w-md text-center text-xs text-on-surface-variant">
          <Link to="/privacidade" className="hover:text-primary hover:underline">
            Política de Privacidade
          </Link>
        </footer>
      </main>
    </div>
  );
};

export default ForgotPasswordPage;
