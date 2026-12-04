// Banco local do PlacaCheco (SQLite, só neste computador).
// Regras: registrar_mensagens, mover_chat, cadastrar_placas_auto, registrar_atividade e o registro automático
// das mudanças de placas. Toda escrita que mexe em mais de uma linha roda dentro de uma transação.
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export const ARQ_BANCO = 'placacheco.db';

export const SCHEMA = `
  CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS placas (id TEXT PRIMARY KEY, doc TEXT NOT NULL CHECK (json_valid(doc)), atualizado_em TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS placas_placa ON placas (json_extract(doc, '$.placa'));
  CREATE INDEX IF NOT EXISTS placas_jid ON placas (json_extract(doc, '$.jid'));
  CREATE TABLE IF NOT EXISTS chats (
    jid TEXT PRIMARY KEY, nome TEXT NOT NULL DEFAULT '', telefone TEXT NOT NULL DEFAULT '',
    ultima_ts INTEGER NOT NULL DEFAULT 0, ultima_txt TEXT NOT NULL DEFAULT '', ultima_cliente_ts INTEGER NOT NULL DEFAULT 0,
    nao_lidas INTEGER NOT NULL DEFAULT 0, arquivada INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS chats_ultima ON chats (ultima_ts DESC);
  CREATE TABLE IF NOT EXISTS mensagens (
    jid TEXT NOT NULL, id TEXT NOT NULL, de_mim INTEGER NOT NULL, ts INTEGER NOT NULL, texto TEXT NOT NULL,
    midia_tipo TEXT, midia TEXT, PRIMARY KEY (jid, id));
  CREATE INDEX IF NOT EXISTS mensagens_conversa ON mensagens (jid, ts);
  CREATE TABLE IF NOT EXISTS atividades (
    id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL DEFAULT '', nome TEXT NOT NULL DEFAULT '',
    acao TEXT NOT NULL, alvo TEXT NOT NULL DEFAULT '', detalhes TEXT NOT NULL DEFAULT '{}', criado_em TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS atividades_data ON atividades (criado_em DESC);
  CREATE TABLE IF NOT EXISTS lid_pn (lid TEXT PRIMARY KEY, pn TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS lid_pn_pn ON lid_pn (pn);
  CREATE TABLE IF NOT EXISTS contatos (jid TEXT PRIMARY KEY, nome TEXT NOT NULL, forte INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS fila (seq INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL, dados TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS fila_erros (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, origem TEXT NOT NULL DEFAULT '', seq_original INTEGER, empresa TEXT NOT NULL DEFAULT '',
    tipo TEXT NOT NULL, dados TEXT NOT NULL, erro TEXT NOT NULL, ts INTEGER NOT NULL, situacao TEXT NOT NULL DEFAULT 'pendente');
  -- Dinheiro sempre em centavos inteiros. Excluir só marca excluido_em: nada é apagado.
  CREATE TABLE IF NOT EXISTS pedidos (
    id TEXT PRIMARY KEY, placa TEXT NOT NULL CHECK (placa <> ''), revenda TEXT NOT NULL DEFAULT '', telefone TEXT NOT NULL DEFAULT '',
    restricao TEXT NOT NULL DEFAULT 'web' CHECK (restricao IN ('web', 'ws')),
    custo INTEGER NOT NULL DEFAULT 0 CHECK (typeof(custo) = 'integer'), pago INTEGER NOT NULL DEFAULT 0 CHECK (typeof(pago) = 'integer'),
    repasse INTEGER CHECK (repasse IS NULL OR typeof(repasse) = 'integer'),
    coluna TEXT NOT NULL DEFAULT 'consulta' CHECK (coluna IN ('consulta', 'retirada', 'pagamento', 'concluido')),
    jid TEXT NOT NULL DEFAULT '', obs TEXT NOT NULL DEFAULT '', ordem INTEGER NOT NULL DEFAULT 0,
    criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, concluido_em TEXT, excluido_em TEXT);
  CREATE INDEX IF NOT EXISTS pedidos_coluna ON pedidos (coluna, ordem);
  CREATE TABLE IF NOT EXISTS revendas (chave TEXT PRIMARY KEY, nome TEXT NOT NULL, telefone TEXT NOT NULL DEFAULT '', atualizado_em TEXT NOT NULL);
`;
// Colunas e tabelas novas entram só por acréscimo: o banco antigo continua inteiro e o programa antigo ainda o lê.
const COLUNAS_NOVAS = {
  chats: ['fixada INTEGER NOT NULL DEFAULT 0', 'silenciada_ate INTEGER NOT NULL DEFAULT 0', 'marcada_nao_lida INTEGER NOT NULL DEFAULT 0'],
  mensagens: ["autor TEXT NOT NULL DEFAULT ''", "autor_nome TEXT NOT NULL DEFAULT ''", 'status INTEGER', 'citada TEXT', 'extra TEXT', 'crua TEXT',
    'editada INTEGER NOT NULL DEFAULT 0', 'apagada INTEGER NOT NULL DEFAULT 0', 'oculta INTEGER NOT NULL DEFAULT 0', 'encaminhada INTEGER NOT NULL DEFAULT 0']
};
const ESQUEMA_REACOES = `CREATE TABLE IF NOT EXISTS reacoes (
  jid TEXT NOT NULL, id TEXT NOT NULL, autor TEXT NOT NULL DEFAULT '', emoji TEXT NOT NULL, ts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (jid, id, autor));`;
