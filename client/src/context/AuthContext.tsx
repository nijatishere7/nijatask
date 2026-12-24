import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import api, { DRAFT_PREFIX, TOKEN_KEY, UNAUTHORIZED_EVENT } from '../services/api';
import { dropPushOnSignOut } from '../services/push';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null;
  /** The stored token is checked while the page opens */
  loading: boolean;
  /** Lets the login page show a notice if the session ended during use */
  sessionExpired: boolean;
  /** The server was unreachable at startup (no internet): the token is kept and the login page is not shown */
  offline: boolean;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
  /** Deletes the account on the server, then signs out; throws if the server did not delete it */
  deleteAccount: () => Promise<void>;
  /** Lets the login page say that the account was deleted */
  accountDeleted: boolean;
  /** Updates the signed-in user; ignored after they have signed out */
  setUser: (user: User) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [loading, setLoading] = useState(() => !!localStorage.getItem(TOKEN_KEY));
  const [sessionExpired, setSessionExpired] = useState(false);
  const [offline, setOffline] = useState(false);
  const [accountDeleted, setAccountDeleted] = useState(false);
  // The server ends every session first: a request refused meanwhile is not an expired session
  const deleting = useRef(false);
  // Counts sign-ins, sign-outs and changes by the user: a refresh() asked for before one of them brings outdated data
  const changes = useRef(0);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    api
      .get<User>('/auth/me')
      .then(({ data }) => setUserState(data))
      // On 401 the api.ts interceptor removes the token; on a network error it is kept so a reload is enough
      .catch((err) => setOffline(!err?.response))
      .finally(() => setLoading(false));
  }, []);

  // When the token expires or becomes invalid (announced by the api.ts interceptor)
  useEffect(() => {
    const onUnauthorized = () => {
      if (deleting.current) return;
      changes.current++;
      setUserState((prev) => {
        if (prev) setSessionExpired(true);
        return null;
      });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const signIn = useCallback((token: string, u: User) => {
    localStorage.setItem(TOKEN_KEY, token);
    setSessionExpired(false);
    setAccountDeleted(false);
    changes.current++;
    setUserState(u);
  }, []);

  const signOut = useCallback(() => {
    dropPushOnSignOut();
    localStorage.removeItem(TOKEN_KEY);
    // So the next user on a shared device does not see drafts
    Object.keys(localStorage).filter((k) => k.startsWith(DRAFT_PREFIX)).forEach((k) => localStorage.removeItem(k));
    setSessionExpired(false);
    setAccountDeleted(false);
    changes.current++;
    setUserState(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    deleting.current = true;
    try {
      // Deleting files can take longer than an ordinary request
      await api.delete('/auth/me', { data: { confirm: 'DELETE' }, timeout: 60_000 });
    } catch (err) {
      deleting.current = false;
      if (!localStorage.getItem(TOKEN_KEY)) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      throw err;
    }
    deleting.current = false;
    signOut();
    setAccountDeleted(true);
  }, [signOut]);

  const setUser = useCallback((u: User) => {
    changes.current++;
    // The answer to a request can arrive after sign-out: it must not bring the user back
    setUserState((prev) => (prev?.id === u.id ? u : prev));
  }, []);

  const refresh = useCallback(async () => {
    const before = changes.current;
    const { data } = await api.get<User>('/auth/me');
    if (changes.current === before) setUserState(data);
  }, []);

  const value = useMemo(
    () => ({ user, loading, sessionExpired, offline, signIn, signOut, deleteAccount, accountDeleted, setUser, refresh }),
    [user, loading, sessionExpired, offline, signIn, signOut, deleteAccount, accountDeleted, setUser, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Only on pages with a signed-in user (inside the protected routes) */
// eslint-disable-next-line react-refresh/only-export-components
export function useCurrentUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error('User not found');
  return user;
}
