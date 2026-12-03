// Abre o CRM numa porta e pasta de TESTE, com uma nuvem simulada e dados fictícios, para conferir as telas.
// Uso: app\node.exe testes\demo-telas.mjs [pasta] [porta]   (e-mail antigo: dono@exemplo.test / senha-antiga)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { dadosFicticios, iniciarNuvem } from './nuvem-simulada.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.argv[2] || path.join(AQUI, '..', '..', 'crm-telas-teste');
const PORTA = Number(process.argv[3]) || 3519;
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(path.join(DATA, 'backups'), { recursive: true });
const dados = dadosFicticios({ placas: 40, chats: 120, mensagens: 900 });
const nuvem = await iniciarNuvem({ dados });
nuvem.estado.falhas.refreshInvalido = true; // acesso salvo expirado: a tela pede e-mail e senha
fs.writeFileSync(path.join(DATA, 'sessao.json'), JSON.stringify({ 'crm-placas': JSON.stringify(nuvem.sessaoInicial()) }));
const L = new DatabaseSync(path.join(DATA, 'local.db'));
L.exec('CREATE TABLE lid_pn (lid TEXT PRIMARY KEY, pn TEXT NOT NULL); CREATE TABLE contatos (jid TEXT PRIMARY KEY, nome TEXT NOT NULL, forte INTEGER NOT NULL); CREATE TABLE fila (seq INTEGER PRIMARY KEY AUTOINCREMENT, empresa TEXT NOT NULL, tipo TEXT NOT NULL, dados TEXT NOT NULL); CREATE TABLE fila_erros (seq INTEGER PRIMARY KEY, empresa TEXT NOT NULL, tipo TEXT NOT NULL, dados TEXT NOT NULL, erro TEXT NOT NULL, ts INTEGER NOT NULL);');
L.close();
const bk = { formato: 'crm-placas-backup', versao: 1, empresa: 'Empresa Teste', exportado_em: '2026-11-23T17:54:06.653Z', placas: dados.placas.filter((p) => p.empresa_id === 'emp-1').slice(0, 35).map(({ id, doc, atualizado_em }) => ({ id, doc, atualizado_em })), chats: [], mensagens: [] };
fs.writeFileSync(path.join(DATA, 'backups', 'automatico-2026-11-23.json.gz'), zlib.gzipSync(JSON.stringify(bk)));
const cfg = path.join(DATA, '..', 'crm-telas-config.json');
fs.writeFileSync(cfg, JSON.stringify({ supabaseUrl: nuvem.url, supabaseKey: 'chave-publica-teste' }));
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(AQUI, '..', 'app', 'server.mjs')], {
  env: { ...process.env, CRM_DATA: DATA, CRM_PORT: String(PORTA), CRM_SEM_WHATSAPP: '1', CRM_TESTE: '1', CRM_TESTE_PASTA: path.join(DATA, '..', 'crm-telas-pendrive'), CRM_CONFIG: cfg }, stdio: 'inherit'
});
console.log(`Teste: http://127.0.0.1:${PORTA}  dados em ${DATA}`);
srv.on('exit', () => { nuvem.fechar(); process.exit(0); });
