import type { ReactNode } from 'react';
import { DocLayout, DocLink, DocSection, docListClass } from '../components/DocLayout';
import { linkClass } from '../components/ui';
import { PATHS } from '../routes/paths';

const SECTIONS = [
  { id: 'start', title: 'Start here' },
  { id: 'tasks', title: 'Your tasks' },
  { id: 'groups', title: 'Groups' },
  { id: 'files', title: 'Files and limits' },
  { id: 'notifications', title: 'Install and get notifications' },
  { id: 'account', title: 'Your account' },
] as const;

const title = (id: (typeof SECTIONS)[number]['id']) => SECTIONS.find((s) => s.id === id)!.title;

const Sub = ({ children }: { children: ReactNode }) => <h3 className="pt-1 font-semibold">{children}</h3>;

// The numbers come from server/src: config/limits.ts, app.ts, models/TaskProgress.ts, services/attachments.ts and routes/tasks.ts
export function GuidePage() {
  return (
    <DocLayout title="Guide" subtitle="How to use Nijatask">
      <p>
        Nijatask is a task list with deadlines. Use it on your own, or in a group where a mentor gives tasks, mentees hand in their work and the
        mentor reviews it.
      </p>

      <nav aria-label="Sections">
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className={linkClass}>{s.title}</a>
            </li>
          ))}
        </ul>
      </nav>

      <DocSection id="start" title={title('start')}>
        <ul className={docListClass}>
          <li><b>With an account:</b> press "Continue with Google". The first time, this makes your account.</li>
          <li><b>Just looking:</b> try the demo as a mentor or a mentee. Everyone shares these accounts and they are reset every 24 hours. Some things are off there, such as uploading files.</li>
          <li><b>Slow first load?</b> The server sleeps when nobody uses it. Waking up can take a minute.</li>
          <li><b>Google sign-in does not work inside another app?</b> Open the page in Safari or Chrome.</li>
        </ul>
      </DocSection>

      <DocSection id="tasks" title={title('tasks')}>
        <p>You do not need a group. No other user sees your personal tasks.</p>
        <ul className={docListClass}>
          <li><b>Add a task:</b> give it a title and a deadline. A note and files are optional. "Repeat every week" makes 2 to 12 separate tasks.</li>
          <li><b>Status:</b> switch between "To do", "In progress" and "Done".</li>
          <li><b>Find a task:</b> search by title, or press "Late" or "48 h" under the progress bar to see only those. Press again to see everything.</li>
          <li><b>Archive:</b> finished tasks move below the list 14 days after their deadline.</li>
        </ul>
      </DocSection>

      <DocSection id="groups" title={title('groups')}>
        <Sub>Join a group</Sub>
        <ul className={docListClass}>
          <li>Open your mentor's invite link, or enter the group code on the My group page, and send the request. The mentor sees your name and email and accepts or rejects you.</li>
          <li>You can be in one group at a time. If you leave, you lose access to its tasks at once. Your personal tasks stay.</li>
        </ul>
        <Sub>For mentors</Sub>
        <ul className={docListClass}>
          <li><b>Start a group:</b> press "Create a group" on the My group page and send people the invite link or code. Nobody gets in without your approval.</li>
          <li><b>Give a task</b> to all your mentees (people who join later get it too), chosen mentees, one mentee or just yourself.</li>
          <li><b>Review:</b> "Awaiting review" on the Tasks page shows the work that has waited longest first. Approve it or request changes.</li>
          <li><b>Save time:</b> "Duplicate" copies a task into the form. "Save as snippet" keeps feedback you write often on this device.</li>
          <li><b>Close the group:</b> deletes all its tasks, with the submissions and files, for everyone. Personal tasks stay.</li>
        </ul>
        <Sub>For mentees</Sub>
        <ul className={docListClass}>
          <li><b>Submit</b> a short note, a link or files. You can withdraw the work until your mentor has reviewed it. After the deadline you can still submit, marked "Late".</li>
          <li><b>Changes requested?</b> Read the feedback and resubmit.</li>
          <li><b>Share your work:</b> on a group task you can choose "Let my group mates see this work". They see it once your mentor has approved it, without the feedback and comments.</li>
        </ul>
        <p>Each mentee has their own comments with the mentor on a task. The last 25 comments and the last 8 steps of the history are kept.</p>
      </DocSection>

      <DocSection id="files" title={title('files')}>
        <ul className={docListClass}>
          <li><b>Files:</b> up to 5 on a task and 5 on a submission. Images (jpg, png, webp) and documents (pdf, Word, PowerPoint, Excel) up to 10 MB each, videos (mp4, webm, mov) up to 20 MB each.</li>
          <li><b>Your space:</b> 50 MB in all, and 20 uploads per hour. The Profile page shows how much you use, and can delete files you handed in to former groups.</li>
          <li><b>Larger files:</b> put them on Google Drive or a similar service and add the link to the note.</li>
          <li><b>Tasks and groups:</b> up to 500 tasks that you created, and up to 50 mentees in a group.</li>
          <li><b>Asked to wait?</b> This happens after many changes in a short time, or when the app's storage is nearly full.</li>
        </ul>
      </DocSection>

      <DocSection id="notifications" title={title('notifications')}>
        <ul className={docListClass}>
          <li><b>Install on iPhone and iPad:</b> open the site in Safari, tap Share, then "Add to Home Screen".</li>
          <li><b>Install on Android and computer:</b> in Chrome or Edge, press "Install" on the Profile page or in the browser's menu.</li>
          <li><b>Notifications:</b> the bell shows what is new, and a reminder 24 hours before a deadline if the task is still open. To get them when the app is closed, press "Turn on notifications" on the Profile page, on each device. On iPhone and iPad this needs the installed app and iOS 16.4 or later.</li>
          <li><b>Nothing arrives?</b> Check that your device's settings allow notifications for Nijatask or your browser. Signing out turns them off on that device.</li>
        </ul>
      </DocSection>

      <DocSection id="account" title={title('account')}>
        <p>On the Profile page you can:</p>
        <ul className={docListClass}>
          <li>change the name others see. The email comes from your Google account.</li>
          <li>sign out on all devices, for example after losing a phone.</li>
          <li>switch to another mentor. You leave the old group as soon as you send the request.</li>
          <li>delete your account with your tasks, submissions, comments and files. This cannot be undone. If you are a mentor, your group is closed first.</li>
        </ul>
        <p>
          What is stored and who sees it is in the <DocLink to={PATHS.privacy}>privacy notice</DocLink>, the rules are in
          the <DocLink to={PATHS.terms}>terms</DocLink>.
        </p>
      </DocSection>
    </DocLayout>
  );
}
