// Eggverse desktop client: a small native window around the Eggverse site and Shell Engine.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Eggverse");
}
