// CRM Placas: servidor local. Os dados ficam todos neste computador (banco SQLite em data\crm-placas.db);
// o WhatsApp roda aqui também. Escuta só neste computador (127.0.0.1). Mensagens saem apenas quando você clica em Enviar.
// A nuvem antiga (Supabase) só é usada uma vez, para trazer os dados na primeira abertura desta versão.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import makeWASocket, {
  Browsers, BufferJSON, DisconnectReason, downloadMediaMessage, fetchLatestBaileysVersion, getContentType, normalizeMessageContent, proto, useMultiFileAuthState
} from 'baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import * as B from './banco.mjs';
import * as M from './migracao.mjs';
import * as BK from './backup.mjs';
import * as S from './seguranca.mjs';
import './public/detecta-placa.js';

const gzip = promisify(zlib.gzip);
const PORT = Number(process.env.CRM_PORT) || 3418;
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.CRM_DATA || path.join(ROOT, 'data');
const TESTE = process.env.CRM_TESTE === '1';
const SEM_WHATSAPP = process.env.CRM_SEM_WHATSAPP === '1';
const AUTH = path.join(DATA, 'auth');
const PUBLIC = path.join(ROOT, 'public');
const MIDIA = path.join(DATA, 'midia');
const LIMITE_ENVIO = 50 * 1024 * 1024;
const LIMITE_BACKUP = 1024 * 1024 * 1024;
const LOGS = path.join(DATA, 'logs');
let CONFIG = {};
try { CONFIG = JSON.parse(fs.readFileSync(process.env.CRM_CONFIG || path.join(ROOT, 'config.json'), 'utf8')); } catch {}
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
for (const [nivel, fn] of [['INFO', 'log'], ['ERRO', 'error'], ['AVISO', 'warn']]) {
  const original = console[fn].bind(console);
  console[fn] = (...a) => { gravarLog(nivel, a); original(...a); };
}
try { for (const n of fs.readdirSync(LOGS).filter((n) => /^crm-.*\.log$/.test(n)).sort().slice(0, -14)) fs.rmSync(path.join(LOGS, n), { force: true }); } catch {}
process.on('unhandledRejection', (e) => console.error('Promessa sem tratamento:', e));
process.on('uncaughtException', (e) => console.error('Exceção sem tratamento:', e));

/* Estado: 'migrar' (dados ainda na nuvem antiga) ou 'local' (banco deste PC ativo) */
const ARQ_BANCO = path.join(DATA, M.ARQ_BANCO);
let db = null, estado = 'iniciando';
const mig = { status: 'parado', etapa: '', texto: '', feitas: 0, total: 0, tabela: '', erro: null, pedirLogin: false, backups: [], sinais: [] };
const meta = (k, p = '') => (db ? B.lerMeta(db, k, p) : p);
function quem() { return { email: meta('quem_email'), nome: meta('quem_nome') || 'Você' }; }

