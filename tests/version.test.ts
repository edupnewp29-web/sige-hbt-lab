import { expect, test } from 'vitest';
import pkg from '../package.json';
import lock from '../package-lock.json';
import { RELEASES, VERSION } from '../src/content/version';
test('頁面版次與 package.json 一致，且版本紀錄由新到舊', () => {
  expect(pkg.version).toBe(VERSION); expect(lock.version).toBe(VERSION);
  const k = RELEASES.map((r) => r.v.split('.').reduce((a, n) => a * 1000 + +n, 0)); expect(k).toEqual([...k].sort((a, b) => b - a)); expect(new Set(k).size).toBe(k.length);
});
