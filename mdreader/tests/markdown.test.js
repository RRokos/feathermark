// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { renderMathInDOM } from '../src/lib/renderer/katex.js';
import { sanitizeMarkdownHtml, svgStrippingConfig } from '../src/lib/renderer/sanitize.js';
import path from 'path';
import {
  renderMarkdown,
  preprocessCallouts,
  preprocessEmbeds,
  preprocessWikilinks,
  preprocessFootnotes,
  preprocessTags,
  parseFrontmatter,
} from '../src/lib/parser/markdown.js';

const sampleDir = path.resolve(import.meta.dirname, '../sample');

// ── Sample file smoke tests ─────────────────────────────────────────

describe('sample files render without error', () => {
  const files = ['basic.md', 'smoke-test.md', 'obsidian-sample.md', 'with-katex.md', 'with-mermaid.md'];

  for (const file of files) {
    it(file, () => {
      const content = fs.readFileSync(path.join(sampleDir, file), 'utf8');
      expect(() => renderMarkdown(content)).not.toThrow();
      const html = renderMarkdown(content);
      expect(html.length).toBeGreaterThan(0);
    });
  }
});

// ── Smoke test feature coverage ─────────────────────────────────────

describe('smoke-test.md feature coverage', () => {
  const content = fs.readFileSync(path.join(sampleDir, 'smoke-test.md'), 'utf8');
  const html = renderMarkdown(content);

  const checks = [
    ['code block',          () => html.includes('code-block')],
    ['mermaid block',       () => html.includes('mermaid-block')],
    ['callout rendered',    () => html.includes('callout-note')],
    ['nested callout',      () => html.includes('callout-warning')],
    ['wikilink converted',  () => html.includes('/vault/')],
    ['embed placeholder',   () => html.includes('embed-')],
    ['footnote ref',        () => html.includes('footnote-ref')],
    ['footnote def',        () => html.includes('class="footnotes"')],
    ['tag rendered',        () => html.includes('class="tag"')],
    ['table rendered',      () => html.includes('<table')],
    ['task list',           () => html.includes('task-list')],
    ['blockquote',          () => html.includes('<blockquote')],
    ['heading',             () => html.includes('<h1')],
    ['strikethrough',       () => html.includes('<s>')],
    ['inline code',         () => html.includes('<code>')],
  ];

  for (const [name, fn] of checks) {
    it(name, fn);
  }
});

// ── Code block isolation: preprocessors must not touch content inside fences ──

describe('code block isolation', () => {
  it('wikilinks inside backtick fence are untouched', () => {
    const md = '```\n[[should not]] become a link\n```';
    expect(preprocessWikilinks(md)).not.toContain('/vault/');
  });

  it('wikilinks inside tilde fence are untouched', () => {
    const md = '~~~\n[[should not]] become a link\n~~~';
    expect(preprocessWikilinks(md)).not.toContain('/vault/');
  });

  it('tags inside backtick fence are untouched', () => {
    const md = '```\n#not-a-tag\n```';
    expect(preprocessTags(md)).not.toContain('class="tag"');
  });

  it('tags inside tilde fence are untouched', () => {
    const md = '~~~\n#not-a-tag\n~~~';
    expect(preprocessTags(md)).not.toContain('class="tag"');
  });

  it('embeds inside backtick fence are untouched', () => {
    const md = '```\n![[image.png]]\n```';
    expect(preprocessEmbeds(md, new Set())).not.toContain('embed-');
  });

  it('embeds inside tilde fence are untouched', () => {
    const md = '~~~\n![[image.png]]\n~~~';
    expect(preprocessEmbeds(md, new Set())).not.toContain('embed-');
  });

  it('footnotes inside backtick fence are untouched', () => {
    const md = '```\n[^1] ref\n[^1]: def\n```';
    expect(preprocessFootnotes(md)).not.toContain('footnote-ref');
  });

  it('footnotes inside tilde fence are untouched', () => {
    const md = '~~~\n[^1] ref\n[^1]: def\n~~~';
    expect(preprocessFootnotes(md)).not.toContain('footnote-ref');
  });

  it('callout inside backtick fence is untouched', () => {
    const md = '```\n> [!note]\n> Not a callout\n```';
    expect(preprocessCallouts(md)).not.toContain('class="callout');
  });

  it('callout inside tilde fence is untouched', () => {
    const md = '~~~\n> [!note]\n> Not a callout\n~~~';
    expect(preprocessCallouts(md)).not.toContain('class="callout');
  });
});

// ── Fence detection edge cases ───────────────────────────────────────

