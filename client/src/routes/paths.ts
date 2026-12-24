export const PATHS = {
  login: '/login',
  home: '/',
  group: '/group',
  join: '/join/:code',
  profile: '/profile',
  privacy: '/privacy',
  terms: '/terms',
  guide: '/guide',
} as const;

/** The invite page of a group code, however the code was typed */
export const joinPath = (code: string): string =>
  PATHS.join.replace(':code', encodeURIComponent(code.replace(/\s+/g, '').toUpperCase()));

/**
 * What was typed or pasted into the code field, in capitals. An invite link, also inside a message, is cut down to its code.
 * A complete code ends the match: the next word can be stuck to it, because the field drops line breaks.
 */
export const groupCodeFrom = (text: string): string =>
  (/\/join\/(GRP(?:-[A-Z0-9]{4}){2}|[^/?#\s]+)/i.exec(text)?.[1] ?? text).toUpperCase();

/** Where to go after signing in: only a page of this site, and never the sign-in page itself */
export const returnPath = (from: string | undefined): string => {
  // Browsers read "\" as "/" and drop tabs and line breaks, so "/\evil.example" would lead to another site
  const safe = !!from && /^\/(?!\/)/.test(from) && !/[\\\p{Cc}]/u.test(from) && !/^\/login(?![^/?#])/i.test(from);
  return safe ? from : PATHS.home;
};
