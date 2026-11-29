# Feathermark

> 羽墨 — A lightweight Markdown reader for Obsidian vaults

![Feathermark](logo.png)

**Feathermark** is a Windows desktop Markdown reader built with **Tauri 2 + Svelte**. Open a single note or an Obsidian vault to read formulas, Mermaid diagrams, callouts and linked notes.

[中文文档](README_CN.md)

## ✨ Features

- 📖 **Obsidian syntax support** — Callouts (28 types), `[[wikilinks]]`, `[[#Heading]]` self-links, `![[embeds]]`, footnotes, tags, task lists
- 📐 **KaTeX math** — Inline `$...$` and block `$$...$$` formulas
- 📊 **Mermaid diagrams** — Render flowcharts and sequence diagrams in code blocks marked `mermaid`. Diagrams follow the reader's light or dark theme.
- 🖼️ **SVG rendering** — Optional inline SVG support with security toggle (default off)
- 🔍 **Full-text search** — Press Ctrl+Shift+F to search Markdown files in the open vault. Search returns up to 100 matching lines and skips files larger than 10 MiB.
- 📝 **External editor** — Open files in Notepad (default), VS Code, Notepad++, or any editor with one click
- 🗂️ **Optional tabs** — Browse multiple files in browser-style tabs
- 🪟 **Multi-window** — With Feathermark set as the file's default app, double-click another `.md` or `.markdown` file in File Explorer to open it in a new foreground window. Recent files and vaults are shared across windows.
- 🌙 **Dark mode** — Toggle with one click (top toolbar and sidebar controls remain visible)
- 🎨 **Custom accent color** — 12 presets + custom color picker
- 🔎 **Interface zoom** — Ctrl/Cmd + `+`/`-`/`0` or mouse wheel to scale UI (85%–115%)
- 🔗 **Vault-wide wikilink resolution** — Use **Open Folder** to select your vault. `[[Page]]` looks in the note's directory first, then the vault root, then other folders in the vault. `[[folder/Page]]` follows the specified path.
- 🔎 **In-document search** — Ctrl+F to find text within the current document
- 🔒 **HTML rendering** — Feathermark sanitizes note HTML with DOMPurify before displaying it.
- 🧪 **Tested** — Vitest regression tests and Markdown sample checks run in GitHub Actions

## 📦 Install on Windows x64 (v0.1.7)

| File | Description |
|------|-------------|
| [Setup (.exe)](https://github.com/RRokos/feathermark/releases/download/v0.1.7/Feathermark_0.1.7_x64-setup.exe) | Recommended for most users. Installs Feathermark and registers it as an app for Markdown files. |
| [Windows Installer (.msi)](https://github.com/RRokos/feathermark/releases/download/v0.1.7/Feathermark_0.1.7_x64_en-US.msi) | For managed deployments with Windows Installer. |
| [Portable (.exe)](https://github.com/RRokos/feathermark/releases/download/v0.1.7/Feathermark.exe) | Download and run directly. |

[Latest release and release notes](https://github.com/RRokos/feathermark/releases/latest)

## ✨ Supported syntax

| Syntax | Example |
|--------|---------|
| Math | `$E=mc^2$` and `$$\int_0^1 x\,dx$$` |
| Mermaid | Use `mermaid` as the language of a fenced code block. |
| Callouts | `> [!note]`, `> [!warning]`, etc. — 28 types, with nesting and custom titles |
| Wikilinks | `[[Page]]`, `[[Page\|Alias]]`, `[[Page#Heading]]`, `[[#Heading]]` |
| Embeds | `![[image.png]]`, `![[note.md]]`, `![[image.png\|200x100]]` (size), `![[image.png\|Alt text]]` (alt text) |
| Footnotes | `[^1]` reference (clickable) + `[^1]: definition` |
| Tags | `#tag`, `#nested/tag` (skipped inside inline code and inside SVG/style blocks) |
| Task lists | `- [x] done`, `- [ ] todo` |
| Frontmatter | YAML properties, including lists such as `tags` and `aliases`, appear above the note. |
| Fences | Tilde (`~~~sql`) and multi-backtick (5+ backticks wrapping 3-backtick content) |

## 📖 Settings

- **External editor** — Default is Notepad; pick VS Code, Notepad++, or any `.exe`.
- **Tabs** — Enable browser-style tabs across the top.
- **Mermaid fit** — Fit diagrams to text width or keep original size with horizontal scroll.
- **SVG rendering** — Enable this to display inline `<svg>` markup in a note. The setting defaults to off. SVG image files and Mermaid diagrams display independently of this setting.
- **UI scale** — 85% – 115% in 5% steps (same range as the Ctrl/Cmd +/-/0 shortcuts).
- **Accent color** — 12 presets or pick a custom color.
- **Reset Defaults** — Restores the preferences in the settings panel and keeps your recent files and vaults.

The settings modal is scrollable so every option stays reachable on smaller viewports.

## 🛠️ Build from Source

The Windows build has been verified with Node.js 24.16 and Rust 1.97 (MSVC toolchain).

```bash
git clone https://github.com/RRokos/feathermark.git
cd feathermark/mdreader
npm ci
npm run tauri build
```

The output will be in `src-tauri/target/release/bundle/`.

For development:

```bash
npm run tauri dev      # dev mode with hot reload
```

Run the test suite locally:

```bash
npm test           # Vitest regression tests
npm run test:smoke # Markdown sample checks
npm run check      # svelte-check (type checking)
npm run build      # frontend production build
```

GitHub Actions runs these checks on pushes and pull requests to main (`.github/workflows/ci.yml`).

To run the desktop backend tests locally from `mdreader`, use `cargo test --manifest-path src-tauri/Cargo.toml --lib --locked`.

## 🏗️ Tech Stack

| Component | Technology |
|-----------|-----------|
| Desktop framework | Tauri 2 |
| Frontend | Svelte (SvelteKit) |
| Markdown parser | markdown-it + markdown-it-task-lists |
| Math rendering | KaTeX |
| Diagrams | Mermaid 11 |
| Code highlighting | highlight.js |
| HTML sanitization | DOMPurify |

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| Ctrl+F | Find in current document |
| Ctrl+Shift+F | Search across vault |
| Ctrl+`+`/`-`/`0` | Zoom in / out / reset |
| Ctrl+Mouse Wheel | Zoom in/out |
| Esc | Close find bar / settings |

## 📄 License

MIT
