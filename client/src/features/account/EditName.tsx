import { useState, type FormEvent } from 'react';
import api, { getErrorMessage } from '../../services/api';
import { useAuth, useCurrentUser } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { inputClass, labelClass, secondaryButtonClass } from '../../components/ui';
import type { User } from '../../types';

/** Profile: the name others see. The parent remounts it (by key) when the name changes. */
export function EditName() {
  const user = useCurrentUser();
  const { setUser } = useAuth();
  const { success, error } = useFeedback();
  const [name, setName] = useState(user.fullName);
  const [busy, setBusy] = useState(false);
  const unchanged = !name.trim() || name.trim() === user.fullName;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (unchanged) return;
    setBusy(true);
    try {
      const { data } = await api.patch<User>('/auth/me', { fullName: name });
      setUser(data);
      success('Name saved');
    } catch (err) {
      error(getErrorMessage(err, 'Could not save the name'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-3">
      <div className="flex-1 min-w-48">
        <label htmlFor="full-name" className={labelClass}>Full name</label>
        <input id="full-name" type="text" required maxLength={80} autoComplete="name"
          value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </div>
      <button type="submit" disabled={busy || unchanged} className={`max-sm:w-full ${secondaryButtonClass}`}>
        {busy ? 'Please wait...' : 'Save name'}
      </button>
    </form>
  );
}
