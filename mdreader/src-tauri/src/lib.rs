mod embeds;
use embeds::{EmbedAccess, is_markdown};
use log::{info, error};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::thread;
use notify::{Watcher, RecommendedWatcher, RecursiveMode, Event, Config};
use tauri::{Manager, Emitter, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use std::process::Command as StdCommand;

#[derive(Debug, Serialize, Deserialize)]
pub struct FileResult {
    pub content: String,
    pub path: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct MarkdownFileEntry {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SearchResult {
    pub path: String,
    pub file_name: String,
    pub line_number: usize,
    pub line_text: String,
}

pub struct AppState {
    pub pending_file_path: Mutex<Option<String>>,
    watchers: Mutex<HashMap<String, RecommendedWatcher>>,
    embed_access: Mutex<HashMap<String, EmbedAccess>>,
    pub window_counter: AtomicU64,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            pending_file_path: Mutex::new(None),
            watchers: Mutex::new(HashMap::new()),
            embed_access: Mutex::new(HashMap::new()),
            window_counter: AtomicU64::new(0),
        }
    }
}

#[tauri::command]
fn read_file(window: tauri::Window, state: State<'_, AppState>, path: String) -> Result<FileResult, String> {
    info!("Reading file: {}", path);

    let path_buf = if PathBuf::from(&path).is_absolute() {
        PathBuf::from(&path)
    } else {
        match std::env::current_dir() {
            Ok(cwd) => cwd.join(&path),
            Err(e) => return Err(format!("Failed to get current directory: {}", e)),
        }
    };

    if !path_buf.exists() {
        error!("File not found: {}", path_buf.display());
        return Err(format!("File not found: {}", path));
    }

    if !path_buf.is_file() {
        error!("Path is not a file: {}", path_buf.display());
        return Err(format!("Path is not a file: {}", path));
    }

    match fs::read_to_string(&path_buf) {
        Ok(content) => {
            info!("Successfully read file: {} ({} bytes)", path_buf.display(), content.len());
            state.embed_access.lock().unwrap_or_else(|e| e.into_inner())
                .entry(window.label().to_owned()).or_default().register(&path_buf);
            Ok(FileResult {
                content,
                path: path_buf.to_string_lossy().to_string(),
            })
        }
        Err(e) => {
            error!("Failed to read file {}: {}", path_buf.display(), e);
            Err(format!("Failed to read file: {}", e))
        }
    }
}

#[tauri::command]
fn read_embed_file(
    window: tauri::Window, state: State<'_, AppState>,
    document_path: PathBuf, ancestors: Vec<PathBuf>, target: PathBuf,
) -> Result<FileResult, String> {
    let access = state.embed_access.lock().unwrap_or_else(|e| e.into_inner());
    let scope = access.get(window.label()).ok_or("No document is open in this window")?;
    let path = scope.resolve(&document_path, &ancestors, &target)?;
    drop(access);
    Ok(FileResult {
        content: fs::read_to_string(&path).map_err(|e| e.to_string())?,
        path: path.to_string_lossy().into_owned(),
    })
}

#[tauri::command]
fn read_directory(path: String) -> Result<Vec<DirEntry>, String> {
    info!("Reading directory: {}", path);

    let path_buf = PathBuf::from(&path);

    if !path_buf.exists() {
        error!("Directory not found: {}", path_buf.display());
        return Err(format!("Directory not found: {}", path));
    }

    if !path_buf.is_dir() {
        error!("Path is not a directory: {}", path_buf.display());
        return Err(format!("Path is not a directory: {}", path));
    }

    let mut entries: Vec<DirEntry> = Vec::new();

    match fs::read_dir(&path_buf) {
        Ok(dir) => {
            for entry in dir {
                if let Ok(entry) = entry {
                    let file_name = entry.file_name().to_string_lossy().to_string();
                    // Skip hidden files/directories
                    if file_name.starts_with('.') {
                        continue;
                    }

                    let entry_path = entry.path();
                    let is_dir = entry_path.is_dir();

                    entries.push(DirEntry {
                        name: file_name,
                        path: entry_path.to_string_lossy().to_string(),
                        is_dir,
                    });
                }
            }
        }
        Err(e) => {
            error!("Failed to read directory {}: {}", path_buf.display(), e);
            return Err(format!("Failed to read directory: {}", e));
        }
    }

    // Sort: directories first, then files, both alphabetically
    entries.sort_by(|a, b| {
        match (a.is_dir, b.is_dir) {
            (true, false) => std::cmp::Ordering::Less,
            (false, true) => std::cmp::Ordering::Greater,
            _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
        }
    });

    info!("Read {} entries from directory: {}", entries.len(), path_buf.display());
    Ok(entries)
}

#[tauri::command]
fn get_pending_file_path(state: State<'_, AppState>) -> Option<String> {
    let mut pending = state.pending_file_path.lock().unwrap_or_else(|e| e.into_inner());
    pending.take()
}

const MAX_DIR_DEPTH: usize = 20;
const MAX_SEARCH_FILE_SIZE: u64 = 10 * 1024 * 1024; // 10 MB
const MAX_COLLECTED_FILES: usize = 10_000;

fn collect_markdown_files(dir: &PathBuf, results: &mut Vec<MarkdownFileEntry>, depth: usize) {
    if depth > MAX_DIR_DEPTH || results.len() >= MAX_COLLECTED_FILES {
        return;
    }
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();

        // Skip hidden
        if name.starts_with('.') {
            continue;
        }

        // Skip symlinks to prevent loops
        if path.is_symlink() {
            continue;
        }

        if path.is_dir() {
            collect_markdown_files(&path, results, depth + 1);
        } else if is_markdown(&path) {
            results.push(MarkdownFileEntry {
                name,
                path: path.to_string_lossy().to_string(),
            });
        }
    }
}

