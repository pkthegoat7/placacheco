fn main() {
    // O comando da aba Aparência vira uma permissão própria ("allow-aparencia-salvar"), liberada em capabilities\janela.json.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&["aparencia_salvar"])))
        .expect("falhou o build do Tauri");
}
