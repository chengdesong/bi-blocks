mod db;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub path: String,
    pub content: String,
    pub is_base64: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirReadResult {
    pub dir_name: String,
    pub entries: Vec<FileEntry>,
}

#[derive(Debug, Serialize)]
pub struct ProxyResponse {
    pub status: u16,
    pub text: String,
}

fn validate_safe_rel_path(rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    if p.is_absolute() {
        return Err(format!("Absolute path write is forbidden: {}", rel));
    }
    let mut clean = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::Normal(c) => clean.push(c),
            Component::CurDir => {}
            _ => return Err(format!("Invalid relative path: {}", rel)),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err("Relative path cannot be empty".to_string());
    }
    Ok(clean)
}

fn sanitize_project_dir_name(raw: &str) -> String {
    let filtered: String = raw
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let trimmed = filtered.trim().trim_matches(|c| c == '.' || c == ' ');
    if trimmed.is_empty() {
        "BI_Report".to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
async fn pick_output_directory(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().pick_folder(move |folder| {
        let _ = tx.send(folder);
    });
    let picked = rx
        .await
        .map_err(|_| "Folder selection dialog was interrupted".to_string())?;
    match picked {
        Some(fp) => {
            let path = fp
                .into_path()
                .map_err(|e| format!("Failed to resolve selected directory path: {}", e))?;
            Ok(Some(path.to_string_lossy().to_string()))
        }
        None => Ok(None),
    }
}

#[tauri::command]
fn write_pbip_directory(
    base_dir: String,
    project_name: String,
    entries: Vec<FileEntry>,
) -> Result<String, String> {
    let base_root = Path::new(&base_dir);
    let safe_name = sanitize_project_dir_name(&project_name);
    let target_root = if base_root
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.eq_ignore_ascii_case(&safe_name))
        .unwrap_or(false)
    {
        base_root.to_path_buf()
    } else {
        base_root.join(&safe_name)
    };
    if !target_root.exists() {
        fs::create_dir_all(&target_root).map_err(|e| format!("Failed to create target directory: {}", e))?;
    }

    let mut pbip_path: Option<String> = None;
    for entry in entries {
        let rel = validate_safe_rel_path(&entry.path)?;
        let full = target_root.join(&rel);
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create subdirectory: {}", e))?;
        }
        if entry.is_base64 {
            let bytes = BASE64
                .decode(entry.content.as_bytes())
                .map_err(|e| format!("Base64 decode failed: {}", e))?;
            fs::write(&full, bytes).map_err(|e| format!("Failed to write binary file: {}", e))?;
        } else {
            fs::write(&full, entry.content.as_bytes()).map_err(|e| format!("Failed to write file: {}", e))?;
        }
        if entry.path.ends_with(".pbip") && rel.components().count() == 1 {
            pbip_path = Some(full.to_string_lossy().to_string());
        }
    }

    Ok(pbip_path.unwrap_or_else(|| target_root.to_string_lossy().to_string()))
}

#[tauri::command]
fn open_in_default_app(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .open_path(path, None::<&str>)
        .map_err(|e| format!("Failed to open path in default app: {}", e))
}

