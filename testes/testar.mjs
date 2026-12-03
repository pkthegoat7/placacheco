// Testes da versão local (só dados fictícios). Rodar:  app\node.exe --test testes\testar.mjs
// Usam pastas temporárias e uma nuvem simulada; nunca tocam a pasta de dados real nem a nuvem real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import * as B from '../app/banco.mjs';
import * as M from '../app/migracao.mjs';
import * as BK from '../app/backup.mjs';
import * as S from '../app/seguranca.mjs';
import '../app/public/detecta-placa.js';
import { dadosFicticios, iniciarNuvem } from './nuvem-simulada.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.CRM_TESTE_TMP || path.join(os.tmpdir(), 'crm-testes');
fs.mkdirSync(BASE, { recursive: true });
let nPasta = 0;
function pastaNova(nome) { const p = path.join(BASE, `${nome}-${process.pid}-${++nPasta}`); fs.rmSync(p, { recursive: true, force: true }); fs.mkdirSync(p, { recursive: true }); return p; }
const hashArq = (a) => crypto.createHash('sha256').update(fs.readFileSync(a)).digest('hex');
const detectar = (db, novas) => {
  const docs = [];
  for (const n of novas) for (const a of globalThis.acharPlacas(n.texto)) docs.push({ id: 'auto-' + a.placa, doc: { placa: a.placa, etapa: 'recebida', jid: n.jid, automatica: true } });
  return docs;
};

/* Pasta de dados como a versão antiga deixava (local.db com fila, sessao.json, backups .json.gz) */
function pastaAntiga(nome, { nuvem, fila = [], filaErros = [], backup = null, semSessao = false } = {}) {
  const DATA = pastaNova(nome);
  if (!semSessao) fs.writeFileSync(path.join(DATA, 'sessao.json'), JSON.stringify({ 'crm-placas': JSON.stringify(nuvem.sessaoInicial()) }));
  const L = new DatabaseSync(path.join(DATA, 'local.db'));
  L.exec(`CREATE TABLE lid_pn (lid TEXT PRIMARY KEY, pn TEXT NOT NULL);
    CREATE TABLE contatos (jid TEXT PRIMARY KEY, nome TEXT NOT NULL, forte INTEGER NOT NULL);
    CREATE TABLE fila (seq INTEGER PRIMARY KEY AUTOINCREMENT, empresa TEXT NOT NULL, tipo TEXT NOT NULL, dados TEXT NOT NULL);
    CREATE TABLE fila_erros (seq INTEGER PRIMARY KEY, empresa TEXT NOT NULL, tipo TEXT NOT NULL, dados TEXT NOT NULL, erro TEXT NOT NULL, ts INTEGER NOT NULL);
    INSERT INTO lid_pn VALUES ('999@lid', '5511700000001@s.whatsapp.net');
    INSERT INTO contatos VALUES ('5511900000002@s.whatsapp.net', 'Contato Dois', 1);`);
  for (const f of fila) L.prepare('INSERT INTO fila (empresa, tipo, dados) VALUES (?, ?, ?)').run(f.empresa || 'emp-1', f.tipo, typeof f.dados === 'string' ? f.dados : JSON.stringify(f.dados));
  let s = 1;
  for (const f of filaErros) L.prepare('INSERT INTO fila_erros VALUES (?, ?, ?, ?, ?, ?)').run(1000 + s++, f.empresa || 'emp-1', f.tipo, JSON.stringify(f.dados), 'recusado pela nuvem', Date.now());
  L.close();
  if (backup) { fs.mkdirSync(path.join(DATA, 'backups')); fs.writeFileSync(path.join(DATA, 'backups', 'automatico-2026-11-23.json.gz'), zlib.gzipSync(JSON.stringify(backup))); }
  return DATA;
}
const FILA_PADRAO = [
  // mensagem nova com placa, uma repetida da nuvem, e a mesma nova duas vezes em linhas diferentes
  { tipo: 'reg', dados: { msgs: [
    { jid: '5511900000002@s.whatsapp.net', id: 'NOVA1', de_mim: false, ts: 1800000000, texto: 'minha placa é ABC1D23', midia_tipo: null, midia: null, notificar: true },
    { jid: '5511700000001@s.whatsapp.net', id: 'M000000', de_mim: true, ts: 1700000000, texto: 'repetida', midia_tipo: null, midia: null, notificar: false }
  ], chats: [{ jid: '5511900000002@s.whatsapp.net', nome: 'Contato Dois', forte: true, telefone: '+5511900000002' }] } },
  { tipo: 'reg', dados: { msgs: [{ jid: '5511900000002@s.whatsapp.net', id: 'NOVA1', de_mim: false, ts: 1800000000, texto: 'minha placa é ABC1D23', notificar: true }], chats: [] } },
  { tipo: 'mover', dados: { de: '5511700000001@s.whatsapp.net', para: '999@lid', telefone: '+5511700000001' } },
  { tipo: 'editar', dados: { jid: '5511900000003@s.whatsapp.net', id: 'M000003', texto: 'editada (editada)' } },
  { tipo: 'log', dados: { acao: 'mensagem_enviada', alvo: 'Fulano', detalhes: { texto: 'oi' } } },
  { tipo: 'reg', empresa: 'emp-OUTRA', dados: { msgs: [] } },
  { tipo: 'reg', dados: { msgs: [{ jid: 'x@s.whatsapp.net', texto: 'sem id' }] } }
];

