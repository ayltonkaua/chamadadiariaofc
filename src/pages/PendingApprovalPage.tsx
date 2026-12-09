import React, { useState } from "react";
import { Navigate } from "react-router-dom";
import { Clock, LogOut, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";

export default function PendingApprovalPage() {
  const { user, loadingUser, refreshUserData, logout } = useAuth();
  const [checking, setChecking] = useState(false);

  if (loadingUser) return null;

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Se já foi aprovado, libera o acesso imediatamente
  if (user.role === "super_admin" || user.escolaStatus === "ativo") {
    return <Navigate to="/dashboard" replace />;
  }

  const isBloqueado = user.escolaStatus === "bloqueado";

  const handleVerificar = async () => {
    setChecking(true);
    try {
      await refreshUserData();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md border-slate-200 shadow-lg">
        <CardHeader className="text-center pb-2">
          <div
            className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl ${
              isBloqueado
                ? "bg-red-50 text-red-600"
                : "bg-amber-50 text-amber-600"
            }`}
          >
            {isBloqueado ? (
              <ShieldAlert className="h-7 w-7" />
            ) : (
              <Clock className="h-7 w-7" />
            )}
          </div>
          <CardTitle className="text-xl text-slate-900">
            {isBloqueado
              ? "Acesso temporariamente suspenso"
              : "Cadastro aguardando aprovação"}
          </CardTitle>
        </CardHeader>

        <CardContent className="text-center space-y-3 text-sm text-slate-600">
          {user.escolaNome && (
            <p className="font-semibold text-slate-800">{user.escolaNome}</p>
          )}
          {isBloqueado ? (
            <p>
              O acesso desta instituição está suspenso no momento. Entre em contato
              com o administrador do sistema para mais informações.
            </p>
          ) : (
            <p>
              Recebemos o cadastro da sua escola com sucesso! Por segurança, o
              acesso à plataforma é liberado somente após a aprovação de um
              administrador.
            </p>
          )}
          <p className="text-xs text-slate-400">Conta: {user.email}</p>
        </CardContent>

        <CardFooter className="flex flex-col sm:flex-row gap-2">
          {!isBloqueado && (
            <Button
              variant="default"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white gap-2"
              disabled={checking}
              onClick={() => void handleVerificar()}
            >
              <RefreshCw className={`h-4 w-4 ${checking ? "animate-spin" : ""}`} />
              {checking ? "Verificando..." : "Verificar aprovação"}
            </Button>
          )}
          <Button
            variant="outline"
            className="w-full gap-2"
            onClick={logout}
          >
            <LogOut className="h-4 w-4" />
            Sair
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