#[tauri::command]
async fn proxy_ai_request(
    url: String,
    method: String,
    headers: HashMap<String, String>,
    body: String,
) -> Result<ProxyResponse, String> {
    if !(url.starts_with("https://") || url.starts_with("http://localhost") || url.starts_with("http://127.0.0.1")) {
        return Err("Only HTTPS endpoints or local Ollama (localhost / 127.0.0.1) are allowed".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {}", e))?;

    let mut req = match method.to_uppercase().as_str() {
        "GET" => client.get(&url),
        _ => client.post(&url).body(body),
    };
    for (k, v) in headers {
        req = req.header(&k, &v);
    }

    let resp = req.send().await.map_err(|e| format!("AI endpoint request failed: {}", e))?;
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(|e| format!("Failed to read response body: {}", e))?;
    Ok(ProxyResponse { status, text })
}

fn read_dir_recursive(root: &Path, current: &Path, out: &mut Vec<FileEntry>) -> Result<(), String> {
    for item in fs::read_dir(current).map_err(|e| format!("Failed to read directory: {}", e))? {
        let entry = item.map_err(|e| format!("Failed to read directory entry: {}", e))?;
        let path = entry.path();
        if path.is_dir() {
            read_dir_recursive(root, &path, out)?;
        } else if path.is_file() {
            let rel = path
                .strip_prefix(root)
                .map_err(|e| format!("Failed to compute relative path: {}", e))?
                .to_string_lossy()
                .replace('\\', "/");
            let low = rel.to_lowercase();
            let is_text = low.ends_with(".tmdl")
                || low.ends_with(".json")
                || low.ends_with(".pbip")
                || low.ends_with(".pbir")
                || low.ends_with(".pbism")
                || low.ends_with(".platform")
                || low.ends_with(".svg");
            if is_text {
                let text = fs::read_to_string(&path).map_err(|e| format!("Failed to read text file: {}", e))?;
                out.push(FileEntry {
                    path: rel,
                    content: text,
                    is_base64: false,
                });
            } else {
                let bytes = fs::read(&path).map_err(|e| format!("Failed to read file: {}", e))?;
                if bytes.len() <= 3 * 1024 * 1024 {
                    out.push(FileEntry {
                        path: rel,
                        content: BASE64.encode(bytes),
                        is_base64: true,
                    });
                }
            }
        }
    }
    Ok(())
}

#[tauri::command]
async fn pick_and_read_dir_files(app: tauri::AppHandle) -> Result<Option<DirReadResult>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().pick_folder(move |folder| {
        let _ = tx.send(folder);
    });
    let picked = rx
        .await
        .map_err(|_| "Folder selection dialog was interrupted".to_string())?;
    let Some(fp) = picked else {
        return Ok(None);
    };
    let root_path = fp
        .into_path()
        .map_err(|e| format!("Failed to resolve selected directory path: {}", e))?;
    tokio::task::spawn_blocking(move || {
        let dir_name = root_path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "ImportedPBIP".to_string());
        let mut entries = Vec::new();
        read_dir_recursive(&root_path, &root_path, &mut entries)?;
        Ok(Some(DirReadResult { dir_name, entries }))
    })
    .await
    .map_err(|e| format!("Background directory read failed: {}", e))?
}

#[tauri::command]
async fn pick_files_with_bytes(
    app: tauri::AppHandle,
    title: String,
    filter_name: String,
    extensions: Vec<String>,
    multiple: bool,
) -> Result<Option<Vec<FileEntry>>, String> {
    let ext_refs: Vec<&str> = extensions.iter().map(|s| s.as_str()).collect();
    let mut builder = app.dialog().file().set_title(&title);
    if !ext_refs.is_empty() {
        builder = builder.add_filter(&filter_name, &ext_refs);
    }

    let picked_paths: Option<Vec<PathBuf>> = if multiple {
        let (tx, rx) = tokio::sync::oneshot::channel();
        builder.pick_files(move |files| {
            let _ = tx.send(files);
        });
        match rx.await.map_err(|_| "File selection dialog was interrupted".to_string())? {
            Some(list) => {
                let mut out = Vec::with_capacity(list.len());
                for fp in list {
                    out.push(
                        fp.into_path()
                            .map_err(|e| format!("Failed to resolve selected file path: {}", e))?,
                    );
                }
                Some(out)
            }
            None => None,
        }
    } else {
        let (tx, rx) = tokio::sync::oneshot::channel();
        builder.pick_file(move |file| {
            let _ = tx.send(file);
        });
        match rx.await.map_err(|_| "File selection dialog was interrupted".to_string())? {
            Some(fp) => Some(vec![fp
                .into_path()
                .map_err(|e| format!("Failed to resolve selected file path: {}", e))?]),
            None => None,
        }
    };

    let Some(paths) = picked_paths else {
        return Ok(None);
    };

    const MAX_BYTES: u64 = 100 * 1024 * 1024;
    let entries = tokio::task::spawn_blocking(move || -> Result<Vec<FileEntry>, String> {
        let mut out = Vec::with_capacity(paths.len());
        for path in paths {
            let file_name = path
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "file".to_string());
            let meta = fs::metadata(&path)
                .map_err(|e| format!("Failed to inspect file metadata ({}): {}", file_name, e))?;
            if meta.len() > MAX_BYTES {
                return Err(format!("File '{}' exceeds the 100MB limit; please split it before importing", file_name));
            }
            let bytes =
                fs::read(&path).map_err(|e| format!("Failed to read file ({}): {}", file_name, e))?;
            out.push(FileEntry {
                path: file_name,
                content: BASE64.encode(&bytes),
                is_base64: true,
            });
        }
        Ok(out)
    })
    .await
    .map_err(|e| format!("Background file read failed: {}", e))??;

    Ok(Some(entries))
}