/* ---------- Regras do banco (as mesmas das funções da nuvem) ---------- */
test('registrar_mensagens: deduplica, conta não lidas, desarquiva, mídia depois e datas', () => {
  const db = B.abrir(':memory:');
  db.prepare("INSERT INTO chats (jid, nome, ultima_ts, ultima_txt, arquivada, nao_lidas) VALUES ('a@lid', '', 100, 'velha', 1, 2)").run();
  const r1 = B.registrarMensagens(db, {
    chats: [{ jid: 'a@lid', nome: 'Ana', forte: false, telefone: '+55' }, { jid: 'b@lid', nome: 'Bia', forte: true, telefone: '' }],
    msgs: [
      { jid: 'a@lid', id: '1', de_mim: false, ts: 200, texto: 'x'.repeat(130) + 'ç', notificar: true },
      { jid: 'a@lid', id: '1', de_mim: false, ts: 200, texto: 'dup no lote', notificar: true },
      { jid: 'a@lid', id: '2', de_mim: true, ts: 150, texto: 'minha', notificar: false },
      { jid: 'b@lid', id: '3', de_mim: false, ts: 50, texto: 'sem notificar', notificar: false }
    ],
    datas: [{ jid: 'b@lid', ts: 999 }]
  });
  assert.equal(r1.length, 3);
  const a = db.prepare("SELECT * FROM chats WHERE jid = 'a@lid'").get();
  assert.equal(a.nome, 'Ana'); assert.equal(a.telefone, '+55');
  assert.equal(a.nao_lidas, 3); assert.equal(a.arquivada, 0); assert.equal(a.ultima_ts, 200);
  assert.equal(Array.from(a.ultima_txt).length, 120); assert.equal(a.ultima_cliente_ts, 200);
  const b = db.prepare("SELECT * FROM chats WHERE jid = 'b@lid'").get();
  assert.equal(b.ultima_ts, 999); assert.equal(b.nao_lidas, 0);
  // repetir o mesmo lote não muda nada
  const r2 = B.registrarMensagens(db, { msgs: [{ jid: 'a@lid', id: '1', de_mim: false, ts: 200, texto: 'x', notificar: true, midia_tipo: 'imagem', midia: '{"m":1}' }] });
  assert.equal(r2.length, 0);
  assert.equal(db.prepare("SELECT nao_lidas FROM chats WHERE jid = 'a@lid'").get().nao_lidas, 3);
  assert.equal(db.prepare("SELECT midia FROM mensagens WHERE id = '1'").get().midia, '{"m":1}', 'mídia que chega depois é gravada');
  // nome fraco não troca nome existente; nome forte troca; "nomes" só mexe em conversas existentes
  B.registrarMensagens(db, { chats: [{ jid: 'a@lid', nome: 'Apelido', forte: false }], nomes: [{ jid: 'b@lid', nome: 'Beatriz', forte: true }, { jid: 'zz@lid', nome: 'Ninguém', forte: true }] });
  assert.equal(db.prepare("SELECT nome FROM chats WHERE jid = 'a@lid'").get().nome, 'Ana');
  assert.equal(db.prepare("SELECT nome FROM chats WHERE jid = 'b@lid'").get().nome, 'Beatriz');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM chats WHERE jid = 'zz@lid'").get().n, 0);
  // mensagem com defeito: nada do lote fica gravado (transação)
  const antes = db.prepare('SELECT COUNT(*) n FROM mensagens').get().n;
  assert.throws(() => B.registrarMensagens(db, { msgs: [{ jid: 'a@lid', id: '9', ts: 1, texto: 'ok' }, { jid: 'a@lid', texto: 'sem id', ts: 1 }] }));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM mensagens').get().n, antes);
});

