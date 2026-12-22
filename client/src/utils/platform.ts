import { isInAppBrowser } from './inAppBrowser';

type Device = Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>;

/** iPhone or iPad. An iPad reports as a Mac, but no Mac has a touch screen. */
export const isIos = ({ userAgent, platform, maxTouchPoints }: Device = navigator): boolean =>
  /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);

/** Opened from its own icon, not in a browser tab. iOS has its own flag for it. */
export const isInstalled = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const SAFARI = /Version\/[\d.]+ (Mobile\/\w+ )?Safari\/[\d.]+$/;
const OTHER_IOS_BROWSERS = /(CriOS|EdgiOS|FxiOS)\//;

/** iPhone and iPad: whether the Share menu of this browser has "Add to Home Screen". Browsers other than Safari have it since iOS 16.4. */
export const canAddToHomeScreen = (device: Device = navigator): boolean => {
  const { userAgent } = device;
  if (!isIos(device) || isInAppBrowser(userAgent)) return false;
  if (SAFARI.test(userAgent)) return true;
  const version = /OS (\d+)_(\d+)/.exec(userAgent); // missing on an iPad that reports as a Mac
  return OTHER_IOS_BROWSERS.test(userAgent) && (!version || Number(version[1]) * 100 + Number(version[2]) >= 1604);
};
