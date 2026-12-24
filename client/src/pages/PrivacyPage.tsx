import { Contact } from '../components/Contact';
import { DocLayout, DocLink, DocSection, docListClass } from '../components/DocLayout';
import { linkClass } from '../components/ui';
import { PATHS } from '../routes/paths';

const UPDATED = '25 December 2026';

export function PrivacyPage() {
  return (
    <DocLayout title="Privacy notice" subtitle={`Last updated: ${UPDATED}`}>
      <p>
        Nijatask is a free task tracker, built as a portfolio project. Your data is used only to run the app. It is not sold, and there are no
        ads and no analytics.
      </p>

      <DocSection title="What is stored">
        <ul className={docListClass}>
          <li><b>Account:</b> your Google account ID, name and email, and when the account was made. The app never sees your Google password and does not store your picture.</li>
          <li><b>Your work:</b> your group, tasks, submissions and their history, feedback, comments and files, and when you last opened the comments on a task.</li>
          <li><b>Notifications:</b> deleted after 60 days at most. If you turn on push notifications, also the address your browser gives for them.</li>
          <li><b>On your device:</b> your sign-in, unfinished notes, saved feedback snippets, a few display choices and the app's own files. The app sets no cookies of its own. Signing out on the device removes the sign-in and the notes. If you were signed out from another device, the notes stay. To remove everything, clear the site's data in your browser.</li>
        </ul>
      </DocSection>

      <DocSection title="Who can see it">
        <ul className={docListClass}>
          <li><b>Personal tasks:</b> no other user.</li>
          <li><b>Your mentor:</b> your name and email as soon as you ask to join, then your work on the tasks they gave you.</li>
          <li><b>Group mates:</b> nothing, unless you share your work on a group task and your mentor approves it. Then those with the same task see your name, note, files and when you submitted. You can stop sharing at any time, but what they downloaded stays with them.</li>
          <li><b>If you are a mentor:</b> signed-in people with your invite link or group code see your name. Your mentees also see what you give them: tasks, files, feedback and comments.</li>
          <li><b>The person running Nijatask:</b> everything that is stored, to keep the app working, answer requests and stop abuse. They can also move a mentee to another mentor.</li>
        </ul>
        <p>The connection is encrypted. Files open only through private links that stop working after 2 hours at most.</p>
      </DocSection>

      <DocSection title="Services the app runs on">
        <ul className={docListClass}>
          <li>Google (sign-in), Vercel (website), Render (server), MongoDB Atlas (database), Cloudinary (files) and, if you turn on push notifications, your browser's push service. Their computers can be in other countries than yours.</li>
          <li><b>Google's button</b> loads when the welcome page opens. Google then sees your IP address and browser details, and may use its own cookies, even if you only try the demo. See <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className={linkClass}>Google's privacy policy</a>.</li>
          <li><b>IP addresses and logs:</b> the server counts requests by IP address for a short time, to stop abuse. Its error log holds technical details; the app does not add your name or email. The companies above keep their own logs, which can include your IP address.</li>
        </ul>
      </DocSection>

      <DocSection title="How long it is kept">
        <ul className={docListClass}>
          <li>Your data is kept while you have an account. What you delete in the app is deleted right away. Uploads that were never attached to a task go after a day or two.</li>
          <li><b>If you leave a group,</b> your work there is not deleted. Your former mentor no longer sees your work on group tasks, but still sees the private tasks they gave you, with your name, email and work, until they delete the task or you delete your account. You can delete the files you handed in there on the Profile page.</li>
        </ul>
      </DocSection>

      <DocSection title="Deleting your account">
        <ul className={docListClass}>
          <li>You can do this at the bottom of the Profile page. It deletes your account, tasks, submissions, comments, files and notifications, and cannot be undone.</li>
          <li><b>If you are a mentor,</b> your group is closed first: its tasks and the work on them are deleted for everyone.</li>
          <li><b>What stays:</b> what other people wrote about you or downloaded, and older backups of the database until they are deleted.</li>
        </ul>
      </DocSection>

      <DocSection title="Demo accounts">
        <p>Everyone shares them, so other visitors can see what you type. They are reset every 24 hours. Do not enter real personal data.</p>
      </DocSection>

      <DocSection title="Contact">
        <p>
          Get in touch to ask what is stored about you, get a copy of it, or have something corrected or deleted that you cannot change yourself,
          also if your account was blocked.
        </p>
        <Contact />
      </DocSection>

      <p className="text-muted">
        The rules for using the app are in the <DocLink to={PATHS.terms}>terms</DocLink>.
      </p>
    </DocLayout>
  );
}
