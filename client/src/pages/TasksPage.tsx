import { useEffect, useRef, useState } from 'react';
import api, { getErrorMessage } from '../services/api';
import { ChevronDown, Plus, RotateCw, Search, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';
import { PATHS } from '../routes/paths';
import type { TaskItem, TaskType } from '../types';
import { inputClass, linkClass, panelClass, smallSecondaryButtonClass } from '../components/ui';
import { StatsCards } from '../features/tasks/StatsCards';
import { FirstSteps } from '../features/tasks/FirstSteps';
import { TaskCard } from '../features/tasks/TaskCard';
import { TaskCreateForm, type TaskDraft } from '../features/tasks/TaskCreateForm';
import {
  BUCKET_LABEL,
  BUCKET_ORDER,
  SECTION_LABEL,
  bucketOf,
  isDueSoon,
  isSolo,
  oldestSubmission,
  typeFiltersFor,
  type Bucket,
  type FocusSection,
} from '../features/tasks/taskMeta';
import { InstallHint } from '../features/install/InstallCard';
import { useDismissed } from '../utils/useDismissed';
import { membershipOf, useNow, useTaskData } from '../features/tasks/useTaskData';

const isTaskType = (v: string | null): v is TaskType => v === 'group' || v === 'private' || v === 'personal';
const isFocusSection = (v: string | null): v is FocusSection => v === 'review' || v === 'overdue' || v === 'soon';
/** For search: ignores case and accents; the dotless i and schwa are folded via \u escapes so names containing them still match */
const fold = (s: string) =>
  s.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\u0259/g, 'e').replace(/\u0131/g, 'i');

