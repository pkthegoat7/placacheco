// Cópia do banco antes de instalar uma versão nova. O programa roda isto com o servidor já fechado;
// se der erro (código de saída diferente de zero), a atualização não é instalada.
import fs from 'node:fs';
import path from 'node:path';
import * as B from './banco.mjs';
import * as BK from './backup.mjs';

const DATA = process.env.CRM_DATA;
if (!DATA) throw new Error('Falta a pasta de dados (CRM_DATA).');
const arquivo = path.join(DATA, B.ARQ_BANCO);
if (fs.existsSync(arquivo)) {
  const db = B.abrir(arquivo);
  try { BK.fazerBackup(db, DATA, 'antes-de-atualizar', { soPadrao: true }); }
  finally { db.close(); }
}