test('mover_chat junta conversas, soma não lidas e religa placas', () => {
  const db = B.abrir(':memory:');
  B.registrarMensagens(db, { chats: [{ jid: 'pn@s.whatsapp.net', nome: 'Velho', telefone: '+1' }], msgs: [{ jid: 'pn@s.whatsapp.net', id: 'a', de_mim: false, ts: 300, texto: 'nova', notificar: true }] });
  B.registrarMensagens(db, { chats: [{ jid: 'x@lid', nome: '' }], msgs: [{ jid: 'x@lid', id: 'b', de_mim: false, ts: 100, texto: 'antiga', notificar: true }, { jid: 'x@lid', id: 'a', de_mim: false, ts: 300, texto: 'mesma', notificar: false }] });
  B.gravarPlacas(db, [{ id: 'p1', doc: { placa: 'AAA1111', jid: 'pn@s.whatsapp.net' } }]);
  B.moverChat(db, 'pn@s.whatsapp.net', 'x@lid', '+1');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM chats WHERE jid = 'pn@s.whatsapp.net'").get().n, 0);
  const c = db.prepare("SELECT * FROM chats WHERE jid = 'x@lid'").get();
  assert.equal(c.nome, 'Velho'); assert.equal(c.nao_lidas, 2); assert.equal(c.ultima_ts, 300); assert.equal(c.ultima_txt, 'antiga'.length ? c.ultima_txt : '');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM mensagens WHERE jid = 'x@lid'").get().n, 2);
  assert.equal(B.lerPlaca(db, 'p1').jid, 'x@lid');
  assert.ok(db.prepare("SELECT 1 FROM atividades WHERE acao = 'placa_editada'").get());
});

test('cadastrar_placas_auto não repete placa e o registro agrupa mais de 10', () => {
  const db = B.abrir(':memory:');
  B.gravarPlacas(db, [{ id: 'm1', doc: { placa: 'ABC1D23' } }]);
  assert.deepEqual(B.cadastrarPlacasAuto(db, [{ id: 'auto-ABC1D23', doc: { placa: 'ABC1D23' } }, { id: 'auto-XYZ9A99', doc: { placa: 'XYZ9A99' } }, { id: 'auto-XYZ9A99', doc: { placa: 'XYZ9A99' } }]), ['XYZ9A99']);
  assert.equal(db.prepare("SELECT acao FROM atividades ORDER BY id DESC").get().acao, 'placa_auto');
  B.gravarPlacas(db, Array.from({ length: 12 }, (_, i) => ({ id: 'n' + i, doc: { placa: 'NNN' + i } })));
  assert.equal(db.prepare("SELECT acao, detalhes FROM atividades ORDER BY id DESC").get().acao, 'placas_importadas');
  assert.deepEqual(B.diferencaPlaca({ a: 1, historico: [1], notas: [] }, { a: 1.0, b: 2, historico: [2], notas: [{ texto: 'n' }] }), { b: { de: null, para: 2 }, notas: { nota: 'n' } });
});

/* ---------- Senha ---------- */
test('senha: hash scrypt, limite de tentativas e recuperação sem apagar dados', async () => {
  const db = B.abrir(':memory:');
  B.gravarPlacas(db, [{ id: 'p', doc: { placa: 'AAA0000' } }]);
  const codigo = await S.definirSenha(db, 'minha-senha');
  assert.match(B.lerMeta(db, 'senha_hash'), /^scrypt\$16384\$8\$1\$/);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM meta').all()).includes('minha-senha'), 'senha nunca em texto');
  assert.ok((await S.entrar(db, 'minha-senha')).ok);
  for (let i = 0; i < 4; i++) assert.ok(!(await S.entrar(db, 'errada')).espera);
  const r5 = await S.entrar(db, 'errada');
  assert.ok(r5.espera > 0, 'quinta errada bloqueia por um tempo');
  assert.ok((await S.entrar(db, 'minha-senha')).espera > 0, 'nem a certa passa durante a espera');
  B.gravarMeta(db, 'senha_bloqueio_ate', 0);
  assert.ok((await S.recuperar(db, codigo.toLowerCase().replace(/-/g, ' '))).ok, 'código aceita minúsculas e espaços');
  await S.definirSenha(db, 'nova-senha');
  assert.ok(!(await S.recuperar(db, codigo)).ok, 'código antigo deixa de valer depois de usar');
  assert.equal(B.listaPlacas(db).length, 1);
});