export function TasksPage() {
  const user = useCurrentUser();
  const { tasks, menteesProgress, archivedCount, loading, failed, retry, reload } = useTaskData(user);
  const inMentorsGroup = user.mentorLinkStatus === 'approved';
  const now = useNow();

  // The selected filter is kept in the URL (?type=group), so it survives a reload or a shared link
  const [params, setParams] = useSearchParams();
  const rawFilter = params.get('type');
  const filter: 'all' | TaskType = isTaskType(rawFilter) ? rawFilter : 'all';
  // Link from the My group page: ?mentee=<id> shows only that mentee's tasks
  const menteeId = params.get('mentee');
  const mentee = menteeId ? menteesProgress.find((m) => m.menteeId === menteeId) : undefined;
  const byMentee = menteeId ? tasks.filter((t) => t.assignees?.some((a) => a.mentee._id === menteeId)) : tasks;
  const byType = filter === 'all' ? byMentee : byMentee.filter((t) => t.type === filter);
  // ?search=<text>: search by title, including the archive
  const query = params.get('search') ?? '';
  const needle = fold(query.trim());
  const matches = (t: TaskItem) => !needle || fold(t.title).includes(needle);
  const visible = byType.filter(matches);
  const setQuery = (value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set('search', value);
        else next.delete('search');
        return next;
      },
      { replace: true }
    );
  const rawSection = params.get('section');
  const section = isFocusSection(rawSection) ? rawSection : null;
  const setSection = (value: FocusSection | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set('section', value);
        else next.delete('section');
        return next;
      },
      { replace: true }
    );

  // The list arrives sorted by deadline; we split it into groups, with the oldest submission first in the review queue
  const inSection = (t: TaskItem) => !section || (section === 'soon' ? isDueSoon(t, user, now) : bucketOf(t, user, now) === section);
  const groups = BUCKET_ORDER[user.role]
    .map((bucket) => {
      const items = visible.filter((t) => bucketOf(t, user, now) === bucket && inSection(t));
      if (bucket === 'review' && user.role === 'mentor') items.sort((a, b) => oldestSubmission(a) - oldestSubmission(b));
      return { bucket, items };
    })
    .filter((g) => g.items.length > 0);

  // Sections collapse and expand; the choice is remembered on this device. Completed ones are closed by default
  const sectionsKey = `nijatask_sections_${user.id}`;
  const [openState, setOpenState] = useState<Partial<Record<Bucket, boolean>>>(() => {
    try {
      return JSON.parse(localStorage.getItem(sectionsKey) ?? '{}');
    } catch {
      return {};
    }
  });
  const saveOpen = (bucket: Bucket, open: boolean) => {
    if ((openState[bucket] ?? bucket !== 'done') === open) return;
    const next = { ...openState, [bucket]: open };
    setOpenState(next);
    localStorage.setItem(sectionsKey, JSON.stringify(next));
  };

  const { error } = useFeedback();

  // Archive: old completed tasks are loaded only when opened
  const [archive, setArchive] = useState<TaskItem[] | null>(null);
  // After joining or leaving a group the archive holds other tasks (updated during render, not in an effect)
  const membership = membershipOf(user);
  const [archiveOf, setArchiveOf] = useState(membership);
  if (archiveOf !== membership) {
    setArchiveOf(membership);
    setArchive(null);
  }
  const loadArchive = () =>
    api
      .get<TaskItem[]>('/tasks', { params: { archive: 1 } })
      .then(({ data }) => setArchive(data))
      .catch((err) => error(getErrorMessage(err, 'Archive could not be loaded')));
  const archiveVisible = (archive ?? []).filter(
    (t) => (!menteeId || t.assignees?.some((a) => a.mentee._id === menteeId)) && (filter === 'all' || t.type === filter) && matches(t)
  );
  // Number of visible results: the selected section + (if no section is selected) the archive
  const shownCount = groups.reduce((n, g) => n + g.items.length, 0) + (section ? 0 : archiveVisible.length);
  // When a search starts the archive is loaded too, so old tasks can be found
  const searchArchive = needle !== '' && archivedCount > 0 && archive === null;
  useEffect(() => {
    if (searchArchive) loadArchive();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadArchive is new on every render; it should run only when a search starts
  }, [searchArchive]);

  // Duplicating a task: the form is pre-filled, the mentor picks the deadline
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  // On phones the form is a collapsible row at the top so it does not end up below the list (always open on lg and wider)
  const [createOpen, setCreateOpen] = useState(false);
  const openForm = () => {
    setCreateOpen(true);
    requestAnimationFrame(() => {
      const el = document.getElementById('task-title') as HTMLInputElement | null;
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
    });
  };
  const duplicate = (task: TaskItem) => {
    setDraft({
      key: Date.now(),
      title: task.title,
      shortNote: task.shortNote ?? '',
      type: task.type,
      assignedToId: typeof task.assignedToId === 'object' && task.assignedToId ? task.assignedToId._id : '',
      memberIds: task.memberIds ?? [],
      attachments: task.attachments ?? [],
      allowSharing: task.allowSharing !== false,
    });
    openForm();
  };

  // Hints for a new user. The offer to install waits until they have started
  const [stepsClosed, closeSteps] = useDismissed('first-steps');
  const [installClosed, closeInstall] = useDismissed('install');
  // The closed hint takes the focused button with it: keyboard users go on from the list
  const listTitle = useRef<HTMLHeadingElement>(null);
  const closeHint = (close: () => void) => {
    close();
    listTitle.current?.focus({ preventScroll: true });
  };
  const stepsPossible = !stepsClosed && !user.isDemo && isSolo(user) && user.mentorLinkStatus !== 'pending';
  const showSteps = stepsPossible && !loading && !failed && tasks.length === 0 && archivedCount === 0;

  // Arriving from a notification: ?task=<id> refreshes the list, scrolls to the card and highlights it for a few seconds
  const focusId = params.get('task');
  const [readyId, setReadyId] = useState<string | null>(null);
  const handledRef = useRef<string | null>(null);

  useEffect(() => {
    if (!focusId) return;
    let active = true;
    reload().then(() => {
      if (active) setReadyId(focusId);
    });
    return () => {
      active = false;
    };
  }, [focusId, reload]);

  useEffect(() => {
    if (!focusId || readyId !== focusId || handledRef.current === focusId) return;
    handledRef.current = focusId;
    const el = document.getElementById(`task-${focusId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    else if (!tasks.some((t) => t._id === focusId)) error('The task is not in the list: it was deleted or is in the archive');
  }, [focusId, readyId, tasks, error]);

  useEffect(() => {
    if (!focusId) return;
    const timer = setTimeout(() => {
      handledRef.current = null;
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('task');
          return next;
        },
        { replace: true }
      );
    }, 5000);
    return () => clearTimeout(timer);
  }, [focusId, setParams]);

  const countOf = (value: 'all' | TaskType) =>
    value === 'all' ? byMentee.length : byMentee.filter((t) => t.type === value).length;

  const typeFilters = typeFiltersFor(user, [...tasks, ...(archive ?? [])], filter);

  const clearMentee = () =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('mentee');
        return next;
      },
      { replace: true }
    );

  // After a card action: the active list and (if opened) the archive are refreshed so a deleted/changed card does not go stale
  const refreshAll = async () => {
    await reload();
    if (archive !== null) await loadArchive();
  };

  const renderCard = (task: TaskItem) => (
    <TaskCard key={task._id} task={task} user={user} now={now} onChanged={refreshAll} highlighted={task._id === focusId}
      mentees={menteesProgress} onlyMenteeId={menteeId} onDuplicate={duplicate} />
  );

  return (
    <>
      <h1 className="sr-only">Tasks</h1>
      {showSteps ? (
        <FirstSteps onAddTask={openForm} onClose={() => closeHint(closeSteps)} />
      ) : stepsPossible && loading ? (
        <div className={`h-40 animate-pulse motion-reduce:animate-none ${panelClass}`} aria-hidden />
      ) : (
        <>
          {!failed && <StatsCards tasks={tasks} user={user} now={now} archivedCount={archivedCount} section={section} onSection={setSection} />}
          {!installClosed && !user.isDemo && <InstallHint onClose={() => closeHint(closeInstall)} />}
        </>
      )}

      {user.role === 'mentor' && !loading && !failed && menteesProgress.length === 0 && (
        <p className="p-3 rounded-lg border border-accent/40 bg-accent-soft text-sm text-accent-ink">
          {user.inviteCode ? 'You have no approved mentees yet. You can find your group code' : 'Closing the group did not finish. Close it again'} on
          the <Link to={PATHS.group} className={linkClass}>My group</Link> page.
        </p>
      )}

      <button type="button" aria-expanded={createOpen} aria-controls="task-create"
        onClick={() => setCreateOpen((o) => !o)}
        className={`lg:hidden w-full flex items-center gap-2 px-4 py-3 text-left text-sm font-semibold cursor-pointer hover:bg-surface-2 ${panelClass}`}>
        <Plus className={`w-4 h-4 text-primary-ink transition-transform ${createOpen ? 'rotate-45' : ''}`} aria-hidden />
        {inMentorsGroup ? 'Add a personal task' : 'New task'}
        <ChevronDown className={`ml-auto w-4 h-4 text-muted transition-transform ${createOpen ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section className="order-1 lg:order-2 lg:col-span-2 space-y-4" aria-labelledby="task-list-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 ref={listTitle} id="task-list-title" tabIndex={-1} className="text-lg font-semibold">Tasks</h2>
            {/* Equal columns on phones: same width as the search field and does not break at 320px */}
            {typeFilters.length > 0 && (
              <div className="grid grid-flow-col auto-cols-fr w-full sm:w-auto sm:flex gap-1 p-1 rounded-lg bg-surface-2 border border-line" role="group" aria-label="Filter by type">
                {typeFilters.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filter === value}
                    onClick={() =>
                      setParams(
                        (prev) => {
                          const next = new URLSearchParams(prev);
                          if (value === 'all') next.delete('type');
                          else next.set('type', value);
                          return next;
                        },
                        { replace: true }
                      )
                    }
                    className={`min-w-0 px-1 sm:px-3 py-1.5 pointer-coarse:py-2.5 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${
                      filter === value ? 'bg-raised text-primary-ink shadow-[0_1px_3px_rgb(0_0_0/0.12)]' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {label} <span className="nums font-normal">{countOf(value)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {(tasks.length > 0 || archivedCount > 0) && (
            <div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" aria-hidden />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={100}
                  placeholder="Search by title" aria-label="Search tasks by title" className={`${inputClass} pl-9`} />
              </div>
              {needle && (
                <p role="status" className="mt-1.5 text-sm text-muted">
                  <span className="nums">{shownCount}</span> {shownCount === 1 ? 'task' : 'tasks'} found
                  {archive === null && archivedCount > 0 && ' (loading archive...)'}
                </p>
              )}
            </div>
          )}

          {menteeId && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary-soft px-3.5 py-2.5 text-sm">
              <span>
                <span className="text-muted">Mentee: </span>
                <b className="text-primary-ink">{mentee?.fullName ?? 'Mentee not found'}</b>
              </span>
              <button type="button" onClick={clearMentee} className={smallSecondaryButtonClass}>
                <X className="w-3.5 h-3.5" aria-hidden /> Show all
              </button>
            </div>
          )}

          {section && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary-soft px-3.5 py-2.5 text-sm">
              <span>
                <span className="text-muted">Only: </span>
                <b className="text-primary-ink">{SECTION_LABEL[section]}</b>
              </span>
              <button type="button" onClick={() => setSection(null)} className={smallSecondaryButtonClass}>
                <X className="w-3.5 h-3.5" aria-hidden /> Show all
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-3" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className={`h-28 animate-pulse ${panelClass}`} />
              ))}
            </div>
          ) : failed ? (
            <div role="alert" className={`p-8 text-center text-sm ${panelClass}`}>
              <p className="font-semibold text-ink">Tasks could not be loaded</p>
              <p className="mt-1 text-muted">The server did not respond. Wait a moment and try again: if the server was asleep, waking up can take up to a minute.</p>
              <button type="button" onClick={retry} className={`mt-4 ${smallSecondaryButtonClass}`}>
                <RotateCw className="w-3.5 h-3.5" aria-hidden /> Try again
              </button>
            </div>
          ) : groups.length === 0 ? (
            <div className={`p-8 text-center text-sm text-muted ${panelClass}`}>
              {needle
                ? archiveVisible.length > 0 && !section
                  ? 'No matches among active tasks. Archive results are below.'
                  : 'No tasks match your search.'
                : section && visible.length > 0
                ? section === 'review'
                  ? 'No work is awaiting review.'
                  : section === 'soon'
                  ? 'No tasks are due soon.'
                  : 'No late tasks.'
                : filter === 'all'
                ? user.role === 'mentor'
                  ? 'No tasks yet. Create the first one with the "New task" form.'
                  : inMentorsGroup
                  ? 'No tasks yet. They will appear here when your mentor assigns one.'
                  : 'No tasks yet. Add your first one.'
                : 'There are no tasks of this type.'}
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map(({ bucket, items }) => {
                // While searching, in the single-section view and when arriving from a notification, the section is always open so the card is visible
                const forced = needle !== '' || section !== null || items.some((t) => t._id === focusId);
                return (
                  <details key={bucket} className="group" open={forced || (openState[bucket] ?? bucket !== 'done')}
                    onToggle={(e) => !forced && saveOpen(bucket, e.currentTarget.open)}>
                    <summary
                      className={`-mx-2 flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md px-2 py-1 pointer-coarse:py-2.5 text-sm font-semibold hover:bg-primary-soft transition-colors [&::-webkit-details-marker]:hidden ${
                        bucket === 'overdue' ? 'text-danger-ink' : bucket === 'review' ? 'text-accent-ink' : 'text-muted hover:text-ink'
                      }`}>
                      <ChevronDown className="w-4 h-4 transition-transform -rotate-90 group-open:rotate-0" aria-hidden />
                      {BUCKET_LABEL[bucket]} <span className="nums font-normal">({items.length})</span>
                    </summary>
                    <div className="mt-3 space-y-3">{items.map(renderCard)}</div>
                  </details>
                );
              })}
            </div>
          )}

          {!loading && !section && archivedCount > 0 && (
            <details key={membership} className="group" open={needle !== '' && archive !== null ? true : undefined}
              onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && archive === null && loadArchive()}>
              <summary className="-mx-2 flex w-fit cursor-pointer list-none flex-wrap items-center gap-1.5 rounded-md px-2 py-1 pointer-coarse:py-2.5 text-sm font-semibold text-muted hover:text-ink hover:bg-primary-soft transition-colors [&::-webkit-details-marker]:hidden">
                <ChevronDown className="w-4 h-4 transition-transform -rotate-90 group-open:rotate-0" aria-hidden />
                Archive <span className="nums font-normal">({archivedCount})</span>
                <span className="font-normal">· completed more than 14 days ago</span>
              </summary>
              <div className="mt-3 space-y-3" aria-busy={archive === null}>
                {archive === null ? (
                  <div className={`h-20 animate-pulse ${panelClass}`} />
                ) : archiveVisible.length === 0 ? (
                  <p className="text-sm text-muted">No archived tasks match this filter.</p>
                ) : (
                  archiveVisible.map(renderCard)
                )}
              </div>
            </details>
          )}
        </section>

        <div id="task-create" className={`${createOpen ? 'order-0' : 'hidden'} lg:block lg:order-1 lg:sticky lg:top-20`}>
          <TaskCreateForm key={draft?.key} draft={draft} user={user} mentees={menteesProgress}
            onCreated={() => {
              setDraft(null);
              setCreateOpen(false);
              reload();
            }} />
        </div>
      </div>
    </>
  );
}
