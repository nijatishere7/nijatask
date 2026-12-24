import { CONTACT_EMAIL, REPO_URL } from '../config';
import { linkClass } from './ui';

/** How to reach the person running the app (privacy notice, terms) */
export function Contact() {
  const repository = <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>GitHub repository</a>;
  return (
    <p>
      {CONTACT_EMAIL ? (
        <>Email <a href={`mailto:${CONTACT_EMAIL}`} className={`break-all ${linkClass}`}>{CONTACT_EMAIL}</a>, or open an issue in the {repository}.</>
      ) : (
        <>Open an issue in the {repository}.</>
      )}{' '}
      Everyone can read what is written there, so leave personal details out.
    </p>
  );
}
