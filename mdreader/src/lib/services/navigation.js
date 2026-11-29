export const isMarkdownPath = (/** @type {string} */ path) => /\.(?:md|markdown)$/i.test(path);

export function isMissingFile(/** @type {unknown} */ error) {
  return (error instanceof Error ? error.message : String(error)).startsWith('File not found:');
}

export function decodeLinkPart(/** @type {string} */ value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

/** @param {string} directory @param {string} name */
export function joinPath(directory, name) {
  return (directory ? directory.replace(/[\\/]$/, '') + '/' : '') + name;
}

/**
 * @param {string} page Decoded Wiki page name.
 * @param {string} directory Directory containing the source document.
 * @param {string} vaultRoot
 * @param {Promise<Array<{name:string,path:string}>>} index
 * @param {(path:string) => Promise<{path:string,content:string}>} read
 */
export async function readWikiPage(page, directory, vaultRoot, index, read) {
  const names = isMarkdownPath(page) ? [page] : [page + '.md', page + '.markdown'];
  const tried = new Set();
  for (const dir of new Set([directory, vaultRoot || directory])) {
    for (const name of names) {
      const path = joinPath(dir, name);
      tried.add(path.replace(/\\/g, '/'));
      try { return await read(path); }
      catch (error) { if (!isMissingFile(error)) throw error; }
    }
  }

  // Explicit paths identify one location. Only bare names have a vault-wide fallback.
  if (!/[\\/]/.test(page)) {
    const files = await index;
    for (const name of names) {
      const match = files.find(file => file.name.toLowerCase() === name.toLowerCase() &&
        !tried.has(file.path.replace(/\\/g, '/')));
      if (match) return read(match.path);
    }
  }
  throw new Error('Page not found in vault: ' + page);
}
