// PlacaCheco: janela nativa. Liga o servidor local (node.exe + app\, que vão junto no instalador),
// espera ele ficar pronto, mostra as telas e desliga tudo ao fechar.
// Os dados ficam em %LOCALAPPDATA%\PlacaCheco\data, fora da pasta de instalação. O programa chamava-se
// "CRM Placas Kanban": na primeira abertura o servidor copia os dados antigos (app\migrar.mjs).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod aparencia;
mod atualizar;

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

// A mesma porta do programa antigo, de propósito: os dois nunca ficam abertos juntos (e nunca disputam o WhatsApp).
const PORTA_PADRAO: u16 = 3428;
const SEM_JANELA: u32 = 0x0800_0000; // CREATE_NO_WINDOW
// Só nas cópias de teste da autoatualização (lidas na compilação, porque o instalador reabre o programa sem as
// variáveis de ambiente): pasta de dados e porta próprias, sempre sem WhatsApp. O build.ps1 garante que ficam vazias.
const TESTE_DADOS: Option<&str> = option_env!("CRM_BUILD_TESTE_DADOS");
const TESTE_PORTA: Option<&str> = option_env!("CRM_BUILD_TESTE_PORTA");
const TESTE_ANTIGOS: Option<&str> = option_env!("CRM_BUILD_TESTE_ANTIGOS");

#[derive(Default)]
struct Servidor {
    processo: Mutex<Option<Child>>,
    fechando: AtomicBool,
}

fn porta() -> u16 {
    let escolhida = TESTE_PORTA.map(String::from).or_else(|| std::env::var("CRM_PORT").ok());
    escolhida.and_then(|v| v.parse().ok()).unwrap_or(PORTA_PADRAO)
}

fn pasta_dados() -> Result<PathBuf, String> {
    if let Some(p) = TESTE_DADOS {
        return Ok(PathBuf::from(p));
    }
    if let Some(p) = std::env::var_os("CRM_DATA").filter(|p| !p.is_empty()) {
        return Ok(PathBuf::from(p));
    }
    let local = std::env::var_os("LOCALAPPDATA").ok_or("Não encontrei a pasta de dados deste usuário.")?;
    Ok(PathBuf::from(local).join("PlacaCheco").join("data"))
}

// Onde estavam os dados do programa antigo. Pasta de dados escolhida à mão ou cópia de teste: nunca a de verdade.
fn pasta_antiga() -> Option<PathBuf> {
    if TESTE_DADOS.is_some() {
        return TESTE_ANTIGOS.map(PathBuf::from);
    }
    if std::env::var_os("CRM_DATA").is_some_and(|p| !p.is_empty()) {
        return None;
    }
    std::env::var_os("LOCALAPPDATA").map(|local| PathBuf::from(local).join("CRM Placas Kanban").join("data"))
}

// O que o servidor conta pela saída enquanto abre.
enum Aviso {
    Pronto,
    Copiando,
    Copiado,
    ErroCopia(String),
}

// Onde o instalador pôs o node.exe e app\. dunce tira o prefixo \\?\ que o node não entende.
fn recursos(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(dunce::simplified(&app.path().resource_dir().map_err(|e| e.to_string())?).to_path_buf())
}

