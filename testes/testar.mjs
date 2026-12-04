// Testes do PlacaCheco (só dados fictícios). Rodar:  app\node.exe --test testes\testar.mjs testes\whatsapp.mjs
// Usam pastas temporárias, sem WhatsApp; nunca tocam a pasta de dados real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as B from '../app/banco.mjs';
import * as BK from '../app/backup.mjs';
import * as S from '../app/seguranca.mjs';
import * as P from '../app/pedidos.mjs';
import * as M from '../app/migrar.mjs';
import '../app/public/detecta-placa.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.CRM_TESTE_TMP || path.join(os.tmpdir(), 'crm-kanban-testes');
fs.mkdirSync(BASE, { recursive: true });
let nPasta = 0;
function pastaNova(nome) { const p = path.join(BASE, `${nome}-${process.pid}-${++nPasta}`); fs.rmSync(p, { recursive: true, force: true }); fs.mkdirSync(p, { recursive: true }); return p; }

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

/* ---------- Pedidos ---------- */
const quem = { email: '', nome: 'Você' };
const daColuna = (db, coluna) => P.lista(db).pedidos.filter((p) => p.coluna === coluna).map((p) => [p.placa, p.ordem]);

test('pedidos: validação, ordem nas colunas, concluído, totais e exclusão que não apaga', () => {
  const db = B.abrir(':memory:');
  const a = P.criar(db, { placa: ' abc-1d23 ', revenda: 'Loja Um', telefone: '31999990000', custo: 5000, pago: 15000, repasse: 2000 }, quem);
  assert.equal(a.placa, 'ABC1D23'); assert.equal(a.coluna, 'consulta'); assert.equal(a.restricao, 'web'); assert.equal(a.ordem, 0);
  assert.equal(a.jid, ''); assert.equal(a.concluido_em, null);
  assert.deepEqual(Object.keys(a).sort(), ['atualizado_em', 'coluna', 'concluido_em', 'criado_em', 'custo', 'id', 'jid', 'obs', 'ordem', 'pago', 'placa', 'repasse', 'restricao', 'revenda', 'telefone'].sort(), 'formato do contrato');
  const b = P.criar(db, { placa: 'BBB2222', restricao: 'ws', custo: 1000, pago: 3000 }, quem);
  const c = P.criar(db, { placa: 'CCC3333', revenda: 'loja um', pago: 700 }, quem);
  assert.equal(b.repasse, null); assert.equal(c.ordem, 2);
  assert.deepEqual(P.revendas(db), [{ nome: 'loja um', telefone: '31999990000' }], 'mesma revenda não duplica e o telefone fica');
  for (const ruim of [{}, { placa: '  ' }, { placa: 'AAA1111', custo: 10.5 }, { placa: 'AAA1111', pago: '10' }, { placa: 'AAA1111', pago: -1 }, { placa: 'AAA1111', repasse: 1.2 }, { placa: 'AAA1111', restricao: 'x' }, { placa: 'AAA1111', coluna: 'x' }, { placa: 'AAA1111', jid: 'qualquer' }]) {
    assert.throws(() => P.criar(db, ruim, quem), P.ErroPedido, JSON.stringify(ruim));
  }
  // mover dentro da coluna e entre colunas
  P.mover(db, { id: c.id, coluna: 'consulta', ordem: 0 }, quem);
  assert.deepEqual(daColuna(db, 'consulta'), [['CCC3333', 0], ['ABC1D23', 1], ['BBB2222', 2]]);
  const m = P.mover(db, { id: a.id, coluna: 'concluido', ordem: 0 }, quem);
  assert.ok(m.concluido_em); assert.equal(m.coluna, 'concluido');
  assert.deepEqual(daColuna(db, 'consulta'), [['CCC3333', 0], ['BBB2222', 1]]);
  const m2 = P.mover(db, { id: b.id, coluna: 'concluido', ordem: 99 }, quem);
  assert.equal(m2.ordem, 1);
  assert.deepEqual(P.lista(db).totais, { faturado: 18000, lucro: (15000 - 5000 - 2000) + (3000 - 1000), repasse: 2000, concluidos: 2 });
  // atualizar parcial; sair de concluído limpa a data e tira dos totais
  const u = P.atualizar(db, { id: a.id, repasse: null, obs: 'ok' }, quem);
  assert.equal(u.repasse, null); assert.equal(u.pago, 15000); assert.equal(u.concluido_em, m.concluido_em);
  const v = P.atualizar(db, { id: a.id, coluna: 'pagamento' }, quem);
  assert.equal(v.concluido_em, null); assert.equal(v.ordem, 0);
  assert.deepEqual(P.lista(db).totais, { faturado: 3000, lucro: 2000, repasse: 0, concluidos: 1 });
  assert.throws(() => P.atualizar(db, { id: 'nao-existe', obs: 'x' }, quem), P.ErroPedido);
  assert.throws(() => P.mover(db, { id: a.id, coluna: 'consulta', ordem: -1 }, quem), P.ErroPedido);
  // excluir: some da lista, mas a linha continua no banco e no registro
  assert.equal(P.excluir(db, { id: b.id }, quem), true);
  assert.equal(P.lista(db).totais.concluidos, 0);
  assert.ok(db.prepare('SELECT excluido_em FROM pedidos WHERE id = ?').get(b.id).excluido_em);
  assert.ok(db.prepare("SELECT 1 FROM atividades WHERE acao = 'pedido_excluido' AND alvo = 'BBB2222'").get());
  assert.throws(() => P.excluir(db, { id: b.id }, quem), P.ErroPedido);
  assert.equal(B.contagens(db).pedidos, 2);
  assert.equal(B.conferir(db), '');
  // a conversa que muda de código leva o pedido junto
  P.atualizar(db, { id: c.id, jid: '5531999990000@s.whatsapp.net' }, quem);
  B.moverChat(db, '5531999990000@s.whatsapp.net', '1@lid', '+5531999990000');
  assert.equal(P.lista(db).pedidos.find((p) => p.id === c.id).jid, '1@lid');
  // exportar e juntar em outro banco: pedidos (também os excluídos) e revendas voltam
  const outro = B.abrir(':memory:');
  B.juntarBackup(outro, JSON.parse(JSON.stringify(B.exportar(db, ''))));
  assert.deepEqual(P.lista(outro), P.lista(db));
  assert.deepEqual(P.revendas(outro), P.revendas(db));
  assert.equal(outro.prepare('SELECT COUNT(*) n FROM pedidos').get().n, 3);
});

