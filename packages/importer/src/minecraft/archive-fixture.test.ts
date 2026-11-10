import { expect, it, vi } from 'vitest';
import { syntheticArchive } from './archive-fixture.test-helper.ts';

// Tests hash these archives, so bytes that followed the clock made their ids, and any order by id, change between runs.
it('builds the same bytes whatever the time', () => {
  const build = (now: number) => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    return syntheticArchive({ 'a.txt': 'same' });
  };
  expect(build(Date.UTC(2026, 0, 1))).toEqual(build(Date.UTC(2027, 5, 1)));
});
