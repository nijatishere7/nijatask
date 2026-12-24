import { Contact } from '../components/Contact';
import { DocLayout, DocLink, DocSection, docListClass } from '../components/DocLayout';
import { linkClass } from '../components/ui';
import { PATHS } from '../routes/paths';

const UPDATED = '24 December 2026';

export function PrivacyPage() {
  return (
    <DocLayout title="Privacy notice" subtitle={`Last updated: ${UPDATED}`}>
      <p>
        NijaTask is a free task tracker, built as a portfolio project. This page says what it stores about you, who can see it and how to
        delete it. Your data is used only to run the app. It is not sold, and there are no ads and no analytics.
      </p>

      <DocSection title="Signing in with Google">
        <ul className={docListClass}>
          <li>When you sign in, Google tells the app your Google account ID, name and email. The app stores these three. It never sees your Google password.</li>
          <li>Your profile picture can be part of Google's answer. The app does not store or use it.</li>
          <li>
            The "Continue with Google" button comes from Google. It loads when the welcome page opens, before you press anything and also if you
            only want the demo. Google then sees your IP address and browser details, and may use its own cookies.
            See <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className={linkClass}>Google's privacy policy</a>.
          </li>
        </ul>
      </DocSection>

      <DocSection title="What is stored">
        <ul className={docListClass}>
          <li><b>Account:</b> your Google account ID, name and email, and when the account was made. You can change the name. The email is updated from Google when you sign in.</li>
          <li><b>Group:</b> whether you are a mentor or a mentee, whose group you are in or asked to join, and a mentor's group code.</li>
          <li><b>Work:</b> tasks and deadlines, submissions, feedback, comments, the history of each submission, and whether you shared it with your group.</li>
          <li><b>Comments you have seen:</b> when you last opened the comments on a task, to count the new ones.</li>
          <li><b>Files:</b> the files you upload, with their names and sizes. The size of each upload is also kept to count your 50 MB of file space.</li>
          <li><b>Notifications:</b> their text can hold names, task titles and the start of a comment. They are deleted after 60 days, or earlier if you have more than about 200.</li>
          <li><b>Push notifications, only if you turn them on:</b> the address and keys that your browser's push service gave to this device.</li>
        </ul>
      </DocSection>

      <DocSection title="Who can see it">
        <ul className={docListClass}>
          <li><b>Personal tasks:</b> no other user can see them.</li>
          <li><b>When you ask to join a group:</b> its mentor sees your name and email at once, before accepting you.</li>
          <li><b>When you are in the group:</b> your mentor also sees your progress, submissions, files and comments on the tasks they gave you. They do not see your personal tasks.</li>
          <li><b>If you are a mentor:</b> signed-in people who have your group code or invite link see your name. Your mentees see your name and the tasks, files, feedback and comments you give them.</li>
          <li><b>Other mentees:</b> they see nothing of your work, unless you share it (see below).</li>
          <li><b>The person running NijaTask:</b> can look at everything that is stored, to keep the app working, answer requests and stop abuse. They can also move a mentee to another mentor, who then sees the name and email without a request.</li>
        </ul>
      </DocSection>

      <DocSection title="Work you share with your group">
        <ul className={docListClass}>
          <li>Sharing is off until you turn it on, and only possible on group tasks. A mentor can switch it off for a task, but not on for you.</li>
          <li>Group mates who have the same task can see the work once your mentor has approved it.</li>
          <li>They see your name, the date and time you submitted, your latest note and your files. They have the same task, so they can tell if the work was late. They do not see your email, the feedback, the comments or the history.</li>
          <li>You can stop sharing at any time. The work also disappears for them when you leave the group. Links to the files that they opened before keep working for up to 15 minutes, and what they downloaded stays with them.</li>
        </ul>
      </DocSection>

      <DocSection title="What stays on your device">
        <p>The app keeps these in your browser's storage. It sets no cookies of its own.</p>
        <ul className={docListClass}>
          <li>Your sign-in and unfinished submission notes. Signing out on a device removes both there. If you were signed out from another device, or your session expired, unfinished notes stay in that browser until you sign in and out there or clear the site's data.</li>
          <li>A mentor's saved feedback snippets, which sections of the task list are open, and which hints you closed. These stay until you clear the site's data in your browser, also after you delete your account. Each snippet also has its own delete button.</li>
          <li>The app's own files, so that it opens without a connection.</li>
        </ul>
      </DocSection>

      <DocSection title="IP addresses and logs">
        <ul className={docListClass}>
          <li>The server counts requests by IP address, and by account when you are signed in, to stop abuse. The counts are only in its memory for a short time, not in the database.</li>
          <li>If something breaks, the error with its technical details and the page address are written to the server's log. The app does not add your name or email.</li>
          <li>The companies that host the app (see the next section) keep logs of their own, which can include your IP address. They decide what is in them and for how long.</li>
        </ul>
      </DocSection>

      <DocSection title="Services the app runs on">
        <ul className={docListClass}>
          <li><b>Google:</b> sign-in</li>
          <li><b>Vercel:</b> the website</li>
          <li><b>Render:</b> the server</li>
          <li><b>MongoDB Atlas:</b> the database</li>
          <li><b>Cloudinary:</b> uploaded files. Your browser sends them there and opens them from there directly.</li>
          <li><b>Your browser's push service</b> (Google, Apple, Mozilla or Microsoft): only if you turn on push notifications</li>
        </ul>
        <p>Their computers can be in other countries than yours.</p>
      </DocSection>

      <DocSection title="How long it is kept">
        <ul className={docListClass}>
          <li>Your data is kept while you have an account. What you delete in the app is deleted right away. Uploaded files that were never attached to a task are cleaned up after a day or two.</li>
          <li>If you leave a group or are removed from it, your work on its tasks is not deleted. Your mentor no longer sees your work on group tasks, but still sees the private tasks they gave you, with your name, email and work. It goes when the mentor deletes the task or closes the group, or when you delete your account. You can delete the files you handed in there yourself on the Profile page: then your former mentor cannot open them either, but the text stays. Notifications your mentor already got can still show your name and the start of a comment for up to 60 days.</li>
          <li>When you sign out, this device stops getting push notifications. Its address is removed from the database the next time the app tries to use it.</li>
        </ul>
      </DocSection>

      <DocSection title="Deleting your account">
        <p>You can do this yourself at the bottom of the Profile page. It cannot be undone.</p>
        <ul className={docListClass}>
          <li><b>What is deleted:</b> your account, your personal tasks, private tasks given to you, your submissions, comments and files, your notifications, notifications to others about what you did, and your push addresses.</li>
          <li><b>If you are a mentor:</b> your group is closed first. Its group and private tasks are deleted for everyone, with all submissions, comments and files. Your mentees keep their accounts and personal tasks. They are told that their mentor closed the group.</li>
          <li><b>What stays:</b> if a mentor picked you by name for a group task, that task keeps an ID number that no longer leads to anyone. What other people wrote about you in their own tasks, or downloaded, stays with them. The person running NijaTask makes backups of the database. Older copies still hold your data until they are deleted.</li>
          <li>If your account was deactivated, you cannot sign in to delete it. Get in touch instead (see below).</li>
        </ul>
      </DocSection>

      <DocSection title="Demo accounts">
        <p>
          Everyone who tries the demo uses the same accounts, so other visitors can see what you type there. The demo data is reset every 24
          hours. Do not enter real personal data.
        </p>
      </DocSection>

      <DocSection title="Security">
        <p>
          The connection to the app is encrypted (HTTPS). Files have no public address: the app hands out links only to people who may see the
          file, and each link stops working after 2 hours at most.
        </p>
      </DocSection>

      <DocSection title="Age">
        <p>NijaTask is for people who are 16 or older.</p>
      </DocSection>

      <DocSection title="Your choices and contact">
        <p>
          On the Profile page you can change your name, turn push notifications off, delete files from former groups, sign out on all devices and delete your account. To ask what is stored
          about you, get a copy of it, or have something corrected or deleted that you cannot change yourself, get in touch.
        </p>
        <Contact />
      </DocSection>

      <p className="text-muted">
        The rules for using the app are in the <DocLink to={PATHS.terms}>terms</DocLink>.
      </p>
    </DocLayout>
  );
}
