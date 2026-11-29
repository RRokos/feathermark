import 'katex/dist/katex.min.css';
import katex from 'katex';

/**
 * @param {string} latex
 * @param {object} [options]
 * @returns {string}
 */
export function renderKatex(latex, options = {}) {
  const defaultOptions = {
    displayMode: false,
    throwOnError: false,
    errorColor: '#cc0000',
    strict: false,
    trust: false,
    ...options
  };

  try {
    return katex.renderToString(latex, defaultOptions);
  } catch (/** @type {any} */ error) {
    console.error('KaTeX render error:', error);
    return `<span class="katex-error">${error.message}</span>`;
  }
}

/**
 * Render only formulas identified by the Markdown tokenizer.
 * @param {HTMLElement} container
 */
export function renderMathInDOM(container) {
  for (const marker of container.querySelectorAll('.math-inline, .math-display')) {
    const displayMode = marker.classList.contains('math-display');
    const source = marker.textContent || '';
    // Inline HTML can put Markdown text inside a literal code element.
    if (marker.closest('code, pre')) {
      const delimiter = displayMode ? '$$' : '$';
      marker.replaceWith(delimiter + source + delimiter);
      continue;
    }
    const latex = source.trim().replace(/(?<!\\)%/g, '\\%');
    try {
      katex.render(latex, /** @type {HTMLElement} */ (marker), {
        displayMode,
        throwOnError: false,
        strict: false,
        trust: false
      });
    } catch (error) {
      marker.className = 'katex-error';
      marker.textContent = String(error);
    }
  }
}