describe('fence detection', () => {
  it('tilde fence renders as code block with syntax highlighting', () => {
    const html = renderMarkdown('~~~sql\nSELECT 1\n~~~');
    expect(html).toContain('hljs-keyword');
    expect(html).toContain('code-block');
  });

  it('multi-backtick fence (5 backticks) wraps 3-backtick content', () => {
    const html = renderMarkdown('`````\ncode with ``` inside\n`````');
    expect(html).toContain('code-block');
    expect(html).toContain('code with');
  });

  it('closing fence must match opener character', () => {
    // tilde open + backtick close → backtick is content
    const html = renderMarkdown('~~~\nfoo\n```\n~~~');
    expect(html).toContain('foo');
    expect(html).toContain('code-block');
  });

  it('closing fence must have >= opener length', () => {
    // 5 backtick open + 3 backtick close → 3 backtick is content
    const html = renderMarkdown('`````\nfoo\n```\n`````');
    expect(html).toContain('foo');
    expect(html).toContain('code-block');
  });

  it('indented opening fence (0-3 spaces) works', () => {
    const html = renderMarkdown('   ```\ncode\n   ```');
    expect(html).toContain('code-block');
  });

  it('4-space indented fence is not a fence (indented code)', () => {
    const html = renderMarkdown('    ```\nnot a fence\n    ```');
    // Should be treated as regular paragraphs, not a code block
    expect(html).not.toContain('code-block');
  });

  it('backtick inside tilde block is content', () => {
    const html = renderMarkdown('~~~\ncode with ``` inside\n~~~');
    expect(html).toContain('code-block');
    expect(html).toContain('code with');
  });

  it('tilde inside backtick block is content', () => {
    const html = renderMarkdown('```\ncode with ~~~ inside\n```');
    expect(html).toContain('code-block');
    expect(html).toContain('code with ~~~');
  });

  it('closing fence with info string is NOT a fence', () => {
    const html = renderMarkdown('```\nfoo\n```js\n```');
    // ```js should be content, not closing
    expect(html).toContain('code-block');
    expect(html).toContain('foo');
    expect(html).toContain('```js');
  });
});

// ── Callout with code blocks ─────────────────────────────────────────

describe('callout with code blocks', () => {
  it('backtick code block inside callout renders correctly', () => {
    const md = '> [!note] Example\n> ```js\n> const x = 1;\n> ```';
    const html = preprocessCallouts(md);
    expect(html).toContain('callout-note');
    expect(html).toContain('const x = 1;');
  });

  it('tilde code block inside callout renders correctly', () => {
    const md = '> [!note] Example\n> ~~~sql\n> SELECT 1;\n> ~~~';
    const html = preprocessCallouts(md);
    expect(html).toContain('callout-note');
    expect(html).toContain('SELECT 1;');
  });
});

// ── CRLF line endings ────────────────────────────────────────────────

describe('Windows CRLF line endings', () => {
  it('backtick fence with \\r\\n', () => {
    const html = renderMarkdown('```js\r\nconsole.log(1)\r\n```');
    expect(html).toContain('code-block');
  });

  it('tilde fence with \\r\\n', () => {
    const html = renderMarkdown('~~~sql\r\nSELECT 1\r\n~~~');
    expect(html).toContain('hljs-keyword');
  });

  it('callout with \\r\\n', () => {
    const html = renderMarkdown('> [!note]\r\n> Hello');
    expect(html).toContain('callout-note');
  });

  it('wikilink with \\r\\n', () => {
    const html = renderMarkdown('[[Page]]\r\n');
    expect(html).toContain('/vault/');
  });

  it('footnote with \\r\\n', () => {
    const html = renderMarkdown('Ref[^1]\r\n\r\n[^1]: Def');
    expect(html).toContain('footnote-ref');
  });

  it('code block isolation with \\r\\n', () => {
    const md = '```markdown\r\nThis [[no]] link\r\n```\r\nAfter';
    const html = preprocessWikilinks(md);
    expect(html).not.toContain('/vault/');
  });
});

// ── Regression: existing features still work ─────────────────────────

