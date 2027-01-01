//! The Windows "Save As" window, so the teacher picks where a file goes.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, WebviewWindow};

/// The place the teacher last chose. Only that file may be written, once.
static CHOSEN: Mutex<Option<PathBuf>> = Mutex::new(None);

#[derive(serde::Serialize)]
pub struct Choice {
    name: String,
    extension: String,
}

fn label(extension: &str) -> Option<&'static str> {
    match extension {
        "docx" => Some("Word document"),
        "pdf" => Some("PDF"),
        _ => None,
    }
}

/// Adds the extension of the chosen file type if the name does not already end with it.
fn with_extension(path: &Path, extension: &str) -> PathBuf {
    let has_it = path.extension().is_some_and(|e| e.eq_ignore_ascii_case(extension));
    if has_it {
        return path.to_path_buf();
    }
    let mut name = path.as_os_str().to_owned();
    name.push(format!(".{extension}"));
    PathBuf::from(name)
}

/// Shows the window and returns the chosen path and file type, or nothing if cancelled.
#[cfg(windows)]
fn ask(owner: isize, folder: Option<PathBuf>, name: &str, extensions: &[String]) -> Option<(PathBuf, String)> {
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use windows_sys::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    use windows_sys::Win32::UI::Controls::Dialogs::{
        GetSaveFileNameW, OFN_EXPLORER, OFN_NOCHANGEDIR, OFN_OVERWRITEPROMPT, OFN_PATHMUSTEXIST, OPENFILENAMEW,
    };

    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let filter: Vec<u16> = extensions
        .iter()
        .flat_map(|e| {
            let mut pair = wide(&format!("{} (*.{e})", label(e).unwrap_or("File")));
            pair.extend(wide(&format!("*.{e}")));
            pair
        })
        .chain([0])
        .collect();
    let mut file = vec![0u16; 1024];
    let suggested = wide(&format!("{name}.{}", extensions[0]));
    file[..suggested.len()].copy_from_slice(&suggested);
    let start = folder.map(|f| f.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>());
    let default_extension = wide(&extensions[0]);
    let title = wide("Save As");

    // SAFETY: every pointer refers to a buffer that outlives the call, and the
    // lengths given match those buffers.
    unsafe {
        let com = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
        let mut dialog: OPENFILENAMEW = std::mem::zeroed();
        dialog.lStructSize = std::mem::size_of::<OPENFILENAMEW>() as u32;
        dialog.hwndOwner = owner as _;
        dialog.lpstrFilter = filter.as_ptr();
        dialog.nFilterIndex = 1;
        dialog.lpstrFile = file.as_mut_ptr();
        dialog.nMaxFile = file.len() as u32;
        dialog.lpstrInitialDir = start.as_ref().map_or(std::ptr::null(), |s| s.as_ptr());
        dialog.lpstrTitle = title.as_ptr();
        dialog.lpstrDefExt = default_extension.as_ptr();
        dialog.Flags = OFN_EXPLORER | OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;
        let chosen = GetSaveFileNameW(&mut dialog) != 0;
        if com >= 0 {
            CoUninitialize();
        }
        if !chosen {
            return None;
        }
        let end = file.iter().position(|&c| c == 0).unwrap_or(0);
        let path = PathBuf::from(std::ffi::OsString::from_wide(&file[..end]));
        let index = (dialog.nFilterIndex.max(1) as usize - 1).min(extensions.len() - 1);
        Some((with_extension(&path, &extensions[index]), extensions[index].clone()))
    }
}

#[cfg(not(windows))]
fn ask(_: isize, folder: Option<PathBuf>, name: &str, extensions: &[String]) -> Option<(PathBuf, String)> {
    folder.map(|f| (with_extension(&f.join(name), &extensions[0]), extensions[0].clone()))
}

/// Opens "Save As" for a Word or PDF file. `None` means the teacher cancelled.
#[tauri::command]
pub async fn choose_save_path(
    app: AppHandle,
    window: WebviewWindow,
    name: String,
    extensions: Vec<String>,
) -> Result<Option<Choice>, String> {
    if extensions.is_empty() || extensions.iter().any(|e| label(e).is_none()) {
        return Err("Only Word and PDF files can be saved.".into());
    }
    #[cfg(windows)]
    let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    #[cfg(not(windows))]
    let owner = {
        let _ = &window; // only Windows needs the owner window
        0
    };
    let folder = app.path().document_dir().ok();
    let name = safe_name(&name);
    let picked = tauri::async_runtime::spawn_blocking(move || ask(owner, folder, &name, &extensions))
        .await
        .map_err(|e| e.to_string())?;
    Ok(picked.map(|(path, extension)| {
        let name = path.display().to_string();
        *CHOSEN.lock().unwrap_or_else(|e| e.into_inner()) = Some(path);
        Choice { name, extension }
    }))
}

/// Writes the file to the place just chosen.
#[tauri::command]
pub fn write_chosen_file(bytes: Vec<u8>) -> Result<(), String> {
    let path = CHOSEN
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
        .ok_or("Choose where to save the file first.")?;
    std::fs::write(&path, bytes).map_err(|e| format!("Could not save the file. Close it if it is open, then try again. ({e})"))
}

/// A file name that is safe on Windows.
fn safe_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if c.is_alphanumeric() || " -_".contains(c) { c } else { ' ' })
        .collect();
    let cleaned: Vec<&str> = cleaned.split_whitespace().collect();
    let joined: String = cleaned.join(" ").chars().take(80).collect();
    if joined.is_empty() {
        "Document".to_string()
    } else {
        joined
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_names_cannot_leave_the_folder() {
        assert_eq!(safe_name("..\\..\\Water: cycle?"), "Water cycle");
        assert_eq!(safe_name("///"), "Document");
    }

    #[test]
    fn the_chosen_type_decides_the_extension() {
        assert_eq!(with_extension(Path::new("a/Note.PDF"), "pdf"), Path::new("a/Note.PDF"));
        assert_eq!(with_extension(Path::new("a/Note v1.2"), "docx"), Path::new("a/Note v1.2.docx"));
    }
}
