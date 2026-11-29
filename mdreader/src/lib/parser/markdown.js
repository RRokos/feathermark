import MarkdownIt from 'markdown-it';
import { HTML_TAG_RE } from 'markdown-it/lib/common/html_re.mjs';
import taskLists from 'markdown-it-task-lists';
import hljs from 'highlight.js';
import { parse as parseYaml } from 'yaml';

/**
 * @type {MarkdownIt}
 */
const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  /**
   * @param {string} str
   * @param {string} lang
   * @returns {string}
   */
  highlight: (str, lang) => {
    // Preserve mermaid blocks for later processing — don't highlight them
    if (lang === 'mermaid') {
      return `<pre class="mermaid-block"><code>${md.utils.escapeHtml(str)}</code></pre>`;
    }
    if (lang && hljs.getLanguage(lang)) {
      try {
        return `<pre class="hljs code-block"><code>${hljs.highlight(str, { language: lang, ignoreIllegals: true }).value}</code></pre>`;
      } catch (e) {
        console.error('Highlight error:', e);
      }
    }
    return `<pre class="hljs code-block"><code>${md.utils.escapeHtml(str)}</code></pre>`;
  }
});

// Enable GFM task lists (- [x] / - [ ])
md.use(taskLists, { enabled: true, label: true });

// Wikilink regex: [[Page]] or [[Page|Alias]] or [[Page#Heading]]
const WIKILINK_REGEX = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

// Callout regex: > [!note] or > [!note] Title or > [!note]+ or > [!note]-
const CALLOUT_REGEX = /^\[!(\w+)\][+-]?\s*(.*)$/;

// Footnote regex: [^1] or [^note]
const FOOTNOTE_REF_REGEX = /\[\^([^\]]+)\]/g;

// Tag regex: #tag or #nested/tag
const TAG_REGEX = /(?:^|\s)#([\w\-\/]+)/g;

// Embed regex: ![[file]] or !![[note.md]]
const EMBED_REGEX = /!\[\[([^\]]+)\]\]/g;

const RAW_TAG_SKIP_REGEX = /<\s*(svg|style)(?=[\s>])/i;

/**
 * @param {string} line
 * @returns {string|null}
 */
function getRawTagToSkip(line) {
  const match = line.match(RAW_TAG_SKIP_REGEX);
  return match ? match[1].toLowerCase() : null;
}

/**
 * @param {string} line
 * @param {string} tag
 * @returns {boolean}
 */
function closesRawTag(line, tag) {
  return new RegExp(`<\\s*\\/\\s*${tag}\\s*>`, 'i').test(line);
}

/** Escape HTML special characters to prevent injection via filenames
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Fence regex: optional leading whitespace (0-3 spaces for valid fences), 3+ backticks or tildes, rest of line
const FENCE_RE = /^(\s*)([`]{3,}|[~]{3,})(.*)$/;

/**
 * Detect fenced code block opening/closing per CommonMark/GFM spec.
 * Opening: 0-3 spaces indent, 3+ backticks or tildes with optional info string.
 * Closing: 0-3 spaces indent, 3+ of the SAME character as the opener, no info string.
 * @param {string} line
 * @param {{open: boolean, char: string, count: number}} fenceState
 * @returns {{fence: boolean, state: {open: boolean, char: string, count: number}}}
 */
function detectFence(line, fenceState) {
  const m = line.match(FENCE_RE);
  if (!m) return { fence: false, state: fenceState };

  const indent = m[1].length;
  const fenceChar = m[2][0];
  const count = m[2].length;
  const info = m[3].trim();

  if (!fenceState.open) {
    // Outside code block → opening fence (max 3 spaces indent allowed)
    if (indent <= 3) {
      return { fence: true, state: { open: true, char: fenceChar, count } };
    }
    // 4+ spaces indent → indented code, not a fence
    return { fence: false, state: fenceState };
  }

  // Inside code block → closing fence (max 3 spaces indent, same char, enough length, no info)
  if (indent <= 3 && fenceChar === fenceState.char && count >= fenceState.count && info === '') {
    return { fence: true, state: { open: false, char: '', count: 0 } };
  }

  // Doesn't match → treat as content
  return { fence: false, state: fenceState };
}

