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
        return Err(format!("禁止绝对路径写入: {}", rel));
    }
    let mut clean = PathBuf::new();
    for comp in p.components() {
        match comp {
            Component::Normal(c) => clean.push(c),
            Component::CurDir => {}
            _ => return Err(format!("非法相对路径: {}", rel)),
        }
    }
    if clean.as_os_str().is_empty() {
        return Err("相对路径不能为空".to_string());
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
        .map_err(|_| "目录选择对话框被中断".to_string())?;
    match picked {
        Some(fp) => {
            let path = fp
                .into_path()
                .map_err(|e| format!("无法解析所选目录路径: {}", e))?;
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
        fs::create_dir_all(&target_root).map_err(|e| format!("无法创建目标目录: {}", e))?;
    }

    let mut pbip_path: Option<String> = None;
    for entry in entries {
        let rel = validate_safe_rel_path(&entry.path)?;
        let full = target_root.join(&rel);
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建子目录失败: {}", e))?;
        }
        if entry.is_base64 {
            let bytes = BASE64
                .decode(entry.content.as_bytes())
                .map_err(|e| format!("Base64 解码失败: {}", e))?;
            fs::write(&full, bytes).map_err(|e| format!("写入二进制文件失败: {}", e))?;
        } else {
            fs::write(&full, entry.content.as_bytes()).map_err(|e| format!("写入文件失败: {}", e))?;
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
        .map_err(|e| format!("无法唤起默认应用: {}", e))
}

#[tauri::command]
async fn proxy_ai_request(
    url: String,
    method: String,
    headers: HashMap<String, String>,
    body: String,
) -> Result<ProxyResponse, String> {
    if !(url.starts_with("https://") || url.starts_with("http://localhost") || url.starts_with("http://127.0.0.1")) {
        return Err("仅允许 HTTPS 模型接口或本机 Ollama（localhost / 127.0.0.1）".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| format!("HTTP 客户端初始化失败: {}", e))?;

    let mut req = match method.to_uppercase().as_str() {
        "GET" => client.get(&url),
        _ => client.post(&url).body(body),
    };
    for (k, v) in headers {
        req = req.header(&k, &v);
    }

    let resp = req.send().await.map_err(|e| format!("请求模型接口失败: {}", e))?;
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(|e| format!("读取响应失败: {}", e))?;
    Ok(ProxyResponse { status, text })
}

fn read_dir_recursive(root: &Path, current: &Path, out: &mut Vec<FileEntry>) -> Result<(), String> {
    for item in fs::read_dir(current).map_err(|e| format!("读取目录失败: {}", e))? {
        let entry = item.map_err(|e| format!("读取目录项失败: {}", e))?;
        let path = entry.path();
        if path.is_dir() {
            read_dir_recursive(root, &path, out)?;
        } else if path.is_file() {
            let rel = path
                .strip_prefix(root)
                .map_err(|e| format!("路径计算失败: {}", e))?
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
                let text = fs::read_to_string(&path).map_err(|e| format!("读取文本失败: {}", e))?;
                out.push(FileEntry {
                    path: rel,
                    content: text,
                    is_base64: false,
                });
            } else {
                let bytes = fs::read(&path).map_err(|e| format!("读取文件失败: {}", e))?;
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
        .map_err(|_| "目录选择对话框被中断".to_string())?;
    let Some(fp) = picked else {
        return Ok(None);
    };
    let root_path = fp
        .into_path()
        .map_err(|e| format!("无法解析所选目录路径: {}", e))?;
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
    .map_err(|e| format!("后台读取目录失败: {}", e))?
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
        match rx.await.map_err(|_| "文件选择对话框被中断".to_string())? {
            Some(list) => {
                let mut out = Vec::with_capacity(list.len());
                for fp in list {
                    out.push(
                        fp.into_path()
                            .map_err(|e| format!("无法解析所选文件路径: {}", e))?,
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
        match rx.await.map_err(|_| "文件选择对话框被中断".to_string())? {
            Some(fp) => Some(vec![fp
                .into_path()
                .map_err(|e| format!("无法解析所选文件路径: {}", e))?]),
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
                .map_err(|e| format!("读取文件信息失败（{}）: {}", file_name, e))?;
            if meta.len() > MAX_BYTES {
                return Err(format!("文件「{}」超过 100MB 上限，请拆分后导入", file_name));
            }
            let bytes =
                fs::read(&path).map_err(|e| format!("读取文件失败（{}）: {}", file_name, e))?;
            out.push(FileEntry {
                path: file_name,
                content: BASE64.encode(&bytes),
                is_base64: true,
            });
        }
        Ok(out)
    })
    .await
    .map_err(|e| format!("后台读取文件失败: {}", e))??;

    Ok(Some(entries))
}

#[tauri::command]
fn load_user_templates_file(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {}", e))?;
    let path = dir.join("templates.json");
    if !path.exists() {
        return Ok("[]".to_string());
    }
    fs::read_to_string(path).map_err(|e| format!("读取模板库失败: {}", e))
}

#[tauri::command]
fn save_user_templates_file(app: tauri::AppHandle, content: String) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {}", e))?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建数据目录失败: {}", e))?;
    fs::write(dir.join("templates.json"), content.as_bytes())
        .map_err(|e| format!("保存模板库失败: {}", e))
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running BI Blocks");
}
