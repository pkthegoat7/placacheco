/* Aparência: tema, estilo da janela (Glass / Mica / Sólido, como no GoatCord), transparência, vidro dos painéis
   e cor de destaque. Este arquivo roda no <head>, antes da tela aparecer, para nunca piscar no estilo errado.
   O estilo e o tema também ficam guardados pelo programa (window.__PC_JANELA), que liga o vidro do Windows. */
(function () {
  'use strict';
  var html = document.documentElement;
  var J = window.__PC_JANELA || null;            // só existe dentro do programa
  var T = window.__TAURI_INTERNALS__ || null;
  var noPrograma = !!(J && T && typeof T.invoke === 'function');
  var suporta = noPrograma && !!J.suporta;
  var CORES = [
    { id: 'azul', nome: 'Azul' }, { id: 'roxo', nome: 'Roxo' }, { id: 'verde', nome: 'Verde' },
    { id: 'laranja', nome: 'Laranja' }, { id: 'rosa', nome: 'Rosa' }, { id: 'grafite', nome: 'Grafite' }
  ];
  var ESTILOS = [
    { id: 'glass', nome: 'Glass', txt: 'Translúcido: o que está atrás da janela aparece borrado.' },
    { id: 'mica', nome: 'Mica', txt: 'Vidro mais fechado, só uma tinta suave do fundo.' },
    { id: 'solido', nome: 'Sólido', txt: 'Sem transparência. O mais leve para o computador.' }
  ];
  function padrao() { return { tema: 'auto', estilo: suporta ? 'glass' : 'solido', transparencia: 50, vidro: 50, destaque: 'azul' }; }
  function limitar(n, d) { n = Math.round(Number(n)); return isNaN(n) ? d : Math.max(0, Math.min(100, n)); }
  function normal(p) {
    var d = padrao(); p = p || {};
    return {
      tema: /^(auto|light|dark)$/.test(p.tema) ? p.tema : d.tema,
      estilo: suporta && /^(glass|mica|solido)$/.test(p.estilo) ? p.estilo : d.estilo,
      transparencia: limitar(p.transparencia, d.transparencia),
      vidro: limitar(p.vidro, d.vidro),
      destaque: CORES.some(function (c) { return c.id === p.destaque; }) ? p.destaque : d.destaque
    };
  }
  function ler() {
    var salvo = {};
    try { salvo = JSON.parse(localStorage.getItem('pc-aparencia') || '{}') || {}; } catch (e) {}
    try { var t = localStorage.getItem('crm-tema'); if (t) salvo.tema = t; } catch (e) {}
    // O programa guarda o estilo e o tema dele (valem também na tela de "Abrindo…").
    if (noPrograma) { salvo.estilo = J.estilo; if (!salvo.tema || salvo.tema === 'auto') salvo.tema = J.tema; }
    return normal(salvo);
  }
  var pref = ler();

  function aplicar() {
    if (pref.tema === 'auto') html.removeAttribute('data-theme'); else html.setAttribute('data-theme', pref.tema);
    if (pref.destaque === 'azul') html.removeAttribute('data-destaque'); else html.setAttribute('data-destaque', pref.destaque);
    var vidro = suporta && pref.estilo !== 'solido';
    html.classList.toggle('vidro', vidro);
    html.classList.toggle('mica', vidro && pref.estilo === 'mica');
    html.style.setProperty('--transp', (pref.transparencia / 100).toFixed(2));
    html.style.setProperty('--vidro', (pref.vidro / 100).toFixed(2));
  }
  aplicar();

  var envio = 0;
  function salvar(avisarPrograma) {
    try {
      localStorage.setItem('pc-aparencia', JSON.stringify(pref));
      if (pref.tema === 'auto') localStorage.removeItem('crm-tema'); else localStorage.setItem('crm-tema', pref.tema);
    } catch (e) {}
    if (noPrograma && avisarPrograma) {
      var n = ++envio;
      T.invoke('aparencia_salvar', { estilo: pref.estilo, tema: pref.tema }).catch(function () {
        if (n === envio && window.ControlePlacas) window.ControlePlacas.toast('Não consegui guardar o estilo da janela. Ele volta ao padrão quando reabrir.');
      });
    }
  }
  // A janela guardada pelo programa tem de bater com a da tela (ex.: primeira vez depois de atualizar).
  if (noPrograma && (J.estilo !== pref.estilo || J.tema !== pref.tema)) salvar(true);

  function mudar(campo, valor) {
    var antes = pref[campo];
    pref[campo] = valor; pref = normal(pref);
    aplicar();
    salvar(campo === 'estilo' || campo === 'tema');
    if (antes !== pref[campo]) document.dispatchEvent(new Event('aparencia-mudou'));
  }

  /* A aba */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function aviso() {
    if (!noPrograma) return 'Disponível só no programa instalado. No navegador a janela é sempre sólida.';
    if (!suporta) return 'O vidro da janela precisa do Windows 11. Neste computador ela fica sólida.';
    return '';
  }
  function radios(nome, opcoes, atual, desligado) {
    return opcoes.map(function (o) {
      return '<label><input type="radio" name="' + nome + '" value="' + o.id + '"' + (o.id === atual ? ' checked' : '') + (desligado ? ' disabled' : '') + '><span>' + esc(o.nome) + '</span></label>';
    }).join('');
  }
  function montar(box) {
    var semVidro = aviso();
    box.innerHTML = '<div class="ap" id="ap-raiz">' +
      '<section class="ap-sec"><h2>Tema</h2><p class="hint">Automático segue o claro ou escuro do Windows.</p>' +
        '<fieldset class="seg-box"><legend class="sr-only">Tema</legend><div class="seg seg-3" role="radiogroup" aria-label="Tema">' +
        radios('ap-tema', [{ id: 'auto', nome: 'Automático' }, { id: 'light', nome: 'Claro' }, { id: 'dark', nome: 'Escuro' }], pref.tema) + '</div></fieldset></section>' +
      '<section class="ap-sec"><h2>Estilo da janela</h2>' + (semVidro ? '<p class="ap-indisp">' + esc(semVidro) + '</p>' : '') +
        '<fieldset class="ap-estilos"><legend class="sr-only">Estilo da janela</legend>' +
        ESTILOS.map(function (e) {
          var off = e.id !== 'solido' && !!semVidro;
          return '<label class="ap-estilo ap-e-' + e.id + '"><input type="radio" name="ap-estilo" value="' + e.id + '"' + (e.id === pref.estilo ? ' checked' : '') + (off ? ' disabled' : '') + '>' +
            '<span class="ap-amostra" aria-hidden="true"><i></i><i></i><i></i></span><b>' + esc(e.nome) + '</b><small>' + esc(e.txt) + '</small></label>';
        }).join('') + '</fieldset></section>' +
      '<section class="ap-sec"><h2><label for="ap-transp">Transparência da janela</label> <output id="ap-transp-v" for="ap-transp"></output></h2>' +
        '<p class="hint" id="ap-transp-dica"></p>' +
        '<input type="range" id="ap-transp" min="0" max="100" step="5" value="' + pref.transparencia + '" aria-describedby="ap-transp-dica"></section>' +
      '<section class="ap-sec"><h2><label for="ap-vidro">Vidro dos painéis</label> <output id="ap-vidro-v" for="ap-vidro"></output></h2>' +
        '<p class="hint">Quanto o fundo aparece através do menu, dos cartões e das janelinhas. O texto continua legível nos extremos.</p>' +
        '<input type="range" id="ap-vidro" min="0" max="100" step="5" value="' + pref.vidro + '"></section>' +
      '<section class="ap-sec"><h2>Cor de destaque</h2><p class="hint">Botões, item escolhido no menu e links.</p>' +
        '<fieldset class="ap-cores"><legend class="sr-only">Cor de destaque</legend>' +
        CORES.map(function (c) { return '<label class="ap-cor" data-cor="' + c.id + '" title="' + c.nome + '"><input type="radio" name="ap-cor" value="' + c.id + '"' + (c.id === pref.destaque ? ' checked' : '') + '><span aria-hidden="true"></span><b>' + c.nome + '</b></label>'; }).join('') +
        '</fieldset></section>' +
      '<div class="ap-pe"><button class="btn" type="button" id="ap-padrao">Restaurar padrão</button><span class="small">As mudanças valem na hora e ficam guardadas.</span></div>' +
    '</div>';
    var raiz = box.querySelector('#ap-raiz');
    raiz.addEventListener('change', function (e) {
      var t = e.target;
      if (t.name === 'ap-tema') mudar('tema', t.value);
      else if (t.name === 'ap-estilo') mudar('estilo', t.value);
      else if (t.name === 'ap-cor') mudar('destaque', t.value);
      sincronizar(raiz);
    });
    raiz.addEventListener('input', function (e) {
      if (e.target.id === 'ap-transp') mudar('transparencia', e.target.value);
      else if (e.target.id === 'ap-vidro') mudar('vidro', e.target.value);
      else return;
      sincronizar(raiz);
    });
    raiz.addEventListener('click', function (e) {
      if (e.target.id !== 'ap-padrao') return;
      var d = padrao(), antes = JSON.stringify(pref);
      pref = d; aplicar(); salvar(true);
      if (antes !== JSON.stringify(pref)) document.dispatchEvent(new Event('aparencia-mudou'));
      montar(box);
      if (window.ControlePlacas) window.ControlePlacas.toast('Aparência voltou ao padrão.');
    });
  }
  function sincronizar(box) {
    function marcar(nome, v) { var i = box.querySelector('input[name="' + nome + '"][value="' + v + '"]'); if (i) i.checked = true; }
    marcar('ap-tema', pref.tema); marcar('ap-estilo', pref.estilo); marcar('ap-cor', pref.destaque);
    var tr = box.querySelector('#ap-transp'), vi = box.querySelector('#ap-vidro');
    var vidroLigado = suporta && pref.estilo !== 'solido';
    tr.disabled = !vidroLigado;
    box.querySelector('#ap-transp-v').textContent = vidroLigado ? pref.transparencia + '%' : '';
    tr.setAttribute('aria-valuetext', pref.transparencia + '%');
    box.querySelector('#ap-transp-dica').textContent = vidroLigado ? 'Quanto do que está atrás da janela aparece. Mais transparente, mais o fundo borrado aparece.' : (aviso() || 'Só nos estilos Glass e Mica.');
    box.querySelector('#ap-vidro-v').textContent = pref.vidro + '%';
    vi.setAttribute('aria-valuetext', pref.vidro + '%');
  }

  window.Aparencia = {
    // Chamado a cada desenho da tela: só monta uma vez, para não atrapalhar quem está mexendo num controle.
    desenhar: function (box) {
      if (!box.querySelector('#ap-raiz')) montar(box);
      sincronizar(box.querySelector('#ap-raiz'));
    },
    // Botão de tema do menu: alterna entre claro e escuro (sai do automático).
    definirTema: function (t) { mudar('tema', t); var r = document.getElementById('ap-raiz'); if (r) sincronizar(r); },
    preferencias: function () { return JSON.parse(JSON.stringify(pref)); }
  };
})();