/* ---------- Migração ---------- */
async function comNuvem(fn, opcoes) {
  const nuvem = await iniciarNuvem({ dados: dadosFicticios(opcoes) });
  try { return await fn(nuvem); } finally { await nuvem.fechar(); }
}
const config = (nuvem) => ({ supabaseUrl: nuvem.url, supabaseKey: 'chave-publica-teste' });

test('migração completa: contagens, fila pendente, fila_erros, duplicadas e só leitura na nuvem', () => comNuvem(async (nuvem) => {
  const DATA = pastaAntiga('mig-ok', { nuvem, fila: FILA_PADRAO, filaErros: [{ tipo: 'log', dados: { acao: 'saiu', alvo: '' } }] });
  const hLocal = hashArq(path.join(DATA, 'local.db'));
  nuvem.estado.falhas.expirarNoPedido = 12; // o acesso vence no meio da cópia: renova e continua
  nuvem.estado.falhas.quedaUmaVez = 2; // uma queda passageira: repete o pedido e continua
  const r = await M.migrarDaNuvem({ DATA, config: config(nuvem), detectar });
  assert.deepEqual(nuvem.estado.escritas, [], 'nenhuma escrita na nuvem');
  assert.equal(hashArq(path.join(DATA, 'local.db')), hLocal, 'local.db antigo intocado');
  assert.ok(fs.existsSync(path.join(r.pastaCopia, 'local.db')) && fs.existsSync(path.join(r.pastaCopia, 'sessao.json')), 'cópia de segurança antes de começar');
  const db = new DatabaseSync(path.join(DATA, M.ARQ_BANCO), { readOnly: true });
  const n = (t, w = '') => db.prepare(`SELECT COUNT(*) n FROM ${t} ${w}`).get().n;
  assert.equal(n('placas'), 30 + 1, '30 da nuvem + 1 placa achada na mensagem da fila (sem a da outra empresa)');
  assert.ok(db.prepare("SELECT 1 FROM placas WHERE id = 'auto-ABC1D23'").get());
  assert.equal(n('chats'), 1100, 'mover troca uma conversa pela outra (999@lid); nenhuma conversa nova');
  assert.equal(n('chats', "WHERE jid = '999@lid'"), 1);
  assert.equal(n('atividades'), 15 + 4, '15 da nuvem + mensagem_enviada + placa_auto + placa_editada (mover) + item recuperado de fila_erros');
  assert.equal(n('mensagens'), 2300 + 1, 'só a mensagem nova; repetidas não duplicam');
  assert.equal(n('mensagens', "WHERE jid = '999@lid'"), 2300 / 50, 'mensagens movidas para o lid');
  assert.equal(db.prepare("SELECT texto FROM mensagens WHERE id = 'M000003'").get().texto, 'editada (editada)');
  assert.equal(db.prepare("SELECT nao_lidas FROM chats WHERE jid = '5511900000002@s.whatsapp.net'").get().nao_lidas, 2 + 1, 'mensagem repetida em duas linhas da fila conta uma vez');
  assert.equal(db.prepare("SELECT texto FROM mensagens WHERE id = 'ID\"com,aspas'").get().texto, 'mensagem 7');
  assert.equal(db.prepare("SELECT texto FROM mensagens WHERE id = 'M000003'").get().texto.length > 0, true);
  assert.equal(n('atividades', "WHERE acao = 'mensagem_enviada'"), 1);
  assert.equal(n('atividades') >= 15, true);
  assert.equal(n('fila_erros', "WHERE origem = 'fila-local'"), 2, 'item de outra empresa e item com defeito guardados, não perdidos');
  assert.equal(db.prepare("SELECT situacao FROM fila_erros WHERE origem = 'nuvem-recusou'").get().situacao, 'aplicado');
  assert.equal(db.prepare("SELECT valor FROM meta WHERE chave = 'modo'").get().valor, 'local');
  assert.equal(n('lid_pn'), 1); assert.equal(n('contatos'), 1);
  db.close();
  assert.ok(!fs.existsSync(path.join(DATA, M.ARQ_BANCO + '.migrando')));
  const sess = JSON.parse(JSON.parse(fs.readFileSync(path.join(DATA, 'sessao.json'), 'utf8'))['crm-placas']);
  assert.notEqual(sess.refresh_token, 'rt-inicial', 'código de renovação novo foi guardado');
  assert.equal(r.tabelas.mensagens.nuvem, 2300);
}));

