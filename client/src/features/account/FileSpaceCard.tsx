import { useEffect, useState } from 'react';
import api, { getErrorMessage } from '../../services/api';
import { formatMb } from '../../services/uploads';
import { useCurrentUser } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { hintClass, panelClass, secondaryButtonClass } from '../../components/ui';
import type { FileSpace } from '../../types';

/** Profile: how much file space is used, and deleting the files on tasks of groups the user has left */
export function FileSpaceCard() {
  const { mentorId, mentorLinkStatus } = useCurrentUser();
  const { success, error, confirm } = useFeedback();
  const [space, setSpace] = useState<FileSpace | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);

  // Again when the group changes: its files become former ones, or stop being so
  useEffect(() => {
    let alive = true;
    api
      .get<FileSpace>('/uploads/space')
      .then(({ data }) => {
        if (!alive) return;
        setSpace(data);
        setFailed(false);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [mentorId, mentorLinkStatus, reload]);

  const removeFormer = async () => {
    const ok = await confirm({
      title: 'Delete files from former groups?',
      message:
        'This deletes the files you handed in on tasks of groups you are no longer in, also for a mentor who can still see them. The text of your submissions stays. This cannot be undone.',
      confirmText: 'Delete files',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      // Deleting files can take longer than an ordinary request
      const { data } = await api.delete<FileSpace>('/uploads/former', { timeout: 60_000 });
      setSpace(data);
      success('Files deleted');
    } catch (err) {
      error(getErrorMessage(err, 'Could not delete the files'));
      // Some may be gone already
      setReload((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`p-5 sm:p-6 ${panelClass}`}>
      <h2 className="text-lg font-semibold">Files</h2>
      <p className={`${hintClass} nums mt-1`}>
        {space ? `${formatMb(space.usedBytes)} of ${formatMb(space.limitBytes)} used` : failed ? 'Could not load your file space.' : 'Loading...'}
      </p>
      {!!space?.formerFiles && (
        <>
          <p className="nums mt-3 text-sm">
            {formatMb(space.formerBytes)} of it is on tasks of groups you are no longer in. You don't see that work any more, but its files still take up space.
          </p>
          <button type="button" disabled={busy} onClick={removeFormer} className={`mt-4 max-sm:w-full ${secondaryButtonClass}`}>
            {busy ? 'Deleting...' : 'Delete files from former groups'}
          </button>
        </>
      )}
    </section>
  );
}
