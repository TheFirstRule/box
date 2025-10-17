// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[tauri::command]
async fn read_database(path: String) -> Result<Vec<String>, String> {
    use rusqlite::{Connection, Result};
    
    let conn = match Connection::open(path) {
        Ok(c) => c,
        Err(e) => return Err(format!("Ошибка открытия БД: {}", e)),
    };

    let mut stmt = match conn.prepare("SELECT name FROM sqlite_schema WHERE type='table'") {
        Ok(s) => s,
        Err(e) => return Err(format!("Ошибка запроса: {}", e)),
    };

    let tables = stmt
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<Result<Vec<String>, _>>()
        .unwrap();

    Ok(tables)
}

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![read_database])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
