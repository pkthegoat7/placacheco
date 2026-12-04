// Testes da parte "WhatsApp Web" (só dados fictícios, socket simulado). Rodar:
//   app\node.exe --test testes\testar.mjs testes\whatsapp.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as B from '../app/banco.mjs';
import { webmParaOgg, crcOgg, amostrasOpus } from '../app/audio.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const doApp = createRequire(new URL('../app/server.mjs', import.meta.url));
const BASE = process.env.CRM_TESTE_TMP || path.join(os.tmpdir(), 'crm-kanban-testes');
const pastaNova = (nome) => { const p = path.join(BASE, `${nome}-${process.pid}-${Date.now()}`); fs.mkdirSync(p, { recursive: true }); return p; };

/* ---------- WebM como o do MediaRecorder (tamanhos "desconhecidos" no Segment e no Cluster) ---------- */
const el = (id, dados) => Buffer.concat([Buffer.from(id, 'hex'), Buffer.from([0x10 | (dados.length >>> 24), (dados.length >>> 16) & 255, (dados.length >>> 8) & 255, dados.length & 255]), dados]);
const aberto = (id) => Buffer.concat([Buffer.from(id, 'hex'), Buffer.from('01ffffffffffffff', 'hex')]);
function webm(n = 60) {
  const cab = Buffer.alloc(19); cab.write('OpusHead'); cab[8] = 1; cab[9] = 1; cab.writeUInt16LE(312, 10); cab.writeUInt32LE(48000, 12);
  // TOC 0x98 = CELT, quadro de 20 ms, um por pacote; tamanhos variados (um deles passa de 255 bytes).
  const pacote = (i) => Buffer.concat([Buffer.from([0x98]), Buffer.alloc(i === 5 ? 600 : 20 + i, i)]);
  const bloco = (i) => el('a3', Buffer.concat([Buffer.from([0x81, 0, 0, 0x80]), pacote(i)]));
  return Buffer.concat([
    el('1a45dfa3', el('4282', Buffer.from('webm'))), aberto('18538067'),
    el('1654ae6b', el('ae', Buffer.concat([el('86', Buffer.from('A_OPUS')), el('63a2', cab)]))),
    aberto('1f43b675'), el('e7', Buffer.from([0])), ...Array.from({ length: n }, (_, i) => bloco(i))
  ]);
}

test('nota de voz: WebM/Opus vira OGG/Opus válido, sem recodificar', async () => {
  assert.equal(amostrasOpus(Buffer.from([0x98])), 960);
  assert.equal(amostrasOpus(Buffer.from([0x0b, 0x03])), 2880);
  const r = webmParaOgg(webm(60));
  assert.equal(r.segundos, 1); assert.equal(r.onda.length, 64); assert.ok(Math.max(...r.onda) === 100);
  let pos = 0, paginas = 0, ultimo = 0n;
  while (pos < r.ogg.length) {
    assert.equal(r.ogg.toString('latin1', pos, pos + 4), 'OggS');
    const n = r.ogg[pos + 26], tam = 27 + n + r.ogg.subarray(pos + 27, pos + 27 + n).reduce((a, b) => a + b, 0);
    const pg = Buffer.from(r.ogg.subarray(pos, pos + tam)), crc = pg.readUInt32LE(22);
    pg.writeUInt32LE(0, 22); assert.equal(crcOgg(pg), crc);
    ultimo = pg.readBigUInt64LE(6); pos += tam; paginas++;
  }
  assert.ok(paginas >= 3); assert.equal(ultimo, 57600n);
  const mm = await import(pathToFileURL(doApp.resolve('music-metadata')).href);
  const info = await mm.parseBuffer(r.ogg, undefined, { duration: true });
  assert.equal(info.format.codec, 'Opus'); assert.ok(Math.abs(info.format.duration - 1.2) < 0.05, String(info.format.duration));
  assert.throws(() => webmParaOgg(Buffer.from('nada disso')));
});