describe('regression', () => {
  it('basic backtick code block', () => {
    const html = renderMarkdown('```js\nconsole.log("hello")\n```');
    expect(html).toContain('code-block');
    expect(html).toContain('hljs');
  });

  it('mermaid block', () => {
    const html = renderMarkdown('```mermaid\ngraph TD\n  A-->B\n```');
    expect(html).toContain('mermaid-block');
  });

  it('inline math', () => {
    const html = renderMarkdown('$x^2$');
    expect(html).toContain('x^2');
  });

  it('block math', () => {
    const html = renderMarkdown('$$\n\\int_0^1 f(x) dx\n$$');
    expect(html).toContain('\\int');
  });

  it('wikilink with alias', () => {
    const html = renderMarkdown('[[Page|Display]]');
    expect(html).toContain('/vault/');
    expect(html).toContain('Display');
  });

  it('callout rendering', () => {
    const html = renderMarkdown('> [!warning]\n> Danger!');
    expect(html).toContain('callout-warning');
    expect(html).toContain('Danger!');
  });

  it('nests the inner callout, then resumes the outer body', () => {
    const md = '> [!note] Outer\n> Content\n>\n> > [!warning] Inner\n> > **Inner** content\n>\n> Outer again';
    const html = renderMarkdown(md);
    expect(html).toMatch(/callout-note[\s\S]*callout-warning[\s\S]*<strong>Inner<\/strong> content/);
    expect(html).toMatch(/<\/div><\/div>\s*<p>Outer again<\/p>\s*<\/div><\/div>/);
  });

  it('footnote with multiline definition', () => {
    const md = 'Text[^1].\n\n[^1]: First line\n  continuation line';
    const html = renderMarkdown(md);
    expect(html).toContain('footnote-ref');
    expect(html).toContain('footnotes');
  });

  it('task list', () => {
    const html = renderMarkdown('- [x] Done\n- [ ] Todo');
    expect(html).toContain('task-list');
  });

  it('table', () => {
    const html = renderMarkdown('| A | B |\n|---|---|\n| 1 | 2 |');
    expect(html).toContain('<table');
  });

  it('frontmatter is parsed and stripped', () => {
    const result = parseFrontmatter('---\ntitle: Test\n---\nBody');
    expect(result.frontmatter).toEqual({ title: 'Test' });
    expect(result.body).toBe('Body');
  });
});

// ── PR #2: SVG/style raw tag skip ────────────────────────────────────

describe('SVG/style tag skip in preprocessTags', () => {
  it('tags inside <svg> block are not processed', () => {
    const md = '<svg>\n<circle fill="#ff0000" />\n</svg>\n#real-tag';
    const html = preprocessTags(md);
    expect(html).not.toContain('#ff0000</span>'); // hex color NOT a tag
    expect(html).toContain('class="tag">#real-tag</span>'); // real tag after svg
  });

  it('tags inside <style> block are not processed', () => {
    const md = '<style>\n.btn { color: #2563eb; }\n</style>\n#real-tag';
    const html = preprocessTags(md);
    expect(html).not.toContain('#2563eb</span>'); // hex color untouched
    expect(html).toContain('class="tag">#real-tag</span>');
  });

  it('self-closing svg is not treated as block', () => {
    const md = '<svg />\n#real-tag';
    const html = preprocessTags(md);
    expect(html).toContain('class="tag">#real-tag</span>');
  });

  it('<svg> inside inline code does NOT trigger raw tag skip', () => {
    const md = '`<svg>` #tag should render';
    const html = preprocessTags(md);
    expect(html).toContain('class="tag">#tag</span>');
  });

  it('<style> inside inline code does NOT trigger raw tag skip', () => {
    const md = '`<style>` #tag should render';
    const html = preprocessTags(md);
    expect(html).toContain('class="tag">#tag</span>');
  });
});

// ── PR #2: Embed meta parsing ────────────────────────────────────────

describe('embed meta parsing', () => {
  it('image embed with size', () => {
    const html = preprocessEmbeds('![[photo.png|200x100]]', new Set());
    expect(html).toContain('width="200"');
    expect(html).toContain('height="100"');
  });

  it('image embed with alt text', () => {
    const html = preprocessEmbeds('![[photo.png|My Photo]]', new Set());
    expect(html).toContain('alt="My Photo"');
  });

  it('SVG embed treated as image', () => {
    const html = preprocessEmbeds('![[icon.svg]]', new Set());
    expect(html).toContain('embed-image');
    expect(html).toContain('img src');
  });

  it('markdown embed is placeholder', () => {
    const html = preprocessEmbeds('![[note]]', new Set());
    expect(html).toContain('embed-markdown');
    expect(html).toContain('data-embed-path');
  });
});

describe('Markdown links and headings', () => {
  it('builds matching fragments for same-note and cross-note wiki links', () => {
    const html = renderMarkdown('[[#实验 结果]] [[Notes#实验 结果|查看]]\n\n## 实验 **结果**');
    const fragment = encodeURIComponent('实验-结果');
    expect(html).toContain('id="实验-结果"');
    expect(html).toContain('href="#' + fragment + '"');
    expect(html).toContain('href="/vault/Notes#' + fragment + '"');
  });

  it('deduplicates heading ids per document, including explicit suffix collisions', () => {
    const html = renderMarkdown('# File\n\n# File-1\n\n# File\n\n# File');
    expect([...html.matchAll(/id="(.*?)"/g)].map(match => match[1]))
      .toEqual(['file', 'file-1', 'file-2', 'file-3']);
    expect(renderMarkdown('# File')).toContain('id="file"');
  });

  it('emits a keyboard-accessible link to the footnote definition', () => {
    const html = renderMarkdown('See[^source].\n\n[^source]: Notes');
    expect(html).toContain('<a href="#footnote-source">[source]</a>');
    expect(html).toContain('<li id="footnote-source">');
  });

  it('retains both copies of a sibling note embed for recursive processing', () => {
    const html = renderMarkdown('![[A.md]]\n\n![[A.md]]');
    expect(html.match(/data-embed-path="A\.md"/g)).toHaveLength(2);
    expect(html).not.toContain('Circular');
  });
});

