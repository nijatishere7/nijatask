import { useState } from 'react';
import { ChevronDown, MessageSquare, Send } from 'lucide-react';
import api from '../../services/api';
import { formatDeadline } from '../../utils/datetime';
import { inputClass, smallPrimaryButtonClass, tapAreaClass } from '../../components/ui';
import type { Comment } from '../../types';
import { LinkifiedText } from './LinkifiedText';
import { countUnread, type RunAction } from './taskMeta';

interface Props {
  taskId: string;
  /** Which mentee's work the mentor is commenting on; not needed for a mentee */
  menteeId?: string;
  menteeName: string;
  viewer: 'mentor' | 'mentee';
  comments: Comment[];
  /** When this user last saw the comments (from the server) */
  seenAt?: string | null;
  run: RunAction;
}

/** Mentor–mentee conversation on a task (collapsible) */
export function CommentThread({ taskId, menteeId, menteeName, viewer, comments, seenAt, run }: Props) {
  const [open, setOpen] = useState(false);
  // The counter resets immediately on open; we do not wait for the server
  const [seenLocal, setSeenLocal] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const id = `comment-${taskId}-${menteeId ?? 'me'}`;

  const author = (c: Comment) =>
    c.fromMentee ? (viewer === 'mentee' ? 'You' : menteeName) : viewer === 'mentor' ? 'You' : 'Mentor';

  // New comment: written by the other side after the last view
  const unread = countUnread(comments, viewer, seenAt, seenLocal);

  const toggle = () => {
    // Counts as read when opened (and when closed, if a new comment arrived while open)
    if (unread > 0) {
      setSeenLocal(comments[comments.length - 1].at);
      api.post(`/tasks/${taskId}/comments/seen`, { menteeId }).catch(() => {});
    }
    setOpen((v) => !v);
  };

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      await run(() => api.post(`/tasks/${taskId}/comments`, { text, menteeId }), null, 'Comment was not sent');
      setText('');
    } catch {
      /* the error message has already been shown */
    } finally {
      setSending(false);
    }
  };

  return (
    // Takes its own row when open so the text field spans the card
    <div className={open ? 'w-full' : undefined}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={id}
        className={`relative inline-flex items-center gap-1.5 rounded text-sm transition-colors ${tapAreaClass} ${
          unread > 0 && !open ? 'pr-5 text-ink font-medium' : 'text-muted hover:text-ink'
        }`}>
        <MessageSquare className="w-4 h-4" aria-hidden />
        Comments <span className="nums">({comments.length})</span>
        {unread > 0 && !open && (
          <span className="nums absolute -top-2 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-accent text-on-accent text-[11px] font-semibold leading-4 text-center ring-2 ring-surface">
            {unread > 9 ? '9+' : unread}
            <span className="sr-only"> new comment</span>
          </span>
        )}
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div id={id} className="mt-2 space-y-2">
          {comments.length > 0 && (
            <ul className="space-y-2">
              {comments.map((c, i) => (
                <li key={`${c.at}-${i}`} className="text-sm rounded-lg bg-surface-2 px-3 py-2">
                  <span className="font-medium">{author(c)}</span>
                  <span className="text-muted"> · <time dateTime={c.at}>{formatDeadline(c.at)}</time></span>
                  <p className="whitespace-pre-wrap break-words"><LinkifiedText text={c.text} /></p>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <label htmlFor={`${id}-input`} className="sr-only">Write a comment</label>
            <textarea id={`${id}-input`} rows={1} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={viewer === 'mentee' ? 'Write your comment' : 'Add your comment'} className={`${inputClass} field-sizing-content`} />
            <button type="submit" disabled={sending || !text.trim()} className={`h-[42px] pointer-coarse:h-11 shrink-0 ${smallPrimaryButtonClass}`} aria-label="Send comment">
              <Send className="w-3.5 h-3.5" aria-hidden />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