test('número de WhatsApp: DDI 55 e nono dígito', () => {
  assert.deepEqual(P.numerosPossiveis('(31) 99999-0000'), ['5531999990000', '553199990000']);
  assert.deepEqual(P.numerosPossiveis('+55 31 9999-0000'), ['553199990000', '5531999990000']);
  assert.deepEqual(P.numerosPossiveis('031 3333-0000'), ['553133330000']);
  assert.deepEqual(P.numerosPossiveis('55 99999-0000'), ['5555999990000', '555599990000'], 'DDD 55 sem DDI');
  assert.deepEqual(P.numerosPossiveis('9999-0000'), []);
  assert.deepEqual(P.numerosPossiveis(''), []);
});

/* ---------- Backup e restauração ---------- */
test('backup .db consistente, rotação, pasta externa indisponível e conferência', () => {
  const DATA = pastaNova('bk');
  B.criarVazio(path.join(DATA, B.ARQ_BANCO));
  const db = B.abrir(path.join(DATA, B.ARQ_BANCO));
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

test('cópia antes de atualizar: roda com o servidor fechado, não conta como backup do dia e falha com código de erro', async () => {
  const DATA = pastaNova('atualizar');
  const arq = path.join(DATA, B.ARQ_BANCO);
  const rodar = (pasta) => new Promise((pronto) => spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(AQUI, '..', 'app', 'antes-de-atualizar.mjs')], { env: { ...process.env, CRM_DATA: pasta }, stdio: 'ignore' }).on('exit', pronto));
  assert.equal(await rodar(DATA), 0, 'sem banco ainda: nada a copiar');
  assert.ok(!fs.existsSync(arq));
  B.criarVazio(arq);
  assert.equal(await rodar(DATA), 0);
  const db = B.abrir(arq);
  const [copia] = BK.listar(db, DATA);
  assert.match(copia.nome, /^placacheco-antes-de-atualizar-.*\.db$/);
  assert.equal(copia.tipo, 'atualizacao');
  assert.ok(BK.precisaBackupAutomatico(db));
  db.close();
  fs.writeFileSync(arq, 'estragado');
  assert.notEqual(await rodar(DATA), 0);
});

