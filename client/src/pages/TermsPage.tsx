import { Contact } from '../components/Contact';
import { DocLayout, DocLink, DocSection, docListClass } from '../components/DocLayout';
import { PATHS } from '../routes/paths';

const UPDATED = '24 December 2026';

export function TermsPage() {
  return (
    <DocLayout title="Terms" subtitle={`Last updated: ${UPDATED}`}>
      <p>
        These are the rules for using NijaTask, with an account or in the demo. By using it you agree to them. "The app" means NijaTask.
      </p>

      <DocSection title="Who can use it">
        <ul className={docListClass}>
          <li>You must be 16 or older.</li>
          <li>You sign in with your own Google account. You answer for what is done with your account, so keep your Google account safe.</li>
        </ul>
      </DocSection>

      <DocSection title="What is not allowed">
        <ul className={docListClass}>
          <li>Anything illegal, and content that threatens, harasses or humiliates people.</li>
          <li>Uploading harmful files, or content that you have no right to use.</li>
          <li>Pretending to be someone else, or using names and emails you see in a group for anything other than that group.</li>
          <li>Trying to get into other people's data, getting around the limits, making accounts with a script, or overloading the app.</li>
        </ul>
      </DocSection>

      <DocSection title="Groups">
        <p>
          Mentors decide who joins their group and can remove people from it. If a mentor deletes a task or closes the group, the work on it is
          deleted for everyone. NijaTask does not check who mentors are or what they ask for.
        </p>
      </DocSection>

      <DocSection title="Your content">
        <p>
          You keep the rights to what you write and upload. You allow the app to store it and to show it to the people named in
          the <DocLink to={PATHS.privacy}>privacy notice</DocLink>, only so that the app can work.
        </p>
      </DocSection>

      <DocSection title="A free service without guarantees">
        <ul className={docListClass}>
          <li>NijaTask costs nothing and is offered as it is. It can be slow, unavailable or have errors, and data can be lost.</li>
          <li>There are limits, for example on tasks, group size and files. They are in the <DocLink to={PATHS.guide}>guide</DocLink> and can change. New sign-ups, uploads, tasks, comments and submissions can be paused.</li>
          <li>The service can change or stop. Keep your own copies of what matters to you.</li>
        </ul>
      </DocSection>

      <DocSection title="The demo">
        <p>
          The demo accounts are shared by everyone. What you enter there is public and temporary: other visitors can see and change it, and it is
          reset every 24 hours. Do not enter real personal data.
        </p>
      </DocSection>

      <DocSection title="Ending it">
        <ul className={docListClass}>
          <li>You can stop at any time and delete your account on the Profile page.</li>
          <li>The person running NijaTask can block or delete an account that breaks these rules, and remove its content.</li>
        </ul>
      </DocSection>

      <DocSection title="Changes">
        <p>These terms can change. The date at the top shows the latest version. If you do not agree with a change, stop using the app and delete your account.</p>
      </DocSection>

      <DocSection title="Contact">
        <p>To ask a question or report abuse, get in touch with the person running NijaTask.</p>
        <Contact />
      </DocSection>
    </DocLayout>
  );
}
