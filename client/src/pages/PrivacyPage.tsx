import { DocLayout, DocSection, docListClass } from '../components/DocLayout';
import { linkClass } from '../components/ui';

const UPDATED = '21 December 2026';
const REPO_URL = 'https://github.com/nijatishere7/nijatask';

export function PrivacyPage() {
  return (
    <DocLayout title="Privacy notice" subtitle={`Last updated: ${UPDATED}`}>
      <p>
        NijaTask is a portfolio project: a mentor–mentee task and progress tracker built to show how such an app works.
        It is not a commercial service. Your data is used only to run the app: it is not sold, not used for advertising
        and not passed on for any other purpose.
      </p>

      <DocSection title="Demo accounts">
        <p>
          Demo data is shared between all visitors and is reset every 24 hours. Anyone using a demo account can see what
          others put in it, so do not enter real personal data there.
        </p>
      </DocSection>

      <DocSection title="What we store">
        <ul className={docListClass}>
          <li><b>Account:</b> full name, email, role (mentor or mentee), and which mentor's group you are in. The password is not stored in plain text, only an irreversible hash.</li>
          <li><b>Work:</b> tasks and deadlines, submission notes, mentor feedback, comments and the files you upload.</li>
          <li><b>Sharing choice:</b> whether you shared your submission with the group.</li>
          <li><b>Comment view time:</b> when you last opened the comments on each task. It is used only to show the number of new comments.</li>
          <li><b>Notifications:</b> in-app notifications are deleted automatically after 60 days.</li>
          <li><b>Push subscriptions:</b> only if you allow it, your browser's push notification endpoint is stored.</li>
        </ul>
      </DocSection>

      <DocSection title="What stays on your device">
        <p>
          The sign-in token, unfinished submission notes, mentors' saved feedback snippets and the open/closed state of
          the task sections are kept in the browser's storage (localStorage), and the app files are cached so the app
          can open offline. No advertising or tracking cookies and no analytics services are used. If an unexpected
          technical error happens in the app, only the text of the error and the page address are written to the server log.
        </p>
      </DocSection>

      <DocSection title="Who can see your data">
        <ul className={docListClass}>
          <li>Your mentor: your submissions, comments and files on the tasks they assigned. Only you see your personal tasks.</li>
          <li>Other mentees do not see your submissions, comments or files. The only exception: on a group task, if you chose to share your submission with the group (see below).</li>
          <li>The person running the platform can view the stored data when needed to operate the app or to handle a request to delete an account.</li>
        </ul>
      </DocSection>

      <DocSection title="Submissions shared with the group">
        <ul className={docListClass}>
          <li>Sharing exists only on group tasks and only by your choice: it is off by default. A mentor can turn sharing off on a task, but cannot turn it on for you.</li>
          <li><b>Who sees it:</b> group mates on that task whom your mentor has approved, and only after the mentor approves your work.</li>
          <li><b>What is visible:</b> your full name, the submission date, your latest submission note and your files. Your email, the mentor's feedback, comments, the submission history and the late flag are never shown.</li>
          <li><b>Stopping:</b> you can turn sharing off at any time from the task card and the work is hidden immediately. Files that group mates already downloaded cannot be taken back. Links to shared files work for 15 minutes.</li>
          <li>If you leave the group, switch to another mentor or your account is closed, your shared work is no longer visible to group mates.</li>
        </ul>
      </DocSection>

      <DocSection title="Service providers">
        <p>
          The app runs on these services: MongoDB Atlas (database), Render (server), Vercel (website) and Cloudinary
          (files). Push notifications are delivered through your browser's notification service (Google, Apple,
          Mozilla or Microsoft). These servers may be located outside your country.
        </p>
      </DocSection>

      <DocSection title="How long data is kept">
        <p>
          Data is kept while your account exists. When an account is deleted, your profile, tasks, submissions,
          notifications and files are deleted. Copies may remain in backups for a while.
        </p>
      </DocSection>

      <DocSection title="Your choices">
        <ul className={docListClass}>
          <li>To see the data stored about you, correct it or ask for your account to be deleted, get in touch through the <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>GitHub repository</a>.</li>
          <li>You can turn off push notifications at any time on the Profile page.</li>
        </ul>
      </DocSection>

      <DocSection title="Security">
        <p>
          All connections are encrypted with HTTPS. Files are opened only for users who are allowed to see them, through
          short-lived links. A password reset is only possible with a one-time code given by the mentor.
        </p>
      </DocSection>
    </DocLayout>
  );
}