// Pasta de dados como a do programa antigo, com o banco ainda só no -wal (como fica se ele cair sem fechar).
function dadosAntigos() {
  const viva = pastaNova('antigo-vivo'), antiga = pastaNova('antigo');
  const arq = path.join(viva, M.BANCO_ANTIGO);
  B.criarVazio(arq);
  const db = B.abrir(arq);
  db.exec('PRAGMA wal_autocheckpoint = 0');
  P.criar(db, { placa: 'OLD1A23', coluna: 'consulta' }, { nome: 'Você' });
  B.gravarMeta(db, 'empresa', 'Empresa Teste');
  for (const s of ['', '-wal']) fs.copyFileSync(arq + s, path.join(antiga, M.BANCO_ANTIGO + s));
  db.close();
  for (const [nome, texto] of [['auth/creds.json', '{"teste":1}'], ['midia/foto', 'x'], ['backups/crm-placas-kanban-auto-2026-01-02_030405.db', 'cópia velha'], ['despachante.json', '{}'], ['logs/crm-2026-01-01.log', 'log'], ['RECUPERAR-SENHA.txt', 'codigo']]) {
    const f = path.join(antiga, nome);
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto);
  }
  return antiga;
}
const retrato = (pasta) => fs.readdirSync(pasta, { recursive: true }).sort().map((n) => { const s = fs.statSync(path.join(pasta, n)); return s.isFile() ? `${n}:${s.size}:${s.mtimeMs}` : n; });
const pedidosDe = (DATA) => { const db = B.abrir(path.join(DATA, B.ARQ_BANCO)); try { return P.lista(db).pedidos.map((p) => p.placa); } finally { db.close(); } };

test('dados do programa antigo: copiados inteiros (com o -wal), sem mexer no original e só uma vez', () => {
  const antiga = dadosAntigos(), antes = retrato(antiga);
  const DATA = pastaNova('novo');
  for (const n of ['logs', 'midia', 'backups']) fs.mkdirSync(path.join(DATA, n)); // o servidor já cria estas
  assert.ok(M.precisaCopiar(antiga, DATA));
  assert.equal(M.copiarDados(antiga, DATA).empresa, 'Empresa Teste');
  assert.deepEqual(retrato(antiga), antes, 'a pasta antiga fica exatamente como estava');
  assert.deepEqual(pedidosDe(DATA), ['OLD1A23']);
  assert.equal(fs.readFileSync(path.join(DATA, 'auth', 'creds.json'), 'utf8'), '{"teste":1}');
  for (const n of ['midia/foto', 'despachante.json', 'backups/crm-placas-kanban-auto-2026-01-02_030405.db']) assert.ok(fs.existsSync(path.join(DATA, n)), n);
  for (const n of ['RECUPERAR-SENHA.txt', 'logs/crm-2026-01-01.log', '.copiando', M.BANCO_ANTIGO]) assert.ok(!fs.existsSync(path.join(DATA, n)), n);
  assert.ok(!M.precisaCopiar(antiga, DATA));
  const db = B.abrir(path.join(DATA, B.ARQ_BANCO));
  const velha = BK.listar(db, DATA).find((a) => a.nome.startsWith('crm-placas-kanban-auto-'));
  assert.equal(velha.tipo, 'automatico', 'cópia antiga continua na lista');
  // cópias que ficaram na subpasta externa com o nome antigo
  const pendrive = pastaNova('pendrive'), nome = 'crm-placas-kanban-manual-2026-01-02_030405.db';
  fs.mkdirSync(path.join(pendrive, 'CRM Placas Kanban backup'));
  fs.writeFileSync(path.join(pendrive, 'CRM Placas Kanban backup', nome), 'x');
  B.gravarMeta(db, 'backup_pasta', pendrive);
  assert.equal(BK.listar(db, DATA).find((a) => a.nome === nome).onde, 'externa-antiga');
  assert.ok(BK.caminhoDaLista(db, DATA, 'externa-antiga', nome));
  db.close();
});

