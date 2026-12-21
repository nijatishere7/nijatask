import { useState } from 'react';
import { ChevronDown, Lightbulb, RotateCw } from 'lucide-react';
import api, { getErrorMessage } from '../../services/api';
import { formatDeadline } from '../../utils/datetime';
import { tapAreaClass } from '../../components/ui';
import type { SharedSubmission } from '../../types';
import { AttachmentList } from '../attachments/AttachmentList';
import { LinkifiedText } from './LinkifiedText';

interface Props {
  taskId: string;
}

/**
 * Work shared by group mates and approved by the mentor. Loaded on open:
 * file links are short-lived, so they are refreshed on every open.
 */
export function SharedExamples({ taskId }: Props) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SharedSubmission[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const load = async () => {
    setFailed(null);
    setItems(null);
    try {
      setItems((await api.get<SharedSubmission[]>(`/tasks/${taskId}/shared`)).data);
    } catch (err) {
      setFailed(getErrorMessage(err, 'Examples could not be loaded'));
    }
  };

  const toggle = () => {
    if (!open) load();
    setOpen((v) => !v);
  };

  return (
    <div className={open ? 'w-full' : undefined}>
      <button type="button" onClick={toggle} aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded text-sm text-muted hover:text-ink transition-colors ${tapAreaClass}`}>
        <Lightbulb className="w-4 h-4" aria-hidden />
        Shared examples{items && items.length > 0 && <span className="nums">({items.length})</span>}
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      {open && (
        <div className="mt-2 space-y-3" aria-live="polite">
          {failed ? (
            <p className="flex flex-wrap items-center gap-2 text-sm text-danger-ink">
              {failed}
              <button type="button" onClick={load} className="inline-flex items-center gap-1 font-medium underline underline-offset-2">
                <RotateCw className="w-3.5 h-3.5" aria-hidden /> Try again
              </button>
            </p>
          ) : items === null ? (
            <p className="text-sm text-muted">Loading...</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted max-w-[65ch]">
              No work has been shared with the group yet. When your group mates share their work, it appears here once the mentor approves it.
            </p>
          ) : (
            <ul className="space-y-3">
              {items.map((x) => (
                <li key={x.author.id} className="rounded-lg border border-line bg-surface-2 px-3.5 py-3 space-y-1.5 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium">{x.author.fullName}</span>
                    {x.submittedAt && (
                      <span className="text-muted">
                        · <time dateTime={x.submittedAt}>{formatDeadline(x.submittedAt)}</time>
                      </span>
                    )}
                  </div>
                  {x.submissionNote && (
                    <p className="whitespace-pre-wrap break-words">
                      <LinkifiedText text={x.submissionNote} />
                    </p>
                  )}
                  <AttachmentList attachments={x.attachments} label={`${x.author.fullName}: shared files`} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
