// CRM Placas: painel, funil, placas, clientes, financeiro e revendedores.
// A aba Conversas fica em conversas.js e usa window.ControlePlacas para falar com esta tela.
(function () {
  'use strict';
  var STAGES = [
    { id: 'recebida', nome: 'Recebida', passo: 1, next: 'Enviar para consulta', dateField: 'dataRecebida' },
    { id: 'consulta', nome: 'Em consulta', passo: 2, next: 'Iniciar remoção', dateField: 'dataConsulta' },
    { id: 'remocao', nome: 'Em remoção', passo: 3, next: 'Marcar removida', dateField: 'dataRemocao' },
    { id: 'removida', nome: 'Removida', passo: 4, dateField: 'dataRemovida' },
    { id: 'cancelada', nome: 'Não fechou', passo: 0, dateField: 'dataCancelada' }
  ];
  var ORDER = ['recebida', 'consulta', 'remocao', 'removida'];
  var OPEN = { recebida: 1, consulta: 1, remocao: 1 };
  var VIEWS = [
    { id: 'painel', nome: 'Painel', sub: 'Visão geral do negócio' },
    { id: 'funil', nome: 'Funil', sub: 'Arraste os cartões entre as colunas para mudar a etapa' },
    { id: 'placas', nome: 'Placas', sub: 'Todas as placas, com etapa e valores' },
    { id: 'clientes', nome: 'Clientes', sub: 'Quem mandou placas e quanto movimentou' },
    { id: 'financeiro', nome: 'Financeiro', sub: 'Resultado do mês, contas a receber e repasses' },
    { id: 'revendedores', nome: 'Revendedores', sub: 'Placas trazidas por revendedores e o que cabe a cada um' },
    { id: 'conversas', nome: 'Conversas', sub: 'WhatsApp ligado às placas' },
    { id: 'atividades', nome: 'Registro de atividades', sub: 'Tudo o que foi feito no CRM, com data e hora' }
  ];
  var ADMIN_VIEWS = { atividades: 1 };
  var ICONS = {
    painel: '<rect x="3" y="3" width="7.5" height="9" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="5" rx="1.6"/><rect x="13.5" y="11" width="7.5" height="10" rx="1.6"/><rect x="3" y="15" width="7.5" height="6" rx="1.6"/>',
    funil: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
    placas: '<rect x="2" y="6" width="20" height="12" rx="2.5"/><path d="M2 9.6h20M6 14.2h3M10.5 14.2h3M15 14.2h3"/>',
    clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.4 3.5 5.2"/>',
    financeiro: '<path d="M3 20.5h18"/><path d="M6 17v-6M10.5 17V6.5M15 17v-4M19.5 17V9"/>',
    revendedores: '<circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="6" r="2.6"/><circle cx="18" cy="18" r="2.6"/><path d="M8.3 10.8l7.4-3.6M8.3 13.2l7.4 3.6"/>',
    conversas: '<path d="M5 4.5h14A1.5 1.5 0 0 1 20.5 6v9.5A1.5 1.5 0 0 1 19 17H9.5L5 20.5V17h0A1.5 1.5 0 0 1 3.5 15.5V6A1.5 1.5 0 0 1 5 4.5z"/>',
    usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5 1.6 0 3 .5 4.1 1.4"/><path d="M18 13v7M14.5 16.5h7"/>',
    atividades: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    lua: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
    seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    zap: '<path d="M4 20l1.3-4A8 8 0 1 1 8.4 19z"/><path d="M9 9.5c0 2.8 2.2 5 5 5l1-1.4-1.6-.9-.9.8c-1-.5-1.9-1.4-2.4-2.4l.8-.9-.9-1.6z"/>',
    lapis: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    lixo: '<path d="M4.5 7h15M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    alerta: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.3"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/>'
  };
  function icon(n) { return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[n] + '</svg>'; }

  var state = {
    rows: [], view: 'painel', filter: 'todas', q: '', kq: '', cq: '', month: today().slice(0, 7), loaded: false, stale: false,
    groups: [], revGroups: [], recGroups: [], confirmPay: null, confirmRev: null, confirmRec: null, confirmDel: null, confirmExamples: false,
    ficha: null, fichaDel: false, nota: '', verCanceladas: false, sel: {}, motivo: null, confirmZerar: null, pagEdit: null, pagDel: null, wa: { status: 'desligado' }, arrastando: false, pendente: false,
    conta: null, dados: { pendentes: 0, ultimoBackup: null, erroBackup: '', externa: false, problemas: 0 }, migracao: null, sessao: null,
    adminSujo: false, desenhado: '',
    atv: { lista: null, fim: false, carregando: false, erro: '', tipo: '', periodo: '7' }
  };
  try { var v = localStorage.getItem('crm-view'); if (VIEWS.some(function (x) { return x.id === v; })) state.view = v; } catch (e) {}
  var editingId = null, delArmed = false, toastTimer = 0, formJid = '';
  var $ = function (id) { return document.getElementById(id); };

  /* Utilidades */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function brl(c) { return ((c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function brlCurto(c) { var v = (c || 0) / 100; return Math.abs(v) < 10000 ? brl(c).replace(/,00$/, '') : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 }); }
  function dec(c) { return ((c || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtDate(s) { if (!s) return ''; var p = s.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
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
  function stageOf(id) { for (var i = 0; i < STAGES.length; i++) if (STAGES[i].id === id) return STAGES[i]; return STAGES[0]; }
  function etapaPill(id) { return '<span class="pill st-' + esc(id) + '"><i></i>' + esc(stageOf(id).nome) + '</span>'; }
  function parseBRL(txt) {
    var s = String(txt || '').replace(/[R$\s]/g, '');
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (!/\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    return Math.round(parseFloat(s) * 100);
  }
  function findPlates(txt) {
    var out = [];
    window.acharPlacas(txt).forEach(function (a) { if (out.indexOf(a.placa) < 0) out.push(a.placa); });
    return out;
  }
  function lucro(r) {
    if (r.etapa === 'removida') return (r.cobrado || 0) - (r.repasse || 0) - (r.custo || 0) - (r.comissao || 0);
    if (r.etapa === 'cancelada') return -(r.custo || 0);
    return null;
  }
  function ganhoDe(r) { return r.etapa === 'cancelada' ? lucro(r) : (r.cobrado || 0) - (r.repasse || 0) - (r.custo || 0) - (r.comissao || 0); }
  function mesDe(r) { return r.etapa === 'removida' ? r.dataRemovida : (r.etapa === 'cancelada' ? r.dataCancelada : null); }
  function noMes(d, m) { return !!d && d.slice(0, 7) === m; }
  /* Pagamento do cliente: lista de pagamentos (valor em centavos). Placa antiga marcada como
     "recebido" e sem lista conta como paga por inteiro, na data em que foi marcada. */
  var FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', transferencia: 'Transferência' };
  var SITUACOES = { nao: 'Não pagou', parte: 'Pagou parte', tudo: 'Pagou tudo' };
  var ANDAMENTOS = { aberto: 'Em aberto', andamento: 'Em andamento' };
  function pagamentosDe(r) {
    if (Array.isArray(r.pagamentos) && r.pagamentos.length) return r.pagamentos;
    if (r.recebido && (r.cobrado || 0) > 0) return [{ id: 'antigo', data: r.dataRecebimento || '', valor: r.cobrado, forma: '', antigo: true }];
    return [];
  }
  function pagoDe(r) { return pagamentosDe(r).reduce(function (t, p) { return t + (Number(p.valor) || 0); }, 0); }
  function saldoDe(r) { return Math.max(0, (r.cobrado || 0) - pagoDe(r)); }
  function situacaoPag(r) { var p = pagoDe(r), c = r.cobrado || 0; return p <= 0 ? 'nao' : (c > 0 && p >= c ? 'tudo' : 'parte'); }
  function idPag() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  // Cópia da lista para editar: o pagamento "antigo" (só a marcação) vira um pagamento de verdade.
  function listaEditavel(r) { return pagamentosDe(r).map(function (p) { var c = Object.assign({}, p); if (c.antigo) { delete c.antigo; c.id = idPag(); } return c; }); }
  function dadosPagamento(cobrado, lista) {
    var pago = lista.reduce(function (t, p) { return t + (Number(p.valor) || 0); }, 0), quitado = (cobrado || 0) > 0 && pago >= cobrado;
    var ult = lista.reduce(function (m, p) { return (p.data || '') > m ? p.data : m; }, '');
    return { pagamentos: lista, recebido: quitado, dataRecebimento: quitado ? (ult || today()) : '' };
  }
  function andamentoDe(r) { return r.andamento === 'andamento' ? 'andamento' : 'aberto'; }
  function aReceber(r) { return r.etapa !== 'cancelada' && (r.cobrado || 0) > 0 && saldoDe(r) > 0; }
  function aRepassar(r) { return r.etapa === 'removida' && (r.repasse || 0) > 0 && !r.repassado; }
  function aPagarRev(r) { return r.etapa === 'removida' && (r.comissao || 0) > 0 && !r.comissaoPaga; }
  function sum(list, f) { return list.reduce(function (t, r) { return t + (f(r) || 0); }, 0); }
  function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function monthLabel(ym) { var p = ym.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); }
  function mesCurto(ym) { var p = ym.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''); }
  function shiftMonth(ym, delta) { var p = ym.split('-'); var d = new Date(+p[0], +p[1] - 1 + delta, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function diasDesde(s) { if (!s) return null; var p = s.split('-'); return Math.max(0, Math.round((new Date(today() + 'T12:00') - new Date(+p[0], +p[1] - 1, +p[2], 12)) / 864e5)); }
  function diasTxt(n) { return n === null ? '' : n === 0 ? 'hoje' : n === 1 ? 'há 1 dia' : 'há ' + n + ' dias'; }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); }
  function chaveFone(txt) {
    var d = String(txt || '').replace(/\D/g, '');
    if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2);
    return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : '';
  }
  function waLink(tel) { var d = String(tel || '').replace(/\D/g, ''); if (d && d.length <= 11) d = '55' + d; return 'https://wa.me/' + d; }
  function bate(r, q) {
    if (!q) return true;
    var qp = q.replace(/[- ]/g, '');
    if (qp && norm(r.placa).indexOf(qp) >= 0) return true;
    if (q.replace(/\D/g, '').length >= 4 && String(r.telefone || '').replace(/\D/g, '').indexOf(q.replace(/\D/g, '')) >= 0) return true;
    return norm([r.cliente, r.telefone, r.parceiro, r.revendedor, r.restricao, r.obs].join(' ')).indexOf(q) >= 0;
  }

  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 3500); }
  function copyText(text, okMsg) {
    function fallback() { $('copy-box').value = text; $('dlg-copy').showModal(); $('copy-box').select(); }
    if (!navigator.clipboard) { fallback(); return; }
    navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
  }

  /* Servidor */
  var ERRO_SALVAR = 'Não consegui salvar. Confira se a janela do CRM Placas está aberta e tente de novo.';
  function chamar(metodo, url, corpo) {
    return fetch(url, { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : undefined, body: corpo ? JSON.stringify(corpo) : undefined })
      .then(function (r) {
      if (r.status === 401) { mostrarLogin(); throw { status: 401 }; }
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw { status: r.status, erro: j.erro }; });
      return r.json(); });
  }
  function urlPlaca(id) { return '/api/placas/' + encodeURIComponent(id); }
  var api = {
    list: function () { return chamar('GET', '/api/placas'); },
    set: function (id, d) { return chamar('PUT', urlPlaca(id), d); },
    update: function (id, d) { return chamar('PATCH', urlPlaca(id), d); },
    del: function (id) { return chamar('DELETE', urlPlaca(id)); }
  };
  function byId(id) { for (var i = 0; i < state.rows.length; i++) if (state.rows[i].id === id) return state.rows[i]; return null; }
  function selecionadas() { return state.rows.filter(function (r) { return state.sel[r.id]; }); }
  function patch(id, data, okMsg) {
    return api.update(id, data).then(function () { if (okMsg) toast(okMsg); }).catch(function () { toast(ERRO_SALVAR); });
  }
  function emSequencia(lista, fn) {
    var feitos = 0;
    return lista.reduce(function (p, r) { return p.then(function () { return fn(r).then(function () { feitos++; }); }); }, Promise.resolve())
      .then(function () { return feitos; }, function () { throw { feitos: feitos }; });
  }

  /* Menu lateral */
  function chats() { return CP.chats ? CP.chats() : []; }
  function renderNav() {
    var abertas = state.rows.filter(function (r) { return OPEN[r.etapa]; }).length;
    var pend = state.rows.filter(function (r) { return aReceber(r) && r.etapa === 'removida' || aRepassar(r); }).length;
    var naoLidas = chats().filter(function (c) { return !c.arquivada; }).reduce(function (t, c) { return t + (c.nao_lidas || 0); }, 0);
    var badges = { placas: abertas, financeiro: pend, conversas: naoLidas };
    $('nav').innerHTML = VIEWS.map(function (v) {
      var b = badges[v.id] ? '<b class="nav-badge' + (v.id === 'conversas' ? ' hot' : '') + '" title="' + (v.id === 'placas' ? 'em andamento' : v.id === 'financeiro' ? 'pendências de pagamento' : 'mensagens não lidas') + '">' + badges[v.id] + '</b>' : '';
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
    $('conta').innerHTML = '';
    var escuro = temaAtual() === 'dark';
    $('btn-tema').innerHTML = icon(escuro ? 'sol' : 'lua') + '<span>' + (escuro ? 'Tema claro' : 'Tema escuro') + '</span>';
  }
  function temaAtual() { return document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
  try { var tema = localStorage.getItem('crm-tema'); if (tema) document.documentElement.setAttribute('data-theme', tema); } catch (e) {}

  function renderNotice() {
    var n = $('notice'), ex = state.rows.filter(function (r) { return r.exemplo; }).length;
    if (state.stale) { n.hidden = false; n.innerHTML = '<span>' + icon('alerta') + (state.loaded ? 'Sem conexão com os dados. O que aparece aqui pode estar desatualizado.' : 'Não consegui carregar as placas. Confira se a janela do CRM Placas está aberta. A página continua tentando.') + '</span>'; return; }
    var mg = state.migracao;
    if (mg && mg.local && !mg.feita) {
      n.hidden = false; n.className = 'notice info';
      n.innerHTML = '<span>' + icon('alerta') + 'Encontrei dados de uma versão bem antiga do CRM neste computador: ' + plural(mg.local.faltam, 'placa que ainda não está', 'placas que ainda não estão') + ' aqui.</span>' +
        '<span class="row"><button class="btn primary" type="button" data-act="migrar"' + (mg.enviando ? ' disabled' : '') + '>' + (mg.enviando ? 'Trazendo… não feche o programa' : 'Trazer para o CRM') + '</button>' + (mg.enviando ? '' : '<button class="link" type="button" data-act="migrar-depois">Agora não</button>') + '</span>';
      return;
    }
    if (state.dados.erroBackup) {
      n.hidden = false; n.className = 'notice';
      n.innerHTML = '<span>' + icon('alerta') + esc(state.dados.erroBackup) + ' A cópia deste computador continua sendo feita.</span><button class="btn" type="button" data-act="abrir-backup">Ver backup</button>';
      return;
    }
    n.className = 'notice';
    if (!ex) { n.hidden = true; n.innerHTML = ''; return; }
    n.hidden = false;
    n.innerHTML = '<span>' + icon('alerta') + plural(ex, 'linha marcada', 'linhas marcadas') + ' como EXEMPLO. Não ' + (ex === 1 ? 'é dado real' : 'são dados reais') + '.</span><button class="btn" type="button" data-act="del-examples">' + (state.confirmExamples ? 'Confirmar: apagar exemplos' : 'Apagar exemplos') + '</button>';
  }

  /* Painel */
  function kpi(o) {
    var tag = o.act ? 'button' : 'div';
    return '<' + tag + ' class="kpi' + (o.tom ? ' ' + o.tom : '') + '"' + (o.act ? ' type="button" ' + o.act : '') + '><span class="kpi-lbl">' + o.lbl + '</span><span class="kpi-val">' + o.val + '</span><span class="kpi-sub">' + o.sub + '</span></' + tag + '>';
  }
  function mesNav() {
    return '<span class="mes-nav"><button type="button" data-act="month" data-d="-1" aria-label="Mês anterior">‹</button><span>' + esc(monthLabel(state.month)) + '</span><button type="button" data-act="month" data-d="1" aria-label="Próximo mês">›</button></span>';
  }
  function renderPainel() {
    var rows = state.rows, open = rows.filter(function (r) { return OPEN[r.etapa]; }), rec = rows.filter(aReceber), rep = rows.filter(aRepassar), rev = rows.filter(aPagarRev);
    var semResp = rows.filter(function (r) { return r.etapa === 'consulta' && r.resposta !== 'confirmou'; });
    var inMonth = rows.filter(function (r) { return noMes(mesDe(r), state.month); });
    var lm = sum(inMonth, lucro), feitas = inMonth.filter(function (r) { return r.etapa === 'removida'; });
    var pendM = sum(feitas, saldoDe);
    var h = '<div class="kpis">' +
      kpi({ act: 'data-act="filter" data-f="abertas"', lbl: 'Placas em andamento', val: open.length, sub: semResp.length ? plural(semResp.length, 'aguarda', 'aguardam') + ' resposta do cliente' : 'da recebida até a remoção' }) +
      kpi({ act: 'data-nav="financeiro"', tom: rec.length ? 'warn' : '', lbl: 'Clientes me devem', val: brl(sum(rec, saldoDe)), sub: plural(rec.length, 'placa', 'placas') + ' a receber' }) +
      kpi({ act: 'data-nav="financeiro"', tom: rep.length ? 'warn' : '', lbl: 'Devo de repasse', val: brl(sum(rep, function (r) { return r.repasse; })), sub: plural(rep.length, 'placa removida', 'placas removidas') }) +
      kpi({ act: 'data-nav="revendedores"', tom: rev.length ? 'warn' : '', lbl: 'Devo a revendedores', val: brl(sum(rev, function (r) { return r.comissao; })), sub: plural(rev.length, 'placa', 'placas') + ' a pagar' }) +
      '<div class="kpi ' + (lm < 0 ? 'bad' : (lm > 0 ? 'good' : '')) + '"><span class="kpi-lbl">Lucro · ' + mesNav() + '</span><span class="kpi-val">' + brl(lm) + '</span><span class="kpi-sub">' + plural(feitas.length, 'removida', 'removidas') + (pendM ? ' · ' + brl(pendM) + ' não recebido' : '') + '</span></div>' +
      '</div>';

    // Funil
    var etapas = ORDER.concat('cancelada').map(function (id) { var l = rows.filter(function (r) { return r.etapa === id; }); return { s: stageOf(id), n: l.length, v: sum(l, function (r) { return r.cobrado; }) }; });
    var max = Math.max.apply(null, [1].concat(etapas.map(function (e) { return e.n; })));
    var funil = '<section class="card"><header class="card-h"><h2>Funil de placas</h2><button class="link" type="button" data-nav="funil">Abrir funil ' + icon('seta') + '</button></header><div class="funnel">' +
      etapas.map(function (e) {
        return '<button class="fun-row" type="button" data-act="filter" data-f="' + e.s.id + '"><span class="fun-lbl">' + esc(e.s.nome) + '</span><span class="fun-bar"><i class="st-' + e.s.id + '" style="width:' + (e.n ? Math.max(3, e.n / max * 100) : 0) + '%"></i></span><b>' + e.n + '</b><span class="small">' + brlCurto(e.v) + '</span></button>';
      }).join('') + '</div></section>';

    // Lucro dos últimos 6 meses
    var meses = [-5, -4, -3, -2, -1, 0].map(function (d) {
      var m = shiftMonth(state.month, d), l = rows.filter(function (r) { return noMes(mesDe(r), m); });
      return { m: m, lucro: sum(l, lucro), n: l.filter(function (r) { return r.etapa === 'removida'; }).length };
    });
    var maxL = Math.max.apply(null, [1].concat(meses.map(function (x) { return Math.abs(x.lucro); })));
    var grafico = '<section class="card"><header class="card-h"><h2>Lucro por mês</h2><span class="small">até ' + esc(monthLabel(state.month)) + '</span></header><div class="bars">' +
      meses.map(function (x) {
        return '<button class="bar-col' + (x.m === state.month ? ' cur' : '') + '" type="button" data-act="ir-mes" data-m="' + x.m + '" title="' + esc(monthLabel(x.m)) + ': ' + brl(x.lucro) + ' em ' + plural(x.n, 'remoção', 'remoções') + '"><span class="bar-val' + (x.lucro < 0 ? ' neg' : '') + '">' + brlCurto(x.lucro) + '</span><span class="bar-track"><i class="' + (x.lucro < 0 ? 'neg' : '') + '" style="height:' + (x.lucro ? Math.max(3, Math.abs(x.lucro) / maxL * 100) : 0) + '%"></i></span><span class="bar-lbl">' + mesCurto(x.m) + '<small>' + x.n + '</small></span></button>';
      }).join('') + '</div></section>';

    // Precisa de atenção
    var itens = [];
    semResp.slice().sort(function (a, b) { return (a.dataConsulta || '').localeCompare(b.dataConsulta || ''); }).forEach(function (r) {
      var d = diasDesde(r.dataConsulta);
      itens.push({ r: r, peso: 2 + (d || 0), txt: 'Em consulta ' + diasTxt(d) + ', sem resposta do cliente', tom: d >= 2 ? 'warn' : '' });
    });
    rows.filter(function (r) { return r.etapa === 'removida' && aReceber(r); }).forEach(function (r) {
      var d = diasDesde(r.dataRemovida);
      itens.push({ r: r, peso: 10 + (d || 0), txt: 'Removida ' + diasTxt(d) + ' e ainda ' + (situacaoPag(r) === 'parte' ? 'falta receber ' + brl(saldoDe(r)) + ' de ' + brl(r.cobrado) : 'não recebi ' + brl(r.cobrado)), tom: 'bad' });
    });
    itens.sort(function (a, b) { return b.peso - a.peso; });
    var naoLidas = chats().filter(function (c) { return !c.arquivada && c.nao_lidas; });
    var atencao = '<section class="card"><header class="card-h"><h2>Precisa de atenção</h2><span class="small">' + plural(itens.length, 'item', 'itens') + '</span></header>' +
      (naoLidas.length ? '<button class="att-row" type="button" data-nav="conversas"><span class="att-ico hot">' + icon('conversas') + '</span><span><b>' + plural(naoLidas.length, 'conversa', 'conversas') + ' com mensagem não lida</b><span class="small">' + esc(naoLidas.slice(0, 3).map(function (c) { return c.nome || c.telefone; }).join(', ')) + '</span></span></button>' : '') +
      (itens.length ? itens.slice(0, 7).map(function (it) {
        return '<button class="att-row" type="button" data-act="ficha" data-id="' + esc(it.r.id) + '"><span class="att-ico ' + it.tom + '">' + icon('alerta') + '</span><span><b>' + esc(fmtPlate(it.r.placa)) + ' · ' + (esc(it.r.cliente) || 'Sem nome') + '</b><span class="small">' + esc(it.txt) + '</span></span></button>';
      }).join('') + (itens.length > 7 ? '<p class="small">E mais ' + (itens.length - 7) + '. Veja no funil.</p>' : '')
        : (naoLidas.length ? '' : '<div class="tudo-ok">' + icon('ok') + '<span>Tudo em dia. Nenhuma pendência com clientes.</span></div>')) +
      '</section>';

    // Últimas placas
    var ultimas = rows.slice(0, 7);
    var recentes = '<section class="card"><header class="card-h"><h2>Últimas placas</h2><button class="link" type="button" data-nav="placas">Ver todas ' + icon('seta') + '</button></header>' +
      (ultimas.length ? '<div class="mini-list">' + ultimas.map(function (r) {
        return '<button class="mini-row" type="button" data-act="ficha" data-id="' + esc(r.id) + '">' + placaHtml(r.placa) + '<span class="mini-cli"><b>' + (esc(r.cliente) || 'Sem nome') + '</b><span class="small">' + (fmtDate(r.dataRecebida) || '') + (r.automatica ? ' · pelo WhatsApp' : '') + '</span></span>' + etapaPill(r.etapa) + '</button>';
      }).join('') + '</div>' : vazio('Nenhuma placa ainda', 'Clique em “Nova placa” ou deixe o WhatsApp conectado: as placas que os clientes mandarem entram sozinhas.')) +
      '</section>';

    return h + '<div class="dash"><div class="dash-col">' + funil + grafico + '</div><div class="dash-col">' + atencao + recentes + '</div></div>';
  }
  function vazio(titulo, texto) {
    if (!state.loaded) titulo = state.stale ? 'Ainda não consegui carregar' : 'Carregando…', texto = state.stale ? 'Confira se a janela do CRM Placas está aberta.' : '';
    return '<div class="empty"><strong>' + titulo + '</strong>' + (texto ? '<span>' + texto + '</span>' : '') + '</div>';
  }

  /* Funil (kanban) */
  var LIMITE_REMOVIDAS = 40;
  function renderFunil() {
    var q = norm(state.kq), rows = state.rows.filter(function (r) { return bate(r, q); });
    var cols = ORDER.slice(); if (state.verCanceladas) cols.push('cancelada');
    var canc = rows.filter(function (r) { return r.etapa === 'cancelada'; }).length;
    var h = '<div class="tools"><div class="search">' + icon('placas') + '<input type="search" id="kq" aria-label="Filtrar o funil" placeholder="Filtrar por placa, cliente ou revendedor" value="' + esc(state.kq) + '"></div>' +
      '<button class="btn" type="button" data-act="ver-canceladas" aria-pressed="' + state.verCanceladas + '">' + (state.verCanceladas ? 'Esconder' : 'Mostrar') + ' “Não fechou” (' + canc + ')</button></div>';
    h += '<div class="kanban">' + cols.map(function (id) {
      var s = stageOf(id), l = rows.filter(function (r) { return r.etapa === id; }), extra = '';
      if (id === 'removida' || id === 'cancelada') {
        l.sort(function (a, b) { return (b[s.dateField] || '').localeCompare(a[s.dateField] || ''); });
        if (l.length > LIMITE_REMOVIDAS) { extra = '<button class="link kmais" type="button" data-act="filter" data-f="' + id + '">Ver as ' + l.length + ' na lista ' + icon('seta') + '</button>'; }
      } else {
        l.sort(function (a, b) { return (a[s.dateField] || '').localeCompare(b[s.dateField] || ''); });
      }
      var total = sum(l, function (r) { return r.cobrado; });
      return '<section class="kcol" data-etapa="' + id + '" aria-label="' + esc(s.nome) + '"><header class="kcol-h"><span class="dot st-' + id + '"></span><h2>' + esc(s.nome) + '</h2><b>' + l.length + '</b><span class="small">' + brlCurto(total) + '</span></header>' +
        '<div class="kcol-body">' + (l.length ? l.slice(0, id === 'removida' || id === 'cancelada' ? LIMITE_REMOVIDAS : l.length).map(kcard).join('') + extra : '<p class="kvazio">Arraste um cartão para cá</p>') + '</div></section>';
    }).join('') + '</div>';
    return h;
  }
  function kcard(r) {
    var s = stageOf(r.etapa), dias = diasDesde(r[s.dateField]), tags = [];
    if (r.restricao) tags.push('<span class="tag-s">' + esc(r.restricao) + '</span>');
    if (r.etapa === 'consulta') tags.push(r.resposta === 'confirmou' ? '<span class="tag-s good">Confirmou</span>' : '<span class="tag-s warn">Sem resposta</span>');
    if (r.etapa === 'remocao') tags.push('<span class="tag-s' + (andamentoDe(r) === 'andamento' ? ' good' : '') + '">' + ANDAMENTOS[andamentoDe(r)] + '</span>');
    if (r.etapa === 'removida' && aReceber(r)) tags.push('<span class="tag-s bad">' + (situacaoPag(r) === 'parte' ? 'Falta ' + brl(saldoDe(r)) : 'A receber') + '</span>');
    if (r.etapa === 'cancelada' && r.motivoCancelamento) tags.push('<span class="tag-s">' + esc(r.motivoCancelamento.slice(0, 40)) + '</span>');
    if (r.revendedor) tags.push('<span class="tag-s">' + esc(r.revendedor) + '</span>');
    if (r.exemplo) tags.push('<span class="tag-s warn">EXEMPLO</span>');
    var parado = OPEN[r.etapa] && dias >= 3;
    return '<article class="kcard" draggable="true" tabindex="0" data-id="' + esc(r.id) + '" data-act="ficha" aria-label="Placa ' + esc(fmtPlate(r.placa)) + ', ' + esc(r.cliente || 'sem nome') + '">' +
      '<div class="kcard-top">' + placaHtml(r.placa) + (r.cobrado ? '<span class="money">' + brl(r.cobrado) + '</span>' : '') + '</div>' +
      '<div class="kcard-cli"><b>' + (esc(r.cliente) || '<span class="small">Sem nome</span>') + '</b><span class="small' + (parado ? ' parado' : '') + '">' + esc(diasTxt(dias)) + '</span></div>' +
      (tags.length ? '<div class="kcard-tags">' + tags.join('') + '</div>' : '') +
      passoHtml(r, 'k', true) +
      '</article>';
  }
  function moverPara(r, etapa, msg, extra) {
    var s = stageOf(etapa), d = Object.assign({ etapa: etapa }, extra || {});
    if (!r[s.dateField]) d[s.dateField] = today();
    if (etapa === 'remocao' && !r.andamento && !d.andamento) d.andamento = 'aberto';
    return patch(r.id, d, msg || fmtPlate(r.placa) + ': ' + s.nome.toLowerCase() + '.');
  }
  function advance(r) {
    if (r.etapa === 'recebida') { abrirEnvio([r.id]); return; }
    var i = ORDER.indexOf(r.etapa); if (i < 0 || i >= ORDER.length - 1) return;
    moverPara(r, ORDER[i + 1]);
  }

  /* Próximo passo da placa, direto na linha, no cartão e na ficha */
  function segmentos(r, ctx, act, atual, opcoes, rotulo) {
    return '<span class="resp" role="group" aria-label="' + esc(rotulo) + '">' + opcoes.map(function (o) {
      return '<button class="resp-btn' + (o[2] ? ' ' + o[2] : '') + '" type="button" data-act="' + act + '" data-v="' + esc(o[0]) + '" data-fk="' + ctx + act + o[0] + r.id + '" aria-pressed="' + (atual === o[0]) + '">' + esc(o[1]) + '</button>';
    }).join('') + '</span>';
  }
  function restricaoSeg(r, ctx) { return segmentos(r, ctx, 'restr', r.restricao || '', [['Web', 'Web', 'sim'], ['WS', 'WS', 'sim']], 'Restrição: Web ou WS'); }
  function motivoHtml(r, ctx) {
    var m = state.motivo, de = m.de === 'remocao' ? 'Por que não removeu?' : 'Por que não vai para remoção?', idc = 'mot-' + ctx + '-' + r.id;
    return '<div class="motivo"><label class="small" for="' + esc(idc) + '">' + de + '</label><input type="text" id="' + esc(idc) + '" data-keep data-fk="' + esc(idc) + '" maxlength="300" autocomplete="off" placeholder="Ex.: sem restrição, cliente desistiu">' +
      '<span class="row"><button class="btn primary" type="button" data-act="motivo-ok">Confirmar: não fechou</button><button class="link" type="button" data-act="motivo-cancel">Voltar</button></span></div>';
  }
  // ctx: l = lista, k = cartão do funil, f = ficha. comRestr: mostra Web/WS junto da pergunta.
  function passoHtml(r, ctx, comRestr) {
    if (state.motivo && state.motivo.id === r.id) return motivoHtml(r, ctx);
    if (r.etapa === 'recebida') return '<button class="link" type="button" data-act="advance">Enviar para consulta ' + icon('seta') + '</button>';
    if (r.etapa === 'consulta') {
      return '<div class="passo">' + (comRestr ? '<span class="passo-lin"><span class="small">Resultado:</span>' + restricaoSeg(r, ctx) + '</span>' : '') +
        '<span class="passo-lin"><span class="small">Vai para remoção?</span><span class="row"><button class="btn mini" type="button" data-act="ir-remocao" data-fk="' + ctx + 'sim' + esc(r.id) + '"' + (r.restricao ? '' : ' disabled title="Escolha antes Web ou WS"') + '>Sim</button><button class="btn mini" type="button" data-act="nao-fechou" data-de="consulta">Não</button></span></span>' +
        (r.restricao ? '' : '<span class="small">Escolha Web ou WS para seguir.</span>') + '</div>';
    }
    if (r.etapa === 'remocao') {
      return '<div class="passo"><span class="passo-lin">' + segmentos(r, ctx, 'andam', andamentoDe(r), [['aberto', 'Em aberto'], ['andamento', 'Em andamento', 'sim']], 'Andamento da remoção') + '</span>' +
        '<span class="row"><button class="btn mini ok" type="button" data-act="removida">Removida</button><button class="btn mini" type="button" data-act="nao-fechou" data-de="remocao">Não removeu</button></span></div>';
    }
    return '';
  }
  function etapaSelect(r, ctx) {
    return '<select class="mini-sel" data-change="etapa" data-fk="' + ctx + 'etapa' + esc(r.id) + '" aria-label="Mudar etapa da placa ' + esc(fmtPlate(r.placa)) + '">' + STAGES.map(function (s) { return '<option value="' + s.id + '"' + (s.id === r.etapa ? ' selected' : '') + '>' + esc(s.nome) + '</option>'; }).join('') + '</select>';
  }

  /* Lista de placas */
  function visibleRows() {
    var q = norm(state.q), f = state.filter;
    return state.rows.filter(function (r) {
      if (f === 'abertas' && !OPEN[r.etapa]) return false;
      if (f === 'areceber' && !aReceber(r)) return false;
      if (f === 'consulta-sem' && (r.etapa !== 'consulta' || r.resposta === 'confirmou')) return false;
      if (f === 'consulta-sim' && (r.etapa !== 'consulta' || r.resposta !== 'confirmou')) return false;
      if (f.indexOf('remocao-') === 0 && (r.etapa !== 'remocao' || andamentoDe(r) !== f.slice(8))) return false;
      if (f !== 'todas' && f !== 'abertas' && f !== 'areceber' && f.indexOf('consulta-') !== 0 && f.indexOf('remocao-') !== 0 && r.etapa !== f) return false;
      return bate(r, q);
    });
  }
  function chipsHtml() {
    var counts = {}; state.rows.forEach(function (r) { counts[r.etapa] = (counts[r.etapa] || 0) + 1; });
    var defs = [{ id: 'todas', nome: 'Todas', n: state.rows.length }, { id: 'abertas', nome: 'Em andamento', n: state.rows.filter(function (r) { return OPEN[r.etapa]; }).length }];
    if (state.filter === 'areceber') defs.push({ id: 'areceber', nome: 'A receber', n: state.rows.filter(aReceber).length });
    STAGES.forEach(function (s) { defs.push({ id: s.id, nome: s.nome, n: counts[s.id] || 0, st: s.id }); });
    if (state.filter.indexOf('consulta') === 0) {
      var emConsulta = state.rows.filter(function (r) { return r.etapa === 'consulta'; });
      var confirmaram = emConsulta.filter(function (r) { return r.resposta === 'confirmou'; }).length;
      defs.push({ id: 'consulta-sem', nome: 'Sem resposta', n: emConsulta.length - confirmaram });
      defs.push({ id: 'consulta-sim', nome: 'Confirmaram', n: confirmaram });
    }
    if (state.filter.indexOf('remocao') === 0) {
      var emRemocao = state.rows.filter(function (r) { return r.etapa === 'remocao'; });
      var andando = emRemocao.filter(function (r) { return andamentoDe(r) === 'andamento'; }).length;
      defs.push({ id: 'remocao-aberto', nome: 'Em aberto', n: emRemocao.length - andando });
      defs.push({ id: 'remocao-andamento', nome: 'Em andamento', n: andando });
    }
    return defs.map(function (d) { return '<button class="chip" type="button" data-act="filter" data-f="' + d.id + '" aria-pressed="' + (state.filter === d.id) + '">' + (d.st ? '<i class="dot st-' + d.st + '"></i>' : '') + esc(d.nome) + '<b>' + d.n + '</b></button>'; }).join('');
  }
  function respostaHtml(r, comDica) {
    var sim = r.resposta === 'confirmou', dica = '';
    var info = comDica && CP.infoChat ? CP.infoChat(r) : null;
    if (info) {
      dica = info.ts ? 'Última mensagem do cliente: ' + new Date(info.ts * 1000).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'O cliente ainda não escreveu';
      if (info.naoLidas) dica += ' · ' + plural(info.naoLidas, 'não lida', 'não lidas');
    }
    return '<div class="resp" role="group" aria-label="Resposta do cliente">' +
      '<button class="resp-btn" type="button" data-act="resp" data-v="" aria-pressed="' + !sim + '">Sem resposta</button>' +
      '<button class="resp-btn sim" type="button" data-act="resp" data-v="confirmou" aria-pressed="' + sim + '">Confirmou</button></div>' +
      (dica ? '<span class="small">' + esc(dica) + '</span>' : '');
  }
  function definirResposta(id, v) {
    return patch(id, { resposta: v, dataResposta: v ? today() : '' }, v ? 'Marcado: cliente confirmou a remoção.' : 'Marcado: sem resposta.');
  }
  function stageCell(r, comRestr) {
    var s = stageOf(r.etapa), done = r.etapa === 'removida', off = r.etapa === 'cancelada', meter = '';
    if (!off) meter = '<span class="meter' + (done ? ' done' : '') + '" aria-hidden="true">' + ORDER.map(function (_, i) { return '<i class="' + (i < s.passo ? 'on' : '') + '"></i>'; }).join('') + '</span>';
    var when = r[s.dateField] ? '<span class="small">' + fmtDate(r[s.dateField]) + '</span>' : '';
    if (off && r.motivoCancelamento) when += '<span class="small">Motivo: ' + esc(r.motivoCancelamento) + '</span>';
    var next = passoHtml(r, 'l', comRestr);
    var excluir = '';
    if (OPEN[r.etapa]) {
      excluir = state.confirmDel === r.id
        ? '<span class="del-confirma"><button class="link link-del" type="button" data-act="del-conf">Confirmar exclusão</button><button class="link" type="button" data-act="del-cancel">Cancelar</button></span>'
        : '<button class="link link-del" type="button" data-act="del-ask">' + (r.etapa === 'consulta' ? 'Sem restrição: excluir' : 'Excluir') + '</button>';
    }
    return '<div class="stage">' + meter + '<span class="stage-name' + (done ? ' done' : '') + (off ? ' off' : '') + '">' + esc(s.nome) + '</span>' + when + etapaSelect(r, 'l') + (r.etapa === 'consulta' ? respostaHtml(r, true) : '') + next + excluir + '</div>';
  }
  function pagSelect(r, ctx) {
    var sit = situacaoPag(r);
    return '<select class="mini-sel pag-' + sit + '" data-change="pag" data-fk="' + ctx + 'pag' + esc(r.id) + '" aria-label="Pagamento do cliente, placa ' + esc(fmtPlate(r.placa)) + '">' +
      ['nao', 'parte', 'tudo'].map(function (k) { return '<option value="' + k + '"' + (k === sit ? ' selected' : '') + '>' + SITUACOES[k] + '</option>'; }).join('') + '</select>';
  }
  function zerarHtml(r) {
    return '<span class="del-confirma"><span class="small">Apagar ' + plural(pagamentosDe(r).length, 'pagamento', 'pagamentos') + ' (' + brl(pagoDe(r)) + ')?</span><button class="link link-del" type="button" data-act="zerar-conf">Confirmar</button><button class="link" type="button" data-act="zerar-cancel">Cancelar</button></span>';
  }
  function cobradoCell(r, ctx) {
    if (!(r.cobrado > 0)) return r.etapa === 'cancelada' ? '<span class="small">Sem cobrança</span>' : '<button class="link" type="button" data-act="edit">Definir valor</button>';
    var sit = situacaoPag(r), h = '<span class="money">' + brl(r.cobrado) + '</span>';
    if (r.etapa === 'cancelada' && sit === 'nao') return h;
    h += '<br>' + pagSelect(r, ctx || 'l');
    if (sit === 'parte') h += '<br><span class="small">pagou ' + brl(pagoDe(r)) + (r.etapa === 'cancelada' ? '' : ' · falta ' + brl(saldoDe(r))) + '</span>';
    if (state.confirmZerar === r.id) h += '<br>' + zerarHtml(r);
    return h;
  }
  function repasseCell(r) {
    if (!(r.repasse > 0)) return r.etapa === 'cancelada' ? '<span class="small">Sem repasse</span>' : '<button class="link" type="button" data-act="edit">Definir repasse</button>' + (r.parceiro ? '<br><span class="small">' + esc(r.parceiro) + '</span>' : '');
    var cls = r.repassado ? 'paid' : (r.etapa === 'removida' ? 'pending' : 'idle');
    var txt = r.repassado ? 'Repassado ✓' : (r.etapa === 'removida' ? 'A repassar' : 'Previsto');
    var flag = r.etapa === 'cancelada' && !r.repassado ? '' : '<br><button class="flag ' + cls + '" type="button" data-act="toggle-rep" title="Clique quando pagar">' + txt + '</button>';
    return '<span class="money">' + brl(r.repasse) + '</span>' + (r.parceiro ? '<br><span class="small">' + esc(r.parceiro) + '</span>' : '') + flag;
  }
  function comissaoCell(r) {
    if (!(r.comissao > 0)) return r.etapa === 'cancelada' ? '<span class="small">Sem valor</span>' : '<button class="link" type="button" data-act="edit">Definir valor</button>';
    var cls = r.comissaoPaga ? 'paid' : (r.etapa === 'removida' ? 'pending' : 'idle');
    var txt = r.comissaoPaga ? 'Pago ✓' : (r.etapa === 'removida' ? 'A pagar' : 'Previsto');
    var flag = r.etapa === 'cancelada' && !r.comissaoPaga ? '' : '<br><button class="flag ' + cls + '" type="button" data-act="toggle-com" title="Clique quando pagar">' + txt + '</button>';
    return '<span class="money">' + brl(r.comissao) + '</span>' + flag;
  }
  function clienteCell(r) {
    var phone = r.telefone ? '<br><a class="small" href="' + esc(waLink(r.telefone)) + '" target="_blank" rel="noopener">' + esc(r.telefone) + '</a>' : '';
    var conversa = r.jid || r.telefone ? '<br><button class="link" type="button" data-act="abrir-conversa">Abrir conversa ' + icon('seta') + '</button>' : '';
    return '<span class="strong">' + (esc(r.cliente) || '<span class="small">Sem nome</span>') + '</span>' + phone + conversa + (r.revendedor ? '<br><span class="small">Revendedor: ' + esc(r.revendedor) + (r.comissao ? ' (' + brl(r.comissao) + ')' : '') + '</span>' : '');
  }
  function rowHtml(r) {
    var l = lucro(r);
    var marcada = !!state.sel[r.id];
    return '<tr data-id="' + esc(r.id) + '"' + (marcada ? ' class="marcada"' : '') + '>' +
      '<td data-label="Selecionar" class="sel-col"><label class="check"><input type="checkbox" data-change="sel" data-fk="sel' + esc(r.id) + '"' + (marcada ? ' checked' : '') + '><span class="sr-only">Selecionar a placa </span><span class="sel-txt">' + esc(fmtPlate(r.placa)) + '</span></label></td>' +
      '<td data-label="Placa"><button class="plate" type="button" data-act="ficha" title="Abrir ficha da placa">' + placaHtml(r.placa) + '</button>' + (r.exemplo ? '<span class="tag">EXEMPLO</span>' : '') + '</td>' +
      '<td data-label="Cliente">' + clienteCell(r) + '</td>' +
      '<td data-label="Restrição">' + restricaoSeg(r, 'l') + (r.restricao ? '' : '<br><span class="small">Não informada</span>') + (r.obs ? '<br><span class="small">' + esc(r.obs) + '</span>' : '') + '</td>' +
      '<td data-label="Etapa">' + stageCell(r, false) + '</td>' +
      '<td data-label="Cobrado" class="num">' + cobradoCell(r) + '</td>' +
      '<td data-label="Repasse" class="num">' + repasseCell(r) + '</td>' +
      '<td data-label="Lucro" class="num">' + (l === null ? '<span class="small">Ao concluir</span>' : '<span class="money' + (l < 0 ? ' neg' : '') + '">' + brl(l) + '</span>') + '</td>' +
      '</tr>';
  }
  function renderPlacas() {
    var rows = visibleRows();
    var copy = rows.length ? '<button class="btn" type="button" data-act="copy-plates">Copiar ' + plural(rows.length, 'placa', 'placas') + '</button>' : '';
    var recebidas = state.rows.filter(function (r) { return r.etapa === 'recebida'; }).length;
    var marcar = recebidas ? '<button class="btn" type="button" data-act="sel-recebidas">Marcar todas as recebidas (' + recebidas + ')</button>' : '';
    var nSel = selecionadas().length;
    var barra = nSel ? '<div class="sel-bar" role="region" aria-label="Placas selecionadas"><b>' + plural(nSel, 'placa selecionada', 'placas selecionadas') + '</b><button class="btn primary" type="button" data-act="sel-enviar">Enviar para consulta ' + icon('seta') + '</button><button class="link" type="button" data-act="sel-limpar">Limpar seleção</button></div>' : '';
    var h = '<div class="chips" role="group" aria-label="Filtrar por etapa">' + chipsHtml() + '</div>' +
      '<div class="tools"><div class="search">' + icon('placas') + '<input type="search" id="q" aria-label="Buscar" placeholder="Buscar placa, cliente ou quem removeu" value="' + esc(state.q) + '"></div>' + marcar + copy + '</div>' + barra;
    if (!rows.length) {
      h += '<div class="table-box">' + (state.rows.length ? vazio('Nenhuma placa neste filtro', 'Troque a etapa ou limpe a busca.') : vazio('Nenhuma placa ainda', 'Clique em “Nova placa” e cole a mensagem que o cliente mandou.')) + '</div>';
    } else {
      h += '<div class="table-box"><table><thead><tr><th class="sel-col"><span class="sr-only">Selecionar</span></th><th>Placa</th><th>Cliente</th><th>Restrição</th><th>Etapa</th><th class="num">Cobrado</th><th class="num">Repasse</th><th class="num">Lucro</th></tr></thead><tbody>' + rows.map(rowHtml).join('') + '</tbody></table></div>' +
        '<p class="hint">Troque etapa, Web/WS e pagamento direto na linha. Clique em “A repassar” quando pagar quem removeu. Clique na placa para abrir a ficha.</p>';
    }
    return h;
  }

  /* Clientes */
  function listaClientes() {
    var mapa = {}, porNome = {}, lista = [];
    function novo(chave, r) { var c = { chave: chave, nome: '', telefone: '', jid: '', placas: [] }; mapa[chave] = c; lista.push(c); return c; }
    // Primeiro quem tem telefone, depois quem só tem nome (junta ao mesmo cliente quando o nome bate).
    state.rows.forEach(function (r) {
      var f = chaveFone(r.telefone); if (!f) return;
      var c = mapa['f' + f] || novo('f' + f, r); c.placas.push(r);
    });
    lista.forEach(function (c) { c.placas.forEach(function (r) { if (r.cliente && !porNome[norm(r.cliente)]) porNome[norm(r.cliente)] = c; }); });
    state.rows.forEach(function (r) {
      if (chaveFone(r.telefone)) return;
      var n = norm(r.cliente), c = n && porNome[n];
      if (!c) { var k = n ? 'n' + n : (r.jid ? 'j' + r.jid : 'sem'); c = mapa[k] || novo(k, r); }
      c.placas.push(r);
    });
    lista.forEach(function (c) {
      c.placas.forEach(function (r) { if (!c.nome && r.cliente) c.nome = r.cliente; if (!c.telefone && r.telefone) c.telefone = r.telefone; if (!c.jid && r.jid) c.jid = r.jid; });
      var ativas = c.placas.filter(function (r) { return r.etapa !== 'cancelada'; });
      c.abertas = c.placas.filter(function (r) { return OPEN[r.etapa]; }).length;
      c.removidas = c.placas.filter(function (r) { return r.etapa === 'removida'; }).length;
      c.faturado = sum(ativas, function (r) { return r.cobrado; });
      c.aReceber = sum(c.placas.filter(aReceber), saldoDe);
      c.lucro = sum(c.placas, function (r) { var l = lucro(r); return l === null ? 0 : l; });
      c.ultima = c.placas.reduce(function (m, r) { return (r.dataRecebida || '') > m ? r.dataRecebida : m; }, '');
      c.revendedores = c.placas.map(function (r) { return r.revendedor; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    });
    lista.sort(function (a, b) { return b.ultima.localeCompare(a.ultima); });
    return lista;
  }
  function clientePorChave(k) { var l = listaClientes(); for (var i = 0; i < l.length; i++) if (l[i].chave === k) return l[i]; return null; }
  function renderClientes() {
    var todos = listaClientes(), q = norm(state.cq);
    var lista = todos.filter(function (c) { return !q || c.placas.some(function (r) { return bate(r, q); }); });
    var comAberto = todos.filter(function (c) { return c.abertas; }).length, devendo = todos.filter(function (c) { return c.aReceber; });
    var recorrentes = todos.filter(function (c) { return c.placas.length > 1; }).length;
    var h = '<div class="kpis">' +
      kpi({ lbl: 'Clientes', val: todos.length, sub: plural(recorrentes, 'mandou mais de uma placa', 'mandaram mais de uma placa') }) +
      kpi({ lbl: 'Com placa em andamento', val: comAberto, sub: 'aguardando conclusão' }) +
      kpi({ tom: devendo.length ? 'warn' : '', lbl: 'Clientes devendo', val: devendo.length, sub: brl(sum(devendo, function (c) { return c.aReceber; })) + ' no total' }) +
      '</div>' +
      '<div class="tools"><div class="search">' + icon('clientes') + '<input type="search" id="cq" aria-label="Buscar cliente" placeholder="Buscar cliente, telefone ou placa" value="' + esc(state.cq) + '"></div></div>';
    if (!lista.length) return h + '<div class="table-box">' + (todos.length ? vazio('Nenhum cliente encontrado', 'Limpe a busca para ver todos.') : vazio('Nenhum cliente ainda', 'Os clientes aparecem aqui a partir das placas cadastradas.')) + '</div>';
    return h + '<div class="table-box"><table class="clicavel"><thead><tr><th>Cliente</th><th>Placas</th><th class="num">Faturado</th><th class="num">A receber</th><th class="num">Lucro</th><th>Último pedido</th></tr></thead><tbody>' +
      lista.map(function (c) {
        return '<tr data-act="cliente" data-chave="' + esc(c.chave) + '" tabindex="0">' +
          '<td data-label="Cliente"><span class="avatar">' + esc(iniciais(c.nome || c.telefone)) + '</span><span class="cli-nome"><span class="strong">' + (esc(c.nome) || '<span class="small">Sem nome</span>') + '</span>' + (c.telefone ? '<span class="small">' + esc(c.telefone) + '</span>' : '') + (c.revendedores.length ? '<span class="small">via ' + esc(c.revendedores.join(', ')) + '</span>' : '') + '</span></td>' +
          '<td data-label="Placas"><span class="strong">' + c.placas.length + '</span>' + (c.abertas ? ' <span class="pill st-consulta"><i></i>' + c.abertas + ' em andamento</span>' : '') + '</td>' +
          '<td data-label="Faturado" class="num"><span class="money">' + brl(c.faturado) + '</span></td>' +
          '<td data-label="A receber" class="num">' + (c.aReceber ? '<span class="money warn-txt">' + brl(c.aReceber) + '</span>' : '<span class="small">—</span>') + '</td>' +
          '<td data-label="Lucro" class="num"><span class="money' + (c.lucro < 0 ? ' neg' : '') + '">' + brl(c.lucro) + '</span></td>' +
          '<td data-label="Último pedido">' + (fmtDate(c.ultima) || '—') + '<br><span class="small">' + esc(diasTxt(diasDesde(c.ultima))) + '</span></td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function iniciais(s) {
    s = String(s || '').trim();
    if (!s) return '?';
    if (/^\+?[\d\s()-]+$/.test(s)) return '#';
    var p = s.split(/\s+/); return ((p[0][0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
  }

  /* Financeiro */
  function renderFinanceiro() {
    var rows = state.rows, m = state.month;
    var removidas = rows.filter(function (r) { return r.etapa === 'removida' && noMes(r.dataRemovida, m); });
    var canceladas = rows.filter(function (r) { return r.etapa === 'cancelada' && noMes(r.dataCancelada, m); });
    var fat = sum(removidas, function (r) { return r.cobrado; }), repa = sum(removidas, function (r) { return r.repasse; });
    var cust = sum(removidas.concat(canceladas), function (r) { return r.custo; }), com = sum(removidas, function (r) { return r.comissao; });
    var res = fat - repa - cust - com;
    var entrou = sum(rows, function (r) { return sum(pagamentosDe(r).filter(function (p) { return noMes(p.data, m); }), function (p) { return Number(p.valor) || 0; }); });
    var saiuRep = sum(rows.filter(function (r) { return r.repassado && noMes(r.dataRepasse, m); }), function (r) { return r.repasse; });
    var saiuCom = sum(rows.filter(function (r) { return r.comissaoPaga && noMes(r.dataComissao, m); }), function (r) { return r.comissao; });
    var margem = fat ? Math.round(res / fat * 100) : 0;
    var h = '<div class="tools"><div class="mes-grande">' + mesNav() + '</div><span class="small">O resultado conta as placas removidas no mês. O caixa conta os pagamentos com data no mês.</span></div>';
    h += '<div class="fin-top"><section class="card"><header class="card-h"><h2>Resultado do mês</h2><span class="small">' + plural(removidas.length, 'removida', 'removidas') + (canceladas.length ? ' · ' + plural(canceladas.length, 'não fechou', 'não fecharam') : '') + '</span></header>' +
      '<dl class="dre">' +
        '<div><dt>Faturado</dt><dd>' + brl(fat) + '</dd></div>' +
        '<div class="menos"><dt>Repasses a quem removeu</dt><dd>− ' + brl(repa) + '</dd></div>' +
        '<div class="menos"><dt>Custos de consulta</dt><dd>− ' + brl(cust) + '</dd></div>' +
        '<div class="menos"><dt>Revendedores</dt><dd>− ' + brl(com) + '</dd></div>' +
        '<div class="total ' + (res < 0 ? 'bad' : 'good') + '"><dt>Lucro' + (fat ? ' <span class="small">margem de ' + margem + '%</span>' : '') + '</dt><dd>' + brl(res) + '</dd></div>' +
      '</dl></section>' +
      '<section class="card"><header class="card-h"><h2>Caixa do mês</h2></header><dl class="dre">' +
        '<div><dt>Recebido de clientes</dt><dd class="good-txt">' + brl(entrou) + '</dd></div>' +
        '<div class="menos"><dt>Repasses pagos</dt><dd>− ' + brl(saiuRep) + '</dd></div>' +
        '<div class="menos"><dt>Revendedores pagos</dt><dd>− ' + brl(saiuCom) + '</dd></div>' +
        '<div class="total ' + (entrou - saiuRep - saiuCom < 0 ? 'bad' : 'good') + '"><dt>Saldo</dt><dd>' + brl(entrou - saiuRep - saiuCom) + '</dd></div>' +
      '</dl></section></div>';
    return h + '<h2 class="section">A receber de clientes</h2>' + renderAReceber() + '<h2 class="section">Repasses a pagar</h2>' + renderRepasses();
  }
  function renderAReceber() {
    var mapa = {}, nomes = [];
    state.rows.filter(aReceber).forEach(function (r) { var k = r.cliente || r.telefone || 'Sem nome'; if (!mapa[k]) { mapa[k] = []; nomes.push(k); } mapa[k].push(r); });
    state.recGroups = nomes.map(function (n) { var l = mapa[n]; return { nome: n, rows: l, total: sum(l, saldoDe), prontas: l.filter(function (r) { return r.etapa === 'removida'; }).length }; })
      .sort(function (a, b) { return b.prontas - a.prontas || b.total - a.total; });
    if (!state.recGroups.length) return '<div class="table-box">' + vazio('Ninguém te deve', 'Placas com valor cobrado e ainda não recebido aparecem aqui, separadas por cliente.') + '</div>';
    return '<div class="groups cols">' + state.recGroups.map(function (g, i) {
      var armed = state.confirmRec === g.nome;
      return '<section class="group" data-c="' + i + '"><div class="group-head"><h2>' + esc(g.nome) + '</h2><span class="total">' + brl(g.total) + '</span></div><ul>' +
        g.rows.map(function (r) { return '<li data-id="' + esc(r.id) + '"><span><button class="plate" type="button" data-act="ficha">' + placaHtml(r.placa) + '</button> ' + etapaPill(r.etapa) + (situacaoPag(r) === 'parte' ? ' <span class="small">pagou ' + brl(pagoDe(r)) + ' de ' + brl(r.cobrado) + '</span>' : '') + '</span><span class="money">' + brl(saldoDe(r)) + '</span></li>'; }).join('') +
        '</ul><div class="row"><button class="btn" type="button" data-act="rec-copy">Copiar cobrança</button><button class="btn ' + (armed ? 'primary' : '') + '" type="button" data-act="rec-pay">' + (armed ? 'Confirmar recebimento de ' + brl(g.total) : 'Marcar tudo como recebido') + '</button>' + (armed ? '<button class="link" type="button" data-act="rec-cancel">Cancelar</button>' : '') + '</div></section>';
    }).join('') + '</div>';
  }
  function renderRepasses() {
    var map = {}, names = [];
    state.rows.filter(aRepassar).forEach(function (r) { var k = r.parceiro || 'Sem nome definido'; if (!map[k]) { map[k] = []; names.push(k); } map[k].push(r); });
    names.sort();
    state.groups = names.map(function (n) { return { nome: n, rows: map[n], total: sum(map[n], function (r) { return r.repasse; }) }; });
    var html = '<div class="groups cols">';
    if (!state.groups.length) html += '<div class="table-box">' + vazio('Nenhum repasse pendente', 'Quando uma placa com valor de repasse for marcada como removida, ela aparece aqui, separada por quem removeu.') + '</div>';
    state.groups.forEach(function (g, i) {
      var armed = state.confirmPay === g.nome;
      html += '<section class="group" data-i="' + i + '"><div class="group-head"><h2>' + esc(g.nome) + '</h2><span class="total">' + brl(g.total) + '</span></div><ul>' +
        g.rows.map(function (r) { return '<li data-id="' + esc(r.id) + '"><span><button class="plate" type="button" data-act="ficha" title="Abrir ficha">' + placaHtml(r.placa) + '</button>' + (r.exemplo ? '<span class="tag">EXEMPLO</span>' : '') + ' <span class="small">removida em ' + (fmtDate(r.dataRemovida) || 'data não informada') + '</span></span><span class="money">' + brl(r.repasse) + '</span></li>'; }).join('') +
        '</ul><div class="row"><button class="btn" type="button" data-act="copy-group">Copiar resumo</button><button class="btn ' + (armed ? 'primary' : '') + '" type="button" data-act="pay-group">' + (armed ? 'Confirmar pagamento de ' + brl(g.total) : 'Marcar tudo como repassado') + '</button>' + (armed ? '<button class="link" type="button" data-act="pay-cancel">Cancelar</button>' : '') + '</div></section>';
    });
    html += '</div>';
    var pagos = state.rows.filter(function (r) { return r.repassado && r.repasse > 0 && noMes(r.dataRepasse, state.month); });
    if (pagos.length) {
      var byName = {}; pagos.forEach(function (r) { var k = r.parceiro || 'Sem nome definido'; byName[k] = (byName[k] || 0) + r.repasse; });
      html += '<h2 class="section">Já repassado em ' + esc(monthLabel(state.month)) + '</h2><div class="group"><ul>' + Object.keys(byName).sort().map(function (k) { return '<li><span>' + esc(k) + '</span><span class="money">' + brl(byName[k]) + '</span></li>'; }).join('') + '</ul></div>';
    }
    return html;
  }
  function pagarEmGrupo(lista, dados, okMsg, confirmKey) {
    var t = today();
    emSequencia(lista, function (r) { return api.update(r.id, dados(t, r)); })
      .then(function () { state[confirmKey] = null; render(); toast(okMsg); })
      .catch(function (e) { toast(ERRO_SALVAR + ' Foram marcadas ' + (e.feitos || 0) + ' de ' + lista.length + '.'); });
  }

  /* Revendedores */
  function revRowHtml(r) {
    var g = ganhoDe(r), concluida = r.etapa === 'removida' || r.etapa === 'cancelada';
    return '<tr data-id="' + esc(r.id) + '">' +
      '<td data-label="Placa"><button class="plate" type="button" data-act="ficha" title="Abrir ficha">' + placaHtml(r.placa) + '</button></td>' +
      '<td data-label="Cliente">' + (esc(r.cliente) || '<span class="small">Sem nome</span>') + '</td>' +
      '<td data-label="Etapa">' + stageCell(r, true) + '</td>' +
      '<td data-label="Eu recebo" class="num">' + cobradoCell(r) + '</td>' +
      '<td data-label="Repasso a quem removeu" class="num">' + repasseCell(r) + '</td>' +
      '<td data-label="Pago ao revendedor" class="num">' + comissaoCell(r) + '</td>' +
      '<td data-label="Meu ganho" class="num"><span class="money' + (g < 0 ? ' neg' : '') + '">' + brl(g) + '</span>' + (concluida ? '' : '<br><span class="small">previsto</span>') + '</td>' +
      '</tr>';
  }
  function renderRevendedores() {
    var mapa = {}, nomes = [];
    state.rows.filter(function (r) { return r.revendedor; }).forEach(function (r) {
      if (!mapa[r.revendedor]) { mapa[r.revendedor] = []; nomes.push(r.revendedor); }
      mapa[r.revendedor].push(r);
    });
    nomes.sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
    state.revGroups = nomes.map(function (n) {
      var linhas = mapa[n], ativas = linhas.filter(function (r) { return r.etapa !== 'cancelada'; }), pendentes = linhas.filter(aPagarRev);
      return { nome: n, linhas: linhas, pendentes: pendentes, ativas: ativas.length,
        recebo: sum(ativas, function (r) { return r.cobrado; }), repasso: sum(ativas, function (r) { return r.repasse; }),
        aPagar: sum(pendentes, function (r) { return r.comissao; }), ganho: sum(linhas, ganhoDe) };
    });
    var html = '<div class="tools"><p class="hint">Cada revendedor reúne as placas que ele passou e quanto cabe a cada um.</p><button class="btn primary" type="button" data-act="rev-nova">+ Placa de revendedor</button></div><div class="groups">';
    if (!state.revGroups.length) html += '<div class="table-box">' + vazio('Nenhuma placa de revendedor ainda', 'Clique em “+ Placa de revendedor”, escreva o nome dele e os valores.') + '</div>';
    state.revGroups.forEach(function (g, i) {
      var armado = state.confirmRev === g.nome;
      html += '<section class="group" data-r="' + i + '"><div class="group-head"><h2>' + esc(g.nome) + '</h2><button class="btn" type="button" data-act="rev-nova">+ Placa</button></div>' +
        '<div class="rev-metrics">' +
          '<div><span class="lbl">Placas</span><b>' + g.ativas + '</b></div>' +
          '<div><span class="lbl">Eu recebo</span><b>' + brl(g.recebo) + '</b></div>' +
          '<div><span class="lbl">Repasso a quem removeu</span><b>' + brl(g.repasso) + '</b></div>' +
          '<div><span class="lbl">Devo ao revendedor agora</span><b class="' + (g.aPagar ? 'warn' : '') + '">' + brl(g.aPagar) + '</b></div>' +
          '<div><span class="lbl">Meu ganho</span><b class="' + (g.ganho < 0 ? 'neg' : 'good') + '">' + brl(g.ganho) + '</b></div>' +
        '</div>' +
        '<div class="table-box"><table><thead><tr><th>Placa</th><th>Cliente</th><th>Etapa</th><th class="num">Eu recebo</th><th class="num">Repasso</th><th class="num">Revendedor</th><th class="num">Meu ganho</th></tr></thead><tbody>' + g.linhas.map(revRowHtml).join('') + '</tbody></table></div>' +
        (g.pendentes.length ? '<div class="row"><button class="btn" type="button" data-act="rev-copy">Copiar resumo</button><button class="btn ' + (armado ? 'primary' : '') + '" type="button" data-act="rev-pay">' + (armado ? 'Confirmar pagamento de ' + brl(g.aPagar) : 'Marcar tudo como pago') + '</button>' + (armado ? '<button class="link" type="button" data-act="rev-cancel">Cancelar</button>' : '') + '</div>' : '') +
        '</section>';
    });
    return html + '</div>';
  }

  /* Ficha lateral (placa ou cliente) */
  function abrirFicha(f) {
    var foco = f.foco; f.foco = null;
    state.ficha = f; state.fichaDel = false; state.nota = ''; state.pagEdit = null; state.pagDel = null;
    renderFicha();
    if (!$('ficha').open) $('ficha').showModal();
    var b = $('ficha-body'); b.scrollTop = 0;
    var alvo = foco && $(foco);
    if (alvo) { alvo.focus(); alvo.scrollIntoView({ block: 'center' }); return; }
    var fechar = b.querySelector('[data-act="ficha-fechar"]'); if (fechar) fechar.focus();
  }
  function renderFicha() {
    var f = state.ficha, body = $('ficha-body'); if (!f) return;
    var html = f.tipo === 'placa' ? fichaPlaca(byId(f.id)) : fichaCliente(clientePorChave(f.chave));
    if (html === null) { $('ficha').close(); return; }
    var volta = guardarCampos(body);
    var top = body.scrollTop; body.innerHTML = html; body.scrollTop = top;
    var n = $('nota'); if (n) n.value = state.nota;
    volta();
    if (f.foco) { var alvo = $(f.foco); f.foco = null; if (alvo) { alvo.focus(); alvo.scrollIntoView({ block: 'center' }); } }
  }
  // Redesenhar a tela não pode apagar o que a pessoa está digitando nem tirar o foco do teclado.
  function guardarCampos(box) {
    var valores = {}, act = document.activeElement, fk = act && box.contains(act) ? act.getAttribute('data-fk') : null, pos = null;
    box.querySelectorAll('[data-keep]').forEach(function (el) { valores[el.id] = el.value; });
    try { if (fk && act.selectionStart != null) pos = act.selectionStart; } catch (e) {}
    return function () {
      Object.keys(valores).forEach(function (id) { var el = $(id); if (el && box.contains(el)) el.value = valores[id]; });
      if (!fk) return;
      var el = box.querySelector('[data-fk="' + fk.replace(/["\\]/g, '') + '"]');
      if (el) { el.focus(); if (pos != null) try { el.setSelectionRange(pos, pos); } catch (e) {} }
    };
  }
  function fichaTopo(titulo, sub, extra) {
    return '<header class="ficha-h">' + (state.ficha.voltar ? '<button class="link" type="button" data-act="cliente" data-chave="' + esc(state.ficha.voltar) + '">‹ Voltar ao cliente</button>' : '') +
      '<div class="ficha-tit"><div><h2 id="ficha-titulo">' + titulo + '</h2>' + (sub ? '<div class="ficha-sub">' + sub + '</div>' : '') + '</div><button class="icon-btn" type="button" data-act="ficha-fechar" aria-label="Fechar">' + icon('fechar') + '</button></div>' + (extra || '') + '</header>';
  }
  function fichaPlaca(r) {
    if (!r) return null;
    var s = stageOf(r.etapa), off = r.etapa === 'cancelada', l = lucro(r), g = ganhoDe(r);
    var passos = '<ol class="stepper">' + ORDER.map(function (id) {
      var st = stageOf(id), feito = !off && s.passo >= st.passo;
      return '<li class="' + (feito ? 'feito' : '') + (r.etapa === id ? ' atual' : '') + '"><span class="step-dot"></span><b>' + esc(st.nome) + '</b><span class="small">' + (fmtDate(r[st.dateField]) || '—') + '</span></li>';
    }).join('') + '</ol>' + (off ? '<p class="banner">Marcada como “Não fechou”' + (r.dataCancelada ? ' em ' + fmtDate(r.dataCancelada) : '') + '.' + (r.motivoCancelamento ? ' Motivo: ' + esc(r.motivoCancelamento) : '') + '</p>' : '');
    var acoes = '<div class="ficha-acoes">' +
      (r.etapa === 'recebida' ? '<button class="btn primary" type="button" data-act="advance">Enviar para consulta ' + icon('seta') + '</button>' : '') +
      '<button class="btn" type="button" data-act="edit">' + icon('lapis') + 'Editar</button>' +
      (r.jid || r.telefone ? '<button class="btn" type="button" data-act="abrir-conversa">' + icon('conversas') + 'Conversa</button>' : '') +
      (OPEN[r.etapa] && !(state.motivo && state.motivo.id === r.id) ? '<button class="btn" type="button" data-act="nao-fechou" data-de="' + r.etapa + '">Não fechou</button>' : '') +
      (off ? '<button class="btn" type="button" data-act="reabrir">Reabrir</button>' : '') +
      '<label class="mudar-etapa"><span class="small">Mudar etapa</span>' + etapaSelect(r, 'f') + '</label>' +
      '</div>';
    var passo = passoHtml(r, 'f', true);
    var andamento = passo ? '<section class="fsec"><h3>' + (r.etapa === 'consulta' ? 'Resultado da consulta' : r.etapa === 'remocao' ? 'Remoção' : 'Próximo passo') + '</h3>' + passo + '</section>' : '';
    var cli = '<section class="fsec"><h3>Cliente</h3><div class="fcli"><span class="avatar">' + esc(iniciais(r.cliente || r.telefone)) + '</span><div><b>' + (esc(r.cliente) || 'Sem nome') + '</b>' +
      (r.telefone ? '<a class="small" href="' + esc(waLink(r.telefone)) + '" target="_blank" rel="noopener">' + esc(r.telefone) + '</a>' : '<span class="small">Sem WhatsApp</span>') + '</div>' +
      ((r.cliente || r.telefone) ? '<button class="link" type="button" data-act="cliente-da-placa">Ver cliente ' + icon('seta') + '</button>' : '') + '</div>' +
      '<dl class="fdados"><div><dt>Restrição</dt><dd>' + (r.etapa === 'consulta' ? (esc(r.restricao) || '—') : restricaoSeg(r, 'fd')) + '</dd></div>' + (r.etapa === 'remocao' || r.andamento ? '<div><dt>Andamento da remoção</dt><dd>' + ANDAMENTOS[andamentoDe(r)] + '</dd></div>' : '') + '<div><dt>Revendedor</dt><dd>' + (esc(r.revendedor) || '—') + '</dd></div><div><dt>Quem removeu</dt><dd>' + (esc(r.parceiro) || '—') + '</dd></div><div><dt>Origem</dt><dd>' + (r.automatica ? 'WhatsApp (automática)' : 'Cadastro manual') + '</dd></div></dl>' +
      (r.etapa === 'consulta' ? '<div class="fresp"><span class="small">Resposta do cliente</span>' + respostaHtml(r, true) + '</div>' : '') + '</section>';
    var valores = '<section class="fsec"><h3>Valores</h3><dl class="fvalores">' +
      '<div><dt>Eu recebo</dt><dd>' + (r.cobrado > 0 ? '<span class="money">' + brl(r.cobrado) + '</span>' : cobradoCell(r, 'f')) + '</dd></div>' +
      '<div><dt>Repasse' + (r.parceiro ? ' · ' + esc(r.parceiro) : '') + '</dt><dd>' + repasseCell(r).replace(/<br><span class="small">[^<]*<\/span>/, '') + '</dd></div>' +
      '<div><dt>Custo da consulta</dt><dd><span class="money">' + brl(r.custo) + '</span></dd></div>' +
      (r.revendedor || r.comissao ? '<div><dt>Revendedor</dt><dd>' + comissaoCell(r) + '</dd></div>' : '') +
      '<div class="total"><dt>' + (l === null ? 'Lucro previsto' : 'Lucro') + '</dt><dd><span class="money' + ((l === null ? g : l) < 0 ? ' neg' : '') + '">' + brl(l === null ? g : l) + '</span></dd></div>' +
      '</dl></section>';
    var notas = (r.notas || []).slice().reverse();
    var anot = '<section class="fsec"><h3>Anotações</h3>' + (r.obs ? '<p class="fobs">' + esc(r.obs) + '</p>' : '') +
      '<div class="nota-nova"><textarea id="nota" rows="2" placeholder="Escreva uma anotação sobre esta placa"></textarea><button class="btn" type="button" data-act="add-nota">Adicionar</button></div>' +
      (notas.length ? '<ul class="notas">' + notas.map(function (n) { return '<li><p>' + esc(n.texto) + '</p><span class="small">' + fmtDataHora(n.ts) + '</span></li>'; }).join('') + '</ul>' : '') + '</section>';
    var hist = (r.historico || []).slice().reverse();
    var linha = '<section class="fsec"><h3>Histórico</h3>' + (hist.length ? '<ul class="timeline">' + hist.map(function (h) {
      if (h.envio) return '<li><i class="dot st-consulta"></i><span><b>Enviada para consulta</b> pelo WhatsApp para ' + esc(h.envio) + (h.de && h.de !== 'consulta' ? ' (estava em ' + esc(stageOf(h.de).nome) + ')' : '') + '</span><span class="small">' + fmtDataHora(h.ts) + '</span></li>';
      return '<li><i class="dot st-' + esc(h.para) + '"></i><span>' + (h.de ? esc(stageOf(h.de).nome) + ' → ' : 'Cadastrada como ') + '<b>' + esc(stageOf(h.para).nome) + '</b>' + (h.auto ? ' pelo WhatsApp' : '') + '</span><span class="small">' + fmtDataHora(h.ts) + '</span></li>';
    }).join('') + '</ul>' : '<p class="small">As mudanças de etapa passam a ser registradas aqui. Recebida em ' + (fmtDate(r.dataRecebida) || 'data não informada') + '.</p>') + '</section>';
    var excluir = '<div class="ficha-pe"><button class="btn danger' + (state.fichaDel ? ' armed' : '') + '" type="button" data-act="ficha-del">' + icon('lixo') + (state.fichaDel ? 'Confirmar exclusão' : 'Excluir placa') + '</button>' + (state.fichaDel ? '<button class="link" type="button" data-act="ficha-del-cancel">Cancelar</button>' : '') + '</div>';
    return '<div class="ficha" data-id="' + esc(r.id) + '">' + fichaTopo(placaHtml(r.placa), etapaPill(r.etapa) + (r.exemplo ? '<span class="tag">EXEMPLO</span>' : '') + '<span class="small">recebida ' + esc(diasTxt(diasDesde(r.dataRecebida))) + '</span>') + passos + acoes + andamento + cli + valores + fichaPagamento(r) + anot + linha + excluir + '</div>';
  }
  function formaSelect(id, atual, rotulo) {
    return '<select id="' + id + '" data-keep data-fk="' + id + '" aria-label="' + esc(rotulo) + '">' + Object.keys(FORMAS).map(function (k) { return '<option value="' + k + '"' + (k === atual ? ' selected' : '') + '>' + FORMAS[k] + '</option>'; }).join('') + (atual === '' ? '<option value="" selected>Não informada</option>' : '') + '</select>';
  }
  function fichaPagamento(r) {
    var sit = situacaoPag(r), lista = pagamentosDe(r), cob = r.cobrado || 0;
    var h = '<section class="fsec" id="sec-pag"><h3>Pagamento do cliente</h3>' +
      '<div class="fresp">' + segmentos(r, 'f', 'pag-sit', sit, [['nao', 'Não pagou'], ['parte', 'Pagou parte'], ['tudo', 'Pagou tudo', 'sim']], 'Situação do pagamento') + '</div>' +
      (state.confirmZerar === r.id ? zerarHtml(r) : '') +
      '<dl class="fdados pag-tot"><div><dt>Cobrado</dt><dd>' + brl(cob) + '</dd></div><div><dt>Já pagou</dt><dd class="good-txt">' + brl(pagoDe(r)) + '</dd></div><div><dt>Falta</dt><dd class="' + (saldoDe(r) ? 'warn-txt' : '') + '">' + brl(saldoDe(r)) + '</dd></div>' + (pagoDe(r) > cob && cob > 0 ? '<div><dt>Pagou a mais</dt><dd>' + brl(pagoDe(r) - cob) + '</dd></div>' : '') + '</dl>' +
      (cob ? '' : '<p class="small">Defina o valor cobrado (botão Editar) para saber quanto falta.</p>');
    if (lista.length) {
      h += '<ul class="pags">' + lista.map(function (p) {
        var pid = esc(p.id), edit = state.pagEdit === p.id;
        if (edit) {
          return '<li class="pag-ed" data-pag="' + pid + '"><input type="date" id="pe-data" data-keep data-fk="pe-data" aria-label="Data do pagamento" value="' + esc(p.data || '') + '">' +
            '<input type="text" inputmode="decimal" id="pe-valor" data-keep data-fk="pe-valor" aria-label="Valor do pagamento (R$)" value="' + dec(p.valor) + '">' + formaSelect('pe-forma', p.forma || '', 'Forma do pagamento') +
            '<span class="row"><button class="btn primary" type="button" data-act="pag-salvar">Salvar</button><button class="link" type="button" data-act="pag-ed-cancel">Cancelar</button></span></li>';
        }
        return '<li data-pag="' + pid + '"><span class="pag-info"><b class="money">' + brl(p.valor) + '</b><span class="small">' + (fmtDate(p.data) || 'data não informada') + ' · ' + (FORMAS[p.forma] || 'forma não informada') + '</span></span>' +
          '<span class="row">' + (state.pagDel === p.id
            ? '<button class="link link-del" type="button" data-act="pag-del-conf">Confirmar: apagar</button><button class="link" type="button" data-act="pag-del-cancel">Cancelar</button>'
            : '<button class="link" type="button" data-act="pag-editar">Editar</button><button class="link link-del" type="button" data-act="pag-del">Apagar</button>') + '</span></li>';
      }).join('') + '</ul>';
    } else h += '<p class="small">Nenhum pagamento registrado.</p>';
    h += '<div class="pag-novo" role="group" aria-label="Registrar pagamento">' +
      '<div class="field"><label for="pg-data">Data</label><input type="date" id="pg-data" data-keep data-fk="pg-data" value="' + today() + '"></div>' +
      '<div class="field"><label for="pg-valor">Valor (R$)</label><input type="text" inputmode="decimal" id="pg-valor" data-keep data-fk="pg-valor" autocomplete="off" placeholder="' + (saldoDe(r) ? dec(saldoDe(r)) : '0,00') + '"></div>' +
      '<div class="field"><label for="pg-forma">Forma</label>' + formaSelect('pg-forma', 'pix', 'Forma').replace(' aria-label="Forma"', '') + '</div>' +
      '<button class="btn" type="button" data-act="pag-add">+ Registrar pagamento</button></div>' +
      '<p class="error" id="pg-erro" role="alert" hidden></p></section>';
    return h;
  }
  function fichaCliente(c) {
    if (!c) return null;
    var placas = c.placas.slice().sort(function (a, b) { return (b.dataRecebida || '').localeCompare(a.dataRecebida || ''); });
    var acoes = '<div class="ficha-acoes"><button class="btn primary" type="button" data-act="cli-nova">+ Nova placa</button>' +
      (c.jid || c.telefone ? '<button class="btn" type="button" data-act="cli-conversa">' + icon('conversas') + 'Conversa</button>' : '') +
      (c.telefone ? '<a class="btn" href="' + esc(waLink(c.telefone)) + '" target="_blank" rel="noopener">' + icon('zap') + 'wa.me</a>' : '') +
      '<button class="btn" type="button" data-act="cli-copiar">Copiar placas</button></div>';
    var met = '<div class="rev-metrics"><div><span class="lbl">Placas</span><b>' + c.placas.length + '</b></div><div><span class="lbl">Em andamento</span><b>' + c.abertas + '</b></div><div><span class="lbl">Faturado</span><b>' + brl(c.faturado) + '</b></div><div><span class="lbl">A receber</span><b class="' + (c.aReceber ? 'warn' : '') + '">' + brl(c.aReceber) + '</b></div><div><span class="lbl">Lucro</span><b class="' + (c.lucro < 0 ? 'neg' : 'good') + '">' + brl(c.lucro) + '</b></div></div>';
    var lista = '<section class="fsec"><h3>Placas do cliente</h3><div class="mini-list">' + placas.map(function (r) {
      return '<div class="mini-row" data-id="' + esc(r.id) + '"><button class="plate" type="button" data-act="ficha-de-cliente">' + placaHtml(r.placa) + '</button><span class="mini-cli"><span>' + etapaPill(r.etapa) + '</span><span class="small">' + (fmtDate(r.dataRecebida) || '') + (r.revendedor ? ' · ' + esc(r.revendedor) : '') + '</span></span><span class="mini-val">' + (r.cobrado ? cobradoCell(r) : '<span class="small">sem valor</span>') + '</span></div>';
    }).join('') + '</div></section>';
    return '<div class="ficha" data-chave="' + esc(c.chave) + '">' + fichaTopo('<span class="avatar grande">' + esc(iniciais(c.nome || c.telefone)) + '</span>' + (esc(c.nome) || 'Sem nome'), c.telefone ? '<span class="small">' + esc(c.telefone) + '</span>' : '') + acoes + met + lista + '</div>';
  }

  /* Busca geral */
  function renderBusca() {
    var q = norm($('gq').value), box = $('gres');
    if (!q) { box.hidden = true; box.innerHTML = ''; return; }
    var achadas = state.rows.filter(function (r) { return bate(r, q); });
    var clientes = listaClientes().filter(function (c) { return norm(c.nome + ' ' + c.telefone).indexOf(q) >= 0 || (q.replace(/\D/g, '').length >= 4 && String(c.telefone).replace(/\D/g, '').indexOf(q.replace(/\D/g, '')) >= 0); }).slice(0, 4);
    var h = '';
    if (clientes.length) h += '<p class="gres-tit">Clientes</p>' + clientes.map(function (c) { return '<button class="gres-item" type="button" data-act="cliente" data-chave="' + esc(c.chave) + '"><span class="avatar">' + esc(iniciais(c.nome || c.telefone)) + '</span><span><b>' + (esc(c.nome) || 'Sem nome') + '</b><span class="small">' + esc(c.telefone) + ' · ' + plural(c.placas.length, 'placa', 'placas') + '</span></span></button>'; }).join('');
    if (achadas.length) h += '<p class="gres-tit">Placas</p>' + achadas.slice(0, 6).map(function (r) { return '<button class="gres-item" type="button" data-act="ficha" data-id="' + esc(r.id) + '">' + placaHtml(r.placa) + '<span><b>' + (esc(r.cliente) || 'Sem nome') + '</b>' + etapaPill(r.etapa) + '</span></button>'; }).join('');
    if (achadas.length > 6) h += '<button class="gres-mais" type="button" data-act="busca-todas">Ver as ' + achadas.length + ' placas encontradas ' + icon('seta') + '</button>';
    if (!h) h = '<p class="gres-vazio">Nada encontrado para “' + esc($('gq').value) + '”.</p>';
    box.innerHTML = h; box.hidden = false;
  }

  /* Montagem da tela */
  function ir(view) {
    state.view = view;
    try { localStorage.setItem('crm-view', view); } catch (e) {}
    document.body.classList.remove('menu-aberto'); $('scrim').hidden = true;
    if (ADMIN_VIEWS[view]) state.adminSujo = true;
    render();
    window.scrollTo(0, 0);
    if (view === 'atividades' && state.conta) { state.atv.lista = null; carregarAtividades(false); }
  }
  function render() {
    renderNav(); renderNotice();
    var v = VIEWS.filter(function (x) { return x.id === state.view; })[0];
    $('page-title').textContent = v.nome; $('page-sub').textContent = v.sub;
    var act = document.activeElement, fid = act && ['q', 'kq', 'cq', 'nota'].indexOf(act.id) >= 0 ? act.id : null, pos = fid ? act.selectionStart : 0;
    var desenhar = { painel: renderPainel, funil: renderFunil, placas: renderPlacas, clientes: renderClientes, financeiro: renderFinanceiro, revendedores: renderRevendedores }[state.view];
    $('view').hidden = state.view === 'conversas'; $('wa-view').hidden = state.view !== 'conversas';
    document.body.classList.toggle('em-conversas', state.view === 'conversas');
    $('view').className = 'view view-' + state.view;
    // As telas de administração têm formulários: só redesenha quando os dados delas mudam.
    if (ADMIN_VIEWS[state.view]) {
      if (state.desenhado !== state.view || state.adminSujo) { $('view').innerHTML = renderAtividades(); state.adminSujo = false; }
    } else if (desenhar) { var volta = guardarCampos($('view')); $('view').innerHTML = desenhar(); volta(); }
    state.desenhado = state.view;
    if ($('ficha').open) renderFicha();
    if (fid && $(fid)) { $(fid).focus(); try { $(fid).setSelectionRange(pos, pos); } catch (e) {} }
  }

  /* Formulário */
  function fillDatalists() {
    function opts(list) { return list.map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join(''); }
    function uniq(field) { var o = []; state.rows.forEach(function (r) { if (r[field] && o.indexOf(r[field]) < 0 && !r.exemplo) o.push(r[field]); }); return o; }
    $('l-parceiro').innerHTML = opts(uniq('parceiro'));
    $('l-revendedor').innerHTML = opts(uniq('revendedor'));
    $('l-cliente').innerHTML = opts(uniq('cliente').slice(0, 300));
  }
  function updateHint() {
    var plates = findPlates($('f-placas').value), h = $('f-placas-hint');
    $('f-placas-img').innerHTML = plates.slice(0, 12).map(placaHtml).join('');
    if (!plates.length) { h.textContent = $('f-placas').value.trim() ? 'Nenhuma placa reconhecida. Use o formato ABC1D23 ou ABC-1234.' : ''; return; }
    var dup = plates.filter(function (p) { return state.rows.some(function (r) { return r.placa === p && r.id !== editingId; }); });
    var msg = editingId ? '' : (plates.length > 1 ? plates.length + ' placas encontradas: ' + plates.map(fmtPlate).join(', ') + '. Os dados abaixo valem para cada uma.' : '1 placa encontrada: ' + fmtPlate(plates[0]) + '.');
    if (dup.length) msg += ' Atenção: ' + dup.map(fmtPlate).join(', ') + ' já ' + (dup.length === 1 ? 'está cadastrada' : 'estão cadastradas') + '.';
    h.textContent = msg.trim();
  }
  function openForm(id, pre) {
    var r = id ? byId(id) : null; editingId = r ? id : null; delArmed = false;
    fillDatalists();
    $('frm-title').textContent = r ? 'Editar ' + fmtPlate(r.placa) : 'Nova placa';
    $('f-placas-lbl').textContent = r ? 'Placa' : 'Placa ou várias placas';
    $('f-placas').rows = r ? 1 : 3;
    $('f-placas').value = r ? fmtPlate(r.placa) : '';
    $('f-cliente').value = r ? r.cliente || '' : '';
    $('f-telefone').value = r ? r.telefone || '' : '';
    $('f-restricao').value = r ? r.restricao || '' : '';
    $('f-etapa').value = r ? r.etapa : 'recebida';
    $('f-recebida').value = r ? r.dataRecebida || '' : today();
    $('f-removida').value = r ? r.dataRemovida || '' : '';
    $('f-cobrado').value = r && r.cobrado ? dec(r.cobrado) : '';
    $('f-andamento').value = r ? r.andamento || '' : '';
    $('f-motivo').value = r ? r.motivoCancelamento || '' : '';
    var sitF = r ? situacaoPag(r) : 'nao';
    $('f-pag').value = sitF; $('f-pag').setAttribute('data-antes', sitF);
    $('f-pag-valor').value = r && sitF === 'parte' ? dec(pagoDe(r)) : '';
    $('f-pag-forma').value = 'pix';
    atualizarPagForm();
    $('f-parceiro').value = r ? r.parceiro || '' : '';
    $('f-repasse').value = r && r.repasse ? dec(r.repasse) : '';
    $('f-repassado').checked = !!(r && r.repassado);
    $('f-custo').value = r && r.custo ? dec(r.custo) : '';
    $('f-revendedor').value = r ? r.revendedor || '' : '';
    $('f-comissao').value = r && r.comissao ? dec(r.comissao) : '';
    $('f-comissao-paga').checked = !!(r && r.comissaoPaga);
    $('f-obs').value = r ? r.obs || '' : '';
    formJid = pre ? pre.jid || '' : (r ? r.jid || '' : '');
    if (pre) { $('f-placas').value = pre.placas || ''; $('f-cliente').value = pre.cliente || ''; $('f-telefone').value = pre.telefone || ''; $('f-revendedor').value = pre.revendedor || ''; }
    $('f-erro').hidden = true;
    $('f-del').hidden = !r; $('f-del').textContent = 'Excluir placa'; $('f-del').classList.remove('armed');
    updateHint();
    $('dlg').showModal();
    $('f-placas').focus();
  }
  function formError(msg) { var e = $('f-erro'); e.textContent = msg; e.hidden = false; }
  function atualizarPagForm() {
    var sit = $('f-pag').value, r = editingId ? byId(editingId) : null, antes = $('f-pag').getAttribute('data-antes');
    var pago = r ? pagoDe(r) : 0, n = r ? pagamentosDe(r).length : 0;
    $('f-pag-extra').hidden = sit !== 'parte';
    $('f-pag-forma-box').hidden = sit === 'nao' || (sit === antes && sit !== 'parte');
    var dica = '';
    if (r && pago) dica = 'Já pagou ' + brl(pago) + ' de ' + brl(r.cobrado) + ' (' + plural(n, 'pagamento', 'pagamentos') + '). Cada pagamento pode ser editado na ficha da placa.';
    if (sit === 'nao' && pago) dica = 'Ao salvar, os ' + plural(n, 'pagamento registrado', 'pagamentos registrados') + ' (' + brl(pago) + ') serão apagados.';
    else if (sit === 'tudo' && antes !== 'tudo') dica = 'Ao salvar, o que falta é registrado como pago hoje.';
    else if (sit === 'parte') dica = (dica ? dica + ' ' : '') + 'Se o valor aumentar, a diferença entra como um pagamento de hoje.';
    if (sit !== 'nao' && !(parseBRL($('f-cobrado').value) > 0)) dica = 'Defina o valor cobrado para registrar pagamento.' + (dica ? ' ' + dica : '');
    $('f-pag-hint').textContent = dica;
  }
  // Monta a lista de pagamentos a partir da escolha do formulário. Devolve null e mostra o erro se algo não bate.
  function pagamentosDoForm(old, cobrado) {
    var sit = $('f-pag').value, antes = old ? situacaoPag(old) : 'nao', lista = old ? listaEditavel(old) : [], t = today();
    var pago = lista.reduce(function (s, p) { return s + (Number(p.valor) || 0); }, 0), forma = $('f-pag-forma').value;
    var antiga = !!(old && !Array.isArray(old.pagamentos)), mudouCobrado = !!old && (old.cobrado || 0) !== cobrado;
    if (sit === 'nao') {
      if (pago) return [];
      // Placa antiga marcada como recebida, mas sem valor: "Não pagou" desfaz a marcação.
      return old && (old.recebido || Array.isArray(old.pagamentos)) ? [] : undefined;
    }
    if (sit === 'tudo') {
      if (!(cobrado > 0)) { formError('Para “Pagou tudo”, informe o valor cobrado.'); return null; }
      if (antes === 'tudo') {
        // Já estava pago: mudar o valor cobrado não inventa recebimento nem mexe no que entrou no passado.
        if (antiga && !mudouCobrado) return undefined;
        return lista;
      }
      if (pago < cobrado) lista.push({ id: idPag(), data: t, valor: cobrado - pago, forma: forma });
      return lista;
    }
    if (!(cobrado > 0)) {
      // Sem valor cobrado não dá para registrar pagamento novo; o resto da placa salva normalmente.
      return antiga && !old.recebido ? undefined : (old ? lista : undefined);
    }
    var v = parseBRL($('f-pag-valor').value);
    if (isNaN(v) || v <= 0) { formError('Em “Pagou parte”, escreva quanto o cliente já pagou.'); return null; }
    if (v >= cobrado) { formError('O valor pago é igual ou maior que o cobrado. Escolha “Pagou tudo”.'); return null; }
    if (v < pago) { formError('Para diminuir o que foi pago, apague ou edite o pagamento na ficha da placa.'); return null; }
    if (v > pago) lista.push({ id: idPag(), data: t, valor: v - pago, forma: forma });
    return lista;
  }
  function saveForm() {
    var plates = findPlates($('f-placas').value);
    if (!plates.length) { formError('Informe pelo menos uma placa no formato ABC1D23 ou ABC-1234.'); return; }
    if (editingId && plates.length > 1) { formError('Ao editar, deixe só uma placa. Para várias, use “Nova placa”.'); return; }
    var cobrado = parseBRL($('f-cobrado').value), repasse = parseBRL($('f-repasse').value), custo = parseBRL($('f-custo').value), comissao = parseBRL($('f-comissao').value);
    if (isNaN(cobrado) || isNaN(repasse) || isNaN(custo) || isNaN(comissao)) { formError('Confira os valores. Escreva em reais, por exemplo 350 ou 1.250,50.'); return; }
    var etapa = $('f-etapa').value, t = today();
    var pags = pagamentosDoForm(editingId ? byId(editingId) : null, cobrado);
    if (pags === null) return;
    var base = {
      cliente: $('f-cliente').value.trim(), telefone: $('f-telefone').value.trim(), restricao: $('f-restricao').value.trim(),
      etapa: etapa, dataRecebida: $('f-recebida').value || t, dataRemovida: $('f-removida').value || '',
      cobrado: cobrado, parceiro: $('f-parceiro').value.trim(), repasse: repasse,
      repassado: $('f-repassado').checked, custo: custo, obs: $('f-obs').value.trim(), jid: formJid,
      revendedor: $('f-revendedor').value.trim(), comissao: comissao, comissaoPaga: $('f-comissao-paga').checked,
      andamento: $('f-andamento').value || (etapa === 'remocao' ? 'aberto' : ''), motivoCancelamento: $('f-motivo').value.trim()
    };
    if (pags !== undefined) Object.assign(base, dadosPagamento(cobrado, pags));
    else if (!editingId) base.recebido = false;
    var velho = editingId ? byId(editingId) || {} : {};
    ['andamento', 'motivoCancelamento'].forEach(function (k) { if (!base[k] && !velho[k]) delete base[k]; });
    var btn = $('f-save'); btn.disabled = true;
    var work;
    if (editingId) {
      var old = byId(editingId) || {}, doc = Object.assign({}, old); delete doc.id;
      Object.assign(doc, base, { placa: plates[0] }); stamp(doc, t);
      var idEd = editingId;
      work = api.set(idEd, doc).then(function () { return 'Placa salva.'; });
    } else {
      var now = Date.now();
      work = emSequencia(plates.map(function (p, i) { return { placa: p, i: i }; }), function (x) {
        var d = Object.assign({}, base, { placa: x.placa, createdAt: now + x.i }); stamp(d, t);
        return api.set(crypto.randomUUID(), d);
      }).then(function (n) { return n === 1 ? 'Placa cadastrada.' : n + ' placas cadastradas.'; });
    }
    work.then(function (msg) { $('dlg').close(); toast(msg); })
      .catch(function (e) { formError(ERRO_SALVAR + (e && e.feitos ? ' Foram cadastradas ' + e.feitos + ' de ' + plates.length + '.' : '')); })
      .then(function () { btn.disabled = false; });
  }
  function stamp(d, t) {
    var s = stageOf(d.etapa); if (!d[s.dateField]) d[s.dateField] = t;
    // A data do recebimento vem dos pagamentos; placa antiga sem data continua sem data.
    if (!d.recebido) d.dataRecebimento = '';
    if (d.repassado && !d.dataRepasse) d.dataRepasse = t;
    if (!d.repassado) d.dataRepasse = '';
    if (d.comissaoPaga && !d.dataComissao) d.dataComissao = t;
    if (!d.comissaoPaga) d.dataComissao = '';
  }

  /* Ações */
  function deleteExamples() {
    emSequencia(state.rows.filter(function (r) { return r.exemplo; }), function (r) { return api.del(r.id); })
      .then(function () { state.confirmExamples = false; toast('Exemplos apagados.'); }).catch(function () { toast(ERRO_SALVAR); });
  }
  function csvCell(v) { var s = String(v == null ? '' : v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function exportCsv() {
    var head = ['Placa', 'Cliente', 'WhatsApp', 'Restrição', 'Etapa', 'Andamento da remoção', 'Motivo (não fechou)', 'Resposta do cliente', 'Recebida em', 'Enviada p/ consulta em', 'Removida em', 'Valor cobrado', 'Pagamento do cliente', 'Já pago', 'Falta receber', 'Pagamentos', 'Quem removeu', 'Valor do repasse', 'Repassado', 'Repassado em', 'Custo da consulta', 'Revendedor', 'Valor do revendedor', 'Revendedor pago', 'Lucro', 'Observações'];
    var lines = state.rows.filter(function (r) { return !r.exemplo; }).map(function (r) {
      var l = lucro(r);
      var pags = pagamentosDe(r).map(function (p) { return (fmtDate(p.data) || 'sem data') + ' ' + dec(p.valor) + (FORMAS[p.forma] ? ' ' + FORMAS[p.forma] : ''); }).join(' | ');
      return [fmtPlate(r.placa), r.cliente, r.telefone, r.restricao, stageOf(r.etapa).nome, r.etapa === 'remocao' ? ANDAMENTOS[andamentoDe(r)] : '', r.etapa === 'cancelada' ? r.motivoCancelamento || '' : '', r.resposta === 'confirmou' ? 'Confirmou' : '', fmtDate(r.dataRecebida), fmtDate(r.dataConsulta), fmtDate(r.dataRemovida), dec(r.cobrado), r.cobrado > 0 ? SITUACOES[situacaoPag(r)] : '', dec(pagoDe(r)), dec(r.etapa === 'cancelada' ? 0 : saldoDe(r)), pags, r.parceiro, dec(r.repasse), r.repassado ? 'Sim' : 'Não', fmtDate(r.dataRepasse), dec(r.custo), r.revendedor, dec(r.comissao), r.comissaoPaga ? 'Sim' : 'Não', l === null ? '' : dec(l), r.obs].map(csvCell).join(';');
    });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + [head.map(csvCell).join(';')].concat(lines).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'crm-placas-' + today() + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
    toast('Planilha enviada para download.');
  }
  function salvarPagamentos(r, lista, msg) {
    return api.update(r.id, dadosPagamento(r.cobrado, lista)).then(function () { toast(msg); }).catch(function () { toast(ERRO_SALVAR); });
  }
  function listaEditavelSem(r, pid) { return pagamentosDe(r).filter(function (p) { return p.id !== pid; }).map(function (p) { return Object.assign({}, p); }); }
  function escolherPagamento(r, sit) {
    if (!(r.cobrado > 0)) { toast('Defina primeiro o valor cobrado (botão Editar).'); render(); return; }
    var atual = situacaoPag(r);
    state.confirmZerar = null;
    if (sit === 'tudo') {
      var falta = saldoDe(r), forma = $('pg-forma') && $('ficha').open ? $('pg-forma').value : '';
      if (falta > 0) salvarPagamentos(r, listaEditavel(r).concat({ id: idPag(), data: today(), valor: falta, forma: forma }), fmtPlate(r.placa) + ': pagou tudo (' + brl(falta) + ' registrado hoje).');
      else render();
    } else if (sit === 'parte') {
      render();
      if (atual === 'parte' && !$('ficha').open) return;
      if ($('ficha').open && state.ficha && state.ficha.id === r.id) { if ($('pg-valor')) { $('pg-valor').focus(); $('pg-valor').scrollIntoView({ block: 'center' }); } }
      else abrirFicha({ tipo: 'placa', id: r.id, foco: 'pg-valor' });
      toast('Escreva quanto o cliente pagou e clique em “Registrar pagamento”.');
    } else {
      if (pagoDe(r) > 0) state.confirmZerar = r.id;
      render();
    }
  }
  function focarMotivo(el) {
    var ctx = el.closest('#ficha') ? '#ficha-body' : '#view', campo = document.querySelector(ctx + ' .motivo input');
    if (campo) campo.focus();
  }
  function abrirConversaDe(r) { if ($('ficha').open) $('ficha').close(); CP.abrirConversa(r); }

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t.closest) return;
    if (!t.closest('.busca-global')) $('gres').hidden = true;
    var nav = t.closest('[data-nav]');
    if (nav) { if ($('ficha').open) $('ficha').close(); ir(nav.getAttribute('data-nav')); return; }
    // Campos dentro de cartões e linhas clicáveis não abrem a ficha.
    if (t.closest('input, select, textarea, label, .motivo')) { if (!t.closest('button')) return; }
    var el = t.closest('[data-act]'); if (!el) return;
    if (el.disabled) return;
    var act = el.getAttribute('data-act');
    var holder = el.hasAttribute('data-id') ? el : el.closest('[data-id]'), r = holder ? byId(holder.getAttribute('data-id')) : null;
    var sec = el.closest('section.group');
    if ($('gres').contains(el)) { $('gres').hidden = true; $('gq').value = ''; }
    switch (act) {
      case 'filter': state.filter = el.getAttribute('data-f'); state.q = ''; ir('placas'); break;
      case 'month': state.month = shiftMonth(state.month, +el.getAttribute('data-d')); render(); break;
      case 'ir-mes': state.month = el.getAttribute('data-m'); ir('financeiro'); break;
      case 'ficha': if (r) abrirFicha({ tipo: 'placa', id: r.id }); break;
      case 'ficha-de-cliente': if (r) abrirFicha({ tipo: 'placa', id: r.id, voltar: state.ficha && state.ficha.chave }); break;
      case 'ficha-fechar': $('ficha').close(); break;
      case 'cliente': abrirFicha({ tipo: 'cliente', chave: el.getAttribute('data-chave') }); break;
      case 'cliente-da-placa': if (r) { var c = listaClientes().filter(function (x) { return x.placas.indexOf(r) >= 0; })[0]; if (c) abrirFicha({ tipo: 'cliente', chave: c.chave }); } break;
      case 'edit': if (r) openForm(r.id); break;
      case 'advance': if (r) advance(r); break;
      case 'cancelar': if (r) moverPara(r, 'cancelada', fmtPlate(r.placa) + ': marcada como não fechou.'); break;
      case 'reabrir': if (r) patch(r.id, { etapa: 'recebida' }, fmtPlate(r.placa) + ' reaberta como recebida.'); break;
      case 'toggle-rep': if (r) patch(r.id, { repassado: !r.repassado, dataRepasse: r.repassado ? '' : today() }, r.repassado ? 'Repasse reaberto.' : 'Repasse marcado como pago.'); break;
      case 'toggle-com': if (r) patch(r.id, { comissaoPaga: !r.comissaoPaga, dataComissao: r.comissaoPaga ? '' : today() }, r.comissaoPaga ? 'Pagamento ao revendedor reaberto.' : 'Pagamento ao revendedor marcado.'); break;
      case 'resp': if (r) definirResposta(r.id, el.getAttribute('data-v')); break;
      case 'restr': if (r) { var vr = el.getAttribute('data-v'); if (r.restricao !== vr) patch(r.id, { restricao: vr }, fmtPlate(r.placa) + ': restrição ' + vr + '.'); } break;
      case 'ir-remocao': if (r) { state.motivo = null; moverPara(r, 'remocao', fmtPlate(r.placa) + ' foi para remoção (em aberto).'); } break;
      case 'nao-fechou': if (r) { state.motivo = { id: r.id, de: el.getAttribute('data-de') || r.etapa }; render(); focarMotivo(el); } break;
      case 'motivo-cancel': state.motivo = null; render(); break;
      case 'motivo-ok':
        if (!r) break;
        var campoM = el.closest('.motivo').querySelector('input'), txtM = (campoM.value || '').trim();
        if (!txtM) { toast('Escreva o motivo antes de confirmar.'); campoM.focus(); break; }
        state.motivo = null;
        moverPara(r, 'cancelada', fmtPlate(r.placa) + ': não fechou.', { motivoCancelamento: txtM.slice(0, 300) });
        render();
        break;
      case 'andam': if (r) { var va = el.getAttribute('data-v'); if (r.andamento !== va) patch(r.id, { andamento: va }, fmtPlate(r.placa) + ': ' + ANDAMENTOS[va].toLowerCase() + '.'); } break;
      case 'removida': if (r) moverPara(r, 'removida', fmtPlate(r.placa) + ' removida.'); break;
      case 'pag-sit': if (r) escolherPagamento(r, el.getAttribute('data-v')); break;
      case 'zerar-cancel': state.confirmZerar = null; render(); break;
      case 'zerar-conf': if (r) { state.confirmZerar = null; patch(r.id, dadosPagamento(r.cobrado, []), 'Pagamentos apagados: ' + fmtPlate(r.placa) + ' está como “Não pagou”.').then(render); } break;
      case 'pag-editar': case 'pag-ed-cancel': case 'pag-del': case 'pag-del-cancel': case 'pag-del-conf': case 'pag-salvar':
        if (!r) break;
        var pidE = el.closest('[data-pag]').getAttribute('data-pag');
        document.querySelectorAll('#pe-data, #pe-valor, #pe-forma').forEach(function (x) { x.removeAttribute('data-keep'); });
        if (act === 'pag-editar') { state.pagEdit = pidE; state.pagDel = null; renderFicha(); if ($('pe-valor')) $('pe-valor').focus(); }
        else if (act === 'pag-ed-cancel') { state.pagEdit = null; renderFicha(); }
        else if (act === 'pag-del') { state.pagDel = pidE; renderFicha(); }
        else if (act === 'pag-del-cancel') { state.pagDel = null; renderFicha(); }
        else if (act === 'pag-del-conf') { state.pagDel = null; salvarPagamentos(r, listaEditavelSem(r, pidE), 'Pagamento apagado.'); }
        else {
          var ve = parseBRL($('pe-valor').value);
          if (isNaN(ve) || ve <= 0) { toast('Confira o valor do pagamento. Ex.: 150 ou 150,50.'); $('pe-valor').focus(); break; }
          var listaE = pagamentosDe(r).map(function (p) { return p.id === pidE ? { id: p.antigo ? idPag() : p.id, data: $('pe-data').value || p.data || today(), valor: ve, forma: $('pe-forma').value } : Object.assign({}, p); });
          state.pagEdit = null;
          salvarPagamentos(r, listaE, 'Pagamento atualizado.');
        }
        break;
      case 'pag-add':
        if (!r) break;
        if (!(r.cobrado > 0)) { toast('Defina primeiro o valor cobrado (botão Editar).'); break; }
        var vn = parseBRL($('pg-valor').value);
        if (!$('pg-valor').value.trim() && saldoDe(r) > 0) vn = saldoDe(r);
        if (isNaN(vn) || vn <= 0) { toast('Escreva o valor pago. Ex.: 150 ou 150,50.'); $('pg-valor').focus(); break; }
        salvarPagamentos(r, listaEditavel(r).concat({ id: idPag(), data: $('pg-data').value || today(), valor: vn, forma: $('pg-forma').value }), 'Pagamento de ' + brl(vn) + ' registrado.')
          .then(function () { if ($('pg-valor')) $('pg-valor').value = ''; });
        break;
      case 'sel-recebidas': state.rows.forEach(function (x) { if (x.etapa === 'recebida') state.sel[x.id] = true; }); render(); break;
      case 'sel-limpar': state.sel = {}; render(); break;
      case 'sel-enviar': abrirEnvio(selecionadas().map(function (x) { return x.id; })); break;
      case 'abrir-conversa': if (r) abrirConversaDe(r); break;
      case 'copy-plates': copyText(visibleRows().map(function (x) { return fmtPlate(x.placa); }).join('\n'), 'Placas copiadas.'); break;
      case 'del-ask': if (r) { state.confirmDel = r.id; render(); } break;
      case 'del-cancel': state.confirmDel = null; render(); break;
      case 'del-conf': if (r) { var nomeP = fmtPlate(r.placa); api.del(r.id).then(function () { state.confirmDel = null; toast(nomeP + ' excluída.'); }).catch(function () { toast(ERRO_SALVAR); }); } break;
      case 'ficha-del':
        if (!r) break;
        if (!state.fichaDel) { state.fichaDel = true; renderFicha(); break; }
        var nomeF = fmtPlate(r.placa); api.del(r.id).then(function () { $('ficha').close(); toast(nomeF + ' excluída.'); }).catch(function () { toast(ERRO_SALVAR); });
        break;
      case 'ficha-del-cancel': state.fichaDel = false; renderFicha(); break;
      case 'add-nota':
        if (!r) break;
        var texto = ($('nota').value || '').trim(); if (!texto) { $('nota').focus(); break; }
        api.update(r.id, { notas: (r.notas || []).concat({ ts: Date.now(), texto: texto.slice(0, 4000) }) }).then(function () { state.nota = ''; if ($('nota')) $('nota').value = ''; toast('Anotação salva.'); }).catch(function () { toast(ERRO_SALVAR); });
        break;
      case 'cli-nova': case 'cli-conversa': case 'cli-copiar':
        var cl = state.ficha && clientePorChave(state.ficha.chave); if (!cl) break;
        if (act === 'cli-nova') openForm(null, { cliente: cl.nome, telefone: cl.telefone, jid: cl.jid });
        else if (act === 'cli-conversa') abrirConversaDe(cl.placas.filter(function (x) { return x.jid; })[0] || cl.placas[0]);
        else copyText(cl.placas.map(function (x) { return fmtPlate(x.placa); }).join('\n'), 'Placas copiadas.');
        break;
      case 'ver-canceladas': state.verCanceladas = !state.verCanceladas; render(); break;
      case 'busca-todas': state.q = norm(el.getAttribute('data-q') || state.ultimaBusca || ''); state.filter = 'todas'; ir('placas'); break;
      case 'copy-group': var g1 = sec && state.groups[+sec.getAttribute('data-i')]; if (g1) copyText('Repasse - ' + g1.nome + '\n' + g1.rows.map(function (x) { return fmtPlate(x.placa) + ': ' + brl(x.repasse); }).join('\n') + '\nTotal: ' + brl(g1.total), 'Resumo copiado.'); break;
      case 'pay-group':
        var g2 = sec && state.groups[+sec.getAttribute('data-i')]; if (!g2) break;
        if (state.confirmPay === g2.nome) pagarEmGrupo(g2.rows, function (d) { return { repassado: true, dataRepasse: d }; }, g2.nome + ': ' + brl(g2.total) + ' marcado como repassado.', 'confirmPay');
        else { state.confirmPay = g2.nome; render(); }
        break;
      case 'pay-cancel': state.confirmPay = null; render(); break;
      case 'rec-copy':
        var g3 = sec && state.recGroups[+sec.getAttribute('data-c')]; if (!g3) break;
        copyText('Olá' + (g3.rows[0].cliente ? ', ' + g3.rows[0].cliente.split(' ')[0] : '') + '! Segue o resumo do que está em aberto:\n' + g3.rows.map(function (x) { return fmtPlate(x.placa) + ' (' + stageOf(x.etapa).nome.toLowerCase() + '): ' + brl(saldoDe(x)) + (situacaoPag(x) === 'parte' ? ' (de ' + brl(x.cobrado) + ', já pago ' + brl(pagoDe(x)) + ')' : ''); }).join('\n') + '\nTotal: ' + brl(g3.total), 'Cobrança copiada. Cole na conversa do cliente.');
        break;
      case 'rec-pay':
        var g4 = sec && state.recGroups[+sec.getAttribute('data-c')]; if (!g4) break;
        if (state.confirmRec === g4.nome) pagarEmGrupo(g4.rows, function (d, x) { var falta = saldoDe(x); return dadosPagamento(x.cobrado, falta > 0 ? listaEditavel(x).concat({ id: idPag(), data: d, valor: falta, forma: '' }) : listaEditavel(x)); }, g4.nome + ': ' + brl(g4.total) + ' marcado como recebido.', 'confirmRec');
        else { state.confirmRec = g4.nome; render(); }
        break;
      case 'rec-cancel': state.confirmRec = null; render(); break;
      case 'rev-nova': case 'rev-cancel': case 'rev-copy': case 'rev-pay':
        var rs = el.closest('section[data-r]'), rg = rs ? state.revGroups[+rs.getAttribute('data-r')] : null;
        if (act === 'rev-nova') openForm(null, { revendedor: rg ? rg.nome : '' });
        else if (act === 'rev-cancel') { state.confirmRev = null; render(); }
        else if (act === 'rev-copy' && rg) copyText('Pagamento - ' + rg.nome + '\n' + rg.pendentes.map(function (x) { return fmtPlate(x.placa) + ': ' + brl(x.comissao); }).join('\n') + '\nTotal: ' + brl(rg.aPagar), 'Resumo copiado.');
        else if (act === 'rev-pay' && rg) {
          if (state.confirmRev === rg.nome) pagarEmGrupo(rg.pendentes, function (d) { return { comissaoPaga: true, dataComissao: d }; }, rg.nome + ': ' + brl(rg.aPagar) + ' marcado como pago.', 'confirmRev');
          else { state.confirmRev = rg.nome; render(); }
        }
        break;
      case 'migrar':
        if (!state.migracao || state.migracao.enviando) break;
        state.migracao.enviando = true; renderNotice();
        chamar('POST', '/api/migrar', {}).then(function (r) { state.migracao.feita = true; toast('Pronto: ' + plural(r.placas, 'placa trazida', 'placas trazidas') + '.'); carregar(); })
          .catch(function () { toast('Não consegui trazer os dados antigos. Nada foi mudado; tente de novo.'); })
          .then(function () { state.migracao.enviando = false; renderNotice(); });
        break;
      case 'migrar-depois': state.migracao.feita = true; renderNotice(); break;
      case 'abrir-backup': abrirBackup(); break;
      case 'del-examples': if (state.confirmExamples) deleteExamples(); else { state.confirmExamples = true; renderNotice(); } break;
    }
  });
  document.addEventListener('change', function (ev) {
    var el = ev.target, tipo = el.getAttribute && el.getAttribute('data-change'); if (!tipo) return;
    var holder = el.closest('[data-id]'), r = holder ? byId(holder.getAttribute('data-id')) : null; if (!r) return;
    if (tipo === 'sel') { if (el.checked) state.sel[r.id] = true; else delete state.sel[r.id]; render(); }
    else if (tipo === 'etapa') {
      var v = el.value; if (v === r.etapa) return;
      state.motivo = null;
      moverPara(r, v, fmtPlate(r.placa) + ': agora em “' + stageOf(v).nome + '”.' + (v === 'cancelada' ? ' Escreva o motivo em Editar, se quiser.' : ''));
    } else if (tipo === 'pag') escolherPagamento(r, el.value);
  });
  document.addEventListener('keydown', function (e) {
    var el = e.target;
    if (e.key === 'Enter' && el.closest && el.closest('.motivo') && el.tagName === 'INPUT') { e.preventDefault(); var okb = el.closest('.motivo').querySelector('[data-act="motivo-ok"]'); if (okb) okb.click(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && el.matches && el.matches('.kcard, tr[data-act="cliente"]')) { e.preventDefault(); el.click(); }
    if (e.key === 'Escape' && el.id === 'gq') { el.value = ''; renderBusca(); }
    if (e.key === 'Enter' && el.id === 'gq' && norm(el.value)) { state.q = norm(el.value); state.filter = 'todas'; el.value = ''; renderBusca(); ir('placas'); }
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !document.querySelector('dialog[open]')) { e.preventDefault(); $('gq').focus(); }
  });
  document.addEventListener('input', function (ev) {
    var id = ev.target.id;
    if (id === 'q') { state.q = ev.target.value; render(); }
    else if (id === 'kq') { state.kq = ev.target.value; render(); }
    else if (id === 'cq') { state.cq = ev.target.value; render(); }
    else if (id === 'nota') state.nota = ev.target.value;
    else if (id === 'gq') { state.ultimaBusca = ev.target.value; renderBusca(); }
  });
  $('gq').addEventListener('focus', renderBusca);

  /* Arrastar no funil */
  document.addEventListener('dragstart', function (e) {
    var c = e.target.closest && e.target.closest('.kcard'); if (!c) return;
    e.dataTransfer.setData('text/plain', c.getAttribute('data-id')); e.dataTransfer.effectAllowed = 'move';
    state.arrastando = true; setTimeout(function () { c.classList.add('arrastando'); }, 0);
  });
  document.addEventListener('dragend', function (e) {
    var c = e.target.closest && e.target.closest('.kcard'); if (c) c.classList.remove('arrastando');
    document.querySelectorAll('.kcol.alvo').forEach(function (x) { x.classList.remove('alvo'); });
    state.arrastando = false;
    if (state.pendente) { state.pendente = false; render(); }
  });
  document.addEventListener('dragover', function (e) {
    if (!state.arrastando) return;
    var col = e.target.closest && e.target.closest('.kcol'); if (!col) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    document.querySelectorAll('.kcol.alvo').forEach(function (x) { if (x !== col) x.classList.remove('alvo'); });
    col.classList.add('alvo');
  });
  document.addEventListener('drop', function (e) {
    if (!state.arrastando) return;
    var col = e.target.closest && e.target.closest('.kcol'); if (!col) return;
    e.preventDefault();
    var r = byId(e.dataTransfer.getData('text/plain')), etapa = col.getAttribute('data-etapa');
    if (r && r.etapa !== etapa) moverPara(r, etapa);
  });

  $('btn-new').addEventListener('click', function () { openForm(null); });
  $('btn-csv').addEventListener('click', exportCsv);
  $('btn-tema').addEventListener('click', function () {
    var novo = temaAtual() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', novo);
    try { localStorage.setItem('crm-tema', novo); } catch (e) {}
    renderNav();
  });
  $('wa-pill').addEventListener('click', function () { ir('conversas'); });
  $('btn-menu').addEventListener('click', function () { document.body.classList.add('menu-aberto'); $('scrim').hidden = false; });
  $('scrim').addEventListener('click', function () { document.body.classList.remove('menu-aberto'); $('scrim').hidden = true; });
  $('ficha').addEventListener('click', function (e) { if (e.target === $('ficha')) $('ficha').close(); });
  $('ficha').addEventListener('close', function () { state.ficha = null; });
  $('f-placas').addEventListener('input', updateHint);
  $('f-pag').addEventListener('change', atualizarPagForm);
  $('f-cobrado').addEventListener('input', atualizarPagForm);
  $('f-cancel').addEventListener('click', function () { $('dlg').close(); });
  $('copy-close').addEventListener('click', function () { $('dlg-copy').close(); });
  $('frm').addEventListener('submit', function (e) { e.preventDefault(); saveForm(); });
  $('f-del').addEventListener('click', function () {
    if (!delArmed) { delArmed = true; this.textContent = 'Confirmar exclusão'; this.classList.add('armed'); return; }
    var id = editingId;
    api.del(id).then(function () { $('dlg').close(); if ($('ficha').open && state.ficha && state.ficha.id === id) $('ficha').close(); toast('Placa excluída.'); }).catch(function () { formError(ERRO_SALVAR); });
  });
  $('f-etapa').innerHTML = STAGES.map(function (s) { return '<option value="' + s.id + '">' + esc(s.nome) + '</option>'; }).join('');

  /* Conta e login */
  // A "porta": o que aparece antes do CRM. Trazer os dados da nuvem antiga (uma vez), criar a senha,
  // mostrar o código de recuperação, digitar a senha ou criar uma senha nova com o código.
  var pt = { modo: '', ocupado: false, erro: '', codigo: '', espera: 0, mostrarLogin: false, mostrarBackup: false };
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
    var h = '', foco = '', s = state.sessao || {};
    if (pt.modo === 'migrar') {
      var mg = s.migracao || {};
      h += '<h1>Trazendo seus dados</h1>';
      if (mg.status !== 'erro') {
        var pct = mg.total ? Math.min(100, Math.round(100 * mg.feitas / mg.total)) : 0;
        h += '<p class="hint">Esta versão guarda tudo neste computador, sem nuvem. Estou copiando as suas placas, conversas e mensagens. Leva poucos minutos. Não feche o programa.</p>' +
          '<div class="mig-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + (mg.total ? pct : 8) + '%"></i></div>' +
          '<p class="small" aria-live="polite">' + esc(mg.texto || 'Começando…') + (mg.total ? ' ' + mg.feitas + ' de ' + mg.total : '') + '</p>';
      } else {
        var e = mg.erro || {};
        h += '<div class="mig-erro" role="alert"><b>' + esc(e.mensagem || 'Não deu certo.') + '</b>' +
          (e.tipo === 'rede' ? '<span>Nada foi mudado. Confira a internet e clique em “Tentar de novo”. Se continuar, a nuvem antiga pode estar desligada.</span>' : e.tipo === 'sessao' ? '' : '<span>Nada foi mudado neste computador nem na nuvem.</span>') + '</div>';
        if (mg.pedirLogin || pt.mostrarLogin) {
          h += '<form id="pt-form" data-pt="nuvem" class="login-form" novalidate><p class="hint">Use o mesmo e-mail e senha que você usava para entrar no CRM. Eles servem só para copiar os seus dados agora; depois o CRM não usa mais a nuvem.</p>' +
            '<div class="field"><label for="pt-email">E-mail</label><input type="email" id="pt-email" autocomplete="username" maxlength="200" value="' + esc(pt.email || '') + '"></div>' + campoSenha('pt-senha', 'Senha antiga') + erroPorta() + botaoPorta('Copiar meus dados') + '</form>';
          foco = 'pt-email';
        } else h += erroPorta();
        h += '<div class="row mig-acoes"><button class="btn' + (mg.pedirLogin || pt.mostrarLogin ? '' : ' primary') + '" type="button" data-pt="tentar"' + (pt.ocupado ? ' disabled' : '') + '>Tentar de novo</button>' +
          (mg.pedirLogin || pt.mostrarLogin ? '' : '<button class="link" type="button" data-pt="ver-login">Entrar com e-mail e senha antigos</button>') + '</div>';
        if ((mg.backups || []).length) {
          var bk0 = mg.backups[0];
          h += '<details class="mig-alt"' + (pt.mostrarBackup ? ' open' : '') + '><summary>Sem acesso à nuvem? Usar a cópia guardada neste computador</summary>' +
            '<p class="hint">A cópia mais recente é de <b>' + esc(fmtDataHora(bk0.ts)) + '</b>. O que foi feito na nuvem depois disso pode não estar nela. O que ainda estava só neste computador entra junto. Se a nuvem voltar a funcionar, prefira “Tentar de novo”.</p>' +
            '<label class="check"><input type="checkbox" id="pt-entendi"> Entendi: usar a cópia de ' + esc(fmtDataHora(bk0.ts)) + '</label>' +
            '<button class="btn" type="button" data-pt="usar-backup" data-nome="' + esc(bk0.nome) + '"' + (pt.ocupado ? ' disabled' : '') + '>Usar esta cópia</button></details>';
        }
      }
    } else if (pt.modo === 'criar') {
      h += '<h1>Crie a sua senha</h1><p class="hint">Ela protege o CRM neste computador. Você vai digitá-la sempre que abrir o programa. Não precisa de e-mail.</p>' +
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
        '<details class="mig-alt"><summary>Perdi o código também</summary><p class="hint">O CRM cria um código de uso único e abre ele no Bloco de Notas deste computador. Vale por 15 minutos.</p><button class="btn" type="button" data-pt="codigo-local">Criar código neste computador</button></details>' +
        '<button class="link" type="button" data-pt="voltar">Voltar</button>';
      foco = 'pt-cod';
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
    pt.ocupado = false; pt.erro = (x && x.erro) || 'Não consegui falar com o CRM. Confira se ele está aberto.';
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
    else if (t === 'nuvem') {
      var email = $('pt-email').value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { pt.erro = 'Confira o e-mail.'; desenharPorta(); return; }
      if (!senha) { pt.erro = 'Digite a senha antiga.'; desenharPorta(); return; }
      pt.email = email; url = '/api/migracao/entrar'; corpo = { email: email, senha: senha };
    }
    pt.ocupado = true; desenharPorta();
    postJson(url, corpo).then(function (j) {
      pt.ocupado = false; pt.espera = 0;
      if (j.codigo) { pt.codigo = j.codigo; abrirPorta('codigo'); return; }
      if (t === 'nuvem') { pt.mostrarLogin = false; return; }
      reconectarEventos();
    }).catch(falhaPorta);
  });
  $('porta').addEventListener('change', function (e) { if (e.target.id === 'pt-anotei') $('pt-continuar').disabled = !e.target.checked; });
  $('porta').addEventListener('click', function (e) {
    var b = e.target.closest('[data-pt]'); if (!b || b.tagName === 'FORM') return;
    var t = b.getAttribute('data-pt');
    if (t === 'esqueci') { abrirPorta('recuperar'); return; }
    if (t === 'voltar') { abrirPorta('entrar'); return; }
    if (t === 'ver-login') { pt.mostrarLogin = true; pt.erro = ''; desenharPorta(); return; }
    if (t === 'copiar-codigo') { copyText(pt.codigo, 'Código copiado.'); return; }
    if (t === 'imprimir-codigo') {
      var w = window.open('', '_blank', 'width=480,height=360');
      if (w) { w.document.write('<title>CRM Placas</title><body style="font-family:sans-serif;padding:24px"><h2>CRM Placas: código de recuperação</h2><p style="font-size:28px;font-family:monospace;letter-spacing:2px">' + esc(pt.codigo) + '</p><p>Guarde este papel. Ele cria uma senha nova se você esquecer a sua.</p></body>'); w.document.close(); w.print(); }
      else toast('Não consegui abrir a impressão. Anote o código à mão.');
      return;
    }
    if (t === 'continuar') { pt.codigo = ''; reconectarEventos(); return; }
    if (t === 'tentar') { pt.ocupado = true; desenharPorta(); postJson('/api/migracao/tentar').then(function () { pt.ocupado = false; }).catch(falhaPorta); return; }
    if (t === 'usar-backup') {
      if (!$('pt-entendi').checked) { pt.mostrarBackup = true; pt.erro = 'Marque “Entendi” para usar a cópia.'; desenharPorta(); return; }
      pt.ocupado = true; desenharPorta();
      postJson('/api/migracao/usar-backup', { nome: b.getAttribute('data-nome'), confirmo: true }).then(function () { pt.ocupado = false; pt.mostrarBackup = false; }).catch(falhaPorta);
      return;
    }
    if (t === 'codigo-local') {
      b.disabled = true;
      postJson('/api/senha/codigo-local').then(function () { toast('Abri o código no Bloco de Notas. Digite ele no campo “Código de recuperação”.'); })
        .catch(function (x) { toast((x && x.erro) || 'Não consegui criar o código.'); }).then(function () { b.disabled = false; });
    }
  });
  function aplicarSessao(s) {
    state.sessao = s;
    if (s.estado === 'migrar') { state.conta = null; if (!pt.ocupado || pt.modo !== 'migrar') abrirPorta('migrar'); else desenharPorta(); return; }
    if (s.estado !== 'local') return;
    if (pt.modo === 'codigo' && pt.codigo) return; // espera a pessoa anotar o código
    if (!s.senhaDefinida) { state.conta = null; abrirPorta('criar'); return; }
    if (!s.desbloqueado) {
      state.conta = null; state.rows = []; state.loaded = false;
      if (pt.modo !== 'recuperar') abrirPorta('entrar');
      if (s.espera) { pt.espera = s.espera; pt.fimEspera = Date.now() + s.espera; contarEspera(); }
      return;
    }
    var nova = !state.conta;
    state.conta = s.conta; state.dados = s.dados || state.dados;
    pt.modo = ''; $('login').hidden = true; $('app').hidden = false;
    if (nova) {
      carregar();
      chamar('GET', '/api/migracao').then(function (m) { state.migracao = m; renderNotice(); }).catch(function () {});
      if (ADMIN_VIEWS[state.view]) { ir(state.view); return; }
    }
    render();
  }
  $('btn-sair').addEventListener('click', function () {
    chamar('POST', '/api/sair', {}).then(function () { state.conta = null; state.rows = []; reconectarEventos(); }).catch(function () { toast('Não consegui bloquear agora.'); });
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

  /* Administração: logins (cada um com os próprios dados) e registro de atividades */
  var CAMPOS = { placa: 'Placa', cliente: 'Cliente', telefone: 'WhatsApp', restricao: 'Restrição', etapa: 'Etapa', dataRecebida: 'Recebida em', dataConsulta: 'Consulta em', dataRemocao: 'Remoção em', dataRemovida: 'Removida em', dataCancelada: 'Não fechou em', cobrado: 'Valor cobrado', recebido: 'Recebido do cliente', dataRecebimento: 'Recebido em', parceiro: 'Quem removeu', repasse: 'Repasse', repassado: 'Repassado', dataRepasse: 'Repassado em', custo: 'Custo da consulta', revendedor: 'Revendedor', comissao: 'Comissão', comissaoPaga: 'Comissão paga', dataComissao: 'Comissão paga em', obs: 'Observações', jid: 'Conversa ligada', andamento: 'Andamento da remoção', motivoCancelamento: 'Motivo (não fechou)', pagamentos: 'Pagamentos', resposta: 'Resposta do cliente', dataResposta: 'Resposta em' };
  var DINHEIRO = { cobrado: 1, repasse: 1, custo: 1, comissao: 1 };
  function valorCampo(k, v) {
    if (v === null || v === undefined || v === '') return '—';
    if (DINHEIRO[k]) return brl(v);
    if (k === 'andamento') return ANDAMENTOS[v] || String(v);
    if (k === 'resposta') return v === 'confirmou' ? 'Confirmou' : String(v);
    if (k === 'pagamentos' && Array.isArray(v)) {
      var tp = v.length ? v.map(function (p) { return (fmtDate(p.data) || 'sem data') + ' ' + brl(p.valor) + (FORMAS[p.forma] ? ' ' + FORMAS[p.forma] : ''); }).join('; ') : 'nenhum';
      return tp.length > 160 ? tp.slice(0, 159) + '…' : tp;
    }
    if (k === 'etapa') { var st = STAGES.filter(function (x) { return x.id === v; })[0]; return st ? st.nome : String(v); }
    if (k === 'placa') return fmtPlate(String(v));
    if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
    if (/^data/.test(k) && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtDate(v);
    if (k === 'jid') return String(v).split('@')[0];
    var t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return t.length > 120 ? t.slice(0, 119) + '…' : t;
  }
  function quemFez(a) { return a.nome || a.email || 'Sistema'; }
  function descreverAtividade(a) {
    var d = a.detalhes || {}, alvo = esc(a.alvo), pl = '<b>' + esc(fmtPlate(a.alvo)) + '</b>', q = Number(d.quantidade) || 0;
    var de = d.cliente ? ' de ' + esc(d.cliente) : '';
    switch (a.acao) {
      case 'entrou': return { txt: 'entrou no CRM' };
      case 'saiu': return { txt: 'saiu do CRM' };
      case 'placa_criada': return { txt: 'cadastrou a placa ' + pl + de };
      case 'placa_auto': return { txt: 'teve a placa ' + pl + ' cadastrada sozinha pelo WhatsApp' + de };
      case 'placa_editada': return { txt: 'editou a placa ' + pl, mud: d };
      case 'placa_excluida': return { txt: 'excluiu a placa ' + pl + de };
      case 'placas_importadas': return { txt: 'trouxe ' + plural(q, 'placa', 'placas') + ' de uma vez' };
      case 'placas_atualizadas': return { txt: 'atualizou ' + plural(q, 'placa', 'placas') + ' de uma vez' };
      case 'placas_excluidas': return { txt: 'excluiu ' + plural(q, 'placa', 'placas') + ' de uma vez' };
      case 'consulta_enviada': return { txt: 'enviou ' + plural(q, 'placa', 'placas') + ' para consulta para <b>' + alvo + '</b>' + (Array.isArray(d.placas) && d.placas.length ? ' (' + esc(d.placas.slice(0, 12).map(fmtPlate).join(', ')) + (d.placas.length > 12 ? '…' : '') + ')' : ''), cit: d.texto };
      case 'mensagem_enviada': return { txt: 'enviou mensagem para <b>' + alvo + '</b>', cit: d.texto };
      case 'arquivo_enviado': return { txt: 'enviou o arquivo ' + esc(d.arquivo || '') + ' para <b>' + alvo + '</b>', cit: d.legenda };
      case 'conversas_arquivadas': return { txt: 'arquivou ' + plural(q, 'conversa', 'conversas') };
      case 'conversas_desarquivadas': return { txt: 'desarquivou ' + plural(q, 'conversa', 'conversas') };
      case 'whatsapp_conectado': return { txt: 'conectou o WhatsApp' + (a.alvo ? ' ' + alvo : '') };
      case 'whatsapp_desconectado': return { txt: 'desconectou o WhatsApp' + (a.alvo ? ' ' + alvo : '') };
      case 'backup_baixado': return { txt: 'baixou um backup' };
      case 'backup_restaurado': return { txt: 'restaurou um backup (' + plural(Number(d.placas) || 0, 'placa', 'placas') + ', ' + plural(Number(d.conversas) || 0, 'conversa', 'conversas') + ')' };
      case 'dados_migrados': return { txt: d.origem === 'nuvem' ? 'trouxe todos os dados da nuvem antiga para este computador' : d.origem === 'backup' ? 'montou o CRM a partir da cópia guardada neste computador' : 'trouxe dados antigos deste computador para o CRM' };
      case 'backup_feito': return { txt: 'fez uma cópia de segurança' + (d.externo ? ' (também na pasta externa)' : '') };
      case 'pasta_backup': return { txt: a.alvo ? 'escolheu a pasta de backup ' + alvo : 'parou de copiar para a pasta externa' };
      case 'senha_criada': return { txt: 'criou a senha do CRM' };
      case 'senha_recuperada': return { txt: 'criou uma senha nova com o código de recuperação' };
      case 'codigo_recuperacao_novo': return { txt: 'gerou um código de recuperação novo' };
      case 'login_criado': return { txt: 'criou o login <b>' + alvo + '</b>' + (d.nome ? ' (' + esc(d.nome) + ')' : '') };
      case 'login_bloqueado': return { txt: 'bloqueou o login <b>' + alvo + '</b>' };
      case 'login_desbloqueado': return { txt: 'desbloqueou o login <b>' + alvo + '</b>' };
      case 'login_excluido': return { txt: 'excluiu o login <b>' + alvo + '</b> e os dados dele' };
      case 'login_renomeado': return { txt: 'renomeou o login <b>' + alvo + '</b> para ' + esc(d.para || '') };
      case 'senha_trocada': return { txt: a.alvo ? 'trocou a senha do login <b>' + alvo + '</b>' : 'trocou a senha do CRM' };
    }
    return { txt: esc(String(a.acao).replace(/_/g, ' ')) + (a.alvo ? ' ' + alvo : '') };
  }
  function mudancasHtml(d) {
    var itens = Object.keys(d).map(function (k) {
      var m = d[k] || {};
      if (k === 'notas') return '<li>anotação: “' + esc(String(m.nota || '').slice(0, 200)) + '”</li>';
      return '<li>' + esc(CAMPOS[k] || k) + ': <s>' + esc(valorCampo(k, m.de)) + '</s> → <b>' + esc(valorCampo(k, m.para)) + '</b></li>';
    });
    return itens.length ? '<ul class="atv-mud">' + itens.join('') + '</ul>' : '';
  }
  function caixaVazia(titulo, texto) { return '<div class="table-box"><div class="empty"><strong>' + esc(titulo) + '</strong>' + (texto ? '<span>' + esc(texto) + '</span>' : '') + '</div></div>'; }

  function inicioPeriodo(p) { if (!p) return ''; var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (Number(p) - 1)); return d.toISOString(); }
  function carregarAtividades(mais) {
    var a = state.atv; if (a.carregando) return;
    a.carregando = true;
    var prm = new URLSearchParams();
    if (a.tipo) prm.set('tipo', a.tipo);
    var de = inicioPeriodo(a.periodo); if (de) prm.set('de', de);
    if (mais && a.lista && a.lista.length) prm.set('antes', a.lista[a.lista.length - 1].id);
    chamar('GET', '/api/atividades?' + prm.toString())
      .then(function (l) { a.lista = mais && a.lista ? a.lista.concat(l) : l; a.fim = l.length < 200; a.erro = ''; })
      .catch(function (x) { if (x && x.status === 401) return; a.erro = (x && x.erro) || 'Não consegui carregar o registro.'; })
      .then(function () { a.carregando = false; state.adminSujo = true; render(); });
  }

  function opcoes(lista, atual) { return lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === atual ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function renderAtividades() {
    var a = state.atv;
    var h = '<div class="tools atv-filtros">' +
      '<div class="field"><label for="atv-tipo">Tipo</label><select id="atv-tipo">' + opcoes([['', 'Tudo'], ['placas', 'Placas'], ['conversas', 'Mensagens e conversas'], ['acessos', 'Senha, entradas e WhatsApp'], ['dados', 'Backup e dados']], a.tipo) + '</select></div>' +
      '<div class="field"><label for="atv-periodo">Período</label><select id="atv-periodo">' + opcoes([['1', 'Hoje'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['', 'Tudo']], a.periodo) + '</select></div>' +
      '<button class="btn" type="button" data-adm="atualizar">Atualizar</button></div>';
    if (a.erro) return h + caixaVazia('Não consegui carregar', a.erro);
    if (!a.lista) return h + caixaVazia('Carregando…');
    if (!a.lista.length) return h + caixaVazia('Nada por aqui', 'Nenhuma atividade com esses filtros.');
    var dia = '', out = '<section class="card atv-card">';
    a.lista.forEach(function (x) {
      var dt = new Date(x.criado_em), d = dt.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
      if (d !== dia) { if (dia) out += '</ol>'; out += '<h3 class="atv-dia">' + esc(d) + '</h3><ol class="atv-lista">'; dia = d; }
      var ds = descreverAtividade(x);
      out += '<li><time datetime="' + esc(x.criado_em) + '">' + dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '</time><span class="avatar">' + esc(iniciais(quemFez(x))) + '</span><div class="atv-txt"><p><b>' + esc(quemFez(x)) + '</b> ' + ds.txt + '</p>' +
        (ds.mud ? mudancasHtml(ds.mud) : '') + (ds.cit ? '<p class="atv-cit">“' + esc(String(ds.cit).slice(0, 300)) + '”</p>' : '') + '</div></li>';
    });
    out += '</ol></section>';
    if (!a.fim) out += '<div class="atv-mais"><button class="btn" type="button" data-adm="mais"' + (a.carregando ? ' disabled' : '') + '>' + (a.carregando ? 'Carregando…' : 'Carregar mais') + '</button></div>';
    return h + out;
  }
  $('view').addEventListener('click', function (e) {
    var b = e.target.closest('[data-adm]'); if (!b) return;
    var t = b.getAttribute('data-adm');
    if (t === 'atualizar') { state.atv.lista = null; state.adminSujo = true; render(); carregarAtividades(false); return; }
    if (t === 'mais') { b.disabled = true; b.textContent = 'Carregando…'; carregarAtividades(true); }
  });
  $('view').addEventListener('change', function (e) {
    if (['atv-tipo', 'atv-periodo'].indexOf(e.target.id) < 0) return;
    var a = state.atv;
    a.tipo = $('atv-tipo').value; a.periodo = $('atv-periodo').value;
    a.lista = null; state.adminSujo = true; render(); carregarAtividades(false);
  });
  document.addEventListener('click', function (e) { var f = e.target.closest && e.target.closest('[data-fechar]'); if (f) f.closest('dialog').close(); });
  function fecharMenu() { document.body.classList.remove('menu-aberto'); $('scrim').hidden = true; }

  /* Backup: cópias do banco deste computador (e de uma pasta externa, se escolhida) */
  var bk = { arquivo: null, copia: null, info: null, ocupado: false, pasta: '' };
  function tamanhoTxt(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function bkErro(msg) { $('bk-erro').textContent = msg || ''; $('bk-erro').hidden = !msg; }
  var NOMES_BK = { automatico: 'Automática', manual: 'Feita à mão', antes: 'Antes de restaurar', antigo: 'Da versão com nuvem', outro: 'Outra' };
  function bkDesenhar(i) {
    bk.pasta = i.pasta;
    $('bk-pasta').textContent = i.pasta;
    $('bk-externa').textContent = i.pastaExterna || 'nenhuma escolhida';
    $('bk-tirar-pasta').hidden = !i.pastaEscolhida;
    $('bk-escolher-pasta').textContent = i.pastaEscolhida ? 'Trocar pasta…' : 'Escolher pasta…';
    $('bk-resumo').textContent = plural(i.placas, 'placa', 'placas') + ', ' + plural(i.conversas, 'conversa', 'conversas') + ' e ' + plural(i.mensagens, 'mensagem', 'mensagens');
    var st = '<p><b>Última cópia:</b> ' + (i.ultimo ? esc(quandoFoi(i.ultimo)) : 'ainda nenhuma') + '</p>';
    if (i.pastaEscolhida) st += '<p><b>Última cópia na pasta externa:</b> ' + (i.ultimoExterno ? esc(quandoFoi(i.ultimoExterno)) : 'ainda nenhuma') + '</p>';
    else st += '<p class="small">Dica: escolha uma pasta num pendrive ou em outro disco. Se o computador estragar, os dados continuam lá.</p>';
    if (i.erroExterno) st += '<p class="error">' + esc(i.erroExterno) + '</p>';
    $('bk-status').innerHTML = st;
    $('bk-status').className = 'bk-status' + (i.erroExterno || !i.ultimo ? ' alerta' : '');
    $('bk-lista').innerHTML = i.arquivos.filter(function (a) { return a.formato === 'db' || a.tipo === 'antigo'; }).slice(0, 12).map(function (a) {
      return '<li><span>' + fmtDataHora(a.ts) + ' <span class="small">· ' + esc(NOMES_BK[a.tipo] || 'Cópia') + (a.onde === 'externa' ? ' · pasta externa' : '') + ' · ' + tamanhoTxt(a.tamanho) + '</span></span>' +
        '<button class="link" type="button" data-bk-restaurar="' + esc(a.nome) + '" data-onde="' + esc(a.onde) + '">Restaurar…</button></li>';
    }).join('') || '<li class="small">A primeira cópia é feita um minuto depois de abrir o CRM.</li>';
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
    c.innerHTML = '<p><b>' + esc(nome) + '</b><br>Cópia' + (bk.info.exportado_em ? ' de ' + fmtDataHora(Date.parse(bk.info.exportado_em)) : '') + ', com ' + plural(bk.info.placas, 'placa', 'placas') + ' e ' + plural(bk.info.conversas, 'conversa', 'conversas') + '. ' +
      (trocar ? '<b>O CRM volta a ficar exatamente como estava nessa cópia.</b> O que foi feito depois dela sai da tela (mas fica guardado numa cópia de segurança feita agora). A sua senha atual continua valendo.'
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
      var nome = (/filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '') || [])[1] || 'backup-crm-placas.json.gz';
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
      toast('Cópia restaurada: ' + plural(r.placas, 'placa', 'placas') + '. O estado anterior ficou guardado numa cópia de segurança.');
      carregar();
    }).catch(function (x) { bk.ocupado = false; bkConfere(); bkErro((x && x.erro) || 'Não consegui restaurar. Nada foi mudado.'); });
  });

  /* Enviar para consulta: lista de placas para o despachante (contato ou grupo do WhatsApp) */
  var cs = { ids: [], grupos: null, gruposErro: '', salvo: null, enviando: false };
  function textoConsulta(lista) {
    return 'Olá! Segue' + (lista.length > 1 ? 'm as placas' : ' a placa') + ' para consulta:\n\n' + lista.map(function (r) { return fmtPlate(r.placa); }).join('\n') + '\n\nTotal: ' + plural(lista.length, 'placa', 'placas') + '.';
  }
  function abrirEnvio(ids) {
    var lista = state.rows.filter(function (r) { return ids.indexOf(r.id) >= 0; });
    if (!lista.length) { toast('Selecione pelo menos uma placa.'); return; }
    if (cs.enviando) { toast('Espere o envio anterior terminar.'); return; }
    if ($('ficha').open) $('ficha').close();
    cs.ids = lista.map(function (r) { return r.id; });
    var fora = lista.filter(function (r) { return r.etapa !== 'recebida'; }).length;
    $('cs-resumo').textContent = plural(lista.length, 'placa vai', 'placas vão') + ' para o despachante pelo WhatsApp. Só depois que a mensagem sair ' + (lista.length > 1 ? 'elas passam' : 'ela passa') + ' para “Em consulta”.' + (fora ? ' Atenção: ' + plural(fora, 'delas não está', 'delas não estão') + ' em “Recebida”.' : '');
    $('cs-texto').value = textoConsulta(lista);
    $('cs-busca').value = ''; $('cs-erro').hidden = true;
    $('cs-enviar').disabled = false; $('cs-enviar').textContent = 'Enviar pelo WhatsApp';
    desenharDestinos(); desenharAvisoWa();
    $('dlg-consulta').showModal();
    $('cs-busca').focus();
    chamar('GET', '/api/despachante').then(function (d) { cs.salvo = d.destino || null; desenharDestinos(); }).catch(function () {});
    carregarGrupos();
  }
  function carregarGrupos() {
    cs.gruposErro = ''; cs.grupos = null; desenharDestinos();
    chamar('GET', '/api/despachante/grupos').then(function (l) { cs.grupos = l; })
      .catch(function (x) { cs.grupos = []; cs.gruposErro = (x && x.erro) || 'Não consegui buscar os grupos.'; })
      .then(desenharDestinos);
  }
  function desenharAvisoWa() {
    var on = state.wa.status === 'conectado', a = $('cs-wa');
    a.hidden = on;
    a.textContent = on ? '' : 'O WhatsApp não está conectado neste computador. Conecte na aba Conversas para poder enviar. Nada muda nas placas até a mensagem sair.';
    if (!cs.enviando) $('cs-enviar').disabled = !on;
  }
  function desenharDestinos() {
    var sel = $('cs-destino'), atual = sel.value || (cs.salvo && cs.salvo.jid) || '', q = norm($('cs-busca').value);
    function bate2(nome, extra) { return !q || norm(nome + ' ' + (extra || '')).indexOf(q) >= 0; }
    var grupos = (cs.grupos || []).filter(function (g) { return bate2(g.nome); });
    var contatos = chats().filter(function (c) { return bate2(c.nome || '', c.telefone); }).slice().sort(function (a, b) { return (a.nome || a.telefone || '').localeCompare(b.nome || b.telefone || '', 'pt-BR'); }).slice(0, 400);
    var h = '<option value="">' + (q && !grupos.length && !contatos.length ? 'Nada encontrado para essa busca' : 'Escolha o contato ou grupo') + '</option>';
    if (cs.salvo) h += '<optgroup label="Último usado"><option value="' + esc(cs.salvo.jid) + '" data-nome="' + esc(cs.salvo.nome) + '">' + esc(cs.salvo.nome) + (cs.salvo.tipo === 'grupo' ? ' (grupo)' : '') + '</option></optgroup>';
    if (grupos.length) h += '<optgroup label="Grupos">' + grupos.map(function (g) { return '<option value="' + esc(g.jid) + '" data-nome="' + esc(g.nome) + '">' + esc(g.nome) + '</option>'; }).join('') + '</optgroup>';
    if (contatos.length) h += '<optgroup label="Contatos">' + contatos.map(function (c) { var n = c.nome || c.telefone || 'Contato sem nome'; return '<option value="' + esc(c.jid) + '" data-nome="' + esc(n) + '">' + esc(n) + (c.nome && c.telefone ? ' · ' + esc(c.telefone) : '') + '</option>'; }).join('') + '</optgroup>';
    sel.innerHTML = h;
    if (atual && sel.querySelector('option[value="' + atual.replace(/["\\]/g, '') + '"]')) sel.value = atual;
    else if (!q && (grupos.length + contatos.length) === 1) sel.selectedIndex = sel.options.length - 1;
    $('cs-destino-hint').textContent = cs.grupos === null ? 'Buscando os grupos do WhatsApp…' : cs.gruposErro ? cs.gruposErro + ' Os contatos continuam disponíveis.' : (cs.salvo ? 'O último destino usado fica guardado neste computador para o seu login.' : '');
  }
  // Durante o envio a janela não fecha (nem com Esc) e nada pode ser mudado.
  function travarEnvio(sim) {
    $('dlg-consulta').querySelectorAll('[data-fechar], #cs-busca, #cs-destino, #cs-texto').forEach(function (x) { x.disabled = sim; });
  }
  $('dlg-consulta').addEventListener('cancel', function (e) { if (cs.enviando) e.preventDefault(); });
  $('cs-busca').addEventListener('input', desenharDestinos);
  $('cs-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (cs.enviando) return;
    var sel = $('cs-destino'), op = sel.options[sel.selectedIndex], texto = $('cs-texto').value.trim();
    function erro(m) { $('cs-erro').textContent = m; $('cs-erro').hidden = false; }
    $('cs-erro').hidden = true;
    if (!sel.value) { erro('Escolha para quem enviar.'); sel.focus(); return; }
    if (!texto) { erro('A mensagem está vazia.'); $('cs-texto').focus(); return; }
    cs.enviando = true; $('cs-enviar').disabled = true; $('cs-enviar').textContent = 'Enviando…'; travarEnvio(true);
    chamar('POST', '/api/enviar-consulta', { destino: { jid: sel.value, nome: op.getAttribute('data-nome') || op.textContent }, texto: texto, ids: cs.ids })
      .then(function (r) {
        cs.ids.forEach(function (id) { delete state.sel[id]; });
        $('dlg-consulta').close();
        var pend = r.pendentes || [];
        toast('Mensagem enviada para ' + r.destino.nome + '. ' + (r.marcadas.length ? plural(r.marcadas.length, 'placa agora está', 'placas agora estão') + ' em consulta.' : '') +
          (pend.length ? ' ' + plural(pend.length, 'placa muda', 'placas mudam') + ' para “Em consulta” em alguns segundos.' : '') +
          (r.falhas.length ? ' Não consegui mudar: ' + r.falhas.map(fmtPlate).join(', ') + '. Mude a etapa delas à mão.' : ''));
        render();
      })
      .catch(function (x) {
        if (x && x.status === 401) return;
        // Sem resposta do CRM não dá para saber se a mensagem saiu: não afirma que nada mudou.
        erro((x && x.erro) || 'Não tive resposta do CRM. Antes de tentar de novo, confira na conversa do WhatsApp se a mensagem saiu.');
      })
      .then(function () { cs.enviando = false; $('cs-enviar').textContent = 'Enviar pelo WhatsApp'; travarEnvio(false); desenharAvisoWa(); });
  });

  /* Ligação com a aba Conversas */
  var CP = window.ControlePlacas = {
    editar: function (id) { abrirFicha({ tipo: 'placa', id: id }); },
    irParaConversas: function () { ir('conversas'); },
    definirResposta: definirResposta, patch: patch, toast: toast,
    abrirNova: function (pre) { openForm(null, pre); },
    placas: function () { return state.rows; },
    fmtPlate: fmtPlate, placaHtml: placaHtml, esc: esc,
    nomeEtapa: function (id) { return stageOf(id).nome; }
  };
  document.addEventListener('chats-mudou', function () {
    if (state.view !== 'conversas' && !$('dlg').open && !state.arrastando) render(); else renderNav();
  });

  /* Dados ao vivo */
  var eventos = null;
  var aviso = 0;
  function carregar() {
    clearTimeout(aviso);
    aviso = setTimeout(function () { state.stale = true; renderNotice(); }, 10000);
    return api.list().then(function (linhas) {
      clearTimeout(aviso);
      linhas.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      state.rows = linhas; state.loaded = true; state.stale = false;
      if (state.arrastando) state.pendente = true; else render();
      document.dispatchEvent(new Event('placas-mudou'));
      if ($('dlg').open) updateHint();
    }).catch(function () { clearTimeout(aviso); state.stale = true; render(); });
  }
  // A conexão de eventos é refeita depois de digitar a senha (antes dela, só chega o estado da sessão).
  function reconectarEventos() {
    if (eventos) eventos.close();
    eventos = new EventSource('/api/eventos');
    window.eventosControle = eventos;
    document.dispatchEvent(new Event('eventos-novos'));
    eventos.addEventListener('placas', function () { if (state.conta) carregar(); });
    eventos.addEventListener('sessao', function (e) { aplicarSessao(JSON.parse(e.data)); });
    eventos.addEventListener('migracao', function (e) { if (state.sessao && state.sessao.estado === 'migrar') { state.sessao.migracao = JSON.parse(e.data); if (pt.modo === 'migrar') desenharPorta(); } });
    eventos.addEventListener('dados', function (e) { state.dados = JSON.parse(e.data); renderNav(); renderNotice(); });
    eventos.addEventListener('whatsapp', function (e) { state.wa = JSON.parse(e.data); renderNav(); if ($('dlg-consulta').open) { desenharAvisoWa(); if (state.wa.status === 'conectado' && cs.gruposErro) carregarGrupos(); } });
    eventos.addEventListener('error', function () { if (eventos.readyState !== 1) { state.stale = state.loaded || state.stale; renderNotice(); } });
  }
  $('app').hidden = true;
  reconectarEventos();
})();
