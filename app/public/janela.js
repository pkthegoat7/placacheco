/* Barra da janela: no programa a janela não tem moldura, então mover, minimizar, maximizar e fechar ficam aqui.
   No navegador comum (sem o programa) a barra fica escondida e nada muda. */
(function () {
  var T = window.__TAURI_INTERNALS__;
  if (!T || typeof T.invoke !== 'function') return;
  var barra = document.getElementById('janela-barra');
  if (!barra) return;
  var rotulo = (T.metadata && T.metadata.currentWindow && T.metadata.currentWindow.label) || 'main';
  function janela(acao) { return T.invoke('plugin:window|' + acao, { label: rotulo }); }

  document.documentElement.classList.add('com-janela');
  barra.hidden = false;

  barra.addEventListener('click', function (e) {
    var b = e.target.closest('[data-janela]');
    if (b) janela(b.getAttribute('data-janela')).catch(function () {});
  });
  // Segurar e arrastar a barra move a janela; dois cliques maximizam ou restauram.
  barra.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    janela(e.detail === 2 ? 'toggle_maximize' : 'start_dragging').catch(function () {});
  });
})();