/* ---------- Banco: só acréscimos ---------- */
test('banco antigo ganha as colunas novas sem perder nada, e o programa antigo ainda grava nele', () => {
  const arq = path.join(pastaNova('migra'), B.ARQ_BANCO);
  const velho = new DatabaseSync(arq);
  velho.exec(B.SCHEMA);
  velho.exec("INSERT INTO chats (jid, nome, ultima_ts, arquivada) VALUES ('a@lid', 'Ana', 10, 1); INSERT INTO mensagens VALUES ('a@lid', '1', 0, 10, 'antiga (editada)', NULL, NULL)");
  velho.close();
  let db = B.abrir(arq);
  assert.equal(B.conferir(db), '');
  assert.deepEqual(B.listaMensagens(db, 'a@lid').map((m) => [m.texto, m.editada, m.apagada, m.status]), [['antiga (editada)', 0, 0, null]]);
  assert.equal(B.listaChats(db)[0].arquivada, true);
  db.prepare('INSERT OR IGNORE INTO mensagens (jid, id, de_mim, ts, texto, midia_tipo, midia) VALUES (?, ?, ?, ?, ?, ?, ?)').run('a@lid', '2', 1, 11, 'do programa antigo', null, null);
  db.close();
  db = B.abrir(arq); // abrir de novo não repete a migração
  assert.equal(B.listaMensagens(db, 'a@lid').length, 2);
  // reações e marcas vão na cópia .json e seguem a conversa que muda de código
  B.reagir(db, { jid: 'a@lid', id: '1', emoji: '👍' });
  B.mudarChat(db, 'a@lid', { fixada: 123, silenciada_ate: -1 });
  B.ocultarMensagem(db, 'a@lid', '2');
  const outro = B.abrir(':memory:');
  B.juntarBackup(outro, JSON.parse(JSON.stringify(B.exportar(db, ''))));
  assert.equal(B.listaChats(outro)[0].fixada, 123);
  assert.equal(B.listaMensagens(outro, 'a@lid').length, 1);
  assert.equal(outro.prepare('SELECT COUNT(*) n FROM mensagens').get().n, 2, 'apagada para mim continua guardada');
  assert.equal(B.reacoesDe(outro, 'a@lid')[0].emoji, '👍');
  B.moverChat(outro, 'a@lid', 'b@lid', '');
  assert.equal(B.reacoesDe(outro, 'b@lid').length, 1);
  assert.equal(B.listaChats(outro)[0].silenciada_ate, -1);
  // status só avança
  assert.ok(B.mudarStatus(outro, 'b@lid', '2', 2)); assert.ok(B.mudarStatus(outro, 'b@lid', '2', 4));
  assert.ok(!B.mudarStatus(outro, 'b@lid', '2', 3)); assert.ok(!B.mudarStatus(outro, 'b@lid', '2', 0));
  db.close();
});

/* ---------- Ponta a ponta com o WhatsApp simulado ---------- */
async function esperar(fn, ms = 15000) { const fim = Date.now() + ms; let erro; for (;;) { try { const r = await fn(); if (r) return r; } catch (e) { erro = e; } if (Date.now() > fim) throw new Error('tempo esgotado ' + (erro?.message || String(fn))); await new Promise((r) => setTimeout(r, 80)); } }

