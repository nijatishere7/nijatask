import type { ReactNode } from 'react';
import { DocLayout, DocLink, DocSection, docListClass } from '../components/DocLayout';
import { linkClass } from '../components/ui';
import { PATHS } from '../routes/paths';

const SECTIONS = [
  { id: 'start', title: 'Start here' },
  { id: 'alone', title: 'Use it on your own' },
  { id: 'join', title: 'Join a group' },
  { id: 'create', title: 'Create a group' },
  { id: 'reviews', title: 'Tasks and reviews in a group' },
  { id: 'files', title: 'Files and limits' },
  { id: 'notifications', title: 'Install and get notifications' },
  { id: 'account', title: 'Your account' },
] as const;

const title = (id: (typeof SECTIONS)[number]['id']) => SECTIONS.find((s) => s.id === id)!.title;

const Sub = ({ children }: { children: ReactNode }) => <h3 className="pt-1 font-semibold">{children}</h3>;

// The numbers come from server/src: config/limits.ts, app.ts, models/TaskProgress.ts, services/attachments.ts and routes/tasks.ts
export function GuidePage() {
  return (
    <DocLayout title="Guide" subtitle="How to use Nijatask, from the first sign-in">
      <p>
        Nijatask is a task list with deadlines. You can use it on your own, or in a group where a mentor gives tasks, mentees hand in their
        work and the mentor reviews it.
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
          <li><b>With an account:</b> press "Continue with Google" on the welcome page. The first time, this makes your account. There is no separate password. If new accounts are closed or paused at the moment, the page says so.</li>
          <li><b>Just looking:</b> when the welcome page offers "Try as mentor" and "Try as mentee", you can look around without an account. Everyone shares these demo accounts and they are reset every 24 hours, so do not enter anything real. Uploading files, push notifications, joining or closing groups and account settings are off in the demo.</li>
          <li><b>If it takes long:</b> the server sleeps when nobody uses it. The first load can take a minute.</li>
          <li><b>If Google sign-in does not work inside another app</b> (for example in a chat), open the page in Safari or Chrome.</li>
        </ul>
      </DocSection>

      <DocSection id="alone" title={title('alone')}>
        <p>You do not need a group. Personal tasks are yours: no other user sees them.</p>
        <ul className={docListClass}>
          <li><b>Add a task:</b> give it a title and a deadline. A note and files are optional. On a phone, press "New task" at the top of the list to open the form.</li>
          <li><b>Deadline:</b> pick the day first ("Today", "Tomorrow", "In 1 week" or in the calendar), then the hour and minute. Times are in 24-hour format and in your local time.</li>
          <li><b>Repeat every week:</b> makes 2 to 12 separate tasks, one week apart.</li>
          <li><b>Status:</b> switch between "To do", "In progress" and "Done" on the task.</li>
          <li><b>Finding things:</b> tasks are grouped into "Late", "Today", "This week", "Later" and "Done". Press a heading to close or open it. The "Late" and "48 h" buttons under the progress bar show only those tasks, press again to see everything. Search looks through titles, also in the archive.</li>
          <li><b>Archive:</b> finished tasks move there 14 days after their deadline. It is below the list.</li>
        </ul>
      </DocSection>

      <DocSection id="join" title={title('join')}>
        <ul className={docListClass}>
          <li><b>With an invite link:</b> open it and sign in. You see whose group it is. Nothing is sent until you press "Send request".</li>
          <li><b>With a code</b> (GRP-...): enter it on the My group page. You can also paste the invite link there, or the whole message it came in.</li>
          <li><b>Waiting:</b> the mentor sees your name and email and accepts or rejects you. Until then you can use your own tasks. You can cancel the request on the My group page.</li>
          <li><b>One group at a time:</b> to move to another mentor, use "Switch to another mentor" on the Profile page. You leave the old group as soon as you send the request.</li>
          <li><b>Leaving:</b> press "Leave group" on the My group page. You lose access to the group's tasks at once. Your personal tasks stay. Files you handed in there still take up your file space: you can delete them on the Profile page.</li>
        </ul>
      </DocSection>

      <DocSection id="create" title={title('create')}>
        <p>Press "Create a group" on the My group page. You become its mentor. If you are in someone else's group, leave it first.</p>
        <ul className={docListClass}>
          <li><b>Invite people:</b> send them the invite link or the group code. "New code" makes the old code and link stop working. People who already joined are not affected.</li>
          <li><b>Accept requests:</b> they appear on the My group page under "Waiting for approval". Nobody gets in without your approval.</li>
          <li><b>Mentees:</b> the list shows who is behind first. Press a mentee to see only their tasks. The "⋯" menu removes them from the group.</li>
          <li><b>Close the group:</b> deletes all its group and private tasks, with the submissions and files. Everyone keeps their personal tasks, and you can create or join a group again.</li>
        </ul>
      </DocSection>

      <DocSection id="reviews" title={title('reviews')}>
        <Sub>For mentors</Sub>
        <ul className={docListClass}>
          <li><b>Who is it for:</b> all your mentees (people who join later get the task too), chosen mentees, one mentee (private) or just you (personal).</li>
          <li><b>Review:</b> press "Awaiting review" on the Tasks page ("Review" on a phone). The work that has waited longest is first. Approve it or request changes. If you request changes, say what needs to change.</li>
          <li><b>Feedback you write often:</b> "Save as snippet" keeps it on this device, to use again with one press.</li>
          <li><b>Same task again:</b> the "Duplicate" button on a task fills in the form for you.</li>
        </ul>
        <Sub>For mentees</Sub>
        <ul className={docListClass}>
          <li><b>Start:</b> set the task to "In progress", so your mentor knows.</li>
          <li><b>Submit:</b> press "Submit" and write a short note, add a link or attach files. The note is kept on this device until you send it. Files have to be chosen again if you close the page.</li>
          <li><b>After that:</b> you can withdraw the work until your mentor has reviewed it. If they request changes, read the feedback and resubmit. When they approve it, the task is finished.</li>
          <li><b>Late:</b> you can still submit after the deadline. The work is marked "Late".</li>
        </ul>
        <Sub>For both</Sub>
        <ul className={docListClass}>
          <li><b>Comments:</b> each mentee has their own conversation with the mentor on a task. The amber number shows new comments. The last 25 are kept.</li>
          <li><b>History:</b> shows when the work was submitted, withdrawn and reviewed, with the notes. The last 8 steps are kept.</li>
          <li><b>Shared examples:</b> on a group task, a mentee can choose "Let my group mates see this work". When the mentor has approved it, group mates with the same task see the name, note and files, but not the feedback or comments. The mentee can turn it off again. A mentor can switch sharing off for a task.</li>
        </ul>
      </DocSection>

      <DocSection id="files" title={title('files')}>
        <ul className={docListClass}>
          <li><b>Files:</b> up to 5 on a task and 5 on a submission.</li>
          <li><b>Images</b> (jpg, png, webp) and <b>documents</b> (pdf, doc, docx, ppt, pptx, xls, xlsx): up to 10 MB each.</li>
          <li><b>Videos</b> (mp4, webm, mov): up to 20 MB each.</li>
          <li><b>All your files together:</b> up to 50 MB, and up to 20 uploads per hour. Removing a file, or deleting the task it is on, frees its space. Files on approved work stay until your mentor deletes the task. An upload you cancelled can count for a day or two. The Profile page shows how much you use.</li>
          <li><b>Files from former groups:</b> when you are no longer in a group, the files you handed in there still count. "Delete files from former groups" on the Profile page removes them. The text of your submissions stays.</li>
          <li><b>Tasks:</b> up to 500 that you created, with the archive. In a weekly series each week counts.</li>
          <li><b>Groups:</b> up to 50 mentees, and up to 50 people waiting for approval.</li>
          <li><b>Many changes at once:</b> after 200 changes in 15 minutes (60 in the demo) the app asks you to wait a few minutes. After 20 wrong group codes or invite links you wait up to 15 minutes.</li>
        </ul>
        <p>For larger files, upload them to Google Drive or a similar service and put the link in the note. If the app's file storage is nearly full, uploads are paused for everyone. If its database is nearly full, new accounts, tasks, comments and submissions are paused. You can still read, review, edit and delete.</p>
      </DocSection>

      <DocSection id="notifications" title={title('notifications')}>
        <Sub>Install the app</Sub>
        <ul className={docListClass}>
          <li><b>iPhone and iPad:</b> open the site in Safari, tap Share, then "Add to Home Screen". Then open Nijatask from its new icon.</li>
          <li><b>Android and computer:</b> in Chrome or Edge, press "Install" on the Profile page, or use "Install app" or "Add to Home screen" in the browser's menu.</li>
        </ul>
        <Sub>Notifications</Sub>
        <ul className={docListClass}>
          <li>The bell at the top shows new tasks, changed deadlines, submissions, review results, comments and news about your group. If a task is still open 24 hours before its deadline, you get one reminder.</li>
          <li>To get them when the app is closed, press "Turn on notifications" on the Profile page and choose "Allow". Do this on each device.</li>
          <li>On iPhone and iPad this works only in the installed app, from iOS 16.4.</li>
          <li>Signing out turns them off on that device. If they do not arrive, check that your device's settings allow them for Nijatask or your browser.</li>
        </ul>
      </DocSection>

      <DocSection id="account" title={title('account')}>
        <p>All of this is on the Profile page.</p>
        <ul className={docListClass}>
          <li><b>Name:</b> you can change the name others see. The email comes from your Google account.</li>
          <li><b>Sign out on all devices:</b> for a lost phone or a shared computer. Unfinished submission notes can stay in the browser there. To remove them too, sign in on that device and out again, or clear the site's data in its browser.</li>
          <li><b>Files:</b> how much of your 50 MB is used, and deleting the files from former groups.</li>
          <li><b>Delete account:</b> type DELETE to confirm. Your tasks, submissions, comments and files are deleted, and this cannot be undone. If you are a mentor, your group is closed first: its tasks are deleted for everyone.</li>
        </ul>
        <p>
          What is stored and who sees it is in the <DocLink to={PATHS.privacy}>privacy notice</DocLink>, the rules are in
          the <DocLink to={PATHS.terms}>terms</DocLink>.
        </p>
      </DocSection>
    </DocLayout>
  );
}
