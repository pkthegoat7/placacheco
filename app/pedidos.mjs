// Pedidos do quadro (kanban) e revendas. Dinheiro em centavos inteiros.
// Excluir só marca excluido_em; toda mudança fica no registro de atividades.
import crypto from 'node:crypto';
import * as B from './banco.mjs';

export const COLUNAS = ['consulta', 'retirada', 'pagamento', 'concluido'];
const RESTRICOES = ['web', 'ws'];
// excluido_em é só do banco: não faz parte do pedido que a tela recebe.
const CAMPOS = B.COLUNAS_PEDIDO.filter((c) => c !== 'excluido_em').join(', ');
const MAXIMO = 1e12;

export class ErroPedido extends Error {}
const erro = (m) => { throw new ErroPedido(m); };
const agora = () => new Date().toISOString();

function texto(v, rotulo, max) {
  if (v === null || v === undefined) return '';
  if (typeof v !== 'string') erro(`Confira o campo ${rotulo}.`);
  const s = v.trim();
  if (s.length > max) erro(`O campo ${rotulo} está grande demais.`);
  return s;
}
function centavos(v, rotulo) {
  if (!Number.isInteger(v) || v < 0 || v > MAXIMO) erro(`Confira o valor de ${rotulo}.`);
  return v;
}
export function normalizarPlaca(v) {
  const p = typeof v === 'string' ? v.toUpperCase().replace(/[\s.\-–—]/g, '') : '';
  if (!p) erro('Digite a placa.');
  if (p.length > 10 || !/^[A-Z0-9]+$/.test(p)) erro('Confira a placa.');
  return p;
}
function colunaValida(v) { if (!COLUNAS.includes(v)) erro('Coluna inválida.'); return v; }

// Só os campos que vieram no corpo, já conferidos.
function conferir(corpo) {
  const c = {}, tem = (k) => corpo[k] !== undefined;
  if (tem('placa')) c.placa = normalizarPlaca(corpo.placa);
  if (tem('revenda')) c.revenda = texto(corpo.revenda, 'revenda', 120);
  if (tem('telefone')) c.telefone = texto(corpo.telefone, 'telefone', 40);
  if (tem('restricao')) { if (!RESTRICOES.includes(corpo.restricao)) erro('Tipo de restrição inválido.'); c.restricao = corpo.restricao; }
  if (tem('custo')) c.custo = centavos(corpo.custo, 'custo');
  if (tem('pago')) c.pago = centavos(corpo.pago, 'pago');
  if (tem('repasse')) c.repasse = corpo.repasse === null ? null : centavos(corpo.repasse, 'repasse');
  if (tem('coluna')) c.coluna = colunaValida(corpo.coluna);
  if (tem('jid')) { c.jid = texto(corpo.jid, 'conversa', 100); if (c.jid && !/@(s\.whatsapp\.net|lid|g\.us)$/.test(c.jid)) erro('Conversa inválida.'); }
  if (tem('obs')) c.obs = texto(corpo.obs, 'observação', 5000);
  return c;
}

function ler(db, id) {
  const r = typeof id === 'string' ? db.prepare(`SELECT ${CAMPOS} FROM pedidos WHERE id = ? AND excluido_em IS NULL`).get(id) : null;
  return r ? { ...r } : null;
}
function exigir(db, id) { return ler(db, id) || erro('Pedido não encontrado. Atualize a tela.'); }
function idsDaColuna(db, coluna, menos = '') {
  return db.prepare('SELECT id FROM pedidos WHERE coluna = ? AND excluido_em IS NULL AND id <> ? ORDER BY ordem, criado_em, id').all(coluna, menos).map((r) => r.id);
}
function numerar(db, ids) { const s = db.prepare('UPDATE pedidos SET ordem = ? WHERE id = ?'); ids.forEach((id, i) => s.run(i, id)); }

function guardarRevenda(db, nome, telefone) {
  if (!nome) return;
  db.prepare(`INSERT INTO revendas (chave, nome, telefone, atualizado_em) VALUES (?, ?, ?, ?)
    ON CONFLICT(chave) DO UPDATE SET nome = excluded.nome, telefone = CASE WHEN excluded.telefone <> '' THEN excluded.telefone ELSE revendas.telefone END, atualizado_em = excluded.atualizado_em`)
    .run(nome.toLocaleLowerCase('pt-BR'), nome, telefone || '', agora());
}

export function lista(db) {
  const pedidos = db.prepare(`SELECT ${CAMPOS} FROM pedidos WHERE excluido_em IS NULL
    ORDER BY CASE coluna WHEN 'consulta' THEN 0 WHEN 'retirada' THEN 1 WHEN 'pagamento' THEN 2 ELSE 3 END, ordem, criado_em, id`).all().map((r) => ({ ...r }));
  const totais = { faturado: 0, lucro: 0, repasse: 0, concluidos: 0 };
  for (const p of pedidos) {
    if (p.coluna !== 'concluido') continue;
    totais.faturado += p.pago;
    totais.lucro += p.pago - p.custo - (p.repasse || 0);
    totais.repasse += p.repasse || 0;
    totais.concluidos++;
  }
  return { pedidos, totais };
}