/**
 * @param {string} embedPath
 * @returns {{ target: string, meta: string }}
 */
function splitEmbedTarget(embedPath) {
  const pipeIndex = embedPath.indexOf('|');
  if (pipeIndex < 0) {
    return { target: embedPath.trim(), meta: '' };
  }
  return {
    target: embedPath.slice(0, pipeIndex).trim(),
    meta: embedPath.slice(pipeIndex + 1).trim()
  };
}

/**
 * @param {string} target
 * @returns {string}
 */
function stripResourceSuffix(target) {
  const queryIndex = target.indexOf('?');
  const hashIndex = target.indexOf('#');
  const indexes = [queryIndex, hashIndex].filter((index) => index >= 0);
  const suffixIndex = indexes.length > 0 ? Math.min(...indexes) : -1;
  return suffixIndex < 0 ? target : target.slice(0, suffixIndex);
}

/**
 * @param {string} target
 * @returns {boolean}
 */
function isImageEmbedTarget(target) {
  return /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(stripResourceSuffix(target));
}

/**
 * @param {string} meta
 * @returns {{ alt: string, width: string, height: string }}
 */
function parseImageEmbedMeta(meta) {
  const trimmed = meta.trim();
  if (!trimmed) return { alt: '', width: '', height: '' };

  const size = trimmed.match(/^(\d{1,4})(?:\s*x\s*(\d{1,4}))?$/i);
  if (size) {
    return {
      alt: '',
      width: size[1],
      height: size[2] || ''
    };
  }

  return { alt: trimmed, width: '', height: '' };
}

/**
 * @param {string} content
 * @returns {string}
 */
export function preprocessEmbeds(content) {

  const lines = content.replace(/\r/g, '').split('\n');
  const result = [];
  let fenceState = { open: false, char: '', count: 0 };

  for (const line of lines) {
    const { fence, state } = detectFence(line, fenceState);
    if (fence) { fenceState = state; result.push(line); continue; }
    if (fenceState.open) { result.push(line); continue; }
    result.push(line.replace(EMBED_REGEX, (match, embedPath) => {
      const { target, meta } = splitEmbedTarget(embedPath);
      if (!target) return match;

      // Image embeds are leaf resources, so repeated images should render
      // normally instead of being treated as circular Markdown embeds.
      if (isImageEmbedTarget(target)) {
        const safePath = escapeHtml(target);
        const imageMeta = parseImageEmbedMeta(meta);
        const alt = escapeHtml(imageMeta.alt || target);
        const width = imageMeta.width ? ` width="${imageMeta.width}"` : '';
        const height = imageMeta.height ? ` height="${imageMeta.height}"` : '';
        return `<div class="embed-image"><img src="${safePath}" alt="${alt}"${width}${height} /></div>`;
      }

      const safePath = escapeHtml(target);

      // Markdown embed placeholder - will be resolved later
      return `<div class="embed-markdown" data-embed-path="${safePath}"><span class="embed-loading">Loading ${safePath}...</span></div>`;
    }));
  }

  return result.join('\n');
}

/**
 * @param {string} content
 * @returns {string}
 */