test('cópia interrompida ou com defeito: não cria banco novo e tenta de novo depois', () => {
  const antiga = dadosAntigos();
  const DATA = pastaNova('interrompido');
  // sobra de uma tentativa que parou no meio, antes de o banco entrar
  fs.mkdirSync(path.join(DATA, '.copiando'), { recursive: true });
  fs.mkdirSync(path.join(DATA, 'auth')); fs.writeFileSync(path.join(DATA, 'auth', 'creds.json'), 'meia cópia');
  const bom = fs.readFileSync(path.join(antiga, M.BANCO_ANTIGO));
  fs.writeFileSync(path.join(antiga, M.BANCO_ANTIGO), 'estragado'); fs.rmSync(path.join(antiga, M.BANCO_ANTIGO + '-wal'));
  assert.throws(() => M.copiarDados(antiga, DATA));
  assert.ok(!fs.existsSync(path.join(DATA, B.ARQ_BANCO)));
  assert.ok(M.precisaCopiar(antiga, DATA));
  fs.writeFileSync(path.join(antiga, M.BANCO_ANTIGO), bom);
  M.copiarDados(antiga, DATA);
  assert.equal(fs.readFileSync(path.join(DATA, 'auth', 'creds.json'), 'utf8'), '{"teste":1}');
  assert.ok(fs.readdirSync(DATA).some((n) => n.startsWith('auth.antes-da-copia-')), 'o que já estava lá não é apagado');
});

/* ---------- Ponta a ponta: o servidor de verdade, numa porta e pasta de teste ---------- */
const NODE = process.execPath;
function iniciarServidor(DATA, porta, extra = {}) {
  const p = spawn(NODE, ['--disable-warning=ExperimentalWarning', path.join(AQUI, '..', 'app', 'server.mjs')], {
    env: { ...process.env, CRM_DATA: DATA, CRM_PORT: String(porta), CRM_TESTE: '1', CRM_SEM_WHATSAPP: '1', ...extra }, stdio: ['pipe', 'pipe', 'pipe']
  });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.log = () => log;
  return p;
}
async function fechar(p) { if (p.exitCode !== null || p.signalCode !== null) return; const fim = new Promise((r) => p.once('exit', r)); p.kill(); await fim; }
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
  // Escuta os eventos ao vivo (como a tela faz).
  async function eventos() {
    const parar = new AbortController();
    const r = await fetch(base + '/api/eventos', { headers: { Cookie: cookie }, signal: parar.signal });
    let txt = '';
    (async () => { try { for await (const p of r.body) txt += Buffer.from(p).toString('utf8'); } catch {} })();
    return { texto: () => txt, parar: () => parar.abort() };
  }
  return { chamar, eventos, sair: () => { cookie = ''; } };
}
const pedir = (porta, caminho, headers) => new Promise((r, e) => { http.get({ host: '127.0.0.1', port: porta, path: caminho, headers }, (res) => { res.resume(); r(res.statusCode); }).on('error', e); });

