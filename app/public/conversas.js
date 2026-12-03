// Aba Conversas: lista, mensagens, envio manual e criação de pedido (placa) a partir da conversa.
(function () {
  var CP = window.ControlePlacas, esc = CP.esc, $ = function (id) { return document.getElementById(id); };
  var LIMITE_ANEXO = 50 * 1024 * 1024;
  var FILTROS = [['todas', 'Todas'], ['novas', 'Sem placa'], ['consulta', 'Consulta'], ['retirada', 'Retirada'], ['pagamento', 'Pagamento'], ['concluido', 'Concluídas'], ['arquivadas', 'Arquivadas']];
  var st = { wa: { status: 'conectando' }, chats: [], jid: null, msgs: [], busca: '', armadoSair: false, enviando: false, filtro: 'todas', selecionando: false, marcadas: {}, anexo: null, extras: {}, pintado: { jid: null, itens: [], topo: '' } };
  try { var salvo = localStorage.getItem('conversas-filtro'); if (FILTROS.some(function (f) { return f[0] === salvo; })) st.filtro = salvo; } catch (e) {}

  $('wa-view').innerHTML =
    '<div class="wa-grid" id="wa-grid">' +
      '<aside class="wa-side"><div class="wa-side-head"><span id="wa-status" class="wa-status"></span><button class="link" id="wa-sair" type="button" hidden>Desconectar</button></div>' +
      '<input type="search" id="wa-busca" aria-label="Buscar conversa" placeholder="Buscar em todas as conversas"><div class="chips wa-filtros" id="wa-filtros" role="group" aria-label="Separar conversas"></div><div class="wa-acoes" id="wa-acoes"></div><div class="wa-list" id="wa-list"></div></aside>' +
      '<section class="wa-main" id="wa-main">' +
        '<div class="wa-qr" id="wa-qr" hidden></div>' +
        '<div class="wa-none" id="wa-none" hidden>Escolha uma conversa para ver as mensagens.</div>' +
        '<div class="wa-thread" id="wa-thread" hidden>' +
          '<header class="wa-head"><button class="link wa-back" id="wa-voltar" type="button">‹ Conversas</button>' +
            '<div class="wa-who"><strong id="wa-nome"></strong><span class="small" id="wa-fone"></span></div>' +
            '<button class="btn" id="wa-arquivar" type="button"></button><button class="btn primary" id="wa-levar" type="button" title="Criar um pedido com a placa e o telefone desta conversa">+ Nova placa</button>' +
            '<div class="wa-linked" id="wa-linked"></div></header>' +
          '<div class="wa-msgs" id="wa-msgs" aria-live="polite"></div>' +
          '<div class="wa-anexo" id="wa-anexo" hidden></div><form class="wa-compose" id="wa-form"><input type="file" id="wa-arquivo" hidden><button class="btn" id="wa-anexar" type="button">Anexar</button><textarea id="wa-texto" rows="1" aria-label="Mensagem" placeholder="Escreva uma mensagem"></textarea><button class="btn primary" id="wa-enviar" type="submit">Enviar</button></form>' +
          '<p class="error wa-erro" id="wa-erro" role="alert" hidden></p>' +
        '</div>' +
      '</section>' +
    '</div>' +
    '<dialog class="wa-zoom" id="wa-zoom"><img id="wa-zoom-img" alt="Foto ampliada"><div class="wa-zoom-acoes"><a class="btn" id="wa-zoom-baixar" href="#" download="foto">Baixar</a><button class="btn primary" id="wa-zoom-fechar" type="button">Fechar</button></div></dialog>';

  function get(url) { return fetch(url).then(function (r) { if (!r.ok) throw r; return r.json(); }); }
  function post(url, corpo) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw j; return j; }); });
  }
  function chatAtual() { return st.chats.filter(function (c) { return c.jid === st.jid; })[0] || null; }
  function hora(ts) {
    var d = new Date(ts * 1000), hoje = new Date();
    return d.toDateString() === hoje.toDateString() ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  function placasCadastradas() { var o = {}; CP.pedidos().forEach(function (r) { o[r.placa] = r; }); return o; }
  function destacar(texto) {
    var cad = placasCadastradas(), saida = '', ult = 0;
    window.acharPlacas(texto).forEach(function (a) {
      var p = a.placa;
      saida += esc(texto.slice(ult, a.inicio)) + '<button class="wa-plate' + (cad[p] ? ' ok' : '') + '" type="button" data-placa="' + esc(p) + '" title="' + (cad[p] ? 'Já tem pedido (' + esc(CP.nomeColuna(cad[p].coluna)) + '). Clique para abrir.' : 'Criar um pedido com esta placa') + '">' + esc(a.original.toUpperCase()) + (cad[p] ? ' ✓' : ' +') + '</button>';
      ult = a.fim;
    });
    return saida + esc(texto.slice(ult));
  }
  function levar(placa) {
    var c = chatAtual(); if (!c) return;
    var ehNumero = /^\+?[\d\s()-]+$/.test(c.nome || ''), rv = CP.revendaPorFone(c.telefone);
    CP.abrirNovo({ placa: placa || ultimaPlaca(), revenda: rv ? rv.nome : (ehNumero ? '' : c.nome || ''), telefone: c.telefone || '', jid: c.jid });
  }
  CP.levarDaConversa = function () { if (chatAtual()) levar(''); else CP.abrirNovo({}); };
  function ultimaPlaca() {
    for (var i = st.msgs.length - 1; i >= 0; i--) {
      var a = window.acharPlacas(st.msgs[i].texto);
      if (a.length) return a[a.length - 1].placa;
    }
    return '';
  }

  function desenharStatus() {
    var s = st.wa.status, nomes = { conectando: 'Conectando…', reconectando: 'Reconectando…', qr: 'Aguardando QR Code', conectado: 'Conectado', desligado: 'WhatsApp desligado', substituido: 'Aberto em outro computador' };
    $('wa-status').textContent = (nomes[s] || s) + (s === 'conectado' && st.wa.sync != null ? ' · buscando histórico ' + st.wa.sync + '%' : '');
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
  }
  /* Separação das conversas */
  function placasPorChat() {
    var porJid = {}, porFone = {}, saida = {};
    st.chats.forEach(function (c) { porJid[c.jid] = true; var k = chaveFone(c.telefone); if (k && !porFone[k]) porFone[k] = c.jid; });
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
    if (f === 'novas') return !placas.length;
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
  function desenharLista() {
    var mapa = placasPorChat(), lista = listaVisivel(mapa);
    desenharFiltros(mapa); desenharAcoes(lista);
    $('wa-list').innerHTML = lista.length ? lista.map(function (c) {
      var tag = etiqueta(c, mapa[c.jid] || []), marcada = !!st.marcadas[c.jid];
      return '<button class="wa-item' + (c.jid === st.jid ? ' sel' : '') + (marcada ? ' marcada' : '') + '" type="button" data-jid="' + esc(c.jid) + '"' + (st.selecionando ? ' aria-pressed="' + marcada + '"' : '') + '>' + (tag ? '<span class="wa-tag">' + esc(tag) + '</span>' : '') + '<span class="wa-item-top"><strong>' + (st.selecionando ? (marcada ? '☑ ' : '☐ ') : '') + (esc(c.nome || c.telefone) || 'Contato sem nome') + '</strong><span class="small">' + hora(c.ultima_ts) + '</span></span><span class="wa-item-bot"><span class="small wa-prev">' + esc(c.ultima_txt) + '</span>' + (c.nao_lidas ? '<b class="wa-badge">' + c.nao_lidas + '</b>' : '') + '</span></button>';
    }).join('') : '<p class="hint wa-vazio">' + (st.chats.length ? 'Nenhuma conversa encontrada.' : 'As conversas aparecem aqui depois de conectar o WhatsApp.') + '</p>';
  }
  function desenharConversa() {
    var c = chatAtual(); if (!c) return;
    var box = $('wa-msgs'), noFim = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    $('wa-nome').textContent = c.nome || c.telefone || 'Contato sem nome';
    $('wa-fone').textContent = c.nome ? c.telefone || '' : '';
    var ligadas = placasPorChat()[c.jid] || [];
    $('wa-arquivar').textContent = c.arquivada ? 'Tirar do arquivo' : 'Arquivar';
    $('wa-linked').innerHTML = ligadas.map(function (r) { return '<span class="wa-chip"><button class="plate" type="button" data-editar-id="' + esc(r.id) + '" title="Abrir o pedido desta placa">' + CP.placaHtml(r.placa) + '</button> ' + esc(CP.nomeColuna(r.coluna)) + '</span>'; }).join('');
    var topo = st.msgs.length ? '<div class="wa-antigas" id="wa-topo"><button class="link" type="button" data-antigas="1">Buscar mensagens mais antigas</button>' + (st.avisoAntigas ? '<span class="small">' + esc(st.avisoAntigas) + '</span>' : '') + '</div>' : '';
    // Só acrescenta o que é novo, para um áudio tocando não ser interrompido quando chega mensagem.
    var itens = st.msgs.map(htmlMensagem), p = st.pintado;
    var soAcrescentar = p.jid === c.jid && p.itens.length > 0 && p.itens.length <= itens.length && p.itens.every(function (h, i) { return h === itens[i]; });
    if (soAcrescentar) {
      if (p.topo !== topo && $('wa-topo')) $('wa-topo').outerHTML = topo;
      if (itens.length > p.itens.length) box.insertAdjacentHTML('beforeend', itens.slice(p.itens.length).join(''));
    } else {
      box.innerHTML = topo + (itens.length ? itens.join('') : '<p class="hint wa-vazio">Sem mensagens salvas nesta conversa.</p>');
    }
    st.pintado = { jid: c.jid, itens: itens, topo: topo };
    if (noFim) box.scrollTop = box.scrollHeight;
  }
  function urlMidia(m) { return '/api/midia?jid=' + encodeURIComponent(st.jid) + '&id=' + encodeURIComponent(m.id); }
  var PREFIXO_MIDIA = /^\[(Foto|Vídeo|Áudio|Figurinha|Documento)\]\s*/;
  function htmlMensagem(m) {
    var corpo = '', texto = m.texto, u = esc(urlMidia(m));
    if (m.midia_tipo) {
      texto = texto.replace(PREFIXO_MIDIA, '');
      if (m.midia_tipo === 'imagem') corpo = '<button class="wa-foto" type="button" data-foto="' + u + '" aria-label="Ampliar foto"><img class="wa-img" src="' + u + '" loading="lazy" alt="Foto"></button>';
      else if (m.midia_tipo === 'figurinha') corpo = '<img class="wa-fig" src="' + u + '" loading="lazy" alt="Figurinha">';
      else if (m.midia_tipo === 'audio') corpo = '<audio class="wa-audio" controls preload="none" src="' + u + '"></audio>';
      else if (m.midia_tipo === 'video') corpo = '<video class="wa-vid" controls preload="none" src="' + u + '"></video>';
      else { corpo = '<a class="wa-doc" href="' + u + '&amp;baixar=1" download="' + esc(texto || 'documento') + '">Baixar ' + esc(texto || 'documento') + '</a>'; texto = ''; }
    } else if (PREFIXO_MIDIA.test(texto)) {
      corpo = '<span class="small wa-falha">Arquivo antigo: veja no celular.</span>';
    }
    return '<div class="wa-msg ' + (m.de_mim ? 'eu' : 'cli') + (m.pendente ? ' pendente' : '') + '">' + corpo + (texto ? '<span class="wa-txt">' + destacar(texto) + '</span>' : '') + '<time class="wa-time">' + hora(m.ts) + (m.pendente ? ' <span title="Sendo gravada neste computador." aria-label="Gravando">🕓</span>' : '') + '</time></div>';
  }
  function carregarChats() {
    return get('/api/chats').then(function (l) {
      // Conversa aberta pelo cartão que ainda não tem mensagens fica na lista até chegar a primeira.
      Object.keys(st.extras).forEach(function (j) { if (l.some(function (c) { return c.jid === j; })) delete st.extras[j]; else l = l.concat(st.extras[j]); });
      st.chats = l; desenharLista(); desenharStatus(); document.dispatchEvent(new Event('chats-mudou')); });
  }
  function carregarMsgs() {
    if (!st.jid) return Promise.resolve();
    var jid = st.jid;
    return get('/api/mensagens?jid=' + encodeURIComponent(jid)).then(function (l) { if (st.jid === jid) { st.msgs = l; desenharConversa(); } });
  }
  function abrir(jid) {
    tirarAnexo();
    st.jid = jid; st.msgs = []; st.avisoAntigas = ''; st.pintado = { jid: null, itens: [], topo: '' }; $('wa-msgs').innerHTML = ''; $('wa-erro').hidden = true;
    desenharLista(); desenharStatus(); desenharConversa();
    carregarMsgs().then(function () { var b = $('wa-msgs'); b.scrollTop = b.scrollHeight; });
    var c = chatAtual(); if (c && c.nao_lidas) post('/api/lida', { jid: jid }).catch(function () {});
  }
  /* Anexos: só saem quando você clica em Enviar */
  function tamanhoTxt(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function tirarAnexo() {
    if (st.anexo && st.anexo.url) URL.revokeObjectURL(st.anexo.url);
    st.anexo = null; $('wa-anexo').hidden = true; $('wa-anexo').innerHTML = ''; $('wa-arquivo').value = '';
    $('wa-texto').placeholder = 'Escreva uma mensagem';
  }
  function escolherAnexo(arquivo) {
    if (!arquivo || !st.jid) return;
    $('wa-erro').hidden = true;
    if (arquivo.size > LIMITE_ANEXO) { $('wa-erro').textContent = 'Este arquivo passa de 50 MB e não pode ser enviado por aqui.'; $('wa-erro').hidden = false; return; }
    tirarAnexo();
    var ehImagem = /^image\/(jpeg|png|webp)$/.test(arquivo.type);
    st.anexo = { arquivo: arquivo, url: ehImagem ? URL.createObjectURL(arquivo) : '' };
    $('wa-anexo').innerHTML = (ehImagem ? '<img src="' + st.anexo.url + '" alt="Prévia do anexo">' : '') +
      '<span class="wa-anexo-info"><strong>' + esc(arquivo.name || 'Imagem colada') + '</strong><span class="small">' + tamanhoTxt(arquivo.size) + ' · ainda não enviado</span></span>' +
      '<button class="link" type="button" id="wa-anexo-tirar">Remover</button>';
    $('wa-anexo').hidden = false;
    $('wa-texto').placeholder = 'Legenda (opcional)';
    $('wa-texto').focus();
  }
  function enviarAnexo() {
    var t = $('wa-texto'), legenda = t.value.trim(), arq = st.anexo.arquivo;
    if (legenda.length > 1024) { $('wa-erro').textContent = 'A legenda pode ter até 1024 letras.'; $('wa-erro').hidden = false; return; }
    st.enviando = true; $('wa-enviar').disabled = true; $('wa-erro').hidden = true;
    var url = '/api/enviar-midia?jid=' + encodeURIComponent(st.jid) + '&nome=' + encodeURIComponent(arq.name || 'imagem.png') + '&legenda=' + encodeURIComponent(legenda);
    fetch(url, { method: 'POST', headers: { 'Content-Type': arq.type || 'application/octet-stream' }, body: arq })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw j; }); })
      .then(function () { t.value = ''; tirarAnexo(); var b = $('wa-msgs'); b.scrollTop = b.scrollHeight; })
      .catch(function (e) { $('wa-erro').textContent = (e && e.erro) || 'O arquivo não foi enviado. Confira a conexão e tente de novo.'; $('wa-erro').hidden = false; })
      .then(function () { st.enviando = false; $('wa-enviar').disabled = false; t.focus(); });
  }
  function enviar() {
    var t = $('wa-texto'), texto = t.value.trim();
    if (st.anexo && !st.enviando && st.jid) { enviarAnexo(); return; }
    if (!texto || st.enviando || !st.jid) return;
    st.enviando = true; $('wa-enviar').disabled = true; $('wa-erro').hidden = true;
    post('/api/enviar', { jid: st.jid, texto: texto }).then(function () {
      t.value = ''; var b = $('wa-msgs'); b.scrollTop = b.scrollHeight;
    }).catch(function (e) {
      $('wa-erro').textContent = (e && e.erro) || 'A mensagem não foi enviada. Confira a conexão e tente de novo.'; $('wa-erro').hidden = false;
    }).then(function () { st.enviando = false; $('wa-enviar').disabled = false; t.focus(); });
  }

  /* Ligação entre placas e conversas */
  function chaveFone(txt) {
    var d = String(txt || '').replace(/\D/g, '');
    if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2);
    return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : '';
  }
  function chatDaPlaca(r) {
    var porJid = st.chats.filter(function (c) { return r.jid && c.jid === r.jid; })[0];
    if (porJid) return porJid;
    var chave = chaveFone(r.telefone);
    return chave ? st.chats.filter(function (c) { return chaveFone(c.telefone) === chave; })[0] || null : null;
  }
  CP.chats = function () { return st.chats; };
  CP.infoChat = function (r) {
    var c = chatDaPlaca(r);
    return c ? { ts: c.ultima_cliente_ts || 0, naoLidas: c.nao_lidas || 0 } : null;
  };
  function vincular(r, jid) { if (r.id && r.jid !== jid) CP.atualizar(r.id, { jid: jid }).catch(function () {}); }
  CP.abrirConversa = function (r) {
    var c = chatDaPlaca(r);
    if (c) { vincular(r, c.jid); CP.irParaConversas(); abrir(c.jid); return; }
    if (!chaveFone(r.telefone)) { CP.toast('Esta placa não tem telefone. Clique no cartão e coloque o WhatsApp da revenda.'); return; }
    get('/api/whatsapp/resolver?telefone=' + encodeURIComponent(String(r.telefone).replace(/\D/g, ''))).then(function (j) {
      if (!j || !j.jid) throw {};
      vincular(r, j.jid);
      if (!st.chats.some(function (x) { return x.jid === j.jid; })) {
        st.extras[j.jid] = { jid: j.jid, nome: r.revenda || '', telefone: CP.fmtFone(r.telefone), ultima_ts: Math.floor(Date.now() / 1000), ultima_txt: 'Conversa nova', nao_lidas: 0 };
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
    var b = e.target.closest('[data-jid]'); if (!b) return;
    var jid = b.getAttribute('data-jid');
    if (st.selecionando) { if (st.marcadas[jid]) delete st.marcadas[jid]; else st.marcadas[jid] = true; desenharLista(); return; }
    abrir(jid);
  });
  $('wa-filtros').addEventListener('click', function (e) {
    var b = e.target.closest('[data-filtro]'); if (!b) return;
    st.filtro = b.getAttribute('data-filtro'); st.marcadas = {};
    st.busca = ''; $('wa-busca').value = '';
    try { localStorage.setItem('conversas-filtro', st.filtro); } catch (x) {}
    desenharLista();
  });
  function arquivar(jids, valor) {
    return post('/api/arquivar', { jids: jids, arquivada: valor }).then(function () {
      CP.toast(valor ? (jids.length === 1 ? 'Conversa arquivada.' : jids.length + ' conversas arquivadas.') + ' Voltam sozinhas se o cliente escrever.' : 'De volta à lista.');
    }).catch(function (x) { CP.toast((x && x.erro) || 'Não consegui arquivar. Tente de novo.'); });
  }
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
  $('wa-arquivar').addEventListener('click', function () { var c = chatAtual(); if (c) arquivar([c.jid], !c.arquivada); });
  $('wa-anexar').addEventListener('click', function () { $('wa-arquivo').click(); });
  $('wa-arquivo').addEventListener('change', function (e) { escolherAnexo(e.target.files[0]); });
  $('wa-anexo').addEventListener('click', function (e) { if (e.target.id === 'wa-anexo-tirar') tirarAnexo(); });
  $('wa-texto').addEventListener('paste', function (e) {
    var f = e.clipboardData && e.clipboardData.files && e.clipboardData.files[0];
    if (f) { e.preventDefault(); escolherAnexo(f); }
  });
  $('wa-thread').addEventListener('dragover', function (e) { e.preventDefault(); });
  $('wa-thread').addEventListener('drop', function (e) { e.preventDefault(); escolherAnexo(e.dataTransfer.files[0]); });
  // Arquivo que não baixou: avisa no lugar dele. O evento de erro só chega aqui na fase de captura.
  $('wa-msgs').addEventListener('error', function (e) {
    var el = e.target;
    if (!/^(IMG|AUDIO|VIDEO)$/.test(el.tagName)) return;
    var alvo = el.closest('.wa-foto') || el, aviso = document.createElement('span');
    aviso.className = 'small wa-falha'; aviso.textContent = 'Não consegui baixar este arquivo. Veja no celular.';
    alvo.replaceWith(aviso);
  }, true);
  $('wa-qr').addEventListener('click', function (e) {
    if (e.target.id !== 'wa-reconectar') return;
    e.target.disabled = true;
    post('/api/whatsapp/reconectar', {}).catch(function () { e.target.disabled = false; });
  });
  $('wa-zoom-fechar').addEventListener('click', function () { $('wa-zoom').close(); });
  $('wa-zoom').addEventListener('click', function (e) { if (e.target === $('wa-zoom')) $('wa-zoom').close(); });
  $('wa-msgs').addEventListener('click', function (e) {
    var foto = e.target.closest('[data-foto]');
    if (foto) {
      var u = foto.getAttribute('data-foto');
      $('wa-zoom-img').src = u; $('wa-zoom-baixar').href = u + '&baixar=1';
      $('wa-zoom').showModal();
      return;
    }
    var b = e.target.closest('[data-placa]');
    if (b) {
      var p = b.getAttribute('data-placa'), ja = placasCadastradas()[p];
      if (ja) CP.editar(ja.id); else levar(p);
      return;
    }
    if (!e.target.closest('[data-antigas]')) return;
    st.avisoAntigas = 'Pedido enviado ao seu celular. Deixe-o ligado e com internet. As mensagens aparecem aqui se ele as tiver.'; desenharConversa();
    post('/api/historico', { jid: st.jid }).catch(function (x) { st.avisoAntigas = (x && x.erro) || 'Não consegui pedir as mensagens antigas. Tente de novo.'; desenharConversa(); });
  });
  $('wa-levar').addEventListener('click', function () { levar(''); });
  $('wa-voltar').addEventListener('click', function () { tirarAnexo(); st.jid = null; desenharLista(); desenharStatus(); });
  $('wa-busca').addEventListener('input', function (e) { st.busca = e.target.value; desenharLista(); });
  $('wa-form').addEventListener('submit', function (e) { e.preventDefault(); enviar(); });
  $('wa-texto').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });
  $('wa-sair').addEventListener('click', function () {
    if (!st.armadoSair) { st.armadoSair = true; desenharStatus(); return; }
    st.armadoSair = false;
    post('/api/whatsapp/desconectar', {}).catch(function () {});
  });
  document.addEventListener('pedidos-mudou', function () { desenharLista(); desenharConversa(); });

  /* Eventos do servidor */
  // O primeiro aviso do servidor pode chegar antes deste arquivo carregar, então a situação também é pedida aqui.
  function carregarStatus() { return get('/api/whatsapp').then(function (w) { st.wa = w; desenharStatus(); }).catch(function () {}); }
  // A conexão de eventos é refeita depois de digitar a senha: os ouvintes são ligados de novo a cada vez.
  function ligar(ev) {
  ev.addEventListener('whatsapp', function (e) { st.wa = JSON.parse(e.data); desenharStatus(); });
  ev.addEventListener('mensagens', function (e) {
    var d = JSON.parse(e.data);
    carregarChats();
    if (st.jid && (!d.jids.length || d.jids.indexOf(st.jid) >= 0)) {
      carregarMsgs();
      if (d.jids.indexOf(st.jid) >= 0 && !$('wa-view').hidden && document.visibilityState === 'visible') post('/api/lida', { jid: st.jid }).catch(function () {});
    }
  });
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
})();