describe('YAML metadata', () => {
  it('reads Obsidian block and flow lists without losing literal scalar values', () => {
    const result = parseFrontmatter('---\r\ntags:\r\n  - research\r\n  - 实验\r\naliases: ["One, two", "My note"]\r\ntitle: 001\r\n---\r\nBody');
    expect(result).toEqual({
      frontmatter: {tags: ['research', '实验'], aliases: ['One, two', 'My note'], title: '001'},
      body: 'Body'
    });
  });

  it('leaves malformed metadata visible and only recognizes a leading header', () => {
    for (const source of ['---\ntags: [unclosed\n---\nBody', 'Body\n---\ntitle: Other\n---\n']) {
      expect(parseFrontmatter(source)).toEqual({frontmatter: null, body: source});
    }
  });
});

describe('math delimiter scope', () => {
  it('keeps headings and paragraph boundaries between ordinary dollar amounts', () => {
    const html = renderMarkdown('Ticket $10.\n\n## Rates\n\nFull price $20.');
    expect(html).toBe('<p>Ticket $10.</p>\n<h2 id="rates">Rates</h2>\n<p>Full price $20.</p>\n');
  });

  it('distinguishes currency, escaped dollars and code from numeric formulas', () => {
    const html = renderMarkdown('Costs $10 to $20. Math $20$. Literal \\$x\\$ or \x60$y$\x60.\n\n~~~text\n$z$\n~~~');
    expect(html.match(/class="math-inline"/g)).toHaveLength(1);
    expect(html).toContain('<span class="math-inline">20</span>');
    expect(html).toContain('Literal $x$ or <code>$y$</code>');
    expect(html).toContain('<code>$z$');
  });

  it('preserves TeX escapes and raw comparisons through HTML rendering', () => {
    const html = renderMarkdown('Inline $x < y$.\n\n$$\n\\left\\{x & y\\right\\}\n\n+1\n$$');
    expect(html).toContain('<span class="math-inline">x &lt; y</span>');
    expect(html).toContain('<div class="math-display">\\left\\{x &amp; y\\right\\}\n\n+1</div>');
    expect(renderMarkdown('<img alt="$x$" src="photo.jpg">')).not.toContain('math-inline');
  });

  it('recognizes multiline display formulas with delimiters on content-bearing lines', () => {
    const html = renderMarkdown('$$x < 3\n\n+ y$$');
    expect(html).toContain('<div class="math-display">x &lt; 3');
    expect(html).toContain('+ y</div>');
  });

  it('keeps both absolute-value and norm operators inside a single table cell', () => {
    const html = renderMarkdown('| Formula | Value |\n|---|---|\n| $|x|$ | $\\|v\\|$ |');
    expect(html).toContain('<td><span class="math-inline">|x|</span></td>');
    expect(html).toContain('<td><span class="math-inline">\\|v\\|</span></td>');
  });

  it('recognizes math in raw HTML text, preserving attributes and code examples', () => {
    const html = renderMarkdown('<div title="$attribute$">$a &lt; b$ <code>$example$</code></div>');
    expect(html).toContain('title="$attribute$"');
    expect(html).toContain('<span class="math-inline">a &lt; b</span>');
    expect(html).toContain('<code>$example$</code>');
  });

  it('does not pair a price with a dollar in later code or an HTML attribute', () => {
    for (const following of ['\x60$code$\x60', '<span title="$attr$">ok</span>', '<code>$literal$</code>']) {
      const html = renderMarkdown('Price $20. Literal \\$draft\\$ or ' + following + '. Formula $x<5$.');
      const article = document.createElement('article');
      article.innerHTML = sanitizeMarkdownHtml(html, svgStrippingConfig);
      renderMathInDOM(article);
      expect(article.querySelectorAll('.katex')).toHaveLength(1);
      expect(article.querySelector('annotation')?.textContent).toBe('x<5');
      expect(article.textContent).toContain('Price $20. Literal $draft$');
      if (following.includes('code')) expect(article.querySelector('code')?.textContent).toMatch(/^\$(code|literal)\$$/);
      if (following.includes('title=')) expect(article.querySelector('[title]')?.getAttribute('title')).toBe('$attr$');
    }
  });
});
