// Autoatualização, toda do lado do Rust (a página não ganha permissão nenhuma): verifica ao abrir e de tempos em
// tempos, pergunta antes de instalar e, sem internet, fica quieta (só anota em data\logs\atualizacao.log).
// Antes de instalar: baixa e confere a assinatura, fecha o servidor (o node.exe é trocado pelo instalador) e
// guarda uma cópia do banco em data\backups.
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::atomic::Ordering;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use tauri::window::{ProgressBarState, ProgressBarStatus};
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::{encerrar_servidor, pasta_dados, recursos, Servidor, SEM_JANELA};

const PRIMEIRA_VEZ: Duration = Duration::from_secs(15);
const INTERVALO: Duration = Duration::from_secs(4 * 60 * 60);
const ATUALIZAR: &str = "Atualizar agora";

pub fn vigiar(app: AppHandle) {
    thread::spawn(move || {
        thread::sleep(PRIMEIRA_VEZ);
        // Quem disse "Depois" só é perguntado de novo na próxima vez que abrir (ou se sair outra versão).
        let mut recusada = String::new();
        loop {
            match tauri::async_runtime::block_on(procurar(&app)) {
                Ok(Some(nova)) if nova.version != recusada => {
                    if perguntar(&app, &nova.version) {
                        instalar(&app, nova);
                    } else {
                        recusada = nova.version.clone();
                    }
                }
                Ok(_) => {}
                Err(e) => anotar(&format!("não consegui verificar: {e}")),
            }
            thread::sleep(INTERVALO);
        }
    });
}

async fn procurar(app: &AppHandle) -> tauri_plugin_updater::Result<Option<Update>> {
    app.updater_builder().timeout(Duration::from_secs(30)).build()?.check().await
}

fn anotar(texto: &str) {
    let Ok(pasta) = pasta_dados() else { return };
    let quando = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    if let Ok(mut arq) = std::fs::OpenOptions::new().create(true).append(true).open(pasta.join("logs").join("atualizacao.log")) {
        let _ = writeln!(arq, "{quando} {texto}");
    }
}

fn caixa(app: &AppHandle, nivel: MessageLevel, texto: &str) -> MessageDialog {
    let caixa = MessageDialog::new().set_level(nivel).set_title(app.package_info().name.as_str()).set_description(texto);
    match app.get_webview_window("main").filter(|j| j.is_visible().unwrap_or(false)) {
        Some(janela) => caixa.set_parent(&janela),
        None => caixa,
    }
}

fn avisar(app: &AppHandle, texto: &str) {
    caixa(app, MessageLevel::Warning, texto).show();
}

fn perguntar(app: &AppHandle, versao: &str) -> bool {
    let texto = format!(
        "Há uma versão nova do programa ({versao}).\n\nPara instalar, ele baixa a atualização, fecha e abre de novo sozinho. Os seus dados continuam guardados.\n\nAtualizar agora?"
    );
    let resposta = caixa(app, MessageLevel::Info, &texto)
        .set_buttons(MessageButtons::OkCancelCustom(ATUALIZAR.into(), "Depois".into()))
        .show();
    matches!(resposta, MessageDialogResult::Custom(r) if r == ATUALIZAR)
}

// Andamento no ícone da barra de tarefas.
fn andamento(app: &AppHandle, feito: Option<u64>) {
    if let Some(janela) = app.get_webview_window("main") {
        let status = if feito.is_some() { ProgressBarStatus::Normal } else { ProgressBarStatus::None };
        let _ = janela.set_progress_bar(ProgressBarState { status: Some(status), progress: feito });
    }
}

fn instalar(app: &AppHandle, mut nova: Update) {
    // O limite curto vale para a verificação; o download pode demorar numa internet lenta.
    nova.timeout = Some(Duration::from_secs(30 * 60));
    let (mut baixado, mut mostrado) = (0u64, u64::MAX);
    andamento(app, Some(0));
    let pacote = tauri::async_runtime::block_on(nova.download(
        |parte, total| {
            baixado += parte as u64;
            let agora = total.filter(|t| *t > 0).map(|t| (baixado * 100 / t).min(100)).unwrap_or(0);
            if agora != mostrado {
                mostrado = agora;
                andamento(app, Some(agora));
            }
        },
        || {},
    ));
    andamento(app, None);
    let pacote = match pacote {
        Ok(p) => p,
        Err(e) => {
            anotar(&format!("não consegui baixar a {}: {e}", nova.version));
            return avisar(app, "Não consegui baixar a atualização. Confira a internet.\n\nO programa continua funcionando e tenta de novo mais tarde.");
        }
    };

    // Daqui em diante o servidor fica desligado: se algo falhar, o programa abre de novo do começo.
    app.state::<Servidor>().fechando.store(true, Ordering::SeqCst);
    if let Some(janela) = app.get_webview_window("main") {
        let _ = janela.hide();
    }
    encerrar_servidor(app);
    if let Err(e) = copia_de_seguranca(app) {
        anotar(&format!("sem cópia de segurança, não instalei: {e}"));
        avisar(app, "Não consegui guardar uma cópia de segurança dos dados, por isso não atualizei.\n\nConfira se há espaço no disco. O programa vai abrir de novo.");
        app.restart();
    }
    anotar(&format!("instalando a {}", nova.version));
    // No Windows, quando dá certo o install encerra este programa e o instalador abre a versão nova.
    if let Err(e) = nova.install(pacote) {
        anotar(&format!("não consegui instalar: {e}"));
        avisar(app, "Não consegui instalar a atualização. O programa vai abrir de novo, na versão atual.");
        app.restart();
    }
}

fn copia_de_seguranca(app: &AppHandle) -> Result<(), String> {
    let recursos = recursos(app)?;
    let saida = Command::new(recursos.join("node.exe"))
        .arg("--disable-warning=ExperimentalWarning")
        .arg(recursos.join("app").join("antes-de-atualizar.mjs"))
        .env_remove("NODE_OPTIONS")
        .env("CRM_DATA", pasta_dados()?)
        .creation_flags(SEM_JANELA)
        .output()
        .map_err(|e| e.to_string())?;
    if saida.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&saida.stderr).into_owned())
    }
}
