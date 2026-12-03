// Senha do CRM: uma só, definida no primeiro acesso. Guardada só como hash scrypt (nunca o texto).
// Código de recuperação: mostrado uma vez, também guardado só como hash. Tentativas erradas esperam cada vez mais.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { lerMeta, gravarMeta } from './banco.mjs';

const scrypt = promisify(crypto.scrypt);
const N = 16384, R = 8, P = 1, TAM = 64;
export const SENHA_MIN = 6;

export async function hashSegredo(segredo) {
  const sal = crypto.randomBytes(16);
  const h = await scrypt(String(segredo).normalize('NFC'), sal, TAM, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return ['scrypt', N, R, P, sal.toString('base64'), h.toString('base64')].join('$');
}
export async function confere(segredo, guardado) {
  const p = String(guardado || '').split('$');
  if (p.length !== 6 || p[0] !== 'scrypt') return false;
  const [, n, r, pp, sal, hash] = p;
  const esperado = Buffer.from(hash, 'base64');
  const h = await scrypt(String(segredo).normalize('NFC'), Buffer.from(sal, 'base64'), esperado.length, { N: Number(n), r: Number(r), p: Number(pp), maxmem: 64 * 1024 * 1024 });
  return h.length === esperado.length && crypto.timingSafeEqual(h, esperado);
}

// Código fácil de digitar: 16 letras/números sem os que confundem (0/O, 1/I/L).
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function novoCodigo() {
  const b = crypto.randomBytes(16);
  let s = '';
  for (let i = 0; i < 16; i++) s += ALFABETO[b[i] % ALFABETO.length];
  return s.match(/.{4}/g).join('-');
}
export function limparCodigo(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); }
function codigoNormal(c) { return limparCodigo(c).replace(/0/g, 'O').replace(/1/g, 'I'); }

export function temSenha(db) { return !!lerMeta(db, 'senha_hash'); }

// Limite de tentativas: 5 livres; depois espera 30 s, 1 min, 2 min... até 15 min. Vale também depois de reabrir o CRM.
export function espera(db) {
  const ate = Number(lerMeta(db, 'senha_bloqueio_ate', '0')) || 0;
  return Math.max(0, ate - Date.now());
}
function errou(db) {
  const n = (Number(lerMeta(db, 'senha_erros', '0')) || 0) + 1;
  gravarMeta(db, 'senha_erros', n);
  if (n >= 5) gravarMeta(db, 'senha_bloqueio_ate', Date.now() + Math.min(15 * 60000, 30000 * 2 ** (n - 5)));
  return n;
}
function acertou(db) { gravarMeta(db, 'senha_erros', 0); gravarMeta(db, 'senha_bloqueio_ate', 0); }

export function validarNova(senha, confirmar) {
  const s = String(senha || '');
  if (s.length < SENHA_MIN) return `A senha precisa ter pelo menos ${SENHA_MIN} letras ou números.`;
  if (s.length > 200) return 'Senha grande demais.';
  if (confirmar !== undefined && s !== String(confirmar || '')) return 'As duas senhas não são iguais. Digite de novo.';
  return '';
}

// Define a senha (primeiro acesso ou troca) e gera um código de recuperação novo. Devolve o código.
export async function definirSenha(db, senha) {
  const codigo = novoCodigo();
  const [hs, hc] = await Promise.all([hashSegredo(senha), hashSegredo(codigoNormal(codigo))]);
  gravarMeta(db, 'senha_hash', hs);
  gravarMeta(db, 'recuperacao_hash', hc);
  gravarMeta(db, 'senha_definida_em', new Date().toISOString());
  acertou(db);
  return codigo;
}
export async function novoCodigoRecuperacao(db) {
  const codigo = novoCodigo();
  gravarMeta(db, 'recuperacao_hash', await hashSegredo(codigoNormal(codigo)));
  return codigo;
}

// Devolve { ok } ou { erro, espera }.
export async function entrar(db, senha) {
  const w = espera(db);
  if (w) return { erro: 'Muitas tentativas erradas.', espera: w };
  if (await confere(String(senha || ''), lerMeta(db, 'senha_hash'))) { acertou(db); return { ok: true }; }
  const n = errou(db), w2 = espera(db);
  return { erro: w2 ? 'Senha incorreta. Muitas tentativas erradas.' : `Senha incorreta.${n >= 3 ? ' Esqueceu? Use “Esqueci a senha”.' : ''}`, espera: w2 };
}

// Recuperar: aceita o código de recuperação ou o código de uso único criado neste computador.
export async function recuperar(db, codigo, codigoLocal) {
  const w = espera(db);
  if (w) return { erro: 'Muitas tentativas erradas.', espera: w };
  const limpo = codigoNormal(codigo);
  let ok = !!limpo && await confere(limpo, lerMeta(db, 'recuperacao_hash'));
  if (!ok && codigoLocal && codigoLocal.ate > Date.now() && limpo && limpo === codigoNormal(codigoLocal.codigo)) ok = true;
  if (ok) { acertou(db); return { ok: true }; }
  errou(db);
  return { erro: 'Código incorreto. Confira as letras e os números.', espera: espera(db) };
}
