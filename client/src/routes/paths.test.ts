import { describe, expect, it } from 'vitest';
import { joinPath, returnPath } from './paths';

describe('returnPath', () => {
  it('keeps a page of this site, with its search and hash', () => {
    expect(returnPath('/join/GRP-7KQ2-X9PA')).toBe('/join/GRP-7KQ2-X9PA');
    expect(returnPath('/?task=abc&type=group')).toBe('/?task=abc&type=group');
    expect(returnPath('/login-help')).toBe('/login-help');
  });

  it('goes home when there is nowhere to return to', () => {
    expect(returnPath(undefined)).toBe('/');
    expect(returnPath('')).toBe('/');
  });

  it('never returns to the sign-in page', () => {
    for (const from of ['/login', '/login/', '/login?next=/group', '/login#top', '/LOGIN']) expect(returnPath(from)).toBe('/');
  });

  it('never leaves the site', () => {
    for (const from of [
      '//evil.example',
      'https://evil.example',
      'javascript:alert(1)',
      'evil.example',
      '/\\evil.example',
      '\\\\evil.example',
      '/\t/evil.example',
      '/\n/evil.example',
      '\t//evil.example',
      ' //evil.example',
    ]) {
      expect(returnPath(from)).toBe('/');
    }
  });
});

describe('joinPath', () => {
  it('makes the invite page address of a code', () => {
    expect(joinPath('GRP-7KQ2-X9PA')).toBe('/join/GRP-7KQ2-X9PA');
  });

  it('accepts a code as people type it', () => {
    expect(joinPath(' grp-7kq2-x9pa ')).toBe('/join/GRP-7KQ2-X9PA');
    expect(joinPath('GRP 7KQ2/?#')).toBe('/join/GRP7KQ2%2F%3F%23');
  });
});
