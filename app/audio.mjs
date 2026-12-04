// Nota de voz: o WebView2 grava em WebM/Opus, e o WhatsApp só toca como nota de voz em OGG/Opus.
// O som já é Opus nos dois: aqui só se troca a "embalagem", sem recodificar e sem programa externo.

/* ---------- Leitura do WebM (EBML) ---------- */
// Elementos em que se entra para procurar o que interessa (valem também com tamanho "desconhecido").
const ENTRAR = new Set([0x18538067 /* Segment */, 0x1F43B675 /* Cluster */, 0x1654AE6B /* Tracks */, 0xAE /* TrackEntry */, 0xA0 /* BlockGroup */]);
const CODEC_PRIVATE = 0x63A2, SIMPLE_BLOCK = 0xA3, BLOCK = 0xA1;

// Número de tamanho variável do EBML: os zeros à esquerda do 1º byte dizem quantos bytes tem.
function vint(buf, pos, manterMarca) {
  const primeiro = buf[pos];
  if (!primeiro) return null;
  const n = Math.clz32(primeiro) - 23;
  if (pos + n > buf.length) return null;
  let v = manterMarca ? primeiro : primeiro & (0xFF >> n), tudoUm = !manterMarca && v === (0xFF >> n);
  for (let i = 1; i < n; i++) { v = v * 256 + buf[pos + i]; if (buf[pos + i] !== 0xFF) tudoUm = false; }
  return { v, n, desconhecido: tudoUm };
}

export function lerWebm(buf) {
  if (buf.length < 4 || buf.readUInt32BE(0) !== 0x1A45DFA3) throw new Error('não é um WebM');
  const pacotes = [];
  let cabecalho = null, pos = 0;
  while (pos < buf.length) {
    const id = vint(buf, pos, true); if (!id) break;
    const tam = vint(buf, pos + id.n, false); if (!tam) break;
    const ini = pos + id.n + tam.n;
    if (ENTRAR.has(id.v)) { pos = ini; continue; }
    if (tam.desconhecido) throw new Error('WebM inesperado');
    const fim = ini + tam.v;
    if (fim > buf.length) break; // gravação cortada no fim: fica o que veio inteiro
    if (id.v === CODEC_PRIVATE) cabecalho = buf.subarray(ini, fim);
    else if (id.v === SIMPLE_BLOCK || id.v === BLOCK) {
      const faixa = vint(buf, ini, false);
      const flags = faixa ? buf[ini + faixa.n + 2] : undefined;
      if (flags === undefined || (flags & 0x06)) throw new Error('WebM com blocos agrupados não é aceito');
      const dados = buf.subarray(ini + faixa.n + 3, fim);
      if (dados.length) pacotes.push(dados);
    }
    pos = fim;
  }
  if (!cabecalho || cabecalho.subarray(0, 8).toString('latin1') !== 'OpusHead') throw new Error('o áudio não é Opus');
  if (!pacotes.length) throw new Error('a gravação está vazia');
  return { cabecalho, pacotes };
}

/* ---------- Opus ---------- */
// Duração de um pacote, em amostras a 48 kHz (RFC 6716, byte TOC).
export function amostrasOpus(pacote) {
  const config = pacote[0] >> 3, codigo = pacote[0] & 3;
  const quadro = config < 12 ? [480, 960, 1920, 2880][config % 4] : config < 16 ? [480, 960][config % 2] : [120, 240, 480, 960][config % 4];
  return quadro * (codigo === 0 ? 1 : codigo === 3 ? (pacote[1] || 0) & 0x3F : 2);
}
// Reserva para quando a tela não manda a onda (64 barras de 0 a 100). Não decodifica o som: usa o tamanho dos
// pacotes, que só varia no Opus de taxa variável; em taxa constante a onda sai reta.
function ondaDe(pacotes, barras = 64) {
  const pesos = pacotes.map((p) => p.length / Math.max(1, amostrasOpus(p)));
  const min = pesos.reduce((a, b) => Math.min(a, b), Infinity), max = pesos.reduce((a, b) => Math.max(a, b), 0);
  return Uint8Array.from({ length: barras }, (_, i) => {
    const de = Math.floor((i * pesos.length) / barras), ate = Math.max(de + 1, Math.floor(((i + 1) * pesos.length) / barras));
    const parte = pesos.slice(de, ate);
    const media = parte.reduce((a, b) => a + b, 0) / parte.length;
    return max > min ? Math.round(((media - min) / (max - min)) * 100) : 50;
  });
}

/* ---------- Escrita do OGG ---------- */
const TABELA_CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24;
  for (let k = 0; k < 8; k++) r = (r & 0x80000000) ? (r << 1) ^ 0x04C11DB7 : r << 1;
  return r >>> 0;
});
export function crcOgg(buf) { let c = 0; for (const b of buf) c = ((c << 8) ^ TABELA_CRC[(c >>> 24) ^ b]) >>> 0; return c; }

const SERIE = 0x50434B31;
function pagina(pacotes, { tipo = 0, granulo = 0, seq }) {
  const lacos = [];
  for (const p of pacotes) { for (let n = p.length; ; n -= 255) { lacos.push(Math.min(n, 255)); if (n < 255) break; } }
  const cab = Buffer.alloc(27 + lacos.length);
  cab.write('OggS', 0, 'latin1');
  cab[5] = tipo;
  cab.writeBigUInt64LE(BigInt(granulo), 6);
  cab.writeUInt32LE(SERIE, 14);
  cab.writeUInt32LE(seq, 18);
  cab[26] = lacos.length;
  Buffer.from(lacos).copy(cab, 27);
  const toda = Buffer.concat([cab, ...pacotes]);
  toda.writeUInt32LE(crcOgg(toda), 22);
  return toda;
}
const lacosDe = (p) => Math.floor(p.length / 255) + 1;

// Devolve { ogg, segundos, onda }.
export function webmParaOgg(buf) {
  const { cabecalho, pacotes } = lerWebm(buf);
  const nome = Buffer.from('PlacaCheco', 'utf8'), tags = Buffer.alloc(16 + nome.length);
  tags.write('OpusTags', 0, 'latin1'); tags.writeUInt32LE(nome.length, 8); nome.copy(tags, 12);
  const paginas = [pagina([cabecalho], { tipo: 2, seq: 0 }), pagina([tags], { seq: 1 })];
  let grupo = [], lacos = 0, total = 0, seq = 2;
  for (let i = 0; i < pacotes.length; i++) {
    const p = pacotes[i];
    if (lacosDe(p) > 255) throw new Error('pacote de áudio grande demais');
    grupo.push(p); lacos += lacosDe(p); total += amostrasOpus(p);
    const prox = pacotes[i + 1];
    if (!prox || grupo.length >= 50 || lacos + lacosDe(prox) > 255) {
      paginas.push(pagina(grupo, { tipo: prox ? 0 : 4, granulo: total, seq: seq++ }));
      grupo = []; lacos = 0;
    }
  }
  const preSkip = cabecalho.length >= 12 ? cabecalho.readUInt16LE(10) : 0;
  return { ogg: Buffer.concat(paginas), segundos: Math.max(1, Math.round(Math.max(0, total - preSkip) / 48000)), onda: ondaDe(pacotes) };
}
