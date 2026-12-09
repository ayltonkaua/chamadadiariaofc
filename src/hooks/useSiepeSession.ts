/**
 * Hook de sessão efêmera do SIEPE (apenas em RAM).
 *
 * - Usa o SiepeSessionProvider compartilhado na aba quando disponível
 *   (evita redigitar senha a cada modal durante a sessão de trabalho).
 * - Nunca salva senha ou token em localStorage/sessionStorage.
 * - Não realiza retry automático no login.
 * - No fechamento da aba (beforeunload/pagehide), encerra a sessão
 *   via `fetch(..., { keepalive: true })`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  siepeClient,
  type SiepeRole,
  type SiepeSessionState,
} from "@/domains/siepe";
import { useSiepeSessionContext } from "@/contexts/SiepeSessionContext";

export function useSiepeSession(role: SiepeRole = "operador") {
  const shared = useSiepeSessionContext();

  const [localSession, setLocalSession] = useState<SiepeSessionState | null>(null);
  const [localLoggingIn, setLocalLoggingIn] = useState(false);
  const localRef = useRef<SiepeSessionState | null>(null);

  useEffect(() => {
    localRef.current = localSession;
  }, [localSession]);

  useEffect(() => {
    if (shared) return;
    const handleUnload = () => {
      const current = localRef.current;
      if (current?.token) {
        siepeClient.logoutKeepalive(current.token, current.supabaseAccessToken);
        localRef.current = null;
      }
    };
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
    };
  }, [shared]);

  const localLogin = useCallback(
    async (loginStr: string, password: string): Promise<SiepeSessionState> => {
      setLocalLoggingIn(true);
      try {
        const [{ data: supaSessionData }, res] = await Promise.all([
          supabase.auth.getSession(),
          siepeClient.login({ login: loginStr, password, role }),
        ]);

        const nextSession: SiepeSessionState = {
          token: res.access_token,
          expiresAt: Date.now() + res.expires_in * 1000,
          roleLabel: res.user.role_label,
          supabaseAccessToken: supaSessionData.session?.access_token,
        };

        localRef.current = nextSession;
        setLocalSession(nextSession);
        return nextSession;
      } finally {
        setLocalLoggingIn(false);
      }
    },
    [role],
  );

  const localLogout = useCallback(async () => {
    const current = localRef.current;
    localRef.current = null;
    setLocalSession(null);
    if (current?.token) {
      await siepeClient.logout(current.token);
    }
  }, []);

  const localClear = useCallback(() => {
    localRef.current = null;
    setLocalSession(null);
  }, []);

  if (shared) {
    return {
      session: shared.session,
      isConnected: shared.isConnected,
      loggingIn: shared.loggingIn,
      login: (loginStr: string, password: string) =>
        shared.login(loginStr, password, role),
      logout: shared.logout,
      renewSession: shared.renewSession,
      clearLocalSession: shared.clearLocalSession,
      isSharedSession: true,
    };
  }

  return {
    session: localSession,
    isConnected: !!localSession?.token,
    loggingIn: localLoggingIn,
    login: localLogin,
    logout: localLogout,
    renewSession: async () => localRef.current?.token || null,
    clearLocalSession: localClear,
    isSharedSession: false,
  };
}
