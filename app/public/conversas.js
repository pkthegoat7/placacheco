// Aba Conversas no padrão do WhatsApp Web: lista, mensagens, anexos, nota de voz, reações, chamadas e ligação com as placas.
// Contrato com o servidor: docs/whatsapp-api.md. Tudo que vem das mensagens passa por esc() antes de virar HTML.
(function () {
  var CP = window.ControlePlacas, esc = CP.esc, $ = function (id) { return document.getElementById(id); };
  var enc = encodeURIComponent;
  var LIMITE_ANEXO = 50 * 1024 * 1024, EDITAR_ATE = 15 * 60, MAX_ANEXOS = 10, MAX_VOZ = 15 * 60;
  var FILTROS = [['todas', 'Todas'], ['naolidas', 'Não lidas'], ['grupos', 'Grupos'], ['novas', 'Sem placa'], ['consulta', 'Consulta'], ['retirada', 'Retirada'], ['pagamento', 'Pagamento'], ['concluido', 'Concluídas'], ['arquivadas', 'Arquivadas']];
  var REACOES = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
  var EMOJIS = [
    ['Carinhas', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 💀 💩 🤡 👻 🤖'],
    ['Gestos', '👍 👎 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 👋 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 🫶 👀 🧠 🙋 🙆 🙅 🤷 🤦 🙇'],
    ['Coisas', '🚗 🚙 🏍️ 🛻 🚚 🚛 🚌 🚕 🚓 🏎️ ⛽ 🛞 🔧 🔩 🪪 📄 📃 📑 📎 🖊️ 📌 📍 📅 ⏰ ⌛ 💰 💵 💳 🧾 🏦 📱 💻 🖨️ 📷 📞 ☎️ 📦 🔑 🔒 🏠 🏢'],
    ['Natureza e comida', '☀️ 🌤️ 🌧️ ⛈️ 🌈 🔥 💧 🌱 🌻 🌹 🐶 🐱 🐴 🐮 🐔 🦁 🐟 ☕ 🍺 🍻 🍕 🍔 🍟 🌭 🍰 🎂 🍎 🍌 🍉 🍇 🍫 🥤'],
    ['Símbolos', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ❣️ 💕 💯 ✅ ☑️ ✔️ ❌ ❎ ⚠️ 🚫 ⛔ ❗ ❓ ‼️ ⭐ 🌟 ✨ 🎉 🎊 🎁 🏆 🥇 🔔 🔕 ➡️ ⬅️ ⬆️ ⬇️ 🔄 🆗 🆕 🔴 🟠 🟡 🟢 🔵 🟣']
  ];
  var I = {
    nova: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z"/><path d="M12 8.5v7M8.5 12h7"/>',
    lupa: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    mais: '<circle cx="12" cy="5.5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="18.5" r="1.3" fill="currentColor"/>',
    seta: '<path d="M7 10l5 5 5-5"/>',
    voltar: '<path d="M15 5l-7 7 7 7"/>',
    avancar: '<path d="M9 5l7 7-7 7"/>',
    fone: '<path d="M6.6 3.5h2.6l1.4 4-2 1.3a11 11 0 0 0 6.6 6.6l1.3-2 4 1.4v2.6a2 2 0 0 1-2.2 2A17 17 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/>',
    video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="M15.5 10.5l5-3v9l-5-3"/>',
    emoji: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.2a4.5 4.5 0 0 0 7 0"/><path d="M9.3 9.8h.01M14.7 9.8h.01" stroke-width="2.6"/>',
    clipe: '<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.1-8.1a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4"/>',
    enviar: '<path d="M4.5 12L20 4.5l-4 15.5-4.2-6.3z"/><path d="M11.8 13.7L20 4.5"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
    lixo: '<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l1 12.5h9l1-12.5"/>',
    parar: '<rect x="7" y="7" width="10" height="10" rx="1.5"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
    pausa: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3.2"/>',
    baixar: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/>',
    fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
    pino: '<path d="M9 4h6l-1 5 3.5 3.5h-11L10 9zM12 12.5V20"/>',
    mudo: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9.5l5 5M21 9.5l-5 5"/>',
    som: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    foto: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><circle cx="9" cy="10.5" r="1.6"/><path d="M20.5 15.5l-5-5-8.5 8"/>',
    doc: '<path d="M7 3.5h7l4.5 4.5v12.5H7z"/><path d="M14 3.5V8h4.5"/>',
    contato: '<circle cx="12" cy="9" r="3.5"/><path d="M5.5 19.5a6.5 6.5 0 0 1 13 0"/>',
    local: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    enquete: '<path d="M5 19.5V11M12 19.5V5M19 19.5v-6"/>',
    figurinha: '<path d="M20 12.5V5.5A1.5 1.5 0 0 0 18.5 4h-13A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20h7z"/><path d="M12.5 20c0-4 3.5-7.5 7.5-7.5"/>',
    encaminhar: '<path d="M14 5l6 6-6 6M20 11H10a6 6 0 0 0-6 6v1"/>',
    responder: '<path d="M10 5l-6 6 6 6M4 11h10a6 6 0 0 1 6 6v1"/>',
    copiar: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-3A1.5 1.5 0 0 0 14 4H6a1.5 1.5 0 0 0-1.5 1.5V14A1.5 1.5 0 0 0 6 15.5h2.5"/>',
    editar: '<path d="M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5z"/>',
    check1: '<path d="M5 12.5l4 4 9-9"/>',
    check2: '<path d="M2.5 12.5l4 4 9-9M11.5 15.5l1 1 9-9"/>',
    relogio: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
    alerta: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16.2h.01"/>',
    proibido: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
    grupo: '<circle cx="9" cy="9" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.4"/><path d="M15.5 14.2A4.6 4.6 0 0 1 21 18.5"/>',
    arquivo: '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1"/><path d="M5 9v10.5h14V9M10 13h4"/>',
    naolida: '<circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>',
    placa: '<rect x="3.5" y="6.5" width="17" height="11" rx="2"/><path d="M3.5 9.5h17"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8h.01"/>',
    mais2: '<path d="M12 5v14M5 12h14"/>'
  };
  function ico(n, cls) { return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + I[n] + '</svg>'; }

  var st = {
    wa: { status: 'conectando' }, chats: [], jid: null, msgs: [], busca: '', achadas: [], armadoSair: false, enviando: false,
    filtro: 'todas', selecionando: false, marcadas: {}, anexos: [], anexoSel: 0, comoDoc: false, extras: {}, citando: null, editando: null,
    presenca: {}, semFoto: {}, fotoV: {}, grupos: {}, divisor: null, gravacao: null, chamada: null, painel: null, carregando: false,
    nosMsgs: {}, nosLista: {}, jidPintado: null, irPara: null
  };
  try { var salvo = localStorage.getItem('conversas-filtro'); if (FILTROS.some(function (f) { return f[0] === salvo; })) st.filtro = salvo; } catch (e) {}

  $('wa-view').innerHTML =
    '<div class="wa-grid" id="wa-grid">' +
      '<aside class="wa-side" aria-label="Lista de conversas">' +
        '<div class="wa-side-head"><span id="wa-status" class="wa-status" role="status"></span>' +
          '<button class="link" id="wa-sair" type="button" hidden>Desconectar</button>' +
          '<button class="icon-btn wa-ib" id="wa-nova" type="button" title="Nova conversa por número" aria-label="Nova conversa por número">' + ico('nova') + '</button></div>' +
        '<div class="wa-busca">' + ico('lupa') + '<input type="search" id="wa-busca" autocomplete="off" aria-label="Buscar conversa ou mensagem" placeholder="Buscar conversa ou mensagem"></div>' +
        '<div class="chips wa-filtros" id="wa-filtros" role="group" aria-label="Separar conversas"></div>' +
        '<div class="wa-acoes" id="wa-acoes"></div>' +
        '<div class="wa-list" id="wa-list"></div>' +
      '</aside>' +
      '<section class="wa-main" id="wa-main">' +
        '<div class="wa-qr" id="wa-qr" hidden></div>' +
        '<div class="wa-none" id="wa-none" hidden>' +
          '<span class="wa-none-ico">' + ico('nova') + '</span><h2>Escolha uma conversa</h2>' +
          '<p class="hint">Clique numa conversa ao lado para ver as mensagens, ou comece uma nova pelo número de telefone.</p>' +
          '<button class="btn primary" type="button" data-nova>' + ico('mais2') + 'Nova conversa</button>' +
          '<p class="hint wa-none-pe">' + ico('fone') + 'Ligações de voz e vídeo acontecem no WhatsApp oficial do computador ou no celular.</p></div>' +
        '<div class="wa-thread" id="wa-thread" hidden>' +
          '<header class="wa-head">' +
            '<button class="icon-btn wa-back" id="wa-voltar" type="button" aria-label="Voltar para a lista de conversas">' + ico('voltar') + '</button>' +
            '<button class="wa-who" id="wa-who" type="button" title="Ver dados da conversa"><span id="wa-av-head"></span><span class="wa-who-txt"><strong id="wa-nome"></strong><span class="small" id="wa-sub"></span></span></button>' +
            '<div class="wa-head-acoes">' +
              '<a class="btn wa-ligar" id="wa-ligar" target="_blank" rel="noopener noreferrer">' + ico('fone') + '<span class="wa-ligar-txt"><b>Ligar</b><small>no WhatsApp do PC</small></span></a>' +
              '<button class="icon-btn wa-ib" id="wa-procurar" type="button" title="Procurar nesta conversa" aria-label="Procurar nesta conversa">' + ico('lupa') + '</button>' +
              '<button class="btn primary" id="wa-levar" type="button" title="Criar um pedido com a placa e o telefone desta conversa">+ Nova placa</button>' +
              '<button class="icon-btn wa-ib" id="wa-mais" type="button" title="Mais opções" aria-label="Mais opções da conversa" aria-haspopup="menu">' + ico('mais') + '</button>' +
            '</div>' +
            '<div class="wa-linked" id="wa-linked"></div>' +
          '</header>' +
          '<div class="wa-corpo">' +
            '<div class="wa-msgs" id="wa-msgs" role="log" aria-live="polite" aria-label="Mensagens"></div>' +
            '<button class="wa-descer" id="wa-descer" type="button" hidden aria-label="Ir para a última mensagem">' + ico('seta') + '</button>' +
            '<div class="wa-anexo" id="wa-anexo" hidden></div>' +
            '<div class="wa-soltar" id="wa-soltar" hidden><span>' + ico('clipe') + 'Solte aqui para anexar</span></div>' +
          '</div>' +
          '<div class="wa-envio">' +
            '<div class="wa-barra-cita" id="wa-cita" hidden></div>' +
            '<form class="wa-compose" id="wa-form">' +
              '<input type="file" id="wa-arquivo" multiple hidden>' +
              '<button class="icon-btn wa-ib" id="wa-emoji-btn" type="button" title="Emojis" aria-label="Emojis" aria-haspopup="dialog">' + ico('emoji') + '</button>' +
              '<button class="icon-btn wa-ib" id="wa-anexar" type="button" title="Anexar" aria-label="Anexar foto, vídeo, documento, contato, localização ou enquete" aria-haspopup="menu">' + ico('clipe') + '</button>' +
              '<textarea id="wa-texto" rows="1" aria-label="Mensagem" placeholder="Escreva uma mensagem"></textarea>' +
              '<button class="wa-enviar" id="wa-enviar" type="submit" title="Enviar" aria-label="Enviar">' + ico('enviar') + '</button>' +
              '<button class="wa-enviar" id="wa-mic" type="button" title="Gravar nota de voz" aria-label="Gravar nota de voz">' + ico('mic') + '</button>' +
            '</form>' +
            '<div class="wa-gravando" id="wa-gravando" hidden></div>' +
            '<p class="error wa-erro" id="wa-erro" role="alert" hidden></p>' +
          '</div>' +
        '</div>' +
        '<aside class="wa-painel" id="wa-painel" hidden></aside>' +
      '</section>' +
    '</div>' +
    '<div class="wa-pop" id="wa-menu" role="menu" hidden></div>' +
    '<div class="wa-pop wa-emojis" id="wa-emojis" role="dialog" aria-label="Escolher emoji" hidden></div>' +
    '<dialog class="wa-visor" id="wa-visor" aria-label="Foto ou vídeo em tela cheia"></dialog>' +
    '<dialog class="wa-dlg" id="wa-dlg"></dialog>';
  var chamadaEl = document.createElement('div');
  chamadaEl.id = 'wa-chamada'; chamadaEl.className = 'wa-chamada'; chamadaEl.hidden = true;
  chamadaEl.setAttribute('role', 'alertdialog'); chamadaEl.setAttribute('aria-labelledby', 'wa-ch-tit'); chamadaEl.setAttribute('aria-describedby', 'wa-ch-desc');
  document.body.appendChild(chamadaEl);

  /* Utilidades */
  function get(url) { return fetch(url).then(function (r) { if (!r.ok) throw r; return r.json(); }); }
  function resposta(r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { j.status = r.status; throw j; } return j; }); }
  function post(url, corpo) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then(resposta); }
  function erroDe(x, padrao) { return (x && x.erro) || padrao; }
  function avisoSync(r, ok) { CP.toast(r && r.sincronizado === false ? ok + ' Vale neste computador, mas não consegui mudar no celular.' : ok); }
  function chatAtual() { return chatPorJid(st.jid); }
  function chatPorJid(j) { for (var i = 0; i < st.chats.length; i++) if (st.chats[i].jid === j) return st.chats[i]; return null; }
  function msgPorId(id) { for (var i = 0; i < st.msgs.length; i++) if (st.msgs[i].id === id) return st.msgs[i]; return null; }
  function conectado() { return st.wa.status === 'conectado'; }
  function visivel() { return !$('wa-view').hidden && document.visibilityState === 'visible'; }
  function hm(ts) { return new Date(ts * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
  function mesmoDia(a, b) { return a.toDateString() === b.toDateString(); }
  function hora(ts) {
    if (!ts) return '';
    var d = new Date(ts * 1000), hoje = new Date(), ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
    if (mesmoDia(d, hoje)) return hm(ts);
    if (mesmoDia(d, ontem)) return 'Ontem';
    if (hoje - d < 6 * 864e5) return d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
  }
  function diaDe(ts) { var d = new Date(ts * 1000); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function nomeDia(ts) {
    var d = new Date(ts * 1000), hoje = new Date(), ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
    if (mesmoDia(d, hoje)) return 'Hoje';
    if (mesmoDia(d, ontem)) return 'Ontem';
    if (hoje - d < 6 * 864e5) { var s = d.toLocaleDateString('pt-BR', { weekday: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); }
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function duracao(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function tamanhoTxt(n) { n = n || 0; return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function matiz(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function pareceFone(t) { return /^\+?[\d\s()-]+$/.test(t || ''); }
  function iniciais(nome) {
    if (!nome || pareceFone(nome)) return '';
    var partes = String(nome).trim().split(/\s+/).filter(function (p) { return /\p{L}/u.test(p); });
    return partes.slice(0, 2).map(function (p) { return Array.from(p)[0]; }).join('').toUpperCase();
  }
  function foneDeJid(j) { var m = /^(\d{8,15})@s\.whatsapp\.net$/.exec(j || ''); return m ? '+' + m[1] : ''; }
  function nomeChat(c) { return (c && (c.nome || c.telefone)) || 'Contato sem nome'; }
  function urlFoto(jid) { return '/api/foto?jid=' + enc(jid) + (st.fotoV[jid] ? '&v=' + st.fotoV[jid] : ''); }
  function avatar(jid, nome, grupo, cls) {
    var ini = iniciais(nome);
    return '<span class="wa-av' + (cls ? ' ' + cls : '') + '" style="--h:' + matiz(jid) + '" aria-hidden="true">' + (ini ? esc(ini) : ico(grupo ? 'grupo' : 'contato')) +
      (st.semFoto[jid] || String(jid || '').indexOf('@') < 0 ? '' : '<img class="wa-av-img" src="' + esc(urlFoto(jid)) + '" alt="" data-foto-jid="' + esc(jid) + '">') + '</span>';
  }
  function silenciada(c) { return !!(c && c.silenciada && (c.silenciada_ate === -1 || c.silenciada_ate > Date.now() || !c.silenciada_ate)); }
  function urlMidia(m, jid) { return '/api/midia?jid=' + enc(jid || st.jid) + '&id=' + enc(m.id); }
  var PREFIXO = /^\[(Foto|Vídeo|Áudio|Figurinha|Documento|Contato|Localização|Enquete)\]\s*/;
  var ROTULO = { imagem: ['foto', 'Foto'], video: ['video', 'Vídeo'], audio: ['mic', 'Áudio'], figurinha: ['figurinha', 'Figurinha'], documento: ['doc', 'Documento'] };
  function semPrefixo(t) { return String(t || '').replace(PREFIXO, '').replace(/ \(editada\)$/, ''); }
  function b64ok(s) { return typeof s === 'string' && s.length > 20 && /^[A-Za-z0-9+/=]+$/.test(s); }

  // Imagem de perfil que não existe: fica a inicial e não pede de novo.
  document.addEventListener('error', function (e) {
    var el = e.target;
    if (el && el.classList && el.classList.contains('wa-av-img')) { st.semFoto[el.getAttribute('data-foto-jid')] = true; el.remove(); }
  }, true);

  // Repinta só o que mudou (um áudio tocando não para quando chega mensagem; o foco do teclado não se perde).
  function criarEl(h) { var t = document.createElement('template'); t.innerHTML = h; var el = t.content.firstElementChild; el._h = h; return el; }
  function reconciliar(box, itens, nos) {
    var novos = {}, ref = box.firstChild;
    itens.forEach(function (it) {
      if (novos[it.k]) return;
      var el = nos[it.k];
      if (el && el._h !== it.h) { var n = criarEl(it.h); if (el.parentNode === box) { if (el === ref) ref = n; el.replaceWith(n); } el = n; }
      else if (!el) el = criarEl(it.h);
      novos[it.k] = el;
      if (el === ref) ref = ref.nextSibling; else box.insertBefore(el, ref);
    });
    while (ref) { var prox = ref.nextSibling; box.removeChild(ref); ref = prox; }
    return novos;
  }

  /* Placas dentro das mensagens */
  function placasCadastradas() { var o = {}; CP.pedidos().forEach(function (r) { o[r.placa] = r; }); return o; }
  function comLinks(html) {
    return html.replace(/https?:\/\/[^\s<]+/g, function (u) {
      var fim = (u.match(/(?:[.,;:!?)\]]|&quot;|&#39;)+$/) || [''])[0], url = u.slice(0, u.length - fim.length);
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>' + fim;
    });
  }
  function destacar(texto) {
    var cad = placasCadastradas(), saida = '', ult = 0;
    window.acharPlacas(texto).forEach(function (a) {
      var p = a.placa;
      saida += comLinks(esc(texto.slice(ult, a.inicio))) + '<button class="wa-plate' + (cad[p] ? ' ok' : '') + '" type="button" data-placa="' + esc(p) + '" title="' + (cad[p] ? 'Já tem pedido (' + esc(CP.nomeColuna(cad[p].coluna)) + '). Clique para abrir.' : 'Criar um pedido com esta placa') + '">' + esc(a.original.toUpperCase()) + (cad[p] ? ' ✓' : ' +') + '</button>';
      ult = a.fim;
    });
    return saida + comLinks(esc(texto.slice(ult)));
  }
  function levar(placa, m) {
    var c = chatAtual(); if (!c) return;
    if (c.grupo) { // pedido não se liga a grupo: vai o nome e o telefone de quem mandou
      var autor = m && !m.de_mim ? m : null;
      CP.abrirNovo({ placa: placa || ultimaPlaca(), revenda: autor ? autor.autor_nome || '' : '', telefone: autor ? foneDeJid(autor.autor) : '' });
      return;
    }
    var rv = CP.revendaPorFone(c.telefone);
    CP.abrirNovo({ placa: placa || ultimaPlaca(), revenda: rv ? rv.nome : (pareceFone(c.nome) ? '' : c.nome || ''), telefone: c.telefone || '', jid: c.jid });
  }
  CP.levarDaConversa = function () { if (chatAtual()) levar(''); else CP.abrirNovo({}); };
  function ultimaPlaca() {
    for (var i = st.msgs.length - 1; i >= 0; i--) {
      var a = window.acharPlacas(st.msgs[i].texto || '');
      if (a.length) return a[a.length - 1].placa;
    }
    return '';
  }

  /* Situação da conexão */
  function desenharStatus() {
    var s = st.wa.status, nomes = { conectando: 'Conectando…', reconectando: 'Reconectando…', qr: 'Aguardando QR Code', conectado: 'Conectado', desligado: 'WhatsApp desligado', substituido: 'Aberto em outro computador' };
    $('wa-status').innerHTML = '<i class="dot ' + (s === 'conectado' ? 'on' : 'wait') + '"></i>' + esc((nomes[s] || s) + (s === 'conectado' && st.wa.sync != null ? ' · buscando histórico ' + st.wa.sync + '%' : ''));
    $('wa-status').className = 'wa-status ' + (s === 'conectado' ? 'on' : 'wait');
    $('wa-sair').hidden = s !== 'conectado';
    $('wa-sair').textContent = st.armadoSair ? 'Confirmar: desconectar' : 'Desconectar';
    var q = $('wa-qr'), mostrarQr = s !== 'conectado' && !st.jid;
    q.hidden = !mostrarQr;
    if (mostrarQr) {
      q.innerHTML = s === 'substituido'
        ? '<h2>WhatsApp aberto em outro computador</h2><p class="hint">Este mesmo WhatsApp foi aberto em outro lugar com a sessão deste PC, e o WhatsApp só deixa uma ficar ativa. Para voltar a usar aqui, clique abaixo (o outro será desconectado).</p><button class="btn primary" type="button" id="wa-reconectar">Usar neste computador</button>'
        : s === 'qr' && st.wa.qr
        ? '<h2>Conecte o seu WhatsApp</h2><img src="' + esc(st.wa.qr) + '" alt="QR Code para conectar o WhatsApp" width="280" height="280">' +
          '<ol class="steps"><li>No celular, abra o WhatsApp.</li><li>Toque em <strong>Aparelhos conectados</strong> e depois em <strong>Conectar um aparelho</strong>.</li><li>Aponte a câmera para este código.</li></ol>'
        : '<h2>' + esc(nomes[s] || s) + '</h2><p class="hint">O QR Code aparece aqui em alguns segundos.</p>' +
          (st.chats.length ? '<p class="hint">As conversas salvas neste computador continuam na lista ao lado. Para enviar mensagens por este computador, conecte o WhatsApp.</p>' : '');
    }
    desenharPainel(mostrarQr);
  }
  function desenharPainel(qrAberto) {
    if (qrAberto === undefined) qrAberto = !$('wa-qr').hidden;
    var temChat = !!(st.jid && chatAtual());
    $('wa-thread').hidden = qrAberto || !temChat;
    $('wa-none').hidden = qrAberto || temChat;
    $('wa-grid').classList.toggle('aberta', temChat && !qrAberto);
    if (!temChat && st.painel) fecharPainelLado();
  }

  /* Presença: digitando, gravando, online */
  function presencaDe(jid) {
    var p = st.presenca[jid]; if (!p) return null;
    if ((p.estado === 'digitando' || p.estado === 'gravando') && Date.now() - p.em > 12000) return { estado: 'online', visto_ts: p.visto_ts };
    return p;
  }
  function vistoTxt(ts) {
    var d = new Date(ts * 1000), hoje = new Date(), ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
    return mesmoDia(d, hoje) ? 'hoje às ' + hm(ts) : mesmoDia(d, ontem) ? 'ontem às ' + hm(ts) : 'em ' + d.toLocaleDateString('pt-BR') + ' às ' + hm(ts);
  }
  function digitandoTxt(c, p) { return (c && c.grupo && p.nome ? p.nome + ' está ' : '') + (p.estado === 'gravando' ? 'gravando áudio…' : 'digitando…'); }

  /* Lista de conversas */
  function chaveFone(txt) {
    var d = String(txt || '').replace(/\D/g, '');
    if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2);
    return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : '';
  }
  function placasPorChat() {
    var porJid = {}, porFone = {}, saida = {};
    st.chats.forEach(function (c) { porJid[c.jid] = true; var k = chaveFone(c.telefone); if (k && !c.grupo && !porFone[k]) porFone[k] = c.jid; });
    CP.pedidos().forEach(function (r) {
      var jid = r.jid && porJid[r.jid] ? r.jid : porFone[chaveFone(r.telefone)];
      if (jid) (saida[jid] = saida[jid] || []).push(r);
    });
    return saida;
  }
  function entraNoFiltro(c, placas, f) {
    if (f === 'arquivadas') return !!c.arquivada;
    if (c.arquivada) return false;
    if (f === 'todas') return true;
    if (f === 'naolidas') return !!(c.nao_lidas || c.marcada_nao_lida);
    if (f === 'grupos') return !!c.grupo;
    if (f === 'novas') return !c.grupo && !placas.length;
    if (f === 'concluido') return placas.length > 0 && placas.every(function (r) { return r.coluna === 'concluido'; });
    return placas.some(function (r) { return r.coluna === f; });
  }
  function etiqueta(c, placas) {
    if (c.arquivada) return 'Arquivada';
    if (!placas.length) return '';
    var abertas = placas.filter(function (r) { return r.coluna !== 'concluido'; });
    var r = (abertas.length ? abertas : placas)[0];
    return CP.fmtPlate(r.placa) + ' · ' + CP.curtoColuna(r.coluna) + (placas.length > 1 ? ' +' + (placas.length - 1) : '');
  }
  function desenharFiltros(mapa) {
    $('wa-filtros').innerHTML = FILTROS.map(function (f) {
      var n = st.chats.filter(function (c) { return entraNoFiltro(c, mapa[c.jid] || [], f[0]); }).length;
      if (!n && (f[0] === 'grupos' || f[0] === 'naolidas') && st.filtro !== f[0]) return '';
      return '<button class="chip" type="button" data-filtro="' + f[0] + '" aria-pressed="' + (st.filtro === f[0]) + '">' + esc(f[1]) + '<b>' + n + '</b></button>';
    }).join('');
  }
  function desenharAcoes(lista) {
    var n = Object.keys(st.marcadas).length, arq = st.filtro === 'arquivadas';
    $('wa-acoes').innerHTML = !st.selecionando
      ? '<button class="link" type="button" data-sel="iniciar">Selecionar conversas</button>'
      : '<span class="small">' + n + (n === 1 ? ' selecionada' : ' selecionadas') + '</span>' +
        '<button class="link" type="button" data-sel="todas">Marcar as ' + lista.length + ' da lista</button>' +
        '<button class="btn primary" type="button" data-sel="aplicar"' + (n ? '' : ' disabled') + '>' + (arq ? 'Tirar do arquivo' : 'Arquivar') + '</button>' +
        '<button class="link" type="button" data-sel="cancelar">Cancelar</button>';
  }
  function listaVisivel(mapa) {
    var b = st.busca.trim().toLowerCase();
    return st.chats.filter(function (c) {
      if (b) return ((c.nome || '') + ' ' + (c.telefone || '') + ' ' + (c.ultima_txt || '')).toLowerCase().indexOf(b) >= 0;
      return entraNoFiltro(c, mapa[c.jid] || [], st.filtro);
    });
  }
  function ticks(status, pendente) {
    if (pendente || status === 1) return '<span class="wa-tick" title="Enviando" role="img" aria-label="Enviando">' + ico('relogio') + '</span>';
    if (status === 0) return '<span class="wa-tick falhou" title="Não foi enviada" role="img" aria-label="Não foi enviada">' + ico('alerta') + '</span>';
    if (status === 2) return '<span class="wa-tick" title="Enviada" role="img" aria-label="Enviada">' + ico('check1') + '</span>';
    if (status === 3) return '<span class="wa-tick" title="Entregue" role="img" aria-label="Entregue">' + ico('check2') + '</span>';
    if (status === 4 || status === 5) return '<span class="wa-tick lida" title="' + (status === 5 ? 'Ouvida' : 'Lida') + '" role="img" aria-label="' + (status === 5 ? 'Ouvida' : 'Lida') + '">' + ico('check2') + '</span>';
    return '';
  }
  function previaChat(c) {
    var p = presencaDe(c.jid);
    if (p && (p.estado === 'digitando' || p.estado === 'gravando')) return '<span class="wa-digitando">' + esc(digitandoTxt(c, p)) + '</span>';
    var u = c.ultima || {}, txt = String(c.ultima_txt || ''), rot = ROTULO[u.midia_tipo], quem = '';
    if (u.de_mim) quem = ticks(u.status);
    else if (c.grupo && u.autor_nome) quem = '<span class="wa-prev-autor">' + esc(u.autor_nome) + ':</span> ';
    var m = PREFIXO.exec(txt), limpo = semPrefixo(txt);
    var icone = rot ? ico(rot[0], 'mini') : m ? ico({ Contato: 'contato', 'Localização': 'local', Enquete: 'enquete', Foto: 'foto', 'Vídeo': 'video', 'Áudio': 'mic', Figurinha: 'figurinha', Documento: 'doc' }[m[1]], 'mini') : '';
    if (!limpo && (rot || m)) limpo = rot ? rot[1] : m[1];
    if (txt === '[Mensagem apagada]') { icone = ico('proibido', 'mini'); limpo = 'Mensagem apagada'; }
    return quem + icone + esc(limpo);
  }
  function htmlItem(c, mapa) {
    var tag = etiqueta(c, mapa[c.jid] || []), marcada = !!st.marcadas[c.jid], nl = c.nao_lidas || c.marcada_nao_lida;
    var nome = nomeChat(c);
    return '<div class="wa-item-wrap' + (c.jid === st.jid ? ' sel' : '') + (marcada ? ' marcada' : '') + '">' +
      '<button class="wa-item" type="button" data-jid="' + esc(c.jid) + '"' + (st.selecionando ? ' aria-pressed="' + marcada + '"' : '') + (c.jid === st.jid ? ' aria-current="true"' : '') + '>' +
        (st.selecionando ? '<span class="wa-marca" aria-hidden="true">' + (marcada ? '☑' : '☐') + '</span>' : '') +
        avatar(c.jid, c.nome, c.grupo) +
        '<span class="wa-item-txt">' +
          '<span class="wa-item-top"><strong>' + esc(nome) + '</strong><span class="small' + (c.nao_lidas ? ' nl' : '') + '">' + hora(c.ultima_ts) + '</span></span>' +
          '<span class="wa-item-bot"><span class="small wa-prev">' + previaChat(c) + '</span><span class="wa-icones">' +
            (silenciada(c) ? '<span title="Silenciada" role="img" aria-label="Silenciada">' + ico('mudo', 'mini') + '</span>' : '') +
            (c.fixada ? '<span title="Fixada" role="img" aria-label="Fixada">' + ico('pino', 'mini') + '</span>' : '') +
            (c.nao_lidas ? '<b class="wa-badge' + (silenciada(c) ? ' mudo' : '') + '" aria-label="' + c.nao_lidas + ' não lidas">' + c.nao_lidas + '</b>' : nl ? '<b class="wa-badge ponto" aria-label="Marcada como não lida"></b>' : '') +
          '</span></span>' +
          (tag ? '<span class="wa-tag">' + esc(tag) + '</span>' : '') +
        '</span>' +
      '</button>' +
      (st.selecionando ? '' : '<button class="wa-item-menu" type="button" data-chat-menu="' + esc(c.jid) + '" aria-haspopup="menu" aria-label="Opções da conversa com ' + esc(nome) + '">' + ico('seta') + '</button>') +
    '</div>';
  }
  function desenharLista() {
    var mapa = placasPorChat(), lista = listaVisivel(mapa), itens;
    desenharFiltros(mapa); desenharAcoes(lista);
    itens = lista.map(function (c) { return { k: 'c' + c.jid, h: htmlItem(c, mapa) }; });
    if (!lista.length) itens.push({ k: 'vazio', h: '<p class="hint wa-vazio">' + (st.busca.trim() ? 'Nenhuma conversa com “' + esc(st.busca.trim()) + '”.' : st.chats.length ? 'Nenhuma conversa neste filtro.' : 'As conversas aparecem aqui depois de conectar o WhatsApp.') + '</p>' });
    if (st.busca.trim().length >= 2) {
      itens.push({ k: 'achadas-tit', h: '<h3 class="wa-sec-tit">Mensagens</h3>' });
      if (st.buscando) itens.push({ k: 'achadas-carr', h: '<p class="hint wa-vazio">Procurando…</p>' });
      else if (!st.achadas.length) itens.push({ k: 'achadas-vazio', h: '<p class="hint wa-vazio">Nenhuma mensagem encontrada.</p>' });
      st.achadas.forEach(function (r) {
        itens.push({ k: 's' + r.jid + '|' + r.id, h: '<button class="wa-achada" type="button" data-achada-jid="' + esc(r.jid) + '" data-achada-id="' + esc(r.id) + '"><span class="wa-item-top"><strong>' + esc(r.nome || (chatPorJid(r.jid) && nomeChat(chatPorJid(r.jid))) || 'Conversa') + '</strong><span class="small">' + hora(r.ts) + '</span></span><span class="small wa-prev">' + (r.de_mim ? 'Você: ' : '') + marcarTermo(semPrefixo(r.texto), st.busca.trim()) + '</span></button>' });
      });
    }
    st.nosLista = reconciliar($('wa-list'), itens, st.nosLista);
  }
  function marcarTermo(texto, termo) {
    var sem = function (s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
    var i = sem(texto).indexOf(sem(termo));
    if (i < 0 || !termo) return esc(texto);
    var ini = Math.max(0, i - 30), pre = (ini ? '…' : '') + texto.slice(ini, i);
    return esc(pre) + '<mark>' + esc(texto.slice(i, i + termo.length)) + '</mark>' + esc(texto.slice(i + termo.length));
  }
  var buscaTimer = 0;
  function buscarMensagens() {
    clearTimeout(buscaTimer);
    var q = st.busca.trim();
    if (q.length < 2) { st.achadas = []; st.buscando = false; return; }
    st.buscando = true;
    buscaTimer = setTimeout(function () {
      get('/api/busca?q=' + enc(q)).then(function (l) { if (st.busca.trim() === q) { st.achadas = Array.isArray(l) ? l : []; st.buscando = false; desenharLista(); } })
        .catch(function () { st.achadas = []; st.buscando = false; desenharLista(); });
    }, 300);
  }

  /* Cabeçalho da conversa */
  function subtitulo(c) {
    var p = presencaDe(c.jid);
    if (p && (p.estado === 'digitando' || p.estado === 'gravando')) return { t: digitandoTxt(c, p), vivo: true };
    if (!c.grupo && p && p.estado === 'online') return { t: 'online', vivo: true };
    if (!c.grupo && p && p.visto_ts) return { t: 'visto por último ' + vistoTxt(p.visto_ts) };
    if (c.grupo) {
      var g = st.grupos[c.jid];
      if (!g || !g.participantes) return { t: 'Grupo · clique para ver os participantes' };
      var nomes = g.participantes.map(function (x) { return x.nome || x.telefone; }).filter(Boolean);
      return { t: g.participantes.length + ' participantes: ' + nomes.slice(0, 6).join(', ') + (nomes.length > 6 ? '…' : '') };
    }
    return { t: c.nome && c.nome !== c.telefone ? c.telefone || '' : '' };
  }
  function linkLigar(c) { return /^whatsapp:\/\/send\?phone=\d{8,15}$/.test(c.link_whatsapp || '') ? c.link_whatsapp : ''; }
  function desenharCabeca(c) {
    $('wa-av-head').innerHTML = avatar(c.jid, c.nome, c.grupo, 'grande');
    $('wa-nome').textContent = nomeChat(c);
    var s = subtitulo(c); $('wa-sub').textContent = s.t; $('wa-sub').classList.toggle('vivo', !!s.vivo);
    var lig = $('wa-ligar'), link = linkLigar(c);
    if (link) { lig.href = link; lig.removeAttribute('aria-disabled'); lig.title = 'Abre o WhatsApp oficial deste computador para ligar. A ligação acontece lá, não no PlacaCheco.'; }
    else { lig.removeAttribute('href'); lig.setAttribute('aria-disabled', 'true'); lig.setAttribute('role', 'button'); lig.tabIndex = 0; lig.title = c.grupo ? 'Ligação em grupo: faça pelo celular.' : 'Sem telefone conhecido para ligar.'; }
    lig.setAttribute('aria-label', 'Ligar para ' + nomeChat(c) + ' (abre o WhatsApp oficial do computador)');
    var ligadas = placasPorChat()[c.jid] || [];
    $('wa-linked').innerHTML = ligadas.map(function (r) { return '<span class="wa-chip"><button class="plate" type="button" data-editar-id="' + esc(r.id) + '" title="Abrir o pedido desta placa">' + CP.placaHtml(r.placa) + '</button> ' + esc(CP.nomeColuna(r.coluna)) + '</span>'; }).join('');
  }

  /* Mensagens */
  function tamanhoMidia(a, maxL, maxA) {
    var l = (a && a.largura) || 0, h = (a && a.altura) || 0;
    if (!l || !h) return { l: maxL, h: Math.round(maxL * 0.75) };
    var f = Math.min(maxL / l, maxA / h, 1);
    return { l: Math.max(120, Math.round(l * f)), h: Math.max(90, Math.round(h * f)) };
  }
  function barrasOnda(m) {
    var o = (m.arquivo && m.arquivo.onda) || [], n = 36, out = [], seed = matiz(m.id);
    for (var i = 0; i < n; i++) {
      var v = o.length ? o[Math.floor(i * o.length / n)] : 25 + ((seed * (i + 7) * 13) % 60);
      out.push('<i style="height:' + Math.max(12, Math.min(100, Number(v) || 0)) + '%"></i>');
    }
    return out.join('');
  }
  function soEmoji(t) {
    if (!t || t.length > 24) return false;
    if (!/^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|\s)+$/u.test(t)) return false;
    return (t.match(/\p{Extended_Pictographic}/gu) || []).length <= 3;
  }
  function htmlCitada(q, c) {
    var autor = q.de_mim ? 'Você' : q.autor_nome || (c && !c.grupo ? nomeChat(c) : 'Contato');
    var rot = ROTULO[q.midia_tipo], txt = semPrefixo(q.texto) || (rot ? rot[1] : '');
    return '<button class="wa-cita" type="button" data-ir="' + esc(q.id) + '" style="--h:' + matiz(q.de_mim ? 'eu' : autor) + '" title="Ir para a mensagem respondida"><b>' + esc(autor) + '</b><span>' + (rot ? ico(rot[0], 'mini') : '') + esc(txt) + '</span></button>';
  }
  function htmlMidia(m) {
    var a = m.arquivo || {}, u = esc(urlMidia(m)), t = m.midia_tipo, mini = b64ok(a.miniatura) ? 'data:image/jpeg;base64,' + a.miniatura : '';
    if (t === 'imagem') {
      var d = tamanhoMidia(a, 280, 320);
      return '<button class="wa-foto" type="button" data-ver="' + esc(m.id) + '" aria-label="Ver foto em tela cheia" style="width:' + d.l + 'px;aspect-ratio:' + d.l + '/' + d.h + (mini ? ';background-image:url(' + mini + ')' : '') + '"><img src="' + u + '" loading="lazy" alt="Foto"></button>';
    }
    if (t === 'video') {
      var v = tamanhoMidia(a, 280, 320);
      return '<button class="wa-foto wa-video" type="button" data-ver="' + esc(m.id) + '" aria-label="Assistir vídeo' + (a.segundos ? ' de ' + duracao(a.segundos) : '') + '" style="width:' + v.l + 'px;aspect-ratio:' + v.l + '/' + v.h + '">' +
        (mini ? '<img src="' + mini + '" alt="">' : '<video preload="metadata" muted src="' + u + '#t=0.1"></video>') +
        '<span class="wa-play-grande">' + ico('play') + '</span>' + (a.segundos ? '<span class="wa-dur-v">' + ico('video', 'mini') + duracao(a.segundos) + '</span>' : '') + '</button>';
    }
    if (t === 'figurinha') return '<img class="wa-fig" src="' + u + '" loading="lazy" alt="Figurinha">';
    if (t === 'audio') {
      return '<div class="wa-voz' + (a.voz ? ' voz' : '') + '" data-voz="' + esc(m.id) + '">' +
        (m.de_mim || !a.voz ? '' : avatar(m.autor || st.jid, m.autor_nome || (chatAtual() || {}).nome, false, 'mini')) +
        '<button class="wa-play" type="button" aria-label="Tocar áudio">' + ico('play') + '</button>' +
        '<span class="wa-onda" role="slider" tabindex="-1" aria-label="Posição do áudio" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' + barrasOnda(m) + '</span>' +
        '<span class="wa-voz-info"><span class="wa-dur" data-total="' + (Number(a.segundos) || 0) + '">' + duracao(a.segundos) + '</span>' +
        '<button class="wa-vel" type="button" aria-label="Velocidade do áudio">1×</button></span>' +
        '<audio preload="none" src="' + u + '"></audio></div>' + (a.voz ? '' : '<span class="small wa-arq-nome">' + esc(a.nome || 'Áudio') + '</span>');
    }
    var nome = a.nome || semPrefixo(m.texto) || 'documento', ext = (/\.([a-z0-9]{1,5})$/i.exec(nome) || [, 'arq'])[1].toUpperCase();
    return '<a class="wa-doc" href="' + u + '&amp;baixar=1" download="' + esc(nome) + '" title="Baixar ' + esc(nome) + '"><span class="wa-doc-ico">' + ico('doc') + '<b>' + esc(ext) + '</b></span><span class="wa-doc-txt"><strong>' + esc(nome) + '</strong><span class="small">' + (a.tamanho ? tamanhoTxt(a.tamanho) + ' · ' : '') + esc(ext) + '</span></span>' + ico('baixar') + '</a>';
  }
  function htmlExtras(m) {
    var h = '';
    if (m.local) {
      var lat = Number(m.local.latitude), lon = Number(m.local.longitude);
      h += '<a class="wa-local" href="https://www.google.com/maps?q=' + lat + ',' + lon + '" target="_blank" rel="noopener noreferrer"><span class="wa-local-mapa">' + ico('local') + '</span><span class="wa-local-txt"><strong>' + esc(m.local.nome || (m.local.ao_vivo ? 'Localização em tempo real' : 'Localização')) + '</strong>' +
        (m.local.endereco ? '<span class="small">' + esc(m.local.endereco) + '</span>' : '') + '<span class="small">' + lat.toFixed(5) + ', ' + lon.toFixed(5) + ' · Abrir no mapa</span>' + (m.local.ao_vivo ? '<span class="small">Em tempo real: acompanhe no celular.</span>' : '') + '</span></a>';
    }
    (m.contatos || []).forEach(function (k) {
      var tel = (k.telefones || [])[0] || '';
      h += '<div class="wa-contato">' + avatar('k' + k.nome, k.nome, false, 'mini') + '<span class="wa-contato-txt"><strong>' + esc(k.nome || 'Contato') + '</strong><span class="small">' + esc((k.telefones || []).join(' · ')) + '</span></span>' +
        (tel ? '<button class="btn" type="button" data-conversar="' + esc(tel) + '">Conversar</button>' : '') + '</div>';
    });
    if (m.enquete) {
      h += '<div class="wa-enquete"><strong>' + ico('enquete', 'mini') + esc(m.enquete.pergunta) + '</strong><span class="small">' + (m.enquete.multipla ? 'Pode escolher várias opções' : 'Escolha uma opção') + '</span><ul>' +
        (m.enquete.opcoes || []).map(function (o) { return '<li><i aria-hidden="true"></i>' + esc(o) + '</li>'; }).join('') + '</ul><span class="small">Os votos aparecem no celular.</span></div>';
    }
    return h;
  }
  function htmlReacoes(m) {
    if (!m.reacoes || !m.reacoes.length) return '';
    var cont = {}, ordem = [];
    m.reacoes.forEach(function (r) { if (!cont[r.emoji]) { cont[r.emoji] = 0; ordem.push(r.emoji); } cont[r.emoji]++; });
    var desc = m.reacoes.map(function (r) { return r.emoji + ' ' + (r.de_mim ? 'você' : r.nome || 'contato'); }).join(', ');
    return '<button class="wa-reacoes" type="button" data-reacoes="' + esc(m.id) + '" aria-label="Reações: ' + esc(desc) + '" title="' + esc(desc) + '">' + ordem.map(function (e) { return esc(e); }).join('') + (m.reacoes.length > 1 ? '<b>' + m.reacoes.length + '</b>' : '') + '</button>';
  }
  function htmlMensagem(m, prev, c) {
    var eu = !!m.de_mim, grupo = c && c.grupo;
    var seguida = !!(prev && !!prev.de_mim === eu && (prev.autor || '') === (m.autor || '') && m.ts - prev.ts < 600);
    var texto = semPrefixo(m.texto), corpo = '', meta, editada = m.editada || / \(editada\)$/.test(m.texto || '');
    var temMidia = m.midia_tipo && !m.apagada && !m.pendente;
    if (m.apagada) { corpo = '<span class="wa-apagada">' + ico('proibido', 'mini') + (eu ? 'Você apagou esta mensagem' : 'Mensagem apagada') + '</span>'; texto = ''; }
    else if (m.pendente && m.midia_tipo) corpo = '<span class="small wa-falha">' + ico('relogio', 'mini') + 'Recebendo arquivo…</span>';
    else if (temMidia) {
      corpo = htmlMidia(m);
      if (m.midia_tipo === 'audio' || m.midia_tipo === 'figurinha') texto = '';
      else if (m.midia_tipo === 'documento' && (!m.arquivo || !m.arquivo.nome || texto === m.arquivo.nome)) texto = '';
    }
    else if (PREFIXO.test(m.texto || '') && !m.local && !(m.contatos && m.contatos.length) && !m.enquete && /^\[(Foto|Vídeo|Áudio|Figurinha|Documento)\]/.test(m.texto)) corpo = '<span class="small wa-falha">Arquivo antigo: veja no celular.</span>';
    if (!m.apagada) { corpo += htmlExtras(m); if (m.local || (m.contatos && m.contatos.length) || m.enquete) texto = m.enquete || m.local ? '' : texto; }
    if (m.contatos && m.contatos.length) texto = '';
    var cls = 'wa-msg ' + (eu ? 'eu' : 'cli') + (m.pendente ? ' pendente' : '') + (m.apagada ? ' apagada' : '') +
      (m.midia_tipo === 'figurinha' && !m.apagada ? ' sem-balao' : '') + (temMidia && (m.midia_tipo === 'imagem' || m.midia_tipo === 'video') ? ' com-foto' : '') + (soEmoji(texto) && !corpo ? ' grande' : '');
    meta = '<span class="wa-meta">' + (editada && !m.apagada ? '<span class="wa-editada">editada</span>' : '') + '<time datetime="' + new Date(m.ts * 1000).toISOString() + '">' + hm(m.ts) + '</time>' + (eu ? ticks(m.status, m.pendente) : '') + '</span>';
    var autor = grupo && !eu && !seguida ? '<span class="wa-autor" style="--h:' + matiz(m.autor || m.autor_nome) + '">' + esc(m.autor_nome || foneDeJid(m.autor) || 'Participante') + '</span>' : '';
    var acoes = m.pendente ? '' : '<span class="wa-msg-acoes">' +
      (m.apagada ? '' : '<button class="wa-acao" type="button" data-reagir="' + esc(m.id) + '" aria-label="Reagir à mensagem" title="Reagir">' + ico('emoji') + '</button>') +
      '<button class="wa-acao" type="button" data-menu="' + esc(m.id) + '" aria-haspopup="menu" aria-label="Opções da mensagem" title="Opções">' + ico('seta') + '</button></span>';
    return '<div class="wa-linha ' + (eu ? 'eu' : 'cli') + (seguida ? ' seguida' : '') + (m.reacoes && m.reacoes.length ? ' com-reacao' : '') + '" data-id="' + esc(m.id) + '">' +
      '<div class="' + cls + '">' + autor +
        (m.encaminhada && !m.apagada ? '<span class="wa-enc">' + ico('encaminhar', 'mini') + 'Encaminhada</span>' : '') +
        (m.citada && !m.apagada ? htmlCitada(m.citada, c) : '') + corpo +
        (texto ? '<span class="wa-txt">' + destacar(texto) + '</span>' : '') + meta + htmlReacoes(m) +
      '</div>' + acoes + '</div>';
  }
  function itensConversa(c) {
    var out = [{ k: 'topo', h: '<div class="wa-antigas"><button class="link" type="button" data-antigas="1">Buscar mensagens mais antigas no celular</button>' + (st.avisoAntigas ? '<span class="small">' + esc(st.avisoAntigas) + '</span>' : '') + '</div>' }];
    var dia = '', prev = null;
    st.msgs.forEach(function (m) {
      var d = diaDe(m.ts);
      if (d !== dia) { dia = d; prev = null; out.push({ k: 'd' + d, h: '<div class="wa-dia" role="separator"><span>' + esc(nomeDia(m.ts)) + '</span></div>' }); }
      if (st.divisor && st.divisor.id === m.id) { prev = null; out.push({ k: 'naolidas', h: '<div class="wa-dia wa-nl" role="separator"><span>' + st.divisor.n + (st.divisor.n === 1 ? ' mensagem não lida' : ' mensagens não lidas') + '</span></div>' }); }
      out.push({ k: 'm' + m.id, h: htmlMensagem(m, prev, c) }); prev = m;
    });
    return out;
  }
  function calcularDivisor() {
    var d = st.divisor; if (!d || d.id || !st.msgs.length) return;
    var n = d.n;
    for (var i = st.msgs.length - 1; i >= 0; i--) if (!st.msgs[i].de_mim && --n <= 0) { d.id = st.msgs[i].id; return; }
    d.id = st.msgs[0].id;
  }
  function desenharConversa() {
    var c = chatAtual(); if (!c) return;
    desenharCabeca(c);
    var box = $('wa-msgs'), noFim = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    if (st.jidPintado !== c.jid) { box.innerHTML = ''; st.nosMsgs = {}; st.jidPintado = c.jid; noFim = true; }
    if (!st.msgs.length) {
      box.innerHTML = '<p class="hint wa-vazio">' + (st.carregando ? 'Carregando mensagens…' : 'Nenhuma mensagem nesta conversa ainda. Escreva abaixo para começar.') + '</p>';
      st.nosMsgs = {}; return;
    }
    calcularDivisor();
    var ancora = null, antes = 0;
    if (!noFim) for (var el = box.firstElementChild; el; el = el.nextElementSibling) if (el.offsetTop + el.offsetHeight > box.scrollTop) { ancora = el; antes = el.offsetTop; break; }
    st.nosMsgs = reconciliar(box, itensConversa(c), st.nosMsgs);
    if (noFim) box.scrollTop = box.scrollHeight;
    else if (ancora && ancora.isConnected) box.scrollTop += ancora.offsetTop - antes;
    atualizarDescer();
    if (st.irPara && msgPorId(st.irPara)) { var alvo = st.irPara; st.irPara = null; irParaMsg(alvo); }
  }
  function atualizarDescer() { var b = $('wa-msgs'); $('wa-descer').hidden = b.scrollHeight - b.scrollTop - b.clientHeight < 200; }
  function irParaMsg(id) {
    var el = $('wa-msgs').querySelector('[data-id="' + CSS.escape(id) + '"]');
    if (!el) { CP.toast('Essa mensagem é antiga e não está neste computador. Use “Buscar mensagens mais antigas”.'); return; }
    var box = $('wa-msgs'); // rola só a lista de mensagens, não a página
    box.scrollTo({ top: Math.max(0, el.offsetTop - box.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2), behavior: 'smooth' });
    el.classList.remove('piscar'); void el.offsetWidth; el.classList.add('piscar');
    setTimeout(function () { el.classList.remove('piscar'); }, 1800);
  }

  /* Carregar dados */
  function carregarChats() {
    return get('/api/chats').then(function (l) {
      // Conversa aberta pelo cartão ou pelo número que ainda não tem mensagens fica na lista até chegar a primeira.
      Object.keys(st.extras).forEach(function (j) { if (l.some(function (c) { return c.jid === j; })) delete st.extras[j]; else l = l.concat(st.extras[j]); });
      st.chats = l; desenharLista(); desenharStatus(); if (st.jid) desenharCabeca(chatAtual() || { jid: st.jid });
      document.dispatchEvent(new Event('chats-mudou'));
    });
  }
  function carregarMsgs() {
    if (!st.jid) return Promise.resolve();
    var jid = st.jid;
    return get('/api/mensagens?jid=' + enc(jid)).then(function (l) { if (st.jid === jid) { st.carregando = false; st.msgs = Array.isArray(l) ? l : []; desenharConversa(); } })
      .catch(function (x) { if (st.jid === jid) { st.carregando = false; desenharConversa(); } throw x; });
  }
  function carregarGrupo(jid, forcar) {
    if (st.grupos[jid] && !forcar) return Promise.resolve(st.grupos[jid]);
    return get('/api/grupo?jid=' + enc(jid)).then(function (g) { st.grupos[jid] = g; if (st.jid === jid) desenharCabeca(chatAtual()); return g; });
  }
  function abrir(jid, irPara) {
    if (st.gravacao) descartarGravacao();
    tirarAnexos(); limparCitaEdicao(); fecharPainelLado();
    var c = chatPorJid(jid);
    st.jid = jid; st.msgs = []; st.avisoAntigas = ''; st.carregando = true; st.irPara = irPara || null; $('wa-erro').hidden = true;
    st.divisor = c && c.nao_lidas ? { n: c.nao_lidas, id: null } : null;
    $('wa-texto').value = rascunhos[jid] || ''; ajustarAltura(); atualizarBotaoEnviar();
    desenharLista(); desenharStatus(); desenharConversa(); ajustarAltura();
    carregarMsgs().catch(function () {});
    if (c && (c.nao_lidas || c.marcada_nao_lida) && visivel()) post('/api/lida', { jid: jid }).catch(function () {});
    if (conectado()) post('/api/presenca/assinar', { jid: jid }).catch(function () {});
    if (c && c.grupo) carregarGrupo(jid).catch(function () {});
    if (window.matchMedia('(min-width: 721px)').matches) $('wa-texto').focus({ preventScroll: true });
  }
  var rascunhos = {};

  /* Anexos: só saem quando você clica em Enviar */
  function tipoAnexo(f) {
    if (/^image\/(jpeg|png|webp)$/.test(f.type)) return 'imagem';
    if (/^video\//.test(f.type)) return 'video';
    if (/^audio\/(ogg|mpeg|mp4|aac|amr|webm)/.test(f.type)) return 'audio';
    return 'doc';
  }
  function tirarAnexos() {
    st.anexos.forEach(function (a) { if (a.url) URL.revokeObjectURL(a.url); });
    st.anexos = []; st.anexoSel = 0; st.comoDoc = false;
    $('wa-anexo').hidden = true; $('wa-anexo').innerHTML = ''; $('wa-arquivo').value = '';
    $('wa-texto').placeholder = 'Escreva uma mensagem'; atualizarBotaoEnviar();
  }
  function erro(t) { $('wa-erro').textContent = t; $('wa-erro').hidden = !t; }
  function adicionarAnexos(lista) {
    if (!st.jid || !lista || !lista.length) return;
    if (st.editando) limparCitaEdicao();
    erro('');
    var grandes = 0;
    Array.prototype.forEach.call(lista, function (f) {
      if (f.size > LIMITE_ANEXO) { grandes++; return; }
      if (st.anexos.length >= MAX_ANEXOS) return;
      var t = tipoAnexo(f);
      st.anexos.push({ arquivo: f, tipo: t, url: t === 'imagem' || t === 'video' || t === 'audio' ? URL.createObjectURL(f) : '', legenda: '' });
    });
    if (grandes) erro(grandes === 1 ? 'Um arquivo passa de 50 MB e não pode ser enviado por aqui.' : grandes + ' arquivos passam de 50 MB e não podem ser enviados por aqui.');
    if (!st.anexos.length) return;
    if (st.anexos.length === 1 || $('wa-anexo').hidden) { st.anexoSel = 0; $('wa-texto').value = st.anexos[0].legenda; }
    desenharAnexos(); $('wa-texto').focus();
  }
  function salvarLegenda() { var a = st.anexos[st.anexoSel]; if (a) a.legenda = $('wa-texto').value; }
  function desenharAnexos() {
    var box = $('wa-anexo'), a = st.anexos[st.anexoSel], c = chatAtual();
    if (!a) { tirarAnexos(); return; }
    var nome = a.arquivo.name || (a.tipo === 'imagem' ? 'Imagem colada' : 'Arquivo');
    var palco = a.tipo === 'imagem' ? '<img src="' + a.url + '" alt="Prévia: ' + esc(nome) + '">'
      : a.tipo === 'video' ? '<video src="' + a.url + '" controls aria-label="Prévia do vídeo ' + esc(nome) + '"></video>'
      : a.tipo === 'audio' ? '<div class="wa-anexo-doc">' + ico('mic') + '<strong>' + esc(nome) + '</strong><audio src="' + a.url + '" controls></audio></div>'
      : '<div class="wa-anexo-doc">' + ico('doc') + '<strong>' + esc(nome) + '</strong><span class="small">' + tamanhoTxt(a.arquivo.size) + '</span></div>';
    var temFoto = st.anexos.some(function (x) { return x.tipo === 'imagem' || x.tipo === 'video'; });
    var avisos = [];
    if (a.tipo === 'video' && a.arquivo.type !== 'video/mp4') avisos.push('Este vídeo não é MP4, então vai como documento (a pessoa baixa para assistir).');
    if (a.tipo === 'audio') avisos.push('Áudio vai sem legenda.');
    box.innerHTML = '<div class="wa-anexo-topo"><button class="icon-btn" type="button" data-anexo="fechar" aria-label="Cancelar envio dos anexos">' + ico('fechar') + '</button>' +
        '<strong>' + (st.anexos.length === 1 ? 'Enviar 1 arquivo' : 'Enviar ' + st.anexos.length + ' arquivos') + ' para ' + esc(nomeChat(c)) + '</strong><span class="small">' + esc(nome) + ' · ' + tamanhoTxt(a.arquivo.size) + '</span></div>' +
      '<div class="wa-anexo-palco">' + palco + '</div>' +
      (avisos.length ? '<p class="small wa-anexo-aviso">' + esc(avisos.join(' ')) + '</p>' : '') +
      (temFoto ? '<label class="check wa-anexo-doc-op"><input type="checkbox" id="wa-comodoc"' + (st.comoDoc ? ' checked' : '') + '> Enviar fotos e vídeos como documento (qualidade original)</label>' : '') +
      '<div class="wa-anexo-tiras" role="list">' + st.anexos.map(function (x, i) {
        var n = x.arquivo.name || 'Arquivo ' + (i + 1);
        return '<span class="wa-tira' + (i === st.anexoSel ? ' sel' : '') + '" role="listitem"><button type="button" data-anexo-sel="' + i + '" aria-label="Ver ' + esc(n) + '"' + (i === st.anexoSel ? ' aria-current="true"' : '') + '>' +
          (x.tipo === 'imagem' ? '<img src="' + x.url + '" alt="">' : ico(x.tipo === 'video' ? 'video' : x.tipo === 'audio' ? 'mic' : 'doc')) + '</button>' +
          '<button class="wa-tira-x" type="button" data-anexo-tirar="' + i + '" aria-label="Tirar ' + esc(n) + '">' + ico('fechar') + '</button></span>';
      }).join('') + (st.anexos.length < MAX_ANEXOS ? '<button class="wa-tira-mais" type="button" data-anexo="mais" aria-label="Adicionar mais arquivos">' + ico('mais2') + '</button>' : '') + '</div>';
    box.hidden = false;
    $('wa-texto').placeholder = a.tipo === 'audio' ? 'Áudio vai sem legenda' : 'Legenda (opcional)';
    atualizarBotaoEnviar();
  }
  function metaVideo(arquivo) {
    if (arquivo.type !== 'video/mp4') return Promise.resolve({});
    return new Promise(function (ok) {
      var v = document.createElement('video'), url = URL.createObjectURL(arquivo), feito = false;
      function fim(r) { if (feito) return; feito = true; URL.revokeObjectURL(url); ok(r); }
      setTimeout(function () { fim({}); }, 6000);
      v.muted = true; v.preload = 'metadata'; v.src = url;
      v.addEventListener('loadedmetadata', function () { v.currentTime = Math.min(1, (v.duration || 0) / 2); });
      v.addEventListener('seeked', function () {
        var r = { largura: v.videoWidth, altura: v.videoHeight, segundos: Math.round(v.duration || 0) };
        try {
          var lado = 120, cv = document.createElement('canvas'), f = lado / Math.max(v.videoWidth, v.videoHeight, 1);
          cv.width = Math.round(v.videoWidth * f); cv.height = Math.round(v.videoHeight * f);
          cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
          var b = cv.toDataURL('image/jpeg', 0.6).split(',')[1];
          if (b && enc(b).length <= 8000) r.miniatura = b;
        } catch (e) {}
        fim(r);
      });
      v.addEventListener('error', function () { fim({}); });
    });
  }
  function enviarArquivo(jid, blob, op) {
    var q = ['jid=' + enc(jid), 'nome=' + enc(op.nome || 'arquivo')];
    ['legenda', 'citar', 'segundos', 'largura', 'altura', 'onda', 'miniatura'].forEach(function (k) { if (op[k]) q.push(k + '=' + enc(op[k])); });
    if (op.voz) q.push('voz=1');
    if (op.comoDocumento) q.push('comoDocumento=1');
    return fetch('/api/enviar-midia?' + q.join('&'), { method: 'POST', headers: { 'Content-Type': op.tipo || blob.type || 'application/octet-stream' }, body: blob }).then(resposta);
  }
  function enviarAnexos() {
    salvarLegenda();
    var lista = st.anexos.slice(), jid = st.jid, citar = st.citando && st.citando.id, comoDoc = st.comoDoc, feitos = 0;
    var longa = lista.filter(function (a) { return a.legenda.trim().length > 1024; })[0];
    if (longa) { erro('A legenda pode ter até 1024 letras.'); return; }
    st.enviando = true; atualizarBotaoEnviar(); erro('');
    var cadeia = Promise.resolve();
    lista.forEach(function (a, i) {
      cadeia = cadeia.then(function () {
        $('wa-erro').hidden = true;
        return (a.tipo === 'video' && !comoDoc ? metaVideo(a.arquivo) : Promise.resolve({})).then(function (meta) {
          return enviarArquivo(jid, a.arquivo, { nome: a.arquivo.name || 'imagem.png', legenda: a.tipo === 'audio' ? '' : a.legenda.trim(), citar: i === 0 ? citar : '', comoDocumento: comoDoc && (a.tipo === 'imagem' || a.tipo === 'video'), largura: meta.largura, altura: meta.altura, segundos: meta.segundos, miniatura: meta.miniatura });
        }).then(function () { feitos++; });
      });
    });
    cadeia.then(function () {
      if (st.jid === jid) { tirarAnexos(); limparCitaEdicao(); $('wa-texto').value = ''; ajustarAltura(); var b = $('wa-msgs'); b.scrollTop = b.scrollHeight; }
    }).catch(function (x) {
      st.anexos.splice(0, feitos); st.anexoSel = 0;
      if (st.jid === jid) { $('wa-texto').value = st.anexos[0] ? st.anexos[0].legenda : ''; desenharAnexos(); }
      erro((feitos ? feitos + ' de ' + lista.length + ' enviados. ' : '') + erroDe(x, 'O arquivo não foi enviado. Confira a conexão e tente de novo.'));
    }).then(function () { st.enviando = false; atualizarBotaoEnviar(); $('wa-texto').focus(); });
  }

  /* Responder e editar */
  function limparCitaEdicao() {
    var editava = !!st.editando;
    st.citando = null; st.editando = null; $('wa-cita').hidden = true; $('wa-cita').innerHTML = '';
    if (editava) { $('wa-texto').value = rascunhos[st.jid] || ''; ajustarAltura(); }
    atualizarBotaoEnviar();
  }
  function responder(m) {
    st.editando = null; st.citando = m;
    var c = chatAtual(), autor = m.de_mim ? 'Você' : m.autor_nome || nomeChat(c), rot = ROTULO[m.midia_tipo];
    $('wa-cita').innerHTML = '<div class="wa-cita fixa" style="--h:' + matiz(m.de_mim ? 'eu' : autor) + '"><b>Respondendo a ' + esc(autor) + '</b><span>' + (rot ? ico(rot[0], 'mini') : '') + esc(semPrefixo(m.texto) || (rot ? rot[1] : '')) + '</span></div><button class="icon-btn" type="button" data-cita="fechar" aria-label="Cancelar resposta">' + ico('fechar') + '</button>';
    $('wa-cita').hidden = false; $('wa-texto').focus(); atualizarBotaoEnviar();
  }
  function editar(m) {
    rascunhos[st.jid] = $('wa-texto').value;
    st.citando = null; st.editando = m;
    $('wa-cita').innerHTML = '<div class="wa-cita fixa"><b>' + ico('editar', 'mini') + 'Editando mensagem</b><span>' + esc(semPrefixo(m.texto)) + '</span></div><button class="icon-btn" type="button" data-cita="fechar" aria-label="Cancelar edição">' + ico('fechar') + '</button>';
    $('wa-cita').hidden = false;
    var t = $('wa-texto'); t.value = semPrefixo(m.texto); ajustarAltura(); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
    atualizarBotaoEnviar();
  }
  function podeEditar(m) { return m.de_mim && !m.midia_tipo && !m.apagada && !m.pendente && !m.local && !m.enquete && !(m.contatos && m.contatos.length) && Date.now() / 1000 - m.ts < EDITAR_ATE; }

  /* Enviar */
  function ajustarAltura() { var t = $('wa-texto'); t.style.height = ''; if (t.scrollHeight > t.clientHeight + 2) t.style.height = Math.min(t.scrollHeight + 2, 160) + 'px'; }
  function atualizarBotaoEnviar() {
    var tem = $('wa-texto').value.trim() || st.anexos.length || st.editando;
    $('wa-enviar').hidden = !tem; $('wa-mic').hidden = !!tem;
    $('wa-enviar').disabled = st.enviando; $('wa-mic').disabled = st.enviando;
    $('wa-enviar').setAttribute('aria-label', st.editando ? 'Salvar edição' : 'Enviar');
  }
  function enviar() {
    if (st.enviando || !st.jid) return;
    if (st.anexos.length) { enviarAnexos(); return; }
    var t = $('wa-texto'), texto = t.value.trim(), jid = st.jid;
    if (st.editando) {
      var m = st.editando;
      if (!texto) { erro('A mensagem editada não pode ficar vazia. Para tirar, use “Apagar”.'); return; }
      if (texto === semPrefixo(m.texto)) { limparCitaEdicao(); return; }
      st.enviando = true; atualizarBotaoEnviar(); erro('');
      post('/api/mensagem/editar', { jid: jid, id: m.id, texto: texto }).then(function () { limparCitaEdicao(); carregarMsgs().catch(function () {}); })
        .catch(function (x) { erro(erroDe(x, 'Não consegui editar. Só dá para editar até 15 minutos depois de enviar.')); })
        .then(function () { st.enviando = false; atualizarBotaoEnviar(); t.focus(); });
      return;
    }
    if (!texto) return;
    st.enviando = true; atualizarBotaoEnviar(); erro('');
    var corpo = { jid: jid, texto: texto }; if (st.citando) corpo.citar = st.citando.id;
    pararDigitando();
    post('/api/enviar', corpo).then(function () {
      if (st.jid === jid) { t.value = ''; rascunhos[jid] = ''; ajustarAltura(); limparCitaEdicao(); var b = $('wa-msgs'); b.scrollTop = b.scrollHeight; }
    }).catch(function (x) {
      erro(erroDe(x, 'A mensagem não foi enviada. Confira a conexão e tente de novo.'));
    }).then(function () { st.enviando = false; atualizarBotaoEnviar(); t.focus(); });
  }
  var digitandoEm = 0, paraTimer = 0;
  function sinalDigitando() {
    if (!conectado() || !st.jid) return;
    if (Date.now() - digitandoEm > 8000) { digitandoEm = Date.now(); post('/api/presenca/digitando', { jid: st.jid, estado: 'digitando' }).catch(function () {}); }
    clearTimeout(paraTimer); paraTimer = setTimeout(pararDigitando, 5000);
  }
  function pararDigitando() {
    clearTimeout(paraTimer);
    if (!digitandoEm || !st.jid) return;
    digitandoEm = 0; post('/api/presenca/digitando', { jid: st.jid, estado: 'parou' }).catch(function () {});
  }

  /* Nota de voz */
  function iniciarGravacao() {
    if (!st.jid || st.gravacao) return;
    erro('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { erro('Este computador não permite gravar áudio por aqui. Grave pelo celular.'); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var tipos = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/ogg'].filter(function (t) { return MediaRecorder.isTypeSupported(t); });
      if (!tipos.length) { stream.getTracks().forEach(function (t) { t.stop(); }); erro('Este computador não grava no formato do WhatsApp. Grave pelo celular.'); return; }
      var rec = new MediaRecorder(stream, { mimeType: tipos[0] });
      var g = st.gravacao = { rec: rec, stream: stream, partes: [], inicio: Date.now(), tipo: tipos[0], jid: st.jid, estado: 'gravando', segundos: 0, depois: null };
      rec.ondataavailable = function (e) { if (e.data && e.data.size) g.partes.push(e.data); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        g.segundos = Math.max(1, Math.round((Date.now() - g.inicio) / 1000));
        g.blob = new Blob(g.partes, { type: g.tipo });
        if (g.depois) g.depois();
      };
      rec.start(250);
      g.timer = setInterval(function () {
        var s = (Date.now() - g.inicio) / 1000;
        var el = $('wa-grav-tempo'); if (el) el.textContent = duracao(s);
        if (s >= MAX_VOZ) pararGravacao();
        if (conectado() && Math.floor(s) % 8 === 0) post('/api/presenca/digitando', { jid: g.jid, estado: 'gravando' }).catch(function () {});
      }, 500);
      if (conectado()) post('/api/presenca/digitando', { jid: g.jid, estado: 'gravando' }).catch(function () {});
      desenharGravacao();
    }).catch(function (e) {
      var n = e && e.name;
      erro(n === 'NotAllowedError' || n === 'SecurityError' ? 'O microfone não foi liberado para o PlacaCheco. Permita o uso do microfone e tente de novo.' : n === 'NotFoundError' ? 'Não achei microfone neste computador. Ligue um e tente de novo.' : 'Não consegui usar o microfone. Feche outros programas que estejam usando ele e tente de novo.');
    });
  }
  function desenharGravacao() {
    var g = st.gravacao, box = $('wa-gravando');
    $('wa-form').hidden = !!g; box.hidden = !g;
    if (!g) { box.innerHTML = ''; return; }
    box.innerHTML = '<button class="icon-btn" type="button" data-grav="descartar" aria-label="Descartar gravação" title="Descartar">' + ico('lixo') + '</button>' +
      (g.estado === 'gravando'
        ? '<span class="wa-grav-viva"><i class="wa-rec" aria-hidden="true"></i>Gravando <span id="wa-grav-tempo">' + duracao((Date.now() - g.inicio) / 1000) + '</span></span><button class="btn" type="button" data-grav="parar">' + ico('parar') + 'Parar e ouvir</button>'
        : '<audio controls src="' + (g.url || (g.url = URL.createObjectURL(g.blob))) + '" aria-label="Ouvir a gravação antes de enviar"></audio><span class="small">' + duracao(g.segundos) + '</span>') +
      '<button class="wa-enviar" type="button" data-grav="enviar" aria-label="Enviar nota de voz" title="Enviar">' + ico('enviar') + '</button>';
    var foco = box.querySelector('[data-grav="' + (g.estado === 'gravando' ? 'parar' : 'enviar') + '"]'); if (foco) foco.focus();
  }
  function pararGravacao(depois) {
    var g = st.gravacao; if (!g) return;
    clearInterval(g.timer);
    if (g.estado === 'gravando') { g.estado = 'ouvindo'; g.depois = depois || desenharGravacao; g.rec.stop(); if (conectado()) post('/api/presenca/digitando', { jid: g.jid, estado: 'parou' }).catch(function () {}); }
    else if (depois) depois();
  }
  function descartarGravacao() {
    var g = st.gravacao; if (!g) return;
    g.depois = null; clearInterval(g.timer);
    if (g.rec.state !== 'inactive') g.rec.stop();
    g.stream.getTracks().forEach(function (t) { t.stop(); });
    if (g.url) URL.revokeObjectURL(g.url);
    if (conectado()) post('/api/presenca/digitando', { jid: g.jid, estado: 'parou' }).catch(function () {});
    st.gravacao = null; desenharGravacao(); atualizarBotaoEnviar();
  }
  // Desenho da onda (até 64 picos de 0 a 100), tirado da própria gravação.
  function calcularOnda(blob) {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !blob.arrayBuffer) return Promise.resolve(null);
    return blob.arrayBuffer().then(function (buf) {
      var ctx = new Ctx();
      return new Promise(function (ok, falha) { ctx.decodeAudioData(buf, ok, falha); }).then(function (ab) {
        if (ctx.close) ctx.close();
        var d = ab.getChannelData(0), n = 64, passo = Math.max(1, Math.floor(d.length / n)), picos = [];
        for (var i = 0; i < n; i++) { var max = 0; for (var j = i * passo, f = Math.min(d.length, j + passo); j < f; j++) { var v = Math.abs(d[j]); if (v > max) max = v; } picos.push(max); }
        var topo = Math.max.apply(null, picos) || 1;
        return { onda: picos.map(function (p) { return Math.round(p / topo * 100); }).join(','), segundos: Math.max(1, Math.round(ab.duration)) };
      });
    }).catch(function () { return null; });
  }
  function enviarGravacao() {
    var g = st.gravacao; if (!g || st.enviando) return;
    pararGravacao(function () {
      var ext = /ogg/.test(g.tipo) ? 'ogg' : 'webm', citar = st.citando && st.citando.id;
      st.enviando = true; var b = $('wa-gravando').querySelector('[data-grav="enviar"]'); if (b) b.disabled = true;
      calcularOnda(g.blob).then(function (o) {
        return enviarArquivo(g.jid, g.blob, { nome: 'voz.' + ext, voz: true, segundos: o ? o.segundos : g.segundos, onda: o ? o.onda : '', tipo: g.tipo, citar: citar });
      }).then(function () {
        if (g.url) URL.revokeObjectURL(g.url);
        st.gravacao = null; desenharGravacao(); limparCitaEdicao();
      }).catch(function (x) {
        erro(erroDe(x, 'A nota de voz não foi enviada. Tente de novo.'));
        desenharGravacao();
      }).then(function () { st.enviando = false; atualizarBotaoEnviar(); });
    });
  }

  /* Tocador das notas de voz */
  function tocador(el) { var v = el.closest('.wa-voz'); return v ? { box: v, audio: v.querySelector('audio') } : null; }
  function pintarTocador(box, audio) {
    var dur = isFinite(audio.duration) && audio.duration ? audio.duration : Number(box.querySelector('.wa-dur').getAttribute('data-total')) || 0;
    var p = dur ? audio.currentTime / dur : 0, barras = box.querySelectorAll('.wa-onda i'), n = Math.round(p * barras.length);
    for (var i = 0; i < barras.length; i++) barras[i].classList.toggle('on', i < n);
    box.querySelector('.wa-onda').setAttribute('aria-valuenow', Math.round(p * 100));
    box.querySelector('.wa-dur').textContent = duracao(audio.paused && !audio.currentTime ? dur : audio.currentTime);
    var tocando = !audio.paused && !audio.ended, bt = box.querySelector('.wa-play');
    bt.innerHTML = ico(tocando ? 'pausa' : 'play'); bt.setAttribute('aria-label', tocando ? 'Pausar áudio' : 'Tocar áudio');
  }
  ['timeupdate', 'play', 'pause', 'ended', 'loadedmetadata'].forEach(function (ev) {
    $('wa-msgs').addEventListener(ev, function (e) {
      if (e.target.tagName !== 'AUDIO') return;
      var box = e.target.closest('.wa-voz'); if (!box) return;
      if (ev === 'ended') e.target.currentTime = 0;
      pintarTocador(box, e.target);
    }, true);
  });

  /* Menus suspensos (conversa, mensagem, anexar) */
  var menuCb = null, menuAncora = null;
  function posicionar(pop, ancora) {
    pop.style.left = '0px'; pop.style.top = '0px';
    var r = ancora.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    var x = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8), y = r.bottom + 4;
    if (r.left + w < window.innerWidth - 8 && r.right - w < 8) x = r.left;
    if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 4);
    pop.style.left = x + 'px'; pop.style.top = y + 'px';
  }
  function abrirMenu(ancora, itens, cb, topo) {
    fecharPops();
    var m = $('wa-menu');
    m.innerHTML = (topo || '') + itens.map(function (it) {
      if (it.sep) return '<hr>';
      return '<button type="button" role="menuitem" data-op="' + esc(it.id) + '"' + (it.perigo ? ' class="perigo"' : '') + '>' + (it.ico ? ico(it.ico) : '<span class="ico"></span>') + esc(it.txt) + '</button>';
    }).join('');
    m.hidden = false; menuCb = cb; menuAncora = ancora; ancora.setAttribute('aria-expanded', 'true');
    posicionar(m, ancora);
    var f = m.querySelector('button'); if (f) f.focus();
  }
  function fecharPops(devolver) {
    var m = $('wa-menu'), e = $('wa-emojis');
    if (!m.hidden || !e.hidden) {
      m.hidden = true; e.hidden = true;
      if (menuAncora) { menuAncora.removeAttribute('aria-expanded'); if (devolver && menuAncora.isConnected) menuAncora.focus(); }
      menuAncora = null; menuCb = null; emojiCb = null;
    }
  }
  $('wa-menu').addEventListener('click', function (e) {
    var b = e.target.closest('[data-op],[data-emoji-rapido]'); if (!b) return;
    var cb = menuCb, ancora = menuAncora;
    if (b.hasAttribute('data-emoji-rapido')) { var v = b.getAttribute('data-emoji-rapido'); fecharPops(); if (cb) cb('emoji:' + v, ancora); return; }
    fecharPops(); if (cb) cb(b.getAttribute('data-op'), ancora);
  });
  function navegarPop(pop, e) {
    var itens = Array.prototype.slice.call(pop.querySelectorAll('button:not([disabled])')), i = itens.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharPops(true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); (itens[i + 1] || itens[0]).focus(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); (itens[i - 1] || itens[itens.length - 1]).focus(); }
    else if (e.key === 'Tab') fecharPops(true);
  }
  $('wa-menu').addEventListener('keydown', function (e) { navegarPop($('wa-menu'), e); });
  document.addEventListener('mousedown', function (e) {
    if (e.target.closest('#wa-menu, #wa-emojis')) return;
    if (menuAncora && menuAncora.contains(e.target)) return;
    fecharPops();
  });
  window.addEventListener('resize', function () { fecharPops(); });
  $('wa-msgs').addEventListener('scroll', function () { fecharPops(); atualizarDescer(); }, { passive: true });

  /* Emojis */
  var emojiCb = null, emojiAba = 0;
  function recentes() { try { return JSON.parse(localStorage.getItem('wa-emojis-recentes')) || []; } catch (e) { return []; } }
  function guardarRecente(em) { var r = recentes().filter(function (x) { return x !== em; }); r.unshift(em); try { localStorage.setItem('wa-emojis-recentes', JSON.stringify(r.slice(0, 24))); } catch (e) {} }
  function abasEmoji() { var r = recentes(); return (r.length ? [['Recentes', r.join(' ')]] : []).concat(EMOJIS); }
  function desenharEmojis() {
    var abas = abasEmoji(); if (emojiAba >= abas.length) emojiAba = 0;
    $('wa-emojis').innerHTML = '<div class="wa-emo-abas" role="tablist">' + abas.map(function (a, i) {
      return '<button type="button" role="tab" data-emo-aba="' + i + '" aria-selected="' + (i === emojiAba) + '" title="' + esc(a[0]) + '">' + esc(a[1].split(' ')[0]) + '</button>';
    }).join('') + '</div><p class="wa-emo-tit">' + esc(abas[emojiAba][0]) + '</p><div class="wa-emo-grade" role="tabpanel">' + abas[emojiAba][1].split(' ').map(function (em) {
      return '<button type="button" data-emo="' + esc(em) + '" aria-label="' + esc(em) + '">' + esc(em) + '</button>';
    }).join('') + '</div>';
  }
  function abrirEmojis(ancora, cb) {
    fecharPops();
    emojiCb = cb; menuAncora = ancora; ancora.setAttribute('aria-expanded', 'true');
    desenharEmojis(); var p = $('wa-emojis'); p.hidden = false; posicionar(p, ancora);
    var f = p.querySelector('[data-emo]'); if (f) f.focus();
  }
  $('wa-emojis').addEventListener('click', function (e) {
    var a = e.target.closest('[data-emo-aba]');
    if (a) { emojiAba = Number(a.getAttribute('data-emo-aba')); desenharEmojis(); var f = $('wa-emojis').querySelector('[data-emo-aba="' + emojiAba + '"]'); if (f) f.focus(); return; }
    var b = e.target.closest('[data-emo]'); if (!b) return;
    var em = b.getAttribute('data-emo'), cb = emojiCb; guardarRecente(em);
    if (cb && cb.fechar) fecharPops();
    if (cb) cb(em);
  });
  $('wa-emojis').addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharPops(true); return; }
    var grade = Array.prototype.slice.call($('wa-emojis').querySelectorAll('[data-emo]')), i = grade.indexOf(document.activeElement), col = 8;
    if (i < 0) return;
    var alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + col, ArrowUp: i - col }[e.key];
    if (alvo !== undefined && grade[alvo]) { e.preventDefault(); grade[alvo].focus(); }
  });
  function inserirTexto(txt) {
    var t = $('wa-texto'), a = t.selectionStart, b = t.selectionEnd;
    t.value = t.value.slice(0, a) + txt + t.value.slice(b);
    t.setSelectionRange(a + txt.length, a + txt.length);
    ajustarAltura(); atualizarBotaoEnviar();
  }

  /* Ações nas mensagens */
  function reagir(m, emoji) {
    var minha = (m.reacoes || []).filter(function (r) { return r.de_mim; })[0];
    post('/api/mensagem/reagir', { jid: st.jid, id: m.id, emoji: minha && minha.emoji === emoji ? '' : emoji })
      .then(function () { carregarMsgs().catch(function () {}); })
      .catch(function (x) { CP.toast(erroDe(x, 'Não consegui reagir. Confira se o WhatsApp está conectado.')); });
  }
  function menuMensagem(m, ancora) {
    var itens = [], texto = semPrefixo(m.texto);
    if (!m.apagada) itens.push({ id: 'responder', txt: 'Responder', ico: 'responder' });
    if (texto && !m.apagada) itens.push({ id: 'copiar', txt: 'Copiar texto', ico: 'copiar' });
    if (!m.apagada) itens.push({ id: 'encaminhar', txt: 'Encaminhar', ico: 'encaminhar' });
    if (m.midia_tipo && !m.apagada) itens.push({ id: 'baixar', txt: 'Baixar arquivo', ico: 'baixar' });
    if (podeEditar(m)) itens.push({ id: 'editar', txt: 'Editar', ico: 'editar' });
    if (!m.apagada && window.acharPlacas(texto).length) itens.push({ id: 'placa', txt: 'Criar pedido com a placa', ico: 'placa' });
    itens.push({ sep: true }, { id: 'apagar', txt: 'Apagar', ico: 'lixo', perigo: true });
    var topo = m.apagada ? '' : '<div class="wa-menu-reacoes" role="group" aria-label="Reagir">' + REACOES.map(function (em) { return '<button type="button" data-emoji-rapido="' + em + '" aria-label="Reagir com ' + em + '">' + em + '</button>'; }).join('') + '<button type="button" data-op="mais-emojis" aria-label="Mais emojis">' + ico('mais2') + '</button></div>';
    abrirMenu(ancora, itens, function (op, anc) { acaoMensagem(m, op, anc); }, topo);
  }
  function acaoMensagem(m, op, ancora) {
    if (op.indexOf('emoji:') === 0) return reagir(m, op.slice(6));
    if (op === 'mais-emojis') { var cb = function (em) { reagir(m, em); }; cb.fechar = true; return abrirEmojis(ancora, cb); }
    if (op === 'responder') return responder(m);
    if (op === 'copiar') {
      var tx = semPrefixo(m.texto);
      return (navigator.clipboard ? navigator.clipboard.writeText(tx) : Promise.reject()).then(function () { CP.toast('Texto copiado.'); }, function () { CP.toast('Não consegui copiar. Selecione o texto com o mouse.'); });
    }
    if (op === 'encaminhar') return abrirEncaminhar(m);
    if (op === 'baixar') { var a = document.createElement('a'); a.href = urlMidia(m) + '&baixar=1'; a.download = (m.arquivo && m.arquivo.nome) || ''; document.body.appendChild(a); a.click(); a.remove(); return; }
    if (op === 'editar') return editar(m);
    if (op === 'placa') return levar(window.acharPlacas(semPrefixo(m.texto))[0].placa, m);
    if (op === 'apagar') return abrirApagar(m);
  }
  function abrirApagar(m) {
    var podeTodos = m.de_mim && !m.apagada;
    dialogo('Apagar mensagem?', '<p class="hint">' + (podeTodos ? '“Apagar para todos” tira a mensagem do celular de quem recebeu também. Fica escrito “Mensagem apagada” no lugar.' : 'A mensagem sai só deste computador e do seu celular. A outra pessoa continua vendo.') + '</p>' +
      '<div class="wa-dlg-botoes">' + (podeTodos ? '<button class="btn danger" type="button" data-dlg-acao="todos">Apagar para todos</button>' : '') + '<button class="btn" type="button" data-dlg-acao="mim">Apagar para mim</button></div>', null, null, function (para) {
      return post('/api/mensagem/apagar', { jid: st.jid, id: m.id, para: para }).then(function (r) {
        avisoSync(r, para === 'todos' ? 'Mensagem apagada para todos.' : 'Mensagem apagada para você.');
        carregarMsgs().catch(function () {}); carregarChats().catch(function () {});
      });
    });
  }
  function abrirEncaminhar(m) {
    var sel = {};
    function linhas(filtro) {
      var f = (filtro || '').toLowerCase();
      var l = st.chats.filter(function (c) { return !c.arquivada && (!f || (nomeChat(c) + ' ' + (c.telefone || '')).toLowerCase().indexOf(f) >= 0); }).slice(0, 80);
      return l.length ? l.map(function (c) {
        return '<label class="wa-enc-item">' + '<input type="checkbox" value="' + esc(c.jid) + '"' + (sel[c.jid] ? ' checked' : '') + '>' + avatar(c.jid, c.nome, c.grupo, 'mini') + '<span>' + esc(nomeChat(c)) + (c.grupo ? ' <span class="small">(grupo)</span>' : '') + '</span></label>';
      }).join('') : '<p class="hint">Nenhuma conversa encontrada.</p>';
    }
    dialogo('Encaminhar mensagem', '<input type="search" id="wa-enc-busca" aria-label="Buscar conversa para encaminhar" placeholder="Buscar conversa"><div class="wa-enc-lista" id="wa-enc-lista">' + linhas('') + '</div><p class="small" id="wa-enc-conta">Escolha até 5 conversas.</p>', 'Encaminhar', function () {
      var para = Object.keys(sel);
      if (!para.length) throw { erro: 'Escolha pelo menos uma conversa.' };
      return post('/api/mensagem/encaminhar', { jid: st.jid, id: m.id, para: para }).then(function (r) {
        var ok = (r.enviadas || []).length, falhou = (r.falhas || []).length;
        CP.toast(falhou ? 'Encaminhada para ' + ok + '. Não deu para ' + falhou + '.' : ok === 1 ? 'Mensagem encaminhada.' : 'Encaminhada para ' + ok + ' conversas.');
      });
    });
    var d = $('wa-dlg');
    $('wa-enc-busca').addEventListener('input', function (e) { $('wa-enc-lista').innerHTML = linhas(e.target.value); });
    d.querySelector('#wa-enc-lista').addEventListener('change', function (e) {
      var cb = e.target; if (cb.type !== 'checkbox') return;
      if (cb.checked && Object.keys(sel).length >= 5) { cb.checked = false; CP.toast('Dá para encaminhar para até 5 conversas de cada vez.'); return; }
      if (cb.checked) sel[cb.value] = true; else delete sel[cb.value];
      var n = Object.keys(sel).length; $('wa-enc-conta').textContent = n ? n + ' de 5 escolhidas.' : 'Escolha até 5 conversas.';
    });
  }

  /* Diálogo genérico (nova conversa, contato, localização, enquete, encaminhar, apagar) */
  var dlgEnviar = null, dlgAcao = null;
  function dialogo(titulo, corpo, botao, aoEnviar, aoAcao) {
    var d = $('wa-dlg');
    d.innerHTML = '<form class="form" id="wa-dlg-form" novalidate><div class="ficha-tit"><h2 id="wa-dlg-tit">' + esc(titulo) + '</h2><button class="icon-btn" type="button" data-fechar aria-label="Fechar">' + ico('fechar') + '</button></div>' +
      corpo + '<p class="error" id="wa-dlg-erro" role="alert" hidden></p>' +
      '<div class="form-foot"><span></span><div class="row"><button class="btn" type="button" data-fechar>Cancelar</button>' + (botao ? '<button class="btn primary" type="submit" id="wa-dlg-ok">' + esc(botao) + '</button>' : '') + '</div></div></form>';
    d.setAttribute('aria-labelledby', 'wa-dlg-tit');
    dlgEnviar = aoEnviar; dlgAcao = aoAcao;
    if (!d.open) d.showModal();
    var f = d.querySelector('input:not([type=checkbox]), textarea, [data-dlg-acao]'); if (f) f.focus();
  }
  function rodarDlg(fn, arg, botao) {
    var e = $('wa-dlg-erro'), r;
    e.hidden = true;
    try { r = fn(arg); } catch (x) { e.textContent = erroDe(x, 'Confira os dados.'); e.hidden = false; return; }
    if (botao) botao.disabled = true;
    Promise.resolve(r).then(function () { $('wa-dlg').close(); }).catch(function (x) {
      if (botao) botao.disabled = false;
      e.textContent = erroDe(x, x && x.status === 409 ? 'O WhatsApp não está conectado.' : 'Não deu certo. Confira a conexão e tente de novo.'); e.hidden = false;
    });
  }
  $('wa-dlg').addEventListener('submit', function (e) { e.preventDefault(); if (dlgEnviar) rodarDlg(dlgEnviar, e.target, $('wa-dlg-ok')); });
  $('wa-dlg').addEventListener('click', function (e) {
    if (e.target.closest('[data-fechar]')) { $('wa-dlg').close(); return; }
    var a = e.target.closest('[data-dlg-acao]'); if (a && dlgAcao) rodarDlg(dlgAcao, a.getAttribute('data-dlg-acao'), a);
  });
  function valor(id) { var el = $(id); return el ? el.value.trim() : ''; }

  function iniciarConversa(telefone) {
    var dig = String(telefone || '').replace(/\D/g, '');
    if (dig.length < 10) return Promise.reject({ erro: 'Digite o número com DDD. Ex.: (31) 99999-0000.' });
    return post('/api/conversa/iniciar', { telefone: dig }).then(function (j) {
      if (!j || !j.jid) throw { erro: 'Não achei este número no WhatsApp.' };
      if (!chatPorJid(j.jid)) {
        st.extras[j.jid] = j.chat || { jid: j.jid, nome: '', telefone: CP.fmtFone(dig), ultima_ts: Math.floor(Date.now() / 1000), ultima_txt: 'Conversa nova', nao_lidas: 0, grupo: false, link_whatsapp: '' };
        st.chats = st.chats.concat(st.extras[j.jid]);
      }
      CP.irParaConversas(); abrir(j.jid);
    }).catch(function (x) { throw { erro: erroDe(x, x && x.status === 404 ? 'Este número não tem WhatsApp. Confira os dígitos.' : x && x.status === 409 ? 'Conecte o WhatsApp para começar uma conversa.' : 'Não consegui abrir a conversa. Tente de novo.') }; });
  }
  function abrirNovaConversa() {
    dialogo('Nova conversa', '<div class="field"><label for="wa-nc-fone">Número do WhatsApp</label><input type="tel" id="wa-nc-fone" autocomplete="off" maxlength="30" placeholder="(31) 99999-0000"><p class="hint">Com DDD. Se for de outro país, comece com + e o código do país.</p></div>', 'Conversar', function () { return iniciarConversa(valor('wa-nc-fone')); });
  }
  function abrirContato() {
    var opcoes = st.chats.filter(function (c) { return !c.grupo && c.telefone; }).slice(0, 200).map(function (c) { return '<option value="' + esc(c.telefone) + '">' + esc(nomeChat(c)) + '</option>'; }).join('');
    dialogo('Enviar contato', '<div class="field"><label for="wa-ct-nome">Nome</label><input type="text" id="wa-ct-nome" maxlength="80" autocomplete="off" placeholder="Ex.: Despachante João"></div>' +
      '<div class="field"><label for="wa-ct-fone">Telefone</label><input type="tel" id="wa-ct-fone" maxlength="30" list="wa-ct-lista" autocomplete="off" placeholder="(31) 99999-0000"><datalist id="wa-ct-lista">' + opcoes + '</datalist></div>', 'Enviar contato', function () {
      var nome = valor('wa-ct-nome'), tel = valor('wa-ct-fone');
      if (!nome) throw { erro: 'Digite o nome do contato.' };
      if (tel.replace(/\D/g, '').length < 10) throw { erro: 'Digite o telefone com DDD.' };
      return post('/api/enviar-contato', { jid: st.jid, nome: nome, telefone: tel });
    });
  }
  function lerCoordenadas(t) {
    var m = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(t) || /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/.exec(t) || /^\s*(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(t);
    if (!m) return null;
    var lat = Number(String(m[1]).replace(',', '.')), lon = Number(String(m[2]).replace(',', '.'));
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat: lat, lon: lon } : null;
  }
  function abrirLocalizacao() {
    dialogo('Enviar localização', '<button class="btn" type="button" id="wa-loc-aqui">' + ico('local') + 'Usar a localização deste computador</button>' +
      '<div class="field"><label for="wa-loc-coord">Ou cole um link do Google Maps (ou latitude, longitude)</label><input type="text" id="wa-loc-coord" autocomplete="off" placeholder="-19.9245, -43.9352"></div>' +
      '<div class="field"><label for="wa-loc-nome">Nome do lugar <span class="opc">opcional</span></label><input type="text" id="wa-loc-nome" maxlength="100" autocomplete="off" placeholder="Ex.: Detran - Unidade Centro"></div>' +
      '<div class="field"><label for="wa-loc-end">Endereço <span class="opc">opcional</span></label><input type="text" id="wa-loc-end" maxlength="200" autocomplete="off"></div>', 'Enviar localização', function () {
      var c = lerCoordenadas(valor('wa-loc-coord'));
      if (!c) throw { erro: 'Não entendi a localização. Cole um link do Google Maps ou digite latitude e longitude.' };
      return post('/api/enviar-localizacao', { jid: st.jid, latitude: c.lat, longitude: c.lon, nome: valor('wa-loc-nome'), endereco: valor('wa-loc-end') });
    });
    $('wa-loc-aqui').addEventListener('click', function (e) {
      var b = e.currentTarget, er = $('wa-dlg-erro');
      if (!navigator.geolocation) { er.textContent = 'Este computador não informa a localização. Cole um link do mapa.'; er.hidden = false; return; }
      b.disabled = true; b.lastChild.textContent = 'Procurando…';
      navigator.geolocation.getCurrentPosition(function (p) {
        $('wa-loc-coord').value = p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6);
        b.disabled = false; b.lastChild.textContent = 'Localização encontrada';
      }, function () {
        b.disabled = false; b.lastChild.textContent = 'Usar a localização deste computador';
        er.textContent = 'Não consegui pegar a localização deste computador. Cole um link do Google Maps.'; er.hidden = false;
      }, { timeout: 15000 });
    });
  }
  function abrirEnquete() {
    function opcao(i) { return '<div class="wa-enq-op"><input type="text" maxlength="100" aria-label="Opção ' + (i + 1) + '" placeholder="Opção ' + (i + 1) + '" data-enq-op></div>'; }
    dialogo('Criar enquete', '<div class="field"><label for="wa-enq-perg">Pergunta</label><input type="text" id="wa-enq-perg" maxlength="255" autocomplete="off" placeholder="Ex.: Qual horário fica melhor?"></div>' +
      '<fieldset><legend>Opções (2 a 12)</legend><div class="wa-enq-ops" id="wa-enq-ops">' + opcao(0) + opcao(1) + '</div><button class="link" type="button" id="wa-enq-mais">+ Adicionar opção</button></fieldset>' +
      '<label class="check"><input type="checkbox" id="wa-enq-mult"> Permitir escolher mais de uma opção</label><p class="hint">Os votos aparecem no celular.</p>', 'Enviar enquete', function () {
      var perg = valor('wa-enq-perg'), ops = Array.prototype.map.call($('wa-dlg').querySelectorAll('[data-enq-op]'), function (i) { return i.value.trim(); }).filter(Boolean);
      if (!perg) throw { erro: 'Escreva a pergunta.' };
      if (ops.length < 2) throw { erro: 'Coloque pelo menos 2 opções.' };
      if (new Set(ops.map(function (o) { return o.toLowerCase(); })).size !== ops.length) throw { erro: 'Há opções repetidas.' };
      return post('/api/enviar-enquete', { jid: st.jid, pergunta: perg, opcoes: ops, multipla: $('wa-enq-mult').checked });
    });
    $('wa-enq-mais').addEventListener('click', function () {
      var box = $('wa-enq-ops'), n = box.children.length;
      if (n >= 12) { CP.toast('A enquete pode ter até 12 opções.'); return; }
      box.insertAdjacentHTML('beforeend', opcao(n)); box.lastElementChild.querySelector('input').focus();
      if (n + 1 >= 12) $('wa-enq-mais').hidden = true;
    });
  }

  /* Visualizador de fotos e vídeos em tela cheia */
  var visor = { lista: [], i: 0 };
  function abrirVisor(id) {
    visor.lista = st.msgs.filter(function (m) { return (m.midia_tipo === 'imagem' || m.midia_tipo === 'video') && !m.apagada && !m.pendente; });
    visor.i = Math.max(0, visor.lista.findIndex(function (m) { return m.id === id; }));
    desenharVisor(); if (!$('wa-visor').open) $('wa-visor').showModal();
  }
  function desenharVisor() {
    var m = visor.lista[visor.i]; if (!m) return;
    var c = chatAtual(), u = urlMidia(m), quem = m.de_mim ? 'Você' : m.autor_nome || nomeChat(c), n = visor.lista.length, nome = (m.arquivo && m.arquivo.nome) || (m.midia_tipo === 'video' ? 'video.mp4' : 'foto.jpg');
    var leg = semPrefixo(m.texto);
    $('wa-visor').innerHTML = '<div class="wa-visor-topo">' + avatar(m.de_mim ? 'eu' : m.autor || st.jid, quem, false, 'mini') +
      '<span class="wa-visor-quem"><b>' + esc(quem) + '</b><span class="small">' + esc(nomeDia(m.ts)) + ' às ' + hm(m.ts) + (n > 1 ? ' · ' + (visor.i + 1) + ' de ' + n : '') + '</span></span>' +
      '<button class="icon-btn" type="button" data-visor="responder" aria-label="Responder" title="Responder">' + ico('responder') + '</button>' +
      '<button class="icon-btn" type="button" data-visor="encaminhar" aria-label="Encaminhar" title="Encaminhar">' + ico('encaminhar') + '</button>' +
      '<a class="icon-btn" href="' + esc(u + '&baixar=1') + '" download="' + esc(nome) + '" aria-label="Baixar" title="Baixar">' + ico('baixar') + '</a>' +
      '<button class="icon-btn" type="button" data-visor="fechar" aria-label="Fechar" title="Fechar (Esc)">' + ico('fechar') + '</button></div>' +
      '<div class="wa-visor-palco">' +
        (visor.i > 0 ? '<button class="wa-visor-seta ant" type="button" data-visor="ant" aria-label="Anterior">' + ico('voltar') + '</button>' : '') +
        (m.midia_tipo === 'video' ? '<video src="' + esc(u) + '" controls autoplay aria-label="Vídeo"></video>' : '<img src="' + esc(u) + '" alt="Foto enviada por ' + esc(quem) + '" data-visor="zoom">') +
        (visor.i < n - 1 ? '<button class="wa-visor-seta prox" type="button" data-visor="prox" aria-label="Próxima">' + ico('avancar') + '</button>' : '') +
      '</div>' + (leg ? '<p class="wa-visor-leg">' + esc(leg) + '</p>' : '');
    var f = $('wa-visor').querySelector('[data-visor="fechar"]'); if (f) f.focus();
  }
  $('wa-visor').addEventListener('click', function (e) {
    var b = e.target.closest('[data-visor]'), m = visor.lista[visor.i];
    if (!b) { if (e.target === $('wa-visor') || e.target.classList.contains('wa-visor-palco')) $('wa-visor').close(); return; }
    var a = b.getAttribute('data-visor');
    if (a === 'fechar') $('wa-visor').close();
    else if (a === 'ant' && visor.i > 0) { visor.i--; desenharVisor(); }
    else if (a === 'prox' && visor.i < visor.lista.length - 1) { visor.i++; desenharVisor(); }
    else if (a === 'zoom') b.classList.toggle('zoom');
    else if (a === 'responder') { $('wa-visor').close(); responder(m); }
    else if (a === 'encaminhar') { $('wa-visor').close(); abrirEncaminhar(m); }
  });
  $('wa-visor').addEventListener('keydown', function (e) {
    if (e.target.tagName === 'VIDEO' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
    if (e.key === 'ArrowLeft' && visor.i > 0) { visor.i--; desenharVisor(); }
    if (e.key === 'ArrowRight' && visor.i < visor.lista.length - 1) { visor.i++; desenharVisor(); }
  });
  $('wa-visor').addEventListener('close', function () { $('wa-visor').innerHTML = ''; });

  /* Painel ao lado: dados da conversa / grupo e busca na conversa */
  function fecharPainelLado() { st.painel = null; $('wa-painel').hidden = true; $('wa-painel').innerHTML = ''; $('wa-main').classList.remove('com-painel'); }
  function abrirPainelLado(tipo) {
    var c = chatAtual(); if (!c) return;
    st.painel = tipo; $('wa-main').classList.add('com-painel');
    var p = $('wa-painel'); p.hidden = false;
    var topo = '<div class="wa-painel-topo"><button class="icon-btn" type="button" data-painel="fechar" aria-label="Fechar painel">' + ico('fechar') + '</button><strong>' + (tipo === 'busca' ? 'Procurar mensagens' : c.grupo ? 'Dados do grupo' : 'Dados do contato') + '</strong></div>';
    if (tipo === 'busca') {
      p.innerHTML = topo + '<div class="wa-painel-corpo"><input type="search" id="wa-pb-q" autocomplete="off" aria-label="Procurar nesta conversa" placeholder="Procurar nesta conversa"><div id="wa-pb-res" class="wa-pb-res"><p class="hint">Digite 2 letras ou mais.</p></div></div>';
      $('wa-pb-q').focus(); return;
    }
    var ligadas = placasPorChat()[c.jid] || [], link = linkLigar(c);
    p.innerHTML = topo + '<div class="wa-painel-corpo"><div class="wa-perfil">' + avatar(c.jid, c.nome, c.grupo, 'enorme') + '<h3>' + esc(nomeChat(c)) + '</h3>' + (c.grupo ? '' : '<span class="small">' + esc(c.telefone || '') + '</span>') + '</div>' +
      (c.grupo ? '<div id="wa-grupo-info"><p class="hint">Carregando participantes…</p></div>' :
        '<div class="row wa-perfil-acoes">' + (link ? '<a class="btn" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" data-ligar-aviso>' + ico('fone') + 'Ligar no WhatsApp do PC</a>' : '') + '<button class="btn primary" type="button" data-painel="placa">+ Nova placa</button></div>' +
        (link ? '<p class="hint">A ligação abre no WhatsApp oficial deste computador (ou ligue pelo celular). O PlacaCheco não faz ligações.</p>' : '') +
        '<h4 class="wa-sec-tit">Placas desta conversa</h4>' + (ligadas.length ? '<div class="wa-linked">' + ligadas.map(function (r) { return '<span class="wa-chip"><button class="plate" type="button" data-editar-id="' + esc(r.id) + '" title="Abrir o pedido">' + CP.placaHtml(r.placa) + '</button> ' + esc(CP.nomeColuna(r.coluna)) + '</span>'; }).join('') + '</div>' : '<p class="hint">Nenhuma placa ligada ainda.</p>')) +
      '</div>';
    if (c.grupo) carregarGrupo(c.jid, true).then(function (g) {
      var box = $('wa-grupo-info'); if (!box) return;
      box.innerHTML = (g.descricao ? '<p class="wa-grupo-desc">' + esc(g.descricao) + '</p>' : '') + '<h4 class="wa-sec-tit">' + (g.participantes || []).length + ' participantes</h4><ul class="wa-part">' +
        (g.participantes || []).map(function (x) {
          return '<li>' + avatar(x.jid, x.nome, false, 'mini') + '<span class="wa-part-txt"><strong>' + esc(x.nome || x.telefone || 'Participante') + '</strong><span class="small">' + esc(x.nome ? x.telefone || '' : '') + '</span></span>' + (x.admin ? '<span class="wa-tag">admin</span>' : '') +
            (x.telefone ? '<button class="link" type="button" data-conversar="' + esc(x.telefone) + '">Conversar</button>' : '') + '</li>';
        }).join('') + '</ul>';
    }).catch(function () { var box = $('wa-grupo-info'); if (box) box.innerHTML = '<p class="error">Não consegui carregar os participantes. Confira se o WhatsApp está conectado.</p>'; });
  }
  var pbTimer = 0;
  $('wa-painel').addEventListener('input', function (e) {
    if (e.target.id !== 'wa-pb-q') return;
    var q = e.target.value.trim(), jid = st.jid, res = $('wa-pb-res');
    clearTimeout(pbTimer);
    if (q.length < 2) { res.innerHTML = '<p class="hint">Digite 2 letras ou mais.</p>'; return; }
    res.innerHTML = '<p class="hint">Procurando…</p>';
    pbTimer = setTimeout(function () {
      get('/api/busca?q=' + enc(q) + '&jid=' + enc(jid)).then(function (l) {
        if (st.jid !== jid || !$('wa-pb-res')) return;
        $('wa-pb-res').innerHTML = l.length ? l.map(function (r) {
          return '<button class="wa-achada" type="button" data-achada-jid="' + esc(r.jid) + '" data-achada-id="' + esc(r.id) + '"><span class="small">' + esc(nomeDia(r.ts)) + ' ' + hm(r.ts) + (r.de_mim ? ' · Você' : '') + '</span><span class="wa-prev">' + marcarTermo(semPrefixo(r.texto), q) + '</span></button>';
        }).join('') : '<p class="hint">Nada encontrado nesta conversa.</p>';
      }).catch(function () { if ($('wa-pb-res')) $('wa-pb-res').innerHTML = '<p class="error">Não consegui procurar agora. Tente de novo.</p>'; });
    }, 300);
  });
  $('wa-painel').addEventListener('click', function (e) {
    var b = e.target.closest('[data-painel]');
    if (b) { var a = b.getAttribute('data-painel'); if (a === 'fechar') { fecharPainelLado(); $('wa-who').focus(); } else if (a === 'placa') levar(''); return; }
    var ed = e.target.closest('[data-editar-id]'); if (ed) { CP.editar(ed.getAttribute('data-editar-id')); return; }
    var conv = e.target.closest('[data-conversar]'); if (conv) { iniciarConversa(conv.getAttribute('data-conversar')).catch(function (x) { CP.toast(x.erro); }); return; }
    if (e.target.closest('[data-ligar-aviso]')) avisoLigar();
    var ach = e.target.closest('[data-achada-id]'); if (ach) irParaMsg(ach.getAttribute('data-achada-id'));
  });

  /* Opções da conversa */
  function opcoesConversa(c) {
    var it = [];
    it.push({ id: 'dados', txt: c.grupo ? 'Dados do grupo' : 'Dados do contato', ico: 'info' });
    it.push({ id: 'fixar', txt: c.fixada ? 'Desafixar conversa' : 'Fixar conversa', ico: 'pino' });
    if (silenciada(c)) it.push({ id: 'som', txt: 'Reativar o som', ico: 'som' });
    else it.push({ id: 'mudo8', txt: 'Silenciar por 8 horas', ico: 'mudo' }, { id: 'mudo168', txt: 'Silenciar por 1 semana', ico: 'mudo' }, { id: 'mudo-1', txt: 'Silenciar sempre', ico: 'mudo' });
    it.push(c.nao_lidas || c.marcada_nao_lida ? { id: 'lida', txt: 'Marcar como lida', ico: 'check2' } : { id: 'naolida', txt: 'Marcar como não lida', ico: 'naolida' });
    it.push({ id: 'arquivar', txt: c.arquivada ? 'Tirar do arquivo' : 'Arquivar conversa', ico: 'arquivo' });
    if (!c.grupo) it.push({ sep: true }, { id: 'placa', txt: 'Nova placa desta conversa', ico: 'placa' });
    return it;
  }
  function acaoConversa(c, op) {
    var jid = c.jid, feito = function (r, txt) { avisoSync(r, txt); carregarChats().catch(function () {}); }, falha = function (x) { CP.toast(erroDe(x, 'Não deu certo. Tente de novo.')); };
    if (op === 'dados') { if (st.jid !== jid) abrir(jid); abrirPainelLado('dados'); }
    else if (op === 'fixar') post('/api/chat/fixar', { jid: jid, fixada: !c.fixada }).then(function (r) { feito(r, c.fixada ? 'Conversa desafixada.' : 'Conversa fixada no topo.'); }, falha);
    else if (op === 'som') post('/api/chat/silenciar', { jid: jid, horas: 0 }).then(function (r) { feito(r, 'Som reativado.'); }, falha);
    else if (op.indexOf('mudo') === 0) { var h = Number(op.slice(4)); post('/api/chat/silenciar', { jid: jid, horas: h }).then(function (r) { feito(r, h === 8 ? 'Silenciada por 8 horas.' : h === 168 ? 'Silenciada por 1 semana.' : 'Silenciada até você reativar.'); }, falha); }
    else if (op === 'lida') post('/api/lida', { jid: jid }).then(function () { if (c.marcada_nao_lida) return post('/api/chat/nao-lida', { jid: jid, naoLida: false }); }).then(function () { carregarChats().catch(function () {}); }, falha);
    else if (op === 'naolida') { post('/api/chat/nao-lida', { jid: jid, naoLida: true }).then(function (r) { feito(r, 'Marcada como não lida.'); if (st.jid === jid) { st.jid = null; desenharLista(); desenharStatus(); } }, falha); }
    else if (op === 'arquivar') arquivar([jid], !c.arquivada);
    else if (op === 'placa') { if (st.jid !== jid) abrir(jid); levar(''); }
  }
  function arquivar(jids, valor) {
    return post('/api/arquivar', { jids: jids, arquivada: valor }).then(function () {
      CP.toast(valor ? (jids.length === 1 ? 'Conversa arquivada.' : jids.length + ' conversas arquivadas.') + ' Voltam sozinhas se o cliente escrever.' : 'De volta à lista.');
      carregarChats().catch(function () {});
    }).catch(function (x) { CP.toast(erroDe(x, 'Não consegui arquivar. Tente de novo.')); });
  }
  function avisoLigar() { CP.toast('Abrindo o WhatsApp oficial do computador: a ligação acontece lá. Se nada abrir, ligue pelo celular.'); }

  /* Chamada recebida */
  var toqueTimer = 0;
  function mostrarChamada(d) {
    if (d.estado === 'tocando') {
      st.chamada = d;
      var c = chatPorJid(d.jid), nome = d.nome || (c && nomeChat(c)) || d.telefone || 'Contato';
      chamadaEl.innerHTML = avatar(d.jid, nome, d.grupo, 'grande') +
        '<div class="wa-ch-txt"><span class="small">' + (d.video ? 'Chamada de vídeo' : 'Chamada de voz') + (d.grupo ? ' em grupo' : '') + ' recebida</span><strong id="wa-ch-tit">' + esc(nome) + '</strong>' +
        '<span class="small" id="wa-ch-desc">Para atender, use o celular ou o WhatsApp oficial do computador. O PlacaCheco não atende ligações.</span></div>' +
        '<div class="wa-ch-acoes"><button class="btn danger armed" type="button" data-ch="recusar">' + ico('fechar') + 'Recusar</button>' +
        (d.jid ? '<button class="btn" type="button" data-ch="abrir">Abrir conversa</button>' : '') +
        '<button class="link" type="button" data-ch="ocultar">Ocultar aviso</button></div>';
      chamadaEl.hidden = false;
      clearInterval(toqueTimer); bip('toque'); var vezes = 0;
      toqueTimer = setInterval(function () { if (++vezes > 15 || chamadaEl.hidden) clearInterval(toqueTimer); else bip('toque'); }, 2500);
      var r = chamadaEl.querySelector('[data-ch="recusar"]'); if (r) r.focus({ preventScroll: true });
      return;
    }
    if (st.chamada && st.chamada.id === d.id) {
      fecharChamada();
      var nm = d.nome || d.telefone || 'contato';
      if (d.estado === 'perdida') CP.toast('Chamada perdida de ' + nm + '.');
      else if (d.estado === 'atendida') CP.toast('Chamada atendida em outro aparelho.');
    }
  }
  function fecharChamada() { clearInterval(toqueTimer); chamadaEl.hidden = true; chamadaEl.innerHTML = ''; st.chamada = null; }
  chamadaEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ch]'), d = st.chamada; if (!b || !d) return;
    var a = b.getAttribute('data-ch');
    if (a === 'recusar') { b.disabled = true; post('/api/chamada/recusar', { id: d.id }).then(function () { fecharChamada(); CP.toast('Chamada recusada.'); }).catch(function (x) { b.disabled = false; CP.toast(erroDe(x, 'Não consegui recusar. Recuse pelo celular.')); }); }
    else if (a === 'abrir') { clearInterval(toqueTimer); CP.irParaConversas(); if (chatPorJid(d.jid)) abrir(d.jid); else iniciarConversa(d.telefone).catch(function () {}); }
    else if (a === 'ocultar') fecharChamada();
  });
  chamadaEl.addEventListener('keydown', function (e) { if (e.key === 'Escape') fecharChamada(); });

  /* Som de aviso (gerado aqui, sem arquivo) */
  var somCtx = null;
  function bip(tipo) {
    try {
      somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)();
      var t = somCtx.currentTime, notas = tipo === 'toque' ? [[660, 0], [880, 0.18], [660, 0.9], [880, 1.08]] : [[880, 0], [1320, 0.12]];
      notas.forEach(function (n) {
        var o = somCtx.createOscillator(), g = somCtx.createGain();
        o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t + n[1]); g.gain.exponentialRampToValueAtTime(0.09, t + n[1] + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.25);
        o.connect(g); g.connect(somCtx.destination); o.start(t + n[1]); o.stop(t + n[1] + 0.3);
      });
    } catch (e) {}
  }

  /* Ligação entre placas e conversas */
  function chatDaPlaca(r) {
    var porJid = st.chats.filter(function (c) { return r.jid && c.jid === r.jid; })[0];
    if (porJid) return porJid;
    var chave = chaveFone(r.telefone);
    return chave ? st.chats.filter(function (c) { return !c.grupo && chaveFone(c.telefone) === chave; })[0] || null : null;
  }
  CP.chats = function () { return st.chats; };
  CP.infoChat = function (r) {
    var c = chatDaPlaca(r);
    return c ? { ts: c.ultima_cliente_ts || 0, naoLidas: c.nao_lidas || 0 } : null;
  };
  function vincular(r, jid) { if (r.id && r.jid !== jid && !/@g\.us$/.test(jid)) CP.atualizar(r.id, { jid: jid }).catch(function () {}); }
  CP.abrirConversa = function (r) {
    var c = chatDaPlaca(r);
    if (c) { vincular(r, c.jid); CP.irParaConversas(); abrir(c.jid); return; }
    if (!chaveFone(r.telefone)) { CP.toast('Esta placa não tem telefone. Clique no cartão e coloque o WhatsApp da revenda.'); return; }
    get('/api/whatsapp/resolver?telefone=' + enc(String(r.telefone).replace(/\D/g, ''))).then(function (j) {
      if (!j || !j.jid) throw {};
      vincular(r, j.jid);
      if (!chatPorJid(j.jid)) {
        st.extras[j.jid] = { jid: j.jid, nome: r.revenda || '', telefone: CP.fmtFone(r.telefone), ultima_ts: Math.floor(Date.now() / 1000), ultima_txt: 'Conversa nova', nao_lidas: 0, grupo: false, link_whatsapp: '' };
        st.chats = st.chats.concat(st.extras[j.jid]);
      }
      CP.irParaConversas(); abrir(j.jid);
    }).catch(function (x) {
      if (x && x.status === 401) return;
      CP.toast(x && x.status === 404 ? 'Não achei este telefone no WhatsApp. Confira o número no cartão.' : 'Não consegui abrir a conversa agora. Confira se o WhatsApp está conectado.');
    });
  };

  /* Eventos da tela */
  $('wa-linked').addEventListener('click', function (e) { var ed = e.target.closest('[data-editar-id]'); if (ed) CP.editar(ed.getAttribute('data-editar-id')); });
  $('wa-list').addEventListener('click', function (e) {
    var mb = e.target.closest('[data-chat-menu]');
    if (mb) { var c = chatPorJid(mb.getAttribute('data-chat-menu')); if (c) abrirMenu(mb, opcoesConversa(c), function (op) { acaoConversa(c, op); }); return; }
    var ach = e.target.closest('[data-achada-id]');
    if (ach) { var j = ach.getAttribute('data-achada-jid'), id = ach.getAttribute('data-achada-id'); if (st.jid === j) irParaMsg(id); else abrir(j, id); return; }
    var b = e.target.closest('[data-jid]'); if (!b) return;
    var jid = b.getAttribute('data-jid');
    if (st.selecionando) { if (st.marcadas[jid]) delete st.marcadas[jid]; else st.marcadas[jid] = true; desenharLista(); return; }
    abrir(jid);
  });
  $('wa-list').addEventListener('contextmenu', function (e) {
    var w = e.target.closest('.wa-item-wrap'); if (!w || st.selecionando) return;
    var mb = w.querySelector('[data-chat-menu]'); if (!mb) return;
    e.preventDefault(); mb.click();
  });
  $('wa-list').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    var itens = Array.prototype.slice.call($('wa-list').querySelectorAll('.wa-item, .wa-achada')), i = itens.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault(); var alvo = itens[e.key === 'ArrowDown' ? i + 1 : i - 1]; if (alvo) alvo.focus();
  });
  $('wa-filtros').addEventListener('click', function (e) {
    var b = e.target.closest('[data-filtro]'); if (!b) return;
    st.filtro = b.getAttribute('data-filtro'); st.marcadas = {};
    st.busca = ''; $('wa-busca').value = ''; st.achadas = [];
    try { localStorage.setItem('conversas-filtro', st.filtro); } catch (x) {}
    desenharLista();
  });
  $('wa-acoes').addEventListener('click', function (e) {
    var b = e.target.closest('[data-sel]'); if (!b) return;
    var a = b.getAttribute('data-sel');
    if (a === 'iniciar') { st.selecionando = true; st.marcadas = {}; }
    else if (a === 'cancelar') { st.selecionando = false; st.marcadas = {}; }
    else if (a === 'todas') { listaVisivel(placasPorChat()).forEach(function (c) { st.marcadas[c.jid] = true; }); }
    else if (a === 'aplicar') {
      var jids = Object.keys(st.marcadas), valor = st.filtro !== 'arquivadas';
      st.selecionando = false; st.marcadas = {};
      arquivar(jids, valor);
    }
    desenharLista();
  });
  $('wa-nova').addEventListener('click', abrirNovaConversa);
  $('wa-none').addEventListener('click', function (e) { if (e.target.closest('[data-nova]')) abrirNovaConversa(); });
  $('wa-mais').addEventListener('click', function (e) {
    var c = chatAtual(); if (!c) return;
    var it = opcoesConversa(c).filter(function (x) { return x.id !== 'placa'; });
    it.splice(1, 0, { id: 'procurar', txt: 'Procurar mensagens', ico: 'lupa' });
    it.push({ sep: true }, { id: 'antigas', txt: 'Buscar mensagens mais antigas', ico: 'relogio' });
    abrirMenu(e.currentTarget, it, function (op) {
      if (op === 'procurar') abrirPainelLado('busca');
      else if (op === 'antigas') pedirAntigas();
      else acaoConversa(c, op);
    });
  });
  $('wa-who').addEventListener('click', function () { if (st.painel === 'dados') fecharPainelLado(); else abrirPainelLado('dados'); });
  $('wa-procurar').addEventListener('click', function () { if (st.painel === 'busca') fecharPainelLado(); else abrirPainelLado('busca'); });
  $('wa-ligar').addEventListener('click', function (e) {
    if (e.currentTarget.getAttribute('aria-disabled') === 'true') { e.preventDefault(); CP.toast(e.currentTarget.title); return; }
    avisoLigar();
  });
  $('wa-ligar').addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.currentTarget.getAttribute('aria-disabled') === 'true') { e.preventDefault(); CP.toast(e.currentTarget.title); } });
  $('wa-anexar').addEventListener('click', function (e) {
    abrirMenu(e.currentTarget, [
      { id: 'midia', txt: 'Fotos e vídeos', ico: 'foto' }, { id: 'doc', txt: 'Documento', ico: 'doc' },
      { id: 'contato', txt: 'Contato', ico: 'contato' }, { id: 'local', txt: 'Localização', ico: 'local' }, { id: 'enquete', txt: 'Enquete', ico: 'enquete' }
    ], function (op) {
      if (op === 'midia' || op === 'doc') { var f = $('wa-arquivo'); f.accept = op === 'midia' ? 'image/*,video/*' : ''; f.click(); }
      else if (op === 'contato') abrirContato();
      else if (op === 'local') abrirLocalizacao();
      else if (op === 'enquete') abrirEnquete();
    });
  });
  $('wa-emoji-btn').addEventListener('click', function (e) {
    if (!$('wa-emojis').hidden) { fecharPops(true); return; }
    abrirEmojis(e.currentTarget, function (em) { inserirTexto(em); });
  });
  $('wa-arquivo').addEventListener('change', function (e) { adicionarAnexos(e.target.files); e.target.value = ''; });
  $('wa-anexo').addEventListener('click', function (e) {
    var b = e.target.closest('[data-anexo],[data-anexo-sel],[data-anexo-tirar]'); if (!b) return;
    if (b.hasAttribute('data-anexo-sel')) { salvarLegenda(); st.anexoSel = Number(b.getAttribute('data-anexo-sel')); $('wa-texto').value = st.anexos[st.anexoSel].legenda; desenharAnexos(); return; }
    if (b.hasAttribute('data-anexo-tirar')) {
      salvarLegenda(); var i = Number(b.getAttribute('data-anexo-tirar')), x = st.anexos.splice(i, 1)[0]; if (x && x.url) URL.revokeObjectURL(x.url);
      if (!st.anexos.length) { tirarAnexos(); $('wa-texto').value = ''; return; }
      st.anexoSel = Math.min(st.anexoSel >= i && st.anexoSel > 0 ? st.anexoSel - 1 : st.anexoSel, st.anexos.length - 1);
      $('wa-texto').value = st.anexos[st.anexoSel].legenda; desenharAnexos(); return;
    }
    var a = b.getAttribute('data-anexo');
    if (a === 'fechar') { tirarAnexos(); $('wa-texto').value = rascunhos[st.jid] || ''; ajustarAltura(); }
    else if (a === 'mais') { var f = $('wa-arquivo'); f.accept = ''; salvarLegenda(); f.click(); }
  });
  $('wa-anexo').addEventListener('change', function (e) { if (e.target.id === 'wa-comodoc') st.comoDoc = e.target.checked; });
  $('wa-cita').addEventListener('click', function (e) { if (e.target.closest('[data-cita]')) { limparCitaEdicao(); $('wa-texto').focus(); } });
  $('wa-gravando').addEventListener('click', function (e) {
    var b = e.target.closest('[data-grav]'); if (!b) return;
    var a = b.getAttribute('data-grav');
    if (a === 'descartar') { descartarGravacao(); $('wa-texto').focus(); }
    else if (a === 'parar') pararGravacao();
    else if (a === 'enviar') enviarGravacao();
  });
  $('wa-gravando').addEventListener('keydown', function (e) { if (e.key === 'Escape') { descartarGravacao(); $('wa-texto').focus(); } });
  $('wa-mic').addEventListener('click', iniciarGravacao);
  $('wa-texto').addEventListener('paste', function (e) {
    var fs = e.clipboardData && e.clipboardData.files;
    if (fs && fs.length) { e.preventDefault(); adicionarAnexos(fs); }
  });
  $('wa-texto').addEventListener('input', function () {
    ajustarAltura(); atualizarBotaoEnviar();
    if (st.anexos.length) salvarLegenda(); else if (!st.editando && st.jid) rascunhos[st.jid] = $('wa-texto').value;
    if ($('wa-texto').value.trim()) sinalDigitando();
  });
  var arrastos = 0;
  function temArquivos(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }
  $('wa-thread').addEventListener('dragenter', function (e) { if (!temArquivos(e)) return; e.preventDefault(); arrastos++; $('wa-soltar').hidden = false; });
  $('wa-thread').addEventListener('dragover', function (e) { if (temArquivos(e)) e.preventDefault(); });
  $('wa-thread').addEventListener('dragleave', function () { if (--arrastos <= 0) { arrastos = 0; $('wa-soltar').hidden = true; } });
  $('wa-thread').addEventListener('drop', function (e) { if (!temArquivos(e)) return; e.preventDefault(); arrastos = 0; $('wa-soltar').hidden = true; adicionarAnexos(e.dataTransfer.files); });
  // Arquivo que não baixou: avisa no lugar dele. O evento de erro só chega aqui na fase de captura.
  $('wa-msgs').addEventListener('error', function (e) {
    var el = e.target;
    if (!/^(IMG|AUDIO|VIDEO)$/.test(el.tagName) || el.classList.contains('wa-av-img')) return;
    var alvo = el.closest('.wa-foto, .wa-voz') || el, aviso = document.createElement('span');
    aviso.className = 'small wa-falha'; aviso.textContent = 'Não consegui baixar este arquivo. Veja no celular.';
    alvo.replaceWith(aviso);
  }, true);
  $('wa-qr').addEventListener('click', function (e) {
    if (e.target.id !== 'wa-reconectar') return;
    e.target.disabled = true;
    post('/api/whatsapp/reconectar', {}).catch(function () { e.target.disabled = false; });
  });
  function pedirAntigas() {
    st.avisoAntigas = 'Pedido enviado ao seu celular. Deixe-o ligado e com internet. As mensagens aparecem aqui se ele as tiver.'; desenharConversa();
    $('wa-msgs').scrollTop = 0;
    post('/api/historico', { jid: st.jid }).catch(function (x) { st.avisoAntigas = erroDe(x, 'Não consegui pedir as mensagens antigas. Tente de novo.'); desenharConversa(); });
  }
  $('wa-msgs').addEventListener('click', function (e) {
    var t = e.target, b;
    if ((b = t.closest('[data-ver]'))) { abrirVisor(b.getAttribute('data-ver')); return; }
    if ((b = t.closest('.wa-play'))) {
      var tp = tocador(b); if (!tp) return;
      Array.prototype.forEach.call($('wa-msgs').querySelectorAll('audio'), function (a) { if (a !== tp.audio) a.pause(); });
      if (tp.audio.paused) tp.audio.play().catch(function () {}); else tp.audio.pause();
      return;
    }
    if ((b = t.closest('.wa-vel'))) { var tv = tocador(b), vs = [1, 1.5, 2], nv = vs[(vs.indexOf(tv.audio.playbackRate) + 1) % 3]; tv.audio.playbackRate = nv; b.textContent = String(nv).replace('.', ',') + '×'; return; }
    if ((b = t.closest('.wa-onda'))) {
      var to = tocador(b), r = b.getBoundingClientRect(), p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      var pular = function () { if (isFinite(to.audio.duration)) { to.audio.currentTime = p * to.audio.duration; pintarTocador(to.box, to.audio); } };
      if (to.audio.readyState >= 1) pular(); else { to.audio.addEventListener('loadedmetadata', pular, { once: true }); to.audio.load(); }
      return;
    }
    if ((b = t.closest('[data-menu]'))) { var m = msgPorId(b.getAttribute('data-menu')); if (m) menuMensagem(m, b); return; }
    if ((b = t.closest('[data-reagir]'))) {
      var mr = msgPorId(b.getAttribute('data-reagir')); if (!mr) return;
      abrirMenu(b, [], function (op) { if (op.indexOf('emoji:') === 0) reagir(mr, op.slice(6)); else if (op === 'mais-emojis') { var cb = function (em) { reagir(mr, em); }; cb.fechar = true; abrirEmojis(b, cb); } },
        '<div class="wa-menu-reacoes" role="group" aria-label="Reagir">' + REACOES.map(function (em) { return '<button type="button" data-emoji-rapido="' + em + '" aria-label="Reagir com ' + em + '">' + em + '</button>'; }).join('') + '<button type="button" data-op="mais-emojis" aria-label="Mais emojis">' + ico('mais2') + '</button></div>');
      $('wa-menu').classList.add('so-reacoes');
      return;
    }
    if ((b = t.closest('[data-reacoes]'))) {
      var mm = msgPorId(b.getAttribute('data-reacoes')); if (!mm) return;
      var minha = mm.reacoes.filter(function (x) { return x.de_mim; })[0];
      abrirMenu(b, mm.reacoes.map(function (x, i) { return { id: 'r' + i, txt: x.emoji + '  ' + (x.de_mim ? 'Você' : x.nome || 'Contato') }; }).concat(minha ? [{ sep: true }, { id: 'tirar', txt: 'Tirar a minha reação', ico: 'fechar' }] : []),
        function (op) { if (op === 'tirar') reagir(mm, minha.emoji); });
      return;
    }
    if ((b = t.closest('[data-ir]'))) { irParaMsg(b.getAttribute('data-ir')); return; }
    if ((b = t.closest('[data-conversar]'))) { iniciarConversa(b.getAttribute('data-conversar')).catch(function (x) { CP.toast(x.erro); }); return; }
    if ((b = t.closest('[data-placa]'))) {
      var pl = b.getAttribute('data-placa'), ja = placasCadastradas()[pl], linha = b.closest('[data-id]');
      if (ja) CP.editar(ja.id); else levar(pl, linha ? msgPorId(linha.getAttribute('data-id')) : null);
      return;
    }
    if (t.closest('[data-antigas]')) pedirAntigas();
  });
  $('wa-msgs').addEventListener('contextmenu', function (e) {
    if (e.target.closest('a, audio, video')) return;
    var l = e.target.closest('.wa-linha'); if (!l) return;
    var bt = l.querySelector('[data-menu]'); if (!bt) return;
    e.preventDefault(); bt.click();
  });
  $('wa-descer').addEventListener('click', function () { var b = $('wa-msgs'); b.scrollTo({ top: b.scrollHeight, behavior: 'smooth' }); });
  new MutationObserver(function () { if ($('wa-menu').hidden) $('wa-menu').classList.remove('so-reacoes'); }).observe($('wa-menu'), { attributes: true, attributeFilter: ['hidden'] });
  $('wa-levar').addEventListener('click', function () { levar(''); });
  $('wa-voltar').addEventListener('click', function () {
    var era = st.jid; if (st.gravacao) descartarGravacao(); tirarAnexos(); limparCitaEdicao(); fecharPainelLado(); st.jid = null; desenharLista(); desenharStatus();
    var item = era && $('wa-list').querySelector('[data-jid="' + CSS.escape(era) + '"]'); if (item) item.focus();
  });
  $('wa-busca').addEventListener('input', function (e) { st.busca = e.target.value; buscarMensagens(); desenharLista(); });
  $('wa-busca').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { var f = $('wa-list').querySelector('.wa-item, .wa-achada'); if (f) { e.preventDefault(); f.focus(); } }
    if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.target.value = ''; st.busca = ''; st.achadas = []; desenharLista(); }
  });
  $('wa-form').addEventListener('submit', function (e) { e.preventDefault(); enviar(); });
  $('wa-texto').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); }
    else if (e.key === 'Escape' && (st.citando || st.editando)) { e.preventDefault(); limparCitaEdicao(); }
    else if (e.key === 'Escape' && st.anexos.length) { e.preventDefault(); tirarAnexos(); $('wa-texto').value = ''; }
    else if (e.key === 'ArrowUp' && !$('wa-texto').value) { // como no WhatsApp: seta para cima edita a última mensagem sua
      for (var i = st.msgs.length - 1; i >= 0; i--) if (st.msgs[i].de_mim) { if (podeEditar(st.msgs[i])) { e.preventDefault(); editar(st.msgs[i]); } break; }
    }
  });
  $('wa-sair').addEventListener('click', function () {
    if (!st.armadoSair) { st.armadoSair = true; desenharStatus(); return; }
    st.armadoSair = false;
    post('/api/whatsapp/desconectar', {}).catch(function () {});
  });
  document.addEventListener('pedidos-mudou', function () { desenharLista(); desenharConversa(); });
  document.addEventListener('keydown', function (e) {
    if ($('wa-view').hidden || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape' && st.painel && !e.defaultPrevented) { fecharPainelLado(); return; }
    if (e.ctrlKey && !e.shiftKey && (e.key === 'n' || e.key === 'N') && e.altKey) { e.preventDefault(); abrirNovaConversa(); }
  });

  /* Online enquanto a aba está aberta e em foco */
  var onlineTimer = 0, onlineAgora = false;
  function sinalOnline() {
    var on = conectado() && visivel() && document.hasFocus();
    if (on !== onlineAgora || on) post('/api/presenca', { online: on }).catch(function () {});
    onlineAgora = on;
    clearTimeout(onlineTimer); if (on) onlineTimer = setTimeout(sinalOnline, 50000);
    if (on && st.jid) { var c = chatAtual(); if (c && (c.nao_lidas || c.marcada_nao_lida)) post('/api/lida', { jid: st.jid }).catch(function () {}); }
  }
  window.addEventListener('focus', sinalOnline);
  window.addEventListener('blur', sinalOnline);
  document.addEventListener('visibilitychange', sinalOnline);
  new MutationObserver(function () { sinalOnline(); if (!$('wa-view').hidden && st.jid) desenharConversa(); }).observe($('wa-view'), { attributes: true, attributeFilter: ['hidden'] });
  // Quem parou de digitar sem avisar: some o "digitando…" depois de alguns segundos.
  setInterval(function () {
    var mudou = false;
    Object.keys(st.presenca).forEach(function (j) { var p = st.presenca[j]; if ((p.estado === 'digitando' || p.estado === 'gravando') && Date.now() - p.em > 12000 && !p.vencido) { p.vencido = true; mudou = true; } });
    if (mudou) { desenharLista(); var c = chatAtual(); if (c) desenharCabeca(c); }
  }, 3000);

  /* Eventos do servidor */
  // O primeiro aviso do servidor pode chegar antes deste arquivo carregar, então a situação também é pedida aqui.
  function carregarStatus() { return get('/api/whatsapp').then(function (w) { st.wa = w; desenharStatus(); }).catch(function () {}); }
  function ouvir(ev, nome, fn) { ev.addEventListener(nome, function (e) { var d; try { d = JSON.parse(e.data); } catch (x) { return; } fn(d); }); }
  // A conexão de eventos é refeita depois de digitar a senha: os ouvintes são ligados de novo a cada vez.
  function ligar(ev) {
    if (!ev) return;
    ouvir(ev, 'whatsapp', function (d) { var antes = st.wa.status; st.wa = d; desenharStatus(); if (antes !== d.status) { sinalOnline(); if (d.status === 'conectado' && st.jid) post('/api/presenca/assinar', { jid: st.jid }).catch(function () {}); } });
    ouvir(ev, 'mensagens', function (d) {
      var jids = d.jids || [];
      carregarChats().catch(function () {});
      if (st.jid && (!jids.length || jids.indexOf(st.jid) >= 0)) {
        carregarMsgs().catch(function () {});
        if (jids.indexOf(st.jid) >= 0 && visivel() && document.hasFocus()) post('/api/lida', { jid: st.jid }).catch(function () {});
      }
    });
    ouvir(ev, 'nova', function (d) {
      var c = chatPorJid(d.jid);
      // Mensagem chegou: "digitando" acaba para quem mandou.
      if (st.presenca[d.jid]) { st.presenca[d.jid].estado = 'online'; st.presenca[d.jid].em = Date.now(); }
      if (d.silenciada || silenciada(c)) return;
      if (d.jid === st.jid && visivel() && document.hasFocus()) return;
      bip('nova');
    });
    ouvir(ev, 'presenca', function (d) {
      if (!d || !d.jid) return;
      var c = chatPorJid(d.jid), ant = st.presenca[d.jid] || {};
      st.presenca[d.jid] = { estado: d.estado === 'offline' ? 'offline' : d.estado, nome: d.nome || ant.nome || '', autor: d.autor, visto_ts: d.visto_ts || (d.estado === 'offline' ? Math.floor(Date.now() / 1000) : ant.visto_ts || 0), em: Date.now() };
      if (c && c.grupo && d.estado === 'online') st.presenca[d.jid].estado = 'nada';
      desenharLista(); if (st.jid === d.jid && c) desenharCabeca(c);
    });
    ouvir(ev, 'chamada', mostrarChamada);
    ouvir(ev, 'foto', function (d) { if (!d || !d.jid) return; delete st.semFoto[d.jid]; st.fotoV[d.jid] = Date.now(); desenharLista(); var c = chatAtual(); if (c) desenharCabeca(c); });
    ev.addEventListener('open', function () { carregarChats().catch(function () {}); carregarStatus(); carregarMsgs().catch(function () {}); });
  }
  ligar(window.eventosControle);
  document.addEventListener('eventos-novos', function () { ligar(window.eventosControle); });
  setInterval(function () {
    if (document.visibilityState !== 'visible') return;
    carregarChats().catch(function () {});
    if (st.jid) carregarMsgs().catch(function () {});
  }, 30000);
  carregarChats().catch(function () {});
  carregarStatus();
  atualizarBotaoEnviar();
})();
