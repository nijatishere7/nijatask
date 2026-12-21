import { writeFileSync } from 'node:fs';
import User from '../models/User';
import { menteesProgress } from '../services/progress';
import { runCli } from './_cli';

const USAGE = 'npm run report [-- --out report.csv]';

const HEADERS = ['Mentor', 'Mentee', 'Email', 'Total', 'Approved', 'Percent', 'In review', 'Overdue', 'Late submissions'];
const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

/** Mentee progress across all groups: a short table on screen, optionally a CSV (with a UTF-8 BOM for Excel) */
runCli(USAGE, { out: { type: 'string' } }, async (values) => {
  const mentors = await User.find({ role: 'mentor', deactivatedAt: null }).select('fullName').sort({ fullName: 1 });
  const rows: (string | number)[][] = [];
  const summary = [];

  for (const mentor of mentors) {
    const list = await menteesProgress(mentor._id);
    for (const m of list) {
      rows.push([mentor.fullName, m.fullName, m.email, m.totalTasks, m.doneTasks, m.completionRate, m.awaitingReview, m.overdueTasks, m.lateSubmissions]);
    }
    const total = list.reduce((n, m) => n + m.totalTasks, 0);
    const done = list.reduce((n, m) => n + m.doneTasks, 0);
    summary.push({
      Mentor: mentor.fullName,
      Mentees: list.length,
      'Approved %': total > 0 ? Math.round((done / total) * 100) : 0,
      'In review': list.reduce((n, m) => n + m.awaitingReview, 0),
      Overdue: list.reduce((n, m) => n + m.overdueTasks, 0),
    });
  }

  if (summary.length === 0) {
    console.log('No active mentors.');
    return;
  }
  console.table(summary);

  if (typeof values.out === 'string') {
    const csv = [HEADERS, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
    writeFileSync(values.out, `﻿${csv}\r\n`, 'utf8');
    console.log(`\n${rows.length} rows written: ${values.out}\n`);
  }
});
