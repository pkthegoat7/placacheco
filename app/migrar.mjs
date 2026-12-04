// Primeira abertura do PlacaCheco num computador que usava o "CRM Placas Kanban": COPIA os dados antigos
// (nunca move, altera nem apaga). O servidor chama isto já dono da porta 3428, a mesma do programa antigo,
// então o antigo não está gravando. Tudo é preparado numa pasta à parte; o banco entra por último e é ele que
// marca a cópia como completa: se algo interromper, na próxima abertura começa de novo.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as B from './banco.mjs';
import * as BK from './backup.mjs';

export const BANCO_ANTIGO = 'crm-placas-kanban.db';
// Não vão junto: registros de erro, o código de recuperação de senha e o banco (copiado à parte).
const FORA = /^(logs|RECUPERAR-SENHA\.txt|crm-placas-kanban\.db.*)$|\.tmp$/i;
const ABERTO = 'O programa antigo está aberto. Feche o CRM Placas Kanban e abra o PlacaCheco de novo.';

export function precisaCopiar(antiga, DATA) {
  return !fs.existsSync(path.join(DATA, B.ARQ_BANCO)) && fs.existsSync(path.join(antiga, BANCO_ANTIGO));
}

function marca(arquivo) {
  try { const s = fs.statSync(arquivo); return `${s.size}:${s.mtimeMs}`; } catch { return ''; }
}
// Cópia própria (em vez de fs.cpSync) para valer com acentos no nome do usuário; mantém as datas dos arquivos.
function copiar(origem, destino) {
  const s = fs.statSync(origem);
  if (s.isDirectory()) {
    fs.mkdirSync(destino, { recursive: true });
    for (const n of fs.readdirSync(origem)) if (!n.endsWith('.tmp')) copiar(path.join(origem, n), path.join(destino, n));
  } else {
    fs.copyFileSync(origem, destino);
    fs.utimesSync(destino, s.atime, s.mtime);
  }
}
// O antivírus às vezes segura um arquivo recém-copiado por um instante.
function renomear(de, para) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(de, para); }
    catch (e) {
      if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}
// O que já estiver no destino nunca é apagado: pasta vazia sai, o resto ganha outro nome.
function liberar(destino) {
  if (!fs.existsSync(destino)) return;
  if (fs.statSync(destino).isDirectory() && !fs.readdirSync(destino).length) fs.rmdirSync(destino);
  else renomear(destino, `${destino}.antes-da-copia-${Date.now()}`);
}

export function copiarDados(antiga, DATA) {
  const preparo = path.join(DATA, '.copiando'), itens = path.join(preparo, 'itens'), banco = path.join(preparo, 'banco.db');
  fs.rmSync(preparo, { recursive: true, force: true }); // só sobra de uma cópia nossa que não terminou
  fs.mkdirSync(itens, { recursive: true });

  // O banco vai byte a byte junto com o -wal, sem abrir o original; quem junta os dois é o SQLite, na cópia.
  const origem = path.join(antiga, BANCO_ANTIGO), partes = [origem, origem + '-wal'];
  const antes = partes.map(marca);
  fs.copyFileSync(origem, banco);
  if (antes[1]) fs.copyFileSync(partes[1], banco + '-wal');
  for (const n of fs.readdirSync(antiga)) if (!FORA.test(n)) copiar(path.join(antiga, n), path.join(itens, n));
  if (partes.map(marca).join('|') !== antes.join('|')) throw new Error(ABERTO);

  const db = new DatabaseSync(banco);
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;'); }
  finally { db.close(); }
  const conferido = BK.conferirArquivoDb(banco);
  if (conferido.erro) throw new Error(conferido.erro);

  for (const n of fs.readdirSync(itens)) {
    liberar(path.join(DATA, n));
    renomear(path.join(itens, n), path.join(DATA, n));
  }
  const final = path.join(DATA, B.ARQ_BANCO);
  for (const s of ['-wal', '-shm']) liberar(final + s);
  renomear(banco, final);
  fs.rmSync(preparo, { recursive: true, force: true });
  return conferido.info;
}