// Liga o node e só volta quando ele avisa que está atendendo (linha "CRM-PRONTO").
// Devolve true se nesta abertura os dados do programa antigo foram copiados.
fn ligar_servidor(app: &AppHandle) -> Result<bool, String> {
    let porta = porta();
    let dados = pasta_dados()?;
    std::fs::create_dir_all(dados.join("logs")).map_err(|e| format!("Não consegui criar a pasta de dados:\n{}\n{e}", dados.display()))?;
    // O endereço tem de ser só nosso: nunca mostrar a tela (e a senha) a outro programa.
    if TcpListener::bind(("127.0.0.1", porta)).is_err() {
        return Err(format!(
            "Não consegui abrir: outro programa está usando a porta {porta} deste computador.\n\nSe o CRM Placas Kanban (o programa antigo) estiver aberto, feche-o. Depois abra o PlacaCheco de novo (se não resolver, reinicie o computador). Os seus dados estão guardados."
        ));
    }
    let recursos = recursos(app)?;
    let node = recursos.join("node.exe");
    let script = recursos.join("app").join("server.mjs");
    if !node.is_file() || !script.is_file() {
        return Err("A instalação está incompleta. Instale o PlacaCheco de novo (os dados não são apagados).".into());
    }

    let mut comando = Command::new(node);
    comando
        .arg("--disable-warning=ExperimentalWarning")
        .arg(script)
        .current_dir(&dados)
        .env_remove("NODE_OPTIONS")
        .env("CRM_PORT", porta.to_string())
        .env("CRM_DATA", &dados)
        .env("CRM_PAI", "1")
        .env_remove("CRM_DATA_ANTIGA")
        .env("CRM_VERSAO", app.package_info().version.to_string())
        // A entrada fica aberta enquanto este programa viver: quando ela fecha, o servidor grava e sai.
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(SEM_JANELA);
    if TESTE_DADOS.is_some() {
        comando.env("CRM_SEM_WHATSAPP", "1");
    }
    if let Some(antiga) = pasta_antiga() {
        comando.env("CRM_DATA_ANTIGA", antiga);
    }
    let mut processo = comando
        .spawn()
        .map_err(|e| format!("Não consegui ligar o servidor do PlacaCheco: {e}"))?;

    let saida = processo.stdout.take().expect("stdout");
    let mut erros = processo.stderr.take().expect("stderr");
    let (aviso, pronto) = mpsc::channel();
    // As duas saídas são lidas até o fim, senão o node pararia ao encher o canal.
    thread::spawn(move || {
        for linha in BufReader::new(saida).split(b'\n').map_while(Result::ok) {
            let linha = String::from_utf8_lossy(&linha);
            let recado = match linha.trim_end() {
                "CRM-COPIANDO" => Aviso::Copiando,
                "CRM-COPIADO" => Aviso::Copiado,
                l if l.starts_with("CRM-PRONTO ") => Aviso::Pronto,
                l => match l.strip_prefix("CRM-ERRO-COPIA ") {
                    Some(motivo) => Aviso::ErroCopia(motivo.to_string()),
                    None => continue,
                },
            };
            let _ = aviso.send(recado);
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
    let mut limite = Instant::now() + Duration::from_secs(120);
    let (mut copiou, mut erro_copia) = (false, None);
    let falhou = loop {
        match pronto.recv_timeout(Duration::from_millis(200)) {
            Ok(Aviso::Pronto) => break false,
            Ok(Aviso::Copiando) => {
                // Muitas fotos e áudios podem demorar.
                limite = Instant::now() + Duration::from_secs(60 * 60);
                if let Some(j) = app.get_webview_window("main") {
                    let _ = j.eval("mostrarTexto('Copiando os seus dados do programa antigo… Não feche esta janela.')");
                }
            }
            Ok(Aviso::Copiado) => copiou = true,
            Ok(Aviso::ErroCopia(motivo)) => {
                erro_copia = Some(motivo);
                break true;
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break true,
            Err(mpsc::RecvTimeoutError::Timeout) if Instant::now() > limite => break true,
            Err(_) => {}
        }
    };
    if falhou {
        encerrar_servidor(app);
        thread::sleep(Duration::from_millis(200));
        let _ = std::fs::write(dados.join("logs").join("inicio-erro.log"), ultimo_erro.lock().unwrap().as_slice());
        if let Some(motivo) = erro_copia {
            return Err(format!(
                "Não consegui copiar os dados do programa antigo:\n{motivo}\n\nNada foi apagado nem alterado. Feche o CRM Placas Kanban, confira se há espaço no disco e abra o PlacaCheco de novo."
            ));
        }
        return Err(format!(
            "O PlacaCheco não conseguiu abrir.\n\nReinicie o computador e tente de novo. Os seus dados estão guardados.\nDetalhes em: {}",
            dados.join("logs").display()
        ));
    }
    Ok(copiou)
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
// Para ligar, a conversa abre no WhatsApp oficial do computador. Só exatamente whatsapp://send?phone=DIGITOS:
// nenhum outro comando, texto ou parâmetro passa para o programa de fora.
fn conversa_whatsapp(url: &Url) -> bool {
    url.scheme() == "whatsapp"
        && url.host_str() == Some("send")
        && matches!(url.path(), "" | "/")
        && url.fragment().is_none()
        && url
            .query()
            .and_then(|q| q.strip_prefix("phone="))
            .is_some_and(|n| (8..=15).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit()))
}
fn abrir_fora(url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto" | "tel") || conversa_whatsapp(url) {
        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
    }
}

fn criar_janela(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let ligou = Arc::new(AtomicBool::new(false));
    let visual = aparencia::ler(app);
    let janela = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("PlacaCheco")
        // Vidro (aba Aparência): só no Windows 11 a janela é transparente para o acrylic aparecer atrás da tela.
        // Ela nasce escondida e aparece quando a primeira tela já se pintou (sem piscar em branco ou vazia).
        .transparent(aparencia::suporta_vidro())
        .visible(false)
        .initialization_script(aparencia::script(&visual))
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
            if carga.event() == PageLoadEvent::Finished && !janela.is_visible().unwrap_or(true) {
                let _ = janela.show();
                let _ = janela.set_focus();
            }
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
                    Ok(copiou) => {
                        let url = Url::parse(&format!("http://127.0.0.1:{}/", porta())).expect("endereço");
                        let _ = janela.navigate(url);
                        if copiou {
                            avisar_copia(&app, &janela);
                        }
                    }
                    Err(texto) => {
                        let _ = janela.eval(&format!("mostrarErro({})", serde_json::Value::String(texto)));
                    }
                }
                // Mesmo se o servidor não abriu: uma versão nova pode ser justamente o conserto.
                atualizar::vigiar(app);
            });
        })
        .build()?;
    aparencia::aplicar(&janela, &visual);
    // Garantia: se a primeira tela demorar a avisar que carregou, a janela aparece mesmo assim.
    let j = janela.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(3));
        if !j.is_visible().unwrap_or(true) {
            let _ = j.show();
        }
    });
    Ok(janela)
}

