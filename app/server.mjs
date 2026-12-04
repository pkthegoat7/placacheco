// PlacaCheco: servidor local. Os dados ficam todos neste computador (banco SQLite placacheco.db);
// o WhatsApp roda aqui também. Escuta só neste computador (127.0.0.1). Mensagens saem apenas quando você clica em Enviar.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import makeWASocket, {
  Browsers, BufferJSON, DisconnectReason, WAMessageStatus, downloadMediaMessage, fetchLatestBaileysVersion, getContentType, normalizeMessageContent, proto, useMultiFileAuthState
} from 'baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import * as B from './banco.mjs';
import * as P from './pedidos.mjs';
import * as BK from './backup.mjs';
import * as S from './seguranca.mjs';
import * as M from './migrar.mjs';
import { detalhesDa, midiaDa, numero, textoDa } from './mensagem.mjs';
import { criarRotas } from './rotas-whatsapp.mjs';
import './public/detecta-placa.js';

const gzip = promisify(zlib.gzip);
const PORT = Number(process.env.CRM_PORT) || 3428;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Os dados ficam fora da pasta do programa: atualizar ou desinstalar nunca mexe neles.
const DATA = process.env.CRM_DATA || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'PlacaCheco', 'data');
const TESTE = process.env.CRM_TESTE === '1';
const SEM_WHATSAPP = process.env.CRM_SEM_WHATSAPP === '1';
const AUTH = path.join(DATA, 'auth');
const PUBLIC = path.join(ROOT, 'public');
const MIDIA = path.join(DATA, 'midia');
const LIMITE_ENVIO = 50 * 1024 * 1024;
const LIMITE_BACKUP = 1024 * 1024 * 1024;
const LOGS = path.join(DATA, 'logs');
fs.mkdirSync(MIDIA, { recursive: true });
fs.mkdirSync(BK.pastaPadrao(DATA), { recursive: true });
fs.mkdirSync(LOGS, { recursive: true });