test('ponta a ponta: conversa completa com socket simulado', { timeout: 120000 }, async () => {
  const DATA = pastaNova('wa'), porta = 33000 + (process.pid % 1900), base = 'http://127.0.0.1:' + porta;
  const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(AQUI, '..', 'app', 'server.mjs')], {
    env: { ...process.env, CRM_DATA: DATA, CRM_PORT: String(porta), CRM_TESTE: '1', CRM_SEM_WHATSAPP: '1', CRM_SOCKET_SIMULADO: path.join(AQUI, 'socket-simulado.mjs') }, stdio: ['pipe', 'pipe', 'pipe', 'ipc']
  });
  let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
  const chamadas = [], enviados = [];
  srv.on('message', (m) => { if (m.chamada) chamadas.push(m); if (m.enviado) enviados.push(m.enviado); });
  const emitir = (evento, dados) => srv.send({ evento, dados });
  const doNome = (n) => chamadas.filter((c) => c.chamada === n).map((c) => c.args);
  let cookie = '';
  async function chamar(metodo, url, corpo, tipo) {
    const r = await fetch(base + url, { method: metodo, headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(corpo ? { 'Content-Type': tipo || 'application/json' } : {}) }, body: tipo ? corpo : corpo ? JSON.stringify(corpo) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, h: r.headers, corpo: (r.headers.get('content-type') || '').includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  }
  const get = async (url) => (await chamar('GET', url)).corpo;
  const post = async (url, corpo, esperado = 200) => { const r = await chamar('POST', url, corpo); assert.equal(r.status, esperado, url + ' ' + JSON.stringify(r.corpo)); return r.corpo; };
  const parar = new AbortController();
  try {
    await esperar(async () => (await get('/api/sessao')).estado === 'local');
    for (const url of ['/api/chats', '/api/foto?jid=x@lid', '/api/busca?q=ab', '/api/mensagens?jid=x']) assert.equal((await chamar('GET', url)).status, 401, url);
    await post('/api/senha/criar', { senha: 'abc123', confirmar: 'abc123' });
    await esperar(async () => (await get('/api/whatsapp')).status === 'conectado');
    let sse = '';
    const fluxo = await fetch(base + '/api/eventos', { headers: { Cookie: cookie }, signal: parar.signal });
    (async () => { try { for await (const p of fluxo.body) sse += Buffer.from(p).toString('utf8'); } catch {} })();
    const evento = (tipo) => sse.split('\n\n').filter((b) => b.startsWith(`event: ${tipo}\n`)).map((b) => JSON.parse(b.slice(b.indexOf('data: ') + 6)));

    const ANA = '5531999990000@s.whatsapp.net', GRUPO = '120000-1@g.us', BETO = '5531977770000@s.whatsapp.net';
    const agora = Math.floor(Date.now() / 1000);
    const chega = (id, message, extra = {}, jid = ANA) => ({ key: { remoteJid: jid, id, fromMe: false, ...extra }, message, pushName: 'Ana', messageTimestamp: agora });
    emitir('messages.upsert', { type: 'notify', messages: [
      chega('t1', { conversation: 'Olá, a placa é ABC1D23. Informação' }),
      chega('i1', { imageMessage: { mimetype: 'image/jpeg', mediaKey: Buffer.alloc(32, 1), url: 'https://mmg.whatsapp.net/x', directPath: '/x', caption: 'veja', width: 10, height: 20, fileLength: 3 } }),
      chega('l1', { locationMessage: { degreesLatitude: -19.9, degreesLongitude: -43.9, name: 'Praça' } }),
      chega('c1', { contactMessage: { displayName: 'Carlos', vcard: 'BEGIN:VCARD\nFN:Carlos\nTEL;type=CELL;waid=5531900001111:+55 31 90000-1111\nEND:VCARD' } }),
      chega('e1', { pollCreationMessageV3: { name: 'Qual?', options: [{ optionName: 'A' }, { optionName: 'B' }], selectableOptionsCount: 1 } }),
      chega('q1', { extendedTextMessage: { text: 'respondendo', contextInfo: { stanzaId: 't1', participant: ANA, quotedMessage: { conversation: 'Olá' }, isForwarded: true } } }),
      chega('g1', { conversation: 'no grupo, placa XYZ9A99' }, { participant: BETO }, GRUPO)
    ] });
    const msgs = (jid) => get('/api/mensagens?jid=' + encodeURIComponent(jid));
    const msg = async (jid, id) => (await msgs(jid)).find((m) => m.id === id);
    await esperar(async () => (await msgs(ANA)).length === 6 && (await msgs(GRUPO)).length === 1);
    assert.deepEqual((await msg(ANA, 'i1')).arquivo, { mime: 'image/jpeg', nome: '', tamanho: 3, segundos: 0, largura: 10, altura: 20, voz: false, onda: [], miniatura: '' });
    assert.equal((await msg(ANA, 'l1')).local.nome, 'Praça');
    assert.deepEqual((await msg(ANA, 'c1')).contatos, [{ nome: 'Carlos', telefones: ['+55 31 90000-1111'] }]);
    assert.deepEqual((await msg(ANA, 'e1')).enquete, { pergunta: 'Qual?', opcoes: ['A', 'B'], multipla: false });
    const q1 = await msg(ANA, 'q1');
    assert.equal(q1.citada.id, 't1'); assert.equal(q1.citada.de_mim, 0); assert.equal(q1.encaminhada, true);
    const g1 = await msg(GRUPO, 'g1');
    assert.equal(g1.autor, BETO); assert.equal(g1.autor_nome, 'Ana');
    let chats = await get('/api/chats');
    const grupo = chats.find((c) => c.jid === GRUPO), ana = chats.find((c) => c.jid === ANA);
    assert.equal(grupo.grupo, true); assert.equal(grupo.nome, 'Grupo Teste'); assert.equal(grupo.link_whatsapp, '');
    assert.equal(ana.link_whatsapp, 'whatsapp://send?phone=5531999990000'); assert.equal(ana.nao_lidas, 6);
    await esperar(async () => (await get('/api/placas')).length === 1);
    assert.equal((await get('/api/placas'))[0].placa, 'ABC1D23', 'placa de grupo não entra sozinha');
    await esperar(() => evento('nova').length > 0);

    // ler: confirmação de leitura
    await post('/api/lida', { jid: ANA });
    await esperar(() => doNome('readMessages').length === 1);
    assert.equal(doNome('readMessages')[0][0].length, 6);
    await post('/api/lida', { jid: ANA });

    // enviar com citação; status avança e não volta
    const { id: meu } = await post('/api/enviar', { jid: ANA, texto: 'resposta', citar: 't1' });
    assert.equal(enviados.at(-1).mensagem.extendedTextMessage.contextInfo.stanzaId, 't1');
    let m = await msg(ANA, meu);
    assert.equal(m.status, 2); assert.equal(m.citada.id, 't1'); assert.equal(m.de_mim, 1);
    const chave = { remoteJid: ANA, id: meu, fromMe: true };
    for (const status of [3, 4, 3]) emitir('messages.update', [{ key: chave, update: { status } }]);
    await esperar(async () => (await msg(ANA, meu)).status === 4);
    await esperar(() => evento('status').some((e) => e.status === 4));
    // grupo: confirmação por pessoa
    const { id: noGrupo } = await post('/api/enviar', { jid: GRUPO, texto: 'oi grupo', citar: 'g1' });
    assert.equal(enviados.at(-1).mensagem.extendedTextMessage.contextInfo.participant, BETO);
    emitir('message-receipt.update', [{ key: { remoteJid: GRUPO, id: noGrupo, fromMe: true }, receipt: { userJid: BETO, readTimestamp: agora } }]);
    await esperar(async () => (await msg(GRUPO, noGrupo)).status === 4);
    assert.equal((await chamar('POST', '/api/enviar', { jid: 'status@broadcast', texto: 'x' })).status, 400);

    // foto, vídeo, documento, áudio e nota de voz
    const sharp = (await import(pathToFileURL(doApp.resolve('sharp')).href)).default;
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#08f' } }).png().toBuffer();
    const midia = async (q, buf, tipo, esperado = 200) => { const r = await chamar('POST', '/api/enviar-midia?jid=' + encodeURIComponent(ANA) + '&' + q, buf, tipo); assert.equal(r.status, esperado, q + JSON.stringify(r.corpo)); return r.corpo; };
    const foto = await midia('nome=a.png&legenda=olha&citar=t1', png, 'image/png');
    assert.equal(enviados.at(-1).mensagem.imageMessage.caption, 'olha');
    assert.ok(enviados.at(-1).mensagem.imageMessage.jpegThumbnail, 'miniatura da foto');
    const faixa = await fetch(`${base}/api/midia?jid=${encodeURIComponent(ANA)}&id=${foto.id}`, { headers: { Cookie: cookie, Range: 'bytes=1-3' } });
    assert.equal(faixa.status, 206); assert.equal(faixa.headers.get('content-range'), `bytes 1-3/${png.length}`);
    assert.equal(Buffer.from(await faixa.arrayBuffer()).toString(), 'PNG');
    await midia('nome=v.mp4&segundos=3&largura=640&altura=480', Buffer.alloc(100, 1), 'video/mp4');
    assert.equal(enviados.at(-1).mensagem.videoMessage.seconds, 3);
    await midia('nome=d.pdf&legenda=doc', Buffer.from('%PDF-1'), 'application/pdf');
    assert.equal(enviados.at(-1).mensagem.documentMessage.fileName, 'd.pdf');
    await midia('nome=f.png&comoDocumento=1', png, 'image/png');
    assert.ok(enviados.at(-1).mensagem.documentMessage);
    await midia('nome=m.mp3&segundos=2', Buffer.alloc(50, 2), 'audio/mpeg');
    assert.ok(!enviados.at(-1).mensagem.audioMessage.ptt);
    const voz = await midia('nome=voz.webm&voz=1&onda=1,50,100', webm(100), 'audio/webm;codecs=opus');
    const a = enviados.at(-1).mensagem.audioMessage;
    assert.equal(a.ptt, true); assert.equal(a.mimetype, 'audio/ogg; codecs=opus'); assert.equal(a.seconds, 2); assert.deepEqual(enviados.at(-1).onda, [1, 50, 100]);
    const ouvida = await chamar('GET', `/api/midia?jid=${encodeURIComponent(ANA)}&id=${voz.id}`);
    assert.equal(ouvida.corpo.subarray(0, 4).toString(), 'OggS'); assert.equal(ouvida.h.get('content-type'), 'audio/ogg');
    assert.equal((await msg(ANA, voz.id)).arquivo.voz, true);
    await midia('nome=voz.mp3&voz=1', Buffer.alloc(10, 1), 'audio/mpeg', 400);
    await midia('nome=voz.webm&voz=1', Buffer.alloc(10, 1), 'audio/webm', 400);

    // localização, contato, enquete
    const loc = await post('/api/enviar-localizacao', { jid: ANA, latitude: -1, longitude: 2 });
    assert.equal((await msg(ANA, loc.id)).local.longitude, 2);
    const ct = await post('/api/enviar-contato', { jid: ANA, nome: 'Dora', telefone: '31900002222' });
    assert.deepEqual((await msg(ANA, ct.id)).contatos[0].telefones, ['+5531900002222']);
    const en = await post('/api/enviar-enquete', { jid: ANA, pergunta: 'Vai?', opcoes: ['sim', 'não'] });
    assert.equal((await msg(ANA, en.id)).enquete.opcoes.length, 2);
    await post('/api/enviar-enquete', { jid: ANA, pergunta: 'Vai?', opcoes: ['só'] }, 400);
    await post('/api/enviar-localizacao', { jid: ANA, latitude: 100, longitude: 2 }, 400);

    // reações (minha e dos outros) e retirada
    await post('/api/mensagem/reagir', { jid: ANA, id: 't1', emoji: '👍' });
    emitir('messages.reaction', [{ key: { remoteJid: ANA, id: 't1', fromMe: false }, reaction: { text: '❤', key: { remoteJid: ANA, fromMe: false, id: 'r1' } } }]);
    await esperar(async () => (await msg(ANA, 't1')).reacoes.length === 2);
    await post('/api/mensagem/reagir', { jid: ANA, id: 't1', emoji: '' });
    await esperar(async () => (await msg(ANA, 't1')).reacoes.length === 1);
    assert.deepEqual((await msg(ANA, 't1')).reacoes[0], { emoji: '❤', de_mim: false, autor: ANA, nome: 'Ana' });

    // encaminhar: no máximo 5, com o arquivo junto
    await post('/api/mensagem/encaminhar', { jid: ANA, id: foto.id, para: Array.from({ length: 6 }, (_, i) => `55319000000${i}0@s.whatsapp.net`) }, 400);
    const enc = await post('/api/mensagem/encaminhar', { jid: ANA, id: foto.id, para: [BETO] });
    assert.deepEqual(enc.enviadas, [BETO]);
    const copia = (await msgs(BETO))[0];
    assert.equal(copia.midia_tipo, 'imagem');
    assert.equal((await chamar('GET', `/api/midia?jid=${encodeURIComponent(BETO)}&id=${copia.id}`)).corpo.length, png.length);
    await post('/api/mensagem/encaminhar', { jid: ANA, id: 't1', para: [BETO] });
    assert.equal(enviados.at(-1).mensagem.extendedTextMessage.contextInfo.isForwarded, true);

    // editar e apagar
    await post('/api/mensagem/editar', { jid: ANA, id: 't1', texto: 'não é minha' }, 400);
    await post('/api/mensagem/editar', { jid: ANA, id: meu, texto: 'corrigida' });
    m = await msg(ANA, meu);
    assert.equal(m.texto, 'corrigida'); assert.equal(m.editada, true);
    const T = { REVOKE: 0, MESSAGE_EDIT: 14 };
    emitir('messages.upsert', { type: 'notify', messages: [
      chega('x1', { protocolMessage: { type: T.MESSAGE_EDIT, key: { id: meu }, editedMessage: { conversation: 'invasão' } } }),
      chega('x2', { protocolMessage: { type: T.REVOKE, key: { id: meu } } }),
      chega('x3', { protocolMessage: { type: T.MESSAGE_EDIT, key: { id: 't1' }, editedMessage: { conversation: 'editada por ela' } } }),
      chega('x4', { protocolMessage: { type: T.REVOKE, key: { id: 'q1' } } })
    ] });
    await esperar(async () => (await msg(ANA, 'q1')).apagada);
    assert.equal((await msg(ANA, meu)).texto, 'corrigida', 'o outro lado não altera a minha mensagem');
    assert.equal((await msg(ANA, 't1')).texto, 'editada por ela');
    assert.equal((await msg(ANA, 'q1')).texto, '[Mensagem apagada]');
    await post('/api/mensagem/apagar', { jid: ANA, id: 't1', para: 'todos' }, 400);
    await post('/api/mensagem/apagar', { jid: ANA, id: foto.id, para: 'todos' });
    m = await msg(ANA, foto.id);
    assert.equal(m.apagada, true); assert.equal(m.arquivo, null); assert.equal(m.midia_tipo, null);
    assert.equal((await chamar('GET', `/api/midia?jid=${encodeURIComponent(ANA)}&id=${foto.id}`)).status, 404);
    assert.equal((await post('/api/mensagem/apagar', { jid: ANA, id: 'l1', para: 'mim' })).sincronizado, true);
    assert.equal(await msg(ANA, 'l1'), undefined);
    emitir('messages.delete', { keys: [{ remoteJid: ANA, id: 'c1', fromMe: false }] });
    await esperar(async () => !(await msg(ANA, 'c1')));

    // fixar, silenciar, não lida, arquivar; e o que muda no celular
    await post('/api/chat/fixar', { jid: GRUPO, fixada: true });
    chats = await get('/api/chats');
    assert.equal(chats[0].jid, GRUPO); assert.equal(chats[0].fixada, true);
    await post('/api/chat/silenciar', { jid: ANA, horas: 8 });
    await post('/api/chat/silenciar', { jid: ANA, horas: 5 }, 400);
    await post('/api/chat/nao-lida', { jid: ANA, naoLida: true });
    let c = (await get('/api/chats')).find((x) => x.jid === ANA);
    assert.equal(c.silenciada, true); assert.equal(c.marcada_nao_lida, true);
    srv.send({ falhar: 'chatModify' });
    assert.equal((await post('/api/chat/silenciar', { jid: ANA, horas: -1 })).sincronizado, false);
    srv.send({ voltar: 'chatModify' });
    await post('/api/arquivar', { jids: [ANA], arquivada: true });
    await esperar(() => doNome('chatModify').some((x) => x[0].archive === true && x[0].lastMessages.length === 1));
    emitir('chats.update', [{ id: ANA, muteEndTime: null }, { id: GRUPO, pinned: null }]);
    emitir('chats.update', [{ id: ANA, archived: false }]);
    emitir('chats.update', [{ id: ANA, unreadCount: 0 }]);
    await esperar(async () => { const l = await get('/api/chats'); const x = l.find((y) => y.jid === ANA); return !x.silenciada && !x.arquivada && !x.marcada_nao_lida && !l.find((y) => y.jid === GRUPO).fixada; });

    // busca sem acento, grupo, foto, conversa nova
    const achados = await get('/api/busca?q=informacao');
    assert.deepEqual(achados.map((x) => x.jid), [BETO], 'a original foi editada; sobra a cópia encaminhada');
    assert.equal((await get('/api/busca?q=EDITADA%20por')).length, 1);
    assert.equal((await get('/api/busca?q=praca')).length, 0, 'apagada para mim não aparece');
    assert.deepEqual((await get('/api/busca?q=a')), []);
    const g = await get('/api/grupo?jid=' + encodeURIComponent(GRUPO));
    assert.equal(g.participantes.length, 2); assert.equal(g.participantes[0].admin, true);
    const ft = await chamar('GET', '/api/foto?jid=' + encodeURIComponent(ANA));
    assert.equal(ft.status, 200); assert.equal(ft.corpo.toString(), 'foto-de-teste');
    assert.equal((await chamar('GET', '/api/foto?jid=' + encodeURIComponent(BETO))).status, 404);
    await chamar('GET', '/api/foto?jid=' + encodeURIComponent(ANA));
    assert.equal(doNome('profilePictureUrl').length, 2, 'cache');
    emitir('contacts.update', [{ id: ANA, imgUrl: 'changed' }]);
    await esperar(() => evento('foto').length > 0);
    const nova = await post('/api/conversa/iniciar', { telefone: '(31) 96666-0000' });
    assert.match(nova.jid, /^5531966660000@/); assert.equal(nova.chat.link_whatsapp, 'whatsapp://send?phone=5531966660000');
    await post('/api/conversa/iniciar', { telefone: '1' }, 404);

    // digitando, online e chamadas
    await post('/api/presenca', { online: true });
    await post('/api/presenca/assinar', { jid: ANA });
    await post('/api/presenca/digitando', { jid: ANA, estado: 'gravando' });
    assert.deepEqual(doNome('sendPresenceUpdate').slice(-2), [['available'], ['recording', ANA]]);
    emitir('presence.update', { id: ANA, presences: { [ANA]: { lastKnownPresence: 'composing' } } });
    await esperar(() => evento('presenca').some((e) => e.estado === 'digitando' && e.jid === ANA));
    emitir('call', [{ id: 'ch1', chatId: ANA, from: ANA, status: 'offer', isVideo: true, date: agora }]);
    await esperar(() => evento('chamada').some((e) => e.estado === 'tocando' && e.video));
    await post('/api/chamada/recusar', { id: 'ch1' });
    assert.deepEqual(doNome('rejectCall')[0], ['ch1', ANA]);
    await post('/api/chamada/recusar', { id: 'ch1' }, 404);

    // histórico com marcas e reações
    emitir('messaging-history.set', { chats: [{ id: '5531955550000@s.whatsapp.net', pinned: 1700000000, muteEndTime: -1, conversationTimestamp: agora - 100 }], contacts: [], messages: [
      { key: { remoteJid: '5531955550000@s.whatsapp.net', id: 'h1', fromMe: true }, message: { conversation: 'antiga' }, messageTimestamp: agora - 100, status: 3, reactions: [{ key: { remoteJid: '5531955550000@s.whatsapp.net', fromMe: false }, text: '🙏' }] }
    ], progress: 100 });
    await esperar(async () => { const x = (await get('/api/chats')).find((y) => y.jid.startsWith('5531955550000')); return x && x.fixada_ts === 1700000000000 && x.silenciada_ate === -1; });
    const h1 = await msg('5531955550000@s.whatsapp.net', 'h1');
    assert.equal(h1.status, 3); assert.equal(h1.reacoes[0].emoji, '🙏');

    // backup .db + restaurar e .json: tudo o que é novo volta
    const antes = await msgs(ANA);
    const bk = await post('/api/backup/agora', {});
    const exp = await chamar('POST', '/api/backup', {});
    const dados = JSON.parse(zlib.gunzipSync(exp.corpo));
    assert.ok(dados.reacoes.length >= 2);
    const rest = await post(`/api/restaurar-copia?onde=padrao&nome=${encodeURIComponent(path.basename(bk.arquivo))}&confirmar=1`);
    assert.equal(rest.ok, true);
    assert.deepEqual(await msgs(ANA), antes);

    // sem conexão: nada sai, mas "apagar para mim" funciona
    emitir('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 440 } } } });
    await esperar(async () => (await get('/api/whatsapp')).status === 'substituido');
    await post('/api/enviar', { jid: ANA, texto: 'x' }, 409);
    assert.equal((await post('/api/mensagem/apagar', { jid: ANA, id: meu, para: 'mim' })).sincronizado, false);
  } catch (e) { console.error(log); throw e; }
  finally { parar.abort(); const fim = new Promise((r) => srv.once('exit', r)); srv.kill(); await fim; }
});
