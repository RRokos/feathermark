import { describe, expect, it, vi } from 'vitest';
import { decodeLinkPart, isMarkdownPath, readWikiPage } from '../src/lib/services/navigation.js';

const source = 'C:/vault/projects';
const root = 'C:/vault';
function reader(paths) {
  return vi.fn(async path => {
    if (paths.includes(path)) return { path, content: '' };
    throw 'File not found: ' + path;
  });
}

describe('Wiki page navigation', () => {
  it('prefers a sibling Markdown note even when a root note has the same name', async () => {
    const sibling = source + '/weekly.markdown';
    const read = reader([sibling, root + '/weekly.md']);
    expect((await readWikiPage('weekly', source, root, Promise.resolve([]), read)).path).toBe(sibling);
  });

  it('uses the current vault index when a bare filename is elsewhere', async () => {
    const entry = { name: 'Plan.MD', path: 'C:/vault/notes/Plan.MD' };
    expect((await readWikiPage('plan', source, root, Promise.resolve([entry]), reader([entry.path]))).path).toBe(entry.path);
  });

  it('keeps explicit paths and extensions intact', async () => {
    const entry = { name: 'index.md', path: root + '/unrelated/index.md' };
    await expect(readWikiPage('missing/index.md', source, root, Promise.resolve([entry]), reader([entry.path])))
      .rejects.toThrow('Page not found in vault');
    const path = source + '/C# 100%.MARKDOWN';
    expect((await readWikiPage('C# 100%.MARKDOWN', source, root, Promise.resolve([]), reader([path]))).path).toBe(path);
  });

  it('preserves IO errors on the intended file', async () => {
    const read = vi.fn(async () => { throw new Error('Access denied'); });
    await expect(readWikiPage('plan', source, root, Promise.resolve([]), read)).rejects.toThrow('Access denied');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('decodes URL components once and accepts uppercase Markdown extensions', () => {
    expect(decodeLinkPart('C%23%20100%25')).toBe('C# 100%');
    expect(decodeLinkPart('100%')).toBe('100%');
    expect(isMarkdownPath('NOTES.MARKDOWN')).toBe(true);
  });
});
