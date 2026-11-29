import { expect, it } from 'vitest';
import mermaid from 'mermaid';
import { processMermaidBlocks } from '../src/lib/renderer/mermaid.js';

it('applies theme changes in both directions', async () => {
  const container = { querySelectorAll: () => [] };
  for (const isDark of [false, true, false]) {
    await processMermaidBlocks(container, isDark);
    expect(mermaid.mermaidAPI.getConfig().theme).toBe(isDark ? 'dark' : 'default');
  }
});
