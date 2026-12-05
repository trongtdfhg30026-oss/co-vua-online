import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { AuthUser } from "./api";
import { fetchMe, loginUser, logoutUser, registerUser } from "./api";

export type { AuthUser };

interface AuthValue {
  user: AuthUser | null;
  loading: boolean;
  login: (
    username: string,
    password: string,
  ) => Promise<{ ok: boolean; error: string | null }>;
  register: (
    username: string,
    password: string,
    displayName: string,
  ) => Promise<{ ok: boolean; error: string | null }>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<void> => {
    const res = await fetchMe();
    setUser(res.ok && res.data ? res.data.user : null);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const res = await fetchMe();
      if (!alive) return;
      setUser(res.ok && res.data ? res.data.user : null);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await loginUser(username, password);
      if (res.ok && res.data) {
        setUser(res.data.user);
        return { ok: true, error: null as string | null };
      }
      return { ok: false, error: res.error };
    },
    [],
  );

  const register = useCallback(
    async (username: string, password: string, displayName: string) => {
      const res = await registerUser(username, password, displayName);
      if (res.ok && res.data) {
        setUser(res.data.user);
        return { ok: true, error: null as string | null };
      }
      return { ok: false, error: res.error };
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    await logoutUser();
    setUser(null);
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ user, loading, login, register, logout, refresh }),
    [user, loading, login, register, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth phải dùng bên trong AuthProvider.");
  return ctx;
}
