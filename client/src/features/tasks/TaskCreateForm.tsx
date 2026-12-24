import React, { useState } from 'react';
import api, { getErrorMessage } from '../../services/api';
import { useFeedback } from '../../context/FeedbackContext';
import { defaultDeadlineInput, isoToLocalInput, localInputToIso } from '../../utils/datetime';
import { DeadlineField } from './DeadlineField';
import { hintClass, inputClass, labelClass, panelClass, primaryButtonClass } from '../../components/ui';
import type { Attachment, MenteeProgress, TaskType, User } from '../../types';
import { AttachmentPicker } from '../attachments/AttachmentPicker';
import { useAttachmentDraft } from '../attachments/useAttachmentDraft';

/** Copy of an existing task: the form is pre-filled with it (the deadline is left empty) */
export interface TaskDraft {
  key: number;
  title: string;
  shortNote: string;
  type: TaskType;
  assignedToId: string;
  memberIds: string[];
  /** Materials are copied too (files are shared, not re-uploaded) */
  attachments: Attachment[];
  allowSharing: boolean;
}

interface Props {
  user: User;
  draft?: TaskDraft | null;
  /** For a mentor: list used when assigning a private task or one for chosen mentees */
  mentees: MenteeProgress[];
  onCreated: () => void;
}

/** "Who is it for?": a group task can go to the whole group or to chosen mentees */
type Audience = 'group' | 'chosen' | 'private' | 'personal';

const WEEK_OPTIONS = [2, 3, 4, 6, 8, 10, 12];

