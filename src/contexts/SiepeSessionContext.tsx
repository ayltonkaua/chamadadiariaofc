/**
 * Contexto de Sessão Efêmera SIEPE compartilhada na aba (apenas em RAM).
 *
 * - Permite que o gestor faça login 1 única vez e opere vários modais
 *   (Turmas, Boletins, Mapas, PDF, Justificativas) sem redigitar a senha.
 * - Nunca salva senha ou token em localStorage/sessionStorage.
 * - Nunca faz retry automático no login.
 * - Ao fechar a aba (beforeunload/pagehide), encerra via `fetch(..., { keepalive: true })`.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  siepeClient,
  type SiepeRole,
  type SiepeSessionState,
} from "@/domains/siepe";

interface SiepeSessionContextValue {
  session: SiepeSessionState | null;
  isConnected: boolean;
  loggingIn: boolean;
  login: (
    loginStr: string,
    password: string,
    role?: SiepeRole,
  ) => Promise<SiepeSessionState>;
  logout: () => Promise<void>;
  renewSession: () => Promise<string | null>;
  clearLocalSession: () => void;
}

const SiepeSessionContext = createContext<SiepeSessionContextValue | null>(null);

export function SiepeSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, setSession] = useState<SiepeSessionState | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const sessionRef = useRef<SiepeSessionState | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Encerra a sessão no fechamento da aba com fetch(..., { keepalive: true })
  useEffect(() => {
    const handleUnload = () => {
      const current = sessionRef.current;
      if (current?.token) {
        siepeClient.logoutKeepalive(current.token, current.supabaseAccessToken);
        sessionRef.current = null;
      }
    };

    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
    };
  }, []);

  // Expira automaticamente em memória ao atingir expiresAt
  useEffect(() => {
    if (!session?.expiresAt) return;
    const msLeft = session.expiresAt - Date.now();
    if (msLeft <= 0) {
      sessionRef.current = null;
      setSession(null);
      return;
    }
    const timer = setTimeout(() => {
      sessionRef.current = null;
      setSession(null);
    }, msLeft);
    return () => clearTimeout(timer);
  }, [session?.expiresAt]);

  const login = useCallback(
    async (
      loginStr: string,
      password: string,
      role: SiepeRole = "operador",
    ): Promise<SiepeSessionState> => {
      setLoggingIn(true);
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

        sessionRef.current = nextSession;
        setSession(nextSession);
        return nextSession;
      } finally {
        setLoggingIn(false);
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    const current = sessionRef.current;
    sessionRef.current = null;
    setSession(null);
    if (current?.token) {
      await siepeClient.logout(current.token);
    }
  }, []);

  const renewSession = useCallback(async (): Promise<string | null> => {
    const current = sessionRef.current;
    if (!current?.token) return null;
    try {
      const res = await siepeClient.renewSession(current.token);
      const nextExpiresAt =
        res?.expires_in && res.expires_in > 0
          ? Date.now() + res.expires_in * 1000
          : Date.now() + 10 * 60 * 1000;
      const updated: SiepeSessionState = {
        ...current,
        expiresAt: nextExpiresAt,
      };
      sessionRef.current = updated;
      setSession(updated);
      return updated.token;
    } catch {
      return current.token;
    }
  }, []);

  const clearLocalSession = useCallback(() => {
    sessionRef.current = null;
    setSession(null);
  }, []);

  const value = useMemo<SiepeSessionContextValue>(
    () => ({
      session,
      isConnected: !!session?.token && Date.now() < session.expiresAt,
      loggingIn,
      login,
      logout,
      renewSession,
      clearLocalSession,
    }),
    [session, loggingIn, login, logout, renewSession, clearLocalSession],
  );

  return (
    <SiepeSessionContext.Provider value={value}>
      {children}
    </SiepeSessionContext.Provider>
  );
}

export function useSiepeSessionContext() {
  return useContext(SiepeSessionContext);
}
