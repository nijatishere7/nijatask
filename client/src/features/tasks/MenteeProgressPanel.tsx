import { useState } from 'react';
import { CheckCircle2, RotateCcw, Send, Undo2 } from 'lucide-react';
import api from '../../services/api';
import { formatDeadline } from '../../utils/datetime';
import { textareaClass, smallPrimaryButtonClass, smallSecondaryButtonClass } from '../../components/ui';
import type { Attachment, AttachmentRef, Progress, TaskItem } from '../../types';
import { useFeedback } from '../../context/FeedbackContext';
import { useCurrentUser } from '../../context/AuthContext';
import { DRAFT_PREFIX } from '../../services/api';
import { AttachmentList } from '../attachments/AttachmentList';
import { AttachmentPicker } from '../attachments/AttachmentPicker';
import { useAttachmentDraft } from '../attachments/useAttachmentDraft';
import { LinkifiedText } from './LinkifiedText';
import { ProgressHistory } from './ProgressHistory';
import { CommentThread } from './CommentThread';
import { SharedExamples } from './SharedExamples';
import { canShare, type RunAction } from './taskMeta';

interface Props {
  task: TaskItem;
  progress: Progress;
  now: number;
  run: RunAction;
}

const box = 'text-sm rounded-lg border px-3.5 py-3 space-y-1.5';

