// Servidor que imita a nuvem antiga (Supabase): login (/auth/v1/token) e leitura (/rest/v1/...).
// Só com dados fictícios. Permite simular falhas: queda no meio, contagem errada, sessão expirada.
import http from 'node:http';

export function dadosFicticios({ placas = 30, chats = 1100, mensagens = 2300, atividades = 15, emp = 'emp-1' } = {}) {
  const d = { placas: [], chats: [], mensagens: [], atividades: [] };
  for (let i = 0; i < placas; i++) {
    const placa = 'TST' + String(1000 + i);
    d.placas.push({ empresa_id: emp, id: 'p' + String(i).padStart(4, '0'), doc: { placa, cliente: 'Cliente ' + i, etapa: 'recebida', cobrado: i * 100, jid: i === 0 ? '5511700000001@s.whatsapp.net' : '', historico: [{ ts: 1, de: '', para: 'recebida' }] }, atualizado_em: '2026-11-20T10:00:00.123456+00:00' });
  }
  for (let i = 0; i < chats; i++) d.chats.push({ empresa_id: emp, jid: i === 0 ? '5511700000001@s.whatsapp.net' : `55119${String(i).padStart(8, '0')}@s.whatsapp.net`, nome: i % 3 ? 'Nome ' + i : '', telefone: '+55119' + i, ultima_ts: 1700000000 + i, ultima_txt: 'oi ' + i, ultima_cliente_ts: 1700000000 + i, nao_lidas: i % 4, arquivada: i % 7 === 0 });
  for (let i = 0; i < mensagens; i++) {
    const c = d.chats[i % 50];
    // ids com aspas e vírgula de propósito: a paginação tem que aguentar.
    const id = i === 7 ? 'ID"com,aspas' : 'M' + String(i).padStart(6, '0');
    d.mensagens.push({ empresa_id: emp, jid: c.jid, id, de_mim: i % 2 === 0, ts: 1700000000 + i, texto: 'mensagem ' + i + (i === 3 ? ' ção 😀' : ''), midia_tipo: i % 10 === 0 ? 'imagem' : null, midia: i % 10 === 0 ? '{"key":{"id":"' + id + '"},"message":{}}' : null });
  }
  for (let i = 1; i <= atividades; i++) d.atividades.push({ id: i, empresa_id: emp, user_id: 'u-1', email: 'dono@exemplo.test', nome: 'Administrador', acao: 'placa_criada', alvo: 'TST' + i, detalhes: { cliente: 'x' }, criado_em: '2026-11-2' + (i % 9) + 'T10:00:00+00:00' });
  // Outra empresa: nunca pode aparecer na cópia.
  d.placas.push({ empresa_id: 'emp-OUTRA', id: 'zzz', doc: { placa: 'OUT0000' }, atualizado_em: '2026-01-01T00:00:00+00:00' });
  return d;
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const ORDEM = { placas: ['id'], chats: ['jid'], mensagens: ['jid', 'id'], atividades: ['id'] };

export function iniciarNuvem({ dados, emp = 'emp-1', uid = 'u-1', email = 'dono@exemplo.test', senha = 'senha-antiga', porta = 0 } = {}) {
  const estado = {
    falhas: {}, // { quedaEm: n (derruba a conexão no n-ésimo pedido de mensagens), contagemErrada: 'placas', refreshInvalido: true, expirarNoPedido: n, atividades404: true }
    pedidos: [], escritas: [], refreshValidos: new Set(['rt-inicial']), acessoValido: 'at-0', nToken: 0, pedidosMensagens: 0, nPedido: 0
  };
  function novoToken() {
    estado.nToken++;
    estado.acessoValido = 'at-' + estado.nToken;
    const rt = 'rt-' + estado.nToken;
    estado.refreshValidos.add(rt);
    return { access_token: estado.acessoValido, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: rt, user: { id: uid, email } };
  }
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    estado.pedidos.push(req.method + ' ' + url.pathname + url.search);
    estado.nPedido++;
    const responder = (cod, corpo, cab = {}) => { res.writeHead(cod, { 'Content-Type': 'application/json', ...cab }); res.end(JSON.stringify(corpo)); };
    let corpo = '';
    req.on('data', (p) => { corpo += p; });
    req.on('end', () => {
      if (req.headers.apikey !== 'chave-publica-teste') return responder(401, { message: 'sem apikey' });
      if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
        const b = JSON.parse(corpo || '{}'), tipo = url.searchParams.get('grant_type');
        if (tipo === 'refresh_token') {
          if (estado.falhas.refreshInvalido || !estado.refreshValidos.has(b.refresh_token)) return responder(400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token: Refresh Token Not Found' });
          estado.refreshValidos.delete(b.refresh_token); // rotação: o antigo deixa de valer
          return responder(200, novoToken());
        }
        if (tipo === 'password') {
          if (b.email !== email || b.password !== senha) return responder(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
          return responder(200, novoToken());
        }
        return responder(400, { error: 'unsupported' });
      }
      if (!url.pathname.startsWith('/rest/v1/')) return responder(404, {});
      if (req.method !== 'GET') { estado.escritas.push(req.method + ' ' + url.pathname); return responder(405, { message: 'só leitura' }); }
      if (req.headers.authorization !== 'Bearer ' + estado.acessoValido) return responder(401, { code: 'PGRST301', message: 'JWT expired' });
      if (estado.falhas.expirarNoPedido && estado.nPedido === estado.falhas.expirarNoPedido) { estado.acessoValido = 'expirado'; return responder(401, { code: 'PGRST301', message: 'JWT expired' }); }
      const tabela = url.pathname.slice('/rest/v1/'.length);
      if (tabela === 'membros') {
        const u = (url.searchParams.get('user_id') || '').replace(/^eq\./, '');
        return responder(200, u === uid ? [{ empresa_id: emp, user_id: uid, email, papel: 'dono', nome: 'Administrador' }] : []);
      }
      if (tabela === 'empresas') return responder(200, [{ id: emp, nome: 'Empresa Teste' }]);
      if (!ORDEM[tabela]) return responder(404, { code: 'PGRST205', message: 'tabela não existe' });
      if (tabela === 'atividades' && estado.falhas.atividades404) return responder(404, { code: 'PGRST205', message: 'tabela não existe' });
      if (tabela === 'mensagens') {
        estado.pedidosMensagens++;
        if (estado.falhas.quedaEm && estado.pedidosMensagens >= estado.falhas.quedaEm) { req.socket.destroy(); return; }
        if (estado.falhas.quedaUmaVez && estado.pedidosMensagens === estado.falhas.quedaUmaVez) { req.socket.destroy(); return; }
      }
      let linhas = dados[tabela].filter((r) => r.empresa_id === (url.searchParams.get('empresa_id') || '').replace(/^eq\./, ''));
      const gt = (campo) => { const v = url.searchParams.get(campo); return v && v.startsWith('gt.') ? v.slice(3) : null; };
      for (const campo of ['id', 'jid']) { const v = gt(campo); if (v !== null) linhas = linhas.filter((r) => (campo === 'id' && tabela === 'atividades' ? r.id > Number(v) : cmp(String(r[campo]), v) > 0)); }
      const ou = url.searchParams.get('or');
      if (ou) {
        const vals = [...ou.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
        if (!/^\(jid\.gt\.".*",and\(jid\.eq\.".*",id\.gt\.".*"\)\)$/.test(ou) || vals.length !== 3) return responder(400, { message: 'filtro or inesperado: ' + ou });
        linhas = linhas.filter((r) => cmp(r.jid, vals[0]) > 0 || (r.jid === vals[1] && cmp(r.id, vals[2]) > 0));
      }
      const chaves = ORDEM[tabela];
      linhas = [...linhas].sort((a, b) => { for (const k of chaves) { const c = tabela === 'atividades' ? a[k] - b[k] : cmp(String(a[k]), String(b[k])); if (c) return c; } return 0; });
      const total = linhas.length;
      const limite = Number(url.searchParams.get('limit')) || 1000;
      const pagina = linhas.slice(0, Math.min(limite, 1000));
      const cab = {};
      if ((req.headers.prefer || '').includes('count=exact')) {
        let n = total;
        if (estado.falhas.contagemErrada === tabela) n += 1;
        cab['Content-Range'] = pagina.length ? `0-${pagina.length - 1}/${n}` : `*/${n}`;
      }
      responder(200, pagina, cab);
    });
  });
  return new Promise((pronto) => srv.listen(porta, '127.0.0.1', () => pronto({ url: 'http://127.0.0.1:' + srv.address().port, estado, fechar: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }), sessaoInicial: () => ({ access_token: 'at-velho', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) - 100, refresh_token: 'rt-inicial', user: { id: uid, email } }) })));
}
