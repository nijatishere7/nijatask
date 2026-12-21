import { Link } from 'react-router-dom';
import { DocLayout, DocSection, docListClass } from '../components/DocLayout';
import { linkClass } from '../components/ui';
import { PATHS } from '../routes/paths';

const SECTIONS = [
  { id: 'install', title: 'Install on your phone' },
  { id: 'notifications', title: 'Notifications' },
  { id: 'tasks', title: 'Tasks page' },
  { id: 'mentee', title: 'For mentees' },
  { id: 'mentor', title: 'For mentors' },
  { id: 'examples', title: 'Shared examples' },
  { id: 'files', title: 'Files' },
  { id: 'password', title: 'Password' },
] as const;

const title = (id: (typeof SECTIONS)[number]['id']) => SECTIONS.find((s) => s.id === id)!.title;

export function GuidePage() {
  return (
    <DocLayout title="Guide" subtitle="A short guide to using NijaTask">
      <nav aria-label="Sections">
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className={linkClass}>{s.title}</a>
            </li>
          ))}
        </ul>
      </nav>

      <DocSection id="install" title={title('install')}>
        <p>If you add NijaTask to your phone's home screen, it opens like a regular app and can send notifications.</p>
        <ul className={docListClass}>
          <li><b>iPhone:</b> open the site in Safari → Share button → "Add to Home Screen". Then open NijaTask from the icon on your home screen.</li>
          <li><b>Android:</b> open the site in Chrome → menu at the top right → "Install app" or "Add to Home screen".</li>
        </ul>
      </DocSection>

      <DocSection id="notifications" title={title('notifications')}>
        <ul className={docListClass}>
          <li>Turn them on in the "Push notifications" section of the Profile page. When the browser asks for permission, choose "Allow".</li>
          <li><b>On iPhone</b>, notifications only work in the app added to the home screen, not in a Safari tab.</li>
          <li>You are notified about new tasks, submissions, review results and comments. When less than 24 hours remain until a deadline and the work has not been submitted, you get one reminder.</li>
          <li>Signing out stops notifications on that device. You can also turn them off any time on the Profile page.</li>
          <li>If notifications do not arrive, check that they are allowed for NijaTask (or your browser) in your phone's settings.</li>
        </ul>
      </DocSection>

      <DocSection id="tasks" title={title('tasks')}>
        <ul className={docListClass}>
          <li><b>Filters:</b> the "Late", "48 h left" and "Awaiting review" buttons (for mentees "In review") under the progress bar show only those tasks. The number beside each is the count. Press again to bring everything back.</li>
          <li><b>Sections:</b> you can collapse and expand the "Awaiting review", "Late", "Today", "This week", "Later" and "Done" headings. Your choice is remembered on this device. When you search or filter, the section you need opens by itself.</li>
          <li><b>Search:</b> searches by title, including tasks in the archive.</li>
          <li><b>Deadline:</b> press the field and pick the day first ("Today", "Tomorrow", "In 1 week" or from the calendar), then the hour and minute. Time is in 24-hour format and in your local time. Use "←" to go back to the day and "Done" to close.</li>
          <li><b>On a phone</b>, the new task form opens when you press the "New task" row at the top of the list (for mentees "Add a personal task").</li>
          <li><b>Comments:</b> the amber circle next to "Comments" is the number of comments from the other side that you have not opened yet. Opening the comments resets the counter.</li>
        </ul>
      </DocSection>

      <DocSection id="mentee" title={title('mentee')}>
        <ul className={docListClass}>
          <li><b>Registration:</b> register with your mentor's group code (GRP-...). Tasks appear after your mentor approves your request.</li>
          <li><b>Status:</b> when you start work, choose "In progress" on the "To do | In progress" switch on the card. If you change your mind, you can switch back. "In review" and "Approved" change by themselves with your submission and the mentor's decision.</li>
          <li><b>Submission:</b> press "Submit" on the task, write a link to your work or a short description, and attach files if needed.</li>
          <li><b>Review:</b> the mentor approves the work or requests changes. If changes are requested, read the feedback and resubmit.</li>
          <li>The submission note you write is kept on this device: if you close the page or lose the connection, it is restored the next time you open it. Files have to be selected again.</li>
          <li>You can still submit after the deadline, but the work is marked as "Late".</li>
        </ul>
      </DocSection>

      <DocSection id="mentor" title={title('mentor')}>
        <ul className={docListClass}>
          <li><b>Group code:</b> it is on the My group page. Mentees join with this code and you approve their requests. The "New code" button makes the old code invalid.</li>
          <li><b>Mentees:</b> on the My group page, pressing a mentee's card opens only their tasks. The "⋯" menu on the card has the password reset code and removing from the group.</li>
          <li><b>Review:</b> press "Awaiting review" on the Tasks page: only the unreviewed work remains, oldest submission first. Feedback is required when you request changes.</li>
          <li><b>Task types:</b> group (for the whole group or chosen mentees), private (for one mentee), personal (for yourself only).</li>
          <li>Completed tasks more than 14 days past their deadline move to the Archive below the list.</li>
        </ul>
      </DocSection>

      <DocSection id="examples" title={title('examples')}>
        <p>On a group task, good work can serve as an example for group mates. Sharing happens only if the mentee chooses it.</p>
        <ul className={docListClass}>
          <li><b>Mentee, sharing:</b> in the submission form choose "Let my group mates see this work". You can turn it on or off after submitting with the same option on the card. The work becomes visible only after the mentor approves it, and only your note and files: the mentor's feedback and the comments stay private.</li>
          <li><b>Mentee, viewing:</b> press "Shared examples" under the card. All work that your group mates shared and the mentor approved appears there, even if you have not submitted your own yet.</li>
          <li><b>Mentor:</b> if a mentee shared their work, the row shows a "Shared" badge. When you approve the work, it opens to the group mates.</li>
          <li><b>Turning it off:</b> if you clear "Let mentees share their submissions with the group" when creating or editing a task, sharing is closed for that task and shared work is hidden from everyone.</li>
        </ul>
      </DocSection>

      <DocSection id="files" title={title('files')}>
        <p>You can attach at most 5 files to a task or a submission.</p>
        <ul className={docListClass}>
          <li><b>Image</b> (jpg, png, webp): up to 10 MB</li>
          <li><b>Document</b> (pdf, doc, docx, ppt, pptx, xls, xlsx, zip): up to 10 MB</li>
          <li><b>Video</b> (mp4, webm, mov): up to 50 MB</li>
        </ul>
        <p>For larger files, upload them to Google Drive or a similar service and put the link in the submission note.</p>
      </DocSection>

      <DocSection id="password" title={title('password')}>
        <ul className={docListClass}>
          <li><b>Mentees:</b> if you forgot your password, ask your mentor for a reset code (RST-...) and set a new password with the "<Link to={PATHS.resetPassword} className={linkClass}>Forgot your password?</Link>" link on the sign-in page. The code works once and for 1 hour.</li>
          <li><b>Mentors:</b> if you forgot your password, contact your coordinator.</li>
          <li>You can change your password on the Profile page. Changing it signs out sessions on other devices.</li>
        </ul>
      </DocSection>

      <p className="text-muted">
        How your data is stored: <Link to={PATHS.privacy} className={linkClass}>privacy notice</Link>.
      </p>
    </DocLayout>
  );
}
