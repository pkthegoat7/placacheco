// Migração única: traz tudo o que estava na nuvem (Supabase) para o banco deste computador.
// Ordem: 1) cópia de segurança dos arquivos locais; 2) baixa tudo, em páginas, para um banco temporário;
// 3) confere contagens e integridade de cada tabela; 4) aplica o que ainda estava na fila deste PC;
// 5) só então troca o banco temporário pelo definitivo (um rename: ou fica tudo, ou nada muda).
// Qualquer falha deixa tudo como estava. Só lê da nuvem: nada lá é alterado ou apagado.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import * as B from './banco.mjs';

export const ARQ_BANCO = 'crm-placas.db';
const TEMP = ARQ_BANCO + '.migrando';
const CHAVE_SESSAO = 'crm-placas';

export class ErroMigracao extends Error {
  constructor(tipo, mensagem, detalhe) { super(mensagem); this.tipo = tipo; this.detalhe = detalhe; }
}
// tipo: 'rede' (sem internet / nuvem fora do ar), 'sessao' (precisa de e-mail e senha), 'contagem', 'integridade', 'local', 'conta'

/* Sinais de que este PC já usava o CRM com a nuvem (para nunca começar vazio em silêncio) */
export function sinaisDeDados(DATA) {
  const s = [];
  const sess = lerSessaoSalva(DATA);
  if (sess) s.push('sessao');
  const contar = (arq, sql) => { try { const b = new DatabaseSync(arq, { readOnly: true }); try { return b.prepare(sql).get().n; } finally { b.close(); } } catch { return 0; } };
  const local = path.join(DATA, 'local.db');
  if (fs.existsSync(local) && contar(local, 'SELECT (SELECT COUNT(*) FROM fila) + (SELECT COUNT(*) FROM lid_pn) + (SELECT COUNT(*) FROM contatos) AS n')) s.push('local.db');
  if (fs.existsSync(local) && contar(local, 'SELECT COUNT(*) AS n FROM fila_erros')) s.push('fila_erros');
  if (backupsJson(DATA).length) s.push('backups');
  const antigo = path.join(DATA, 'crm.db');
  if (fs.existsSync(antigo) && contar(antigo, 'SELECT (SELECT COUNT(*) FROM placas) + (SELECT COUNT(*) FROM chats) AS n')) s.push('crm.db');
  if (fs.existsSync(path.join(DATA, 'auth', 'creds.json'))) s.push('whatsapp');
  return s;
}
export function backupsJson(DATA) {
  const pasta = path.join(DATA, 'backups');
  try {
    return fs.readdirSync(pasta).filter((n) => /\.json(\.gz)?$/i.test(n)).map((n) => {
      const st = fs.statSync(path.join(pasta, n));
      return { nome: n, arquivo: path.join(pasta, n), ts: st.mtimeMs, tamanho: st.size };
    }).filter((x) => x.tamanho > 200).sort((a, b) => b.ts - a.ts);
  } catch { return []; }
}

/* Sessão da nuvem já salva neste PC (a mesma que a versão antiga usava) */
export function lerSessaoSalva(DATA) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(DATA, 'sessao.json'), 'utf8'))[CHAVE_SESSAO];
    const o = typeof s === 'string' ? JSON.parse(s) : s;
    return o && o.refresh_token ? o : null;
  } catch { return null; }
}
function salvarSessao(DATA, sessao) {
  const arq = path.join(DATA, 'sessao.json');
  let tudo = {};
  try { tudo = JSON.parse(fs.readFileSync(arq, 'utf8')) || {}; } catch {}
  tudo[CHAVE_SESSAO] = JSON.stringify(sessao);
  const tmp = arq + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(tudo));
  fs.renameSync(tmp, arq);
}