export function preprocessTags(content) {
  const lines = content.replace(/\r/g, '').split('\n');
  const result = [];
  let fenceState = { open: false, char: '', count: 0 };
  let rawTagToSkip = null;

  for (const line of lines) {
    // Track fenced code blocks (backtick and tilde)
    const { fence, state } = detectFence(line, fenceState);
    if (fence) { fenceState = state; result.push(line); continue; }
    // Skip code blocks
    if (fenceState.open) { result.push(line); continue; }

    if (rawTagToSkip) {
      result.push(line);
      if (closesRawTag(line, rawTagToSkip)) {
        rawTagToSkip = null;
      }
      continue;
    }

    // Skip tags inside inline code (backtick-delimited segments)
    // Split line by inline code spans, only process non-code parts
    // Also detect <svg>/<style> blocks per-part to avoid false positives in inline code
    const parts = line.split(/(`[^`]+`)/);
    let partRawTag = null;
    const processed = parts.map((part, idx) => {
      // Odd indices are inline code spans — pass through unchanged
      if (idx % 2 === 1) return part;

      if (partRawTag) {
        if (closesRawTag(part, partRawTag)) partRawTag = null;
        return part;
      }

      const rawTag = getRawTagToSkip(part);
      if (rawTag) {
        if (!closesRawTag(part, rawTag) && !/\/\s*>/.test(part)) {
          partRawTag = rawTag;
        }
        return part;
      }
      return part.replace(TAG_REGEX, (match, tag) => {
        // Skip common programming tokens like #include, #define, #ifdef, etc.
        if (/^(include|define|ifdef|ifndef|endif|pragma|undef|if|else|elif|error|warning|line)$/i.test(tag)) {
          return match;
        }
        return `${match.slice(0, -tag.length - 1)}<span class="tag">#${tag}</span>`;
      });
    });
    result.push(processed.join(''));
    // Propagate per-part raw tag state to line-level for cross-line tracking
    if (partRawTag) rawTagToSkip = partRawTag;
  }

  return result.join('\n');
}

// Callout type icons
/** @type {Record<string, string>} */
const CALLOUT_ICONS = {
  note: 'ℹ️',
  info: 'ℹ️',
  warning: '⚠️',
  caution: '⚠️',
  danger: '🔴',
  tip: '💡',
  hint: '💡',
  important: '🔥',
  example: '📋',
  quote: '💬',
  cite: '💬',
  abstract: '📘',
  summary: '📘',
  tldr: '📘',
  todo: '✅',
  success: '✅',
  check: '✅',
  done: '✅',
  question: '❓',
  help: '❓',
  faq: '❓',
  failure: '❌',
  fail: '❌',
  missing: '❌',
  bug: '🐛',
  formula: '📐',
  math: '📐'
};

/**
 * @param {string} content
 * @returns {string}
 */
export function preprocessCallouts(content) {
  const lines = content.replace(/\r/g, '').split('\n');
  const result = [];
  let depth = 0;
  let fenceState = { open: false, char: '', count: 0 };

  for (const line of lines) {
    const prefix = line.match(/^(?:> ?)+/)?.[0] || '';
    const quoteDepth = (prefix.match(/>/g) || []).length;
    const inner = line.slice(prefix.length);
    while (depth > quoteDepth) {
      result.push('\n</div></div>\n');
      depth--;
      fenceState = { open: false, char: '', count: 0 };
    }

    // Strip just the levels used by active callouts. Ordinary blockquotes
    // inside a callout retain their Markdown syntax.
    const body = depth ? line.replace(new RegExp('^(?:> ?){' + depth + '}'), '') : line;
    const { fence, state } = detectFence(body, fenceState);
    fenceState = state;
    const header = !fence && !state.open && quoteDepth > 0 && quoteDepth <= depth + 1
      ? inner.match(CALLOUT_REGEX) : null;
    if (!header) {
      result.push(body);
      continue;
    }

    if (quoteDepth === depth) result.push('\n</div></div>\n');
    depth = quoteDepth;
    const type = header[1].toLowerCase();
    const title = header[2] || type;
    const icon = CALLOUT_ICONS[type] || 'ℹ️';
    result.push(
      '\n<div class="callout callout-' + type + '">',
      '<div class="callout-title"><span class="callout-icon">' + icon + '</span> ' + md.renderInline(title) + '</div>',
      '<div class="callout-content">\n'
    );
  }
  while (depth-- > 0) result.push('\n</div></div>\n');

  return result.join('\n');
}

/**
 * @param {string} content
 * @returns {string}
 */