/* Eventos ao vivo para a tela (quem ainda não digitou a senha só recebe o estado da sessão) */
const ouvintes = new Map();
function avisar(tipo, dados = {}) {
  for (const [res, o] of ouvintes) {
    if (!o.auth && tipo !== 'sessao' && tipo !== 'migracao') continue;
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
function tokenDe(req) { const m = /(?:^|;\s*)crm_s=([a-f0-9]{64})/.exec(req.headers.cookie || ''); return m ? m[1] : ''; }
function autenticado(req) { const t = tokenDe(req); return !!t && sessoesUi.has(hashTok(t)); }
function abrirSessaoUi(res) {
  const t = crypto.randomBytes(32).toString('hex');
  sessoesUi.add(hashTok(t));
  res.setHeader('Set-Cookie', `crm_s=${t}; HttpOnly; SameSite=Strict; Path=/`);
}
function sessaoPublica(auth) {
  const base = { estado, versao: process.env.CRM_VERSAO || 'dev' };
  if (estado === 'migrar') return { ...base, migracao: mig };
  if (estado !== 'local') return base;
  const s = { ...base, senhaDefinida: S.temSenha(db), desbloqueado: !!auth, espera: S.espera(db) };
  if (auth) Object.assign(s, { logado: true, conta: { empresa_id: 'local', empresa: meta('empresa'), nome: meta('quem_nome') || '', email: meta('quem_email') }, dados: estadoDados(), origem: meta('origem'), backupDe: meta('backup_de') });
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
        if (l.tipo === 'mover') { avisarMensagens([]); avisarPlacas(); }
        else if (l.tipo === 'editar') avisarMensagens([d.jid]);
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
      if (novas.length) cadastrarPlacas(novas.filter((n) => n.notificar && !n.de_mim));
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
function numero(ts) { return typeof ts === 'object' && ts ? ts.toNumber() : Number(ts || 0); }
function textoDa(mensagem) {
  const m = normalizeMessageContent(mensagem);
  if (!m) return null;
  switch (getContentType(m)) {
    case 'conversation': return m.conversation || '';
    case 'extendedTextMessage': return m.extendedTextMessage?.text || '';
    case 'imageMessage': return m.imageMessage?.caption ? '[Foto] ' + m.imageMessage.caption : '[Foto]';
    case 'videoMessage': return m.videoMessage?.caption ? '[Vídeo] ' + m.videoMessage.caption : '[Vídeo]';
    case 'documentMessage': return '[Documento] ' + (m.documentMessage?.caption || m.documentMessage?.fileName || '');
    case 'audioMessage': return '[Áudio]';
    case 'stickerMessage': return '[Figurinha]';
    case 'contactMessage': return '[Contato] ' + (m.contactMessage?.displayName || '');
    case 'locationMessage': return '[Localização]';
    default: return null; // avisos internos do WhatsApp, como reações e confirmações
  }
}
const TIPOS_MIDIA = { imageMessage: 'imagem', videoMessage: 'video', audioMessage: 'audio', stickerMessage: 'figurinha', documentMessage: 'documento' };
function midiaDa(msg) {
  const m = normalizeMessageContent(msg.message);
  if (!m) return null;
  const chave = getContentType(m), tipo = TIPOS_MIDIA[chave];
  if (!tipo || !m[chave]?.mediaKey) return null;
  return { tipo, dados: JSON.stringify({ key: msg.key, message: msg.message }, BufferJSON.replacer) };
}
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
function montarEnvio(buf, mime, nome, legenda) {
  const extra = legenda ? { caption: legenda } : {};
  if (/^image\/(jpeg|png|webp)$/.test(mime)) return { image: buf, mimetype: mime, ...extra };
  if (mime === 'video/mp4') return { video: buf, mimetype: mime, ...extra };
  return { document: buf, mimetype: mime || 'application/octet-stream', fileName: nome || 'arquivo', ...extra };
}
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
function converterMensagem(msg, notificar) {
  const k = msg.key;
  if (!k?.id || !k.remoteJid) return null;
  if (k.remoteJid.endsWith('@lid') && k.remoteJidAlt?.endsWith('@s.whatsapp.net')) mapear(k.remoteJid, k.remoteJidAlt);
  if (k.remoteJid.endsWith('@s.whatsapp.net') && k.remoteJidAlt?.endsWith('@lid')) mapear(k.remoteJidAlt, k.remoteJid);
  const jid = canonico(k.remoteJid);
  if (!jidDePessoa(jid)) return null; // grupos, status e canais ficam de fora
  const texto = textoDa(msg.message);
  if (texto === null) return null;
  if (!k.fromMe && msg.pushName) salvaContato(jid, msg.pushName, 0);
  const midia = midiaDa(msg);
  return { jid, msg: { jid, id: k.id, de_mim: !!k.fromMe, ts: numero(msg.messageTimestamp) || Math.floor(Date.now() / 1000), texto, midia_tipo: midia?.tipo || null, midia: midia?.dados || null, notificar: !!notificar } };
}
// Mensagem apagada ou editada no WhatsApp: atualiza o texto guardado.
function alteracaoDe(msg) {
  const pm = normalizeMessageContent(msg.message)?.protocolMessage;
  if (!pm?.key?.id || !msg.key?.remoteJid) return null;
  const T = proto.Message.ProtocolMessage.Type;
  const jid = canonico(msg.key.remoteJid);
  if (!jidDePessoa(jid)) return null;
  if (pm.type === T.REVOKE) return { jid, id: pm.key.id, texto: '[Mensagem apagada]' };
  if (pm.type === T.MESSAGE_EDIT && pm.editedMessage) {
    const novo = textoDa(pm.editedMessage);
    if (novo != null) return { jid, id: pm.key.id, texto: novo + ' (editada)' };
  }
  return null;
}
function registrar(mensagens, notificar) {
  const msgs = [];
  for (const m of mensagens) {
    const alt = alteracaoDe(m);
    if (alt) { enfileirar('editar', alt); continue; }
    const c = converterMensagem(m, notificar); if (c) msgs.push(c.msg);
  }
  for (let i = 0; i < msgs.length; i += 200) {
    const parte = msgs.slice(i, i + 200);
    enfileirar('reg', { msgs: parte, chats: [...new Set(parte.map((m) => m.jid))].map((j) => chatEntrada(j)) });
  }
  return msgs;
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
    browser: Browsers.windows('CRM Placas'),
    logger: pino({ level: 'silent' }),
    markOnlineOnConnect: false, // o celular continua recebendo notificações
    syncFullHistory: true,
    shouldSyncHistoryMessage: () => true
  });
  const este = sock;
  este.ev.on('creds.update', saveCreds);
  este.ev.on('connection.update', async (u) => {
    if (minha !== geracao) return;
    if (u.qr) setWa({ status: 'qr', qr: await QRCode.toDataURL(u.qr, { margin: 2, width: 320 }) });
    if (u.connection === 'open') {
      tentativas = 0;
      setWa({ status: 'conectado', qr: null, numero: telefoneDe((este.user?.id || '').replace(/:\d+@/, '@')) });
      anotar('whatsapp_conectado', wa.numero);
      preencherTelefones(este);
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
        if (!jidDePessoa(jid)) continue;
        lista.push({ chat: chatEntrada(jid), ts: numero(c.conversationTimestamp || c.lastMessageRecvTimestamp) });
      }
      for (let i = 0; i < lista.length; i += 500) {
        const parte = lista.slice(i, i + 500);
        enfileirar('reg', { chats: parte.map((x) => x.chat), datas: parte.filter((x) => x.ts).map((x) => ({ jid: x.chat.jid, ts: x.ts })) });
      }
      registrar(messages || [], false);
      if (progress != null) marcarSync(progress >= 100 ? null : Math.round(progress));
      else if (wa.sync != null) marcarSync(wa.sync);
    } catch (e) { console.error('Histórico:', e?.message); }
  });
  este.ev.on('messaging-history.status', (s) => { if (s?.status === 'complete') marcarSync(null); });
  este.ev.on('contacts.upsert', guardarContatos);
  este.ev.on('contacts.update', guardarContatos);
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

/* Abertura do banco e migração */
function abrirLocal() {
  db = B.abrir(ARQ_BANCO);
  const problema = B.conferir(db);
  if (problema) console.error('ATENÇÃO: conferência do banco:', problema);
  estado = 'local';
  avisar('sessao');
  agendarFlush(0);
  conectar().catch(falhaAoConectar);
  setTimeout(backupAutomatico, TESTE ? 1500 : 60000);
}
let migrando = null;
function iniciarMigracao(fn) {
  if (migrando) return migrando;
  Object.assign(mig, { status: 'rodando', erro: null, etapa: '', texto: 'Começando…', feitas: 0, total: 0, tabela: '' });
  avisar('migracao', mig);
  const progresso = (p) => { Object.assign(mig, { feitas: 0, total: 0, tabela: '' }, p); avisar('migracao', mig); };
  migrando = (async () => {
    try {
      const r = await fn(progresso);
      console.log('Migração concluída:', JSON.stringify(r));
      Object.assign(mig, { status: 'ok', texto: 'Pronto.' });
      abrirLocal();
      anotar('dados_migrados', '', { origem: meta('origem'), placas: r.tabelas?.placas?.gravadas, conversas: r.tabelas?.chats?.gravadas, mensagens: r.tabelas?.mensagens?.gravadas });
    } catch (e) {
      console.error('Migração não concluída (nada foi mudado):', e?.tipo || '', e?.message, e?.detalhe || '');
      const tipo = e instanceof M.ErroMigracao ? e.tipo : 'local';
      Object.assign(mig, { status: 'erro', erro: { tipo, mensagem: e instanceof M.ErroMigracao ? e.message : 'Algo deu errado: ' + (e?.message || e) + '. Nada foi mudado.' } });
      if (tipo === 'sessao') mig.pedirLogin = true;
      mig.backups = M.backupsJson(DATA).slice(0, 5).map((b) => ({ nome: b.nome, ts: b.ts, tamanho: b.tamanho }));
    } finally { migrando = null; avisar('migracao', mig); avisar('sessao'); }
  })();
  return migrando;
}
const detectar = (banco, novas) => docsDePlacas(novas, banco);
function migrarNuvem(credenciais = {}) { return iniciarMigracao((progresso) => M.migrarDaNuvem({ DATA, config: CONFIG, detectar, progresso, ...credenciais })); }

function iniciar() {
  if (fs.existsSync(ARQ_BANCO)) return abrirLocal();
  const sinais = M.sinaisDeDados(DATA);
  mig.sinais = sinais;
  // Só o banco pré-nuvem (crm.db) não conta como nuvem: ele é oferecido depois, dentro do CRM.
  if (!sinais.filter((s) => s !== 'crm.db').length) { M.criarVazio(DATA); console.log('Instalação nova: banco local criado.'); return abrirLocal(); }
  estado = 'migrar';
  mig.backups = M.backupsJson(DATA).slice(0, 5).map((b) => ({ nome: b.nome, ts: b.ts, tamanho: b.tamanho }));
  if (sinais.includes('sessao')) migrarNuvem();
  else { Object.assign(mig, { status: 'erro', pedirLogin: true, erro: { tipo: 'sessao', mensagem: 'Para trazer os seus dados da nuvem antiga, entre uma única vez com o e-mail e a senha que você usava.' } }); }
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
function restaurarBanco(arquivo) {
  clearTimeout(tFlush);
  esvaziarFila();
  if (contarPendentes() > 0) throw new Error('Ainda há mensagens sendo gravadas. Tente de novo em alguns segundos.');
  const seguranca = BK.fazerBackup(db, DATA, 'antes-de-restaurar', { soPadrao: true }).arquivo;
  const manter = db.prepare("SELECT chave, valor FROM meta WHERE chave LIKE 'senha_%' OR chave LIKE 'recuperacao_%' OR chave LIKE 'backup_%'").all();
  const erros = db.prepare('SELECT origem, seq_original, empresa, tipo, dados, erro, ts, situacao FROM fila_erros').all();
  const tmp = ARQ_BANCO + '.restaurando';
  for (const s of ['', '-wal', '-shm']) fs.rmSync(tmp + s, { force: true });
  fs.copyFileSync(arquivo, tmp);
  const novo = B.abrir(tmp);
  try {
    B.transacao(novo, () => {
      for (const m of manter) B.gravarMeta(novo, m.chave, m.valor);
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
  avisarPlacas(); avisarMensagens([]); avisarDados();
  return seguranca;
}
// Janela do Windows para escolher a pasta (outro disco, pendrive).
function escolherPasta() {
  return new Promise((pronto) => {
    if (TESTE) return pronto(process.env.CRM_TESTE_PASTA || '');
    const script = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $f=New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description='Escolha onde guardar as cópias do CRM Placas (outro disco ou pendrive)'; $f.ShowNewFolderButton=$true; $w=New-Object System.Windows.Forms.Form; $w.TopMost=$true; if($f.ShowDialog($w) -eq 'OK'){ $f.SelectedPath }";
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
  if (dentro === dados || dentro.startsWith(dados + path.sep)) return { erro: 'Escolha uma pasta fora da pasta de dados do CRM (de preferência outro disco ou um pendrive).' };
  try {
    const alvo = path.join(pasta, BK.SUBPASTA_EXTERNA);
    fs.mkdirSync(alvo, { recursive: true });
    const t = path.join(alvo, '.teste-' + crypto.randomBytes(4).toString('hex'));
    fs.writeFileSync(t, 'ok'); fs.rmSync(t, { force: true });
  } catch { return { erro: 'Não consegui gravar nessa pasta. Confira se o pendrive/disco está conectado e se a pasta permite gravação.' }; }
  return { pasta: path.resolve(pasta) };
}

/* Dados antigos deste PC (CRM local da época antes da nuvem): podem ser trazidos para o banco atual */
function bancoAntigo() {
  const opcoes = [path.join(DATA, 'crm.db'), path.join(process.env.LOCALAPPDATA || '', 'Controle de Placas', 'data', 'controle.db')];
  for (const arq of opcoes) {
    if (!fs.existsSync(arq)) continue;
    try {
      const b = new DatabaseSync(arq, { readOnly: true });
      try {
        const ids = b.prepare('SELECT id FROM placas').all().map((r) => r.id);
        const c = b.prepare('SELECT COUNT(*) AS n FROM chats').get().n;
        const tem = db.prepare('SELECT 1 FROM placas WHERE id = ?');
        const faltam = ids.filter((id) => !tem.get(id)).length;
        if (faltam) return { arquivo: arq, placas: ids.length, conversas: c, faltam };
      } finally { b.close(); }
    } catch {}
  }
  return null;
}
function trazerAntigo(arq) {
  const b = new DatabaseSync(arq, { readOnly: true });
  try {
    const tem = (t) => !!b.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
    return B.transacao(db, () => {
      const placas = b.prepare('SELECT id, doc FROM placas').all().filter((r) => !db.prepare('SELECT 1 FROM placas WHERE id = ?').get(r.id));
      if (placas.length) B.gravarPlacas(db, placas.map((r) => ({ id: r.id, doc: JSON.parse(r.doc) })));
      if (tem('lid_pn')) for (const r of b.prepare('SELECT lid, pn FROM lid_pn').all()) db.prepare('INSERT OR IGNORE INTO lid_pn (lid, pn) VALUES (?, ?)').run(r.lid, r.pn);
      if (tem('contatos')) for (const r of b.prepare('SELECT jid, nome, forte FROM contatos').all()) salvaContato(r.jid, r.nome, r.forte);
      const ultCli = new Map(b.prepare('SELECT jid, MAX(ts) AS t FROM mensagens WHERE de_mim = 0 GROUP BY jid').all().map((r) => [r.jid, r.t]));
      const insC = db.prepare('INSERT OR IGNORE INTO chats (jid, nome, telefone, ultima_ts, ultima_txt, ultima_cliente_ts, nao_lidas, arquivada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      const chats = b.prepare('SELECT * FROM chats').all();
      for (const c of chats) insC.run(c.jid, c.nome || '', c.telefone || '', c.ultima_ts || 0, c.ultima_txt || '', ultCli.get(c.jid) || 0, c.nao_lidas || 0, c.arquivada ? 1 : 0);
      const colMidia = b.prepare('PRAGMA table_info(mensagens)').all().some((c) => c.name === 'midia');
      const insM = db.prepare('INSERT OR IGNORE INTO mensagens (jid, id, de_mim, ts, texto, midia_tipo, midia) VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (const m of b.prepare(`SELECT jid, id, de_mim, ts, texto${colMidia ? ', midia_tipo, midia' : ''} FROM mensagens`).all()) insM.run(m.jid, m.id, m.de_mim ? 1 : 0, m.ts, m.texto, m.midia_tipo || null, m.midia || null);
      return { placas: placas.length, conversas: chats.length };
    });
  } finally { b.close(); }
}

/* Recuperação de senha pelo próprio computador: um código de uso único aparece no Bloco de Notas */
let codigoLocal = null, ultimoCodigoLocal = 0;
function criarCodigoLocal() {
  const codigo = S.novoCodigo().slice(0, 9);
  codigoLocal = { codigo, ate: Date.now() + 15 * 60000 };
  const arq = path.join(DATA, 'RECUPERAR-SENHA.txt');
  fs.writeFileSync(arq, `CRM Placas - código para criar uma senha nova\r\n\r\nCódigo: ${codigo}\r\n\r\nVale por 15 minutos e só uma vez. Digite este código na tela "Esqueci a senha" do CRM.\r\nSe não foi você que pediu, pode apagar este arquivo.\r\n`);
  if (!TESTE) { try { spawn('notepad.exe', [arq], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); } catch {} }
  return arq;
}

/* Servidor web */
const ARQUIVOS = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/conversas.js': ['conversas.js', 'text/javascript; charset=utf-8'],
  '/detecta-placa.js': ['detecta-placa.js', 'text/javascript; charset=utf-8']
};
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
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
  placas: ['placa_criada', 'placa_auto', 'placa_editada', 'placa_excluida', 'placas_importadas', 'placas_atualizadas', 'placas_excluidas', 'consulta_enviada'],
  conversas: ['mensagem_enviada', 'arquivo_enviado', 'conversas_arquivadas', 'conversas_desarquivadas'],
  acessos: ['entrou', 'saiu', 'whatsapp_conectado', 'whatsapp_desconectado', 'senha_criada', 'senha_trocada', 'senha_recuperada', 'codigo_recuperacao_novo'],
  dados: ['backup_baixado', 'backup_restaurado', 'backup_feito', 'dados_migrados', 'pasta_backup']
};
function respostaSenha(res, r) { return json(res, r.espera ? 429 : 400, { erro: r.erro, espera: r.espera || 0 }); }

const servidor = http.createServer(async (req, res) => {
  try {
    // Bloqueia outros sites tentando falar com este servidor local.
    if (!HOSTS.has(req.headers.host)) return json(res, 403, { erro: 'Endereço não permitido.' });
    if (req.method !== 'GET' && !(req.headers.origin && HOSTS.has(req.headers.origin.replace(/^https?:\/\//, '')))) return json(res, 403, { erro: 'Origem não permitida.' });
    const url = new URL(req.url, `http://${req.headers.host}`);
    const p = url.pathname;
    const auth = estado === 'local' && autenticado(req);

    if (req.method === 'GET' && ARQUIVOS[p]) {
      const [arq, tipo] = ARQUIVOS[p];
      res.writeHead(200, { 'Content-Type': tipo, 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache' });
      return res.end(fs.readFileSync(path.join(PUBLIC, arq)));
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

    /* Migração (só enquanto os dados ainda estão na nuvem antiga) */
    if (p.startsWith('/api/migracao/')) {
      if (estado !== 'migrar') return json(res, 409, { erro: 'Os dados já estão neste computador.' });
      if (req.method === 'GET' && p === '/api/migracao/estado') return json(res, 200, mig);
      if (migrando) return json(res, 409, { erro: 'A cópia já está em andamento.' });
      if (req.method === 'POST' && p === '/api/migracao/tentar') { migrarNuvem(); return json(res, 200, { ok: true }); }
      if (req.method === 'POST' && p === '/api/migracao/entrar') {
        const { email, senha } = await lerCorpo(req);
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || '').trim())) return json(res, 400, { erro: 'Confira o e-mail.' });
        if (!senha) return json(res, 400, { erro: 'Digite a senha.' });
        migrarNuvem({ email, senha }); return json(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/migracao/usar-backup') {
        const { nome, confirmo } = await lerCorpo(req);
        if (confirmo !== true) return json(res, 400, { erro: 'Confirme que entendeu a data da cópia.' });
        const b = M.backupsJson(DATA).find((x) => x.nome === nome);
        if (!b) return json(res, 404, { erro: 'Não encontrei essa cópia.' });
        iniciarMigracao((progresso) => M.migrarDeBackup({ DATA, arquivo: b.arquivo, detectar, progresso }));
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { erro: 'Não encontrado.' });
    }
    if (p.startsWith('/api/') && estado !== 'local') return json(res, 409, { erro: 'Os seus dados ainda estão sendo trazidos para este computador.' });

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
    if (p.startsWith('/api/') && !auth) return json(res, 401, { erro: 'Digite a senha do CRM.' });

    if (req.method === 'POST' && p === '/api/sair') {
      sessoesUi.delete(hashTok(tokenDe(req))); anotar('saiu');
      res.setHeader('Set-Cookie', 'crm_s=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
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

    /* Conversas */
    if (req.method === 'GET' && p === '/api/chats') return json(res, 200, B.listaChats(db));
    if (req.method === 'GET' && p === '/api/mensagens') {
      const jid = url.searchParams.get('jid') || '';
      const l = B.listaMensagens(db, jid);
      const ja = new Set(l.map((m) => m.id)), extra = pendentesDoChat(jid).filter((m) => !ja.has(m.id));
      if (extra.length) { l.push(...extra); l.sort((a, b) => a.ts - b.ts); }
      return json(res, 200, l);
    }
    if (req.method === 'GET' && p === '/api/midia') {
      const jid = url.searchParams.get('jid') || '', id = url.searchParams.get('id') || '';
      const salvo = midiaSalva(jid, id);
      if (!salvo) return json(res, 404, { erro: 'Arquivo não disponível.' });
      let arquivo;
      try { arquivo = await baixarMidia(jid, id, salvo); }
      catch (e) { console.error('Mídia:', e?.message); return json(res, 502, { erro: 'Não consegui baixar o arquivo.' }); }
      return servirArquivo(req, res, arquivo, infoMidia(salvo), url.searchParams.get('baixar') === '1');
    }
    if (req.method === 'POST' && p === '/api/lida') {
      db.prepare('UPDATE chats SET nao_lidas = 0 WHERE jid = ?').run(String((await lerCorpo(req)).jid || ''));
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/arquivar') {
      const { jids, arquivada } = await lerCorpo(req);
      if (!Array.isArray(jids) || jids.length > 2000) return json(res, 400, { erro: 'Seleção inválida.' });
      B.transacao(db, () => { const s = db.prepare('UPDATE chats SET arquivada = ? WHERE jid = ?'); for (const j of jids) s.run(arquivada ? 1 : 0, String(j)); });
      anotar(arquivada ? 'conversas_arquivadas' : 'conversas_desarquivadas', '', { quantidade: jids.length });
      avisarMensagens([]);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/enviar') {
      const { jid, texto } = await lerCorpo(req);
      const limpo = String(texto || '').trim();
      if (!jidDePessoa(jid) || !limpo || limpo.length > 4096) return json(res, 400, { erro: 'Mensagem inválida.' });
      if (wa.status !== 'conectado' || !sock) return json(res, 409, { erro: 'O WhatsApp não está conectado neste computador.' });
      const enviada = await sock.sendMessage(jid, { text: limpo });
      if (enviada) {
        registrar([enviada], false);
        anotar('mensagem_enviada', nomeDoChat(jid), { jid, texto: limpo.slice(0, 300) });
        esvaziarFila();
      }
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && p === '/api/enviar-midia') {
      const jid = url.searchParams.get('jid') || '';
      const nome = path.basename(String(url.searchParams.get('nome') || '').replace(/\\/g, '/')).slice(0, 200);
      const legenda = String(url.searchParams.get('legenda') || '').trim();
      if (!jidDePessoa(jid) || legenda.length > 1024) return json(res, 400, { erro: 'Envio inválido. A legenda pode ter até 1024 letras.' });
      if (wa.status !== 'conectado' || !sock) return json(res, 409, { erro: 'O WhatsApp não está conectado neste computador.' });
      let buf;
      try { buf = await lerBinario(req, LIMITE_ENVIO); } catch (e) { if (e.grande) return; throw e; }
      if (!buf.length) return json(res, 400, { erro: 'O arquivo está vazio.' });
      const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      const enviada = await sock.sendMessage(jid, montarEnvio(buf, mime, nome, legenda));
      if (enviada) {
        registrar([enviada], false);
        fs.writeFileSync(arquivoMidia(canonico(jid), enviada.key.id), buf);
        anotar('arquivo_enviado', nomeDoChat(jid), { jid, arquivo: nome, legenda: legenda.slice(0, 300) });
        esvaziarFila();
      }
      return json(res, 200, { ok: true });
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
        try { if (jidDePessoa(destino.jid)) registrar([enviada], false); } catch (e) { console.error('Registrar envio:', e?.message); }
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
      res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Length': buf.length, 'Content-Disposition': `attachment; filename="backup-crm-placas-${horaCarimbo()}.json.gz"`, 'Cache-Control': 'no-store' });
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
          const seguranca = restaurarBanco(arquivo);
          anotar('backup_restaurado', '', { ...c.info, modo: 'trocar' });
          return json(res, 200, { ok: true, ...c.info, modo: 'trocar', seguranca });
        }
        const { b, erro } = M.lerArquivoBackup(buf || fs.readFileSync(arquivo));
        if (erro) return json(res, 400, { erro });
        const info = { placas: b.placas.length, conversas: (b.chats || []).length, mensagens: (b.mensagens || []).length, empresa: b.empresa || '', exportado_em: b.exportado_em, modo: 'juntar' };
        if (!confirmar) return json(res, 200, info);
        const seguranca = BK.fazerBackup(db, DATA, 'antes-de-restaurar', { soPadrao: true }).arquivo;
        B.juntarBackup(db, b);
        anotar('backup_restaurado', '', info);
        avisarPlacas(); avisarMensagens([]);
        return json(res, 200, { ok: true, ...info, seguranca });
      } finally { if (apagar) fs.rmSync(arquivo, { force: true }); }
    }
    if (req.method === 'GET' && p === '/api/migracao') return json(res, 200, { local: bancoAntigo() });
    if (req.method === 'POST' && p === '/api/migrar') {
      const antigo = bancoAntigo();
      if (!antigo) return json(res, 404, { erro: 'Não encontrei dados antigos que ainda faltam.' });
      BK.fazerBackup(db, DATA, 'antes-de-restaurar', { soPadrao: true });
      const feito = trazerAntigo(antigo.arquivo);
      anotar('dados_migrados', '', { ...feito, origem: 'crm.db' });
      avisarPlacas(); avisarMensagens([]);
      return json(res, 200, feito);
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
  if (e.code === 'EADDRINUSE') console.log(`O CRM Placas já está aberto em http://localhost:${PORT}`);
  else console.error(e.message);
  process.exit(1);
});
servidor.listen(PORT, '127.0.0.1', () => {
  console.log(`CRM Placas aberto em http://localhost:${PORT}`);
  try { iniciar(); } catch (e) { console.error('Ao iniciar:', e); }
});
// Antes de fechar, grava o que ficou na fila.
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => { try { esvaziarFila(); db?.close(); } catch {} process.exit(0); });
