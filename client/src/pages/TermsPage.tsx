import { Contact } from '../components/Contact';
import { DocLayout, DocLink, DocSection, docListClass } from '../components/DocLayout';
import { PATHS } from '../routes/paths';

const UPDATED = '25 December 2026';

export function TermsPage() {
  return (
    <DocLayout title="Terms" subtitle={`Last updated: ${UPDATED}`}>
      <p>By using Nijatask, with an account or in the demo, you agree to these rules.</p>

      <DocSection title="Who can use it">
        <p>You must be 16 or older. Sign in with your own Google account and keep it safe: you answer for what is done with it here.</p>
      </DocSection>

      <DocSection title="What is not allowed">
        <ul className={docListClass}>
          <li>Anything illegal, and content that threatens, harasses or humiliates people.</li>
          <li>Harmful files, or content you have no right to use.</li>
          <li>Pretending to be someone else, or using names and emails from a group for anything other than that group.</li>
          <li>Getting into other people's data, getting around the limits, making accounts with a script, or overloading the app.</li>
        </ul>
      </DocSection>

      <DocSection title="Groups and your content">
        <ul className={docListClass}>
          <li>Mentors decide who is in their group. If a mentor deletes a task or closes the group, the work on it is deleted for everyone. Nijatask does not check who mentors are or what they ask for.</li>
          <li>You keep the rights to what you write and upload. You allow the app to store it and show it to the people named in the <DocLink to={PATHS.privacy}>privacy notice</DocLink>, only so that the app can work.</li>
          <li>The demo is shared by everyone and reset every 24 hours. Do not enter real personal data there.</li>
        </ul>
      </DocSection>

      <DocSection title="No guarantees">
        <ul className={docListClass}>
          <li>Nijatask is free and offered as it is. It can be slow, have errors, change or stop, and data can be lost. Keep your own copies of what matters to you.</li>
          <li>There are limits (see the <DocLink to={PATHS.guide}>guide</DocLink>). They can change, and new sign-ups, uploads, tasks, comments and submissions can be paused.</li>
        </ul>
      </DocSection>

      <DocSection title="Ending it, and changes">
        <ul className={docListClass}>
          <li>You can delete your account on the Profile page at any time.</li>
          <li>The person running Nijatask can block or delete an account that breaks these rules, and remove its content.</li>
          <li>These terms can change. The date at the top shows the latest version. If you do not agree with a change, stop using the app and delete your account.</li>
        </ul>
      </DocSection>

      <DocSection title="Contact">
        <p>To ask a question or report abuse, get in touch with the person running Nijatask.</p>
        <Contact />
      </DocSection>
    </DocLayout>
  );
}