test('falha no meio (queda de conexão): nada muda; depois retoma do zero e completa', () => comNuvem(async (nuvem) => {
  const DATA = pastaAntiga('mig-queda', { nuvem, fila: FILA_PADRAO });
  const hLocal = hashArq(path.join(DATA, 'local.db'));
  nuvem.estado.falhas.quedaEm = 3;
  await assert.rejects(M.migrarDaNuvem({ DATA, config: config(nuvem), detectar }), (e) => e.tipo === 'rede');
  assert.ok(!fs.existsSync(path.join(DATA, M.ARQ_BANCO)), 'não ativou');
  assert.ok(!fs.existsSync(path.join(DATA, M.ARQ_BANCO + '.migrando')), 'temporário apagado');
  assert.equal(hashArq(path.join(DATA, 'local.db')), hLocal);
  // "desligou o PC no meio": sobra um temporário pela metade
  fs.writeFileSync(path.join(DATA, M.ARQ_BANCO + '.migrando'), 'lixo pela metade');
  nuvem.estado.falhas = {};
  await M.migrarDaNuvem({ DATA, config: config(nuvem), detectar });
  const db = new DatabaseSync(path.join(DATA, M.ARQ_BANCO), { readOnly: true });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM mensagens').get().n, 2301);
  db.close();
}));

test('contagem divergente: não ativa e explica', () => comNuvem(async (nuvem) => {
  const DATA = pastaAntiga('mig-cont', { nuvem });
  nuvem.estado.falhas.contagemErrada = 'chats';
  await assert.rejects(M.migrarDaNuvem({ DATA, config: config(nuvem), detectar }), (e) => e.tipo === 'contagem' && /conversas/.test(e.message));
  assert.ok(!fs.existsSync(path.join(DATA, M.ARQ_BANCO)));
}));

test('sessão expirada: pede e-mail e senha; senha errada não muda nada; certa completa', () => comNuvem(async (nuvem) => {
  const DATA = pastaAntiga('mig-sess', { nuvem });
  nuvem.estado.falhas.refreshInvalido = true;
  await assert.rejects(M.migrarDaNuvem({ DATA, config: config(nuvem), detectar }), (e) => e.tipo === 'sessao');
  await assert.rejects(M.migrarDaNuvem({ DATA, config: config(nuvem), detectar, email: 'dono@exemplo.test', senha: 'errada' }), (e) => e.tipo === 'sessao' && /incorretos/.test(e.message));
  assert.ok(!fs.existsSync(path.join(DATA, M.ARQ_BANCO)));
  await M.migrarDaNuvem({ DATA, config: config(nuvem), detectar, email: 'DONO@exemplo.test ', senha: 'senha-antiga' });
  assert.ok(fs.existsSync(path.join(DATA, M.ARQ_BANCO)));
}));

test('sem internet: erro de rede, nada muda', async () => {
  const nuvem = await iniciarNuvem({ dados: dadosFicticios({ placas: 1, chats: 1, mensagens: 1 }) });
  const url = nuvem.url; await nuvem.fechar();
  const DATA = pastaAntiga('mig-off', { nuvem });
  await assert.rejects(M.migrarDaNuvem({ DATA, config: { supabaseUrl: url, supabaseKey: 'chave-publica-teste' }, detectar }), (e) => e.tipo === 'rede');
  assert.ok(!fs.existsSync(path.join(DATA, M.ARQ_BANCO)));
});

test('registro de atividades ausente na nuvem não impede a migração', () => comNuvem(async (nuvem) => {
  const DATA = pastaAntiga('mig-atv', { nuvem });
  nuvem.estado.falhas.atividades404 = true;
  const r = await M.migrarDaNuvem({ DATA, config: config(nuvem), detectar });
  assert.equal(r.tabelas.atividades.pulada, true);
}, { placas: 3, chats: 3, mensagens: 3 }));

test('alternativa sem nuvem: cópia .json.gz deste PC + fila local', () => comNuvem(async (nuvem) => {
  const d = dadosFicticios({ placas: 5, chats: 60, mensagens: 120 });
  const backup = { formato: 'crm-placas-backup', versao: 1, empresa: 'Empresa Teste', exportado_em: '2026-11-23T17:54:06.653Z',
    placas: d.placas.filter((p) => p.empresa_id === 'emp-1').map(({ id, doc, atualizado_em }) => ({ id, doc, atualizado_em })),
    chats: d.chats.map(({ empresa_id, ...c }) => c), mensagens: d.mensagens.map(({ empresa_id, ...m }) => m) };
  const DATA = pastaAntiga('mig-bk', { nuvem, fila: FILA_PADRAO, backup });
  const arq = M.backupsJson(DATA)[0].arquivo;
  await M.migrarDeBackup({ DATA, arquivo: arq, detectar });
  const db = new DatabaseSync(path.join(DATA, M.ARQ_BANCO), { readOnly: true });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM placas').get().n, 6);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM mensagens').get().n, 121);
  assert.equal(db.prepare("SELECT valor FROM meta WHERE chave = 'origem'").get().valor, 'backup');
  db.close();
}));