/* Registro em arquivo: um por dia, guardando os 14 últimos. Ajuda a descobrir o que deu errado. */
function arquivoLog() { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return path.join(LOGS, `crm-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.log`); }
function gravarLog(nivel, partes) {
  try {
    const txt = partes.map((x) => (x instanceof Error ? x.stack || x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
    fs.appendFileSync(arquivoLog(), `${new Date().toISOString()} ${nivel} ${txt}\n`);
  } catch {}
}
// Se o programa que abriu o servidor fechar, escrever na saída não pode virar erro.
for (const s of [process.stdout, process.stderr]) s.on('error', () => {});
for (const [nivel, fn] of [['INFO', 'log'], ['ERRO', 'error'], ['AVISO', 'warn']]) {
  const original = console[fn].bind(console);
  console[fn] = (...a) => { gravarLog(nivel, a); original(...a); };
}
try { for (const n of fs.readdirSync(LOGS).filter((n) => /^crm-.*\.log$/.test(n)).sort().slice(0, -14)) fs.rmSync(path.join(LOGS, n), { force: true }); } catch {}
process.on('unhandledRejection', (e) => console.error('Promessa sem tratamento:', e));
process.on('uncaughtException', (e) => console.error('Exceção sem tratamento:', e));

/* Estado: 'iniciando' (abrindo o banco) ou 'local' (pronto) */
const ARQ_BANCO = path.join(DATA, B.ARQ_BANCO);
let db = null, estado = 'iniciando';
const meta = (k, p = '') => (db ? B.lerMeta(db, k, p) : p);
function quem() { return { email: meta('quem_email'), nome: meta('quem_nome') || 'Você' }; }

/* Eventos ao vivo para a tela (quem ainda não digitou a senha só recebe o estado da sessão) */
const ouvintes = new Map();
function avisar(tipo, dados = {}) {
  for (const [res, o] of ouvintes) {
    if (!o.auth && tipo !== 'sessao') continue;
    const corpo = tipo === 'sessao' ? sessaoPublica(o.auth) : dados;
    try { if (res.destroyed) ouvintes.delete(res); else res.write(`event: ${tipo}\ndata: ${JSON.stringify(corpo)}\n\n`); }
    catch { ouvintes.delete(res); }
  }
}
let tPlacas = 0, jidsPend = new Set(), tMsgs = 0;
function avisarPlacas() { clearTimeout(tPlacas); tPlacas = setTimeout(() => avisar('placas'), 250); }
function avisarMensagens(jids) {
  for (const j of jids || []) jidsPend.add(j);
  if (!jids || !jids.length) jidsPend.add('*');
  clearTimeout(tMsgs);
  tMsgs = setTimeout(() => { const l = [...jidsPend]; jidsPend = new Set(); avisar('mensagens', { jids: l.includes('*') ? [] : l }); }, 250);
}
function estadoDados() {
  return {
    pendentes: db ? contarPendentes() : 0,
    ultimoBackup: meta('backup_ultimo') || null,
    externa: !!meta('backup_pasta'),
    erroBackup: meta('backup_erro_externo') || '',
    problemas: db ? db.prepare("SELECT COUNT(*) AS n FROM fila_erros WHERE situacao = 'pendente'").get().n : 0
  };
}
function avisarDados() { if (db) avisar('dados', estadoDados()); }

/* Sessão da tela: só a senha. O acesso vale até o CRM ser fechado (ou "Bloquear"). */
const sessoesUi = new Set();
const hashTok = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
function tokenDe(req) { const m = /(?:^|;\s*)crmk_s=([a-f0-9]{64})/.exec(req.headers.cookie || ''); return m ? m[1] : ''; }
function autenticado(req) { const t = tokenDe(req); return !!t && sessoesUi.has(hashTok(t)); }
function abrirSessaoUi(res) {
  const t = crypto.randomBytes(32).toString('hex');
  sessoesUi.add(hashTok(t));
  res.setHeader('Set-Cookie', `crmk_s=${t}; HttpOnly; SameSite=Strict; Path=/`);
}
function sessaoPublica(auth) {
  const base = { estado, versao: process.env.CRM_VERSAO || 'dev' };
  if (estado !== 'local') return base;
  const s = { ...base, senhaDefinida: S.temSenha(db), desbloqueado: !!auth, espera: S.espera(db) };
  if (auth) Object.assign(s, { logado: true, conta: { empresa_id: 'local', empresa: meta('empresa'), nome: meta('quem_nome') || '', email: meta('quem_email') }, dados: estadoDados(), origem: meta('origem') });
  return s;
}

/* Placas */
function lerPlacas(ids) { const mapa = new Map(); for (const id of ids) { const d = B.lerPlaca(db, id); if (d) mapa.set(id, d); } return mapa; }

/* Despachante: para quem vão as placas de consulta. Fica só neste computador. */
const ARQ_DESP = path.join(DATA, 'despachante.json');
function lerDesp() { try { const o = JSON.parse(fs.readFileSync(ARQ_DESP, 'utf8')); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }
function chaveLogin() { return String(meta('quem_email') || meta('empresa_id') || 'local').trim().toLowerCase(); }
function destinoSalvo() { return lerDesp()[chaveLogin()] || null; }
function salvarDestino(d, chave = chaveLogin()) {
  const t = lerDesp(); t[chave] = d;
  const temp = ARQ_DESP + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(t)); fs.renameSync(temp, ARQ_DESP);
}
function jidDeGrupo(jid) { return /^[\d-]+@g\.us$/.test(jid || ''); }
const jidConversa = (jid) => jidDePessoa(jid) || jidDeGrupo(jid); // status e canais ficam de fora
const semAparelho = (jid) => String(jid || '').replace(/:\d+@/, '@');
function destinoValido(d) {
  const jid = String(d?.jid || '');
  if (!jidDePessoa(jid) && !jidDeGrupo(jid)) return null;
  return { jid, nome: String(d?.nome || '').trim().slice(0, 120) || telefoneDe(jid) || 'Despachante', tipo: jidDeGrupo(jid) ? 'grupo' : 'contato' };
}
let envioConsulta = false;

/* Registro de atividades */
function anotar(acao, alvo = '', detalhes = {}) {
  if (!db) return;
  try { B.anotar(db, acao, String(alvo || '').slice(0, 200), detalhes, quem()); } catch (e) { console.error('Registro de atividade:', e?.message); }
}
function nomeDoChat(jid) {
  const c = db.prepare('SELECT nome, telefone FROM chats WHERE jid = ?').get(jid);
  return c?.nome || c?.telefone || telefoneDe(jid) || jid;
}

/* Fila deste PC: o que chega do WhatsApp entra primeiro aqui e é aplicado ao banco logo em seguida,
   cada item numa transação junto com a sua retirada da fila. Se algo der errado, nada se perde. */
function enfileirar(tipo, dados) {
  if (!db) return;
  db.prepare('INSERT INTO fila (tipo, dados) VALUES (?, ?)').run(tipo, JSON.stringify(dados));
  agendarFlush(0);
}
let tFlush = 0, rodando = false, umPorVez = false, falhasSeguidas = 0;
const falhasItem = new Map();
function agendarFlush(ms) { clearTimeout(tFlush); tFlush = setTimeout(esvaziarFila, ms); }
function contarPendentes() { return db.prepare('SELECT COUNT(*) AS n FROM fila').get().n; }
// Erro passageiro (disco ocupado, cheio, sem acesso) = tenta de novo depois, sem separar o item.
function ehPassageiro(e) { return /SQLITE_(BUSY|LOCKED|FULL|IOERR|CANTOPEN|READONLY)|database is locked|disk/i.test(String(e?.message || '') + ' ' + String(e?.code || '') + ' ' + String(e?.errstr || '')); }
function esvaziarFila() {
  if (!db || rodando) return;
  rodando = true;
  let seqs = [], mais = false;
  const inicio = Date.now();
  try {
    for (;;) {
      if (Date.now() - inicio > 300) { mais = true; break; } // deixa a tela respirar durante a sincronização grande
      const linhas = db.prepare('SELECT seq, tipo, dados FROM fila ORDER BY seq LIMIT 400').all();
      if (!linhas.length) break;
      const l = linhas[0];
      if (l.tipo !== 'reg') {
        seqs = [l.seq];
        const d = JSON.parse(l.dados);
        const r = B.transacao(db, () => { const r = B.aplicarItem(db, l.tipo, d, { quem: quem() }); db.prepare('DELETE FROM fila WHERE seq = ?').run(l.seq); return r; });
        falhasItem.delete(l.seq); seqs = [];
        if (l.tipo === 'mover') { avisarMensagens([]); avisarPlacas(); avisar('pedidos'); }
        else if (l.tipo === 'editar' || l.tipo === 'ocultar' || l.tipo === 'reacao') avisarMensagens([d.jid]);
        else if (l.tipo === 'status') { if (r.mudou) { avisar('status', { jid: d.jid, id: d.id, status: d.status }); avisarMensagens([d.jid]); } }
        else if (l.tipo === 'chat') avisarMensagens([]); // sem a conversa na lista: a tela não a marca como lida por isso
        else if (l.tipo === 'consulta') avisarPlacas();
        else if (l.tipo === 'placas' && r.feitas?.length) { avisarPlacas(); avisar('placa-auto', { placas: r.feitas }); }
        continue;
      }
      // Junta registros seguidos em um lote só. Depois de uma recusa, aplica um por vez para isolar o problema.
      const lote = { msgs: [], chats: [], nomes: [], datas: [] }, maximo = umPorVez ? 1 : 400;
      let i = 0, tam = 0;
      seqs = [];
      while (i < linhas.length && linhas[i].tipo === 'reg' && tam < 1.5e6 && lote.msgs.length < 400 && seqs.length < maximo) {
        const d = JSON.parse(linhas[i].dados);
        for (const k of Object.keys(lote)) if (Array.isArray(d[k])) lote[k].push(...d[k]);
        tam += linhas[i].dados.length; seqs.push(linhas[i].seq); i++;
      }
      const novas = B.transacao(db, () => {
        const n = B.registrarMensagens(db, lote);
        const del = db.prepare('DELETE FROM fila WHERE seq = ?');
        for (const s of seqs) del.run(s);
        return n;
      });
      for (const s of seqs) falhasItem.delete(s);
      seqs = [];
      const jidsLote = [...new Set([...lote.chats.map((c) => c.jid), ...lote.msgs.map((m) => m.jid)])];
      if (jidsLote.length) avisarMensagens(jidsLote);
      if (novas.length) {
        const chegaram = novas.filter((n) => n.notificar && !n.de_mim);
        avisarNovas(chegaram);
        cadastrarPlacas(chegaram.filter((n) => jidDePessoa(n.jid))); // placas escritas em grupos não entram sozinhas
      }
    }
    umPorVez = false; falhasSeguidas = 0;
  } catch (e) {
    if (!ehPassageiro(e) && seqs.length) {
      // Item com defeito: isola e, se ele sozinho falhar 3 vezes, separa (fila_erros) para não travar o resto.
      if (seqs.length > 1) umPorVez = true;
      else {
        const n = (falhasItem.get(seqs[0]) || 0) + 1;
        falhasItem.set(seqs[0], n);
        if (n >= 3) {
          try {
            B.transacao(db, () => {
              db.prepare("INSERT INTO fila_erros (origem, seq_original, tipo, dados, erro, ts) SELECT 'fila', seq, tipo, dados, ?, ? FROM fila WHERE seq = ?").run(String(e?.message || e), Date.now(), seqs[0]);
              db.prepare('DELETE FROM fila WHERE seq = ?').run(seqs[0]);
            });
            console.error('Registro com defeito separado (fila_erros):', seqs[0], e?.message);
          } catch (e2) { console.error('Separar item:', e2?.message); }
          falhasItem.delete(seqs[0]);
        }
      }
      console.warn('Item da fila recusado:', e?.message);
      mais = true;
    } else {
      falhasSeguidas++;
      console.error('Gravar no banco:', e?.message);
      rodando = false;
      avisarDados();
      agendarFlush(Math.min(60000, 2000 * 2 ** Math.min(falhasSeguidas - 1, 5)));
      return;
    }
  } finally { rodando = false; }
  avisarDados();
  if (mais) agendarFlush(10);
}
setInterval(() => { if (db && !rodando && contarPendentes() > 0) agendarFlush(0); }, 30000);
// Mensagens que ainda estão na fila já aparecem na conversa.
function pendentesDoChat(jid) {
  const saida = [];
  for (const r of db.prepare("SELECT dados FROM fila WHERE tipo = 'reg' ORDER BY seq LIMIT 2000").all()) {
    if (!r.dados.includes(jid)) continue;
    try { for (const m of JSON.parse(r.dados).msgs || []) if (m.jid === jid) saida.push({ id: m.id, de_mim: m.de_mim ? 1 : 0, ts: m.ts, texto: m.texto, midia_tipo: m.midia_tipo, pendente: true }); } catch {}
  }
  return saida;
}

/* WhatsApp */
const wa = { status: 'desligado', qr: null, numero: '' };
let sock = null, tentativas = 0, geracao = 0;
function setWa(mudanca) { Object.assign(wa, mudanca); avisar('whatsapp', wa); }
function jidDePessoa(jid) { return /@(s\.whatsapp\.net|lid)$/.test(jid || ''); }
function telefoneDe(jid) { return jid && jid.endsWith('@s.whatsapp.net') ? '+' + jid.split('@')[0].split(':')[0] : ''; }
function arquivoMidia(jid, id) { return path.join(MIDIA, crypto.createHash('sha256').update(jid + '|' + id).digest('hex')); }
function midiaSalva(jid, id) {
  const r = db.prepare('SELECT midia FROM mensagens WHERE jid = ? AND id = ?').get(jid, id);
  return r?.midia ? JSON.parse(r.midia, BufferJSON.reviver) : null;
}
const baixando = new Map();
function baixarMidia(jid, id, salvo) {
  const destino = arquivoMidia(jid, id);
  if (fs.existsSync(destino)) return Promise.resolve(destino);
  if (baixando.has(destino)) return baixando.get(destino);
  const msg = { key: salvo.key, message: proto.Message.fromObject(salvo.message) };
  const temp = destino + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  const tarefa = (async () => {
    try {
      const opcoes = { logger: pino({ level: 'silent' }) };
      if (sock && wa.status === 'conectado') opcoes.reuploadRequest = (m) => sock.updateMediaMessage(m);
      const fluxo = await downloadMediaMessage(msg, 'stream', {}, opcoes);
      await pipeline(fluxo, fs.createWriteStream(temp));
      fs.renameSync(temp, destino);
      return destino;
    } finally { fs.rmSync(temp, { force: true }); baixando.delete(destino); }
  })();
  baixando.set(destino, tarefa);
  return tarefa;
}
function infoMidia(salvo) {
  const m = normalizeMessageContent(proto.Message.fromObject(salvo.message));
  const c = m[getContentType(m)] || {};
  return { mime: String(c.mimetype || '').split(';')[0].trim().toLowerCase(), nome: c.fileName || '' };
}
function abreNaTela(mime) { return /^(image\/(jpeg|png|webp|gif)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+)$/.test(mime); }
function pnLimpo(pn) { const d = /^(\d+)[:@]/.exec(pn || ''); return d ? d[1] + '@s.whatsapp.net' : ''; }
// O WhatsApp identifica a mesma pessoa por um código interno (lid) ou pelo telefone. Cada conversa fica sob um só.
function canonico(jid, banco = db) {
  if (!jid?.endsWith('@s.whatsapp.net')) return jid;
  return banco.prepare('SELECT lid FROM lid_pn WHERE pn = ?').get(pnLimpo(jid))?.lid || jid;
}
function telefoneDoChat(jid, banco = db) { return telefoneDe(jid) || telefoneDe(banco.prepare('SELECT pn FROM lid_pn WHERE lid = ?').get(jid)?.pn || ''); }
function chatEntrada(jid, banco = db) {
  const c = banco.prepare('SELECT nome, forte FROM contatos WHERE jid = ?').get(jid);
  return { jid, nome: c?.nome || '', forte: !!c?.forte, telefone: telefoneDoChat(jid, banco) };
}
const salvaContato = (jid, nome, forte) => db.prepare(`INSERT INTO contatos (jid, nome, forte) VALUES (?, ?, ?) ON CONFLICT(jid) DO UPDATE SET
    nome = CASE WHEN excluded.forte >= contatos.forte THEN excluded.nome ELSE contatos.nome END, forte = MAX(excluded.forte, contatos.forte)`).run(jid, nome, forte);
function mapear(lidBruto, pnBruto) {
  const pn = pnLimpo(pnBruto), lid = (lidBruto || '').replace(/:\d+@/, '@');
  if (!pn || !lid.endsWith('@lid')) return;
  if (db.prepare('SELECT pn FROM lid_pn WHERE lid = ?').get(lid)?.pn === pn) return;
  db.prepare('INSERT OR REPLACE INTO lid_pn (lid, pn) VALUES (?, ?)').run(lid, pn);
  enfileirar('mover', { de: pn, para: lid, telefone: telefoneDe(pn) });
}
// Toda placa que o cliente mandar entra sozinha no cadastro. Placa já cadastrada fica como está.
function docsDePlacas(novas, banco = db) {
  const docs = [], vistas = new Set();
  for (const n of novas) {
    if (/^\[(Contato|Localização)\]/.test(n.texto)) continue;
    const achadas = [...new Set(globalThis.acharPlacas(n.texto).map((a) => a.placa))].filter((p) => !vistas.has(p));
    if (!achadas.length) continue;
    const c = chatEntrada(n.jid, banco);
    const nome = /^\+?[\d\s()-]+$/.test(c.nome || '') ? '' : c.nome || '';
    const d = new Date(n.ts * 1000), dia = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    achadas.forEach((placa, i) => {
      vistas.add(placa);
      docs.push({ id: 'auto-' + placa, doc: {
        placa, cliente: nome, telefone: c.telefone || '', restricao: '', etapa: 'recebida', dataRecebida: dia, dataRemovida: '',
        cobrado: 0, recebido: false, dataRecebimento: '', parceiro: '', repasse: 0, repassado: false, dataRepasse: '', custo: 0, obs: '', jid: n.jid,
        revendedor: '', comissao: 0, comissaoPaga: false, dataComissao: '', createdAt: Date.now() + i, automatica: true,
        historico: [{ ts: Date.now(), de: '', para: 'recebida', auto: true }]
      } });
    });
  }
  return docs;
}
function cadastrarPlacas(novas) { const docs = docsDePlacas(novas); if (docs.length) enfileirar('placas', { docs }); }
function souEu(jid) { const j = semAparelho(jid); return !!j && [sock?.user?.id, sock?.user?.lid].some((x) => x && semAparelho(x) === j); }
function converterMensagem(msg, notificar) {
  const k = msg.key;
  if (!k?.id || !k.remoteJid) return null;
  if (k.remoteJid.endsWith('@lid') && k.remoteJidAlt?.endsWith('@s.whatsapp.net')) mapear(k.remoteJid, k.remoteJidAlt);
  if (k.remoteJid.endsWith('@s.whatsapp.net') && k.remoteJidAlt?.endsWith('@lid')) mapear(k.remoteJidAlt, k.remoteJid);
  const jid = canonico(k.remoteJid);
  if (!jidConversa(jid)) return null;
  const texto = textoDa(msg.message);
  if (texto === null) return null;
  const grupo = jidDeGrupo(jid);
  const autor = grupo && !k.fromMe ? semAparelho(k.participant || msg.participant) : '';
  if (autor.endsWith('@lid') && k.participantAlt?.endsWith('@s.whatsapp.net')) mapear(autor, k.participantAlt);
  if (autor.endsWith('@s.whatsapp.net') && k.participantAlt?.endsWith('@lid')) mapear(k.participantAlt, autor);
  if (!k.fromMe && msg.pushName && (!grupo || jidDePessoa(autor))) salvaContato(grupo ? canonico(autor) : jid, msg.pushName, 0);
  if (grupo && notificar) buscarNomeGrupo(jid); // no histórico o nome já vem junto; nada de rajada de consultas
  const midia = midiaDa(msg), d = detalhesDa(msg);
  let citada = null;
  if (d.citada) {
    const original = db.prepare('SELECT de_mim FROM mensagens WHERE jid = ? AND id = ?').get(jid, d.citada.id);
    citada = JSON.stringify({ ...d.citada, de_mim: original ? !!original.de_mim : souEu(d.citada.autor) });
  }
  // Mensagem decodificada sem status não pode virar "falhou" (0 é o padrão do formato).
  const status = k.fromMe && Object.hasOwn(msg, 'status') && msg.status != null ? Number(msg.status) : null;
  return { jid, msg: {
    jid, id: k.id, de_mim: !!k.fromMe, ts: numero(msg.messageTimestamp) || Math.floor(Date.now() / 1000), texto, midia_tipo: midia?.tipo || null, midia: midia?.dados || null,
    autor, autor_nome: autor ? String(msg.pushName || '').slice(0, 120) : '', status: Number.isInteger(status) ? status : null,
    citada, extra: d.extra, crua: d.crua, encaminhada: d.encaminhada, notificar: !!notificar
  } };
}
// Mensagem apagada ou editada no WhatsApp: atualiza o texto guardado. Só quem escreveu (ou o admin que apaga) altera.
function alteracaoDe(msg) {
  const pm = normalizeMessageContent(msg.message)?.protocolMessage;
  if (!pm?.key?.id || !msg.key?.remoteJid) return null;
  const T = proto.Message.ProtocolMessage.Type;
  const jid = canonico(msg.key.remoteJid);
  if (!jidConversa(jid)) return null;
  const grupo = jidDeGrupo(jid);
  const autor = grupo && !msg.key.fromMe ? semAparelho(msg.key.participant || msg.participant) : '';
  const quem = { deMim: !!msg.key.fromMe, autor };
  if (pm.type === T.REVOKE) return { jid, id: pm.key.id, texto: '[Mensagem apagada]', apagada: true, ...(grupo ? {} : quem) }; // no grupo o admin apaga a dos outros
  if (pm.type === T.MESSAGE_EDIT && pm.editedMessage) {
    const novo = textoDa(pm.editedMessage);
    if (novo != null) return { jid, id: pm.key.id, texto: novo.replace(/^\[(Foto|Vídeo|Documento)\] /, ''), ...quem };
  }
  return null;
}
const quemReagiu = (chave) => (chave?.fromMe ? '' : canonico(semAparelho(chave?.participant || chave?.remoteJid)));
function guardarReacao(chave, reacao, deQuem) {
  if (!chave?.id || !chave.remoteJid || !deQuem) return;
  const jid = canonico(semAparelho(chave.remoteJid));
  if (jidConversa(jid)) enfileirar('reacao', { jid, id: chave.id, autor: quemReagiu(deQuem), emoji: reacao?.text || '', ts: Math.floor(Date.now() / 1000) });
}
function registrar(mensagens, notificar) {
  const msgs = [], reacoes = [];
  for (const m of mensagens) {
    const alt = alteracaoDe(m);
    if (alt) { enfileirar('editar', alt); continue; }
    const c = converterMensagem(m, notificar);
    if (!c) continue;
    msgs.push(c.msg);
    for (const r of m.reactions || []) reacoes.push([{ remoteJid: c.jid, id: c.msg.id }, r]);
  }
  for (let i = 0; i < msgs.length; i += 200) {
    const parte = msgs.slice(i, i + 200);
    enfileirar('reg', { msgs: parte, chats: [...new Set(parte.map((m) => m.jid))].map((j) => chatEntrada(j)) });
  }
  for (const [chave, r] of reacoes) guardarReacao(chave, r, r.key); // depois das mensagens, na ordem da fila
  return msgs;
}
const gruposPedidos = new Set();
function guardarGrupos(grupos) {
  const nomes = [];
  for (const g of grupos || []) {
    if (!jidDeGrupo(g?.id) || !g.subject) continue;
    salvaContato(g.id, g.subject, 1); nomes.push({ jid: g.id, nome: g.subject, forte: true });
  }
  for (let i = 0; i < nomes.length; i += 500) enfileirar('reg', { nomes: nomes.slice(i, i + 500) });
}
function buscarNomeGrupo(jid) {
  if (wa.status !== 'conectado' || !sock || gruposPedidos.has(jid) || db.prepare('SELECT 1 FROM contatos WHERE jid = ?').get(jid)) return;
  gruposPedidos.add(jid);
  sock.groupMetadata(jid).then((g) => guardarGrupos([g])).catch((e) => console.warn('Nome do grupo:', e?.message));
}
// Fixada e silenciada vêm em segundos ou milissegundos, conforme a origem; aqui sempre em milissegundos.
const emMs = (v) => { const n = numero(v); return n < 0 ? -1 : n > 0 && n < 1e11 ? n * 1000 : n; };
function estadoDoChat(c) {
  const d = {};
  if (typeof c.archived === 'boolean') d.arquivada = c.archived ? 1 : 0;
  if (c.pinned !== undefined) d.fixada = c.pinned ? emMs(c.pinned) : 0;
  if (c.muteEndTime !== undefined) d.silenciada_ate = c.muteEndTime ? emMs(c.muteEndTime) : 0;
  // Contagem junto com mensagens é só o aviso de chegada; aqui interessa o "marcar como lida/não lida".
  if (!c.messages && c.unreadCount === 0) { d.nao_lidas = 0; d.marcada_nao_lida = 0; }
  if (!c.messages && c.unreadCount === -1) d.marcada_nao_lida = 1;
  return Object.keys(d).length ? d : null;
}
function avisarNovas(novas) {
  const recentes = novas.filter((n) => n.ts > Date.now() / 1000 - 120).slice(-5);
  for (const n of recentes) {
    const c = db.prepare('SELECT nome, telefone, silenciada_ate FROM chats WHERE jid = ?').get(n.jid);
    avisar('nova', { jid: n.jid, id: n.id, nome: c?.nome || c?.telefone || '', autor_nome: n.autor ? rotas.nomeDe(n.autor, n.autor_nome) : '', texto: String(n.texto).slice(0, 200), silenciada: !!c && (c.silenciada_ate === -1 || c.silenciada_ate > Date.now()) });
  }
}
/* Chamadas: só avisa a tela e permite recusar. Não há voz nem vídeo aqui. */
const chamadas = new Map();
const ESTADOS_CHAMADA = { offer: 'tocando', accept: 'atendida', reject: 'recusada', timeout: 'perdida', terminate: 'encerrada' };
function avisarChamadas(lista) {
  for (const c of lista || []) {
    const estadoChamada = ESTADOS_CHAMADA[c.status];
    if (!estadoChamada || !c.id || (c.offline && c.status === 'offer')) continue;
    if (c.status === 'offer') { chamadas.set(c.id, c.from); if (chamadas.size > 50) chamadas.delete(chamadas.keys().next().value); }
    else chamadas.delete(c.id);
    const jid = canonico(semAparelho(c.isGroup && c.groupJid ? c.groupJid : c.chatId || c.from));
    const telefone = telefoneDe(pnLimpo(c.callerPn)) || telefoneDoChat(jid);
    avisar('chamada', { id: c.id, jid, nome: rotas.nomeDe(jid) || telefone, telefone, video: !!c.isVideo, grupo: !!c.isGroup, estado: estadoChamada });
  }
}
const ESTADOS_PRESENCA = { composing: 'digitando', recording: 'gravando', available: 'online', unavailable: 'offline' };
function avisarPresenca({ id, presences }) {
  const jid = canonico(semAparelho(id));
  if (!jidConversa(jid)) return;
  for (const [quemJid, p] of Object.entries(presences || {})) {
    const estadoPresenca = ESTADOS_PRESENCA[p?.lastKnownPresence];
    const autor = canonico(semAparelho(quemJid));
    if (estadoPresenca) avisar('presenca', { jid, autor, nome: rotas.nomeDe(autor), estado: estadoPresenca, visto_ts: Number(p.lastSeen) || 0 });
  }
}
function guardarContatos(contatos) {
  const nomes = [];
  for (const c of contatos || []) {
    if (c.id?.endsWith('@lid') && c.phoneNumber) mapear(c.id, c.phoneNumber);
    if (c.id?.endsWith('@s.whatsapp.net') && c.lid) mapear(c.lid, c.id);
    const forte = c.name || c.verifiedName, nome = forte || c.notify;
    if (!nome) continue;
    const jids = new Set([c.id, c.lid, c.phoneNumber].filter((j) => j && jidDePessoa(j)).map((j) => canonico(j)));
    for (const jid of jids) {
      const atual = db.prepare('SELECT nome, forte FROM contatos WHERE jid = ?').get(jid);
      const f = forte ? 1 : 0;
      if (atual && ((atual.nome === nome && atual.forte >= f) || atual.forte > f)) continue;
      salvaContato(jid, nome, f); nomes.push({ jid, nome, forte: !!forte });
    }
  }
  for (let i = 0; i < nomes.length; i += 500) enfileirar('reg', { nomes: nomes.slice(i, i + 500) });
}
async function preencherTelefones(socket) {
  try {
    const lids = db.prepare("SELECT jid FROM chats WHERE telefone = '' AND jid LIKE '%@lid' LIMIT 1000").all().map((r) => r.jid);
    if (!lids.length) return;
    const pares = await socket.signalRepository.lidMapping.getPNsForLIDs(lids);
    const chats = [];
    for (const p of pares || []) { mapear(p.lid, p.pn); chats.push({ jid: p.lid.replace(/:\d+@/, '@'), nome: '', forte: false, telefone: telefoneDe(pnLimpo(p.pn)) }); }
    if (chats.length) enfileirar('reg', { chats });
  } catch (e) { console.error('Telefones:', e?.message); }
}
let fimSync = 0;
function marcarSync(valor) {
  setWa({ sync: valor });
  clearTimeout(fimSync);
  if (valor !== null) fimSync = setTimeout(() => setWa({ sync: null }), 120000);
}
async function conectar() {
  if (!db || SEM_WHATSAPP) return;
  const minha = ++geracao;
  clearTimeout(tReconectaWa);
  if (sock) { const velho = sock; sock = null; try { velho.end(undefined); } catch {} }
  setWa({ status: 'conectando', qr: null });
  fs.mkdirSync(AUTH, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(AUTH);
  let version;
  try { ({ version } = await fetchLatestBaileysVersion()); } catch { /* usa a versão padrão da biblioteca */ }
  if (minha !== geracao) return;
  sock = makeWASocket({
    auth: state, ...(version ? { version } : {}),
    getMessage: async (chave) => mensagemParaReenvio(chave),
    browser: Browsers.windows('PlacaCheco'),
    logger: pino({ level: 'silent' }),
    markOnlineOnConnect: false, // o celular continua recebendo notificações
    syncFullHistory: true,
    shouldSyncHistoryMessage: () => true
  });
  ligarEventos(sock, minha, saveCreds);
}
// O WhatsApp pede de novo uma mensagem minha quando o outro lado não conseguiu abrir.
function mensagemParaReenvio(chave) {
  const r = db?.prepare('SELECT texto, midia, crua, midia_tipo FROM mensagens WHERE jid = ? AND id = ? AND de_mim = 1 AND apagada = 0').get(canonico(semAparelho(chave?.remoteJid)), chave?.id || '');
  if (!r) return undefined;
  const guardada = r.midia || r.crua;
  return guardada ? proto.Message.fromObject(JSON.parse(guardada, BufferJSON.reviver).message) : r.midia_tipo ? undefined : proto.Message.fromObject({ conversation: r.texto });
}
function ligarEventos(este, minha, saveCreds) {
  const ouvir = (nome, rotulo, fn) => este.ev.on(nome, (dados) => {
    if (minha !== geracao) return;
    try { fn(dados); } catch (e) { console.error(rotulo + ':', e?.message); }
  });
  este.ev.on('creds.update', saveCreds);
  este.ev.on('connection.update', async (u) => {
    if (minha !== geracao) return;
    if (u.qr) setWa({ status: 'qr', qr: await QRCode.toDataURL(u.qr, { margin: 2, width: 320 }) });
    if (u.connection === 'open') {
      tentativas = 0;
      setWa({ status: 'conectado', qr: null, numero: telefoneDe((este.user?.id || '').replace(/:\d+@/, '@')) });
      anotar('whatsapp_conectado', wa.numero);
      preencherTelefones(este);
      gruposPedidos.clear();
      Promise.resolve(este.groupFetchAllParticipating?.()).then((g) => { if (minha === geracao) guardarGrupos(Object.values(g || {})); }).catch((e) => console.warn('Grupos:', e?.message));
    }
    if (u.connection === 'close') {
      const codigo = u.lastDisconnect?.error?.output?.statusCode;
      console.warn('WhatsApp fechou a conexão. Código:', codigo, u.lastDisconnect?.error?.message || '');
      const sessaoPerdida = codigo === DisconnectReason.loggedOut || codigo === DisconnectReason.forbidden || codigo === DisconnectReason.multideviceMismatch;
      if (sessaoPerdida) {
        // O celular desconectou este PC: apaga a sessão do WhatsApp (não os dados) e mostra um QR Code novo.
        limparSessaoWa();
        setWa({ status: 'conectando', qr: null, numero: '' });
        agendarConexao(1000);
      } else if (codigo === DisconnectReason.connectionReplaced) {
        setWa({ status: 'substituido', qr: null });
      } else if (codigo === DisconnectReason.restartRequired) {
        agendarConexao(0);
      } else {
        tentativas++;
        setWa({ status: 'reconectando', qr: null });
        agendarConexao(Math.min(30000, 1000 * 2 ** Math.min(tentativas, 5)));
      }
    }
  });
  este.ev.on('messages.upsert', ({ messages, type }) => {
    if (minha !== geracao) return;
    try {
      const msgs = registrar(messages, type === 'notify');
      if (msgs.length) avisarMensagens([...new Set(msgs.map((m) => m.jid))]);
    } catch (e) { console.error('Mensagens recebidas:', e?.message); }
  });
  este.ev.on('messaging-history.set', ({ chats, contacts, messages, lidPnMappings, progress }) => {
    if (minha !== geracao) return;
    try {
      for (const m of lidPnMappings || []) mapear(m.lid, m.pn);
      guardarContatos(contacts);
      const lista = [];
      for (const c of chats || []) {
        const jid = canonico(c.id);
        if (!jidConversa(jid)) continue;
        if (jidDeGrupo(jid) && c.name) salvaContato(jid, c.name, 1);
        const marcas = {}; // fixada, silenciada e arquivada no celular
        if (c.pinned) marcas.fixada = emMs(c.pinned);
        if (c.muteEndTime && numero(c.muteEndTime)) marcas.silenciada_ate = emMs(c.muteEndTime);
        if (c.archived) marcas.arquivada = 1;
        lista.push({ chat: chatEntrada(jid), ts: numero(c.conversationTimestamp || c.lastMessageRecvTimestamp), marcas });
      }
      for (let i = 0; i < lista.length; i += 500) {
        const parte = lista.slice(i, i + 500);
        enfileirar('reg', { chats: parte.map((x) => x.chat), datas: parte.filter((x) => x.ts).map((x) => ({ jid: x.chat.jid, ts: x.ts })) });
      }
      for (const x of lista) if (Object.keys(x.marcas).length) enfileirar('chat', { jid: x.chat.jid, ...x.marcas });
      registrar(messages || [], false);
      if (progress != null) marcarSync(progress >= 100 ? null : Math.round(progress));
      else if (wa.sync != null) marcarSync(wa.sync);
    } catch (e) { console.error('Histórico:', e?.message); }
  });
  este.ev.on('messaging-history.status', (s) => { if (s?.status === 'complete') marcarSync(null); });
  este.ev.on('contacts.upsert', guardarContatos);
  este.ev.on('contacts.update', guardarContatos);
  ouvir('contacts.update', 'Foto do contato', (lista) => {
    for (const c of lista || []) if (c.id && c.imgUrl !== undefined) rotas.esquecerFoto(canonico(c.id));
  });
  ouvir('messages.update', 'Status das mensagens', (lista) => {
    for (const { key, update } of lista || []) {
      if (!key?.fromMe || !key.id || typeof update?.status !== 'number') continue;
      enfileirar('status', { jid: canonico(semAparelho(key.remoteJid)), id: key.id, status: update.status });
    }
  });
  // Em grupos, a confirmação vem de cada pessoa.
  ouvir('message-receipt.update', 'Confirmações do grupo', (lista) => {
    for (const { key, receipt } of lista || []) {
      const status = receipt?.readTimestamp ? WAMessageStatus.READ : receipt?.receiptTimestamp ? WAMessageStatus.DELIVERY_ACK : 0;
      if (status && key?.id && key.fromMe) enfileirar('status', { jid: key.remoteJid, id: key.id, status });
    }
  });
  ouvir('messages.reaction', 'Reações', (lista) => { for (const r of lista || []) guardarReacao(r.key, r.reaction, r.reaction?.key); });
  // "Apagar para mim" feito no celular: some daqui da tela, mas continua guardada.
  ouvir('messages.delete', 'Apagadas no celular', (d) => {
    for (const k of d?.keys || []) if (k.id && k.remoteJid) enfileirar('ocultar', { jid: canonico(k.remoteJid), id: k.id });
  });
  ouvir('chats.update', 'Conversas', (lista) => {
    for (const c of lista || []) {
      const d = c.id && estadoDoChat(c);
      if (d && jidConversa(canonico(c.id))) enfileirar('chat', { jid: canonico(c.id), ...d });
    }
  });
  ouvir('groups.upsert', 'Grupos', guardarGrupos);
  ouvir('groups.update', 'Grupos', guardarGrupos);
  ouvir('presence.update', 'Presença', avisarPresenca);
  ouvir('call', 'Chamadas', avisarChamadas);
}
// Só nos testes: um WhatsApp de mentira (testes\socket-simulado.mjs) no lugar da conexão de verdade.
async function ligarSimulado() {
  const modulo = await import(pathToFileURL(process.env.CRM_SOCKET_SIMULADO).href);
  sock = modulo.default();
  ligarEventos(sock, ++geracao, () => {});
}
let tReconectaWa = 0;
function agendarConexao(ms) { clearTimeout(tReconectaWa); tReconectaWa = setTimeout(() => conectar().catch(falhaAoConectar), ms); }
function limparSessaoWa() { fs.rmSync(AUTH, { recursive: true, force: true }); fs.mkdirSync(AUTH, { recursive: true }); }
function falhaAoConectar(e) {
  console.error('WhatsApp:', e);
  tentativas++;
  setWa({ status: 'reconectando', qr: null });
  agendarConexao(Math.min(30000, 1000 * 2 ** Math.min(tentativas, 5)));
}

/* Abertura do banco */
function iniciar() {
  if (!fs.existsSync(ARQ_BANCO)) { B.criarVazio(ARQ_BANCO); console.log('Instalação nova: banco local criado.'); }
  db = B.abrir(ARQ_BANCO);
  const problema = B.conferir(db);
  if (problema) console.error('ATENÇÃO: conferência do banco:', problema);
  estado = 'local';
  avisar('sessao');
  agendarFlush(0);
  if (TESTE && SEM_WHATSAPP && process.env.CRM_SOCKET_SIMULADO) ligarSimulado().catch((e) => console.error('Simulado:', e));
  else conectar().catch(falhaAoConectar);
  setTimeout(backupAutomatico, TESTE ? 1500 : 60000);
}

/* Backup */
function carimbo() { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
function horaCarimbo() { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${carimbo()}_${p(d.getHours())}${p(d.getMinutes())}`; }
function backupAutomatico() {
  if (!db) return;
  try {
    if (BK.precisaBackupAutomatico(db)) {
      const r = BK.fazerBackup(db, DATA, 'auto');
      if (r.erroExterno) console.warn('Backup externo:', r.erroExterno);
      avisarDados();
    }
  } catch (e) { console.error('Backup automático:', e?.message); }
}
setInterval(backupAutomatico, 60 * 60 * 1000);
function infoBackups() {
  return {
    pasta: BK.pastaPadrao(DATA), pastaEscolhida: meta('backup_pasta'), pastaExterna: BK.pastaExterna(db),
    ultimo: meta('backup_ultimo') || null, ultimoExterno: meta('backup_ultimo_externo') || null, erroExterno: meta('backup_erro_externo'),
    arquivos: BK.listar(db, DATA), ...B.contagens(db), conversas: B.contagens(db).chats
  };
}
// Troca o banco inteiro por uma cópia .db. Antes: aplica a fila e guarda uma cópia do estado atual.
// A senha atual, a pasta de backup e os itens com defeito (fila_erros) continuam valendo.
function restaurarBanco(arquivo, temPedidos) {
  clearTimeout(tFlush);
  esvaziarFila();
  if (contarPendentes() > 0) throw new Error('Ainda há mensagens sendo gravadas. Tente de novo em alguns segundos.');
  const seguranca = BK.fazerBackup(db, DATA, 'antes-de-restaurar', { soPadrao: true }).arquivo;
  const manter = db.prepare("SELECT chave, valor FROM meta WHERE chave LIKE 'senha_%' OR chave LIKE 'recuperacao_%' OR chave LIKE 'backup_%'").all();
  const erros = db.prepare('SELECT origem, seq_original, empresa, tipo, dados, erro, ts, situacao FROM fila_erros').all();
  // Cópia sem a tabela de pedidos (feita pelo CRM Placas): os pedidos deste app continuam.
  const guardar = temPedidos ? null : B.exportarPedidos(db);
  const tmp = ARQ_BANCO + '.restaurando';
  for (const s of ['', '-wal', '-shm']) fs.rmSync(tmp + s, { force: true });
  fs.copyFileSync(arquivo, tmp);
  const novo = B.abrir(tmp);
  try {
    B.transacao(novo, () => {
      for (const m of manter) B.gravarMeta(novo, m.chave, m.valor);
      if (guardar) B.juntarPedidos(novo, guardar.pedidos, guardar.revendas);
      if (!manter.some((m) => m.chave === 'senha_erros')) B.gravarMeta(novo, 'senha_erros', 0);
      const ja = new Set(novo.prepare('SELECT tipo, dados FROM fila_erros').all().map((r) => r.tipo + '|' + r.dados));
      const ins = novo.prepare('INSERT INTO fila_erros (origem, seq_original, empresa, tipo, dados, erro, ts, situacao) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const e of erros) if (!ja.has(e.tipo + '|' + e.dados)) ins.run(e.origem, e.seq_original, e.empresa, e.tipo, e.dados, e.erro, e.ts, e.situacao);
      B.gravarMeta(novo, 'restaurado_em', new Date().toISOString());
    });
    const p = B.conferir(novo);
    if (p) throw new Error('A cópia não passou na conferência: ' + p);
    novo.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;');
  } finally { novo.close(); }
  db.close(); db = null;
  try {
    for (const s of ['-wal', '-shm']) fs.rmSync(ARQ_BANCO + s, { force: true });
    fs.renameSync(tmp, ARQ_BANCO);
  } finally {
    db = B.abrir(ARQ_BANCO);
  }
  avisarPlacas(); avisarMensagens([]); avisarDados(); avisar('pedidos');
  return seguranca;
}
// Janela do Windows para escolher a pasta (outro disco, pendrive).
function escolherPasta() {
  return new Promise((pronto) => {
    if (TESTE) return pronto(process.env.CRM_TESTE_PASTA || '');
    const script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description='Escolha onde guardar as cópias do PlacaCheco (outro disco ou pendrive)'; $f.ShowNewFolderButton=$true; $w=New-Object System.Windows.Forms.Form; $w.TopMost=$true; if($f.ShowDialog($w) -eq 'OK'){ $f.SelectedPath }";
    const p = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => { out += d.toString('utf8'); });
    p.on('close', () => pronto(out.trim()));
    p.on('error', () => pronto(''));
    setTimeout(() => { try { p.kill(); } catch {} }, 10 * 60000);
  });
}
function validarPasta(p) {
  const pasta = String(p || '').trim();
  if (!pasta) return { pasta: '' };
  if (!path.isAbsolute(pasta)) return { erro: 'Escolha uma pasta completa (por exemplo E:\\Backups).' };
  const dentro = path.resolve(pasta).toLowerCase(), dados = path.resolve(DATA).toLowerCase();
  if (dentro === dados || dentro.startsWith(dados + path.sep)) return { erro: 'Escolha uma pasta fora da pasta de dados do PlacaCheco (de preferência outro disco ou um pendrive).' };
  try {
    const alvo = path.join(pasta, BK.SUBPASTA_EXTERNA);
    fs.mkdirSync(alvo, { recursive: true });
    const t = path.join(alvo, '.teste-' + crypto.randomBytes(4).toString('hex'));
    fs.writeFileSync(t, 'ok'); fs.rmSync(t, { force: true });
  } catch { return { erro: 'Não consegui gravar nessa pasta. Confira se o pendrive/disco está conectado e se a pasta permite gravação.' }; }
  return { pasta: path.resolve(pasta) };
}

/* Recuperação de senha pelo próprio computador: um código de uso único aparece no Bloco de Notas */
let codigoLocal = null, ultimoCodigoLocal = 0;
function criarCodigoLocal() {
  const codigo = S.novoCodigo().slice(0, 9);
  codigoLocal = { codigo, ate: Date.now() + 15 * 60000 };
  const arq = path.join(DATA, 'RECUPERAR-SENHA.txt');
  fs.writeFileSync(arq, `PlacaCheco - código para criar uma senha nova\r\n\r\nCódigo: ${codigo}\r\n\r\nVale por 15 minutos e só uma vez. Digite este código na tela "Esqueci a senha" do PlacaCheco.\r\nSe não foi você que pediu, pode apagar este arquivo.\r\n`);
  if (!TESTE) { try { spawn('notepad.exe', [arq], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); } catch {} }
  return arq;
}

/* Número digitado -> conversa. Primeiro as conversas que já existem aqui; senão, pergunta ao WhatsApp. */
async function resolverTelefone(telefone) {
  const numeros = P.numerosPossiveis(telefone);
  if (!numeros.length) return { erro: 'Confira o número: use DDD e telefone, como (31) 99999-0000.' };
  const conversa = db.prepare('SELECT jid FROM chats WHERE telefone = ? ORDER BY ultima_ts DESC LIMIT 1');
  for (const n of numeros) {
    const c = conversa.get('+' + n);
    if (c) return { jid: c.jid };
  }
  if (wa.status !== 'conectado' || !sock) return { erro: 'O WhatsApp não está conectado neste computador.' };
  let achados;
  try { achados = await sock.onWhatsApp(...numeros.map((n) => n + '@s.whatsapp.net')); }
  catch (e) { console.error('Procurar número:', e?.message); return { erro: 'Não consegui consultar o WhatsApp agora. Tente de novo.' }; }
  const validos = (achados || []).filter((a) => a?.exists && a.jid);
  const achado = numeros.map((n) => validos.find((a) => a.jid.startsWith(n + '@'))).find(Boolean) || validos[0];
  return achado ? { jid: canonico(achado.jid) } : { erro: 'Este número não está no WhatsApp.' };
}

/* Servidor web */
// Telas: qualquer arquivo de app\public com extensão conhecida (nada fora dessa pasta).
const TIPOS_TELA = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', woff2: 'font/woff2' };
function arquivoDaTela(p) {
  const m = /^\/((?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.(html|css|js|svg|png|ico|woff2))$/.exec(p === '/' ? '/index.html' : p);
  if (!m) return null;
  const arquivo = path.join(PUBLIC, m[1]);
  return fs.existsSync(arquivo) ? { arquivo, tipo: TIPOS_TELA[m[2]] } : null;
}
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const CSP = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' http://ipc.localhost; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
function json(res, codigo, corpo) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corpo));
}
function lerCorpo(req) {
  return new Promise((pronto, erro) => {
    let txt = '';
    req.setEncoding('utf8');
    req.on('data', (p) => { txt += p; if (txt.length > 1e6) { erro(new Error('grande')); req.destroy(); } });
    req.on('end', () => { try { const o = JSON.parse(txt || '{}'); o && typeof o === 'object' && !Array.isArray(o) ? pronto(o) : erro(new Error('formato')); } catch (e) { erro(e); } });
    req.on('error', erro);
  });
}
function lerBinario(req, limite) {
  return new Promise((pronto, erro) => {
    const partes = []; let total = 0;
    req.on('data', (p) => {
      total += p.length;
      if (total > limite) { const e = new Error('grande'); e.grande = true; erro(e); req.destroy(); return; }
      partes.push(p);
    });
    req.on('end', () => pronto(Buffer.concat(partes)));
    req.on('error', erro);
  });
}
function servirArquivo(req, res, arquivo, info, baixar) {
  const naTela = !baixar && abreNaTela(info.mime);
  const tamanho = fs.statSync(arquivo).size;
  const cabecalho = {
    'Content-Type': naTela ? info.mime : 'application/octet-stream',
    'Content-Disposition': (naTela ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(info.nome || 'arquivo'),
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=86400'
  };
  const faixa = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (faixa && tamanho > 0 && (faixa[1] || faixa[2])) {
    const ini = faixa[1] ? Number(faixa[1]) : Math.max(0, tamanho - Number(faixa[2]));
    const fim = faixa[1] && faixa[2] ? Math.min(Number(faixa[2]), tamanho - 1) : tamanho - 1;
    if (ini > fim || ini >= tamanho) { res.writeHead(416, { 'Content-Range': 'bytes */' + tamanho }); return res.end(); }
    res.writeHead(206, { ...cabecalho, 'Content-Range': `bytes ${ini}-${fim}/${tamanho}`, 'Content-Length': fim - ini + 1 });
    return fs.createReadStream(arquivo, { start: ini, end: fim }).pipe(res);
  }
  res.writeHead(200, { ...cabecalho, 'Content-Length': tamanho });
  fs.createReadStream(arquivo).pipe(res);
}
// Filtro "Tipo" do registro de atividades.
const CATEGORIAS = {
  pedidos: ['pedido_criado', 'pedido_editado', 'pedido_movido', 'pedido_excluido'],
  placas: ['placa_criada', 'placa_auto', 'placa_editada', 'placa_excluida', 'placas_importadas', 'placas_atualizadas', 'placas_excluidas', 'consulta_enviada'],
  conversas: ['mensagem_enviada', 'arquivo_enviado', 'mensagem_editada', 'mensagem_apagada', 'conversas_arquivadas', 'conversas_desarquivadas'],
  acessos: ['entrou', 'saiu', 'whatsapp_conectado', 'whatsapp_desconectado', 'senha_criada', 'senha_trocada', 'senha_recuperada', 'codigo_recuperacao_novo'],
  dados: ['backup_baixado', 'backup_restaurado', 'backup_feito', 'pasta_backup']
};
function respostaSenha(res, r) { return json(res, r.espera ? 429 : 400, { erro: r.erro, espera: r.espera || 0 }); }
const rotas = criarRotas({
  db: () => db, sock: () => sock, wa, json, lerCorpo, lerBinario, avisar, avisarMensagens, enfileirar, esvaziarFila, registrar, anotar, nomeDoChat, canonico,
  jidDePessoa, jidDeGrupo, telefoneDoChat, arquivoMidia, resolverTelefone, pendentesDoChat, chamadas, DATA, LIMITE_ENVIO, TESTE
});

const servidor = http.createServer(async (req, res) => {
  try {
    // Bloqueia outros sites tentando falar com este servidor local.
    if (!HOSTS.has(req.headers.host)) return json(res, 403, { erro: 'Endereço não permitido.' });
    if (req.method !== 'GET' && !(req.headers.origin && HOSTS.has(req.headers.origin.replace(/^https?:\/\//, '')))) return json(res, 403, { erro: 'Origem não permitida.' });
    const url = new URL(req.url, `http://${req.headers.host}`);
    const p = url.pathname;
    const auth = estado === 'local' && autenticado(req);

    const tela = req.method === 'GET' ? arquivoDaTela(p) : null;
    if (tela) {
      const { arquivo, tipo } = tela;
      res.writeHead(200, { 'Content-Type': tipo, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache' });
      return res.end(fs.readFileSync(arquivo));
    }
    if (req.method === 'GET' && p === '/api/eventos') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(`event: sessao\ndata: ${JSON.stringify(sessaoPublica(auth))}\n\n`);
      if (auth) { res.write(`event: whatsapp\ndata: ${JSON.stringify(wa)}\n\n`); res.write(`event: dados\ndata: ${JSON.stringify(estadoDados())}\n\n`); }
      const pulso = setInterval(() => {
        try { res.write(':\n\n'); }
        catch { clearInterval(pulso); ouvintes.delete(res); }
      }, 25000);
      ouvintes.set(res, { auth });
      req.on('close', () => { clearInterval(pulso); ouvintes.delete(res); });
      return;
    }
    // O programa que abre a janela usa este endereço para saber se o CRM está no ar.
    if (req.method === 'GET' && p === '/api/whatsapp') return json(res, 200, auth ? wa : { status: wa.status });
    if (req.method === 'GET' && p === '/api/versao') return json(res, 200, { versao: process.env.CRM_VERSAO || 'dev' });
    if (req.method === 'GET' && p === '/api/sessao') return json(res, 200, sessaoPublica(auth));

    if (p.startsWith('/api/') && estado !== 'local') return json(res, 409, { erro: 'O PlacaCheco ainda está abrindo. Tente de novo em instantes.' });

    /* Senha */
    if (req.method === 'POST' && p === '/api/senha/criar') {
      if (S.temSenha(db)) return json(res, 409, { erro: 'A senha já foi criada. Use “Entrar”.' });
      const { senha, confirmar } = await lerCorpo(req);
      const erro = S.validarNova(senha, confirmar);
      if (erro) return json(res, 400, { erro });
      const codigo = await S.definirSenha(db, senha);
      abrirSessaoUi(res); anotar('senha_criada');
      return json(res, 200, { ok: true, codigo });
    }
    if (req.method === 'POST' && p === '/api/senha/entrar') {
      if (!S.temSenha(db)) return json(res, 409, { erro: 'Crie a senha primeiro.' });
      const r = await S.entrar(db, (await lerCorpo(req)).senha);
      if (!r.ok) return respostaSenha(res, r);
      abrirSessaoUi(res); anotar('entrou');
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/senha/recuperar') {
      const { codigo, senha, confirmar } = await lerCorpo(req);
      const erro = S.validarNova(senha, confirmar);
      if (erro) return json(res, 400, { erro });
      const r = await S.recuperar(db, codigo, codigoLocal);
      if (!r.ok) return respostaSenha(res, r);
      codigoLocal = null; fs.rmSync(path.join(DATA, 'RECUPERAR-SENHA.txt'), { force: true });
      const novo = await S.definirSenha(db, senha);
      sessoesUi.clear(); abrirSessaoUi(res); anotar('senha_recuperada');
      return json(res, 200, { ok: true, codigo: novo });
    }
    if (req.method === 'POST' && p === '/api/senha/codigo-local') {
      if (Date.now() - ultimoCodigoLocal < 30000) return json(res, 429, { erro: 'Espere meio minuto antes de pedir outro código.' });
      ultimoCodigoLocal = Date.now();
      const arq = criarCodigoLocal();
      return json(res, 200, { ok: true, arquivo: arq });
    }
    if (p.startsWith('/api/') && !auth) return json(res, 401, { erro: 'Digite a senha do PlacaCheco.' });

    if (req.method === 'POST' && p === '/api/sair') {
      sessoesUi.delete(hashTok(tokenDe(req))); anotar('saiu');
      res.setHeader('Set-Cookie', 'crmk_s=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/senha/trocar') {
      const { atual, senha, confirmar } = await lerCorpo(req);
      const erro = S.validarNova(senha, confirmar);
      if (erro) return json(res, 400, { erro });
      const r = await S.entrar(db, atual);
      if (!r.ok) return respostaSenha(res, { ...r, erro: r.espera ? r.erro : 'A senha atual não confere.' });
      const codigo = await S.definirSenha(db, senha);
      anotar('senha_trocada');
      return json(res, 200, { ok: true, codigo });
    }
    if (req.method === 'POST' && p === '/api/senha/novo-codigo') {
      const r = await S.entrar(db, (await lerCorpo(req)).atual);
      if (!r.ok) return respostaSenha(res, { ...r, erro: r.espera ? r.erro : 'A senha atual não confere.' });
      const codigo = await S.novoCodigoRecuperacao(db);
      anotar('codigo_recuperacao_novo');
      return json(res, 200, { ok: true, codigo });
    }

    /* Registro de atividades */
    if (req.method === 'GET' && p === '/api/atividades') {
      const prm = url.searchParams, onde = [], args = [];
      const antes = Number(prm.get('antes'));
      if (Number.isSafeInteger(antes) && antes > 0) { onde.push('id < ?'); args.push(antes); }
      const de = prm.get('de') || '', ate = prm.get('ate') || '';
      if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(de)) { onde.push('criado_em >= ?'); args.push(de); }
      if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(ate)) { onde.push('criado_em < ?'); args.push(ate); }
      const tipo = CATEGORIAS[prm.get('tipo') || ''];
      if (tipo) { onde.push(`acao IN (${tipo.map(() => '?').join(',')})`); args.push(...tipo); }
      const l = db.prepare(`SELECT id, email, nome, acao, alvo, detalhes, criado_em FROM atividades ${onde.length ? 'WHERE ' + onde.join(' AND ') : ''} ORDER BY id DESC LIMIT 200`).all(...args);
      return json(res, 200, l.map((a) => { let d = {}; try { d = JSON.parse(a.detalhes); } catch {} return { ...a, detalhes: d }; }));
    }

    /* Pedidos do quadro e revendas */
    if (req.method === 'GET' && p === '/api/pedidos') return json(res, 200, P.lista(db));
    if (req.method === 'GET' && p === '/api/revendas') return json(res, 200, P.revendas(db));
    const acaoPedido = { '/api/pedidos': P.criar, '/api/pedidos/atualizar': P.atualizar, '/api/pedidos/mover': P.mover, '/api/pedidos/excluir': P.excluir }[p];
    if (req.method === 'POST' && acaoPedido) {
      let corpo;
      try { corpo = await lerCorpo(req); } catch { return json(res, 400, { erro: 'Dados inválidos.' }); }
      let r;
      try { r = acaoPedido(db, corpo, quem()); }
      catch (e) { if (e instanceof P.ErroPedido) return json(res, 400, { erro: e.message }); throw e; }
      avisar('pedidos'); avisarDados();
      return json(res, 200, r === true ? { ok: true } : r);
    }
    if (req.method === 'GET' && p === '/api/whatsapp/resolver') {
      const r = await resolverTelefone(url.searchParams.get('telefone'));
      return json(res, r.jid ? 200 : 404, r);
    }

    /* Placas */
    if (req.method === 'GET' && p === '/api/placas') return json(res, 200, B.listaPlacas(db));
    const placa = /^\/api\/placas\/([A-Za-z0-9_-]{1,80})$/.exec(p);
    if (placa && req.method === 'PUT') {
      const corpo = await lerCorpo(req);
      B.gravarPlacas(db, [{ id: placa[1], doc: B.comHistorico(B.lerPlaca(db, placa[1]), corpo) }]);
      avisarPlacas();
      return json(res, 200, { ok: true });
    }
    if (placa && req.method === 'PATCH') {
      const corpo = await lerCorpo(req);
      const atual = B.lerPlaca(db, placa[1]);
      if (!atual) return json(res, 404, { erro: 'Placa não encontrada.' });
      B.gravarPlacas(db, [{ id: placa[1], doc: B.comHistorico(atual, { ...atual, ...corpo }) }]);
      avisarPlacas();
      return json(res, 200, { ok: true });
    }
    if (placa && req.method === 'DELETE') {
      B.excluirPlaca(db, placa[1]);
      avisarPlacas();
      return json(res, 200, { ok: true });
    }

    /* Conversas (rotas-whatsapp.mjs) */
    if (await rotas.atender(req, res, url)) return;
    if (req.method === 'GET' && p === '/api/midia') {
      const jid = url.searchParams.get('jid') || '', id = url.searchParams.get('id') || '';
      const salvo = midiaSalva(jid, id);
      if (!salvo || db.prepare('SELECT 1 FROM mensagens WHERE jid = ? AND id = ? AND apagada = 1').get(jid, id)) return json(res, 404, { erro: 'Arquivo não disponível.' });
      let arquivo;
      try { arquivo = await baixarMidia(jid, id, salvo); }
      catch (e) { console.error('Mídia:', e?.message); return json(res, 502, { erro: 'Não consegui baixar o arquivo.' }); }
      return servirArquivo(req, res, arquivo, infoMidia(salvo), url.searchParams.get('baixar') === '1');
    }
    /* Envio para consulta: manda a lista ao despachante (contato ou grupo) e só então muda as placas */
    if (req.method === 'GET' && p === '/api/despachante') return json(res, 200, { destino: destinoSalvo() });
    if (req.method === 'GET' && p === '/api/despachante/grupos') {
      if (wa.status !== 'conectado' || !sock) return json(res, 409, { erro: 'Conecte o WhatsApp para ver os grupos.' });
      const grupos = await sock.groupFetchAllParticipating();
      return json(res, 200, Object.values(grupos || {}).filter((g) => jidDeGrupo(g?.id)).map((g) => ({ jid: g.id, nome: g.subject || 'Grupo sem nome' })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
    }
    if (req.method === 'POST' && p === '/api/enviar-consulta') {
      const corpo = await lerCorpo(req);
      const destino = destinoValido(corpo.destino), limpo = String(corpo.texto || '').trim();
      const ids = Array.isArray(corpo.ids) ? [...new Set(corpo.ids.map(String))].filter((id) => /^[A-Za-z0-9_-]{1,80}$/.test(id)) : [];
      if (!destino) return json(res, 400, { erro: 'Escolha para quem enviar (contato ou grupo do despachante).' });
      if (!limpo || limpo.length > 4096) return json(res, 400, { erro: 'A mensagem está vazia ou grande demais.' });
      if (!ids.length || ids.length > 500) return json(res, 400, { erro: 'Selecione de 1 a 500 placas.' });
      if (wa.status !== 'conectado' || !sock) return json(res, 409, { erro: 'O WhatsApp não está conectado neste computador. Nada foi enviado e nenhuma placa mudou.' });
      if (envioConsulta) return json(res, 409, { erro: 'Já tem um envio para consulta em andamento. Espere ele terminar.' });
      envioConsulta = true;
      try {
        const atuais = lerPlacas(ids);
        if (!atuais.size) return json(res, 404, { erro: 'Não encontrei as placas selecionadas. Atualize a tela e tente de novo.' });
        let enviada = null;
        try { enviada = await sock.sendMessage(destino.jid, { text: limpo }); } catch (e) { console.error('Envio para consulta:', e?.message); }
        if (!enviada) return json(res, 502, { erro: 'A mensagem não foi enviada. Confira o WhatsApp e tente de novo. Nenhuma placa mudou.' });
        // Daqui para baixo a mensagem já saiu: nada pode virar erro para a tela.
        const m = { ts: Date.now(), hoje: carimbo(), nome: destino.nome };
        const marcadas = [], pendentes = [], falhas = [];
        try { enviada.status = Math.max(Number(enviada.status) || 0, 2); registrar([enviada], false); } catch (e) { console.error('Registrar envio:', e?.message); }
        for (const id of ids) {
          if (!atuais.has(id)) continue;
          const nome = atuais.get(id).placa || id;
          try { if (B.marcarConsulta(db, id, m)) marcadas.push(nome); }
          catch (e) { console.error('Marcar consulta:', id, e?.message); pendentes.push({ id, nome }); }
        }
        if (pendentes.length) {
          // Disco ocupado agora: a marcação fica na fila deste PC e é aplicada logo em seguida.
          try { enfileirar('consulta', { ...m, ids: pendentes.map((x) => x.id) }); agendarFlush(4000); }
          catch (e) { console.error('Fila consulta:', e?.message); falhas.push(...pendentes.map((x) => x.nome)); pendentes.length = 0; }
        }
        anotar('consulta_enviada', destino.nome, { quantidade: marcadas.length + pendentes.length, placas: [...marcadas, ...pendentes.map((x) => x.nome)].slice(0, 60), tipo: destino.tipo, texto: limpo.slice(0, 300) });
        try { salvarDestino(destino); } catch (e) { console.error('Guardar destino:', e?.message); }
        avisarPlacas(); esvaziarFila();
        return json(res, 200, { ok: true, enviada: true, destino, marcadas, pendentes: pendentes.map((x) => x.nome), falhas });
      } finally { envioConsulta = false; }
    }
    if (req.method === 'POST' && p === '/api/historico') {
      const { jid } = await lerCorpo(req);
      if (wa.status !== 'conectado' || !sock) return json(res, 409, { erro: 'O WhatsApp não está conectado neste computador.' });
      const velha = db.prepare('SELECT id, de_mim, ts FROM mensagens WHERE jid = ? ORDER BY ts LIMIT 1').get(String(jid || ''));
      if (!velha) return json(res, 404, { erro: 'Esta conversa ainda não tem mensagens para servir de ponto de partida.' });
      await sock.fetchMessageHistory(50, { remoteJid: jid, id: velha.id, fromMe: !!velha.de_mim }, velha.ts * 1000);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/whatsapp/reconectar') {
      tentativas = 0;
      conectar().catch(falhaAoConectar);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/whatsapp/desconectar') {
      if (sock) await sock.logout().catch(() => {});
      anotar('whatsapp_desconectado', wa.numero);
      return json(res, 200, { ok: true });
    }

    /* Backup */
    if (req.method === 'GET' && p === '/api/backup/info') return json(res, 200, infoBackups());
    if (req.method === 'POST' && p === '/api/backup/agora') {
      const r = BK.fazerBackup(db, DATA, 'manual');
      anotar('backup_feito', '', { externo: !!r.externo });
      avisarDados();
      return json(res, 200, { ok: true, arquivo: r.arquivo, externo: r.externo, erroExterno: r.erroExterno, ...infoBackups() });
    }
    if (req.method === 'POST' && p === '/api/backup/escolher-pasta') return json(res, 200, { pasta: await escolherPasta() });
    if (req.method === 'POST' && p === '/api/backup/pasta') {
      const v = validarPasta((await lerCorpo(req)).pasta);
      if (v.erro) return json(res, 400, { erro: v.erro });
      B.gravarMeta(db, 'backup_pasta', v.pasta || null);
      B.gravarMeta(db, 'backup_erro_externo', null);
      anotar('pasta_backup', v.pasta || '');
      let r = null;
      if (v.pasta) r = BK.fazerBackup(db, DATA, 'manual'); // primeira cópia já na pasta nova
      avisarDados();
      return json(res, 200, { ok: true, erroExterno: r?.erroExterno || '', ...infoBackups() });
    }
    if (req.method === 'POST' && p === '/api/backup') {
      const buf = await gzip(JSON.stringify(B.exportar(db, meta('empresa'))));
      anotar('backup_baixado');
      res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Length': buf.length, 'Content-Disposition': `attachment; filename="backup-placacheco-${horaCarimbo()}.json.gz"`, 'Cache-Control': 'no-store' });
      return res.end(buf);
    }
    // Restaurar: arquivo enviado pela tela (.db = troca tudo pela cópia; .json.gz antigo = junta) ou uma cópia da lista.
    if (req.method === 'POST' && (p === '/api/restaurar' || p === '/api/restaurar-copia')) {
      let arquivo = '', buf = null, apagar = false;
      if (p === '/api/restaurar-copia') {
        const { onde, nome } = Object.fromEntries(url.searchParams);
        arquivo = BK.caminhoDaLista(db, DATA, onde, nome);
        if (!arquivo) return json(res, 404, { erro: 'Não encontrei essa cópia.' });
      } else {
        try { buf = await lerBinario(req, LIMITE_BACKUP); } catch (e) { if (e.grande) return; throw e; }
        if (buf.length >= 16 && buf.subarray(0, 16).toString('latin1') === 'SQLite format 3\u0000') {
          arquivo = path.join(DATA, 'restaurar-envio-' + crypto.randomBytes(4).toString('hex') + '.db'); fs.writeFileSync(arquivo, buf); apagar = true;
        }
      }
      try {
        const confirmar = url.searchParams.get('confirmar') === '1';
        const ehDb = arquivo && !/\.json(\.gz)?$/i.test(arquivo);
        if (ehDb) {
          const c = BK.conferirArquivoDb(arquivo);
          if (c.erro) return json(res, 400, { erro: c.erro });
          if (!confirmar) return json(res, 200, { ...c.info, modo: 'trocar' });
          const seguranca = restaurarBanco(arquivo, c.info.temPedidos);
          anotar('backup_restaurado', '', { ...c.info, modo: 'trocar' });
          return json(res, 200, { ok: true, ...c.info, modo: 'trocar', seguranca });
        }
        const { b, erro } = BK.lerArquivoBackup(buf || fs.readFileSync(arquivo));
        if (erro) return json(res, 400, { erro });
        const info = { pedidos: (b.pedidos || []).filter((x) => !x?.excluido_em).length, placas: b.placas.length, conversas: (b.chats || []).length, mensagens: (b.mensagens || []).length, empresa: b.empresa || '', exportado_em: b.exportado_em, modo: 'juntar' };
        if (!confirmar) return json(res, 200, info);
        const seguranca = BK.fazerBackup(db, DATA, 'antes-de-restaurar', { soPadrao: true }).arquivo;
        B.juntarBackup(db, b);
        anotar('backup_restaurado', '', info);
        avisarPlacas(); avisarMensagens([]); avisar('pedidos');
        return json(res, 200, { ok: true, ...info, seguranca });
      } finally { if (apagar) fs.rmSync(arquivo, { force: true }); }
    }
    if (req.method === 'GET' && p === '/api/problemas') {
      return json(res, 200, db.prepare('SELECT seq, origem, tipo, erro, ts, situacao, length(dados) AS tamanho FROM fila_erros ORDER BY seq DESC LIMIT 200').all());
    }
    return json(res, 404, { erro: 'Não encontrado.' });
  } catch (e) {
    console.error('Erro ao atender', req.method, req.url.split('?')[0], e?.message);
    if (!res.headersSent) json(res, 500, { erro: 'Algo deu errado. Tente de novo.' });
  }
});

servidor.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.log(`A porta ${PORT} já está em uso (o PlacaCheco ou o programa antigo, CRM Placas Kanban, já está aberto?).`);
  else console.error(e.message);
  process.exit(1);
});
// Já com a porta na mão (a mesma do programa antigo, que assim não consegue abrir no meio da cópia): na primeira
// vez, traz os dados do CRM Placas Kanban. Se falhar, sai sem criar banco vazio, para tentar de novo depois.
function trazerDadosAntigos() {
  const antiga = process.env.CRM_DATA_ANTIGA;
  if (!antiga || !M.precisaCopiar(antiga, DATA)) return;
  process.stdout.write('CRM-COPIANDO\n');
  try {
    const info = M.copiarDados(antiga, DATA);
    console.log('Dados do programa antigo copiados:', info);
    process.stdout.write('CRM-COPIADO\n');
  } catch (e) {
    console.error('Copiar os dados antigos:', e);
    process.stdout.write(`CRM-ERRO-COPIA ${String(e?.message || e).replace(/\s+/g, ' ')}\n`);
    process.exit(1);
  }
}
servidor.listen(PORT, '127.0.0.1', () => {
  trazerDadosAntigos();
  try { iniciar(); } catch (e) { console.error('Ao iniciar:', e); process.exit(1); }
  console.log(`PlacaCheco aberto em http://localhost:${PORT}`);
  process.stdout.write(`CRM-PRONTO ${PORT}\n`); // o programa da janela espera esta linha
});
// Antes de fechar, grava o que ficou na fila.
function encerrar() { try { esvaziarFila(); db?.close(); } catch {} process.exit(0); }
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, encerrar);
// Aberto pelo programa da janela: quando ele fecha (ou cai), a entrada termina e o servidor sai junto.
if (process.env.CRM_PAI === '1') { process.stdin.on('end', encerrar); process.stdin.on('error', encerrar); process.stdin.resume(); }
