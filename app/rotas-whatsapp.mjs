// Rotas da conversa como no WhatsApp Web: enviar, responder, reagir, encaminhar, editar, apagar, fixar,
// silenciar, buscar, fotos, grupos, presença e chamadas. Nada sai sem um clique na tela, e nunca em massa.
// Contrato em docs\whatsapp-api.md. A senha já foi conferida por quem chama (server.mjs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BufferJSON, proto } from 'baileys';
import * as B from './banco.mjs';
import { webmParaOgg } from './audio.mjs';

const MAX_ENCAMINHAR = 5;
const PRAZO_EDITAR = 15 * 60;
const MAX_FIXADAS = 3;
const AUDIOS = /^audio\/(ogg|mpeg|mp4|aac|amr)$/;

class Recusa extends Error { constructor(codigo, texto) { super(texto); this.codigo = codigo; } }
const recusar = (codigo, texto) => { throw new Recusa(codigo, texto); };
const ler = (t) => { try { return t ? JSON.parse(t) : null; } catch { return null; } };

export function criarRotas(ctx) {
  const { wa, json, lerCorpo, lerBinario, avisar, avisarMensagens, enfileirar, esvaziarFila, registrar, anotar, nomeDoChat, canonico, jidDePessoa, jidDeGrupo, telefoneDoChat, arquivoMidia, resolverTelefone, chamadas, DATA, LIMITE_ENVIO, TESTE } = ctx;
  const banco = () => ctx.db();
  const jidValido = (j) => typeof j === 'string' && (jidDePessoa(j) || jidDeGrupo(j));
  const conectado = () => wa.status === 'conectado' && !!ctx.sock();
  function socket() { if (!conectado()) recusar(409, 'O WhatsApp não está conectado neste computador.'); return ctx.sock(); }
  const exigirJid = (j) => { if (!jidValido(j)) recusar(400, 'Conversa inválida.'); return j; };

  /* ---------- Como a tela recebe conversas e mensagens ---------- */
  function nomeDe(jid, reserva = '') {
    if (!jid) return reserva;
    const j = canonico(String(jid).replace(/:\d+@/, '@'));
    return banco().prepare('SELECT nome FROM contatos WHERE jid = ?').get(j)?.nome || reserva || telefoneDoChat(j);
  }
  function linkWhatsapp(jid, telefone) {
    const d = String(telefone || '').replace(/\D/g, '');
    return !jidDeGrupo(jid) && d.length >= 8 && d.length <= 15 ? 'whatsapp://send?phone=' + d : '';
  }
  function verChat(c) {
    const silenciada = c.silenciada_ate === -1 || c.silenciada_ate > Date.now();
    const u = c.ultima;
    return {
      ...c, grupo: jidDeGrupo(c.jid), fixada: c.fixada > 0, fixada_ts: c.fixada, silenciada, silenciada_ate: silenciada ? c.silenciada_ate : 0,
      ultima: u ? { id: u.id, de_mim: u.de_mim, status: u.status, midia_tipo: u.midia_tipo, autor_nome: jidDeGrupo(c.jid) && !u.de_mim ? nomeDe(u.autor, u.autor_nome) : '' } : null,
      link_whatsapp: linkWhatsapp(c.jid, c.telefone)
    };
  }
  const listarChats = () => B.listaChats(banco()).map(verChat);
  function listarMensagens(jid) {
    const reacoes = new Map();
    for (const r of B.reacoesDe(banco(), jid)) {
      if (!reacoes.has(r.id)) reacoes.set(r.id, []);
      reacoes.get(r.id).push({ emoji: r.emoji, de_mim: !r.autor, autor: r.autor, nome: r.autor ? nomeDe(r.autor) : '' });
    }
    const nomes = new Map();
    const nome = (a, reserva) => { const k = a + '|' + reserva; if (!nomes.has(k)) nomes.set(k, nomeDe(a, reserva)); return nomes.get(k); };
    return B.listaMensagens(banco(), jid).map((m) => {
      const e = ler(m.extra) || {}, q = ler(m.citada), some = !!m.apagada;
      return {
        id: m.id, de_mim: m.de_mim ? 1 : 0, ts: m.ts, texto: m.texto, midia_tipo: some ? null : m.midia_tipo,
        autor: m.autor, autor_nome: m.de_mim || !m.autor ? '' : nome(m.autor, m.autor_nome),
        status: m.de_mim ? m.status : null, editada: !!m.editada, apagada: some, encaminhada: !!m.encaminhada,
        citada: q && !some ? { id: q.id, de_mim: q.de_mim ? 1 : 0, autor_nome: q.de_mim ? '' : nome(q.autor, ''), texto: q.texto, midia_tipo: q.midia_tipo } : null,
        reacoes: reacoes.get(m.id) || [],
        arquivo: (!some && e.arquivo) || null, local: (!some && e.local) || null, contatos: (!some && e.contatos) || null, enquete: (!some && e.enquete) || null
      };
    });
  }

  /* ---------- A mensagem guardada, no formato que o WhatsApp entende ---------- */
  function linha(jid, id) {
    const r = banco().prepare('SELECT jid, id, de_mim, ts, texto, midia_tipo, midia, crua, extra, autor, apagada, oculta FROM mensagens WHERE jid = ? AND id = ?').get(String(jid || ''), String(id || ''));
    if (!r || r.oculta) recusar(404, 'Não encontrei essa mensagem.');
    return r;
  }
  const chaveDe = (r) => ({ remoteJid: r.jid, id: r.id, fromMe: !!r.de_mim, ...(jidDeGrupo(r.jid) && !r.de_mim && r.autor ? { participant: r.autor } : {}) });
  function mensagemWa(r) {
    const guardada = r.midia || r.crua;
    const message = guardada ? proto.Message.fromObject(JSON.parse(guardada, BufferJSON.reviver).message) : proto.Message.fromObject({ conversation: r.texto });
    return { key: chaveDe(r), message, messageTimestamp: r.ts };
  }
  function ultimas(jid) {
    const r = banco().prepare('SELECT jid, id, de_mim, ts, autor FROM mensagens WHERE jid = ? AND oculta = 0 ORDER BY ts DESC, rowid DESC LIMIT 1').get(jid);
    return r ? [{ key: chaveDe(r), messageTimestamp: r.ts }] : [];
  }
  // Muda também no celular. Se não der, o que foi feito aqui continua valendo.
  async function sincronizar(mod, jid) {
    if (!conectado()) return false;
    try { await ctx.sock().chatModify(mod, jid); return true; }
    catch (e) { console.warn('Sincronizar conversa:', e?.message); return false; }
  }

  // Envia, grava e devolve o id. Erro do WhatsApp vira 502 sem gravar nada.
  async function enviar(jid, conteudo, { citar, arquivo } = {}) {
    const s = socket();
    const opcoes = citar ? { quoted: mensagemWa(linha(jid, citar)) } : undefined;
    let enviada;
    try { enviada = await s.sendMessage(jid, conteudo, opcoes); }
    catch (e) { console.error('Enviar:', e?.message); recusar(502, 'A mensagem não foi enviada. Confira o WhatsApp e tente de novo.'); }
    if (!enviada) recusar(502, 'A mensagem não foi enviada. Confira o WhatsApp e tente de novo.');
    enviada.status = Math.max(Number(enviada.status) || 0, 2); // saiu: um ✓
    registrar([enviada], false);
    if (arquivo) {
      try { fs.writeFileSync(arquivoMidia(canonico(jid), enviada.key.id), arquivo); }
      catch (e) { console.error('Guardar arquivo enviado:', e?.message); }
    }
    esvaziarFila();
    return enviada.key.id;
  }

  function montarArquivo(buf, mime, nome, prm) {
    const legenda = String(prm.get('legenda') || '').trim(), extra = legenda ? { caption: legenda } : {};
    const doc = () => ({ document: buf, mimetype: mime || 'application/octet-stream', fileName: nome || 'arquivo', ...extra });
    const inteiro = (k, max) => { const n = Math.round(Number(prm.get(k))); return n > 0 && n <= max ? n : undefined; };
    const segundos = inteiro('segundos', 86400);
    const onda = String(prm.get('onda') || '').split(',').filter(Boolean).slice(0, 64).map((n) => Math.max(0, Math.min(100, Math.round(Number(n)) || 0)));
    const voz = prm.get('voz') === '1';
    if (prm.get('comoDocumento') === '1' && !voz) return { conteudo: doc(), buf };
    if (voz || mime === 'audio/webm') {
      const ptt = voz ? { ptt: true } : {};
      if (mime === 'audio/webm' || mime === 'video/webm') {
        let c;
        try { c = webmParaOgg(buf); }
        catch (e) { console.warn('Converter áudio:', e?.message); if (!voz) return { conteudo: doc(), buf }; recusar(400, 'Não consegui preparar este áudio. Grave de novo.'); }
        return { conteudo: { audio: c.ogg, mimetype: 'audio/ogg; codecs=opus', ...ptt, seconds: c.segundos, waveform: onda.length ? Uint8Array.from(onda) : c.onda }, buf: c.ogg };
      }
      if (mime !== 'audio/ogg' || buf.subarray(0, 4).toString('latin1') !== 'OggS' || !buf.subarray(0, 200).includes('OpusHead')) recusar(400, 'A nota de voz precisa ser gravada em Opus (WebM ou OGG).');
      return { conteudo: { audio: buf, mimetype: 'audio/ogg; codecs=opus', ...ptt, ...(segundos ? { seconds: segundos } : {}), ...(onda.length ? { waveform: Uint8Array.from(onda) } : {}) }, buf };
    }
    if (AUDIOS.test(mime)) return { conteudo: { audio: buf, mimetype: mime === 'audio/ogg' ? 'audio/ogg; codecs=opus' : mime, ...(segundos ? { seconds: segundos } : {}) }, buf };
    if (/^image\/(jpeg|png|webp)$/.test(mime)) return { conteudo: { image: buf, mimetype: mime, ...extra }, buf };
    if (mime === 'video/mp4') {
      const miniatura = String(prm.get('miniatura') || '').replace(/ /g, '+');
      const largura = inteiro('largura', 20000), altura = inteiro('altura', 20000);
      return { conteudo: { video: buf, mimetype: mime, ...extra, ...(segundos ? { seconds: segundos } : {}), ...(largura && altura ? { width: largura, height: altura } : {}), ...(/^[A-Za-z0-9+/]{100,8000}={0,2}$/.test(miniatura) ? { jpegThumbnail: miniatura } : {}) }, buf };
    }
    return { conteudo: doc(), buf };
  }

  /* ---------- Foto de perfil, guardada neste computador ---------- */
  const FOTOS = path.join(DATA, 'fotos');
  const arqFoto = (jid) => path.join(FOTOS, crypto.createHash('sha256').update(jid).digest('hex'));
  const idade = (f) => { try { return Date.now() - fs.statSync(f).mtimeMs; } catch { return Infinity; } };
  function esquecerFoto(jid) { for (const s of ['.jpg', '.sem']) fs.rmSync(arqFoto(jid) + s, { force: true }); avisar('foto', { jid }); }
  const buscando = new Map();
  let fila = Promise.resolve();
  function baixarFoto(jid) {
    if (buscando.has(jid)) return buscando.get(jid);
    // Uma de cada vez: a lista pede muitas fotos juntas e o WhatsApp não gosta de rajada.
    const tarefa = fila.then(async () => {
      const base = arqFoto(jid);
      fs.mkdirSync(FOTOS, { recursive: true });
      let url = '';
      try { url = await ctx.sock().profilePictureUrl(jid, 'preview', 10000); } catch {}
      if (!url) { fs.writeFileSync(base + '.sem', ''); fs.rmSync(base + '.jpg', { force: true }); return; }
      const u = new URL(url);
      if (!(u.protocol === 'https:' && u.hostname.endsWith('.whatsapp.net')) && !(TESTE && u.protocol === 'data:')) return;
      const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) return;
      const bytes = Buffer.from(await r.arrayBuffer());
      if (!bytes.length || bytes.length > 5e6) return;
      fs.writeFileSync(base + '.tmp', bytes); fs.renameSync(base + '.tmp', base + '.jpg');
      fs.rmSync(base + '.sem', { force: true });
    }).catch((e) => console.warn('Foto de perfil:', e?.message)).finally(() => buscando.delete(jid));
    buscando.set(jid, tarefa); fila = tarefa;
    return tarefa;
  }
  async function servirFoto(res, jid) {
    const base = arqFoto(jid), dia = 24 * 3600000;
    if (conectado() && idade(base + '.jpg') > dia && idade(base + '.sem') > dia / 4) await baixarFoto(jid);
    let bytes;
    try { bytes = fs.readFileSync(base + '.jpg'); } catch { return json(res, 404, { erro: 'Sem foto.' }); }
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': bytes.length, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
    res.end(bytes);
  }

  /* ---------- Presença ---------- */
  let tOnline = 0;
  async function presenca(online) {
    clearTimeout(tOnline);
    await socket().sendPresenceUpdate(online ? 'available' : 'unavailable');
    // Se a tela parar de avisar, volta a "ausente" sozinho (o celular volta a notificar).
    if (online) tOnline = setTimeout(() => { if (conectado()) ctx.sock().sendPresenceUpdate('unavailable').catch(() => {}); }, 60000);
  }

  /* ---------- Rotas ---------- */
  const consultas = {
    '/api/chats': (res) => json(res, 200, listarChats()),
    '/api/foto': (res, prm) => servirFoto(res, exigirJid(prm.get('jid'))),
    '/api/busca': (res, prm) => {
      const q = String(prm.get('q') || '').trim().slice(0, 200);
      if (q.length < 2) return json(res, 200, []);
      return json(res, 200, B.buscar(banco(), q, { jid: prm.get('jid') || '', antes: Number(prm.get('antes')) || 0 }));
    },
    '/api/grupo': async (res, prm) => {
      const jid = prm.get('jid') || '';
      if (!jidDeGrupo(jid)) recusar(400, 'Este não é um grupo.');
      let g;
      try { g = await socket().groupMetadata(jid); }
      catch (e) { if (e instanceof Recusa) throw e; console.warn('Grupo:', e?.message); recusar(502, 'Não consegui ler os dados do grupo agora.'); }
      return json(res, 200, {
        jid, nome: g.subject || nomeDe(jid), descricao: g.desc || '',
        participantes: (g.participants || []).map((p) => {
          const j = canonico(p.id);
          return { jid: j, nome: nomeDe(j), telefone: telefoneDoChat(p.phoneNumber || j), admin: !!p.admin };
        })
      });
    }
  };

  const acoes = {
    '/api/enviar': async (corpo) => {
      const { jid, texto, citar } = corpo, limpo = String(texto || '').trim();
      if (!jidValido(jid) || !limpo || limpo.length > 4096) recusar(400, 'Mensagem inválida.');
      const id = await enviar(jid, { text: limpo }, { citar });
      anotar('mensagem_enviada', nomeDoChat(jid), { jid, texto: limpo.slice(0, 300) });
      return { id };
    },
    '/api/enviar-localizacao': async ({ jid, latitude, longitude, nome, endereco }) => {
      exigirJid(jid);
      if (typeof latitude !== 'number' || typeof longitude !== 'number' || !(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)) recusar(400, 'Localização inválida.');
      const location = { degreesLatitude: latitude, degreesLongitude: longitude, name: String(nome || '').slice(0, 120) || undefined, address: String(endereco || '').slice(0, 300) || undefined };
      const id = await enviar(jid, { location });
      anotar('mensagem_enviada', nomeDoChat(jid), { jid, texto: '[Localização]' });
      return { id };
    },
    '/api/enviar-contato': async ({ jid, nome, telefone }) => {
      exigirJid(jid);
      const n = String(nome || '').replace(/[\r\n;\\]/g, ' ').trim().slice(0, 120);
      let d = String(telefone || '').replace(/\D/g, '');
      if (d.length === 10 || d.length === 11) d = '55' + d;
      if (!n || d.length < 8 || d.length > 15) recusar(400, 'Informe o nome e o telefone com DDD.');
      const vcard = `BEGIN:VCARD\nVERSION:3.0\nFN:${n}\nTEL;type=CELL;waid=${d}:+${d}\nEND:VCARD`;
      const id = await enviar(jid, { contacts: { displayName: n, contacts: [{ displayName: n, vcard }] } });
      anotar('mensagem_enviada', nomeDoChat(jid), { jid, texto: '[Contato] ' + n });
      return { id };
    },
    '/api/enviar-enquete': async ({ jid, pergunta, opcoes, multipla }) => {
      exigirJid(jid);
      const p = String(pergunta || '').trim().slice(0, 255);
      const o = Array.isArray(opcoes) ? [...new Set(opcoes.map((x) => String(x || '').trim().slice(0, 100)).filter(Boolean))] : [];
      if (!p || o.length < 2 || o.length > 12) recusar(400, 'A enquete precisa de uma pergunta e de 2 a 12 opções diferentes.');
      const id = await enviar(jid, { poll: { name: p, values: o, selectableCount: multipla ? 0 : 1 } });
      anotar('mensagem_enviada', nomeDoChat(jid), { jid, texto: '[Enquete] ' + p });
      return { id };
    },

    '/api/mensagem/reagir': async ({ jid, id, emoji }) => {
      const r = linha(jid, id);
      if (typeof emoji !== 'string' || emoji.length > 16 || r.apagada) recusar(400, 'Reação inválida.');
      try { await socket().sendMessage(r.jid, { react: { text: emoji, key: chaveDe(r) } }); }
      catch (e) { if (e instanceof Recusa) throw e; console.error('Reagir:', e?.message); recusar(502, 'Não consegui reagir agora.'); }
      enfileirar('reacao', { jid: r.jid, id: r.id, autor: '', emoji, ts: Math.floor(Date.now() / 1000) });
      esvaziarFila(); avisarMensagens([r.jid]);
      return {};
    },
    '/api/mensagem/encaminhar': async ({ jid, id, para }) => {
      const r = linha(jid, id);
      const destinos = Array.isArray(para) ? [...new Set(para)] : [];
      if (!destinos.length || destinos.length > MAX_ENCAMINHAR || !destinos.every(jidValido)) recusar(400, `Escolha de 1 a ${MAX_ENCAMINHAR} conversas.`);
      if (r.apagada || ler(r.extra)?.enquete) recusar(400, 'Esta mensagem não pode ser encaminhada.');
      if (r.midia_tipo && !r.midia) recusar(400, 'O arquivo desta mensagem não está disponível.');
      socket();
      const original = mensagemWa(r);
      delete original.message.messageContextInfo; delete original.message.senderKeyDistributionMessage;
      const enviadas = [], falhas = [], origem = arquivoMidia(r.jid, r.id);
      for (const destino of destinos) {
        try {
          const novo = await enviar(destino, { forward: original });
          if (fs.existsSync(origem)) fs.copyFileSync(origem, arquivoMidia(canonico(destino), novo));
          enviadas.push(destino);
          anotar('mensagem_enviada', nomeDoChat(destino), { jid: destino, texto: r.texto.slice(0, 300), encaminhada: true });
        } catch (e) { console.error('Encaminhar:', e?.message); falhas.push(destino); }
      }
      if (!enviadas.length) recusar(502, 'A mensagem não foi encaminhada.');
      return { enviadas, falhas };
    },
    '/api/mensagem/editar': async ({ jid, id, texto }) => {
      const r = linha(jid, id), limpo = String(texto || '').trim();
      if (!limpo || limpo.length > 4096) recusar(400, 'Mensagem inválida.');
      if (!r.de_mim || r.apagada || r.midia_tipo || r.extra) recusar(400, 'Só dá para editar mensagens de texto que você enviou.');
      if (Date.now() / 1000 - r.ts > PRAZO_EDITAR) recusar(400, 'O WhatsApp só deixa editar nos primeiros 15 minutos.');
      try { await socket().sendMessage(r.jid, { text: limpo, edit: chaveDe(r) }); }
      catch (e) { if (e instanceof Recusa) throw e; console.error('Editar:', e?.message); recusar(502, 'Não consegui editar agora.'); }
      enfileirar('editar', { jid: r.jid, id: r.id, texto: limpo, deMim: true });
      esvaziarFila(); avisarMensagens([r.jid]);
      anotar('mensagem_editada', nomeDoChat(r.jid), { jid: r.jid, de: r.texto.slice(0, 300), para: limpo.slice(0, 300) });
      return {};
    },
    '/api/mensagem/apagar': async ({ jid, id, para }) => {
      const r = linha(jid, id);
      if (para !== 'todos' && para !== 'mim') recusar(400, 'Escolha apagar para todos ou só para mim.');
      let sincronizado = true;
      if (para === 'todos') {
        if (!r.de_mim || r.apagada) recusar(400, 'Só dá para apagar para todos as suas mensagens.');
        try { await socket().sendMessage(r.jid, { delete: chaveDe(r) }); }
        catch (e) { if (e instanceof Recusa) throw e; console.error('Apagar:', e?.message); recusar(502, 'Não consegui apagar agora.'); }
        enfileirar('editar', { jid: r.jid, id: r.id, texto: '[Mensagem apagada]', apagada: true, deMim: true });
      } else {
        enfileirar('ocultar', { jid: r.jid, id: r.id });
        sincronizado = await sincronizar({ deleteForMe: { deleteMedia: false, key: chaveDe(r), timestamp: r.ts } }, r.jid);
      }
      esvaziarFila(); avisarMensagens([r.jid]);
      anotar('mensagem_apagada', nomeDoChat(r.jid), { jid: r.jid, para });
      return { sincronizado };
    },

    '/api/lida': async ({ jid }) => {
      const j = String(jid || '');
      const c = banco().prepare('SELECT nao_lidas, marcada_nao_lida FROM chats WHERE jid = ?').get(j);
      if (!c) return {};
      banco().prepare('UPDATE chats SET nao_lidas = 0, marcada_nao_lida = 0 WHERE jid = ?').run(j);
      if (conectado() && c.nao_lidas > 0) {
        const chaves = banco().prepare('SELECT jid, id, de_mim, autor FROM mensagens WHERE jid = ? AND de_mim = 0 ORDER BY ts DESC LIMIT ?').all(j, Math.min(c.nao_lidas, 100)).map(chaveDe);
        if (chaves.length) Promise.resolve(ctx.sock().readMessages(chaves)).catch((e) => console.warn('Confirmar leitura:', e?.message));
      }
      if (c.marcada_nao_lida) sincronizar({ markRead: true, lastMessages: ultimas(j) }, j);
      if (c.nao_lidas || c.marcada_nao_lida) avisarMensagens([]);
      return {};
    },
    '/api/arquivar': async ({ jids, arquivada }) => {
      if (!Array.isArray(jids) || jids.length > 2000) recusar(400, 'Seleção inválida.');
      B.transacao(banco(), () => {
        const s = banco().prepare('UPDATE chats SET arquivada = ?, fixada = CASE WHEN ? THEN 0 ELSE fixada END WHERE jid = ?');
        for (const j of jids) s.run(arquivada ? 1 : 0, arquivada ? 1 : 0, String(j));
      });
      anotar(arquivada ? 'conversas_arquivadas' : 'conversas_desarquivadas', '', { quantidade: jids.length });
      avisarMensagens([]);
      // Poucas de cada vez também mudam no celular; seleções grandes ficam só aqui.
      if (jids.length <= 20) (async () => { for (const j of jids.map(String)) { const u = ultimas(j); if (u.length) await sincronizar({ archive: !!arquivada, lastMessages: u }, j); } })().catch((e) => console.warn('Arquivar no celular:', e?.message));
      return {};
    },
    '/api/chat/fixar': async ({ jid, fixada }) => {
      exigirJid(jid);
      if (fixada && banco().prepare('SELECT COUNT(*) AS n FROM chats WHERE fixada > 0 AND jid <> ?').get(jid).n >= MAX_FIXADAS) recusar(400, `Só dá para fixar ${MAX_FIXADAS} conversas.`);
      B.mudarChat(banco(), jid, { fixada: fixada ? Date.now() : 0 });
      avisarMensagens([]);
      return { sincronizado: await sincronizar({ pin: !!fixada }, jid) };
    },
    '/api/chat/silenciar': async ({ jid, horas }) => {
      exigirJid(jid);
      if (![0, 8, 168, -1].includes(horas)) recusar(400, 'Tempo inválido.');
      const ate = horas > 0 ? Date.now() + horas * 3600000 : horas;
      B.mudarChat(banco(), jid, { silenciada_ate: ate });
      avisarMensagens([]);
      return { sincronizado: await sincronizar({ mute: ate || null }, jid) };
    },
    '/api/chat/nao-lida': async ({ jid, naoLida }) => {
      exigirJid(jid);
      B.mudarChat(banco(), jid, naoLida ? { marcada_nao_lida: 1 } : { marcada_nao_lida: 0, nao_lidas: 0 });
      avisarMensagens([]);
      const u = ultimas(jid);
      return { sincronizado: u.length ? await sincronizar({ markRead: !naoLida, lastMessages: u }, jid) : false };
    },
    '/api/conversa/iniciar': async ({ telefone }) => {
      const r = await resolverTelefone(telefone);
      if (!r.jid) recusar(404, r.erro);
      const chat = listarChats().find((c) => c.jid === r.jid) || verChat({
        jid: r.jid, nome: nomeDe(r.jid), telefone: telefoneDoChat(r.jid) || '+' + String(telefone).replace(/\D/g, ''), ultima_ts: 0, ultima_txt: '', ultima_cliente_ts: 0,
        nao_lidas: 0, arquivada: false, fixada: 0, silenciada_ate: 0, marcada_nao_lida: false, ultima: null
      });
      return { jid: r.jid, chat };
    },

    '/api/presenca': async ({ online }) => { await presenca(!!online); return {}; },
    '/api/presenca/assinar': async ({ jid }) => { await socket().presenceSubscribe(exigirJid(jid)); return {}; },
    '/api/presenca/digitando': async ({ jid, estado }) => {
      const tipo = { digitando: 'composing', gravando: 'recording', parou: 'paused' }[estado];
      if (!tipo) recusar(400, 'Estado inválido.');
      await socket().sendPresenceUpdate(tipo, exigirJid(jid));
      return {};
    },
    '/api/chamada/recusar': async ({ id }) => {
      const de = chamadas.get(String(id || ''));
      if (!de) recusar(404, 'Essa chamada já terminou.');
      try { await socket().rejectCall(String(id), de); }
      catch (e) { if (e instanceof Recusa) throw e; console.warn('Recusar chamada:', e?.message); recusar(502, 'Não consegui recusar. Recuse no celular.'); }
      chamadas.delete(String(id));
      return {};
    }
  };

  async function enviarMidia(req, res, prm) {
    const jid = prm.get('jid') || '';
    const nome = path.basename(String(prm.get('nome') || '').replace(/\\/g, '/')).slice(0, 200);
    const legenda = String(prm.get('legenda') || '').trim(), citar = prm.get('citar') || '';
    if (!jidValido(jid) || legenda.length > 1024) recusar(400, 'Envio inválido. A legenda pode ter até 1024 letras.');
    socket();
    let buf;
    try { buf = await lerBinario(req, LIMITE_ENVIO); } catch (e) { if (e.grande) return; throw e; }
    if (!buf.length) recusar(400, 'O arquivo está vazio.');
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const m = montarArquivo(buf, mime, nome, prm);
    const id = await enviar(jid, m.conteudo, { citar, arquivo: m.buf });
    anotar('arquivo_enviado', nomeDoChat(jid), { jid, arquivo: nome, legenda: legenda.slice(0, 300) });
    return json(res, 200, { ok: true, id });
  }

  // Devolve true quando a rota é uma destas (e já respondeu).
  async function atender(req, res, url) {
    const p = url.pathname;
    try {
      if (req.method === 'GET' && Object.hasOwn(consultas, p)) { await consultas[p](res, url.searchParams); return true; }
      if (req.method === 'GET' && p === '/api/mensagens') {
        const jid = url.searchParams.get('jid') || '';
        const l = listarMensagens(jid);
        const ja = new Set(banco().prepare('SELECT id FROM mensagens WHERE jid = ?').all(jid).map((m) => m.id));
        const extra = ctx.pendentesDoChat(jid).filter((m) => !ja.has(m.id));
        if (extra.length) { l.push(...extra); l.sort((a, b) => a.ts - b.ts); }
        json(res, 200, l); return true;
      }
      if (req.method === 'POST' && p === '/api/enviar-midia') { await enviarMidia(req, res, url.searchParams); return true; }
      if (req.method === 'POST' && Object.hasOwn(acoes, p)) {
        let corpo;
        try { corpo = await lerCorpo(req); } catch { recusar(400, 'Dados inválidos.'); }
        json(res, 200, { ok: true, ...(await acoes[p](corpo)) }); return true;
      }
      return false;
    } catch (e) {
      if (!(e instanceof Recusa)) throw e;
      json(res, e.codigo, { erro: e.message }); return true;
    }
  }

  return { atender, esquecerFoto, nomeDe };
}