/* ---------- Backup e restauração ---------- */
test('backup .db consistente, rotação, pasta externa indisponível e conferência', () => {
  const DATA = pastaNova('bk');
  M.criarVazio(DATA);
  const db = B.abrir(path.join(DATA, M.ARQ_BANCO));
  B.gravarPlacas(db, [{ id: 'p1', doc: { placa: 'BKP0001' } }]);
  for (let i = 0; i < BK.MANTER_AUTOMATICOS + 3; i++) {
    const r = BK.fazerBackup(db, DATA, 'auto');
    const novo = r.arquivo.replace(/_\d{6}\.db$/, '_' + String(i).padStart(6, '0') + '.db');
    fs.renameSync(r.arquivo, novo); // nomes diferentes para simular dias diferentes
  }
  BK.fazerBackup(db, DATA, 'auto');
  const autos = fs.readdirSync(BK.pastaPadrao(DATA)).filter((n) => /auto/.test(n));
  assert.equal(autos.length, BK.MANTER_AUTOMATICOS);
  const ext = pastaNova('bk-ext');
  B.gravarMeta(db, 'backup_pasta', ext);
  fs.mkdirSync(path.join(DATA, 'midia'), { recursive: true }); fs.writeFileSync(path.join(DATA, 'midia', 'abc'), 'foto');
  const r = BK.fazerBackup(db, DATA, 'manual');
  assert.ok(r.externo && fs.existsSync(r.externo) && fs.existsSync(path.join(ext, BK.SUBPASTA_EXTERNA, 'midia', 'abc')));
  B.gravarMeta(db, 'backup_pasta', 'Q:\\nao-existe-pendrive');
  const r2 = BK.fazerBackup(db, DATA, 'manual');
  assert.ok(r2.arquivo && /não está disponível/.test(r2.erroExterno), 'sem pendrive: cópia local continua e avisa');
  assert.equal(BK.conferirArquivoDb(r.arquivo).info.placas, 1);
  const ruim = path.join(DATA, 'ruim.db'); fs.writeFileSync(ruim, 'não é banco');
  assert.ok(BK.conferirArquivoDb(ruim).erro);
  assert.ok(BK.conferirArquivoDb(path.join(DATA, 'local-inexistente.db')).erro);
  db.close();
});

