// Reconhece placas em um texto: ABC1234, ABC-1234, ABC 1234, ABC.1234, ABC1D23, ABC-1D23, ABC 1D23.
// O mesmo arquivo é usado pela tela e pelo servidor.
(function (raiz) {
  // Palavras comuns que, seguidas de um número, parecem placa: "por 1500", "ano 2024", "tel 1234".
  // Só valem quando há separador. Colado, como POR1500, é tratado como placa.
  var PALAVRAS = ('ABR AGO ANO FEV JAN JUL JUN MAI MAR NOV OUT SET ACH AOS ATE BOA BOM BOX CEL CEP CNH COD COM CPF CRV DAR DAS DDD DEZ DIA DOC DOS ELA ELE FAX FAZ FIZ FOI ' +
    'HRS IPV KMS LOT MAS MEI MES MEU MIL MIN NAO NAS NFE NOS NRO NUM PAG PAZ PIX POR PRA PRO QTD QUE REF RGS SAO SEG SEM SEU SIM SMS ' +
    'SUA TAX TEL TEM TOP UMA UNS VAI VAL VEM VER VEZ VIA VOU WPP ZAP').split(' ');
  var TRECHOS_FORA = /(?:https?:\/\/|www\.)\S+|\S+@\S+/gi;

  function acharPlacas(texto) {
    var original = String(texto || '');
    // Links e e-mails viram espaços do mesmo tamanho, para as posições continuarem certas.
    var limpo = original.replace(TRECHOS_FORA, function (t) { return new Array(t.length + 1).join(' '); });
    var re = /(?<![A-Za-zÀ-ÿ0-9])([A-Za-z]{3})([ \t .\-–—]{0,3})(\d[A-Za-z0-9]\d{2})(?![A-Za-zÀ-ÿ0-9])(?![.\-]?\d)/g;
    var achadas = [], m;
    while ((m = re.exec(limpo))) {
      var letras = m[1].toUpperCase();
      if (m[2] && PALAVRAS.indexOf(letras) >= 0) continue;
      achadas.push({ inicio: m.index, fim: m.index + m[0].length, original: m[0], placa: letras + m[3].toUpperCase() });
    }
    return achadas;
  }
  raiz.acharPlacas = acharPlacas;
})(typeof window !== 'undefined' ? window : globalThis);
