// Abre o PlacaCheco numa porta e pasta de TESTE, sem WhatsApp e com pedidos fictícios, para conferir as telas.
// Uso: app\node.exe testes\demo-telas.mjs [pasta] [porta]   (a senha é criada na própria tela)
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as B from '../app/banco.mjs';
import * as P from '../app/pedidos.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.argv[2] || path.join(AQUI, '..', '..', 'crm-telas-teste');
const PORTA = Number(process.argv[3]) || 3519;
fs.mkdirSync(DATA, { recursive: true });
const arquivo = path.join(DATA, B.ARQ_BANCO);
if (!fs.existsSync(arquivo)) { // pasta já usada fica como está
  B.criarVazio(arquivo);
  const db = B.abrir(arquivo);
  P.COLUNAS.forEach((coluna, c) => {
    for (let i = 0; i < 3; i++) P.criar(db, { placa: `TST${c}A${i}0`, revenda: 'Revenda ' + (i + 1), telefone: '3199999000' + i, restricao: i % 2 ? 'ws' : 'web', custo: 5000, pago: 12000 + i * 1000, repasse: i ? 1500 : null, coluna }, { nome: 'Você' });
  });
  db.close();
}
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(AQUI, '..', 'app', 'server.mjs')], {
  env: { ...process.env, CRM_DATA: DATA, CRM_PORT: String(PORTA), CRM_SEM_WHATSAPP: '1', CRM_TESTE: '1', CRM_TESTE_PASTA: path.join(DATA, '..', 'crm-telas-pendrive') }, stdio: 'inherit'
});
console.log(`Teste: http://127.0.0.1:${PORTA}  dados em ${DATA}`);
srv.on('exit', () => process.exit(0));