// Só aparece na abertura em que os dados foram copiados.
fn avisar_copia(app: &AppHandle, janela: &WebviewWindow) {
    rfd::MessageDialog::new()
        .set_title(app.package_info().name.as_str())
        .set_description("Os seus dados do CRM Placas Kanban foram copiados para o PlacaCheco. A senha continua a mesma.\n\nConfira se está tudo aqui e depois desinstale o CRM Placas Kanban. Não use mais o programa antigo: os dois usam a mesma conexão do WhatsApp, e o que você fizer nele não aparece no PlacaCheco.")
        .set_parent(janela)
        .show();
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
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Servidor::default())
        .invoke_handler(tauri::generate_handler![aparencia::aparencia_salvar])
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
        .expect("não consegui abrir o PlacaCheco")
        .run(|app, evento| {
            if let RunEvent::Exit = evento {
                app.state::<Servidor>().fechando.store(true, Ordering::SeqCst);
                encerrar_servidor(app);
            }
        });
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn so_o_link_de_conversa_do_whatsapp_sai() {
        let passa = |u: &str| conversa_whatsapp(&Url::parse(u).expect("endereço"));
        assert!(passa("whatsapp://send?phone=5531999990000"));
        for ruim in [
            "whatsapp://send?phone=5531999990000&text=oi",
            "whatsapp://send?phone=%2B5531999990000",
            "whatsapp://send?phone=123",
            "whatsapp://send/x?phone=5531999990000",
            "whatsapp://call?phone=5531999990000",
            "whatsapp://send",
            "file://send?phone=5531999990000",
        ] {
            assert!(!passa(ruim), "{ruim}");
        }
    }
}
