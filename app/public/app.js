// PlacaCheco: quadro de pedidos (placas), formulário, senha e backup.
// A aba Conversas fica em conversas.js e usa window.ControlePlacas para falar com esta tela.
(function () {
  'use strict';
  var COLUNAS = [
    { id: 'consulta', nome: 'Pendentes - Consulta', curto: 'Consulta' },
    { id: 'retirada', nome: 'Pendentes - Retirada', curto: 'Retirada' },
    { id: 'pagamento', nome: 'Pendentes - Pagamento', curto: 'Pagamento' },
    { id: 'concluido', nome: 'Concluído', curto: 'Concluído' }
  ];
  var IDS_COL = COLUNAS.map(function (c) { return c.id; });
  var VIEWS = [
    { id: 'kanban', nome: 'Placas', sub: 'Arraste os cartões entre as colunas ou use as setas do cartão' },
    { id: 'conversas', nome: 'Conversas', sub: 'WhatsApp ligado às placas' },
    { id: 'aparencia', nome: 'Aparência', sub: 'Tema, vidro da janela e cor de destaque' }
  ];
  var ICONS = {
    kanban: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
    conversas: '<path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9.5A1.5 1.5 0 0 1 19 17H9.5L5 20.5V17h0A1.5 1.5 0 0 1 3.5 15.5V6A1.5 1.5 0 0 1 5 4.5z"/>',
    aparencia: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.9 1.8-1.8 0-1.3-1.1-1.6-1.1-2.7 0-.9.7-1.5 1.6-1.5h2.2a4 4 0 0 0 4-4C20.5 6.6 16.7 3.5 12 3.5z"/><circle cx="7.8" cy="11" r="1.2"/><circle cx="10.5" cy="7.3" r="1.2"/><circle cx="15" cy="7.6" r="1.2"/>',
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    lua: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    zap: '<path d="M4 20l1.3-4A8 8 0 1 1 8.4 19z"/><path d="M9 9.5c0 2.8 2.2 5 5 5l1-1.4-1.6-.9-.9.8c-1-.5-1.9-1.4-2.4-2.4l.8-.9-.9-1.6z"/>',
    alerta: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.3"/>',
    esq: '<path d="M15 6l-6 6 6 6"/>',
    dir: '<path d="M9 6l6 6-6 6"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/>'
  };
  function icon(n) { return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[n] + '</svg>'; }

  var state = {
    pedidos: [], totais: { faturado: 0, lucro: 0, repasse: 0, concluidos: 0 }, revendas: [],
    view: 'kanban', q: '', loaded: false, stale: false, wa: { status: 'desligado' },
    arrastando: null, pendente: false, conta: null, sessao: null, focoId: null, lucroAntes: null,
    dados: { pendentes: 0, ultimoBackup: null, erroBackup: '', externa: false, problemas: 0 }
  };
  try { var v = localStorage.getItem('kanban-view'); if (VIEWS.some(function (x) { return x.id === v; })) state.view = v; } catch (e) {}
  var editingId = null, delArmed = false, toastTimer = 0, formJid = '', salvando = false;
  var $ = function (id) { return document.getElementById(id); };

  /* Utilidades */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function brl(c) { return ((c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function brlCurto(c) { var v = (c || 0) / 100; return Math.abs(v) < 10000 ? brl(c).replace(/,00$/, '') : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 }); }
  function dec(c) { return ((c || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtDataHora(ts) { return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  function quandoFoi(iso) {
    var d = new Date(iso), h = new Date(), hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === h.toDateString()) return 'hoje ' + hora;
    if (new Date(h.getTime() - 86400000).toDateString() === d.toDateString()) return 'ontem ' + hora;
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' + hora;
  }
  function fmtPlate(p) { return /^[A-Z]{3}\d{4}$/.test(p) ? p.slice(0, 3) + '-' + p.slice(3) : p; }
  function placaHtml(p) {
    var antiga = /^[A-Z]{3}\d{4}$/.test(p);
    return '<span class="pl ' + (antiga ? 'pl-antiga' : 'pl-mercosul') + '" role="img" aria-label="Placa ' + esc(fmtPlate(p)) + '">' + (antiga ? '' : '<span class="pl-faixa"><i class="pl-bandeira"></i>BRASIL</span>') + '<span class="pl-num">' + esc(fmtPlate(p)) + '</span></span>';
  }
  function fmtFone(t) {
    var d = String(t || '').replace(/\D/g, '');
    if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2);
    if (d.length === 11) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7);
    if (d.length === 10) return '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6);
    return String(t || '');
  }
  function parseBRL(txt) {
    var s = String(txt || '').replace(/[R$\s]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (!/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    return Math.round(parseFloat(s) * 100);
  }
  function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); }
  function chaveFone(txt) {
    var d = String(txt || '').replace(/\D/g, '');
    if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2);
    return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : '';
  }
  function colunaDe(id) { for (var i = 0; i < COLUNAS.length; i++) if (COLUNAS[i].id === id) return COLUNAS[i]; return COLUNAS[0]; }
  function lucroDe(p) { return (p.pago || 0) - (p.custo || 0) - (p.repasse || 0); }
  function calcTotais(lista) {
    var t = { faturado: 0, lucro: 0, repasse: 0, concluidos: 0 };
    lista.forEach(function (p) {
      if (p.coluna !== 'concluido') return;
      t.faturado += p.pago || 0; t.repasse += p.repasse || 0; t.lucro += lucroDe(p); t.concluidos++;
    });
    return t;
  }
  function bate(p, q) {
    if (!q) return true;
    var qp = q.replace(/[-\s.]/g, '');
    if (qp && norm(p.placa).indexOf(qp) >= 0) return true;
    var dq = q.replace(/\D/g, '');
    if (dq.length >= 3 && String(p.telefone || '').replace(/\D/g, '').indexOf(dq) >= 0) return true;
    return norm(p.revenda).indexOf(q) >= 0 || norm(p.obs).indexOf(q) >= 0;
  }
  function porOrdem(a, b) { return (a.ordem || 0) - (b.ordem || 0) || String(b.atualizado_em || '').localeCompare(String(a.atualizado_em || '')); }
  function daColuna(id) { return state.pedidos.filter(function (p) { return p.coluna === id; }).sort(porOrdem); }

  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 4000); }
  function copyText(text, okMsg) {
    function fallback() { $('copy-box').value = text; $('dlg-copy').showModal(); $('copy-box').select(); }
    if (!navigator.clipboard) { fallback(); return; }
    navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
  }

  /* Servidor */
  var ERRO_SALVAR = 'Não consegui salvar. Confira se o programa está aberto e tente de novo.';
  function chamar(metodo, url, corpo) {
    return fetch(url, { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : undefined, body: corpo ? JSON.stringify(corpo) : undefined })
      .then(function (r) {
        if (r.status === 401) { mostrarLogin(); throw { status: 401 }; }
        if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw { status: r.status, erro: j.erro }; });
        return r.json();
      });
  }
  var api = {
    lista: function () { return chamar('GET', '/api/pedidos'); },
    criar: function (d) { return chamar('POST', '/api/pedidos', d); },
    atualizar: function (id, d) { return chamar('POST', '/api/pedidos/atualizar', Object.assign({ id: id }, d)); },
    mover: function (id, coluna, ordem) { return chamar('POST', '/api/pedidos/mover', { id: id, coluna: coluna, ordem: ordem }); },
    excluir: function (id) { return chamar('POST', '/api/pedidos/excluir', { id: id }); },
    revendas: function () { return chamar('GET', '/api/revendas'); }
  };
  function byId(id) { for (var i = 0; i < state.pedidos.length; i++) if (state.pedidos[i].id === id) return state.pedidos[i]; return null; }
  function trocarLocal(p) {
    if (!p || !p.id) return;
    var achou = false;
    state.pedidos = state.pedidos.map(function (x) { if (x.id === p.id) { achou = true; return p; } return x; });
    if (!achou) state.pedidos.push(p);
  }

  /* Menu lateral */
  function chats() { return CP.chats ? CP.chats() : []; }
  function renderNav() {
    var abertos = state.pedidos.filter(function (p) { return p.coluna !== 'concluido'; }).length;
    var naoLidas = chats().filter(function (c) { return !c.arquivada; }).reduce(function (t, c) { return t + (c.nao_lidas || 0); }, 0);
    var badges = { kanban: abertos, conversas: naoLidas };
    $('nav').innerHTML = VIEWS.map(function (v) {
      var b = badges[v.id] ? '<b class="nav-badge' + (v.id === 'conversas' ? ' hot' : '') + '" title="' + (v.id === 'kanban' ? 'placas pendentes' : 'mensagens não lidas') + '">' + badges[v.id] + '</b>' : '';
      return '<button class="nav-item" type="button" data-nav="' + v.id + '" aria-current="' + (state.view === v.id ? 'page' : 'false') + '">' + icon(v.id) + '<span>' + v.nome + '</span>' + b + '</button>';
    }).join('');
    var s = state.wa.status, nomes = { conectando: 'Conectando…', reconectando: 'Reconectando…', qr: 'Ler QR Code', conectado: 'Conectado', desligado: 'Desligado', substituido: 'Aberto em outro PC' };
    $('wa-pill').innerHTML = '<i class="dot ' + (s === 'conectado' ? 'on' : 'wait') + '"></i><span><small>WhatsApp</small>' + esc(nomes[s] || s) + (s === 'conectado' && state.wa.sync != null ? ' · ' + state.wa.sync + '%' : '') + '</span>';
    var dd = state.dados, idade = dd.ultimoBackup ? Date.now() - Date.parse(dd.ultimoBackup) : Infinity;
    var alerta = !!dd.erroBackup || idade > 3 * 86400000;
    var dTxt = dd.pendentes ? 'Gravando ' + dd.pendentes + '…' : 'Tudo salvo';
    var bTxt = dd.erroBackup ? 'Pasta de backup indisponível' : dd.ultimoBackup ? 'Cópia ' + quandoFoi(dd.ultimoBackup) : 'Ainda sem cópia';
    $('nuvem').className = 'nuvem ' + (alerta ? 'off' : 'ok');
    $('nuvem').innerHTML = '<i class="dot ' + (alerta ? 'wait' : 'on') + '"></i><span><small>Neste PC · ' + esc(dTxt) + '</small>' + esc(bTxt) + '</span>';
    var escuro = temaAtual() === 'dark';
    $('btn-tema').innerHTML = icon(escuro ? 'sol' : 'lua') + '<span>' + (escuro ? 'Tema claro' : 'Tema escuro') + '</span>';
  }
  function temaAtual() { return document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
  try { var tema = localStorage.getItem('crm-tema'); if (tema) document.documentElement.setAttribute('data-theme', tema); } catch (e) {}

  function renderNotice() {
    var n = $('notice');
    n.className = 'notice';
    if (state.stale) { n.hidden = false; n.innerHTML = '<span>' + icon('alerta') + (state.loaded ? 'Sem conexão com os dados. O que aparece aqui pode estar desatualizado.' : 'Não consegui carregar as placas. Confira se o programa está aberto. A página continua tentando.') + '</span>'; return; }
    if (state.dados.erroBackup) {
      n.hidden = false;
      n.innerHTML = '<span>' + icon('alerta') + esc(state.dados.erroBackup) + ' A cópia deste computador continua sendo feita.</span><button class="btn" type="button" data-act="abrir-backup">Ver backup</button>';
      return;
    }
    n.hidden = true; n.innerHTML = '';
  }

  /* Quadro */
  function kpi(o) {
    return '<div class="kpi ' + (o.tom || '') + (o.cls ? ' ' + o.cls : '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '><span class="kpi-lbl">' + o.lbl + '</span><span class="kpi-val">' + o.val + '</span><span class="kpi-sub">' + o.sub + '</span></div>';
  }
  function renderKanban() {
    var t = state.totais, q = norm(state.q);
    var h = '<div class="kpis kpis-topo" aria-live="polite">' +
      kpi({ id: 'kpi-fat', cls: 'grande', lbl: 'Total faturado', val: brl(t.faturado), sub: plural(t.concluidos, 'placa concluída', 'placas concluídas') }) +
      kpi({ id: 'kpi-lucro', cls: 'grande', tom: t.lucro < 0 ? 'bad' : 'good', lbl: 'Lucro líquido', val: brl(t.lucro), sub: 'faturado menos custos e repasses' }) +
      kpi({ id: 'kpi-rep', cls: 'menor', lbl: 'Repasse', val: brl(t.repasse), sub: 'das placas concluídas' }) +
      '</div>';
    if (!state.loaded) {
      return h + '<div class="empty"><strong>' + (state.stale ? 'Ainda não consegui carregar' : 'Carregando…') + '</strong>' + (state.stale ? '<span>Confira se o programa está aberto.</span>' : '') + '</div>';
    }
    var achados = 0;
    var cols = COLUNAS.map(function (c) {
      var todos = daColuna(c.id), l = todos.filter(function (p) { return bate(p, q); });
      achados += l.length;
      var soma = l.reduce(function (s, p) { return s + (p.pago || 0); }, 0);
      var corpo = l.length ? l.map(kcard).join('')
        : '<p class="kvazio">' + (q ? 'Nada encontrado nesta coluna.' : c.id === 'consulta' ? 'Nenhuma placa aqui. Clique em “Nova placa” para começar.' : 'Arraste um cartão para cá.') + '</p>';
      return '<section class="kcol col-' + c.id + '" data-coluna="' + c.id + '" aria-labelledby="kh-' + c.id + '">' +
        '<header class="kcol-h"><span class="dot"></span><h2 id="kh-' + c.id + '">' + esc(c.nome) + '</h2><b title="' + plural(l.length, 'placa', 'placas') + '">' + l.length + '</b><span class="small" title="Soma do total pago das placas desta coluna">Pago: ' + brlCurto(soma) + '</span></header>' +
        (c.id === 'consulta' ? '<button class="knova" type="button" data-act="nova">' + icon('mais') + 'Nova placa</button>' : '') +
        '<div class="kcol-body">' + corpo + '</div></section>';
    }).join('');
    var info = q ? '<p class="small kbusca-info">' + plural(achados, 'placa encontrada', 'placas encontradas') + ' para “' + esc(state.q) + '”. <button class="link" type="button" data-act="limpar-busca">Limpar busca</button></p>' : '';
    return h + info + '<div class="kanban" id="kanban">' + cols + '</div>';
  }
  function kcard(p) {
    var i = IDS_COL.indexOf(p.coluna), lucro = lucroDe(p), info = CP.infoChat ? CP.infoChat(p) : null;
    var temWa = !!(p.jid || chaveFone(p.telefone));
    var ant = i > 0 ? COLUNAS[i - 1] : null, prox = i < COLUNAS.length - 1 ? COLUNAS[i + 1] : null;
    return '<article class="kcard" draggable="true" tabindex="0" data-id="' + esc(p.id) + '" data-act="editar" aria-label="Placa ' + esc(fmtPlate(p.placa)) + (p.revenda ? ', ' + esc(p.revenda) : '') + '. Enter para editar, Alt e setas para mudar de coluna.">' +
      '<div class="kcard-top">' + placaHtml(p.placa) + '<span class="tag-r r-' + esc(p.restricao) + '">' + (p.restricao === 'ws' ? 'WS' : 'Web') + '</span></div>' +
      '<div class="kcard-cli"><b>' + (esc(p.revenda) || '<span class="small">Sem revenda</span>') + '</b>' + (p.telefone ? '<span class="small">' + esc(fmtFone(p.telefone)) + '</span>' : '') + '</div>' +
      '<dl class="kcard-vals"><div><dt>Pago</dt><dd>' + brl(p.pago) + '</dd></div><div><dt>Lucro</dt><dd class="' + (lucro < 0 ? 'neg' : 'pos') + '">' + brl(lucro) + '</dd></div>' +
        (p.repasse != null ? '<div><dt>Repasse</dt><dd>' + brl(p.repasse) + '</dd></div>' : '') + '</dl>' +
      '<div class="kcard-acoes">' +
        '<button class="kbtn" type="button" data-act="voltar"' + (ant ? ' title="Voltar para ' + esc(ant.nome) + '" aria-label="Voltar para ' + esc(ant.nome) + '"' : ' disabled aria-label="Já está na primeira coluna"') + '>' + icon('esq') + '</button>' +
        '<button class="kbtn wa" type="button" data-act="whatsapp"' + (temWa ? ' title="Abrir a conversa no WhatsApp" aria-label="Abrir a conversa no WhatsApp"' : ' disabled title="Coloque o telefone para abrir a conversa" aria-label="WhatsApp: falta o telefone"') + '>' + icon('zap') + (info && info.naoLidas ? '<b class="wa-badge" aria-label="' + info.naoLidas + ' não lidas">' + info.naoLidas + '</b>' : '') + '</button>' +
        (prox ? '<button class="kbtn avancar" type="button" data-act="avancar" title="Mover para ' + esc(prox.nome) + '"><span>' + (prox.id === 'concluido' ? 'Concluir' : esc(prox.curto)) + '</span>' + icon('dir') + '</button>' : '<span class="kok">' + icon('ok') + 'Concluído</span>') +
      '</div></article>';
  }

  // Muda de coluna na tela na hora; o servidor confirma pelo aviso 'pedidos'.
  function mover(p, coluna, ordem) {
    if (!p || IDS_COL.indexOf(coluna) < 0) return;
    if (ordem == null) ordem = 0;
    var destino = daColuna(coluna).filter(function (x) { return x.id !== p.id; });
    var atual = daColuna(p.coluna).map(function (x) { return x.id; }).indexOf(p.id);
    if (p.coluna === coluna && atual === ordem) return;
    var eraConcluido = p.coluna === 'concluido', antes = state.totais.lucro;
    ordem = Math.max(0, Math.min(ordem, destino.length));
    var novo = Object.assign({}, p, { coluna: coluna });
    destino.splice(ordem, 0, novo);
    destino.forEach(function (x, n) { x.ordem = n; });
    trocarLocal(novo);
    if (p.coluna !== coluna) daColuna(p.coluna).forEach(function (x, n) { x.ordem = n; });
    state.totais = calcTotais(state.pedidos);
    state.focoId = p.id;
    render();
    if (coluna === 'concluido' && !eraConcluido) { piscar('kpi-lucro'); piscar('kpi-fat'); toast(fmtPlate(p.placa) + ' concluída. Lucro líquido agora: ' + brl(state.totais.lucro) + ' (' + (lucroDe(p) >= 0 ? '+' : '') + brl(lucroDe(p)) + ').'); }
    else if (eraConcluido && coluna !== 'concluido') { piscar('kpi-lucro'); toast(fmtPlate(p.placa) + ' voltou para “' + colunaDe(coluna).nome + '”. Saiu do lucro: ' + brl(antes - state.totais.lucro) + '.'); }
    else if (p.coluna !== coluna) toast(fmtPlate(p.placa) + ' agora em “' + colunaDe(coluna).nome + '”.');
    api.mover(p.id, coluna, ordem).then(trocarLocal).catch(function (x) { if (x && x.status === 401) return; toast((x && x.erro) || 'Não consegui mover a placa. Ela voltou para o lugar.'); carregar(); });
  }
  function piscar(id) {
    var el = $(id); if (!el) return;
    el.classList.remove('piscar'); void el.offsetWidth; el.classList.add('piscar');
  }

  /* Montagem da tela */
  function ir(view) {
    state.view = view;
    try { localStorage.setItem('kanban-view', view); } catch (e) {}
    fecharMenu();
    render();
    window.scrollTo(0, 0);
  }
  function guardarRolagem() {
    var pos = {}, k = $('kanban');
    if (k) pos.x = k.scrollLeft;
    document.querySelectorAll('.kcol').forEach(function (c) { pos[c.getAttribute('data-coluna')] = c.querySelector('.kcol-body').scrollTop; });
    return function () {
      var k2 = $('kanban'); if (k2 && pos.x) k2.scrollLeft = pos.x;
      document.querySelectorAll('.kcol').forEach(function (c) { var y = pos[c.getAttribute('data-coluna')]; if (y) c.querySelector('.kcol-body').scrollTop = y; });
    };
  }
  function render() {
    renderNav(); renderNotice();
    var v = VIEWS.filter(function (x) { return x.id === state.view; })[0];
    $('page-title').textContent = v.nome; $('page-sub').textContent = v.sub;
    var conv = state.view === 'conversas', apar = state.view === 'aparencia';
    $('view').hidden = conv; $('wa-view').hidden = !conv; $('busca-box').hidden = conv || apar; $('btn-csv').hidden = conv || apar;
    document.body.classList.toggle('em-conversas', conv);
    $('view').className = 'view view-' + state.view;
    if (apar) { if (window.Aparencia) window.Aparencia.desenhar($('view')); }
    else if (!conv) {
      var focoCard = document.activeElement && document.activeElement.closest && document.activeElement.closest('.kcard');
      var focoBtn = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-act');
      var id = state.focoId || (focoCard ? focoCard.getAttribute('data-id') : null);
      var volta = guardarRolagem();
      $('view').innerHTML = renderKanban();
      volta();
      if (id && (state.focoId || focoCard)) {
        var el = document.querySelector('.kcard[data-id="' + id.replace(/["\\]/g, '') + '"]');
        if (el) { var b = !state.focoId && focoBtn && el.querySelector('[data-act="' + focoBtn + '"]:not([disabled])'); (b || el).focus({ preventScroll: false }); }
      }
      state.focoId = null;
    }
  }

  /* Formulário */
  function preencherListas() {
    var rv = state.revendas.slice();
    // Também usa as revendas dos pedidos, caso o servidor ainda não tenha devolvido a lista.
    state.pedidos.forEach(function (p) { if (p.revenda && !rv.some(function (r) { return norm(r.nome) === norm(p.revenda); })) rv.push({ nome: p.revenda, telefone: p.telefone || '' }); });
    $('l-revenda').innerHTML = rv.map(function (r) { return '<option value="' + esc(r.nome) + '">' + esc(r.telefone ? fmtFone(r.telefone) : '') + '</option>'; }).join('');
    $('l-telefone').innerHTML = rv.filter(function (r) { return r.telefone; }).map(function (r) { return '<option value="' + esc(fmtFone(r.telefone)) + '">' + esc(r.nome) + '</option>'; }).join('');
    return rv;
  }
  function placaDoCampo() {
    var a = window.acharPlacas($('f-placa').value);
    return a.length ? a[0].placa : '';
  }
  function atualizarPlaca() {
    var txt = $('f-placa').value.trim(), a = window.acharPlacas(txt), hint = $('f-placa-hint');
    var p = a.length ? a[0].placa : '';
    $('f-placa-img').innerHTML = p ? placaHtml(p) : '';
    var msg = '';
    if (txt && !p) msg = 'Não reconheci a placa. Use 3 letras e 4 números ou letras, como ABC1D23 ou ABC-1234.';
    else if (a.length > 1) msg = 'Encontrei mais de uma placa no texto. Vou usar ' + fmtPlate(p) + '.';
    if (p) {
      var outro = state.pedidos.filter(function (x) { return x.placa === p && x.id !== editingId; })[0];
      if (outro) msg += (msg ? ' ' : '') + 'Atenção: já existe um pedido com esta placa em “' + colunaDe(outro.coluna).nome + '”.';
    }
    hint.textContent = msg;
    hint.className = 'hint' + (txt && !p ? ' warn-txt' : outro ? ' warn-txt' : '');
  }
  function valoresForm() {
    var custo = parseBRL($('f-custo').value), pago = parseBRL($('f-pago').value), rt = $('f-repasse').value.trim();
    var repasse = rt ? parseBRL(rt) : null;
    return { custo: custo, pago: pago, repasse: repasse };
  }
  function atualizarPrevia() {
    var v = valoresForm(), box = $('f-previa');
    if (isNaN(v.custo) || isNaN(v.pago) || (v.repasse !== null && isNaN(v.repasse))) { box.innerHTML = '<span class="warn-txt">Confira os valores. Exemplos: 150 ou 150,50.</span>'; return; }
    var lucro = v.pago - v.custo - (v.repasse || 0);
    box.innerHTML = '<div><span>Faturamento</span><b>' + brl(v.pago) + '</b></div>' +
      '<div class="menos"><span>Custo</span><b>− ' + brl(v.custo) + '</b></div>' +
      '<div class="menos"><span>Repasse</span><b>' + (v.repasse === null ? 'sem repasse' : '− ' + brl(v.repasse)) + '</b></div>' +
      '<div class="total ' + (lucro < 0 ? 'bad' : 'good') + '"><span>Lucro líquido</span><b>' + brl(lucro) + '</b></div>';
  }
  function revendaPorNome(nome) { var n = norm(nome); return n ? preencherListas().filter(function (r) { return norm(r.nome) === n; })[0] || null : null; }
  function revendaPorFone(tel) { var k = chaveFone(tel); return k ? preencherListas().filter(function (r) { return chaveFone(r.telefone) === k; })[0] || null : null; }
  function mostrarJid() {
    var j = $('f-jid');
    j.hidden = !formJid;
    j.textContent = formJid ? 'Ligado à conversa do WhatsApp ' + fmtFone(formJid.split('@')[0]) + '.' : '';
    // Só ao editar: num pedido novo, abrir a conversa fecharia o formulário e perderia o que foi digitado.
    $('f-wa').hidden = !editingId || !(formJid || chaveFone($('f-telefone').value));
  }
  function openForm(id, pre) {
    var p = id ? byId(id) : null; pre = pre || {};
    editingId = p ? p.id : null; delArmed = false; salvando = false;
    preencherListas();
    api.revendas().then(function (l) { if (Array.isArray(l)) { state.revendas = l; preencherListas(); } }).catch(function () {});
    $('frm-title').textContent = p ? 'Editar placa ' + fmtPlate(p.placa) : 'Nova placa';
    $('f-placa').value = p ? fmtPlate(p.placa) : (pre.placa ? fmtPlate(pre.placa) : '');
    $('f-revenda').value = p ? p.revenda || '' : pre.revenda || '';
    $('f-telefone').value = p ? fmtFone(p.telefone) : fmtFone(pre.telefone || '');
    var restr = p ? p.restricao : pre.restricao || 'web';
    document.querySelectorAll('input[name="f-restricao"]').forEach(function (r) { r.checked = r.value === (restr === 'ws' ? 'ws' : 'web'); });
    $('f-coluna').value = p ? p.coluna : pre.coluna || 'consulta';
    $('f-custo').value = p && p.custo ? dec(p.custo) : '';
    $('f-pago').value = p && p.pago ? dec(p.pago) : '';
    $('f-repasse').value = p && p.repasse != null ? dec(p.repasse) : '';
    $('f-obs').value = p ? p.obs || '' : pre.obs || '';
    formJid = p ? p.jid || '' : pre.jid || '';
    if (!p && !$('f-revenda').value && pre.telefone) { var r = revendaPorFone(pre.telefone); if (r) $('f-revenda').value = r.nome; }
    $('f-erro').hidden = true;
    $('f-del').hidden = !p; $('f-del').textContent = 'Excluir'; $('f-del').classList.remove('armed');
    $('f-save').disabled = false; $('f-save').textContent = p ? 'Salvar' : 'Criar placa';
    atualizarPlaca(); atualizarPrevia(); mostrarJid();
    if (!$('dlg').open) $('dlg').showModal();
    setTimeout(function () { (p || pre.placa ? $('f-revenda') : $('f-placa')).focus(); if (!p && pre.placa && $('f-revenda').value) $('f-custo').focus(); }, 0);
  }
  function formError(msg, campo) { var e = $('f-erro'); e.textContent = msg; e.hidden = false; if (campo) $(campo).focus(); }
  function saveForm() {
    if (salvando) return;
    $('f-erro').hidden = true;
    var placa = placaDoCampo();
    if (!$('f-placa').value.trim()) return formError('Escreva a placa.', 'f-placa');
    if (!placa) return formError('Não reconheci a placa. Use 3 letras e 4 números ou letras, como ABC1D23.', 'f-placa');
    var v = valoresForm();
    if (isNaN(v.custo)) return formError('Confira o custo. Exemplos: 150 ou 150,50.', 'f-custo');
    if (isNaN(v.pago)) return formError('Confira o total pago. Exemplos: 150 ou 150,50.', 'f-pago');
    if (v.repasse !== null && isNaN(v.repasse)) return formError('Confira o repasse. Deixe em branco se não tiver.', 'f-repasse');
    var tel = $('f-telefone').value.trim();
    if (tel && tel.replace(/\D/g, '').length < 10) return formError('Confira o telefone: coloque o DDD e o número, como (11) 91234-5678.', 'f-telefone');
    var restr = (document.querySelector('input[name="f-restricao"]:checked') || {}).value || 'web';
    var dados = { placa: placa, revenda: $('f-revenda').value.trim().slice(0, 120), telefone: tel.replace(/\D/g, ''), restricao: restr, custo: v.custo, pago: v.pago, repasse: v.repasse, obs: $('f-obs').value.trim().slice(0, 2000), jid: formJid || '' };
    var coluna = $('f-coluna').value, antigo = editingId ? byId(editingId) : null;
    salvando = true; $('f-save').disabled = true; $('f-save').textContent = 'Salvando…';
    var feito;
    if (antigo) {
      feito = api.atualizar(antigo.id, dados).then(function (p) {
        trocarLocal(p);
        if (coluna !== antigo.coluna) { mover(p, coluna, 0); }
        else { state.totais = calcTotais(state.pedidos); render(); }
        toast('Placa ' + fmtPlate(placa) + ' salva.');
      });
    } else {
      dados.coluna = coluna;
      feito = api.criar(dados).then(function (p) {
        trocarLocal(p); state.totais = calcTotais(state.pedidos); state.focoId = null; render();
        toast('Placa ' + fmtPlate(placa) + ' criada em “' + colunaDe(p.coluna || coluna).nome + '”.');
      });
    }
    feito.then(function () { salvando = false; $('dlg').close(); })
      .catch(function (x) { salvando = false; $('f-save').disabled = false; $('f-save').textContent = antigo ? 'Salvar' : 'Criar placa'; if (x && x.status === 401) return; formError((x && x.erro) || ERRO_SALVAR); });
  }

  /* Ações */
  function csvCell(v) { var s = String(v == null ? '' : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function exportCsv() {
    if (!state.pedidos.length) { toast('Ainda não há placas para baixar.'); return; }
    var cab = ['Placa', 'Revenda', 'Telefone', 'Restrição', 'Etapa', 'Custo', 'Total pago', 'Repasse', 'Lucro líquido', 'Observações', 'Criado em', 'Concluído em'];
    var linhas = IDS_COL.reduce(function (l, c) { return l.concat(daColuna(c)); }, []).map(function (p) {
      return [fmtPlate(p.placa), p.revenda, fmtFone(p.telefone), p.restricao === 'ws' ? 'WS' : 'Web', colunaDe(p.coluna).nome, dec(p.custo), dec(p.pago), p.repasse == null ? '' : dec(p.repasse), dec(lucroDe(p)), p.obs,
        p.criado_em ? fmtDataHora(p.criado_em) : '', p.concluido_em ? fmtDataHora(p.concluido_em) : ''].map(csvCell).join(';');
    });
    var blob = new Blob(['\ufeff' + cab.join(';') + '\n' + linhas.join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'placas-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
    toast('Planilha baixada com ' + plural(state.pedidos.length, 'placa', 'placas') + '.');
  }
  function abrirConversaDe(p) {
    if (!p) return;
    if ($('dlg').open) $('dlg').close();
    if (CP.abrirConversa) CP.abrirConversa(p);
  }
  function passo(p, delta) {
    var i = IDS_COL.indexOf(p.coluna) + delta;
    if (i < 0 || i >= IDS_COL.length) return;
    mover(p, IDS_COL[i], 0);
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t.closest) return;
    var nav = t.closest('[data-nav]');
    if (nav) { ir(nav.getAttribute('data-nav')); return; }
    var el = t.closest('[data-act]'); if (!el || el.disabled) return;
    if (!$('view').contains(el) && !$('notice').contains(el)) return;
    var act = el.getAttribute('data-act');
    var holder = el.closest('[data-id]'), p = holder ? byId(holder.getAttribute('data-id')) : null;
    switch (act) {
      case 'editar': if (p) openForm(p.id); break;
      case 'nova': openForm(null); break;
      case 'avancar': if (p) passo(p, 1); break;
      case 'voltar': if (p) passo(p, -1); break;
      case 'whatsapp': if (p) abrirConversaDe(p); break;
      case 'limpar-busca': state.q = ''; $('gq').value = ''; render(); break;
      case 'abrir-backup': abrirBackup(); break;
    }
  });
  document.addEventListener('keydown', function (e) {
    var el = e.target;
    if (el.matches && el.matches('.kcard')) {
      var p = byId(el.getAttribute('data-id'));
      if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openForm(p.id); return; }
      if (p && e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); passo(p, e.key === 'ArrowRight' ? 1 : -1); return; }
      if (p && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        var idx = daColuna(p.coluna).map(function (x) { return x.id; }).indexOf(p.id) + (e.key === 'ArrowUp' ? -1 : 1);
        if (idx >= 0) mover(p, p.coluna, idx);
        return;
      }
    }
    if (e.key === 'Escape' && el.id === 'gq' && el.value) { el.value = ''; state.q = ''; render(); }
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !document.querySelector('dialog[open]') && state.view === 'kanban') { e.preventDefault(); $('gq').focus(); }
  });
  $('gq').addEventListener('input', function (e) { state.q = e.target.value; render(); });

  /* Arrastar e soltar (HTML5) */
  var marca = document.createElement('div'); marca.className = 'kdrop'; marca.setAttribute('aria-hidden', 'true');
  function indiceSoltar(corpo, y) {
    var cards = Array.prototype.filter.call(corpo.querySelectorAll('.kcard'), function (c) { return c.getAttribute('data-id') !== state.arrastando; });
    for (var i = 0; i < cards.length; i++) { var r = cards[i].getBoundingClientRect(); if (y < r.top + r.height / 2) return { i: i, antes: cards[i] }; }
    return { i: cards.length, antes: null };
  }
  function limparArraste() {
    document.querySelectorAll('.kcol.alvo').forEach(function (x) { x.classList.remove('alvo'); });
    if (marca.parentNode) marca.parentNode.removeChild(marca);
  }
  document.addEventListener('dragstart', function (e) {
    var c = e.target.closest && e.target.closest('.kcard'); if (!c) return;
    state.arrastando = c.getAttribute('data-id');
    e.dataTransfer.setData('text/plain', state.arrastando); e.dataTransfer.setData('application/x-kanban', state.arrastando); e.dataTransfer.effectAllowed = 'move';
    marca.style.height = c.offsetHeight + 'px';
    setTimeout(function () { c.classList.add('arrastando'); }, 0);
  });
  document.addEventListener('dragend', function (e) {
    var c = e.target.closest && e.target.closest('.kcard'); if (c) c.classList.remove('arrastando');
    limparArraste();
    state.arrastando = null;
    if (state.pendente) { state.pendente = false; render(); }
  });
  function ehCartao(e) { return !!state.arrastando || Array.prototype.indexOf.call((e.dataTransfer && e.dataTransfer.types) || [], 'application/x-kanban') >= 0; }
  document.addEventListener('dragover', function (e) {
    if (!ehCartao(e)) return;
    var col = e.target.closest && e.target.closest('.kcol'); if (!col) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    document.querySelectorAll('.kcol.alvo').forEach(function (x) { if (x !== col) x.classList.remove('alvo'); });
    col.classList.add('alvo');
    var corpo = col.querySelector('.kcol-body'), d = indiceSoltar(corpo, e.clientY);
    var vazio = corpo.querySelector('.kvazio'); if (vazio) vazio.hidden = true;
    if (d.antes) { if (marca.nextSibling !== d.antes) corpo.insertBefore(marca, d.antes); }
    else if (marca.parentNode !== corpo || marca.nextSibling) corpo.appendChild(marca);
  });
  document.addEventListener('dragleave', function (e) {
    if (!ehCartao(e)) return;
    var col = e.target.closest && e.target.closest('.kcol');
    if (col && !col.contains(e.relatedTarget)) { col.classList.remove('alvo'); if (marca.parentNode && col.contains(marca)) marca.parentNode.removeChild(marca); var vz = col.querySelector('.kvazio'); if (vz) vz.hidden = false; }
  });
  document.addEventListener('drop', function (e) {
    if (!ehCartao(e)) return;
    var col = e.target.closest && e.target.closest('.kcol'); if (!col) return;
    e.preventDefault();
    var p = byId(state.arrastando || e.dataTransfer.getData('application/x-kanban')), d = indiceSoltar(col.querySelector('.kcol-body'), e.clientY);
    limparArraste();
    state.arrastando = null; state.pendente = false;
    if (p) mover(p, col.getAttribute('data-coluna'), d.i);
  });

  $('btn-new').addEventListener('click', function () { if (state.view === 'conversas' && CP.levarDaConversa) CP.levarDaConversa(); else openForm(null); });
  $('btn-csv').addEventListener('click', exportCsv);
  $('btn-tema').addEventListener('click', function () {
    var novo = temaAtual() === 'dark' ? 'light' : 'dark';
    if (window.Aparencia) window.Aparencia.definirTema(novo);
    else { document.documentElement.setAttribute('data-theme', novo); try { localStorage.setItem('crm-tema', novo); } catch (e) {} }
    renderNav();
  });
  $('wa-pill').addEventListener('click', function () { ir('conversas'); });
  $('btn-menu').addEventListener('click', function () { document.body.classList.add('menu-aberto'); $('scrim').hidden = false; });
  $('scrim').addEventListener('click', fecharMenu);
  $('f-placa').addEventListener('input', atualizarPlaca);
  $('f-placa').addEventListener('blur', function () { var p = placaDoCampo(); if (p && window.acharPlacas(this.value).length === 1) this.value = fmtPlate(p); });
  ['f-custo', 'f-pago', 'f-repasse'].forEach(function (id) {
    $(id).addEventListener('input', atualizarPrevia);
    $(id).addEventListener('blur', function () { var c = parseBRL(this.value); if (this.value.trim() && !isNaN(c)) this.value = dec(c); });
  });
  $('f-revenda').addEventListener('change', function () { var r = revendaPorNome(this.value); if (r && r.telefone && !$('f-telefone').value.trim()) { $('f-telefone').value = fmtFone(r.telefone); mostrarJid(); } });
  $('f-revenda').addEventListener('input', function () { var r = revendaPorNome(this.value); if (r && r.telefone && !$('f-telefone').value.trim()) { $('f-telefone').value = fmtFone(r.telefone); mostrarJid(); } });
  $('f-telefone').addEventListener('input', function () {
    if (formJid && chaveFone(this.value) !== chaveFone(formJid.split('@')[0])) formJid = '';
    var r = revendaPorFone(this.value); if (r && !$('f-revenda').value.trim()) $('f-revenda').value = r.nome;
    mostrarJid();
  });
  $('f-wa').addEventListener('click', function () {
    var p = editingId ? byId(editingId) : null;
    var alvo = Object.assign({}, p || {}, { telefone: $('f-telefone').value.replace(/\D/g, ''), jid: formJid, revenda: $('f-revenda').value.trim() });
    abrirConversaDe(alvo);
  });
  $('f-cancel').addEventListener('click', function () { $('dlg').close(); });
  $('f-x').addEventListener('click', function () { $('dlg').close(); });
  $('copy-close').addEventListener('click', function () { $('dlg-copy').close(); });
  $('frm').addEventListener('submit', function (e) { e.preventDefault(); saveForm(); });
  $('f-del').addEventListener('click', function () {
    if (!delArmed) { delArmed = true; this.textContent = 'Confirmar: excluir esta placa'; this.classList.add('armed'); return; }
    var id = editingId, p = byId(id), b = this; b.disabled = true;
    api.excluir(id).then(function () {
      state.pedidos = state.pedidos.filter(function (x) { return x.id !== id; });
      state.totais = calcTotais(state.pedidos);
      $('dlg').close(); render(); toast('Placa ' + (p ? fmtPlate(p.placa) + ' ' : '') + 'excluída.');
    }).catch(function (x) { if (x && x.status === 401) return; formError((x && x.erro) || ERRO_SALVAR); }).then(function () { b.disabled = false; });
  });
  $('dlg').addEventListener('close', function () { delArmed = false; });
  $('f-coluna').innerHTML = COLUNAS.map(function (c) { return '<option value="' + c.id + '">' + esc(c.nome) + '</option>'; }).join('');

  /* Senha e entrada */
  // A "porta": o que aparece antes do quadro. Criar a senha, mostrar o código de recuperação,
  // digitar a senha ou criar uma senha nova com o código.
  var pt = { modo: '', ocupado: false, erro: '', codigo: '', espera: 0 };
  function postJson(url, corpo) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { j.status = r.status; throw j; } return j; }); });
  }
  function mostrarLogin() { chamar('GET', '/api/sessao').then(aplicarSessao).catch(function () {}); }
  function abrirPorta(modo) {
    if (pt.modo !== modo) { pt.erro = ''; }
    pt.modo = modo;
    $('login').hidden = false; $('app').hidden = true;
    document.querySelectorAll('dialog[open]').forEach(function (d) { d.close(); });
    desenharPorta();
  }
  function campoSenha(id, rotulo, auto) { return '<div class="field"><label for="' + id + '">' + rotulo + '</label><input type="password" id="' + id + '" autocomplete="' + (auto || 'current-password') + '" maxlength="200"></div>'; }
  function erroPorta() { return '<p class="error" id="pt-erro" role="alert"' + (pt.erro ? '' : ' hidden') + '>' + esc(pt.erro) + '</p>'; }
  function botaoPorta(txt) { return '<button class="btn primary grande" type="submit"' + (pt.ocupado ? ' disabled' : '') + '>' + (pt.ocupado ? 'Aguarde…' : txt) + '</button>'; }
  function desenharPorta() {
    var h = '', foco = '';
    if (pt.modo === 'criar') {
      h += '<h1>Crie a sua senha</h1><p class="hint">Ela protege os seus dados neste computador. Você vai digitá-la sempre que abrir o programa. Não precisa de e-mail.</p>' +
        '<form id="pt-form" data-pt="criar" class="login-form" novalidate>' + campoSenha('pt-senha', 'Senha (pelo menos 6 letras ou números)', 'new-password') + campoSenha('pt-senha2', 'Repita a senha', 'new-password') + erroPorta() + botaoPorta('Criar senha') + '</form>';
      foco = 'pt-senha';
    } else if (pt.modo === 'codigo') {
      h += '<h1>Guarde este código</h1><p class="hint">Se um dia esquecer a senha, este código cria uma senha nova. Ele aparece só agora. Anote num papel ou tire uma foto e guarde longe do computador.</p>' +
        '<div class="codigo-rec" id="pt-codigo">' + esc(pt.codigo) + '</div>' +
        '<div class="row"><button class="btn" type="button" data-pt="copiar-codigo">Copiar código</button><button class="btn" type="button" data-pt="imprimir-codigo">Imprimir</button></div>' +
        '<label class="check"><input type="checkbox" id="pt-anotei"> Anotei o código em um lugar seguro</label>' +
        '<button class="btn primary grande" type="button" data-pt="continuar" disabled id="pt-continuar">Continuar</button>';
    } else if (pt.modo === 'entrar') {
      h += '<h1>Digite a senha</h1><form id="pt-form" data-pt="entrar" class="login-form" novalidate>' + campoSenha('pt-senha', 'Senha') + erroPorta() + botaoPorta('Entrar') + '</form>' +
        '<button class="link" type="button" data-pt="esqueci">Esqueci a senha</button>';
      foco = 'pt-senha';
    } else if (pt.modo === 'recuperar') {
      h += '<h1>Criar uma senha nova</h1><p class="hint">Digite o código de recuperação que apareceu quando você criou a senha. Seus dados continuam todos aqui; nada é apagado.</p>' +
        '<form id="pt-form" data-pt="recuperar" class="login-form" novalidate><div class="field"><label for="pt-cod">Código de recuperação</label><input type="text" id="pt-cod" autocomplete="off" spellcheck="false" maxlength="40" placeholder="XXXX-XXXX-XXXX-XXXX"></div>' +
        campoSenha('pt-senha', 'Senha nova', 'new-password') + campoSenha('pt-senha2', 'Repita a senha nova', 'new-password') + erroPorta() + botaoPorta('Criar senha nova') + '</form>' +
        '<details class="mig-alt"><summary>Perdi o código também</summary><p class="hint">O programa cria um código de uso único e abre ele no Bloco de Notas deste computador. Vale por 15 minutos.</p><button class="btn" type="button" data-pt="codigo-local">Criar código neste computador</button></details>' +
        '<button class="link" type="button" data-pt="voltar">Voltar</button>';
      foco = 'pt-cod';
    } else {
      h += '<p class="hint">Abrindo…</p>';
    }
    // Redesenhar não pode apagar o que a pessoa já digitou nem fechar o que ela abriu.
    var guardado = {}, abertos = {};
    $('porta').querySelectorAll('input').forEach(function (i) { if (i.id) guardado[i.id] = i.type === 'checkbox' ? i.checked : i.value; });
    $('porta').querySelectorAll('details').forEach(function (d, n) { abertos[n] = d.open; });
    var focado = document.activeElement && $('porta').contains(document.activeElement) ? document.activeElement.id : '';
    $('porta').innerHTML = h;
    Object.keys(guardado).forEach(function (id) { var i = $(id); if (!i) return; if (i.type === 'checkbox') i.checked = guardado[id]; else if (!/senha/.test(id) || !pt.erro) i.value = guardado[id]; });
    $('porta').querySelectorAll('details').forEach(function (d, n) { if (abertos[n]) d.open = true; });
    if ($('pt-anotei') && $('pt-anotei').checked) $('pt-continuar').disabled = false;
    if (focado && $(focado)) { $(focado).focus(); foco = ''; }
    if (pt.espera > 0) contarEspera();
    if (foco && $(foco) && !pt.ocupado) setTimeout(function () { if ($(foco)) $(foco).focus(); }, 0);
  }
  var tEspera = 0;
  function contarEspera() {
    clearTimeout(tEspera);
    var fim = pt.fimEspera || 0, falta = Math.ceil((fim - Date.now()) / 1000), b = document.querySelector('#pt-form button[type=submit]');
    if (falta <= 0) { pt.espera = 0; if (b) b.disabled = false; return; }
    if (b) { b.disabled = true; }
    var e = $('pt-erro'); if (e) { e.hidden = false; e.textContent = (pt.erro || 'Muitas tentativas erradas.') + ' Espere ' + (falta > 60 ? Math.ceil(falta / 60) + ' min' : falta + ' s') + ' para tentar de novo.'; }
    tEspera = setTimeout(contarEspera, 1000);
  }
  function falhaPorta(x) {
    pt.ocupado = false; pt.erro = (x && x.erro) || 'Não consegui falar com o programa. Confira se ele está aberto.';
    if (x && x.espera) { pt.espera = x.espera; pt.fimEspera = Date.now() + x.espera; }
    desenharPorta();
  }
  $('porta').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, t = f.getAttribute('data-pt'); if (pt.ocupado) return;
    var senha = $('pt-senha') ? $('pt-senha').value : '', s2 = $('pt-senha2') ? $('pt-senha2').value : '';
    pt.erro = '';
    if ((t === 'criar' || t === 'recuperar') && senha.length < 6) { pt.erro = 'A senha precisa ter pelo menos 6 letras ou números.'; desenharPorta(); return; }
    if ((t === 'criar' || t === 'recuperar') && senha !== s2) { pt.erro = 'As duas senhas não são iguais. Digite de novo.'; desenharPorta(); return; }
    if (t === 'entrar' && !senha) { pt.erro = 'Digite a senha.'; desenharPorta(); return; }
    var corpo, url;
    if (t === 'criar') { url = '/api/senha/criar'; corpo = { senha: senha, confirmar: s2 }; }
    else if (t === 'entrar') { url = '/api/senha/entrar'; corpo = { senha: senha }; }
    else if (t === 'recuperar') { url = '/api/senha/recuperar'; corpo = { codigo: $('pt-cod').value, senha: senha, confirmar: s2 }; }
    else return;
    pt.ocupado = true; desenharPorta();
    postJson(url, corpo).then(function (j) {
      pt.ocupado = false; pt.espera = 0;
      if (j.codigo) { pt.codigo = j.codigo; abrirPorta('codigo'); return; }
      reconectarEventos();
    }).catch(falhaPorta);
  });
  $('porta').addEventListener('change', function (e) { if (e.target.id === 'pt-anotei') $('pt-continuar').disabled = !e.target.checked; });
  $('porta').addEventListener('click', function (e) {
    var b = e.target.closest('[data-pt]'); if (!b || b.tagName === 'FORM') return;
    var t = b.getAttribute('data-pt');
    if (t === 'esqueci') { abrirPorta('recuperar'); return; }
    if (t === 'voltar') { abrirPorta('entrar'); return; }
    if (t === 'copiar-codigo') { copyText(pt.codigo, 'Código copiado.'); return; }
    if (t === 'imprimir-codigo') {
      var w = window.open('', '_blank', 'width=480,height=360');
      if (w) { w.document.write('<title>PlacaCheco</title><body style="font-family:sans-serif;padding:24px"><h2>PlacaCheco: código de recuperação</h2><p style="font-size:28px;font-family:monospace;letter-spacing:2px">' + esc(pt.codigo) + '</p><p>Guarde este papel. Ele cria uma senha nova se você esquecer a sua.</p></body>'); w.document.close(); w.print(); }
      else toast('Não consegui abrir a impressão. Anote o código à mão.');
      return;
    }
    if (t === 'continuar') { pt.codigo = ''; reconectarEventos(); return; }
    if (t === 'codigo-local') {
      b.disabled = true;
      postJson('/api/senha/codigo-local').then(function () { toast('Abri o código no Bloco de Notas. Digite ele no campo “Código de recuperação”.'); })
        .catch(function (x) { toast((x && x.erro) || 'Não consegui criar o código.'); }).then(function () { b.disabled = false; });
    }
  });
  function aplicarSessao(s) {
    state.sessao = s;
    if (s.estado !== 'local') { abrirPorta(''); return; }
    if (pt.modo === 'codigo' && pt.codigo) return; // espera a pessoa anotar o código
    if (!s.senhaDefinida) { state.conta = null; abrirPorta('criar'); return; }
    if (!s.desbloqueado) {
      state.conta = null; state.pedidos = []; state.loaded = false;
      if (pt.modo !== 'recuperar') abrirPorta('entrar');
      if (s.espera) { pt.espera = s.espera; pt.fimEspera = Date.now() + s.espera; contarEspera(); }
      return;
    }
    var nova = !state.conta;
    state.conta = s.conta || { local: true }; state.dados = s.dados || state.dados;
    pt.modo = ''; $('login').hidden = true; $('app').hidden = false;
    if (nova) carregar();
    render();
  }
  $('btn-sair').addEventListener('click', function () {
    chamar('POST', '/api/sair', {}).then(function () { state.conta = null; state.pedidos = []; reconectarEventos(); }).catch(function () { toast('Não consegui bloquear agora.'); });
  });

  /* Senha: trocar e gerar um código de recuperação novo */
  var sn = { codigo: '' };
  function desenharSenha() {
    var h;
    if (sn.codigo) {
      h = '<p class="hint">Este é o seu código de recuperação novo (o antigo deixou de valer). Ele aparece só agora: anote e guarde longe do computador.</p><div class="codigo-rec">' + esc(sn.codigo) + '</div>' +
        '<div class="row"><button class="btn" type="button" data-sn="copiar">Copiar código</button><button class="btn primary" type="button" data-fechar>Pronto, anotei</button></div>';
    } else {
      h = '<section class="bk-sec"><h3>Trocar a senha</h3><form id="sn-trocar" class="login-form" novalidate>' + campoSenha('sn-atual', 'Senha atual') + campoSenha('sn-nova', 'Senha nova (pelo menos 6 letras ou números)', 'new-password') + campoSenha('sn-nova2', 'Repita a senha nova', 'new-password') +
        '<button class="btn primary" type="submit">Trocar senha</button></form></section>' +
        '<section class="bk-sec"><h3>Código de recuperação</h3><p class="hint">Perdeu o papel com o código? Gere um novo. Precisa da senha atual.</p><form id="sn-codigo" class="login-form" novalidate>' + campoSenha('sn-atual2', 'Senha atual') +
        '<button class="btn" type="submit">Gerar código novo</button></form></section><p class="error" id="sn-erro" role="alert" hidden></p>';
    }
    $('sn-corpo').innerHTML = h;
  }
  function snErro(m) { var e = $('sn-erro'); if (e) { e.textContent = m; e.hidden = !m; } }
  $('btn-senha').addEventListener('click', function () { sn.codigo = ''; fecharMenu(); desenharSenha(); $('dlg-senha').showModal(); setTimeout(function () { if ($('sn-atual')) $('sn-atual').focus(); }, 0); });
  $('dlg-senha').addEventListener('close', function () { sn.codigo = ''; });
  $('sn-corpo').addEventListener('click', function (e) { if (e.target.getAttribute('data-sn') === 'copiar') copyText(sn.codigo, 'Código copiado.'); });
  $('sn-corpo').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, corpo, url;
    snErro('');
    if (f.id === 'sn-trocar') {
      var nova = $('sn-nova').value;
      if (!$('sn-atual').value) return snErro('Digite a senha atual.');
      if (nova.length < 6) return snErro('A senha nova precisa ter pelo menos 6 letras ou números.');
      if (nova !== $('sn-nova2').value) return snErro('As duas senhas novas não são iguais.');
      url = '/api/senha/trocar'; corpo = { atual: $('sn-atual').value, senha: nova, confirmar: $('sn-nova2').value };
    } else {
      if (!$('sn-atual2').value) return snErro('Digite a senha atual.');
      url = '/api/senha/novo-codigo'; corpo = { atual: $('sn-atual2').value };
    }
    var b = f.querySelector('button[type=submit]'); b.disabled = true;
    postJson(url, corpo).then(function (j) { if (f.id === 'sn-trocar') toast('Senha trocada.'); sn.codigo = j.codigo; desenharSenha(); })
      .catch(function (x) { b.disabled = false; snErro(((x && x.erro) || 'Não consegui trocar a senha.') + (x && x.espera ? ' Espere ' + Math.ceil(x.espera / 1000) + ' s.' : '')); });
  });
  document.addEventListener('click', function (e) { var f = e.target.closest && e.target.closest('[data-fechar]'); if (f) f.closest('dialog').close(); });
  function fecharMenu() { document.body.classList.remove('menu-aberto'); $('scrim').hidden = true; }

  /* Backup: cópias do banco deste computador (e de uma pasta externa, se escolhida) */
  var bk = { arquivo: null, copia: null, info: null, ocupado: false, pasta: '' };
  function tamanhoTxt(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function bkErro(msg) { $('bk-erro').textContent = msg || ''; $('bk-erro').hidden = !msg; }
  function qtdPedidos(o) { return Number(o && (o.pedidos != null ? o.pedidos : o.placas)) || 0; }
  var NOMES_BK = { automatico: 'Automática', manual: 'Feita à mão', antes: 'Antes de restaurar', atualizacao: 'Antes de atualizar', antigo: 'Versão antiga', outro: 'Outra' };
  function bkDesenhar(i) {
    bk.pasta = i.pasta;
    $('bk-pasta').textContent = i.pasta || '';
    $('bk-externa').textContent = i.pastaExterna || 'nenhuma escolhida';
    $('bk-tirar-pasta').hidden = !i.pastaEscolhida;
    $('bk-escolher-pasta').textContent = i.pastaEscolhida ? 'Trocar pasta…' : 'Escolher pasta…';
    $('bk-resumo').textContent = plural(qtdPedidos(i), 'placa', 'placas') + ', ' + plural(i.conversas || 0, 'conversa', 'conversas') + ' e ' + plural(i.mensagens || 0, 'mensagem', 'mensagens');
    var st = '<p><b>Última cópia:</b> ' + (i.ultimo ? esc(quandoFoi(i.ultimo)) : 'ainda nenhuma') + '</p>';
    if (i.pastaEscolhida) st += '<p><b>Última cópia na pasta externa:</b> ' + (i.ultimoExterno ? esc(quandoFoi(i.ultimoExterno)) : 'ainda nenhuma') + '</p>';
    else st += '<p class="small">Dica: escolha uma pasta num pendrive ou em outro disco. Se o computador estragar, os dados continuam lá.</p>';
    if (i.erroExterno) st += '<p class="error">' + esc(i.erroExterno) + '</p>';
    $('bk-status').innerHTML = st;
    $('bk-status').className = 'bk-status' + (i.erroExterno || !i.ultimo ? ' alerta' : '');
    $('bk-lista').innerHTML = (i.arquivos || []).filter(function (a) { return a.formato === 'db' || a.tipo === 'antigo'; }).slice(0, 12).map(function (a) {
      return '<li><span>' + fmtDataHora(a.ts) + ' <span class="small">· ' + esc(NOMES_BK[a.tipo] || 'Cópia') + (a.onde.indexOf('externa') === 0 ? ' · pasta externa' : '') + ' · ' + tamanhoTxt(a.tamanho) + '</span></span>' +
        '<button class="link" type="button" data-bk-restaurar="' + esc(a.nome) + '" data-onde="' + esc(a.onde) + '">Restaurar…</button></li>';
    }).join('') || '<li class="small">A primeira cópia é feita um minuto depois de abrir o programa.</li>';
  }
  function bkCarregar() {
    return chamar('GET', '/api/backup/info').then(bkDesenhar).catch(function (x) { if (x && x.status !== 401) bkErro('Não consegui ler as informações de backup.'); });
  }
  function bkConfere() {
    var c = $('bk-confere');
    if (!bk.arquivo && !bk.copia) { c.hidden = true; c.innerHTML = ''; return; }
    var nome = bk.arquivo ? bk.arquivo.name : bk.copia.nome;
    c.hidden = false;
    if (!bk.info) { c.innerHTML = '<p class="small">Conferindo ' + esc(nome) + '…</p>'; return; }
    var trocar = bk.info.modo === 'trocar';
    c.innerHTML = '<p><b>' + esc(nome) + '</b><br>Cópia' + (bk.info.exportado_em ? ' de ' + fmtDataHora(Date.parse(bk.info.exportado_em)) : '') + ', com ' + plural(qtdPedidos(bk.info), 'placa', 'placas') + ' e ' + plural(bk.info.conversas || 0, 'conversa', 'conversas') + '. ' +
      (trocar ? '<b>Tudo volta a ficar exatamente como estava nessa cópia.</b> O que foi feito depois dela sai da tela (mas fica guardado numa cópia de segurança feita agora). A sua senha atual continua valendo.'
        : 'Placas que estiverem no arquivo voltam ao estado dele; o resto continua como está. Nada é apagado.') + '</p>' +
      '<div class="row"><button class="btn primary" id="bk-confirmar" type="button"' + (bk.ocupado ? ' disabled' : '') + '>' + (bk.ocupado ? 'Restaurando…' : 'Restaurar esta cópia') + '</button><button class="link" id="bk-desistir" type="button">Cancelar</button></div>';
  }
  function bkEnviar(confirmar) {
    var url = bk.copia ? '/api/restaurar-copia?onde=' + encodeURIComponent(bk.copia.onde) + '&nome=' + encodeURIComponent(bk.copia.nome) : '/api/restaurar';
    url += (confirmar ? (url.indexOf('?') < 0 ? '?' : '&') + 'confirmar=1' : '');
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bk.copia ? '' : bk.arquivo })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw j; return j; }); });
  }
  function abrirBackup() {
    bk.arquivo = null; bk.copia = null; bk.info = null; bkErro(''); bkConfere(); fecharMenu();
    if (!$('dlg-backup').open) $('dlg-backup').showModal();
    bkCarregar();
  }
  $('btn-backup').addEventListener('click', abrirBackup);
  $('nuvem').addEventListener('click', abrirBackup);
  $('bk-copiar').addEventListener('click', function () { copyText(bk.pasta, 'Endereço da pasta copiado.'); });
  $('bk-agora').addEventListener('click', function () {
    var b = this; b.disabled = true; b.textContent = 'Fazendo cópia…'; bkErro('');
    chamar('POST', '/api/backup/agora', {}).then(function (r) { bkDesenhar(r); toast(r.erroExterno ? 'Cópia feita neste computador. ' + r.erroExterno : 'Cópia feita' + (r.externo ? ' aqui e na pasta externa.' : '.')); })
      .catch(function (x) { bkErro((x && x.erro) || 'Não consegui fazer a cópia.'); }).then(function () { b.disabled = false; b.textContent = 'Fazer cópia agora'; });
  });
  function bkSalvarPasta(pasta) {
    return chamar('POST', '/api/backup/pasta', { pasta: pasta }).then(function (r) { bkDesenhar(r); toast(pasta ? (r.erroExterno ? r.erroExterno : 'Pronto: as cópias também vão para essa pasta.') : 'As cópias continuam só neste computador.'); })
      .catch(function (x) { bkErro((x && x.erro) || 'Não consegui usar essa pasta.'); });
  }
  $('bk-escolher-pasta').addEventListener('click', function () {
    var b = this; b.disabled = true; bkErro('');
    chamar('POST', '/api/backup/escolher-pasta', {}).then(function (r) { if (r.pasta) return bkSalvarPasta(r.pasta); })
      .catch(function () { bkErro('Não consegui abrir a janela de pastas.'); }).then(function () { b.disabled = false; });
  });
  $('bk-tirar-pasta').addEventListener('click', function () { bkSalvarPasta(''); });
  $('bk-baixar').addEventListener('click', function () {
    var b = this; b.disabled = true; bkErro('');
    fetch('/api/backup', { method: 'POST' }).then(function (r) {
      if (!r.ok) throw r;
      var nome = (/filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '') || [])[1] || 'backup-placacheco.json.gz';
      return r.blob().then(function (blob) {
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
        toast('Backup baixado: ' + nome + '.');
      });
    }).catch(function () { bkErro('Não consegui gerar o arquivo de backup.'); }).then(function () { b.disabled = false; });
  });
  $('bk-escolher').addEventListener('click', function () { $('bk-arquivo').value = ''; $('bk-arquivo').click(); });
  function bkConferir() {
    var alvo = bk.arquivo || bk.copia;
    bkEnviar(false).then(function (info) { if ((bk.arquivo || bk.copia) === alvo) { bk.info = info; bkConfere(); } })
      .catch(function (x) { if ((bk.arquivo || bk.copia) === alvo) { bk.arquivo = null; bk.copia = null; bkConfere(); bkErro((x && x.erro) || 'Não consegui ler esta cópia.'); } });
  }
  $('bk-arquivo').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    bk.arquivo = f; bk.copia = null; bk.info = null; bkErro(''); bkConfere(); bkConferir();
  });
  $('bk-lista').addEventListener('click', function (e) {
    var b = e.target.closest('[data-bk-restaurar]'); if (!b) return;
    bk.copia = { nome: b.getAttribute('data-bk-restaurar'), onde: b.getAttribute('data-onde') }; bk.arquivo = null; bk.info = null; bkErro(''); bkConfere(); bkConferir();
    $('bk-confere').scrollIntoView({ block: 'nearest' });
  });
  $('bk-confere').addEventListener('click', function (e) {
    if (e.target.id === 'bk-desistir') { bk.arquivo = null; bk.copia = null; bk.info = null; bkConfere(); return; }
    if (e.target.id !== 'bk-confirmar' || bk.ocupado) return;
    bk.ocupado = true; bkConfere(); bkErro('');
    bkEnviar(true).then(function (r) {
      bk.ocupado = false; bk.arquivo = null; bk.copia = null; bk.info = null; bkConfere();
      $('dlg-backup').close();
      toast('Cópia restaurada: ' + plural(qtdPedidos(r), 'placa', 'placas') + '. O estado anterior ficou guardado numa cópia de segurança.');
      carregar();
    }).catch(function (x) { bk.ocupado = false; bkConfere(); bkErro((x && x.erro) || 'Não consegui restaurar. Nada foi mudado.'); });
  });

  /* Ligação com a aba Conversas */
  var CP = window.ControlePlacas = {
    esc: esc, toast: toast, fmtPlate: fmtPlate, placaHtml: placaHtml, fmtFone: fmtFone, chaveFone: chaveFone,
    pedidos: function () { return state.pedidos; },
    nomeColuna: function (id) { return colunaDe(id).nome; },
    curtoColuna: function (id) { return colunaDe(id).curto; },
    abrirNovo: function (pre) { openForm(null, pre); },
    editar: function (id) { openForm(id); },
    irParaConversas: function () { ir('conversas'); },
    revendaPorFone: function (tel) { return revendaPorFone(tel); },
    atualizar: function (id, dados) {
      return api.atualizar(id, dados).then(function (p) { trocarLocal(p); return p; }).catch(function (x) { if (!(x && x.status === 401)) toast((x && x.erro) || ERRO_SALVAR); throw x; });
    }
  };
  document.addEventListener('aparencia-mudou', function () { renderNav(); });
  document.addEventListener('chats-mudou', function () {
    if (state.view !== 'conversas' && !state.arrastando) render(); else renderNav();
  });

  /* Dados ao vivo */
  var eventos = null, aviso = 0;
  function carregar() {
    clearTimeout(aviso);
    aviso = setTimeout(function () { state.stale = true; renderNotice(); }, 10000);
    return api.lista().then(function (r) {
      clearTimeout(aviso);
      var lista = Array.isArray(r) ? r : (r && r.pedidos) || [];
      state.pedidos = lista;
      state.totais = r && r.totais ? r.totais : calcTotais(lista);
      state.loaded = true; state.stale = false;
      if (state.arrastando) state.pendente = true; else render();
      document.dispatchEvent(new Event('pedidos-mudou'));
      if ($('dlg').open) atualizarPlaca();
    }).catch(function (x) { clearTimeout(aviso); if (x && x.status === 401) return; state.stale = true; render(); });
  }
  // A conexão de eventos é refeita depois de digitar a senha (antes dela, só chega o estado da sessão).
  function reconectarEventos() {
    if (eventos) eventos.close();
    eventos = new EventSource('/api/eventos');
    window.eventosControle = eventos;
    document.dispatchEvent(new Event('eventos-novos'));
    eventos.addEventListener('pedidos', function () { if (state.conta) carregar(); });
    eventos.addEventListener('sessao', function (e) { aplicarSessao(JSON.parse(e.data)); });
    eventos.addEventListener('dados', function (e) { state.dados = JSON.parse(e.data); renderNav(); renderNotice(); });
    eventos.addEventListener('whatsapp', function (e) { state.wa = JSON.parse(e.data); renderNav(); });
    eventos.addEventListener('error', function () { if (eventos.readyState !== 1) { state.stale = state.loaded || state.stale; renderNotice(); } });
  }
  $('app').hidden = true;
  reconectarEventos();
})();
