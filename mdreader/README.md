# Feathermark

Feathermark is a lightweight desktop Markdown reader built with `Tauri 2 + Svelte`.
It is focused on fast reading of Obsidian-style notes, not note editing.

## Features

- Obsidian-flavored Markdown rendering
- Wikilinks: `[[Page]]`, `[[Page|Alias]]`, `[[Page#Heading]]`, `[[#Heading]]`
- Embeds: `![[note]]`, `![[note.md]]`, `![[image.png]]`
- Local image resolution for both normal Markdown images and Obsidian image embeds
- Relative links and embeds, with vault-wide note lookup when a folder is open
- KaTeX math rendering for inline and block formulas
- Mermaid diagram rendering
- Callouts, footnotes, tags, task lists, tables, code highlighting
- Vault-wide search
- External editor integration
- Optional browser-style tabs
- Multi-window open

## Vault Behavior

When you open a file directly, relative links and images resolve from the note's directory. Embedded notes can refer to files within that directory and its subdirectories.

Choose **Open Folder** to set the vault root for the current window. A wikilink such as `[[Page]]` looks for the note alongside the source file first, then at the vault root, then elsewhere in the vault. Links with an explicit path such as `[[research/Page]]` use that path. Nested embeds resolve relative to the note that contains them.

## Supported Syntax

- Math: `$...$`, `$$...$$`
- Mermaid fenced blocks: ```` ```mermaid ````
- Callouts: `> [!note]`, `> [!warning]`, `> [!tip]`, etc.
- Wikilinks and heading links
- Embeds for notes and images
- Footnotes
- Tags
- Task lists
- Frontmatter display

## Keyboard Shortcuts

- `Ctrl+F`: find in current document
- `Ctrl+Shift+F`: focus vault search
- `Esc`: close find bar or modal

## Build

The Windows build has been verified with Node.js 24.16 and Rust 1.97 (MSVC toolchain). Run these commands from the `mdreader` directory.

```bash
npm ci
npm test
npm run test:smoke
npm run check
cargo test --manifest-path src-tauri/Cargo.toml --lib --locked
npm run tauri build
```

## Output

Tauri bundles are produced under:

```text
src-tauri/target/release/bundle/
```

## Notes

- The app is a reader, not an editor
- External editor launch is configurable in Settings
- Mermaid diagrams can keep original width or fit the text column

## License

MIT