#[tauri::command]
fn list_markdown_files(window: tauri::Window, state: State<'_, AppState>, root: String) -> Result<Vec<MarkdownFileEntry>, String> {
    info!("Listing markdown files in: {}", root);

    let root_path = PathBuf::from(&root);
    if !root_path.is_dir() {
        return Err(format!("Not a directory: {}", root));
    }
    let vault = dunce::canonicalize(&root_path).map_err(|e| e.to_string())?;
    state.embed_access.lock().unwrap_or_else(|e| e.into_inner())
        .entry(window.label().to_owned()).or_default().vault = Some(vault);

    let mut results: Vec<MarkdownFileEntry> = Vec::new();
    collect_markdown_files(&root_path, &mut results, 0);

    // Sort alphabetically by name
    results.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    info!("Found {} markdown files", results.len());
    Ok(results)
}

#[tauri::command]
fn search_files(root: String, query: String) -> Result<Vec<SearchResult>, String> {
    info!("Searching for '{}' in: {}", query, root);

    let root_path = PathBuf::from(&root);
    if !root_path.is_dir() {
        return Err(format!("Not a directory: {}", root));
    }

    let query_lower = query.to_lowercase();
    let mut results: Vec<SearchResult> = Vec::new();
    let mut md_files: Vec<MarkdownFileEntry> = Vec::new();
    collect_markdown_files(&root_path, &mut md_files, 0);

    for file_entry in &md_files {
        if results.len() >= 100 {
            break;
        }

        // Skip files larger than limit to prevent memory spikes
        if let Ok(meta) = fs::metadata(&file_entry.path) {
            if meta.len() > MAX_SEARCH_FILE_SIZE {
                continue;
            }
        }

        if let Ok(content) = fs::read_to_string(&file_entry.path) {
            for (i, line) in content.lines().enumerate() {
                if results.len() >= 100 {
                    break;
                }
                if line.to_lowercase().contains(&query_lower) {
                    results.push(SearchResult {
                        path: file_entry.path.clone(),
                        file_name: file_entry.name.clone(),
                        line_number: i + 1,
                        line_text: line.trim().to_string(),
                    });
                }
            }
        }
    }

    info!("Found {} search results", results.len());
    Ok(results)
}

#[tauri::command]
fn watch_file(window: tauri::Window, path: String, state: State<'_, AppState>) -> Result<(), String> {
    info!("Starting to watch file: {} (window: {})", path, window.label());

    let watched_path = dunce::canonicalize(&path).map_err(|e| e.to_string())?;
    let directory = watched_path.parent().ok_or("File has no parent directory")?.to_owned();
    let label = window.label().to_owned();
    let mut watcher = RecommendedWatcher::new(
        move |res: Result<Event, notify::Error>| {
            if let Ok(event) = res {
                if matches!(event.kind, notify::EventKind::Create(_) | notify::EventKind::Modify(_) | notify::EventKind::Remove(_))
                    && event.paths.contains(&watched_path)
                {
                    let _ = window.emit_to(window.label(), "file-changed", &path);
                }
            }
        },
        Config::default(),
    ).map_err(|e| e.to_string())?;
    // Observe the directory so saving via rename/replacement keeps the subscription alive.
    watcher.watch(&directory, RecursiveMode::NonRecursive).map_err(|e| e.to_string())?;
    state.watchers.lock().unwrap_or_else(|e| e.into_inner()).insert(label, watcher);
    Ok(())
}

