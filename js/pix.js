/* Pix "copia e cola" estático (BR Code / EMV MPM), padrão do Banco Central. */
(function () {
  'use strict';

  const PLACEHOLDER = /COLOQUE|SUA-CHAVE|^\s*$/i;

  function semAcento(texto, max) {
    return String(texto || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9 .,\-\/]/g, '')
      .replace(/\s+/g, ' ').trim().slice(0, max);
  }

  // Deixa a chave no formato que o Pix espera.
  function normalizarChave(chave) {
    let k = String(chave || '').trim();
    if (k.includes('@')) return k.toLowerCase();
    if (k.startsWith('+')) return '+' + k.replace(/\D/g, '');
    if (/^[\d.\-\/\s]+$/.test(k)) return k.replace(/\D/g, '');
    return k;
  }

  function campo(id, valor) {
    const v = String(valor);
    if (v.length > 99) throw new Error('Campo ' + id + ' longo demais');
    return id + String(v.length).padStart(2, '0') + v;
  }

  // CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido pelo BR Code.
  function crc16(texto) {
    let crc = 0xffff;
    for (let i = 0; i < texto.length; i++) {
      crc ^= texto.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
      crc &= 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  /**
   * Gera o código "copia e cola".
   * @param {{chave:string,nome:string,cidade:string,descricao?:string,valor?:number,txid?:string}} o
   */
  function brCode(o) {
    const chave = normalizarChave(o.chave);
    let conta = campo('00', 'br.gov.bcb.pix') + campo('01', chave);
    const desc = semAcento(o.descricao, 40);
    // A descrição só entra se couber no limite de 99 caracteres do campo 26.
    if (desc && conta.length + 4 + desc.length <= 99) conta += campo('02', desc);
    let p = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986');
    if (o.valor && o.valor > 0) p += campo('54', Number(o.valor).toFixed(2));
    p += campo('58', 'BR') + campo('59', semAcento(o.nome, 25) || 'LUME GAMES') +
      campo('60', semAcento(o.cidade, 15) || 'BRASIL') +
      campo('62', campo('05', (o.txid || '***').replace(/[^A-Za-z0-9*]/g, '').slice(0, 25) || '***'));
    p += '6304';
    return p + crc16(p);
  }

  function chaveConfigurada(chave) { return !PLACEHOLDER.test(String(chave || '')); }

  window.LumePix = { brCode, crc16, normalizarChave, chaveConfigurada };
})();
