import { readEmbedFile } from '$lib/services/file.js';
import { renderMathInDOM } from '$lib/renderer/katex.js';
import { processMermaidBlocks } from '$lib/renderer/mermaid.js';
import { processLocalImageSources } from '$lib/renderer/assets.js';
import { sanitizeMarkdownHtml, svgStrippingConfig } from '$lib/renderer/sanitize.js';
import { get } from 'svelte/store';
import { svgEnabled } from '$lib/stores/document.js';

/** Escape HTML special characters
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const MAX_EMBED_DEPTH = 10;
/** @type {WeakMap<Element, string>} */
const embedSources = new WeakMap();

/** @param {Element|null} element */
export function getEmbedSourcePath(element) {
  while (element) {
    const source = embedSources.get(element);
    if (source) return source;
    element = element.parentElement;
  }
}

/**
 * Process embed blocks in the container
 * @param {HTMLDivElement} container
 * @param {string} currentFilePath
 * @param {string} vaultRoot
 * @param {boolean} isDark
 * @param {string} documentPath The note the user explicitly opened in this window.
 * @param {string[]} ancestors Resolved paths on the current branch, excluding the top-level note.
 * @returns {Promise<void>}
 */
export async function processEmbeds(container, currentFilePath, vaultRoot = '', isDark = false, documentPath = currentFilePath, ancestors = []) {
  const embedElements = container.querySelectorAll('.embed-markdown');

  for (const embedEl of embedElements) {
    const embedPath = embedEl.getAttribute('data-embed-path');
    if (!embedPath) continue;

    if (ancestors.length >= MAX_EMBED_DEPTH) {
      embedEl.innerHTML = `<span class="embed-error">Embed depth limit reached: ${escapeHtml(embedPath)}</span>`;
      continue;
    }

    try {
      const result = await readEmbedFile(documentPath, ancestors, embedPath);

      // Render the embedded content (parseFrontmatter handles frontmatter removal)
      const { renderMarkdown, parseFrontmatter } = await import('$lib/parser/markdown.js');
      const parsed = parseFrontmatter(result.content);
      const purifyOverrides = {
        ALLOW_DATA_ATTR: true,
        ...(get(svgEnabled) ? {} : svgStrippingConfig)
      };
      const html = sanitizeMarkdownHtml(renderMarkdown(parsed.body), purifyOverrides);

      embedEl.innerHTML = `<div class="embed-content">${html}</div>`;
      embedSources.set(embedEl, result.path);
      processLocalImageSources(/** @type {HTMLElement} */ (embedEl), result.path, vaultRoot);

      // Post-process: KaTeX and Mermaid inside embeds
      renderMathInDOM(/** @type {HTMLElement} */ (embedEl));
      await processMermaidBlocks(/** @type {HTMLElement} */ (embedEl), isDark);

      // Recursively process nested embeds
      await processEmbeds(/** @type {HTMLDivElement} */ (embedEl), result.path, vaultRoot, isDark, documentPath, [...ancestors, result.path]);
    } catch (err) {
      const reason = String(err) === 'Circular embed detected' ? 'Circular embed detected' : 'Failed to load';
      embedEl.innerHTML = `<span class="embed-error">${reason}: ${escapeHtml(embedPath)}</span>`;
    }
  }

  processLocalImageSources(container, currentFilePath, vaultRoot);
}
