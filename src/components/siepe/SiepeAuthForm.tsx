import React, { useState } from "react";
import { ShieldCheck, Eye, EyeOff, Loader2, AlertCircle, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SiepeApiError } from "@/domains/siepe";

interface SiepeAuthFormProps {
  onAuthenticate: (login: string, password: string) => Promise<void>;
  loading?: boolean;
  externalError?: string | null;
}

export function SiepeAuthForm({
  onAuthenticate,
  loading = false,
  externalError,
}: SiepeAuthFormProps) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayError = error || externalError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!login.trim() || !password) {
      setError("Informe seu login (CPF/usuário) e senha do SIEPE.");
      return;
    }

    setError(null);
    try {
      await onAuthenticate(login.trim(), password);
      // Limpa a senha da memória do formulário imediatamente após autenticar
      setPassword("");
    } catch (err) {
      if (err instanceof SiepeApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Não foi possível autenticar no SIEPE.");
      }
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-lg border border-indigo-100 bg-indigo-50/70 p-3 text-xs text-indigo-900 flex gap-2.5">
        <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
        <p>
          <strong>Sessão efêmera e segura:</strong> sua senha do SIEPE nunca é
          salva no banco de dados nem no navegador. A conexão é encerrada
          automaticamente ao concluir ou fechar esta janela.
        </p>
      </div>

      {displayError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription className="text-xs">{displayError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="siepe-login">Login SIEPE (Perfil Operador / Gestão)</Label>
        <Input
          id="siepe-login"
          type="text"
          autoComplete="off"
          placeholder="Seu usuário ou CPF no SIEPE"
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          disabled={loading}
          autoFocus
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="siepe-password">Senha SIEPE</Label>
        <div className="relative">
          <Input
            id="siepe-password"
            type={showPassword ? "text" : "password"}
            autoComplete="off"
            placeholder="Sua senha do SIEPE"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={loading}
            className="pr-10"
          />
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <Button
        type="submit"
        disabled={loading || !login.trim() || !password}
        className="w-full bg-indigo-600 hover:bg-indigo-700 text-white gap-2"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Conectando ao SIEPE...
          </>
        ) : (
          <>
            <Lock className="h-4 w-4" />
            Conectar ao SIEPE
          </>
        )}
      </Button>
    </form>
  );
}