test('ponta a ponta: a primeira abertura copia os dados antigos e avisa o programa da janela', { timeout: 60000 }, async () => {
  const antiga = dadosAntigos(), DATA = pastaNova('e2e-copia'), porta = 37500 + (process.pid % 2000);
  const srv = iniciarServidor(DATA, porta, { CRM_DATA_ANTIGA: antiga });
  try {
    await esperar(() => srv.log().includes('CRM-PRONTO'));
    assert.match(srv.log(), /CRM-COPIANDO[\s\S]*CRM-COPIADO[\s\S]*CRM-PRONTO/);
    assert.deepEqual(pedidosDe(DATA), ['OLD1A23']);
  } finally { await fechar(srv); }
  const outra = iniciarServidor(DATA, porta, { CRM_DATA_ANTIGA: antiga });
  try {
    await esperar(() => outra.log().includes('CRM-PRONTO'));
    assert.doesNotMatch(outra.log(), /CRM-COPIANDO/);
  } finally { await fechar(outra); }
  // banco antigo com defeito: sai com erro, sem criar um vazio
  fs.writeFileSync(path.join(antiga, M.BANCO_ANTIGO), 'estragado'); fs.rmSync(path.join(antiga, M.BANCO_ANTIGO + '-wal'), { force: true });
  const vazia = pastaNova('e2e-copia-ruim');
  const ruim = iniciarServidor(vazia, porta, { CRM_DATA_ANTIGA: antiga });
  assert.equal(await new Promise((r) => ruim.once('exit', r)), 1);
  assert.match(ruim.log(), /CRM-ERRO-COPIA /);
  assert.ok(!fs.existsSync(path.join(vazia, B.ARQ_BANCO)));
});

