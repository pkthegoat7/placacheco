// CRM Placas Kanban: janela nativa. Liga o servidor local (node.exe + app\, que vão junto no instalador),
// espera ele ficar pronto, mostra as telas e desliga tudo ao fechar.
// Os dados ficam em %LOCALAPPDATA%\CRM Placas Kanban\data, fora da pasta de instalação.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{BufRead, BufReader, Read};
use std::net::TcpListener;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const PORTA_PADRAO: u16 = 3428;
const SEM_JANELA: u32 = 0x0800_0000; // CREATE_NO_WINDOW

#[derive(Default)]
struct Servidor {
    processo: Mutex<Option<Child>>,
    fechando: AtomicBool,
}

fn porta() -> u16 {
    std::env::var("CRM_PORT").ok().and_then(|v| v.parse().ok()).unwrap_or(PORTA_PADRAO)
}

fn pasta_dados() -> Result<PathBuf, String> {
    if let Some(p) = std::env::var_os("CRM_DATA").filter(|p| !p.is_empty()) {
        return Ok(PathBuf::from(p));
    }
    let local = std::env::var_os("LOCALAPPDATA").ok_or("Não encontrei a pasta de dados deste usuário.")?;
    Ok(PathBuf::from(local).join("CRM Placas Kanban").join("data"))
}

// Liga o node e só volta quando ele avisa que está atendendo (linha "CRM-PRONTO").
fn ligar_servidor(app: &AppHandle) -> Result<(), String> {
    let porta = porta();
    let dados = pasta_dados()?;
    std::fs::create_dir_all(dados.join("logs")).map_err(|e| format!("Não consegui criar a pasta de dados:\n{}\n{e}", dados.display()))?;
    // O endereço tem de ser só nosso: nunca mostrar a tela (e a senha) a outro programa.
    if TcpListener::bind(("127.0.0.1", porta)).is_err() {
        return Err(format!(
            "Não consegui abrir: outro programa está usando a porta {porta} deste computador.\n\nFeche esta janela, reinicie o computador e abra o CRM de novo. Os seus dados estão guardados."
        ));
    }
    // dunce tira o prefixo \\?\ que o node não entende.
    let recursos = dunce::simplified(&app.path().resource_dir().map_err(|e| e.to_string())?).to_path_buf();
    let node = recursos.join("node.exe");
    let script = recursos.join("app").join("server.mjs");
    if !node.is_file() || !script.is_file() {
        return Err("A instalação está incompleta. Instale o CRM Placas Kanban de novo (os dados não são apagados).".into());
    }

    let mut processo = Command::new(node)
        .arg("--disable-warning=ExperimentalWarning")
        .arg(script)
        .current_dir(&dados)
        .env_remove("NODE_OPTIONS")
        .env("CRM_PORT", porta.to_string())
        .env("CRM_DATA", &dados)
        .env("CRM_PAI", "1")
        .env("CRM_VERSAO", app.package_info().version.to_string())
        // A entrada fica aberta enquanto este programa viver: quando ela fecha, o servidor grava e sai.
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(SEM_JANELA)
        .spawn()
        .map_err(|e| format!("Não consegui ligar o servidor do CRM: {e}"))?;

    let saida = processo.stdout.take().expect("stdout");
    let mut erros = processo.stderr.take().expect("stderr");
    let (aviso, pronto) = mpsc::channel();
    // As duas saídas são lidas até o fim, senão o node pararia ao encher o canal.
    thread::spawn(move || {
        for linha in BufReader::new(saida).split(b'\n').map_while(Result::ok) {
            if linha.starts_with(b"CRM-PRONTO ") {
                let _ = aviso.send(());
            }
        }
    });
    let ultimo_erro = Arc::new(Mutex::new(Vec::<u8>::new()));
    let guarda = ultimo_erro.clone();
    thread::spawn(move || {
        let mut parte = [0u8; 4096];
        while let Ok(n) = erros.read(&mut parte) {
            if n == 0 {
                break;
            }
            let mut g = guarda.lock().unwrap();
            g.extend_from_slice(&parte[..n]);
            let sobra = g.len().saturating_sub(16 * 1024);
            g.drain(..sobra);
        }
    });

    let estado = app.state::<Servidor>();
    *estado.processo.lock().unwrap() = Some(processo);

    // Na primeira abertura o antivírus pode demorar a liberar o node.
    let limite = Instant::now() + Duration::from_secs(120);
    let falhou = loop {
        match pronto.recv_timeout(Duration::from_millis(200)) {
            Ok(()) => break false,
            Err(mpsc::RecvTimeoutError::Disconnected) => break true,
            Err(mpsc::RecvTimeoutError::Timeout) if Instant::now() > limite => break true,
            Err(_) => {}
        }
    };
    if falhou {
        encerrar_servidor(app);
        thread::sleep(Duration::from_millis(200));
        let _ = std::fs::write(dados.join("logs").join("inicio-erro.log"), ultimo_erro.lock().unwrap().as_slice());
        return Err(format!(
            "O CRM não conseguiu abrir.\n\nReinicie o computador e tente de novo. Os seus dados estão guardados.\nDetalhes em: {}",
            dados.join("logs").display()
        ));
    }
    Ok(())
}

