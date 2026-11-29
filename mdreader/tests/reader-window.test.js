// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { emit } from '@tauri-apps/api/event';
import { clearMocks, mockConvertFileSrc, mockIPC, mockWindows } from '@tauri-apps/api/mocks';
import App from '../src/lib/components/App.svelte';
import { clearDocument } from '../src/lib/stores/document.js';
import { clearTabs, tabsEnabled } from '../src/lib/stores/tabs.js';

let app;
let read;
let watched;

beforeEach(() => {
  clearDocument();
  clearTabs();
  tabsEnabled.set(true);
  watched = [];
  read = vi.fn();
  vi.stubGlobal('isTauri', true);
  mockWindows('main');
  mockConvertFileSrc('windows');
  mockIPC((command, args) => {
    if (command === 'read_file') return read(args.path);
    if (command === 'watch_file') watched.push(args.path);
    return null;
  }, { shouldMockEvents: true });
  app = mount(App, { target: document.body });
  flushSync();
});

afterEach(async () => {
  await unmount(app);
  await Promise.resolve();
  clearMocks();
  vi.unstubAllGlobals();
});

it('keeps the newer document visible when an older read fails', async () => {
  let rejectFirst;
  read.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectFirst = reject; }));
  await emit('open-file', 'first.md');
  read.mockResolvedValueOnce({ path: 'second.md', content: '# Latest' });
  await emit('open-file', 'second.md');
  await vi.waitFor(() => expect(document.querySelector('h1')?.textContent).toBe('Latest'));
  rejectFirst(new Error('File not found: first.md'));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(document.querySelector('h1')?.textContent).toBe('Latest');
  expect(document.querySelector('.error')).toBeNull();
});

it('opens an empty note whose native filename contains a hash', async () => {
  const path = 'C:/notes/C# quickstart.markdown';
  read.mockResolvedValue({ path, content: '' });
  await emit('open-file', path);
  await vi.waitFor(() => expect(document.querySelector('.markdown-view')).not.toBeNull());
  expect(read).toHaveBeenCalledWith(path);
  expect(document.querySelector('.welcome')).toBeNull();
});

it('updates images and the active watcher when switching between copies of a template', async () => {
  read.mockImplementation(async path => ({ path, content: '![](result.png)' }));
  const paths = ['C:/A/template.md', 'C:/B/template.md'];
  for (const path of paths) {
    await emit('open-file', path);
    await vi.waitFor(() => expect(watched.at(-1)).toBe(path));
    expect(decodeURIComponent(document.querySelector('img').src)).toContain(path.replace('template.md', 'result.png'));
  }
  document.querySelector('.tab').click();
  await vi.waitFor(() => expect(watched.at(-1)).toBe(paths[0]));
  expect(decodeURIComponent(document.querySelector('img').src)).toContain('C:/A/result.png');
});

it('scrolls to Wiki headings in the current page and in a sibling note', async () => {
  const home = 'C:/notes/home.md';
  const sibling = 'C:/notes/second.md';
  read.mockImplementation(async path => ({
    path,
    content: path === home ? '# Home\n\n[[#Home]] [[second#Target Heading]]' : '## Target Heading'
  }));
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  try {
    await emit('open-file', home);
    await vi.waitFor(() => expect(document.querySelectorAll('.markdown-view a')).toHaveLength(2));
    const [local, other] = document.querySelectorAll('.markdown-view a');
    local.click();
    expect(scroll.mock.instances.at(-1)?.id).toBe('home');
    expect(read).toHaveBeenCalledTimes(1);
    other.click();
    await vi.waitFor(() => expect(scroll.mock.instances.at(-1)?.id).toBe('target-heading'));
    expect(read).toHaveBeenLastCalledWith(sibling);
  } finally {
    delete Element.prototype.scrollIntoView;
  }
});
