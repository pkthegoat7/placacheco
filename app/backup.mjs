// Cópias de segurança do banco local: arquivo .db completo e consistente (VACUUM INTO), feito com o CRM aberto.
// Vai sempre para a pasta de backups deste PC e, se escolhida, também para outra pasta (outro disco, pendrive).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { lerMeta, gravarMeta } from './banco.mjs';

export const MANTER_AUTOMATICOS = 14;
// Nomes próprios: um pendrive usado também pelo CRM Placas nunca mistura (nem gira) as cópias dos dois.
export const SUBPASTA_EXTERNA = 'PlacaCheco backup';
// O programa chamava-se "CRM Placas Kanban": as cópias feitas naquela época continuam na lista e restauráveis.
const SUBPASTA_ANTIGA = 'CRM Placas Kanban backup';
const PREFIXO = '(?:placacheco|crm-placas-kanban)';
const RE_AUTO = /^placacheco-auto-\d{4}-\d{2}-\d{2}_\d{6}\.db$/;

export function pastaPadrao(DATA) { return path.join(DATA, 'backups'); }
export function pastaExterna(db) { const p = lerMeta(db, 'backup_pasta', ''); return p ? path.join(p, SUBPASTA_EXTERNA) : ''; }
function pastaAntiga(db) { const p = lerMeta(db, 'backup_pasta', ''); return p ? path.join(p, SUBPASTA_ANTIGA) : ''; }

