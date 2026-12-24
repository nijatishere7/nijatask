import { describe, expect, it } from 'vitest';
import { canAddToHomeScreen, isIos } from './platform';

const iphone = (tail: string, os = '18_0') => ({
  userAgent: `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`,
  platform: 'iPhone',
  maxTouchPoints: 5,
});
const SAFARI = 'Version/18.0 Mobile/15E148 Safari/604.1';
const mac = (maxTouchPoints: number) => ({
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  platform: 'MacIntel',
  maxTouchPoints,
});
const android = {
  userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
  platform: 'Linux armv8l',
  maxTouchPoints: 5,
};

describe('isIos', () => {
  it('knows an iPhone, and an iPad that reports as a Mac', () => {
    expect(isIos(iphone(SAFARI))).toBe(true);
    expect(isIos(mac(5))).toBe(true);
  });

  it('leaves a real Mac and Android alone', () => {
    expect(isIos(mac(0))).toBe(false);
    expect(isIos(android)).toBe(false);
  });
});

describe('canAddToHomeScreen', () => {
  it('is true in Safari on iPhone and iPad', () => {
    expect(canAddToHomeScreen(iphone(SAFARI))).toBe(true);
    expect(canAddToHomeScreen(mac(5))).toBe(true);
  });

  it('is true in Chrome, Edge and Firefox from iOS 16.4', () => {
    for (const name of ['CriOS/130.0', 'EdgiOS/130.0', 'FxiOS/130.0']) {
      const tail = `${name} Mobile/15E148 Safari/604.1`;
      expect(canAddToHomeScreen(iphone(tail))).toBe(true);
      expect(canAddToHomeScreen(iphone(tail, '16_4'))).toBe(true);
      expect(canAddToHomeScreen(iphone(tail, '16_3'))).toBe(false);
      expect(canAddToHomeScreen(iphone(tail, '15_8'))).toBe(false);
    }
  });

  it('is false in browsers built into apps and in ones that are not known to offer it', () => {
    expect(canAddToHomeScreen(iphone('Mobile/15E148 Instagram 350.0'))).toBe(false);
    expect(canAddToHomeScreen(iphone('Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]'))).toBe(false);
    expect(canAddToHomeScreen(iphone('Mobile/15E148'))).toBe(false);
    expect(canAddToHomeScreen(iphone('GSA/340.0 Mobile/15E148 Safari/604.1'))).toBe(false);
  });

  it('is false on other systems', () => {
    expect(canAddToHomeScreen(android)).toBe(false);
    expect(canAddToHomeScreen(mac(0))).toBe(false);
  });
});
