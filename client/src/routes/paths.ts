export const PATHS = {
  login: '/login',
  register: '/register',
  resetPassword: '/reset-password',
  home: '/',
  group: '/group',
  join: '/join/:code',
  profile: '/profile',
  forcePassword: '/change-password',
  privacy: '/privacy',
  guide: '/guide',
} as const;

/** The invite page of a group code, however the code was typed */
export const joinPath = (code: string): string =>
  PATHS.join.replace(':code', encodeURIComponent(code.replace(/\s+/g, '').toUpperCase()));

/** Where to go after signing in: only a page of this site, and never the sign-in page itself */
export const returnPath = (from: string | undefined): string => {
  // Browsers read "\" as "/" and drop tabs and line breaks, so "/\evil.example" would lead to another site
  const safe = !!from && /^\/(?!\/)/.test(from) && !/[\\\p{Cc}]/u.test(from) && !/^\/login(?![^/?#])/i.test(from);
  return safe ? from : PATHS.home;
};
