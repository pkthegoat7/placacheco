// Aparência da janela, como no GoatCord: vidro do Windows 11 (acrylic, mostra o que está atrás borrado),
// "Mica" (o mesmo vidro com uma tinta mais forte por cima, feita pela tela) ou Sólido.
// Fica num arquivo pequeno para valer já na abertura, antes da tela carregar (sem piscar no estilo errado).
// No Windows 10 o vidro não existe: a janela nem fica transparente e a tela usa o fundo opaco de sempre.
use std::path::PathBuf;

use tauri::utils::config::WindowEffectsConfig;
use tauri::window::{Effect, EffectsBuilder};
use tauri::{AppHandle, Manager, Theme, WebviewWindow};

pub struct Prefs {
    pub estilo: String,
    pub tema: String,
}

// O acrylic do Windows (DWM) só existe a partir do Windows 11 (build 22000).
pub fn suporta_vidro() -> bool {
    windows_version::OsVersion::current().build >= 22000
}

fn arquivo(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("aparencia.json"))
}

fn estilo_valido(e: &str) -> bool {
    matches!(e, "glass" | "mica" | "solido")
}
fn tema_valido(t: &str) -> bool {
    matches!(t, "auto" | "light" | "dark")
}

pub fn ler(app: &AppHandle) -> Prefs {
    let salvo = arquivo(app)
        .and_then(|a| std::fs::read_to_string(a).ok())
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .unwrap_or_default();
    let texto = |k: &str| salvo.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    let (estilo, tema) = (texto("estilo"), texto("tema"));
    let padrao = if suporta_vidro() { "glass" } else { "solido" };
    Prefs {
        estilo: if estilo_valido(&estilo) && suporta_vidro() { estilo } else { padrao.into() },
        tema: if tema_valido(&tema) { tema } else { "auto".into() },
    }
}

// Roda antes de cada página (a de "Abrindo…" e a do servidor): a tela já nasce no estilo certo.
pub fn script(p: &Prefs) -> String {
    let dados = serde_json::json!({ "suporta": suporta_vidro(), "estilo": p.estilo, "tema": p.tema });
    format!("window.__PC_JANELA = {dados};")
}

pub fn aplicar(janela: &WebviewWindow, p: &Prefs) {
    // O vidro do Windows segue o tema claro/escuro da janela; sem isso ele seguiria o do sistema.
    let _ = janela.set_theme(match p.tema.as_str() {
        "dark" => Some(Theme::Dark),
        "light" => Some(Theme::Light),
        _ => None,
    });
    if suporta_vidro() && p.estilo != "solido" {
        let _ = janela.set_effects(EffectsBuilder::new().effect(Effect::Acrylic).build());
    } else {
        let _ = janela.set_effects(None::<WindowEffectsConfig>);
    }
}

// Chamado pela aba Aparência. Só aceita os valores conhecidos; nada além de estilo e tema.
#[tauri::command]
pub fn aparencia_salvar(app: AppHandle, janela: WebviewWindow, estilo: String, tema: String) -> Result<(), String> {
    if !estilo_valido(&estilo) || !tema_valido(&tema) {
        return Err("Valor de aparência desconhecido.".into());
    }
    let p = Prefs { estilo: if suporta_vidro() { estilo } else { "solido".into() }, tema };
    aplicar(&janela, &p);
    let a = arquivo(&app).ok_or("Não encontrei a pasta de configuração.")?;
    if let Some(pasta) = a.parent() {
        std::fs::create_dir_all(pasta).map_err(|e| e.to_string())?;
    }
    std::fs::write(a, serde_json::json!({ "estilo": p.estilo, "tema": p.tema }).to_string()).map_err(|e| e.to_string())
}