#[tauri::command]
fn load_user_templates_file(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {}", e))?;
    let path = dir.join("templates.json");
    if !path.exists() {
        return Ok("[]".to_string());
    }
    fs::read_to_string(path).map_err(|e| format!("Failed to read template library: {}", e))
}

#[tauri::command]
fn save_user_templates_file(app: tauri::AppHandle, content: String) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {}", e))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data directory: {}", e))?;
    fs::write(dir.join("templates.json"), content.as_bytes())
        .map_err(|e| format!("Failed to save template library: {}", e))
}

fn validate_workspace_id(id: &str) -> Result<&str, String> {
    if id.is_empty() || id.len() > 64 {
        return Err("Workspace ID must be between 1 and 64 characters".to_string());
    }
    if !id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("Workspace ID may only contain ASCII letters, digits, '_' or '-'".to_string());
    }
    Ok(id)
}

fn workspace_subdir(app: &tauri::AppHandle, kind: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {}", e))?;
    Ok(dir.join("workspace").join(kind))
}

fn read_workspace_index_list(index_path: &Path) -> Vec<serde_json::Value> {
    if !index_path.exists() {
        return Vec::new();
    }
    match fs::read_to_string(index_path) {
        Ok(raw) => serde_json::from_str::<Vec<serde_json::Value>>(&raw).unwrap_or_default(),
        Err(_) => Vec::new(),
    }
}

pub(crate) fn list_workspace_index(app: &tauri::AppHandle, kind: &str, index_file: &str) -> Result<String, String> {
    let path = workspace_subdir(app, kind)?.join(index_file);
    if !path.exists() {
        return Ok("[]".to_string());
    }
    fs::read_to_string(path).map_err(|e| format!("Failed to read workspace index: {}", e))
}

fn load_workspace_item(app: &tauri::AppHandle, kind: &str, id: &str) -> Result<Option<String>, String> {
    let valid_id = validate_workspace_id(id)?;
    let path = workspace_subdir(app, kind)?.join(format!("{}.json", valid_id));
    if !path.exists() {
        return Ok(None);
    }
    let content =
        fs::read_to_string(path).map_err(|e| format!("Failed to read workspace item '{}': {}", valid_id, e))?;
    Ok(Some(content))
}

pub(crate) fn save_workspace_item(
    app: &tauri::AppHandle,
    kind: &str,
    index_file: &str,
    id: &str,
    summary_json: &str,
    doc_json: &str,
) -> Result<(), String> {
    let valid_id = validate_workspace_id(id)?;
    let summary_val: serde_json::Value =
        serde_json::from_str(summary_json).map_err(|e| format!("Invalid summary JSON: {}", e))?;
    let dir = workspace_subdir(app, kind)?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create workspace directory: {}", e))?;

    let doc_path = dir.join(format!("{}.json", valid_id));
    fs::write(&doc_path, doc_json.as_bytes())
        .map_err(|e| format!("Failed to save workspace item '{}': {}", valid_id, e))?;

    let index_path = dir.join(index_file);
    let mut entries = read_workspace_index_list(&index_path);
    entries.retain(|item| item.get("id").and_then(|v| v.as_str()) != Some(valid_id));
    entries.insert(0, summary_val);

    let serialized_index = serde_json::to_string_pretty(&entries)
        .map_err(|e| format!("Failed to serialize workspace index: {}", e))?;
    fs::write(&index_path, serialized_index.as_bytes())
        .map_err(|e| format!("Failed to update workspace index: {}", e))
}