export function TaskCreateForm({ user, draft, mentees, onCreated }: Props) {
  const { success, error } = useFeedback();
  const isMentor = user.role === 'mentor';

  const [title, setTitle] = useState(draft?.title ?? '');
  const [shortNote, setShortNote] = useState(draft?.shortNote ?? '');
  const [audience, setAudience] = useState<Audience>(
    draft ? (draft.type === 'group' && draft.memberIds.length > 0 ? 'chosen' : draft.type) : isMentor ? 'group' : 'personal'
  );
  const [assignedToId, setAssignedToId] = useState(draft?.assignedToId ?? '');
  const [memberIds, setMemberIds] = useState<string[]>(draft?.memberIds ?? []);
  const [deadline, setDeadline] = useState(defaultDeadlineInput);
  const [repeat, setRepeat] = useState(false);
  const [allowSharing, setAllowSharing] = useState(draft?.allowSharing ?? true);
  const [weeks, setWeeks] = useState(4);
  const [submitting, setSubmitting] = useState(false);
  const files = useAttachmentDraft(draft?.attachments ?? []);

  const effective: Audience = isMentor ? audience : 'personal';
  const type: TaskType = effective === 'chosen' ? 'group' : effective;

  const toggleMember = (id: string) =>
    setMemberIds((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !deadline) return;
    if (effective === 'chosen' && memberIds.length === 0) {
      error('Select at least one mentee');
      return;
    }
    setSubmitting(true);
    try {
      let attachments;
      try {
        attachments = files.items.length > 0 ? await files.uploadAll() : undefined;
      } catch (err) {
        error(err instanceof Error ? err.message : 'File upload failed');
        return;
      }
      await api.post('/tasks', {
        title,
        shortNote,
        type,
        assignedToId: type === 'private' ? assignedToId : undefined,
        memberIds: effective === 'chosen' ? memberIds : undefined,
        repeatWeeks: repeat ? weeks : undefined,
        allowSharing: type === 'group' ? allowSharing : undefined,
        attachments,
        deadline: localInputToIso(deadline),
      });
      setTitle('');
      setShortNote('');
      setDeadline(defaultDeadlineInput());
      setAssignedToId('');
      setMemberIds([]);
      setRepeat(false);
      setAllowSharing(true);
      files.reset();
      success(repeat ? `${weeks}-week series created` : 'Task created');
      onCreated();
    } catch (err) {
      error(getErrorMessage(err, 'Task was not created'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className={`p-5 sm:p-6 ${panelClass}`} aria-labelledby="create-title">
      {/* On phones the heading is already on the toggle button above: do not repeat it (kept for screen readers) */}
      <h2 id="create-title" className="max-lg:sr-only text-lg font-semibold mb-4">
        {user.mentorLinkStatus === 'approved' ? 'Add a personal task' : 'New task'}
      </h2>
      {draft && <p className={`${hintClass} -mt-2 mb-4`}>Task duplicated. Check the deadline.</p>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="task-title" className={labelClass}>Title</label>
          <input id="task-title" type="text" required maxLength={200} value={title}
            onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Weekly goal review"
            className={inputClass} />
        </div>

        <div>
          <label htmlFor="task-note" className={labelClass}>Short note / link <span className="font-normal text-muted">(optional)</span></label>
          <textarea id="task-note" rows={2} maxLength={2000} value={shortNote}
            onChange={(e) => setShortNote(e.target.value)} className={inputClass} />
        </div>

        <AttachmentPicker draft={files} id="task-files" label={isMentor ? 'Materials' : 'Files'} />

        {isMentor && (
          <div>
            <label htmlFor="task-type" className={labelClass}>Who is it for?</label>
            <select id="task-type" value={audience} onChange={(e) => setAudience(e.target.value as Audience)}
              className={inputClass}>
              <option value="group">All my mentees (group)</option>
              <option value="chosen">Chosen mentees</option>
              <option value="private">One mentee only (private)</option>
              <option value="personal">Just me (personal)</option>
            </select>
          </div>
        )}

        {effective === 'chosen' && (
          <fieldset>
            <legend className={labelClass}>
              Mentees <span className="nums font-normal text-muted">({memberIds.length} selected)</span>
            </legend>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
              {mentees.map((m) => (
                <label key={m.menteeId} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-surface-2">
                  <input type="checkbox" checked={memberIds.includes(m.menteeId)} onChange={() => toggleMember(m.menteeId)}
                    className="h-4 w-4" />
                  {m.fullName}
                </label>
              ))}
              {mentees.length === 0 && <p className="px-1.5 py-1 text-sm text-accent-ink">You have no approved mentees yet.</p>}
            </div>
          </fieldset>
        )}

        {type === 'private' && (
          <div>
            <label htmlFor="task-mentee" className={labelClass}>Mentee</label>
            <select id="task-mentee" required value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}
              className={inputClass}>
              <option value="">Select a mentee</option>
              {mentees.map((m) => (
                <option key={m.menteeId} value={m.menteeId}>{m.fullName}</option>
              ))}
            </select>
            {mentees.length === 0 && <p className="mt-1.5 text-sm text-accent-ink">You have no approved mentees yet.</p>}
          </div>
        )}

        {type === 'group' && <AllowSharingField id="task-sharing" checked={allowSharing} onChange={setAllowSharing} />}

        <DeadlineField id="task-deadline" label={repeat ? 'First deadline' : 'Deadline'} value={deadline} onChange={setDeadline}
          minDate={isoToLocalInput(new Date().toISOString()).slice(0, 10)} />

        <div className="space-y-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="h-4 w-4" />
            Repeat every week
          </label>
          {repeat && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-6 text-sm">
              <label htmlFor="task-weeks" className="whitespace-nowrap text-muted">Number of weeks:</label>
              <select id="task-weeks" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}
                className="rounded-lg border border-line-strong bg-surface px-2 py-1.5 text-sm">
                {WEEK_OPTIONS.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
              <span className="whitespace-nowrap text-muted">separate tasks are created</span>
            </div>
          )}
        </div>

        <button type="submit" disabled={submitting} className={`w-full ${primaryButtonClass}`}>
          {files.busy ? 'Uploading files...' : submitting ? 'Creating...' : repeat ? `Create ${weeks} tasks` : 'Create task'}
        </button>
      </form>
    </section>
  );
}

/** Mentor: whether mentees can open their work to each other as examples on a group task */
export function AllowSharingField({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-2 text-sm font-medium">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-describedby={`${id}-hint`}
          className="mt-0.5 h-4 w-4 shrink-0" />
        Let mentees share their submissions with the group
      </label>
      <p id={`${id}-hint`} className={`${hintClass} mt-1 pl-6`}>
        If a mentee chooses to, group mates can see the work you approved as an example.
      </p>
    </div>
  );
}
