import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { getSupabase, isSupabaseConfigured } from '../api/supabase';

interface AuthState {
  session: Session | null;
  /** True mientras se recupera la sesión guardada en el dispositivo. */
  loading: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, loading: false });

export function useAuth(): AuthState {
  return useContext(AuthContext);
}

/**
 * Mantiene la sesión disponible para toda la app. Sirve para decidir qué mostrar;
 * quien realmente autoriza cada operación es el servidor.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = getSupabase();
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSession(data.session);
      })
      .catch(() => {
        // Una sesión guardada que no se puede leer equivale a no tener sesión.
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      if (active) setSession(next);
    });

    // El token solo se renueva mientras la app está en primer plano.
    const syncRefresh = (state: string | null | undefined) => {
      if (state === 'active') supabase.auth.startAutoRefresh();
      else supabase.auth.stopAutoRefresh();
    };
    syncRefresh(AppState.currentState);
    const appState = AppState.addEventListener('change', syncRefresh);

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      appState.remove();
      supabase.auth.stopAutoRefresh();
    };
  }, []);

  const value = useMemo(() => ({ session, loading }), [session, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