pub(crate) fn delete_workspace_item(
    app: &tauri::AppHandle,
    kind: &str,
    index_file: &str,
    id: &str,
) -> Result<(), String> {
    let valid_id = validate_workspace_id(id)?;
    let dir = workspace_subdir(app, kind)?;
    let doc_path = dir.join(format!("{}.json", valid_id));
    if doc_path.exists() {
        fs::remove_file(&doc_path)
            .map_err(|e| format!("Failed to delete workspace item '{}': {}", valid_id, e))?;
    }
    let index_path = dir.join(index_file);
    if index_path.exists() {
        let mut entries = read_workspace_index_list(&index_path);
        entries.retain(|item| item.get("id").and_then(|v| v.as_str()) != Some(valid_id));
        let serialized_index = serde_json::to_string_pretty(&entries)
            .map_err(|e| format!("Failed to serialize workspace index: {}", e))?;
        fs::write(&index_path, serialized_index.as_bytes())
            .map_err(|e| format!("Failed to update workspace index: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
fn list_workspace_projects(app: tauri::AppHandle) -> Result<String, String> {
    list_workspace_index(&app, "projects", "projects_index.json")
}

#[tauri::command]
fn load_workspace_project(app: tauri::AppHandle, id: String) -> Result<Option<String>, String> {
    load_workspace_item(&app, "projects", &id)
}

#[tauri::command]
fn save_workspace_project(
    app: tauri::AppHandle,
    id: String,
    summary_json: String,
    doc_json: String,
) -> Result<(), String> {
    save_workspace_item(&app, "projects", "projects_index.json", &id, &summary_json, &doc_json)
}

#[tauri::command]
fn delete_workspace_project(app: tauri::AppHandle, id: String) -> Result<(), String> {
    delete_workspace_item(&app, "projects", "projects_index.json", &id)
}

#[tauri::command]
fn list_dissection_records(app: tauri::AppHandle) -> Result<String, String> {
    list_workspace_index(&app, "dissections", "dissections_index.json")
}

#[tauri::command]
fn load_dissection_record(app: tauri::AppHandle, id: String) -> Result<Option<String>, String> {
    load_workspace_item(&app, "dissections", &id)
}

#[tauri::command]
fn save_dissection_record(
    app: tauri::AppHandle,
    id: String,
    summary_json: String,
    record_json: String,
) -> Result<(), String> {
    save_workspace_item(
        &app,
        "dissections",
        "dissections_index.json",
        &id,
        &summary_json,
        &record_json,
    )
}

#[tauri::command]
fn delete_dissection_record(app: tauri::AppHandle, id: String) -> Result<(), String> {
    delete_workspace_item(&app, "dissections", "dissections_index.json", &id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            pick_output_directory,
            write_pbip_directory,
            open_in_default_app,
            proxy_ai_request,
            pick_and_read_dir_files,
            pick_files_with_bytes,
            load_user_templates_file,
            save_user_templates_file,
            list_workspace_projects,
            load_workspace_project,
            save_workspace_project,
            delete_workspace_project,
            list_dissection_records,
            load_dissection_record,
            save_dissection_record,
            delete_dissection_record,
            db::db_test_connection,
            db::db_list_tables,
            db::db_preview_query,
            db::pick_sqlite_file,
            db::pick_folder_data_files,
            db::list_db_connections,
            db::save_db_connection,
            db::delete_db_connection,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BI Blocks");
}