export function revendas(db) { return db.prepare('SELECT nome, telefone FROM revendas ORDER BY chave').all().map((r) => ({ ...r })); }

export function criar(db, corpo, quem) {
  const c = conferir(corpo);
  if (!c.placa) erro('Digite a placa.');
  return B.transacao(db, () => {
    const quando = agora(), coluna = c.coluna || 'consulta';
    const p = {
      id: crypto.randomUUID(), placa: c.placa, revenda: c.revenda || '', telefone: c.telefone || '', restricao: c.restricao || 'web',
      custo: c.custo ?? 0, pago: c.pago ?? 0, repasse: c.repasse ?? null, coluna, jid: c.jid || '', obs: c.obs || '',
      ordem: idsDaColuna(db, coluna).length, criado_em: quando, atualizado_em: quando, concluido_em: coluna === 'concluido' ? quando : null
    };
    const nomes = Object.keys(p);
    db.prepare(`INSERT INTO pedidos (${nomes.join(', ')}) VALUES (${nomes.map(() => '?').join(', ')})`).run(...Object.values(p));
    guardarRevenda(db, p.revenda, p.telefone);
    B.anotar(db, 'pedido_criado', p.placa, { revenda: p.revenda, coluna, pago: p.pago }, quem);
    return ler(db, p.id);
  });
}

function gravar(db, id, mudancas) {
  const nomes = Object.keys(mudancas);
  db.prepare(`UPDATE pedidos SET ${nomes.map((n) => n + ' = ?').join(', ')} WHERE id = ?`).run(...nomes.map((n) => mudancas[n]), id);
}
// Põe o pedido na posição pedida da coluna de destino e renumera as duas colunas.
function posicionar(db, antigo, coluna, indice) {
  const destino = idsDaColuna(db, coluna, antigo.id);
  destino.splice(Math.min(indice, destino.length), 0, antigo.id);
  const mudancas = { coluna };
  if (coluna !== antigo.coluna) mudancas.concluido_em = coluna === 'concluido' ? agora() : null;
  gravar(db, antigo.id, mudancas);
  numerar(db, destino);
  if (coluna !== antigo.coluna) numerar(db, idsDaColuna(db, antigo.coluna));
}

export function atualizar(db, corpo, quem) {
  const c = conferir(corpo);
  return B.transacao(db, () => {
    const antigo = exigir(db, corpo.id);
    const { coluna, ...campos } = c;
    const dif = {};
    for (const [k, v] of Object.entries(c)) if (antigo[k] !== v) dif[k] = { de: antigo[k], para: v };
    if (!Object.keys(dif).length) return antigo;
    gravar(db, antigo.id, { ...campos, atualizado_em: agora() });
    if (coluna && coluna !== antigo.coluna) posicionar(db, antigo, coluna, Number.MAX_SAFE_INTEGER);
    if (dif.revenda || dif.telefone) guardarRevenda(db, c.revenda ?? antigo.revenda, c.telefone ?? antigo.telefone);
    B.anotar(db, 'pedido_editado', c.placa || antigo.placa, dif, quem);
    return ler(db, antigo.id);
  });
}

export function mover(db, corpo, quem) {
  const coluna = colunaValida(corpo.coluna);
  if (!Number.isInteger(corpo.ordem) || corpo.ordem < 0) erro('Posição inválida.');
  return B.transacao(db, () => {
    const antigo = exigir(db, corpo.id);
    posicionar(db, antigo, coluna, corpo.ordem);
    gravar(db, antigo.id, { atualizado_em: agora() });
    if (coluna !== antigo.coluna) B.anotar(db, 'pedido_movido', antigo.placa, { de: antigo.coluna, para: coluna }, quem);
    return ler(db, antigo.id);
  });
}

export function excluir(db, corpo, quem) {
  return B.transacao(db, () => {
    const antigo = exigir(db, corpo.id);
    gravar(db, antigo.id, { excluido_em: agora(), atualizado_em: agora() });
    numerar(db, idsDaColuna(db, antigo.coluna));
    B.anotar(db, 'pedido_excluido', antigo.placa, { id: antigo.id, revenda: antigo.revenda, coluna: antigo.coluna, custo: antigo.custo, pago: antigo.pago, repasse: antigo.repasse }, quem);
    return true;
  });
}

/* Número brasileiro digitado de qualquer jeito -> formas possíveis com DDI 55, com e sem o nono dígito. */
export function numerosPossiveis(telefone) {
  let d = String(telefone || '').replace(/\D/g, '').replace(/^0+/, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return [];
  const ddd = d.slice(0, 2), resto = d.slice(2);
  if (!/^[1-9][1-9]$/.test(ddd)) return [];
  const formas = [resto];
  if (resto.length === 9 && resto.startsWith('9')) formas.push(resto.slice(1));
  else if (resto.length === 8 && /^[6-9]/.test(resto)) formas.push('9' + resto);
  return formas.map((r) => '55' + ddd + r);
}