export function preprocessWikilinks(content) {
  const lines = content.replace(/\r/g, '').split('\n');
  const result = [];
  let fenceState = { open: false, char: '', count: 0 };

  for (const line of lines) {
    const { fence, state } = detectFence(line, fenceState);
    if (fence) { fenceState = state; result.push(line); continue; }
    if (fenceState.open) { result.push(line); continue; }
    // Split by inline code spans, only process non-code parts (like preprocessTags)
    const parts = line.split(/(`[^`]+`)/);
    const processed = parts.map((part, idx) => {
      if (idx % 2 === 1) return part; // inline code — pass through
      return part.replace(WIKILINK_REGEX, (match, page, alias) => {
        const displayText = alias || page;
        const [pageName, ...headingParts] = page.split('#');
        const heading = headingParts.join('#');
        const encodedPage = pageName.split('/').map(s => encodeURIComponent(s)).join('/');
        const fragment = heading ? '#' + encodeURIComponent(headingSlug(heading)) : '';
        const linkPath = (pageName ? '/vault/' + encodedPage : '') + fragment;

        return `[${displayText}](${linkPath})`;
      });
    });
    result.push(processed.join(''));
  }

  return result.join('\n');
}

/**
 * @param {string} content
 * @returns {string}
 */
export function preprocessFootnotes(content) {
  const footnoteRefs = new Map();
  const footnoteDefs = new Map();
  const lines = content.replace(/\r/g, '').split('\n');
  const result = [];

  // First pass: collect all footnote definitions (skip inside code blocks)
  // Supports multi-line definitions (continuation lines indented with 2+ spaces or 1 tab)
  {
    let fenceState = { open: false, char: '', count: 0 };
    let currentId = null;
    let currentText = '';
    for (const line of lines) {
      const { fence, state } = detectFence(line, fenceState);
      if (fence) { fenceState = state; continue; }
      if (fenceState.open) continue;

      const defMatch = line.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
      if (defMatch) {
        // Save previous definition if any
        if (currentId) {
          footnoteDefs.set(currentId, currentText.trim());
        }
        currentId = defMatch[1];
        currentText = defMatch[2];
      } else if (currentId && /^(?:  |\t)/.test(line)) {
        // Continuation line (indented with 2+ spaces or tab) — append to definition
        currentText += ' ' + line.trim();
      } else {
        // Not a continuation — save and reset
        if (currentId) {
          footnoteDefs.set(currentId, currentText.trim());
          currentId = null;
          currentText = '';
        }
      }
    }
    // Save last definition
    if (currentId) {
      footnoteDefs.set(currentId, currentText.trim());
    }
  }

  // Second pass: process content and collect references
  let fenceState2 = { open: false, char: '', count: 0 };
  let skipContinuation = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Track fenced code blocks
    const { fence, state } = detectFence(line, fenceState2);
    if (fence) { fenceState2 = state; result.push(line); skipContinuation = false; continue; }
    if (fenceState2.open) { result.push(line); continue; }

    // Skip footnote definition lines
    if (/^\[\^[^\]]+\]:/.test(line)) {
      skipContinuation = true;
      continue;
    }

    // Skip continuation lines of footnote definitions
    if (skipContinuation && /^(?:  |\t)/.test(line)) {
      continue;
    }
    skipContinuation = false;

    // Replace footnote references with superscript spans (skip inline code)
    const parts = line.split(/(`[^`]+`)/);
    const processed = parts.map((part, idx) => {
      if (idx % 2 === 1) return part; // inline code — pass through
      return part.replace(FOOTNOTE_REF_REGEX, (match, id) => {
        if (footnoteDefs.has(id)) {
          footnoteRefs.set(id, true);
          const safeId = escapeHtml(id);
          return `<sup class="footnote-ref" data-footnote-id="${safeId}"><a href="#footnote-${encodeURIComponent(id)}">[${safeId}]</a></sup>`;
        }
        return match;
      });
    });
    result.push(processed.join(''));
  }

  // Build footnotes section at the end
  // Render footnote definitions through markdown-it for inline formatting
  const footnotes = [];
  for (const [id] of footnoteRefs) {
    const def = footnoteDefs.get(id);
    if (def) {
      const safeId = escapeHtml(id);
      // Use markdown-it to render inline formatting (bold, italic, code, links)
      const renderedDef = md.renderInline(def);
      footnotes.push(`<li id="footnote-${safeId}"><sup>[${safeId}]</sup> ${renderedDef}</li>`);
    }
  }

  if (footnotes.length > 0) {
    result.push('');
    result.push('<div class="footnotes">');
    result.push('<hr>');
    result.push('<ol>');
    result.push(...footnotes);
    result.push('</ol>');
    result.push('</div>');
  }

  return result.join('\n');
}