// Pede para o servidor sair (fechando a entrada); só força se ele não sair em 5 segundos.
fn encerrar_servidor(app: &AppHandle) {
    let Some(mut processo) = app.state::<Servidor>().processo.lock().unwrap().take() else { return };
    drop(processo.stdin.take());
    for _ in 0..50 {
        if matches!(processo.try_wait(), Ok(Some(_))) {
            return;
        }
        thread::sleep(Duration::from_millis(100));
    }
    let _ = processo.kill();
    let _ = processo.wait();
}

// Endereços que podem aparecer dentro da janela. O resto abre no navegador do computador.
fn interno(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" | "data" => true,
        "http" => {
            url.host_str() == Some("tauri.localhost")
                || (url.host_str() == Some("127.0.0.1") && url.port() == Some(porta()))
        }
        _ => false,
    }
}
fn abrir_fora(url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") {
        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
    }
}

fn criar_janela(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let ligou = Arc::new(AtomicBool::new(false));
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("CRM Placas Kanban")
        .inner_size(1280.0, 800.0)
        .min_inner_size(900.0, 600.0)
        .center()
        .maximized(true)
        // Sem moldura: a barra com os botões de fechar, minimizar e maximizar é desenhada pela tela
        // (permissões só de janela em capabilities\janela.json). A sombra e as bordas de redimensionar continuam.
        .decorations(false)
        .shadow(true)
        // Sem isso o Tauri intercepta o arrastar e soltar dos cartões do quadro.
        .disable_drag_drop_handler()
        .on_navigation(|url| {
            let ok = interno(url);
            if !ok {
                abrir_fora(url);
            }
            ok
        })
        .on_new_window(|url, _| {
            // about:blank é a janelinha de impressão do código de recuperação.
            if url.scheme() == "about" {
                NewWindowResponse::Allow
            } else {
                abrir_fora(&url);
                NewWindowResponse::Deny
            }
        })
        .on_page_load(move |janela, carga| {
            // A tela de "Abrindo…" apareceu: liga o servidor sem travar a janela.
            if carga.event() != PageLoadEvent::Finished || ligou.swap(true, Ordering::SeqCst) {
                return;
            }
            thread::spawn(move || {
                let app = janela.app_handle().clone();
                let resultado = ligar_servidor(&app);
                if app.state::<Servidor>().fechando.load(Ordering::SeqCst) {
                    return encerrar_servidor(&app);
                }
                match resultado {
                    Ok(()) => {
                        let url = Url::parse(&format!("http://127.0.0.1:{}/", porta())).expect("endereço");
                        let _ = janela.navigate(url);
                    }
                    Err(texto) => {
                        let _ = janela.eval(&format!("mostrarErro({})", serde_json::Value::String(texto)));
                    }
                }
            });
        })
        .build()
}

fn main() {
    tauri::Builder::default()
        // Instância única: abrir de novo só traz a janela que já está aberta.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(j) = app.get_webview_window("main") {
                let _ = j.unminimize();
                let _ = j.show();
                let _ = j.set_focus();
            }
        }))
        .manage(Servidor::default())
        .setup(|app| {
            criar_janela(app.handle())?;
            Ok(())
        })
        .on_window_event(|janela, evento| {
            if janela.label() == "main" && matches!(evento, WindowEvent::Destroyed) {
                janela.app_handle().exit(0);
            }
        })
        .build(tauri::generate_context!())
        .expect("não consegui abrir o CRM Placas Kanban")
        .run(|app, evento| {
            if let RunEvent::Exit = evento {
                app.state::<Servidor>().fechando.store(true, Ordering::SeqCst);
                encerrar_servidor(app);
            }
        });
}