#[tauri::command]
fn unwatch_file(window: tauri::Window, state: State<'_, AppState>) {
    state.watchers.lock().unwrap_or_else(|e| e.into_inner()).remove(window.label());
}

/// Validate an editor command string to prevent command injection.
///
/// Allows:
/// - Simple commands on PATH (e.g. `code`, `notepad++`)
/// - Full paths (e.g. `C:\Program Files\VS Code\Code.exe`)
///
/// Rejects:
/// - Shell metacharacters: `| & ; ` ( ) { } < > $ " ' \`
/// - Control characters: newline, tab, carriage return
/// - Strings longer than 260 characters (MAX_PATH on Windows)
const MAX_EDITOR_LEN: usize = 260;

fn is_safe_editor(editor: &str) -> bool {
    if editor.len() > MAX_EDITOR_LEN {
        return false;
    }
    const BLOCKED: &[char] = &[
        '|', '&', ';', '`', '(', ')', '{', '}', '<', '>',
        '$', '"', '\'', '\n', '\r', '\t',
    ];
    !editor.chars().any(|c| BLOCKED.contains(&c))
}

#[tauri::command]
fn open_in_editor(path: String, editor: String) -> Result<(), String> {
    info!("Opening {} with editor: {}", path, editor);

    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() {
        return Err(format!("File not found: {}", path));
    }

    if editor.is_empty() {
        // No editor specified — use system default via cmd /c start
        // Sanitize path: reject shell metacharacters that could enable injection
        if path.chars().any(|c| matches!(c, '&' | '|' | ';' | '<' | '>' | '^' | '`' | '$' | '(' | ')' | '{' | '}' | '"' | '\'' | '\n' | '\r')) {
            return Err("File path contains characters that cannot be opened with system default".to_string());
        }
        StdCommand::new("cmd")
            .args(["/c", "start", "", &path])
            .spawn()
            .map_err(|e| format!("Failed to open with system default: {}", e))?;
        return Ok(());
    }

    // Validate editor string to prevent command injection
    if !is_safe_editor(&editor) {
        return Err("Editor path contains invalid characters".to_string());
    }

    // Try the editor command directly first (works for full paths and PATH commands)
    if let Ok(_) = StdCommand::new(&editor).arg(&path).spawn() {
        return Ok(());
    }

    // If that failed, try common installation paths on Windows
    let candidates: Vec<String> = match editor.to_lowercase().as_str() {
        "code" | "vscode" => {
            let mut paths = vec![];
            if let Ok(profile) = std::env::var("USERPROFILE") {
                paths.push(format!("{}\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe", profile));
            }
            paths.push("C:\\Program Files\\Microsoft VS Code\\Code.exe".to_string());
            paths
        },
        "notepad++" => vec![
            "C:\\Program Files\\Notepad++\\notepad++.exe".to_string(),
            "C:\\Program Files (x86)\\Notepad++\\notepad++.exe".to_string(),
        ],
        _ => vec![],
    };

    for candidate in &candidates {
        if PathBuf::from(candidate).exists() {
            if let Ok(_) = StdCommand::new(candidate).arg(&path).spawn() {
                return Ok(());
            }
        }
    }

    Err(format!("Editor '{}' not found. Try using the full path in Settings.", editor))
}

