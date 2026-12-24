import { useState } from 'react';
import type { AxiosResponse } from 'axios';
import { getErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import type { User } from '../../types';

/** Creating, joining, leaving or closing a group: the server answers with the changed user. run() returns whether it worked. */
export function useGroupAction() {
  const { setUser, refresh } = useAuth();
  const { success, error } = useFeedback();
  const [busy, setBusy] = useState(false);

  const run = async (request: () => Promise<AxiosResponse<User>>, okMessage: string): Promise<boolean> => {
    setBusy(true);
    try {
      const { data } = await request();
      setUser(data);
      success(okMessage);
      return true;
    } catch (err) {
      error(getErrorMessage(err));
      // The mentor may have changed something meanwhile, or the connection broke half-way: show how things are now
      refresh().catch(() => {});
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { busy, run };
}
