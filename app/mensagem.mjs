// O que uma mensagem do WhatsApp traz: texto para a lista, arquivo, local, contato, enquete e citação.
import { BufferJSON, getContentType, normalizeMessageContent } from 'baileys';

const ENQUETES = ['pollCreationMessage', 'pollCreationMessageV2', 'pollCreationMessageV3'];
const TIPOS_MIDIA = { imageMessage: 'imagem', videoMessage: 'video', ptvMessage: 'video', audioMessage: 'audio', stickerMessage: 'figurinha', documentMessage: 'documento' };

export function numero(ts) { return typeof ts === 'object' && ts ? ts.toNumber() : Number(ts || 0); }

function conteudoDa(mensagem) {
  const m = normalizeMessageContent(mensagem);
  const tipo = m && getContentType(m);
  return tipo ? { m, tipo, c: m[tipo] } : null;
}

export function textoDa(mensagem) {
  const x = conteudoDa(mensagem);
  if (!x) return null;
  const { tipo, c } = x;
  const com = (rotulo, resto) => (resto ? rotulo + ' ' + resto : rotulo);
  if (ENQUETES.includes(tipo)) return com('[Enquete]', c?.name);
  switch (tipo) {
    case 'conversation': return c || '';
    case 'extendedTextMessage': return c?.text || '';
    case 'imageMessage': return com('[Foto]', c?.caption);
    case 'videoMessage': case 'ptvMessage': return com('[Vídeo]', c?.caption);
    case 'documentMessage': return '[Documento] ' + (c?.caption || c?.fileName || '');
    case 'audioMessage': return '[Áudio]';
    case 'stickerMessage': return '[Figurinha]';
    case 'contactMessage': return '[Contato] ' + (c?.displayName || '');
    case 'contactsArrayMessage': return '[Contato] ' + (c?.contacts || []).map((y) => y.displayName).filter(Boolean).join(', ');
    case 'locationMessage': case 'liveLocationMessage': return '[Localização]';
    default: return null; // avisos internos do WhatsApp, como reações e confirmações
  }
}

const empacotar = (msg) => JSON.stringify({ key: msg.key, message: msg.message }, BufferJSON.replacer);

export function midiaDa(msg) {
  const x = conteudoDa(msg.message);
  if (!x) return null;
  const tipo = TIPOS_MIDIA[x.tipo];
  if (!tipo || !x.c?.mediaKey) return null;
  return { tipo, dados: empacotar(msg) };
}

const base64 = (b) => (b?.length ? Buffer.from(b).toString('base64') : '');
function telefonesDoCartao(vcard) {
  return String(vcard || '').split(/\r?\n/).filter((l) => /^(item\d+\.)?TEL/i.test(l)).map((l) => l.slice(l.indexOf(':') + 1).trim()).filter(Boolean).slice(0, 10);
}

// Devolve { extra, citada, encaminhada, crua } (extra e citada como texto JSON, prontos para o banco).
export function detalhesDa(msg) {
  const x = conteudoDa(msg.message);
  if (!x) return { extra: null, citada: null, encaminhada: 0, crua: null };
  const { tipo, c } = x;
  let extra = null, especial = false;
  if (TIPOS_MIDIA[tipo]) {
    extra = { arquivo: {
      mime: String(c.mimetype || '').split(';')[0].trim().toLowerCase(), nome: c.fileName || '', tamanho: numero(c.fileLength), segundos: Number(c.seconds) || 0,
      largura: Number(c.width) || 0, altura: Number(c.height) || 0, voz: !!c.ptt, onda: c.waveform?.length ? Array.from(c.waveform).slice(0, 64) : [],
      miniatura: c.jpegThumbnail?.length < 30000 ? base64(c.jpegThumbnail) : ''
    } };
  } else if (tipo === 'locationMessage' || tipo === 'liveLocationMessage') {
    especial = true;
    extra = { local: { latitude: Number(c.degreesLatitude) || 0, longitude: Number(c.degreesLongitude) || 0, nome: c.name || '', endereco: c.address || '', ao_vivo: tipo === 'liveLocationMessage' } };
  } else if (tipo === 'contactMessage' || tipo === 'contactsArrayMessage') {
    especial = true;
    const lista = tipo === 'contactMessage' ? [c] : c.contacts || [];
    extra = { contatos: lista.slice(0, 50).map((y) => ({ nome: y.displayName || '', telefones: telefonesDoCartao(y.vcard) })) };
  } else if (ENQUETES.includes(tipo)) {
    especial = true;
    extra = { enquete: { pergunta: c.name || '', opcoes: (c.options || []).map((o) => o.optionName || ''), multipla: Number(c.selectableOptionsCount) !== 1 } };
  }
  const ci = c && typeof c === 'object' ? c.contextInfo : null;
  let citada = null;
  if (ci?.stanzaId && ci.quotedMessage) {
    const q = conteudoDa(ci.quotedMessage);
    citada = { id: ci.stanzaId, autor: ci.participant || '', texto: String(textoDa(ci.quotedMessage) ?? '').slice(0, 300), midia_tipo: (q && TIPOS_MIDIA[q.tipo]) || null };
  }
  return { extra: extra ? JSON.stringify(extra) : null, citada, encaminhada: ci?.isForwarded ? 1 : 0, crua: especial ? empacotar(msg) : null };
}
