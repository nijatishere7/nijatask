import { describe, expect, it } from 'vitest';
import { groupCodeFrom, joinPath, returnPath } from './paths';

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

describe('groupCodeFrom', () => {
  it('takes the code out of a pasted invite link', () => {
    expect(groupCodeFrom('https://nijatask.example/join/GRP-7KQ2-X9PA')).toBe('GRP-7KQ2-X9PA');
    expect(groupCodeFrom(' https://nijatask.example/join/grp-7kq2-x9pa?utm=chat ')).toBe('GRP-7KQ2-X9PA');
  });

  it('finds the link in a pasted message', () => {
    for (const message of [
      'Join my group: https://nijatask.example/join/GRP-7KQ2-X9PA.',
      '(https://nijatask.example/join/GRP-7KQ2-X9PA), see you there!',
      '"https://nijatask.example/join/grp-7kq2-x9pa"',
      `${'Hello everybody. '.repeat(50)}https://nijatask.example/join/GRP-7KQ2-X9PA`,
      // A one-line field drops the line breaks of the pasted text
      'https://nijatask.example/join/GRP-7KQ2-X9PASee you there',
    ]) {
      expect(groupCodeFrom(message)).toBe('GRP-7KQ2-X9PA');
    }
  });

  it('leaves a typed code as it is, in capitals', () => {
    expect(groupCodeFrom('grp-7kq2')).toBe('GRP-7KQ2');
    expect(groupCodeFrom('')).toBe('');
  });
});
