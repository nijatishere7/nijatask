import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../../services/api';
import { useFeedback } from '../../context/FeedbackContext';
import type { MenteeProgress, Role, TaskItem } from '../../types';

const REFRESH_MS = 60_000;

/**
 * Loads tasks and (for mentors) the mentees' progress report.
 * reload() is called after every action.
 */
export function useTaskData(role: Role) {
  const { error } = useFeedback();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [menteesProgress, setMenteesProgress] = useState<MenteeProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [archivedCount, setArchivedCount] = useState(0);
  // If the first load failed, an empty list must not look like "no tasks": the page shows the error and a retry
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const [tasksRes, progressRes] = await Promise.all([
      api.get<TaskItem[]>('/tasks'),
      role === 'mentor' ? api.get<MenteeProgress[]>('/tasks/mentees-progress') : null,
    ]);
    return {
      tasks: tasksRes.data,
      progress: progressRes?.data ?? [],
      archived: Number(tasksRes.headers['x-archived-count'] ?? 0) || 0,
    };
  }, [role]);

  const apply = useCallback((data: { tasks: TaskItem[]; progress: MenteeProgress[]; archived: number }) => {
    setTasks(data.tasks);
    setMenteesProgress(data.progress);
    setArchivedCount(data.archived);
    setFailed(false);
  }, []);

  const reload = useCallback(async () => {
    try {
      apply(await load());
    } catch (err) {
      error(getErrorMessage(err, 'Data could not be loaded'));
    }
  }, [load, apply, error]);

  const firstLoad = useCallback(() => {
    load()
      .then(apply)
      .catch((err) => {
        setFailed(true);
        error(getErrorMessage(err, 'Data could not be loaded'));
      })
      .finally(() => setLoading(false));
  }, [load, apply, error]);

  useEffect(firstLoad, [firstLoad]);

  // New submissions, comments and decisions appear without reloading the page: every minute (if the tab is visible) and when returning to the app.
  // Silent: a network error should not show a message every minute, the next attempt retries
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      // focus and visibilitychange arrive together: no second request within a short interval
      if (document.visibilityState !== 'visible' || Date.now() - last < 5000) return;
      last = Date.now();
      load().then(apply).catch(() => {});
    };
    const timer = setInterval(refresh, REFRESH_MS);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load, apply]);

  const retry = useCallback(() => {
    setLoading(true);
    firstLoad();
  }, [firstLoad]);

  return { tasks, menteesProgress, archivedCount, loading, failed, retry, reload };
}

/** Current time refreshed every minute, for "late" calculations */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