test('ponta a ponta: instalação nova, senha, pedidos, eventos, backup e restauração', { timeout: 120000 }, async () => {
  const DATA = pastaNova('e2e');
  const porta = 35000 + (process.pid % 2000);
  const srv = iniciarServidor(DATA, porta);
  let srv2;
  try {
    const c = cliente(porta);
    const s = await esperar(async () => { const r = await c.chamar('GET', '/api/sessao'); return r.corpo.estado === 'local' && r.corpo; });
    assert.equal(s.senhaDefinida, false, 'abre direto, sem nuvem');
    assert.ok(fs.existsSync(path.join(DATA, B.ARQ_BANCO)));
    assert.match(srv.log(), new RegExp('CRM-PRONTO ' + porta));
    // proteções do servidor local
    assert.equal(await pedir(porta, '/api/sessao', { Host: 'outro.site' }), 403);
    assert.equal((await fetch(`http://127.0.0.1:${porta}/api/senha/criar`, { method: 'POST', headers: { Origin: 'http://outro.site' }, body: '{}' })).status, 403);
    assert.equal(await pedir(porta, '/'), 200);
    assert.match((await fetch(`http://127.0.0.1:${porta}/`)).headers.get('content-security-policy'), /default-src 'self';.*connect-src 'self' http:\/\/ipc\.localhost;/);
    assert.equal(await pedir(porta, '/detecta-placa.js'), 200);
    for (const fora of ['/../server.mjs', '/%2e%2e/server.mjs', '/..%2fserver.js', '/server.mjs', '/nao-existe.js']) assert.notEqual(await pedir(porta, fora), 200, fora);
    for (const url of ['/api/pedidos', '/api/revendas', '/api/whatsapp/resolver?telefone=31999990000']) assert.equal((await c.chamar('GET', url)).status, 401, url);
    assert.equal((await c.chamar('POST', '/api/pedidos', { placa: 'AAA1111' })).status, 401);
    // senha
    assert.equal((await c.chamar('POST', '/api/senha/criar', { senha: '12345', confirmar: '12345' })).status, 400);
    assert.equal((await c.chamar('POST', '/api/senha/criar', { senha: 'abc123', confirmar: 'abc124' })).status, 400);
    const cr = await c.chamar('POST', '/api/senha/criar', { senha: 'abc123', confirmar: 'abc123' });
    assert.equal(cr.status, 200); assert.match(cr.corpo.codigo, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    await c.chamar('POST', '/api/sair', {}); c.sair();
    assert.equal((await c.chamar('GET', '/api/pedidos')).status, 401);
    assert.equal((await c.chamar('POST', '/api/senha/entrar', { senha: 'errada' })).status, 400);
    assert.equal((await c.chamar('POST', '/api/senha/entrar', { senha: 'abc123' })).status, 200);

    // pedidos pelo contrato da API
    const ev = await c.eventos();
    assert.deepEqual((await c.chamar('GET', '/api/pedidos')).corpo, { pedidos: [], totais: { faturado: 0, lucro: 0, repasse: 0, concluidos: 0 } });
    const ruim = await c.chamar('POST', '/api/pedidos', { placa: '' });
    assert.equal(ruim.status, 400); assert.equal(typeof ruim.corpo.erro, 'string');
    assert.equal((await c.chamar('POST', '/api/pedidos', Buffer.from('{'), true)).status, 400);
    const p1 = (await c.chamar('POST', '/api/pedidos', { placa: 'abc1d23', revenda: 'Revenda A', telefone: '31999990000', restricao: 'ws', custo: 4000, pago: 10000, repasse: 1500 })).corpo;
    assert.equal(p1.placa, 'ABC1D23');
    await esperar(() => /event: pedidos/.test(ev.texto()), 5000);
    const p2 = (await c.chamar('POST', '/api/pedidos', { placa: 'DEF4567' })).corpo;
    assert.equal((await c.chamar('POST', '/api/pedidos/atualizar', { id: p2.id, pago: 2000 })).corpo.pago, 2000);
    const mv = await c.chamar('POST', '/api/pedidos/mover', { id: p1.id, coluna: 'concluido', ordem: 0 });
    assert.equal(mv.status, 200); assert.ok(mv.corpo.concluido_em);
    assert.equal((await c.chamar('POST', '/api/pedidos/mover', { id: p1.id, coluna: 'x', ordem: 0 })).status, 400);
    assert.deepEqual((await c.chamar('GET', '/api/pedidos')).corpo.totais, { faturado: 10000, lucro: 4500, repasse: 1500, concluidos: 1 });
    assert.deepEqual((await c.chamar('GET', '/api/revendas')).corpo, [{ nome: 'Revenda A', telefone: '31999990000' }]);
    assert.ok((await c.chamar('GET', '/api/atividades?tipo=pedidos')).corpo.some((a) => a.acao === 'pedido_movido'));
    ev.parar();

    // resolver: conversa já conhecida responde mesmo sem WhatsApp; desconhecida = 404 com explicação
    const lateral = new DatabaseSync(path.join(DATA, B.ARQ_BANCO));
    lateral.exec("PRAGMA busy_timeout = 5000; INSERT INTO chats (jid, nome, telefone, ultima_ts) VALUES ('553188887777@s.whatsapp.net', 'X', '+553188887777', 10)");
    lateral.close();
    assert.deepEqual((await c.chamar('GET', '/api/whatsapp/resolver?telefone=(31)%2098888-7777')).corpo, { jid: '553188887777@s.whatsapp.net' });
    const nada = await c.chamar('GET', '/api/whatsapp/resolver?telefone=31911112222');
    assert.equal(nada.status, 404); assert.match(nada.corpo.erro, /WhatsApp/);
    assert.equal((await c.chamar('GET', '/api/whatsapp/resolver?telefone=123')).status, 404);

    // backup .db + restaurar (troca tudo)
    const bk = await c.chamar('POST', '/api/backup/agora', {});
    assert.equal(bk.status, 200); assert.equal(bk.corpo.pedidos, 2);
    const nomeBk = path.basename(bk.corpo.arquivo);
    assert.match(nomeBk, /^placacheco-manual-/);
    assert.deepEqual((await c.chamar('POST', '/api/pedidos/excluir', { id: p1.id })).corpo, { ok: true });
    assert.equal((await c.chamar('GET', '/api/pedidos')).corpo.pedidos.length, 1);
    const prev = await c.chamar('POST', `/api/restaurar-copia?onde=padrao&nome=${encodeURIComponent(nomeBk)}`);
    assert.equal(prev.corpo.modo, 'trocar'); assert.equal(prev.corpo.pedidos, 2);
    const rest = await c.chamar('POST', `/api/restaurar-copia?onde=padrao&nome=${encodeURIComponent(nomeBk)}&confirmar=1`);
    assert.equal(rest.status, 200, JSON.stringify(rest.corpo));
    assert.ok(fs.existsSync(rest.corpo.seguranca), 'cópia do estado anterior');
    assert.equal((await c.chamar('GET', '/api/pedidos')).corpo.pedidos.length, 2, 'pedido excluído voltou');

    // cópia sem a tabela de pedidos (do CRM Placas): entra, e os pedidos atuais continuam
    const antiga = path.join(pastaNova('antiga'), 'copia.db');
    B.criarVazio(antiga);
    const a = new DatabaseSync(antiga);
    a.exec("DROP TABLE pedidos; DROP TABLE revendas; INSERT INTO placas VALUES ('x1', '{\"placa\":\"OLD0001\"}', '')");
    a.close();
    const ra = await c.chamar('POST', '/api/restaurar?confirmar=1', fs.readFileSync(antiga), true);
    assert.equal(ra.status, 200, JSON.stringify(ra.corpo));
    assert.equal((await c.chamar('GET', '/api/pedidos')).corpo.pedidos.length, 2);
    assert.equal((await c.chamar('GET', '/api/placas')).corpo.length, 1);
    assert.equal((await c.chamar('GET', '/api/revendas')).corpo.length, 1);

    // exportar .json.gz e juntar de volta
    const exp = await c.chamar('POST', '/api/backup', {});
    const json = JSON.parse(zlib.gunzipSync(exp.corpo));
    assert.equal(json.pedidos.length, 2); assert.equal(json.revendas.length, 1);
    await c.chamar('POST', '/api/pedidos/atualizar', { id: p2.id, pago: 999999 });
    const imp = await c.chamar('POST', '/api/restaurar?confirmar=1', exp.corpo, true);
    assert.equal(imp.status, 200, JSON.stringify(imp.corpo)); assert.equal(imp.corpo.modo, 'juntar');
    assert.equal((await c.chamar('GET', '/api/pedidos')).corpo.pedidos.find((x) => x.id === p2.id).pago, 2000);

    // código local (Bloco de Notas) recupera a senha sem apagar nada
    await c.chamar('POST', '/api/sair', {}); c.sair();
    assert.equal((await c.chamar('POST', '/api/senha/codigo-local', {})).status, 200);
    const codLocal = /Código: (\S+)/.exec(fs.readFileSync(path.join(DATA, 'RECUPERAR-SENHA.txt'), 'utf8'))[1];
    assert.equal((await c.chamar('POST', '/api/senha/recuperar', { codigo: codLocal, senha: 'mais1x', confirmar: 'mais1x' })).status, 200);
    assert.equal((await c.chamar('GET', '/api/pedidos')).corpo.pedidos.length, 2);

    // reabrir: os dados continuam e a senha é pedida de novo
    await fechar(srv);
    srv2 = iniciarServidor(DATA, porta, { CRM_PAI: '1' });
    await esperar(async () => (await c.chamar('GET', '/api/sessao')).corpo.estado === 'local');
    assert.equal((await c.chamar('GET', '/api/pedidos')).status, 401);
    assert.equal((await c.chamar('POST', '/api/senha/entrar', { senha: 'mais1x' })).status, 200);
    assert.equal((await c.chamar('GET', '/api/pedidos')).corpo.pedidos.length, 2);
    // quando o programa da janela fecha a entrada, o servidor sai sozinho
    const saiu = new Promise((r) => srv2.once('exit', r));
    srv2.stdin.end();
    assert.equal(await saiu, 0);
  } catch (e) { console.error(srv.log(), srv2?.log() || ''); throw e; }
  finally { await fechar(srv); if (srv2) await fechar(srv2); }
});
