import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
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

export default function ForcePasswordChangePage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, setUser } = useAuth();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const passwordStrength = getPasswordStrength(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (newPassword.length < 8) {
      setError("A nova senha deve ter no mínimo 8 caracteres.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }

    setLoading(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
        data: {
          must_change_password: false,
        },
      });

      if (updateError) throw updateError;

      if (user) {
        setUser({ ...user, mustChangePassword: false });
      }

      toast({
        title: "Senha atualizada!",
        description: "Sua nova senha foi definida com sucesso.",
      });

      navigate("/dashboard", { replace: true });
    } catch (err: any) {
      console.error("Erro ao trocar senha:", err);
      setError(err.message || "Erro ao atualizar senha.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-5">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandLogo size="md" subtitle="Segurança da Conta" />
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-surface-container-lowest p-7 sm:p-8 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-6">
          <div className="space-y-2 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h1 className="font-headline text-2xl font-bold text-on-surface">
              Defina sua Nova Senha
            </h1>
            <p className="text-sm text-on-surface-variant">
              Por segurança, substitua sua senha temporária antes de acessar o painel.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="newPassword" className="font-label text-xs font-semibold">
                Nova Senha
              </Label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-outline" />
                <Input
                  id="newPassword"
                  type={showPassword ? "text" : "password"}
                  placeholder="Mínimo 8 caracteres"
                  className="h-11 rounded-xl pl-10 pr-10"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-3 text-outline hover:text-on-surface"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {newPassword.length > 0 && (
                <div className="space-y-1 pt-1">
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((level) => (
                      <div
                        key={level}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${
                          passwordStrength.level >= level
                            ? passwordStrength.level <= 1
                              ? "bg-red-500"
                              : passwordStrength.level <= 2
                                ? "bg-amber-500"
                                : passwordStrength.level <= 3
                                  ? "bg-sky-500"
                                  : "bg-emerald-500"
                            : "bg-slate-200"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-xs font-medium text-on-surface-variant">
                    Força da senha: <strong>{passwordStrength.label}</strong>
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword" className="font-label text-xs font-semibold">
                Confirmar Senha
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
                  autoComplete="new-password"
                />
              </div>
              {confirmPassword.length > 0 && newPassword !== confirmPassword && (
                <p className="flex items-center gap-1 text-xs text-error">
                  <AlertCircle className="h-3.5 w-3.5" />
                  As senhas não coincidem
                </p>
              )}
              {confirmPassword.length > 0 && newPassword === confirmPassword && (
                <p className="flex items-center gap-1 text-xs text-success">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Senhas conferem
                </p>
              )}
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-error-container/50 p-3 text-xs sm:text-sm text-on-error-container">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={loading || newPassword.length < 8 || newPassword !== confirmPassword}
              className="h-11 w-full rounded-xl bg-primary font-label text-sm font-semibold text-on-primary hover:bg-primary/90"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Atualizando...
                </>
              ) : (
                "Confirmar Nova Senha"
              )}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

function getPasswordStrength(password: string): { level: number; label: string } {
  if (!password) return { level: 0, label: "" };
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^a-zA-Z\d]/.test(password)) score++;

  if (score <= 1) return { level: 1, label: "Fraca" };
  if (score <= 2) return { level: 2, label: "Regular" };
  if (score <= 3) return { level: 3, label: "Boa" };
  return { level: 4, label: "Forte" };
}