/**
 * @param {string} content
 * @returns {{frontmatter: object|null, body: string}}
 */
export function parseFrontmatter(content) {
  const match = content.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m);
  if (match?.index !== 0) return { frontmatter: null, body: content };

  try {
    // Keep scalar values (including dates and numeric titles) as written.
    const fields = parseYaml(match[1], { schema: 'failsafe' });
    if (fields !== null && (typeof fields !== 'object' || Array.isArray(fields))) {
      return { frontmatter: null, body: content };
    }
    return { frontmatter: fields, body: content.slice(match[0].length) };
  } catch {
    // Preserve malformed metadata in the document so the reader can see it.
    return { frontmatter: null, body: content };
  }
}

/**
 * @param {string} text
 * @returns {string}
 */
export function headingSlug(text) {
  return text.normalize('NFC').trim().toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s+/g, '-') || 'section';
}

md.core.ruler.after('inline', 'heading_ids', (state) => {
  const used = new Set();
  for (let i = 0; i < state.tokens.length; i++) {
    const token = state.tokens[i];
    if (token.type !== 'heading_open') continue;
    const children = state.tokens[i + 1].children || [];
    const text = children.filter(part => part.type !== 'html_inline').map(part => part.content).join('');
    const base = headingSlug(text);
    let id = base;
    let suffix = 1;
    while (used.has(id)) id = base + '-' + suffix++;
    token.attrSet('id', id);
    used.add(id);
  }
});

// Markdown-it consumes code spans, escapes, and HTML attributes with their own
// rules. Only ordinary inline content at the current cursor can start math.
const inlineMath = /\$(?![\s$])((?:\\[^\n]|[^\\$\x60\n])+?)\$(?![\d$])/y;
const displayMath = /\$\$((?:\\[\s\S]|[^\\$]|\$(?!\$))+?)\$\$/y;
function mathAt(text, pos) {
  const display = text.startsWith('$$', pos);
  const pattern = display ? displayMath : inlineMath;
  pattern.lastIndex = pos;
  const match = pattern.exec(text);
  if (!match || (!display && /\s$/.test(match[1]))) return null;
  // An unmatched price before HTML must not consume its opening dollar.
  if (!display && /^\d[\d,.]*[\s:;!?]/.test(match[1]) &&
      /<[a-z][\w-]*(?:\s+[\w:-]+\s*=|\s*\/?>)/i.test(match[1])) return null;
  return { source: match[0], body: match[1], display, end: pattern.lastIndex };
}

md.inline.ruler.before('escape', 'math', (state, silent) => {
  if (state.src[state.pos] !== '$') return false;
  const math = mathAt(state.src, state.pos);
  if (!math || math.end > state.posMax) return false;
  if (!silent) state.push(math.display ? 'math_display_inline' : 'math_inline', 'span', 0).content = math.body;
  state.pos = math.end;
  return true;
});

function mapMath(text, replace) {
  let output = '';
  let start = 0;
  let cursor = 0;
  while ((cursor = text.indexOf('$', cursor)) !== -1) {
    let slash = cursor;
    while (slash > 0 && text[slash - 1] === '\\') slash--;
    const match = (cursor - slash) % 2 === 0 && mathAt(text, cursor);
    if (!match) { cursor++; continue; }
    output += text.slice(start, cursor) + replace(match);
    start = cursor = match.end;
  }
  return output + text.slice(start);
}

// GFM splits table cells before inline rules run. Hide only pipes belonging to
// formulas, then restore their exact spelling before inline parsing/highlighting.
md.core.ruler.before('block', 'math_table_pipes', (state) => {
  if (!state.src.includes('$') || !state.src.includes('|')) return;
  let marker = 'FEATHERMARKMATHPIPE';
  while (state.src.includes(marker)) marker += '_';
  state.env.mathPipeMarker = marker;
  state.src = state.src.split('\n').map(line => line.includes('|')
    ? mapMath(line, match => match.source.replaceAll('|', marker)) : line).join('\n');
});

