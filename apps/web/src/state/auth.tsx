import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useAppStore } from "./appStore";
import { authEnabled, supabase } from "../lib/supabase";

interface AuthState {
  enabled: boolean;
  loading: boolean;
  session: Session | null;
  signInWithEmail: (email: string) => Promise<string | null>;
  signInWithGoogle: () => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(authEnabled);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "SIGNED_OUT") {
        // Nothing from the previous user may stay in memory.
        queryClient.clear();
        useAppStore.setState({ currentTeamId: null, currentLineupId: null });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  const value = useMemo<AuthState>(
    () => ({
      enabled: authEnabled,
      loading,
      session,
      // Returns an error message, or null when the link was sent.
      signInWithEmail: async (email) => {
        const { error } = await supabase!.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: window.location.origin },
        });
        return error ? error.message : null;
      },
      signInWithGoogle: async () => {
        const { error } = await supabase!.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: window.location.origin },
        });
        return error ? error.message : null;
      },
      signOut: async () => {
        await supabase?.auth.signOut({ scope: "local" });
      },
    }),
    [loading, session]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