const nomeColuna = (def) => def.split(' ')[0];
function migrar(db) {
  transacao(db, () => {
    for (const [tabela, colunas] of Object.entries(COLUNAS_NOVAS)) {
      const tem = new Set(db.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name));
      for (const def of colunas) if (!tem.has(nomeColuna(def))) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${def}`);
    }
    db.exec(ESQUEMA_REACOES);
  });
}
const CAMPOS_CHAT = ['jid', 'nome', 'telefone', 'ultima_ts', 'ultima_txt', 'ultima_cliente_ts', 'nao_lidas', 'arquivada', 'fixada', 'silenciada_ate', 'marcada_nao_lida'];
const CAMPOS_MSG = ['jid', 'id', 'de_mim', 'ts', 'texto', 'midia_tipo', 'midia', ...COLUNAS_NOVAS.mensagens.map(nomeColuna)];
// Valor de uma coluna vinda de fora (arquivo de cópia ou lote da fila), com o padrão quando falta.
const PADRAO_MSG = { midia_tipo: null, midia: null, autor: '', autor_nome: '', status: null, citada: null, extra: null, crua: null, editada: 0, apagada: 0, oculta: 0, encaminhada: 0 };
function valoresMsg(m) {
  return CAMPOS_MSG.map((c) => {
    if (c === 'jid' || c === 'id') return m[c];
    if (c === 'de_mim') return m.de_mim ? 1 : 0;
    if (c === 'ts') return Math.trunc(Number(m.ts) || 0);
    if (c === 'texto') return String(m.texto ?? '');
    const v = m[c] ?? PADRAO_MSG[c];
    return typeof v === 'boolean' ? (v ? 1 : 0) : v;
  });
}
const inserirMsg = (db) => db.prepare(`INSERT OR IGNORE INTO mensagens (${CAMPOS_MSG.join(', ')}) VALUES (${CAMPOS_MSG.map(() => '?').join(', ')})`);
// Busca sem ligar para acentos e maiúsculas.
export const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const TABELAS_DADOS = ['placas', 'chats', 'mensagens', 'atividades', 'pedidos', 'revendas'];
export const COLUNAS_PEDIDO = ['id', 'placa', 'revenda', 'telefone', 'restricao', 'custo', 'pago', 'repasse', 'coluna', 'jid', 'obs', 'ordem', 'criado_em', 'atualizado_em', 'concluido_em', 'excluido_em'];

export function abrir(arquivo, opcoes = {}) {
  const db = new DatabaseSync(arquivo, opcoes);
  if (!opcoes.readOnly) {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;');
    db.exec(SCHEMA);
    migrar(db);
  }
  db.function('semacento', { deterministic: true }, semAcento);
  return db;
}

// Instalação nova: monta o banco num temporário e só dá o nome final quando está completo.
export function criarVazio(arquivo) {
  const tmp = arquivo + '.criando';
  for (const s of ['', '-wal', '-shm', '-journal']) fs.rmSync(tmp + s, { force: true });
  const db = abrir(tmp);
  try {
    gravarMeta(db, 'modo', 'local');
    gravarMeta(db, 'origem', 'nova');
    gravarMeta(db, 'criado_em', new Date().toISOString());
    db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;');
  } finally { db.close(); }
  if (fs.existsSync(arquivo)) throw new Error('já existe um banco; nada foi trocado');
  fs.renameSync(tmp, arquivo);
}

// Transação simples; dentro de outra transação vira um SAVEPOINT (desfaz só a parte de dentro).
let nSave = 0;
export function transacao(db, fn) {
  if (db.isTransaction) {
    const nome = 'sp' + (++nSave);
    db.exec('SAVEPOINT ' + nome);
    try { const r = fn(); db.exec('RELEASE ' + nome); return r; }
    catch (e) { db.exec('ROLLBACK TO ' + nome); db.exec('RELEASE ' + nome); throw e; }
  }
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
}

export function lerMeta(db, chave, padrao = null) { const r = db.prepare('SELECT valor FROM meta WHERE chave = ?').get(chave); return r ? r.valor : padrao; }
export function gravarMeta(db, chave, valor) {
  if (valor === null || valor === undefined) db.prepare('DELETE FROM meta WHERE chave = ?').run(chave);
  else db.prepare('INSERT INTO meta (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor').run(chave, String(valor));
}

// left(texto, n) do Postgres conta letras, não unidades UTF-16.
function esquerda(t, n) { const s = String(t ?? ''); return s.length <= n ? s : Array.from(s).slice(0, n).join(''); }
const agora = () => new Date().toISOString();

// Comparação de JSON como o jsonb faz: ordem das chaves não importa, 1 e 1.0 são iguais.
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
export function iguaisJson(a, b) { return canon(a) === canon(b); }

// diferenca_placa(a, b): o que mudou numa placa (ignora o histórico; anotação mostra só o texto novo).
export function diferencaPlaca(a, b) {
  a = a || {}; b = b || {};
  const dif = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === 'historico') continue;
    const va = Object.prototype.hasOwnProperty.call(a, k) ? a[k] : undefined, vb = Object.prototype.hasOwnProperty.call(b, k) ? b[k] : undefined;
    if (va === undefined && vb === undefined) continue;
    if (va !== undefined && vb !== undefined && iguaisJson(va, vb)) continue;
    if (k === 'notas') { const ult = Array.isArray(b.notas) && b.notas.length ? b.notas[b.notas.length - 1] : null; dif[k] = { nota: ult && typeof ult === 'object' && 'texto' in ult ? ult.texto : null }; }
    else dif[k] = { de: va === undefined ? null : va, para: vb === undefined ? null : vb };
  }
  return dif;
}

/* Registro de atividades (antes: anotar / registrar_atividade) */
export function anotar(db, acao, alvo = '', detalhes = {}, quem = { email: '', nome: 'Você' }) {
  let det = detalhes && typeof detalhes === 'object' ? detalhes : {};
  let txt = JSON.stringify(det);
  if (txt.length > 8000) txt = '{}';
  db.prepare('INSERT INTO atividades (email, nome, acao, alvo, detalhes, criado_em) VALUES (?, ?, ?, ?, ?, ?)')
    .run(quem.email || '', quem.nome || '', esquerda(acao, 60), esquerda(alvo || '', 200), txt, agora());
}

/* Placas */
const docDe = (r) => (r ? JSON.parse(r.doc) : null);
export function lerPlaca(db, id) { return docDe(db.prepare('SELECT doc FROM placas WHERE id = ?').get(id)); }
export function listaPlacas(db) { return db.prepare('SELECT id, doc FROM placas ORDER BY id').all().map((r) => ({ id: r.id, ...JSON.parse(r.doc) })); }

// Grava várias placas de uma vez (como um único comando no banco antigo) e anota igual aos gatilhos de lá:
// até 10 mudanças viram uma linha cada; mais de 10 viram uma linha só com a quantidade.
export function gravarPlacas(db, linhas, origem = '') {
  return transacao(db, () => {
    const novas = [], mudadas = [];
    const ler = db.prepare('SELECT doc FROM placas WHERE id = ?');
    const grava = db.prepare('INSERT INTO placas (id, doc, atualizado_em) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc, atualizado_em = excluded.atualizado_em');
    for (const l of linhas) {
      const antigo = docDe(ler.get(l.id));
      grava.run(l.id, JSON.stringify(l.doc), l.atualizado_em || agora());
      if (!antigo) novas.push(l);
      else { const dif = diferencaPlaca(antigo, l.doc); if (Object.keys(dif).length) mudadas.push({ placa: l.doc?.placa || l.id, dif }); }
    }
    if (novas.length > 10) anotar(db, 'placas_importadas', '', { quantidade: novas.length });
    else for (const r of novas) anotar(db, origem === 'whatsapp' ? 'placa_auto' : 'placa_criada', r.doc?.placa || r.id, { cliente: r.doc?.cliente ?? null, etapa: r.doc?.etapa ?? null, cobrado: r.doc?.cobrado ?? null });
    if (mudadas.length > 10) anotar(db, 'placas_atualizadas', '', { quantidade: mudadas.length });
    else for (const m of mudadas) anotar(db, 'placa_editada', m.placa, m.dif);
    return novas.length + mudadas.length;
  });
}
export function excluirPlaca(db, id) {
  return transacao(db, () => {
    const antigo = lerPlaca(db, id);
    if (!antigo) return false;
    db.prepare('DELETE FROM placas WHERE id = ?').run(id);
    anotar(db, 'placa_excluida', antigo.placa || id, { cliente: antigo.cliente ?? null, etapa: antigo.etapa ?? null, cobrado: antigo.cobrado ?? null });
    return true;
  });
}

// cadastrar_placas_auto: placa achada nas mensagens só entra se ainda não existe (pelo texto da placa) nem pelo id.
export function cadastrarPlacasAuto(db, p) {
  return transacao(db, () => {
    const existe = db.prepare("SELECT 1 FROM placas WHERE json_extract(doc, '$.placa') = ? LIMIT 1");
    const temId = db.prepare('SELECT 1 FROM placas WHERE id = ?');
    const entra = [];
    for (const x of Array.isArray(p) ? p : []) {
      if (!x || typeof x.id !== 'string' || !x.doc || typeof x.doc !== 'object') throw new Error('placa automática inválida');
      if (x.doc.placa != null && existe.get(String(x.doc.placa))) continue;
      if (temId.get(x.id) || entra.some((e) => e.id === x.id || (x.doc.placa != null && e.doc.placa === x.doc.placa))) continue;
      entra.push(x);
    }
    if (entra.length) gravarPlacas(db, entra.map((x) => ({ id: x.id, doc: x.doc })), 'whatsapp');
    return entra.map((x) => x.doc.placa ?? null);
  });
}

/* Conversas */
// registrar_mensagens: grava mensagens do WhatsApp sem duplicar e devolve só as que eram novas.
export function registrarMensagens(db, p) {
  p = p || {};
  return transacao(db, () => {
    const pegaChat = db.prepare('SELECT * FROM chats WHERE jid = ?');
    const insChat = db.prepare("INSERT OR IGNORE INTO chats (jid, nome, telefone) VALUES (?, ?, ?)");
    const setNomeTel = db.prepare('UPDATE chats SET nome = ?, telefone = ? WHERE jid = ?');
    const setNome = db.prepare('UPDATE chats SET nome = ? WHERE jid = ?');
    const novoNome = (c, atual) => (typeof c.nome === 'string' && c.nome !== '' && (c.forte === true || atual === '') ? c.nome : atual);
    const lista = (k) => (Array.isArray(p[k]) ? p[k].filter((x) => x && typeof x === 'object') : []);

    for (const c of lista('chats')) {
      if (typeof c.jid !== 'string') continue;
      insChat.run(c.jid, c.nome ?? '', c.telefone ?? '');
    }
    for (const c of lista('chats')) {
      const ch = typeof c.jid === 'string' && pegaChat.get(c.jid); if (!ch) continue;
      setNomeTel.run(novoNome(c, ch.nome), typeof c.telefone === 'string' && c.telefone !== '' ? c.telefone : ch.telefone, c.jid);
    }
    // Nomes da agenda: só atualizam conversas que já existem.
    for (const c of lista('nomes')) {
      const ch = typeof c.jid === 'string' && pegaChat.get(c.jid); if (!ch) continue;
      setNome.run(novoNome(c, ch.nome), c.jid);
    }

    const insMsg = inserirMsg(db);
    const novas = [], vistas = new Set();
    for (const m of lista('msgs')) {
      if (typeof m.jid !== 'string' || typeof m.id !== 'string' || m.texto == null || m.ts == null || !Number.isFinite(Number(m.ts))) throw new Error('mensagem inválida');
      const k = m.jid + '\u0000' + m.id;
      if (vistas.has(k)) continue; // a mesma mensagem duas vezes no mesmo lote conta uma vez só
      vistas.add(k);
      const r = insMsg.run(...valoresMsg(m));
      if (r.changes) novas.push(m);
      else if (m.status != null) mudarStatus(db, m.jid, m.id, m.status);
    }
    const porChat = new Map();
    for (const n of novas) {
      const ts = Math.trunc(Number(n.ts));
      const pc = porChat.get(n.jid) || { ts: -Infinity, txt: '', nl: 0, cli: 0 };
      if (ts > pc.ts) { pc.ts = ts; pc.txt = esquerda(n.texto, 120); }
      if (!n.de_mim && n.notificar) pc.nl++;
      if (!n.de_mim && ts > pc.cli) pc.cli = ts;
      porChat.set(n.jid, pc);
    }
    const atualiza = db.prepare('UPDATE chats SET ultima_ts = ?, ultima_txt = ?, nao_lidas = ?, arquivada = ?, ultima_cliente_ts = ? WHERE jid = ?');
    for (const [jid, pc] of porChat) {
      const ch = pegaChat.get(jid); if (!ch) continue;
      atualiza.run(Math.max(ch.ultima_ts, pc.ts), pc.ts >= ch.ultima_ts ? pc.txt : ch.ultima_txt, ch.nao_lidas + pc.nl, pc.nl > 0 ? 0 : ch.arquivada, Math.max(ch.ultima_cliente_ts, pc.cli), jid);
    }
    // Mídia que chegou depois da mensagem.
    const midia = db.prepare('UPDATE mensagens SET midia_tipo = ?, midia = ? WHERE jid = ? AND id = ? AND midia IS NULL');
    for (const m of lista('msgs')) if (m.midia != null && typeof m.jid === 'string' && typeof m.id === 'string') midia.run(m.midia_tipo ?? null, m.midia, m.jid, m.id);
    // Conversas só com histórico (sem mensagens) também guardam a data.
    const data = db.prepare('UPDATE chats SET ultima_ts = ? WHERE jid = ? AND ? > ultima_ts');
    for (const t of lista('datas')) if (typeof t.jid === 'string' && t.ts != null) { const ts = Math.trunc(Number(t.ts)); data.run(ts, t.jid, ts); }

    return novas.map((n) => ({ jid: n.jid, id: n.id, de_mim: !!n.de_mim, ts: Math.trunc(Number(n.ts)), texto: n.texto, autor: n.autor || '', autor_nome: n.autor_nome || '', notificar: n.notificar ?? null }));
  });
}

// mover_chat: o WhatsApp passou a identificar a pessoa por outro código; junta as duas conversas.
export function moverChat(db, de, para, telefone) {
  return transacao(db, () => {
    const velho = db.prepare('SELECT * FROM chats WHERE jid = ?').get(de);
    db.prepare(`INSERT INTO chats (jid, telefone) VALUES (?, ?) ON CONFLICT(jid) DO UPDATE SET
      telefone = CASE WHEN excluded.telefone <> '' THEN excluded.telefone ELSE chats.telefone END`).run(para, telefone ?? '');
    if (velho && de !== para) {
      const resto = CAMPOS_MSG.slice(1).join(', ');
      db.prepare(`INSERT OR IGNORE INTO mensagens (jid, ${resto}) SELECT ?, ${resto} FROM mensagens WHERE jid = ?`).run(para, de);
      db.prepare('DELETE FROM mensagens WHERE jid = ?').run(de);
      db.prepare('UPDATE OR IGNORE reacoes SET jid = ? WHERE jid = ?').run(para, de);
      db.prepare('DELETE FROM reacoes WHERE jid = ?').run(de);
      db.prepare('UPDATE chats SET fixada = MAX(fixada, ?), marcada_nao_lida = MAX(marcada_nao_lida, ?), silenciada_ate = CASE WHEN silenciada_ate = 0 THEN ? ELSE silenciada_ate END WHERE jid = ?')
        .run(velho.fixada, velho.marcada_nao_lida, velho.silenciada_ate, para);
      db.prepare(`UPDATE chats SET
          nome = CASE WHEN nome = '' THEN ? ELSE nome END,
          nao_lidas = nao_lidas + ?,
          arquivada = CASE WHEN arquivada <> 0 OR ? <> 0 THEN 1 ELSE 0 END,
          ultima_txt = CASE WHEN ? > ultima_ts THEN ? ELSE ultima_txt END,
          ultima_ts = MAX(ultima_ts, ?),
          ultima_cliente_ts = MAX(ultima_cliente_ts, ?)
        WHERE jid = ?`).run(velho.nome, velho.nao_lidas, velho.arquivada, velho.ultima_ts, velho.ultima_txt, velho.ultima_ts, velho.ultima_cliente_ts, para);
      db.prepare('DELETE FROM chats WHERE jid = ?').run(de);
    }
    const ligadas = db.prepare("SELECT id, doc FROM placas WHERE json_extract(doc, '$.jid') = ?").all(de);
    if (ligadas.length && de !== para) gravarPlacas(db, ligadas.map((r) => ({ id: r.id, doc: { ...JSON.parse(r.doc), jid: para } })));
    if (de !== para) db.prepare('UPDATE pedidos SET jid = ? WHERE jid = ?').run(para, de);
  });
}

// O resumo da conversa acompanha a última mensagem visível (depois de editar ou apagar).
function refazerResumo(db, jid) {
  const u = db.prepare('SELECT texto FROM mensagens WHERE jid = ? AND oculta = 0 ORDER BY ts DESC, rowid DESC LIMIT 1').get(jid);
  db.prepare('UPDATE chats SET ultima_txt = ? WHERE jid = ?').run(u ? esquerda(u.texto, 120) : '', jid);
}
// Edição ou "apagar para todos". Quem não é o autor não altera a mensagem dos outros.
export function editarMensagem(db, jid, id, texto, { apagada = false, deMim, autor = '' } = {}) {
  const m = db.prepare('SELECT de_mim, autor, midia_tipo, apagada FROM mensagens WHERE jid = ? AND id = ?').get(jid, id);
  if (!m || m.apagada) return false;
  if (deMim !== undefined && !!m.de_mim !== !!deMim) return false;
  if (!apagada && autor && m.autor && m.autor !== autor) return false;
  let novo = String(texto);
  const prefixo = { imagem: '[Foto]', video: '[Vídeo]', documento: '[Documento]' }[m.midia_tipo];
  if (!apagada && prefixo && !novo.startsWith(prefixo)) novo = (prefixo + ' ' + novo).trim();
  db.prepare('UPDATE mensagens SET texto = ?, editada = CASE WHEN ? THEN editada ELSE 1 END, apagada = ? WHERE jid = ? AND id = ?').run(novo, apagada ? 1 : 0, apagada ? 1 : 0, jid, id);
  if (apagada) db.prepare('DELETE FROM reacoes WHERE jid = ? AND id = ?').run(jid, id);
  refazerResumo(db, jid);
  return true;
}
// "Apagar para mim": some da tela, mas continua guardada no banco e nas cópias.
export function ocultarMensagem(db, jid, id) {
  const r = db.prepare('UPDATE mensagens SET oculta = 1 WHERE jid = ? AND id = ?').run(jid, id);
  if (r.changes) refazerResumo(db, jid);
  return !!r.changes;
}
// O status só avança (enviada, entregue, lida); "falhou" (0) só vale enquanto não saiu.
export function mudarStatus(db, jid, id, status) {
  const n = Math.trunc(Number(status));
  if (!Number.isInteger(n) || n < 0 || n > 5) return false;
  return !!db.prepare('UPDATE mensagens SET status = ? WHERE jid = ? AND id = ? AND de_mim = 1 AND (status IS NULL OR status < ? OR (? = 0 AND status <= 1))').run(n, jid, id, n, n).changes;
}
export function reagir(db, { jid, id, autor = '', emoji = '', ts = 0 }) {
  if (!emoji) db.prepare('DELETE FROM reacoes WHERE jid = ? AND id = ? AND autor = ?').run(jid, id, autor);
  else db.prepare('INSERT INTO reacoes (jid, id, autor, emoji, ts) VALUES (?, ?, ?, ?, ?) ON CONFLICT(jid, id, autor) DO UPDATE SET emoji = excluded.emoji, ts = excluded.ts').run(jid, id, autor, String(emoji).slice(0, 16), Math.trunc(ts) || 0);
}
// Fixada, silenciada, arquivada, não lida (feitas aqui ou no celular). Só muda o que veio.
export function mudarChat(db, jid, d) {
  for (const k of ['fixada', 'silenciada_ate', 'arquivada', 'marcada_nao_lida', 'nao_lidas']) {
    if (d[k] === undefined || d[k] === null) continue;
    db.prepare(`UPDATE chats SET ${k} = ? WHERE jid = ?`).run(Math.trunc(Number(d[k])) || 0, jid);
  }
}

export function listaChats(db) {
  const ultima = db.prepare('SELECT id, de_mim, status, midia_tipo, autor, autor_nome FROM mensagens WHERE jid = ? AND oculta = 0 ORDER BY ts DESC, rowid DESC LIMIT 1');
  return db.prepare(`SELECT ${CAMPOS_CHAT.join(', ')} FROM chats WHERE ultima_ts > 0 ORDER BY fixada > 0 DESC, ultima_ts DESC LIMIT 2000`).all()
    .map((c) => ({ ...c, arquivada: !!c.arquivada, marcada_nao_lida: !!c.marcada_nao_lida, ultima: ultima.get(c.jid) || null }));
}
export function listaMensagens(db, jid) {
  return db.prepare(`SELECT id, de_mim, ts, texto, midia_tipo, autor, autor_nome, status, citada, extra, editada, apagada, encaminhada
    FROM mensagens WHERE jid = ? AND oculta = 0 ORDER BY ts DESC LIMIT 2000`).all(jid).reverse();
}
export function reacoesDe(db, jid) { return db.prepare('SELECT id, autor, emoji FROM reacoes WHERE jid = ? ORDER BY ts, rowid').all(jid); }
export function buscar(db, q, { jid = '', antes = 0 } = {}) {
  const onde = ['m.oculta = 0', 'm.apagada = 0', 'instr(semacento(m.texto), ?) > 0'], args = [semAcento(q)];
  if (jid) { onde.push('m.jid = ?'); args.push(jid); }
  if (antes > 0) { onde.push('m.ts < ?'); args.push(antes); }
  return db.prepare(`SELECT m.jid, COALESCE(NULLIF(c.nome, ''), c.telefone, '') AS nome, m.id, m.de_mim, m.ts, m.texto
    FROM mensagens m LEFT JOIN chats c ON c.jid = m.jid WHERE ${onde.join(' AND ')} ORDER BY m.ts DESC LIMIT 100`).all(...args).map((r) => ({ ...r }));
}

export function contagens(db) {
  const o = {};
  for (const t of TABELAS_DADOS) o[t] = db.prepare(`SELECT COUNT(*) AS n FROM ${t}${t === 'pedidos' ? ' WHERE excluido_em IS NULL' : ''}`).get().n;
  return o;
}

// Exporta no formato .json de backup (o mesmo do CRM Placas, com pedidos e revendas a mais).
export function exportar(db, empresa) {
  return {
    formato: 'crm-placas-backup', versao: 1, empresa: empresa || '', exportado_em: agora(),
    placas: db.prepare('SELECT id, doc, atualizado_em FROM placas ORDER BY id').all().map((r) => ({ id: r.id, doc: JSON.parse(r.doc), atualizado_em: r.atualizado_em })),
    chats: db.prepare(`SELECT ${CAMPOS_CHAT.join(', ')} FROM chats ORDER BY jid`).all().map((c) => ({ ...c, arquivada: !!c.arquivada })),
    mensagens: db.prepare(`SELECT ${CAMPOS_MSG.join(', ')} FROM mensagens ORDER BY jid, id`).all().map((m) => ({ ...m, de_mim: !!m.de_mim })),
    reacoes: db.prepare('SELECT jid, id, autor, emoji, ts FROM reacoes ORDER BY jid, id, autor').all().map((r) => ({ ...r })),
    ...exportarPedidos(db)
  };
}
// Todos os pedidos (inclusive os excluídos) e revendas, como vão para as cópias.
export function exportarPedidos(db) {
  return {
    pedidos: db.prepare(`SELECT ${COLUNAS_PEDIDO.join(', ')} FROM pedidos ORDER BY id`).all().map((r) => ({ ...r })),
    revendas: db.prepare('SELECT chave, nome, telefone, atualizado_em FROM revendas ORDER BY chave').all().map((r) => ({ ...r }))
  };
}

// Grava pedidos e revendas vindos de uma cópia: o pedido volta como estava nela; os outros ficam.
export function juntarPedidos(db, pedidos = [], revendas = []) {
  return transacao(db, () => {
    const ins = db.prepare(`INSERT INTO pedidos (${COLUNAS_PEDIDO.join(', ')}) VALUES (${COLUNAS_PEDIDO.map(() => '?').join(', ')})
      ON CONFLICT(id) DO UPDATE SET ${COLUNAS_PEDIDO.slice(1).map((c) => c + ' = excluded.' + c).join(', ')}`);
    for (const p of pedidos) {
      if (!p || typeof p.id !== 'string' || typeof p.placa !== 'string') throw new Error('pedido inválido no arquivo');
      const padrao = { revenda: '', telefone: '', restricao: 'web', custo: 0, pago: 0, repasse: null, coluna: 'consulta', jid: '', obs: '', ordem: 0, criado_em: agora(), atualizado_em: agora(), concluido_em: null, excluido_em: null };
      ins.run(...COLUNAS_PEDIDO.map((c) => (p[c] === undefined ? padrao[c] : p[c])));
    }
    const rev = db.prepare('INSERT OR IGNORE INTO revendas (chave, nome, telefone, atualizado_em) VALUES (?, ?, ?, ?)');
    for (const r of revendas) {
      if (!r || typeof r.chave !== 'string' || typeof r.nome !== 'string') throw new Error('revenda inválida no arquivo');
      rev.run(r.chave, r.nome, r.telefone ?? '', r.atualizado_em ?? agora());
    }
    // Renumera cada coluna: a ordem dentro dela é sempre 0, 1, 2...
    const ordem = db.prepare('UPDATE pedidos SET ordem = ? WHERE id = ?'), n = {};
    for (const r of db.prepare('SELECT id, coluna FROM pedidos WHERE excluido_em IS NULL ORDER BY coluna, ordem, criado_em, id').all()) {
      n[r.coluna] = n[r.coluna] ?? 0;
      ordem.run(n[r.coluna]++, r.id);
    }
  });
}

// Junta um arquivo de backup (.json) com o que já existe. Nada é apagado:
// placas e pedidos do arquivo voltam como estavam nele; conversas e mensagens que já existem ficam como estão.
export function juntarBackup(db, b) {
  return transacao(db, () => {
    const placas = (b.placas || []).map((r) => {
      if (!r || typeof r.id !== 'string' || !r.doc || typeof r.doc !== 'object') throw new Error('placa inválida no arquivo');
      return { id: r.id, doc: r.doc, atualizado_em: r.atualizado_em || agora() };
    });
    for (let i = 0; i < placas.length; i += 500) gravarPlacas(db, placas.slice(i, i + 500));
    const insC = db.prepare(`INSERT OR IGNORE INTO chats (${CAMPOS_CHAT.join(', ')}) VALUES (${CAMPOS_CHAT.map(() => '?').join(', ')})`);
    for (const c of b.chats || []) {
      if (!c || typeof c.jid !== 'string') throw new Error('conversa inválida no arquivo');
      insC.run(c.jid, c.nome ?? '', c.telefone ?? '', Number(c.ultima_ts) || 0, c.ultima_txt ?? '', Number(c.ultima_cliente_ts) || 0, Number(c.nao_lidas) || 0, c.arquivada ? 1 : 0,
        Number(c.fixada) || 0, Number(c.silenciada_ate) || 0, c.marcada_nao_lida ? 1 : 0);
    }
    const insM = inserirMsg(db);
    for (const m of b.mensagens || []) {
      if (!m || typeof m.jid !== 'string' || typeof m.id !== 'string') throw new Error('mensagem inválida no arquivo');
      insM.run(...valoresMsg(m));
    }
    const insR = db.prepare('INSERT OR IGNORE INTO reacoes (jid, id, autor, emoji, ts) VALUES (?, ?, ?, ?, ?)');
    for (const r of b.reacoes || []) {
      if (!r || typeof r.jid !== 'string' || typeof r.id !== 'string' || typeof r.emoji !== 'string') throw new Error('reação inválida no arquivo');
      insR.run(r.jid, r.id, r.autor ?? '', r.emoji, Number(r.ts) || 0);
    }
    juntarPedidos(db, b.pedidos || [], b.revendas || []);
  });
}

/* Itens da fila (os mesmos tipos que antes subiam para a nuvem). Devolve o que a tela precisa saber. */
export function aplicarItem(db, tipo, d, extras = {}) {
  if (tipo === 'reg') return { novas: registrarMensagens(db, d) };
  if (tipo === 'log') { anotar(db, d.acao, d.alvo || '', d.detalhes || {}, extras.quem); return {}; }
  if (tipo === 'mover') { moverChat(db, d.de, d.para, d.telefone || ''); return {}; }
  if (tipo === 'editar') { editarMensagem(db, d.jid, d.id, d.texto, d); return {}; }
  if (tipo === 'ocultar') { ocultarMensagem(db, d.jid, d.id); return {}; }
  if (tipo === 'status') return { mudou: mudarStatus(db, d.jid, d.id, d.status) };
  if (tipo === 'reacao') { reagir(db, d); return {}; }
  if (tipo === 'chat') { mudarChat(db, d.jid, d); return {}; }
  if (tipo === 'placas') return { feitas: cadastrarPlacasAuto(db, d.docs) };
  if (tipo === 'consulta') { for (const id of d.ids || []) marcarConsulta(db, id, d); return {}; }
  throw new Error('tipo de item desconhecido: ' + tipo);
}

// Guarda cada mudança de etapa, para a ficha da placa mostrar o caminho percorrido.
export function comHistorico(antigo, novo) {
  delete novo.id;
  const hist = Array.isArray(antigo?.historico) ? antigo.historico : (Array.isArray(novo.historico) ? novo.historico : []);
  if (!antigo) novo.historico = hist.length ? hist : [{ ts: Date.now(), de: '', para: novo.etapa || 'recebida' }];
  else if (novo.etapa && novo.etapa !== antigo.etapa) novo.historico = [...hist, { ts: Date.now(), de: antigo.etapa || '', para: novo.etapa }].slice(-200);
  else novo.historico = hist;
  return novo;
}
// Marca uma placa como "em consulta" depois do envio. O mesmo envio (ts) nunca entra duas vezes no histórico.
export function marcarConsulta(db, id, m) {
  return transacao(db, () => {
    const antigo = lerPlaca(db, id);
    if (!antigo) return null;
    const hist = Array.isArray(antigo.historico) ? antigo.historico : [];
    if (hist.some((h) => h.envio && h.ts === m.ts)) return antigo.placa || id;
    const novo = comHistorico(antigo, { ...antigo, etapa: 'consulta', dataConsulta: m.hoje });
    const envio = { ts: m.ts, de: antigo.etapa || '', para: 'consulta', envio: m.nome };
    novo.historico = antigo.etapa !== 'consulta' ? [...novo.historico.slice(0, -1), envio] : [...novo.historico, envio].slice(-200);
    gravarPlacas(db, [{ id, doc: novo }]);
    return antigo.placa || id;
  });
}

// Confere o arquivo do banco inteiro. Devolve '' se está tudo certo ou a descrição do problema.
export function conferir(db) {
  const r = db.prepare('PRAGMA integrity_check').all().map((x) => Object.values(x)[0]);
  if (r.length !== 1 || r[0] !== 'ok') return 'integridade: ' + r.slice(0, 5).join('; ');
  for (const t of ['meta', ...TABELAS_DADOS, 'lid_pn', 'contatos', 'fila', 'fila_erros']) {
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)) return 'falta a tabela ' + t;
  }
  const ruim = db.prepare('SELECT COUNT(*) AS n FROM placas WHERE NOT json_valid(doc)').get().n;
  if (ruim) return ruim + ' placas com dados ilegíveis';
  const ruins = db.prepare(`SELECT COUNT(*) AS n FROM pedidos WHERE placa = '' OR coluna NOT IN ('consulta', 'retirada', 'pagamento', 'concluido')
    OR typeof(custo) <> 'integer' OR typeof(pago) <> 'integer' OR typeof(repasse) NOT IN ('integer', 'null')`).get().n;
  if (ruins) return ruins + ' pedidos com dados ilegíveis';
  return '';
}
