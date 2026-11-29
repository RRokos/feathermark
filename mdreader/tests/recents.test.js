import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('merges changes from separate windows and keeps cleared entries cleared', async () => {
  const values = new Map([['mdreader_recent_files', JSON.stringify(['existing.md'])]]);
  const windowEvents = new EventTarget();
  vi.stubGlobal('window', windowEvents);
  vi.stubGlobal('localStorage', {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  });
  const first = await import('../src/lib/stores/document.js');
  vi.resetModules();
  const second = await import('../src/lib/stores/document.js');

  let visibleFiles;
  const unsubscribe = first.recentFiles.subscribe(paths => { visibleFiles = paths; });
  try {
    await Promise.all([first.addToRecentFiles('A.md'), second.addToRecentFiles('B.md')]);
    windowEvents.dispatchEvent(Object.assign(new Event('storage'), { key: 'mdreader_recent_files' }));
    expect(visibleFiles).toEqual(['B.md', 'A.md', 'existing.md']);
    await first.addToRecentVaults('vault');
    await second.clearAllRecents();
    await first.addToRecentFiles('C.md');
    expect(JSON.parse(values.get('mdreader_recent_files'))).toEqual(['C.md']);
    expect(JSON.parse(values.get('mdreader_recent_vaults'))).toEqual([]);
    await second.removeRecentFile('C.md');
    expect(JSON.parse(values.get('mdreader_recent_files'))).toEqual([]);
  } finally {
    unsubscribe();
  }
});
