// WhatsApp de mentira para os testes: nada sai do computador. As mensagens são montadas pelo próprio Baileys
// (com um envio de arquivo falso), e o teste conversa com ele pelo canal do processo (process.send / on message).
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const doApp = createRequire(new URL('../app/server.mjs', import.meta.url));
const { generateWAMessage, generateMessageIDV2, BufferJSON, proto } = await import(pathToFileURL(doApp.resolve('baileys')).href);
const { default: pino } = await import(pathToFileURL(doApp.resolve('pino')).href);

const EU = '5511900000000@s.whatsapp.net';
const FOTO = 'data:image/jpeg;base64,' + Buffer.from('foto-de-teste').toString('base64');
const texto = (v) => JSON.parse(JSON.stringify(v ?? null, BufferJSON.replacer));

export default function () {
  const ev = new EventEmitter();
  const falhar = new Set();
  const anotar = (nome, ...args) => {
    process.send?.({ chamada: nome, args: texto(args) });
    if (falhar.has(nome)) throw new Error('recusado pelo simulado');
  };
  const metodo = (nome, resposta) => async (...args) => { anotar(nome, ...args); return typeof resposta === 'function' ? resposta(...args) : resposta; };
  const sock = {
    ev,
    user: { id: '5511900000000:1@s.whatsapp.net', lid: '900000@lid' },
    signalRepository: { lidMapping: { getPNsForLIDs: async () => [] } },
    end() {},
    async sendMessage(jid, conteudo, opcoes = {}) {
      anotar('sendMessage', jid, conteudo, opcoes);
      const msg = await generateWAMessage(jid, conteudo, {
        userJid: EU, logger: pino({ level: 'silent' }), messageId: generateMessageIDV2(EU), ...opcoes,
        upload: async () => ({ mediaUrl: 'https://mmg.whatsapp.net/teste', directPath: '/teste' })
      });
      const m = proto.Message.toObject(msg.message);
      const campo = m.audioMessage || m.imageMessage || m.videoMessage || m.documentMessage;
      process.send?.({ enviado: texto({ jid, mensagem: m, onda: campo?.waveform ? Array.from(campo.waveform) : null }) });
      process.nextTick(() => ev.emit('messages.upsert', { messages: [msg], type: 'append' })); // como o Baileys faz
      return msg;
    },
    chatModify: metodo('chatModify'),
    readMessages: metodo('readMessages'),
    sendPresenceUpdate: metodo('sendPresenceUpdate'),
    presenceSubscribe: metodo('presenceSubscribe'),
    rejectCall: metodo('rejectCall'),
    profilePictureUrl: metodo('profilePictureUrl', (jid) => (jid.startsWith('5531999990000') ? FOTO : undefined)),
    groupMetadata: metodo('groupMetadata', (id) => ({ id, subject: 'Grupo Teste', desc: 'descrição', participants: [{ id: EU, admin: 'admin' }, { id: '5531988880000@s.whatsapp.net' }] })),
    groupFetchAllParticipating: metodo('groupFetchAllParticipating', { '120000-1@g.us': { id: '120000-1@g.us', subject: 'Grupo Teste' } }),
    onWhatsApp: metodo('onWhatsApp', (...jids) => jids.slice(0, 1).map((jid) => ({ jid, exists: true }))),
    fetchMessageHistory: metodo('fetchMessageHistory'),
    logout: metodo('logout')
  };
  process.on('message', (c) => {
    if (c.falhar) return falhar.add(c.falhar);
    if (c.voltar) return falhar.delete(c.voltar);
    ev.emit(c.evento, JSON.parse(JSON.stringify(c.dados), BufferJSON.reviver));
  });
  setImmediate(() => ev.emit('connection.update', { connection: 'open' }));
  return sock;
}
