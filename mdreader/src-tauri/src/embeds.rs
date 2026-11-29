use std::collections::HashMap;
use std::path::{Path, PathBuf};

#[derive(Default)]
pub(crate) struct EmbedAccess {
    documents: HashMap<PathBuf, OpenDocument>,
    pub vault: Option<PathBuf>,
}

struct OpenDocument {
    path: PathBuf,
    directory: PathBuf,
}

pub(crate) fn is_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("md") || ext.eq_ignore_ascii_case("markdown"))
}

impl EmbedAccess {
    pub fn register(&mut self, document: &Path) {
        if let Some(parent) = document.parent() {
            if let (Ok(path), Ok(directory)) =
                (dunce::canonicalize(document), dunce::canonicalize(parent))
            {
                self.documents
                    .insert(document.to_owned(), OpenDocument { path, directory });
            }
        }
    }

    pub fn resolve(
        &self,
        document: &Path,
        ancestors: &[PathBuf],
        target: &Path,
    ) -> Result<PathBuf, String> {
        // Only direct opens register documents. Nested reads never expand the window's scope.
        let document = self
            .documents
            .get(document)
            .ok_or("Document is not open in this window")?;
        // Resolve the selected directory independently: a symlinked note must not grant
        // access to siblings of its target outside the directory selected by the user.
        let directory = document.directory.as_path();
        let root = self
            .vault
            .as_deref()
            .filter(|vault| directory.starts_with(vault))
            .unwrap_or(directory);
        let base = ancestors
            .last()
            .and_then(|p| p.parent())
            .unwrap_or(directory);
        let candidate = base.join(target);
        let resolved = if target.extension().is_none() {
            match dunce::canonicalize(candidate.with_extension("md")) {
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                    dunce::canonicalize(candidate.with_extension("markdown"))
                }
                result => result,
            }
        } else if is_markdown(&candidate) {
            dunce::canonicalize(candidate)
        } else {
            return Err("Only Markdown notes can be embedded".into());
        }
        .map_err(|e| e.to_string())?;
        if !resolved.starts_with(root) || !is_markdown(&resolved) || !resolved.is_file() {
            return Err("Embed is outside this note's permitted Markdown files".into());
        }
        if resolved == document.path || ancestors.contains(&resolved) {
            return Err("Circular embed detected".into());
        }
        Ok(resolved)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn embedded_notes_follow_their_branch_and_the_open_document_scope() {
        let workspace = tempfile::tempdir().unwrap();
        let vault = workspace.path().join("vault");
        let folder = vault.join("notes");
        fs::create_dir_all(&folder).unwrap();
        let document = folder.join("start.md");
        let child = folder.join("child.MD");
        let sibling = vault.join("another.markdown");
        let same_name = vault.join("start.md");
        let outside = workspace.path().join("unrelated.md");
        let text = folder.join("other.txt");
        for file in [&document, &child, &sibling, &same_name, &outside, &text] {
            fs::write(file, "sample").unwrap();
        }
        let mut access = EmbedAccess::default();
        assert!(access
            .resolve(&document, &[], Path::new("child.MD"))
            .is_err());
        access.register(&document);
        let resolved = access
            .resolve(&document, &[], Path::new("child.MD"))
            .unwrap();
        assert_eq!(
            access
                .resolve(&document, &[], Path::new("child.MD"))
                .unwrap(),
            resolved
        );
        assert!(access
            .resolve(&document, &[], Path::new("../another"))
            .is_err());
        access.vault = Some(dunce::canonicalize(&vault).unwrap());
        assert_eq!(
            access
                .resolve(&document, &[], Path::new("../start"))
                .unwrap(),
            dunce::canonicalize(&same_name).unwrap()
        );
        let other = access
            .resolve(&document, &[resolved], Path::new("../another"))
            .unwrap();
        assert_eq!(other, dunce::canonicalize(&sibling).unwrap());
        assert_eq!(
            access
                .resolve(&document, &[other], Path::new("notes/./start"))
                .unwrap_err(),
            "Circular embed detected"
        );
        assert!(access.resolve(&document, &[], &outside).is_err());
        assert!(access.resolve(&document, &[], &text).is_err());
        assert!(access.resolve(&child, &[], Path::new("start.md")).is_err());
    }

    #[cfg(any(unix, windows))]
    #[test]
    fn a_link_to_another_directory_does_not_extend_the_scope() {
        #[cfg(unix)]
        use std::os::unix::fs::symlink as link_file;
        #[cfg(windows)]
        use std::os::windows::fs::symlink_file as link_file;

        let workspace = tempfile::tempdir().unwrap();
        let vault = workspace.path().join("vault");
        fs::create_dir(&vault).unwrap();
        let external = workspace.path().join("external");
        fs::create_dir(&external).unwrap();
        let outside = external.join("sample.md");
        let note = vault.join("note.md");
        let link = vault.join("link.md");
        fs::write(&outside, "external sample").unwrap();
        fs::write(&note, "inside sample").unwrap();
        #[cfg(windows)]
        assert!(std::process::Command::new("cmd.exe")
            .current_dir(&vault)
            .args(["/d", "/c", "mklink", "/J", "linked-folder", r"..\external"])
            .output()
            .unwrap()
            .status
            .success());
        #[cfg(unix)]
        std::os::unix::fs::symlink(&external, vault.join("linked-folder")).unwrap();
        let mut access = EmbedAccess::default();
        access.register(&note);
        assert!(access
            .resolve(&note, &[], Path::new("linked-folder/sample.md"))
            .is_err());

        let result = link_file(&outside, &link);
        #[cfg(windows)]
        if result.as_ref().err().and_then(|e| e.raw_os_error()) == Some(1314) {
            // Windows requires developer mode or the symbolic-link privilege.
            return;
        }
        result.unwrap();
        assert!(access.resolve(&note, &[], &link).is_err());
        access.register(&link);
        assert_eq!(
            access.resolve(&link, &[], Path::new("note.md")).unwrap(),
            dunce::canonicalize(&note).unwrap()
        );
        assert!(access
            .resolve(&link, &[], Path::new("../external/sample.md"))
            .is_err());
    }
}
