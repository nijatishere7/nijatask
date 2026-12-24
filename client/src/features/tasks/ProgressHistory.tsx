import { useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { formatDeadline } from '../../utils/datetime';
import { tapAreaClass } from '../../components/ui';
import type { HistoryEntry } from '../../types';
import { HISTORY_LABEL } from './taskMeta';
import { LinkifiedText } from './LinkifiedText';

const DOT: Record<HistoryEntry['action'], string> = {
  submitted: 'bg-accent',
  withdrawn: 'bg-line-strong',
  approved: 'bg-success',
  changes_requested: 'bg-accent',
};

/** Submission and review history (collapsible) */
export function ProgressHistory({ history }: { history: HistoryEntry[] }) {
  const [open, setOpen] = useState(false);
  if (history.length === 0) return null;

  return (
    <div className={open ? 'w-full' : undefined}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded text-sm text-muted hover:text-ink transition-colors ${tapAreaClass}`}
      >
        <History className="w-4 h-4" aria-hidden />
        History <span className="nums">({history.length})</span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <ol className="mt-2 space-y-2 border-l border-divider ml-2 pl-4">
          {[...history].reverse().map((h, i) => (
            <li key={`${h.at}-${i}`} className="relative text-sm">
              <span className={`absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full ring-2 ring-surface ${DOT[h.action]}`} aria-hidden />
              <span className="font-medium">{HISTORY_LABEL[h.action]}</span>
              <span className="text-muted"> · <time dateTime={h.at}>{formatDeadline(h.at)}</time></span>
              {h.note && (
                <p className="text-muted whitespace-pre-wrap break-words">
                  <LinkifiedText text={h.note} />
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