/** Mentee view: submission of a mentor-assigned task, the mentor's feedback and history */
export function MenteeProgressPanel({ task, progress, now, run }: Props) {
  const deadlinePassed = new Date(task.deadline).getTime() < now;
  const user = useCurrentUser();
  const sharable = canShare(task, user);
  const shared = !!progress.shareWithGroup;
  const [sharing, setSharing] = useState(false);

  const submit = (submissionNote: string, attachments: AttachmentRef[], shareWithGroup: boolean) =>
    run(
      () => api.post(`/tasks/${task._id}/submit`, { submissionNote, attachments, ...(sharable ? { shareWithGroup } : {}) }),
      'Work submitted, your mentor will review it',
      'Submission failed'
    );

  const toggleShare = async (share: boolean) => {
    setSharing(true);
    await run(
      () => api.patch(`/tasks/${task._id}/share`, { share }),
      share ? 'Your work is shared with the group' : 'Sharing stopped',
      'Sharing choice was not saved'
    ).catch(() => { });
    setSharing(false);
  };

  // If the mentor disabled sharing on the task, the option stays visible so already shared work can be unshared
  const shareControl = (sharable || shared) && (
    <ShareCheckbox
      id={`share-${task._id}`}
      checked={shared}
      disabled={sharing || (!sharable && !shared)}
      onChange={toggleShare}
      hint={
        !shared
          ? null
          : progress.status === 'done'
            ? 'Your group mates can see your note and files.'
            : 'Your group mates will see it once the mentor approves.'
      }
    />
  );

  const withdraw = () =>
    run(() => api.patch(`/tasks/${task._id}/status`, { status: 'in_progress' }), 'Submission withdrawn', 'Submission was not withdrawn').catch(
      () => { }
    );

  return (
    <div className="mt-4 space-y-3">
      {progress.status === 'done' && (
        <div className={`${box} bg-success-soft border-success/40`}>
          <p className="inline-flex items-center gap-1.5 font-medium text-success-ink">
            <CheckCircle2 className="w-4 h-4" aria-hidden /> Your mentor approved your work
          </p>
          {progress.mentorFeedback && (
            <p className="whitespace-pre-wrap break-words">
              <LinkifiedText text={progress.mentorFeedback} />
            </p>
          )}
          <AttachmentList attachments={progress.attachments} label="Files you submitted" />
          {shareControl}
        </div>
      )}

      {progress.status === 'submitted' && (
        <div className={`${box} bg-accent-soft border-accent/40`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-accent-ink">
              In review{progress.submittedAt && <> · <time dateTime={progress.submittedAt}>{formatDeadline(progress.submittedAt)}</time></>}
              {progress.isLate && <LateBadge />}
            </span>
            <button type="button" onClick={withdraw} className={smallSecondaryButtonClass}>
              <Undo2 className="w-3.5 h-3.5" aria-hidden /> Withdraw
            </button>
          </div>
          {progress.submissionNote && (
            <p className="whitespace-pre-wrap break-words">
              <LinkifiedText text={progress.submissionNote} />
            </p>
          )}
          <AttachmentList attachments={progress.attachments} label="Files you submitted" />
          <p className="text-muted">Until your mentor reviews it, you can withdraw the submission and edit it.</p>
          {shareControl}
        </div>
      )}

      {progress.status === 'changes_requested' && (
        <div className={`${box} bg-accent-soft border-accent/40`}>
          <p className="inline-flex items-center gap-1.5 font-medium text-accent-ink">
            <RotateCcw className="w-4 h-4" aria-hidden /> Your mentor requested changes
          </p>
          <p className="whitespace-pre-wrap break-words">
            <LinkifiedText text={progress.mentorFeedback} />
          </p>
        </div>
      )}

      {(progress.status === 'todo' || progress.status === 'in_progress' || progress.status === 'changes_requested') && (
        <SubmitForm
          key={progress.status}
          taskId={task._id}
          initialValue={progress.submissionNote}
          initialFiles={progress.attachments ?? []}
          resubmit={progress.status === 'changes_requested'}
          lateWarning={deadlinePassed}
          sharable={sharable}
          initialShare={shared}
          onSubmit={submit}
        />
      )}

      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <ProgressHistory history={progress.history} />
        <CommentThread taskId={task._id} menteeName="" viewer="mentee" comments={progress.comments ?? []}
          seenAt={progress.menteeSeenAt} run={run} />
        {sharable && <SharedExamples taskId={task._id} />}
      </div>
    </div>
  );
}

export function LateBadge() {
  return (
    <span className="ml-2 px-1.5 py-0.5 rounded border border-danger/30 bg-danger-soft text-xs font-medium text-danger-ink">
      Late
    </span>
  );
}

interface SubmitFormProps {
  taskId: string;
  initialValue: string;
  initialFiles: Attachment[];
  resubmit: boolean;
  lateWarning: boolean;
  /** The "share with group" option is shown on group tasks */
  sharable: boolean;
  initialShare: boolean;
  onSubmit: (note: string, attachments: AttachmentRef[], shareWithGroup: boolean) => Promise<void>;
}

/** Opening a submission to group mates as an example: both in the submit form and after submitting */
function ShareCheckbox({ id, checked, disabled, hint, onChange }: { id: string; checked: boolean; disabled?: boolean; hint: string | null; onChange: (v: boolean) => void }) {
  return (
    <div className="pt-1">
      <label className={`flex items-start gap-2 font-medium ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
        <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)}
          aria-describedby={hint ? `${id}-hint` : undefined} className="mt-0.5 h-4 w-4 shrink-0" />
        Let my group mates see this work
      </label>
      {hint && <p id={`${id}-hint`} className="mt-1 pl-6 text-muted">{hint}</p>}
    </div>
  );
}

function SubmitForm({ taskId, initialValue, initialFiles, resubmit, lateWarning, sharable, initialShare, onSubmit }: SubmitFormProps) {
  const { error } = useFeedback();
  // The note is kept on this device: it survives closing the page or losing the connection (files are not kept)
  const draftKey = `${DRAFT_PREFIX}${useCurrentUser().id}_${taskId}`;
  const [restored] = useState(() => localStorage.getItem(draftKey));
  const [note, setNoteState] = useState(restored ?? initialValue);
  const setNote = (v: string) => {
    setNoteState(v);
    if (v.trim() === '' || v === initialValue) localStorage.removeItem(draftKey);
    else localStorage.setItem(draftKey, v);
  };
  const [saving, setSaving] = useState(false);
  const [share, setShare] = useState(initialShare);
  const files = useAttachmentDraft(initialFiles);
  // Keep the list short on phones: the form opens on button press (stays open if there is a draft, a withdrawn note or files)
  const [open, setOpen] = useState(restored !== null || initialValue.trim() !== '' || initialFiles.length > 0);
  const empty = note.trim() === '' && files.items.length === 0;
  const id = `submit-${taskId}`;
  const label = resubmit ? 'Resubmit' : 'Submit';

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={smallPrimaryButtonClass}>
        <Send className="w-3.5 h-3.5" aria-hidden /> {label}
      </button>
    );
  }

  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (empty) return;
        setSaving(true);
        try {
          let attachments: AttachmentRef[];
          try {
            attachments = await files.uploadAll();
          } catch (err) {
            error(err instanceof Error ? err.message : 'File upload failed');
            return;
          }
          await onSubmit(note, attachments, share);
          localStorage.removeItem(draftKey);
        } catch {
          /* the error message has already been shown */
        } finally {
          setSaving(false);
        }
      }}
    >
      <label htmlFor={id} className="block text-sm font-medium">Submission note</label>
      <textarea
        id={id}
        rows={2}
        maxLength={2000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="A link to the work (Google Docs, GitHub, etc.) or a short description"
        aria-describedby={`${id}-hint`}
        autoFocus={initialValue.trim() === '' && restored === null}
        className={textareaClass}
      />
      {restored !== null && <p className="text-sm text-muted">Your unfinished note was restored.</p>}
      <AttachmentPicker draft={files} id={`${id}-files`} label="Work files" />
      {sharable && (
        <div className="text-sm">
          <ShareCheckbox id={`${id}-share`} checked={share} onChange={setShare}
            hint="" />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${id}-hint`} className={`text-sm ${lateWarning ? 'text-danger-ink' : 'text-muted'}`}>
          {lateWarning
            ? 'The deadline has passed: the submission will be marked as late.'
            : 'After you submit, your mentor will approve your work or request changes.'}
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setOpen(false)} className={smallSecondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={saving || empty} className={smallPrimaryButtonClass}>
            <Send className="w-3.5 h-3.5" aria-hidden />
            {files.busy ? 'Uploading files...' : saving ? 'Sending...' : label}
          </button>
        </div>
      </div>
    </form>
  );
}
