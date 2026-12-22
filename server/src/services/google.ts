import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env';
import { HttpError } from '../utils/http';

export interface GoogleProfile {
  /** Google's permanent ID of the account: the identity, unlike the email */
  sub: string;
  email: string;
  /** May be empty */
  name: string;
}

const client = new OAuth2Client();

/** In tests the methods are replaced with fake versions (no requests to Google) */
export const google = {
  enabled: env.googleClientId !== null,

  /** The profile behind an ID token, or null if the token is not valid or the email is not verified */
  async verify(credential: string): Promise<GoogleProfile | null> {
    try {
      // Checks signature, issuer, audience and expiry
      const ticket = await client.verifyIdToken({ idToken: credential, audience: env.googleClientId! });
      const p = ticket.getPayload();
      if (!p?.sub || !p.email || p.email_verified !== true) return null;
      return { sub: p.sub, email: p.email, name: p.name ?? '' };
    } catch (err) {
      // The library's messages for a bad token contain the token, so only the certificate failure is logged
      if (err instanceof Error && err.message.startsWith('Failed to retrieve verification certificates')) {
        console.error('[google]', err.message);
        throw new HttpError(503, 'Google sign-in is unavailable. Try again in a minute.');
      }
      return null;
    }
  },
};