/* Conversa com a nuvem: só pedidos de leitura (e o login) */
function cliente(config, DATA, aviso) {
  const url = String(config.supabaseUrl || '').replace(/\/+$/, ''), chave = config.supabaseKey;
  if (!url || !chave) throw new ErroMigracao('conta', 'Este CRM não tem o endereço da nuvem antiga configurado.');
  let sessao = null;

  async function pedir(caminho, opcoes = {}, tentativas = 3) {
    for (let i = 1; ; i++) {
      try {
        return await fetch(url + caminho, { ...opcoes, signal: AbortSignal.timeout(60000) });
      } catch (e) {
        if (i >= tentativas) throw new ErroMigracao('rede', 'Não consegui falar com a nuvem antiga. Confira a internet e tente de novo.', e?.cause?.code || e?.message);
        await new Promise((r) => setTimeout(r, 1500 * i));
      }
    }
  }
  async function token(corpo, tipo) {
    const r = await pedir('/auth/v1/token?grant_type=' + tipo, { method: 'POST', headers: { apikey: chave, Authorization: 'Bearer ' + chave, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.access_token && j.refresh_token) {
      const s = { ...j, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (Number(j.expires_in) || 3600) };
      salvarSessao(DATA, s); // o código novo de renovação substitui o antigo (o antigo deixa de valer)
      return s;
    }
    const msg = String(j.error_description || j.msg || j.message || j.error || '');
    if (r.status >= 500 || r.status === 429) throw new ErroMigracao('rede', 'A nuvem antiga não respondeu direito agora. Tente de novo em alguns minutos.', r.status + ' ' + msg);
    if (tipo === 'password') throw new ErroMigracao('sessao', /confirm/i.test(msg) ? 'Este e-mail não foi confirmado na nuvem antiga.' : /banned/i.test(msg) ? 'Este login foi bloqueado na nuvem antiga.' : 'E-mail ou senha incorretos. Use o mesmo e-mail e senha que você usava para entrar no CRM.', r.status + ' ' + msg);
    throw new ErroMigracao('sessao', 'O acesso salvo neste computador expirou.', r.status + ' ' + msg);
  }
  return {
    async entrarComSessaoSalva() {
      const s = lerSessaoSalva(DATA);
      if (!s) throw new ErroMigracao('sessao', 'Não há acesso salvo neste computador.');
      sessao = s;
      if (!s.access_token || !s.expires_at || s.expires_at * 1000 < Date.now() + 120000) sessao = await token({ refresh_token: s.refresh_token }, 'refresh_token');
      aviso?.('Acesso conferido.');
    },
    async entrarComSenha(email, senha) {
      sessao = await token({ email: String(email || '').trim().toLowerCase(), password: String(senha || '') }, 'password');
    },
    usuario() { return sessao?.user || {}; },
    // GET na API de dados. Se o acesso vencer no meio, renova uma vez e repete.
    async ler(caminho, extra = {}) {
      for (let i = 0; i < 2; i++) {
        const r = await pedir('/rest/v1/' + caminho, { headers: { apikey: chave, Authorization: 'Bearer ' + sessao.access_token, Accept: 'application/json', ...extra } });
        if (r.status === 401 && i === 0) { sessao = await token({ refresh_token: sessao.refresh_token }, 'refresh_token'); continue; }
        const txt = await r.text();
        if (!r.ok) {
          let j = {}; try { j = JSON.parse(txt); } catch {}
          const e = new ErroMigracao(r.status >= 500 || r.status === 429 ? 'rede' : r.status === 401 || r.status === 403 ? 'sessao' : 'nuvem', 'A nuvem antiga recusou a leitura dos dados (' + r.status + ').', (j.code || '') + ' ' + (j.message || txt.slice(0, 200)));
          e.status = r.status; e.codigo = j.code;
          throw e;
        }
        return { dados: txt ? JSON.parse(txt) : null, faixa: r.headers.get('content-range') || '' };
      }
    }
  };
}

const q = (v) => '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
const TAB = {
  placas: { ordem: 'id.asc', depois: (u) => 'id=gt.' + encodeURIComponent(u.id), cont: 'id' },
  chats: { ordem: 'jid.asc', depois: (u) => 'jid=gt.' + encodeURIComponent(u.jid), cont: 'jid' },
  mensagens: { ordem: 'jid.asc,id.asc', depois: (u) => 'or=' + encodeURIComponent(`(jid.gt.${q(u.jid)},and(jid.eq.${q(u.jid)},id.gt.${q(u.id)}))`), cont: 'id' },
  atividades: { ordem: 'id.asc', depois: (u) => 'id=gt.' + encodeURIComponent(u.id), cont: 'id' }
};
async function contar(nv, tabela, emp) {
  const { faixa } = await nv.ler(`${tabela}?select=${TAB[tabela].cont}&empresa_id=eq.${encodeURIComponent(emp)}&limit=1`, { Prefer: 'count=exact' });
  const m = /\/(\d+)$/.exec(faixa);
  if (!m) throw new ErroMigracao('nuvem', 'A nuvem antiga não informou quantos registros existem em ' + tabela + '.');
  return Number(m[1]);
}
async function baixarTabela(nv, tabela, emp, porPagina, aoReceber) {
  let ultimo = null, total = 0;
  for (;;) {
    const filtro = ultimo ? '&' + TAB[tabela].depois(ultimo) : '';
    const { dados } = await nv.ler(`${tabela}?select=*&empresa_id=eq.${encodeURIComponent(emp)}&order=${TAB[tabela].ordem}&limit=${porPagina}${filtro}`);
    if (!Array.isArray(dados)) throw new ErroMigracao('nuvem', 'Resposta inesperada da nuvem antiga em ' + tabela + '.');
    if (!dados.length) return total;
    aoReceber(dados);
    total += dados.length;
    ultimo = dados[dados.length - 1];
    if (dados.length < porPagina) return total;
  }
}

/* Impressão digital de cada linha: confere que o banco guardou exatamente o que veio */
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const DIGITAL = {
  placas: (r) => sha([r.id, B_canon(typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc), r.atualizado_em ?? ''].join('\u0001')),
  chats: (r) => sha([r.jid, r.nome ?? '', r.telefone ?? '', Number(r.ultima_ts) || 0, r.ultima_txt ?? '', Number(r.ultima_cliente_ts) || 0, Number(r.nao_lidas) || 0, r.arquivada ? 1 : 0].join('\u0001')),
  mensagens: (r) => sha([r.jid, r.id, r.de_mim ? 1 : 0, Number(r.ts), r.texto ?? '', r.midia_tipo ?? '\u0000', r.midia ?? '\u0000'].join('\u0001')),
  atividades: (r) => sha([String(r.id), r.email ?? '', r.nome ?? '', r.acao ?? '', r.alvo ?? '', B_canon(typeof r.detalhes === 'string' ? JSON.parse(r.detalhes) : (r.detalhes ?? {})), r.criado_em ?? ''].join('\u0001'))
};
function B_canon(v) {
  if (Array.isArray(v)) return '[' + v.map(B_canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + B_canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
function digitalDoConjunto(lista) { return sha(lista.sort().join('\n')); }

function inserir(db, tabela, linhas) {
  const st = {
    placas: db.prepare('INSERT INTO placas (id, doc, atualizado_em) VALUES (?, ?, ?)'),
    chats: db.prepare('INSERT INTO chats (jid, nome, telefone, ultima_ts, ultima_txt, ultima_cliente_ts, nao_lidas, arquivada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
    mensagens: db.prepare('INSERT INTO mensagens (jid, id, de_mim, ts, texto, midia_tipo, midia) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    atividades: db.prepare('INSERT INTO atividades (id, email, nome, acao, alvo, detalhes, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
  }[tabela];
  B.transacao(db, () => {
    for (const r of linhas) {
      if (tabela === 'placas') {
        if (typeof r.id !== 'string' || r.doc == null) throw new ErroMigracao('integridade', 'Placa sem identificação ou sem dados.');
        st.run(r.id, JSON.stringify(typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc), r.atualizado_em ?? '');
      } else if (tabela === 'chats') st.run(r.jid, r.nome ?? '', r.telefone ?? '', Number(r.ultima_ts) || 0, r.ultima_txt ?? '', Number(r.ultima_cliente_ts) || 0, Number(r.nao_lidas) || 0, r.arquivada ? 1 : 0);
      else if (tabela === 'mensagens') st.run(r.jid, r.id, r.de_mim ? 1 : 0, Number(r.ts), r.texto ?? '', r.midia_tipo ?? null, r.midia ?? null);
      else st.run(Number(r.id), r.email ?? '', r.nome ?? '', r.acao ?? '', r.alvo ?? '', JSON.stringify(typeof r.detalhes === 'string' ? JSON.parse(r.detalhes) : (r.detalhes ?? {})), r.criado_em ?? '');
    }
  });
}
function digitalNoBanco(db, tabela) {
  const sql = { placas: 'SELECT id, doc, atualizado_em FROM placas', chats: 'SELECT * FROM chats', mensagens: 'SELECT * FROM mensagens', atividades: 'SELECT * FROM atividades' }[tabela];
  return digitalDoConjunto(db.prepare(sql).all().map(DIGITAL[tabela]));
}

/* 1) Cópia de segurança dos arquivos locais, antes de qualquer coisa */
export function copiaAntes(DATA, rotulo = 'antes-da-versao-local') {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  const base = path.join(DATA, 'backups', `${rotulo}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`);
  let pasta = base;
  for (let i = 2; fs.existsSync(pasta); i++) pasta = base + '-' + i; // nunca escreve por cima de uma cópia anterior
  fs.mkdirSync(pasta, { recursive: true });
  for (const n of ['local.db', 'crm.db']) {
    const arq = path.join(DATA, n);
    if (!fs.existsSync(arq)) continue;
    const b = new DatabaseSync(arq, { readOnly: true });
    try { b.exec(`VACUUM INTO '${path.join(pasta, n).replace(/'/g, "''")}'`); } finally { b.close(); }
    const c = new DatabaseSync(path.join(pasta, n), { readOnly: true });
    try { if (c.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('cópia de ' + n + ' com defeito'); } finally { c.close(); }
  }
  for (const n of ['sessao.json', 'despachante.json']) if (fs.existsSync(path.join(DATA, n))) fs.copyFileSync(path.join(DATA, n), path.join(pasta, n));
  if (fs.existsSync(path.join(DATA, 'auth'))) fs.cpSync(path.join(DATA, 'auth'), path.join(pasta, 'auth'), { recursive: true });
  return pasta;
}

/* 4) O que ainda estava na fila deste PC (não chegou à nuvem) entra agora, com as mesmas regras */
function aplicarFilaLocal(DATA, db, emp, detectar, quem, relatorio) {
  const arq = path.join(DATA, 'local.db');
  if (!fs.existsSync(arq)) return;
  const L = new DatabaseSync(arq, { readOnly: true });
  try {
    const tem = (t) => !!L.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
    if (tem('lid_pn')) B.transacao(db, () => { const s = db.prepare('INSERT OR REPLACE INTO lid_pn (lid, pn) VALUES (?, ?)'); for (const r of L.prepare('SELECT lid, pn FROM lid_pn').all()) s.run(r.lid, r.pn); });
    if (tem('contatos')) B.transacao(db, () => {
      const s = db.prepare(`INSERT INTO contatos (jid, nome, forte) VALUES (?, ?, ?) ON CONFLICT(jid) DO UPDATE SET
        nome = CASE WHEN excluded.forte >= contatos.forte THEN excluded.nome ELSE contatos.nome END, forte = MAX(excluded.forte, contatos.forte)`);
      for (const r of L.prepare('SELECT jid, nome, forte FROM contatos').all()) s.run(r.jid, r.nome, r.forte);
    });
    const guardaErro = db.prepare('INSERT INTO fila_erros (origem, seq_original, empresa, tipo, dados, erro, ts, situacao) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    if (tem('fila')) {
      for (const l of L.prepare('SELECT seq, empresa, tipo, dados FROM fila ORDER BY seq').all()) {
        relatorio.fila++;
        if (emp && l.empresa !== emp) { guardaErro.run('fila-local', l.seq, l.empresa, l.tipo, l.dados, 'item de outro login: guardado sem aplicar', Date.now(), 'pendente'); relatorio.filaGuardada++; continue; }
        try {
          B.transacao(db, () => {
            const r = B.aplicarItem(db, l.tipo, JSON.parse(l.dados), { quem });
            const novas = (r.novas || []).filter((n) => n.notificar && !n.de_mim);
            if (novas.length && detectar) { const docs = detectar(db, novas); if (docs.length) B.cadastrarPlacasAuto(db, docs); }
          });
          relatorio.filaAplicada++;
        } catch (e) {
          if (e instanceof ErroMigracao) throw e;
          guardaErro.run('fila-local', l.seq, l.empresa, l.tipo, l.dados, String(e?.message || e), Date.now(), 'pendente');
          relatorio.filaGuardada++;
        }
      }
    }
    if (tem('fila_erros')) {
      for (const l of L.prepare('SELECT seq, empresa, tipo, dados, erro, ts FROM fila_erros ORDER BY seq').all()) {
        relatorio.filaErros++;
        let situacao = 'pendente', erro = l.erro;
        if (!emp || l.empresa === emp) {
          try { B.transacao(db, () => { B.aplicarItem(db, l.tipo, JSON.parse(l.dados), { quem }); }); situacao = 'aplicado'; }
          catch (e) { erro = l.erro + ' | aqui: ' + String(e?.message || e); }
        }
        guardaErro.run('nuvem-recusou', l.seq, l.empresa, l.tipo, l.dados, erro, l.ts, situacao);
      }
    }
  } finally { L.close(); }
}

function prepararTemp(DATA) {
  const tmp = path.join(DATA, TEMP);
  for (const s of ['', '-wal', '-shm', '-journal']) fs.rmSync(tmp + s, { force: true });
  return { tmp, db: B.abrir(tmp) };
}
// 5) Ativa: fecha o temporário (tudo gravado no disco) e troca de nome de uma vez.
function ativar(DATA, db, tmp, meta) {
  for (const [k, v] of Object.entries(meta)) B.gravarMeta(db, k, typeof v === 'object' ? JSON.stringify(v) : v);
  const problema = B.conferir(db);
  if (problema) throw new ErroMigracao('integridade', 'O banco novo não passou na conferência.', problema);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;');
  db.close();
  const fd = fs.openSync(tmp, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  const final = path.join(DATA, ARQ_BANCO);
  if (fs.existsSync(final)) throw new ErroMigracao('local', 'Já existe um banco local ativo; nada foi trocado.');
  fs.renameSync(tmp, final);
  for (const s of ['-wal', '-shm', '-journal']) fs.rmSync(tmp + s, { force: true });
}

/* Migração a partir da nuvem. opcoes: { DATA, config, email?, senha?, detectar, progresso } */
export async function migrarDaNuvem(op) {
  const { DATA, config, progresso = () => {} } = op;
  const rel = { fila: 0, filaAplicada: 0, filaGuardada: 0, filaErros: 0, tabelas: {} };
  progresso({ etapa: 'copia', texto: 'Guardando uma cópia de segurança deste computador…' });
  let pastaCopia;
  try { pastaCopia = copiaAntes(DATA); } catch (e) { throw new ErroMigracao('local', 'Não consegui fazer a cópia de segurança antes de começar. Nada foi mudado.', e?.message); }

  progresso({ etapa: 'acesso', texto: 'Conferindo o acesso à nuvem antiga…' });
  const nv = cliente(config, DATA);
  if (op.email) await nv.entrarComSenha(op.email, op.senha);
  else await nv.entrarComSessaoSalva();
  const uid = nv.usuario().id;
  if (!uid) throw new ErroMigracao('sessao', 'O acesso salvo não identifica o usuário.');

  const membros = (await nv.ler(`membros?select=*&user_id=eq.${encodeURIComponent(uid)}`)).dados || [];
  const eu = membros[0];
  if (!eu?.empresa_id) throw new ErroMigracao('conta', 'Este login não tem dados na nuvem antiga.');
  const emp = eu.empresa_id;
  const empresa = ((await nv.ler(`empresas?select=*&id=eq.${encodeURIComponent(emp)}`)).dados || [])[0] || {};

  const { tmp, db } = prepararTemp(DATA);
  let ativado = false;
  try {
    for (const tabela of B.TABELAS_DADOS) {
      progresso({ etapa: 'baixando', tabela, feitas: 0, texto: 'Copiando ' + NOMES[tabela] + '…' });
      let antes;
      try { antes = await contar(nv, tabela, emp); }
      catch (e) {
        // O registro de atividades é o único opcional (pode não existir em contas antigas).
        if (tabela === 'atividades' && (e.status === 404 || e.codigo === '42P01' || e.codigo === 'PGRST205')) { rel.tabelas[tabela] = { pulada: true }; continue; }
        throw e;
      }
      const digitais = [];
      const veio = await baixarTabela(nv, tabela, emp, tabela === 'mensagens' ? 500 : 1000, (linhas) => {
        inserir(db, tabela, linhas);
        for (const r of linhas) digitais.push(DIGITAL[tabela](r));
        progresso({ etapa: 'baixando', tabela, feitas: digitais.length, total: antes, texto: 'Copiando ' + NOMES[tabela] + '…' });
      });
      const depois = await contar(nv, tabela, emp);
      const noBanco = db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get().n;
      rel.tabelas[tabela] = { nuvem: antes, baixadas: veio, gravadas: noBanco };
      if (veio !== antes || depois !== antes || noBanco !== antes) {
        throw new ErroMigracao('contagem', `A quantidade de ${NOMES[tabela]} não bateu (nuvem: ${antes}${depois !== antes ? ' → ' + depois : ''}, copiadas: ${veio}, gravadas: ${noBanco}). Nada foi mudado.`, JSON.stringify(rel.tabelas[tabela]));
      }
      if (digitalDoConjunto(digitais) !== digitalNoBanco(db, tabela)) throw new ErroMigracao('integridade', `Os dados de ${NOMES[tabela]} gravados não conferem com os copiados. Nada foi mudado.`);
    }
    const problema = B.conferir(db);
    if (problema) throw new ErroMigracao('integridade', 'O banco novo não passou na conferência. Nada foi mudado.', problema);

    progresso({ etapa: 'fila', texto: 'Juntando o que ainda estava só neste computador…' });
    const quem = { email: eu.email || '', nome: eu.nome || 'Você' };
    aplicarFilaLocal(DATA, db, emp, op.detectar, quem, rel);

    progresso({ etapa: 'ativando', texto: 'Ativando o banco deste computador…' });
    ativar(DATA, db, tmp, {
      modo: 'local', origem: 'nuvem', migrado_em: new Date().toISOString(), empresa: empresa.nome || '', empresa_id: emp,
      quem_email: eu.email || '', quem_nome: eu.nome || '', relatorio_migracao: rel, copia_antes: pastaCopia
    });
    ativado = true;
    return { ...rel, pastaCopia };
  } finally {
    if (!ativado) { try { db.close(); } catch {} for (const s of ['', '-wal', '-shm', '-journal']) fs.rmSync(tmp + s, { force: true }); }
  }
}
const NOMES = { placas: 'placas', chats: 'conversas', mensagens: 'mensagens', atividades: 'registro de atividades' };

export function lerArquivoBackup(buf) {
  try {
    const txt = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('utf8');
    const b = JSON.parse(txt);
    if (b?.formato !== 'crm-placas-backup' || !Array.isArray(b.placas)) return { erro: 'Este arquivo não é um backup do CRM Placas.' };
    return { b };
  } catch { return { erro: 'Não consegui ler este arquivo de backup.' }; }
}

/* Alternativa quando a nuvem não está disponível: monta o banco a partir de uma cópia (backup) deste PC
   e da fila local. Só acontece se a pessoa escolher, sabendo a data da cópia. */
export async function migrarDeBackup(op) {
  const { DATA, arquivo, progresso = () => {} } = op;
  const rel = { fila: 0, filaAplicada: 0, filaGuardada: 0, filaErros: 0, tabelas: {}, arquivo: path.basename(arquivo) };
  const { b, erro } = lerArquivoBackup(fs.readFileSync(arquivo));
  if (erro) throw new ErroMigracao('local', erro);
  progresso({ etapa: 'copia', texto: 'Guardando uma cópia de segurança deste computador…' });
  let pastaCopia;
  try { pastaCopia = copiaAntes(DATA); } catch (e) { throw new ErroMigracao('local', 'Não consegui fazer a cópia de segurança antes de começar. Nada foi mudado.', e?.message); }
  let emp = '';
  try { emp = fs.readFileSync(path.join(DATA, 'auth', 'empresa.txt'), 'utf8').trim(); } catch {}
  if (!emp) {
    try { const L = new DatabaseSync(path.join(DATA, 'local.db'), { readOnly: true }); try { const l = L.prepare('SELECT DISTINCT empresa FROM fila').all(); if (l.length === 1) emp = l[0].empresa; } finally { L.close(); } } catch {}
  }
  const { tmp, db } = prepararTemp(DATA);
  let ativado = false;
  try {
    progresso({ etapa: 'baixando', texto: 'Lendo a cópia de ' + new Date(b.exportado_em || Date.now()).toLocaleString('pt-BR') + '…' });
    for (const tabela of ['placas', 'chats', 'mensagens']) {
      const linhas = b[tabela] || [];
      try { inserir(db, tabela, linhas); } catch (e) { throw new ErroMigracao('integridade', 'A cópia tem ' + NOMES[tabela] + ' repetidas ou com defeito. Nada foi mudado.', e?.message); }
      const n = db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get().n;
      rel.tabelas[tabela] = { arquivo: linhas.length, gravadas: n };
      if (n !== linhas.length) throw new ErroMigracao('contagem', 'A quantidade de ' + NOMES[tabela] + ' não bateu. Nada foi mudado.');
      if (digitalDoConjunto(linhas.map(DIGITAL[tabela])) !== digitalNoBanco(db, tabela)) throw new ErroMigracao('integridade', 'Os dados de ' + NOMES[tabela] + ' gravados não conferem com a cópia. Nada foi mudado.');
    }
    progresso({ etapa: 'fila', texto: 'Juntando o que ainda estava só neste computador…' });
    aplicarFilaLocal(DATA, db, emp, op.detectar, { email: '', nome: 'Você' }, rel);
    progresso({ etapa: 'ativando', texto: 'Ativando o banco deste computador…' });
    ativar(DATA, db, tmp, { modo: 'local', origem: 'backup', migrado_em: new Date().toISOString(), backup_de: b.exportado_em || '', empresa: b.empresa || '', empresa_id: emp, relatorio_migracao: rel, copia_antes: pastaCopia });
    ativado = true;
    return { ...rel, pastaCopia };
  } finally {
    if (!ativado) { try { db.close(); } catch {} for (const s of ['', '-wal', '-shm', '-journal']) fs.rmSync(tmp + s, { force: true }); }
  }
}

/* Instalação nova (sem nada da nuvem neste PC): começa com o banco vazio. */
export function criarVazio(DATA) {
  const { tmp, db } = prepararTemp(DATA);
  ativar(DATA, db, tmp, { modo: 'local', origem: 'nova', migrado_em: new Date().toISOString() });
}