fn create_file_window(app: &tauri::AppHandle, file_path: &str) -> Result<(), String> {
    let state = app.state::<AppState>();
    let counter = state.window_counter.fetch_add(1, Ordering::Relaxed);
    let label = format!("file-{}", counter);

    let file_name = std::path::Path::new(file_path)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "Untitled".to_string());

    let json_path = serde_json::to_string(file_path).unwrap_or_else(|_| "\"\"".to_string());
    let init_script = format!("window.__FEATHERMARK_FILE__ = {};", json_path);

    // Get the actual URL from the main window — WebviewUrl::App doesn't work for dynamic windows
    let url = if let Some(main_win) = app.get_webview_window("main") {
        if let Ok(main_url) = main_win.url() {
            info!("Using main window URL for new window: {}", main_url);
            WebviewUrl::External(main_url)
        } else {
            WebviewUrl::App("index.html".into())
        }
    } else {
        WebviewUrl::App("index.html".into())
    };

    let window = WebviewWindowBuilder::new(app, &label, url)
        .initialization_script(&init_script)
        .title(format!("Feathermark — {}", file_name))
        .inner_size(1200.0, 800.0)
        .min_inner_size(800.0, 600.0)
        .center()
        .build()
        .map_err(|e| format!("Failed to create window: {}", e))?;

    if let Err(e) = window.set_focus() {
        error!("Failed to focus new window '{}': {}", label, e);
    }
    info!("Created new window '{}' for file: {}", label, file_path);
    Ok(())
}

fn create_welcome_window(app: &tauri::AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let counter = state.window_counter.fetch_add(1, Ordering::Relaxed);
    let label = format!("welcome-{}", counter);

    let url = if let Some(main_win) = app.get_webview_window("main") {
        if let Ok(main_url) = main_win.url() {
            info!("Using main window URL for welcome window: {}", main_url);
            WebviewUrl::External(main_url)
        } else {
            WebviewUrl::App("index.html".into())
        }
    } else {
        WebviewUrl::App("index.html".into())
    };

    let window = WebviewWindowBuilder::new(app, &label, url)
        .title("Feathermark")
        .inner_size(1200.0, 800.0)
        .min_inner_size(800.0, 600.0)
        .center()
        .build()
        .map_err(|e| format!("Failed to create window: {}", e))?;

    if let Err(e) = window.set_focus() {
        error!("Failed to focus welcome window '{}': {}", label, e);
    }
    info!("Created new welcome window '{}'", label);
    Ok(())
}

#[tauri::command]
async fn open_in_new_window(app: tauri::AppHandle, path: String) -> Result<(), String> {
    create_file_window(&app, &path)
}


pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            info!("Single instance triggered — argv: {:?}, cwd: {:?}", argv, cwd);

            // Try to find a file path in argv (skip the exe path at index 0)
            let file_path = argv.iter().skip(1).find_map(|arg| {
                let p = if std::path::Path::new(arg).is_absolute() {
                    PathBuf::from(arg)
                } else {
                    PathBuf::from(&cwd).join(arg)
                };
                if p.is_file() && is_markdown(&p) {
                    Some(p.to_string_lossy().to_string())
                } else {
                    None
                }
            });

            // WebView2 needs the UI thread to keep pumping messages during window creation.
            let app = app.clone();
            thread::spawn(move || {
                let result = match file_path.as_deref() {
                    Some(path) => create_file_window(&app, path),
                    None => create_welcome_window(&app),
                };
                if let Err(e) = result {
                    error!("Failed to create window on relaunch: {}", e);
                    let existing = app.get_webview_window("main")
                        .or_else(|| app.webview_windows().into_values().next());
                    if let Some(window) = existing {
                        if let Some(path) = file_path {
                            let _ = window.emit_to(window.label(), "open-file", path);
                        }
                        let _ = window.show();
                        if window.is_minimized().unwrap_or(false) {
                            let _ = window.unminimize();
                        }
                        let _ = window.set_focus();
                    }
                }
            });
        }))
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                let label = window.label().to_string();
                if let Some(state) = window.try_state::<AppState>() {
                    state.watchers.lock().unwrap_or_else(|e| e.into_inner()).remove(&label);
                    state.embed_access.lock().unwrap_or_else(|e| e.into_inner()).remove(&label);
                }
            }
        })
        .setup(|app| {
            info!("Feathermark starting up...");

            let args: Vec<String> = std::env::args().collect();
            info!("Command line args: {:?}", args);

            if args.len() > 1 {
                let file_path = args[1].clone();
                info!("Storing pending file path: {}", file_path);

                let state = app.state::<AppState>();
                let mut pending = state.pending_file_path.lock().unwrap_or_else(|e| e.into_inner());
                *pending = Some(file_path);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![read_file, read_embed_file, read_directory, get_pending_file_path, watch_file, unwatch_file, list_markdown_files, search_files, open_in_editor, open_in_new_window])
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| {
            error!("Failed to run Tauri application: {}", e);
            std::process::exit(1);
        });
}
