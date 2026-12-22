import { useEffect, useState } from 'react';
import api from '../../services/api';
import type { AuthOptions } from '../../types';

export const AUTH_TIMEOUT_MS = 90_000;

/** What the sign-in page can offer. `failed` means the server did not answer after several tries. */
export function useAuthOptions(): { options: AuthOptions | null; failed: boolean } {
  const [options, setOptions] = useState<AuthOptions | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    // A sleeping free-tier server needs up to ~1 minute: long timeout, and retry before giving up
    const check = async () => {
      for (let attempt = 0; attempt < 3 && alive; attempt++) {
        try {
          const { data } = await api.get<AuthOptions>('/auth/options', { timeout: AUTH_TIMEOUT_MS });
          if (alive) setOptions(data);
          return;
        } catch {
          if (attempt < 2) await new Promise((r) => setTimeout(r, 2000));
        }
      }
      if (alive) setFailed(true);
    };
    void check();
    return () => {
      alive = false;
    };
  }, []);

  return { options, failed };
}