function carimbo(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// Copia o banco para um arquivo e confere a cópia antes de dar o nome final.
function copiarPara(db, pasta, nome) {
  fs.mkdirSync(pasta, { recursive: true });
  const final = path.join(pasta, nome), tmp = final + '.tmp';
  fs.rmSync(tmp, { force: true });
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  const c = new DatabaseSync(tmp, { readOnly: true });
  try { const r = c.prepare('PRAGMA quick_check').get(); if (Object.values(r)[0] !== 'ok') throw new Error('a cópia saiu com defeito'); }
  finally { c.close(); }
  fs.renameSync(tmp, final);
  return final;
}
function girar(pasta) {
  try {
    const autos = fs.readdirSync(pasta).filter((n) => RE_AUTO.test(n)).sort();
    for (const n of autos.slice(0, -MANTER_AUTOMATICOS)) fs.rmSync(path.join(pasta, n), { force: true });
  } catch {}
}
// Arquivos de mídia já baixados (fotos, áudios) também vão para a pasta externa. Só acrescenta, nunca apaga.
function espelharMidia(origem, destino) {
  let n = 0;
  try {
    fs.mkdirSync(destino, { recursive: true });
    const ja = new Set(fs.readdirSync(destino));
    for (const a of fs.readdirSync(origem)) {
      if (ja.has(a) || a.endsWith('.tmp')) continue;
      fs.copyFileSync(path.join(origem, a), path.join(destino, a)); n++;
    }
  } catch (e) { return { erro: e?.message, n }; }
  return { n };
}

// tipo: 'auto' | 'manual' | 'antes-de-restaurar' | 'antes-de-atualizar'. Devolve { arquivo, externo, erroExterno }.
export function fazerBackup(db, DATA, tipo = 'auto', { soPadrao = false } = {}) {
  const nome = `placacheco-${tipo}-${carimbo()}.db`;
  const arquivo = copiarPara(db, pastaPadrao(DATA), nome);
  if (tipo === 'auto') girar(pastaPadrao(DATA));
  const agora = new Date().toISOString();
  if (!tipo.startsWith('antes-de-')) gravarMeta(db, 'backup_ultimo', agora);
  let externo = '', erroExterno = '';
  const ext = soPadrao ? '' : pastaExterna(db);
  if (ext) {
    try {
      if (!fs.existsSync(path.dirname(ext))) throw new Error('pasta não encontrada');
      externo = copiarPara(db, ext, nome);
      if (tipo === 'auto') girar(ext);
      espelharMidia(path.join(DATA, 'midia'), path.join(ext, 'midia'));
      gravarMeta(db, 'backup_ultimo_externo', agora);
      gravarMeta(db, 'backup_erro_externo', null);
    } catch (e) {
      erroExterno = e?.code === 'ENOENT' || /não encontrada/.test(e?.message) ? 'A pasta de backup escolhida não está disponível (pendrive ou disco desconectado?).' : 'Não consegui gravar na pasta de backup escolhida: ' + (e?.message || e);
      gravarMeta(db, 'backup_erro_externo', erroExterno);
    }
  }
  return { arquivo, externo, erroExterno };
}

export function precisaBackupAutomatico(db, horas = 24) {
  const u = Date.parse(lerMeta(db, 'backup_ultimo', '') || '') || 0;
  return Date.now() - u > horas * 3600000;
}

export function listar(db, DATA) {
  const saida = [];
  const ler = (pasta, onde) => {
    try {
      for (const n of fs.readdirSync(pasta)) {
        if (!/\.(db|json\.gz|json)$/i.test(n)) continue;
        const st = fs.statSync(path.join(pasta, n));
        if (!st.isFile()) continue;
        const e = (t) => new RegExp(`^${PREFIXO}-${t}-`).test(n);
        const tipo = e('auto') ? 'automatico' : e('manual') ? 'manual' : e('antes-de-restaurar') ? 'antes' : e('antes-de-atualizar') ? 'atualizacao' : 'outro';
        saida.push({ nome: n, onde, tipo, formato: n.endsWith('.db') ? 'db' : 'json', ts: st.mtimeMs, tamanho: st.size });
      }
    } catch {}
  };
  ler(pastaPadrao(DATA), 'padrao');
  const ext = pastaExterna(db);
  if (ext) { ler(ext, 'externa'); ler(pastaAntiga(db), 'externa-antiga'); }
  return saida.sort((a, b) => b.ts - a.ts);
}
export function caminhoDaLista(db, DATA, onde, nome) {
  const pasta = onde === 'externa' ? pastaExterna(db) : onde === 'externa-antiga' ? pastaAntiga(db) : pastaPadrao(DATA);
  if (!pasta || path.basename(String(nome || '')) !== nome || !/\.(db|json\.gz|json)$/i.test(nome)) return '';
  const arq = path.join(pasta, nome);
  return fs.existsSync(arq) ? arq : '';
}

// Confere um arquivo .db antes de restaurar. Devolve { info } ou { erro }.
export function conferirArquivoDb(arquivo) {
  let c;
  try {
    const cab = Buffer.alloc(16); const fd = fs.openSync(arquivo, 'r'); try { fs.readSync(fd, cab, 0, 16, 0); } finally { fs.closeSync(fd); }
    if (cab.toString('latin1') !== 'SQLite format 3\u0000') return { erro: 'Este arquivo não é uma cópia do PlacaCheco.' };
    c = new DatabaseSync(arquivo, { readOnly: true });
    const ok = Object.values(c.prepare('PRAGMA integrity_check').get())[0];
    if (ok !== 'ok') return { erro: 'Esta cópia está danificada e não pode ser usada.' };
    const tem = (t) => !!c.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
    if (!['meta', 'placas', 'chats', 'mensagens'].every(tem)) return { erro: 'Este arquivo não é uma cópia desta versão do PlacaCheco.' };
    const meta = (k) => c.prepare('SELECT valor FROM meta WHERE chave = ?').get(k)?.valor || '';
    if (meta('modo') !== 'local') return { erro: 'Este arquivo não é uma cópia desta versão do PlacaCheco.' };
    const n = (t) => c.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
    // Cópia vinda do CRM Placas (sem pedidos) é aceita: na restauração os pedidos atuais são mantidos.
    const temPedidos = tem('pedidos');
    const pedidos = temPedidos ? c.prepare('SELECT COUNT(*) AS n FROM pedidos WHERE excluido_em IS NULL').get().n : 0;
    return { info: { pedidos, temPedidos, placas: n('placas'), conversas: n('chats'), mensagens: n('mensagens'), empresa: meta('empresa'), exportado_em: new Date(fs.statSync(arquivo).mtimeMs).toISOString(), formato: 'db' } };
  } catch (e) { return { erro: 'Não consegui ler esta cópia: ' + (e?.message || e) }; }
  finally { try { c?.close(); } catch {} }
}

// Lê um backup .json / .json.gz (deste app ou do CRM Placas).
export function lerArquivoBackup(buf) {
  try {
    const txt = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('utf8');
    const b = JSON.parse(txt);
    if (b?.formato !== 'crm-placas-backup' || !Array.isArray(b.placas)) return { erro: 'Este arquivo não é um backup do PlacaCheco.' };
    return { b };
  } catch { return { erro: 'Não consegui ler este arquivo de backup.' }; }
}
