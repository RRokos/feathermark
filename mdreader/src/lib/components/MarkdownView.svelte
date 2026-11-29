<script lang="ts">
  import { onDestroy, createEventDispatcher } from 'svelte';
  import { renderMarkdown, parseFrontmatter, headingSlug } from '$lib/parser/markdown.js';
  import { renderMathInDOM } from '$lib/renderer/katex.js';
  import { processMermaidBlocks } from '$lib/renderer/mermaid.js';
  import { getEmbedSourcePath, processEmbeds } from '$lib/renderer/embed.js';
  import { processLocalImageSources } from '$lib/renderer/assets.js';
  import { sanitizeMarkdownHtml, svgStrippingConfig } from '$lib/renderer/sanitize.js';
  import { svgEnabled } from '$lib/stores/document.js';
  import { decodeLinkPart, isMarkdownPath, joinPath } from '$lib/services/navigation.js';
  import { getDirectory } from '$lib/services/file.js';

  export let content: string = '';
  export let filePath: string = '';
  export let isDark: boolean = false;
  export let vaultRoot: string = '';

  const dispatch = createEventDispatcher<{ navigate: { path: string; anchor: string | null; wiki: boolean; source: string } }>();

  let container: HTMLDivElement | null = null;
  let renderGeneration = 0;
  $: parsed = parseFrontmatter(content);
  $: renderedHtml = sanitizeMarkdownHtml(renderMarkdown(parsed.body), $svgEnabled ? {} : svgStrippingConfig);
  $: if (container) renderInto(container, renderedHtml, filePath, vaultRoot, isDark);
  onDestroy(() => { ++renderGeneration; });

  async function renderInto(host: HTMLDivElement, html: string, path: string, root: string, dark: boolean) {
    const generation = ++renderGeneration;
    const node = document.createElement('div');
    node.innerHTML = html;
    host.replaceChildren(node);
    processLocalImageSources(node, path, root);
    renderMathInDOM(node);

    if (node.querySelector('pre.mermaid-block')) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (generation !== renderGeneration) return;
      await processMermaidBlocks(node, dark);
      if (generation !== renderGeneration) return;
      const fit = localStorage.getItem('mdreader_mermaid_fit') === 'true';
      for (const svg of node.querySelectorAll<SVGElement>('.mermaid-diagram svg')) {
        const original = svg.getAttribute('data-original-width');
        if (fit || original) {
          svg.style.width = fit ? '100%' : original + 'px';
          svg.style.maxWidth = fit ? '100%' : 'none';
          svg.style.height = 'auto';
        }
      }
    }
    await processEmbeds(node, path, root, dark);
  }

  function handleClick(event: MouseEvent): void {
    const target = (event.target as Element)?.closest('a');
    const href = target?.getAttribute('href');
    if (!target || !href) return;

    if (/^https?:\/\//i.test(href)) {
      event.preventDefault();
      import('@tauri-apps/plugin-opener').then(({ openUrl }) => openUrl(href))
        .catch(err => console.error('Failed to open external URL:', err));
      return;
    }

    const split = href.indexOf('#');
    const page = split < 0 ? href : href.slice(0, split);
    const anchor = split < 0 ? null : decodeLinkPart(href.slice(split + 1));
    const wiki = page.startsWith('/vault/');
    const name = decodeLinkPart(wiki ? page.slice('/vault/'.length) : page);

    if (!name && anchor !== null) {
      event.preventDefault();
      const heading = document.getElementById(anchor) || document.getElementById(headingSlug(anchor));
      if (heading && container?.contains(heading)) heading.scrollIntoView({ behavior: 'smooth' });
    } else if (wiki || (isMarkdownPath(name) && !/^[a-z][a-z0-9+.-]*:/i.test(name))) {
      event.preventDefault();
      const source = getEmbedSourcePath(target) || filePath;
      const path = wiki ? name : name.startsWith('/') ? joinPath(vaultRoot || '/', name.slice(1)) : joinPath(getDirectory(source), name);
      dispatch('navigate', { path, anchor, wiki, source });
    }
  }

  function metadataText(value: unknown): string {
    if (Array.isArray(value) && value.every(item => typeof item === 'string')) return value.join(', ');
    if (value && typeof value === 'object') {
      try { return JSON.stringify(value); } catch { return '[Recursive YAML value]'; }
    }
    return String(value ?? '');
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_static_element_interactions -->
<div class="markdown-view" on:click={handleClick}>
  {#if parsed.frontmatter && Object.keys(parsed.frontmatter).length}
    <div class="frontmatter"><table><tbody>
      {#each Object.entries(parsed.frontmatter) as [key, value]}
        <tr><td class="fm-key">{key}</td><td class="fm-val">{metadataText(value)}</td></tr>
      {/each}
    </tbody></table></div>
  {/if}
  <div bind:this={container}></div>
</div>

<style>
  .markdown-view {
    max-width: 800px;
    margin: 0 auto;
    line-height: 1.7;
  }

  :global(.markdown-view .frontmatter) {
    margin-bottom: 1.5rem;
    padding: 12px 16px;
    background: #f6f8fa;
    border-radius: 6px;
    border: 1px solid #e0e0e0;
    font-size: 0.85rem;
  }

  :global(.dark .markdown-view .frontmatter) {
    background: #252526;
    border-color: #333;
  }

  :global(.markdown-view .frontmatter table) {
    width: 100%;
    border: none;
    margin: 0;
  }

  :global(.markdown-view .frontmatter td) {
    border: none;
    padding: 2px 8px 2px 0;
    vertical-align: top;
  }

  :global(.markdown-view .frontmatter .fm-key) {
    font-weight: 600;
    color: var(--accent, #646cff);
    white-space: nowrap;
    width: 1%;
  }

  :global(.markdown-view .frontmatter .fm-val) {
    color: #555;
  }

  :global(.dark .markdown-view .frontmatter .fm-val) {
    color: #aaa;
  }

  :global(.markdown-view h1) {
    font-size: 2rem;
    margin: 1.5rem 0 1rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid #e0e0e0;
  }

  :global(.dark .markdown-view h1) {
    border-bottom-color: #333;
  }

  :global(.markdown-view h2) {
    font-size: 1.5rem;
    margin: 1.25rem 0 0.75rem;
  }

  :global(.markdown-view h3) {
    font-size: 1.25rem;
    margin: 1rem 0 0.5rem;
  }

  :global(.markdown-view h4, .markdown-view h5, .markdown-view h6) {
    font-size: 1rem;
    margin: 0.75rem 0 0.5rem;
  }

  :global(.markdown-view p) {
    margin: 0.75rem 0;
  }

  :global(.markdown-view a) {
    color: var(--accent, #646cff);
    text-decoration: none;
  }

  :global(.markdown-view a:hover) {
    text-decoration: underline;
  }

  :global(.markdown-view code) {
    background: #f0f0f0;
    padding: 0.15rem 0.3rem;
    border-radius: 3px;
    font-family: 'Consolas', 'Monaco', monospace;
    font-size: 0.9em;
  }

  :global(.dark .markdown-view code) {
    background: #333;
  }

  :global(.markdown-view pre) {
    background: #f6f8fa;
    padding: 1rem;
    border-radius: 6px;
    overflow-x: auto;
    margin: 1rem 0;
  }

  :global(.dark .markdown-view pre) {
    background: #1e1e1e;
  }

  :global(.markdown-view pre code) {
    background: none;
    padding: 0;
  }

  :global(.markdown-view blockquote) {
    border-left: 4px solid var(--accent, #646cff);
    margin: 1rem 0;
    padding: 0.5rem 1rem;
    background: #f9f9f9;
  }

  :global(.dark .markdown-view blockquote) {
    background: #252526;
  }

  :global(.markdown-view ul, .markdown-view ol) {
    margin: 0.75rem 0;
    padding-left: 1.5rem;
  }

  :global(.markdown-view li) {
    margin: 0.25rem 0;
  }

  :global(.markdown-view table) {
    border-collapse: collapse;
    width: 100%;
    margin: 1rem 0;
  }

  :global(.markdown-view th, .markdown-view td) {
    border: 1px solid #e0e0e0;
    padding: 0.5rem 0.75rem;
    text-align: left;
  }

  :global(.dark .markdown-view th, .dark .markdown-view td) {
    border-color: #333;
  }

  :global(.markdown-view th) {
    background: #f6f8fa;
    font-weight: 600;
  }

  :global(.dark .markdown-view th) {
    background: #252526;
  }

  :global(.markdown-view hr) {
    border: none;
    border-top: 1px solid #e0e0e0;
    margin: 1.5rem 0;
  }

  :global(.dark .markdown-view hr) {
    border-top-color: #333;
  }

  :global(.markdown-view img) {
    max-width: 100%;
    height: auto;
    border-radius: 4px;
    margin: 0.5rem 0;
  }

  :global(.markdown-view .katex-display) {
    overflow-x: auto;
    padding: 0.5rem 0;
  }

  :global(.markdown-view .katex-error) {
    color: #cc0000;
    font-size: 0.9em;
  }

  :global(.markdown-view .mermaid-diagram) {
    margin: 1rem 0;
    text-align: center;
  }

  :global(.markdown-view .mermaid-diagram svg) {
    height: auto;
    display: block;
    margin: 0 auto;
  }

  :global(.markdown-view .mermaid-error) {
    background: #fff0f0;
    color: #cc0000;
    padding: 1rem;
    border-radius: 4px;
    margin: 0.5rem 0;
  }

  :global(.dark .markdown-view .mermaid-error) {
    background: #2a1a1a;
  }

  :global(.markdown-view input[type="checkbox"]) {
    margin-right: 0.5rem;
  }

  :global(.markdown-view a.internal-link) {
    color: var(--accent, #646cff);
    cursor: pointer;
  }

  :global(.markdown-view blockquote.callout) {
    border-left-color: var(--accent, #646cff);
    background: #f0f4ff;
  }

  :global(.dark .markdown-view blockquote.callout) {
    background: #1a1f2a;
  }

  :global(.markdown-view .callout) {
    border-left: 4px solid var(--accent, #646cff);
    background: #f0f4ff;
    margin: 1rem 0;
    padding: 0;
    border-radius: 4px;
    overflow: hidden;
  }

  :global(.dark .markdown-view .callout) {
    background: #1a1f2a;
  }

  :global(.markdown-view .callout-title) {
    padding: 8px 12px;
    font-weight: 600;
    font-size: 0.85rem;
    text-transform: uppercase;
    background: rgba(0, 0, 0, 0.05);
    border-bottom: 1px solid rgba(0, 0, 0, 0.1);
  }

  :global(.dark .markdown-view .callout-title) {
    background: rgba(255, 255, 255, 0.05);
    border-bottom-color: rgba(255, 255, 255, 0.1);
  }

  :global(.markdown-view .callout-content) {
    padding: 12px 16px;
  }

  :global(.markdown-view .callout-content p) {
    margin: 0.5rem 0;
  }

  :global(.markdown-view .callout-content p:first-child) {
    margin-top: 0;
  }

  :global(.markdown-view .callout-content p:last-child) {
    margin-bottom: 0;
  }

  /* Callout type colors */
  :global(.markdown-view .callout-note) {
    border-left-color: var(--accent, #646cff);
  }

  :global(.markdown-view .callout-note .callout-title) {
    background: var(--accent-bg, rgba(100, 108, 255, 0.1));
  }

  :global(.markdown-view .callout-warning) {
    border-left-color: #f59e0b;
  }

  :global(.markdown-view .callout-warning .callout-title) {
    background: rgba(245, 158, 11, 0.1);
    color: #b45309;
  }

  :global(.dark .markdown-view .callout-warning .callout-title) {
    color: #f59e0b;
  }

  :global(.markdown-view .callout-tip) {
    border-left-color: #10b981;
  }

  :global(.markdown-view .callout-tip .callout-title) {
    background: rgba(16, 185, 129, 0.1);
    color: #047857;
  }

  :global(.dark .markdown-view .callout-tip .callout-title) {
    color: #10b981;
  }

  :global(.markdown-view .callout-example) {
    border-left-color: #8b5cf6;
  }

  :global(.markdown-view .callout-example .callout-title) {
    background: rgba(139, 92, 246, 0.1);
    color: #6d28d9;
  }

  :global(.dark .markdown-view .callout-example .callout-title) {
    color: #8b5cf6;
  }

  :global(.markdown-view .callout-quote) {
    border-left-color: #64748b;
  }

  :global(.markdown-view .callout-quote .callout-title) {
    background: rgba(100, 116, 139, 0.1);
    color: #475569;
  }

  :global(.dark .markdown-view .callout-quote .callout-title) {
    color: #94a3b8;
  }

  /* Callout: abstract/summary/tldr */
  :global(.markdown-view .callout-abstract),
  :global(.markdown-view .callout-summary),
  :global(.markdown-view .callout-tldr) { border-left-color: #06b6d4; }
  :global(.markdown-view .callout-abstract .callout-title),
  :global(.markdown-view .callout-summary .callout-title),
  :global(.markdown-view .callout-tldr .callout-title) { background: rgba(6, 182, 212, 0.1); color: #0891b2; }
  :global(.dark .markdown-view .callout-abstract .callout-title),
  :global(.dark .markdown-view .callout-summary .callout-title),
  :global(.dark .markdown-view .callout-tldr .callout-title) { color: #06b6d4; }
  :global(.dark .markdown-view .callout-abstract),
  :global(.dark .markdown-view .callout-summary),
  :global(.dark .markdown-view .callout-tldr) { background: #1a2226; }

  /* Callout: formula/math/info */
  :global(.markdown-view .callout-formula),
  :global(.markdown-view .callout-math) { border-left-color: #8b5cf6; }
  :global(.markdown-view .callout-formula .callout-title),
  :global(.markdown-view .callout-math .callout-title) { background: rgba(139, 92, 246, 0.1); color: #6d28d9; }
  :global(.dark .markdown-view .callout-formula .callout-title),
  :global(.dark .markdown-view .callout-math .callout-title) { color: #8b5cf6; }
  :global(.dark .markdown-view .callout-formula),
  :global(.dark .markdown-view .callout-math) { background: #1f1a2e; }

  :global(.markdown-view .callout-info) { border-left-color: var(--accent, #646cff); }
  :global(.markdown-view .callout-info .callout-title) { background: var(--accent-bg, rgba(100, 108, 255, 0.1)); }

  /* Nested callouts */
  :global(.markdown-view .callout .callout) {
    margin: 0.5rem 0;
  }

  /* Footnotes */
  :global(.markdown-view .footnotes) {
    margin-top: 2rem;
    padding-top: 1rem;
    border-top: 1px solid #e0e0e0;
    font-size: 0.9rem;
    color: #666;
  }

  :global(.dark .markdown-view .footnotes) {
    border-top-color: #333;
    color: #888;
  }

  :global(.markdown-view .footnotes hr) {
    margin-bottom: 1rem;
  }

  :global(.markdown-view .footnotes ol) {
    padding-left: 1.5rem;
  }

  :global(.markdown-view .footnotes li) {
    margin: 0.5rem 0;
  }

  :global(.markdown-view .footnote-ref) {
    color: var(--accent, #646cff);
    cursor: pointer;
    font-size: 0.75rem;
    margin-left: 2px;
  }

  :global(.markdown-view .footnote-ref:hover) {
    text-decoration: underline;
  }

  /* Tags */
  :global(.markdown-view .tag) {
    color: var(--accent, #646cff);
    background: var(--accent-bg, rgba(100, 108, 255, 0.1));
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 0.85em;
    font-weight: 500;
  }

  :global(.dark .markdown-view .tag) {
    background: rgba(100, 108, 255, 0.2);
  }

  /* Embeds */
  :global(.markdown-view .embed-image) {
    margin: 1rem 0;
  }

  :global(.markdown-view .embed-image img) {
    max-width: 100%;
    height: auto;
    border-radius: 4px;
  }

  :global(.markdown-view .embed-markdown) {
    margin: 1rem 0;
    padding: 1rem;
    background: #f6f8fa;
    border-radius: 6px;
    border-left: 3px solid var(--accent, #646cff);
  }

  :global(.dark .markdown-view .embed-markdown) {
    background: #252526;
  }

  :global(.markdown-view .embed-content) {
    max-width: 100%;
  }

  :global(.markdown-view .embed-loading) {
    color: #888;
    font-style: italic;
  }

  :global(.markdown-view .embed-error) {
    color: #cc0000;
    padding: 0.5rem;
    background: #fff0f0;
    border-radius: 4px;
    font-size: 0.9rem;
  }

  :global(.dark .markdown-view .embed-error) {
    background: #2a1a1a;
  }
</style>