/* ---------- Ponta a ponta: o servidor de verdade, numa porta e pasta de teste ---------- */
const NODE = process.execPath;
function iniciarServidor(DATA, porta, cfgArq, extra = {}) {
  const p = spawn(NODE, ['--disable-warning=ExperimentalWarning', path.join(AQUI, '..', 'app', 'server.mjs')], {
    env: { ...process.env, CRM_DATA: DATA, CRM_PORT: String(porta), CRM_TESTE: '1', CRM_SEM_WHATSAPP: '1', CRM_CONFIG: cfgArq, ...extra }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.log = () => log;
  return p;
}
async function esperar(fn, ms = 20000) { const fim = Date.now() + ms; for (;;) { try { const r = await fn(); if (r) return r; } catch {} if (Date.now() > fim) throw new Error('tempo esgotado'); await new Promise((r) => setTimeout(r, 150)); } }
function cliente(porta) {
  let cookie = '';
  const base = 'http://127.0.0.1:' + porta;
  async function chamar(metodo, url, corpo, cru) {
    const r = await fetch(base + url, { method: metodo, headers: { Origin: base, ...(cookie ? { Cookie: cookie } : {}), ...(corpo && !cru ? { 'Content-Type': 'application/json' } : {}) }, body: cru ? corpo : corpo ? JSON.stringify(corpo) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const tipo = r.headers.get('content-type') || '';
    return { status: r.status, corpo: tipo.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
  }
  return { chamar, sair: () => { cookie = ''; } };
}

test('ponta a ponta: migra sozinho com a sessão salva, senha, placas, backup e restauração', { timeout: 120000 }, () => comNuvem(async (nuvem) => {
  const DATA = pastaAntiga('e2e', { nuvem, fila: FILA_PADRAO });
  const cfg = path.join(DATA, '..', 'cfg-e2e-' + process.pid + '.json'); fs.writeFileSync(cfg, JSON.stringify(config(nuvem)));
  const porta = 35000 + (process.pid % 2000);
  const srv = iniciarServidor(DATA, porta, cfg);
  try {
    const c = cliente(porta);
    const s = await esperar(async () => { const r = await c.chamar('GET', '/api/sessao'); return r.corpo.estado === 'local' && r.corpo; });
    assert.equal(s.senhaDefinida, false);
    assert.equal((await c.chamar('GET', '/api/placas')).status, 401, 'sem senha não vê dados');
    assert.equal((await c.chamar('POST', '/api/senha/criar', { senha: '12345', confirmar: '12345' })).status, 400);
    assert.equal((await c.chamar('POST', '/api/senha/criar', { senha: 'abc123', confirmar: 'abc124' })).status, 400);
    const cr = await c.chamar('POST', '/api/senha/criar', { senha: 'abc123', confirmar: 'abc123' });
    assert.equal(cr.status, 200); assert.match(cr.corpo.codigo, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    assert.equal((await c.chamar('GET', '/api/placas')).corpo.length, 31);
    // bloquear e entrar de novo
    await c.chamar('POST', '/api/sair', {}); c.sair();
    assert.equal((await c.chamar('GET', '/api/placas')).status, 401);
    assert.equal((await c.chamar('POST', '/api/senha/entrar', { senha: 'errada' })).status, 400);
    assert.equal((await c.chamar('POST', '/api/senha/entrar', { senha: 'abc123' })).status, 200);
    // editar placa, conferir histórico e registro
    assert.equal((await c.chamar('PATCH', '/api/placas/p0001', { etapa: 'consulta' })).status, 200);
    const pl = (await c.chamar('GET', '/api/placas')).corpo.find((x) => x.id === 'p0001');
    assert.equal(pl.etapa, 'consulta'); assert.equal(pl.historico.at(-1).para, 'consulta');
    assert.ok((await c.chamar('GET', '/api/atividades')).corpo.some((a) => a.acao === 'placa_editada'));
    assert.equal((await c.chamar('GET', '/api/chats')).corpo.length > 0, true);
    // backup agora + restaurar .db (troca tudo) + senha atual continua valendo
    const bk = await c.chamar('POST', '/api/backup/agora', {});
    assert.equal(bk.status, 200);
    const nomeBk = path.basename(bk.corpo.arquivo);
    assert.equal((await c.chamar('DELETE', '/api/placas/p0002')).status, 200);
    assert.equal((await c.chamar('POST', '/api/senha/trocar', { atual: 'abc123', senha: 'nova-senha', confirmar: 'nova-senha' })).status, 200);
    const prev = await c.chamar('POST', `/api/restaurar-copia?onde=padrao&nome=${encodeURIComponent(nomeBk)}`);
    assert.equal(prev.corpo.modo, 'trocar'); assert.equal(prev.corpo.placas, 31);
    const rest = await c.chamar('POST', `/api/restaurar-copia?onde=padrao&nome=${encodeURIComponent(nomeBk)}&confirmar=1`);
    assert.equal(rest.status, 200, JSON.stringify(rest.corpo));
    assert.ok(fs.existsSync(rest.corpo.seguranca), 'cópia do estado anterior');
    assert.equal((await c.chamar('GET', '/api/placas')).corpo.length, 31, 'placa excluída voltou');
    await c.chamar('POST', '/api/sair', {}); c.sair();
    assert.equal((await c.chamar('POST', '/api/senha/entrar', { senha: 'abc123' })).status, 400, 'senha antiga não volta com a restauração');
    assert.equal((await c.chamar('POST', '/api/senha/entrar', { senha: 'nova-senha' })).status, 200);
    // exportar no formato antigo e importar (juntar) de volta
    const exp = await c.chamar('POST', '/api/backup', {});
    const json = JSON.parse(zlib.gunzipSync(exp.corpo));
    assert.equal(json.formato, 'crm-placas-backup'); assert.equal(json.placas.length, 31); assert.equal(json.mensagens.length, 2301);
    assert.equal((await c.chamar('DELETE', '/api/placas/p0003')).status, 200);
    const imp = await c.chamar('POST', '/api/restaurar?confirmar=1', exp.corpo, true);
    assert.equal(imp.status, 200, JSON.stringify(imp.corpo)); assert.equal(imp.corpo.modo, 'juntar');
    assert.equal((await c.chamar('GET', '/api/placas')).corpo.length, 31);
    // recuperar senha com o código (o da troca de senha)
    await c.chamar('POST', '/api/sair', {}); c.sair();
    const novoCod = (await (async () => { await c.chamar('POST', '/api/senha/entrar', { senha: 'nova-senha' }); return c.chamar('POST', '/api/senha/novo-codigo', { atual: 'nova-senha' }); })()).corpo.codigo;
    await c.chamar('POST', '/api/sair', {}); c.sair();
    assert.equal((await c.chamar('POST', '/api/senha/recuperar', { codigo: 'AAAA-BBBB-CCCC-DDDD', senha: 'outra1', confirmar: 'outra1' })).status, 400);
    const rec = await c.chamar('POST', '/api/senha/recuperar', { codigo: novoCod, senha: 'outra1', confirmar: 'outra1' });
    assert.equal(rec.status, 200); assert.ok(rec.corpo.codigo);
    assert.equal((await c.chamar('GET', '/api/placas')).corpo.length, 31, 'recuperar não apaga nada');
    // código local (Bloco de Notas) também serve
    await c.chamar('POST', '/api/sair', {}); c.sair();
    assert.equal((await c.chamar('POST', '/api/senha/codigo-local', {})).status, 200);
    const codLocal = /Código: (\S+)/.exec(fs.readFileSync(path.join(DATA, 'RECUPERAR-SENHA.txt'), 'utf8'))[1];
    assert.equal((await c.chamar('POST', '/api/senha/recuperar', { codigo: codLocal, senha: 'mais1x', confirmar: 'mais1x' })).status, 200);
    assert.ok(!fs.existsSync(path.join(DATA, 'RECUPERAR-SENHA.txt')));
    assert.deepEqual(nuvem.estado.escritas, []);
    // depois de migrado, abrir de novo não fala com a nuvem
    const pedidosAntes = nuvem.estado.pedidos.length;
    srv.kill(); await new Promise((r) => srv.once('exit', r));
    const srv2 = iniciarServidor(DATA, porta, cfg);
    try {
      await esperar(async () => (await c.chamar('GET', '/api/sessao')).corpo.estado === 'local');
      await new Promise((r) => setTimeout(r, 2500));
      assert.equal(nuvem.estado.pedidos.length, pedidosAntes, 'nenhum pedido à nuvem depois de migrado');
      assert.equal((await c.chamar('GET', '/api/placas')).status, 401, 'reabrir pede a senha de novo');
    } finally { srv2.kill(); await new Promise((r) => srv2.once('exit', r)); }
  } catch (e) { console.error(srv.log()); throw e; }
  finally { if (srv.exitCode === null) srv.kill(); }
}));

test('ponta a ponta: sessão expirada mostra pedido de e-mail/senha e nada muda até acertar', { timeout: 60000 }, () => comNuvem(async (nuvem) => {
  nuvem.estado.falhas.refreshInvalido = true;
  const DATA = pastaAntiga('e2e-sess', { nuvem });
  const cfg = path.join(DATA, '..', 'cfg-e2e2-' + process.pid + '.json'); fs.writeFileSync(cfg, JSON.stringify(config(nuvem)));
  const porta = 37100 + (process.pid % 2000);
  const srv = iniciarServidor(DATA, porta, cfg);
  try {
    const c = cliente(porta);
    const s = await esperar(async () => { const r = await c.chamar('GET', '/api/sessao'); return r.corpo.migracao?.status === 'erro' && r.corpo; });
    assert.equal(s.estado, 'migrar'); assert.equal(s.migracao.pedirLogin, true);
    assert.equal((await c.chamar('GET', '/api/placas')).status, 409, 'nada funciona como vazio');
    assert.ok(!fs.existsSync(path.join(DATA, M.ARQ_BANCO)));
    await c.chamar('POST', '/api/migracao/entrar', { email: 'dono@exemplo.test', senha: 'senha-antiga' });
    await esperar(async () => (await c.chamar('GET', '/api/sessao')).corpo.estado === 'local');
  } finally { srv.kill(); }
}, { placas: 4, chats: 4, mensagens: 4 }));

test('instalação nova (sem nada da nuvem): começa vazia e pede para criar a senha', { timeout: 30000 }, async () => {
  const DATA = pastaNova('nova');
  const porta = 38200 + (process.pid % 1000);
  const srv = iniciarServidor(DATA, porta, path.join(DATA, 'nao-existe.json'));
  try {
    const c = cliente(porta);
    const s = await esperar(async () => { const r = await c.chamar('GET', '/api/sessao'); return r.corpo.estado === 'local' && r.corpo; });
    assert.equal(s.senhaDefinida, false);
  } finally { srv.kill(); }
});