md.core.ruler.before('inline', 'restore_math_pipes', (state) => {
  const marker = state.env.mathPipeMarker;
  if (!marker) return;
  for (const token of state.tokens) {
    token.content = token.content.replaceAll(marker, '|');
    token.info = token.info.replaceAll(marker, '|');
  }
  for (const reference of Object.values(state.env.references || {})) {
    reference.href = reference.href.replaceAll(marker, '|');
    reference.title = reference.title.replaceAll(marker, '|');
  }
  delete state.env.mathPipeMarker;
});

// A display formula may span paragraphs, including blank lines in aligned
// equations. Read through the closing delimiter within this Markdown block.
md.block.ruler.before('fence', 'math_display', (state, start, end, silent) => {
  if (state.sCount[start] - state.blkIndent >= 4) return false;
  const line = state.src.slice(state.bMarks[start] + state.tShift[start], state.eMarks[start]).trimEnd();
  if (!line.startsWith('$$') || line.indexOf('$$', 2) >= 0) return false;
  let close = start + 1;
  let last = '';
  while (close < end) {
    const row = state.src.slice(state.bMarks[close] + state.tShift[close], state.eMarks[close]);
    if (row && state.sCount[close] < state.blkIndent) return false;
    if (/(?<!\\)\$\$\s*$/.test(row)) {
      last = row.trimEnd().slice(0, -2);
      break;
    }
    close++;
  }
  if (close === end) return false;
  if (!silent) {
    const token = state.push('math_display', 'div', 0);
    token.content = [line.slice(2), state.getLines(start + 1, close, state.blkIndent, false), last]
      .join('\n').trim();
    token.map = [start, close + 1];
    state.line = close + 1;
  }
  return true;
}, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });

md.renderer.rules.math_inline = (tokens, i) =>
  '<span class="math-inline">' + md.utils.escapeHtml(tokens[i].content) + '</span>';
md.renderer.rules.math_display_inline = (tokens, i) =>
  '<span class="math-display">' + md.utils.escapeHtml(tokens[i].content) + '</span>';
md.renderer.rules.math_display = (tokens, i) =>
  '<div class="math-display">' + md.utils.escapeHtml(tokens[i].content) + '</div>\n';

// Markdown-it leaves complete HTML blocks opaque. Apply the same delimiters
// to their text while preserving attributes, comments and literal elements.
const htmlParts = new RegExp('(' + HTML_TAG_RE.source.slice(1) + ')', 'g');
md.renderer.rules.html_block = (tokens, i) => {
  const html = tokens[i].content;
  if (!html.includes('$')) return html;
  let literal = '';
  return html.split(htmlParts).map((part, index) => {
    if (index % 2 === 1) {
      const tag = part.match(/^<(\/?)(code|pre|script|style|svg|textarea)(?=[\s/>])/i);
      if (tag && !part.endsWith('/>')) {
        const name = tag[2].toLowerCase();
        if (tag[1] && literal === name) literal = '';
        else if (!tag[1] && !literal) literal = name;
      }
      return part;
    }
    if (literal) return part;
    return mapMath(part, math => '<span class="math-' + (math.display ? 'display' : 'inline') +
      '">' + math.body.replaceAll('<', '&lt;') + '</span>');
  }).join('');
};

/**
 * @param {string} content
 * @returns {string}
 */
export function renderMarkdown(content) {
  let processed = preprocessCallouts(content);
  processed = preprocessEmbeds(processed);
  processed = preprocessWikilinks(processed);
  processed = preprocessFootnotes(processed);
  processed = preprocessTags(processed);

  return md.render(processed);
}

/**
 * @param {string} code
 * @param {string} language
 * @returns {string}
 */
export function highlightCode(code, language) {
  if (language && hljs.getLanguage(language)) {
    try {
      return hljs.highlight(code, { language }).value;
    } catch (e) {
      console.error('Highlight error:', e);
    }
  }
  return md.utils.escapeHtml(code);
}

export default md;
