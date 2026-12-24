// Browsers built into apps (Facebook, Instagram, Android WebView...): Google blocks sign-in there
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|TikTok|musical_ly|MicroMessenger|Telegram|Twitter|Line\/|; wv\)/;

export const isInAppBrowser = (userAgent: string): boolean => IN_APP.test(userAgent);
