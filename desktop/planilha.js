// 2.9.6 (modo dono): lê e grava planilhas para o catálogo oficial, sem biblioteca externa.
// - escreverXlsx(colunas, linhas): .xlsx de uma aba (cabeçalho em negrito, congelado e com filtro).
// - lerPlanilha(buffer, nome): .xlsx (primeira aba) ou .csv (separador ; , ou tab) → {colunas, linhas:[{coluna:valor}]}.
// Teste: desktop/test/test-admin-catalogo.js (dados inventados).
const zlib = require('zlib');

// ------------------------------------------------------------------ zip (só o necessário para .xlsx)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function zipar(arquivos) {
  const partes = [], central = [];
  let pos = 0;
  for (const [nome, conteudo] of arquivos) {
    const dados = Buffer.isBuffer(conteudo) ? conteudo : Buffer.from(conteudo, 'utf8');
    const comp = zlib.deflateRawSync(dados);
    const n = Buffer.from(nome, 'utf8'), crc = crc32(dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(dados.length, 22); local.writeUInt16LE(n.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(dados.length, 24); cen.writeUInt16LE(n.length, 28); cen.writeUInt32LE(pos, 42);
    partes.push(local, n, comp); central.push(cen, n);
    pos += local.length + n.length + comp.length;
  }
  const cd = Buffer.concat(central), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(cd.length, 12); fim.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, cd, fim]);
}

function deszipar(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('A planilha não é um .xlsx válido.');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const saida = new Map();
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('A planilha está corrompida.');
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const nome = buf.toString('utf8', p + 46, p + 46 + nl);
    const ini = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const dados = buf.subarray(ini, ini + tam);
    saida.set(nome, () => metodo === 0 ? dados : zlib.inflateRawSync(dados));
    p += 46 + nl + el + cl;
  }
  return saida;
}

// ------------------------------------------------------------------ XML
const esc = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const desesc = s => String(s).replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, h, d, n) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(Number(d)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[n.toLowerCase()]);
const letra = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const indice = ref => { let n = 0; for (const ch of String(ref).replace(/\d+$/, '').toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const textoDe = xml => [...String(xml).matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => desesc(m[1])).join('');

function escreverXlsx(colunas, linhas, { aba = 'Catálogo', larguras = {} } = {}) {
  const celula = (valor, col, lin, estilo) => {
    const ref = letra(col) + lin;
    if (valor === null || valor === undefined || valor === '') return '';
    if (typeof valor === 'number' && Number.isFinite(valor)) return `<c r="${ref}"${estilo}><v>${valor}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${estilo}><is><t xml:space="preserve">${esc(valor)}</t></is></c>`;
  };
  const linhasXml = [`<row r="1">${colunas.map((c, i) => celula(c, i, 1, ' s="1"')).join('')}</row>`];
  linhas.forEach((linha, n) => linhasXml.push(`<row r="${n + 2}">${colunas.map((c, i) => celula(linha[c], i, n + 2, '')).join('')}</row>`));
  const ultima = letra(colunas.length - 1) + (linhas.length + 1);
  const cols = colunas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${larguras[c] || Math.min(60, Math.max(10, c.length + 4))}" customWidth="1"/>`).join('');
  const nomeAba = esc(String(aba).slice(0, 31));
  return zipar([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nomeAba}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${nomeAba.replace(/'/g, "''")}'!$A$1:$${letra(colunas.length - 1)}$${linhas.length + 1}</definedName></definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>'],
    ['xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${linhasXml.join('')}</sheetData><autoFilter ref="A1:${ultima}"/></worksheet>`],
  ]);
}

function lerXlsx(buf) {
  const zip = deszipar(buf);
  const ler = nome => { const f = zip.get(nome); return f ? f().toString('utf8') : ''; };
  const compartilhadas = [...ler('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => textoDe(m[1]));
  // primeira aba na ordem do workbook
  let alvo = 'xl/worksheets/sheet1.xml';
  const primeira = ler('xl/workbook.xml').match(/<sheet\b[^>]*\br:id="([^"]+)"/);
  if (primeira) {
    const rel = ler('xl/_rels/workbook.xml.rels').match(new RegExp(`<Relationship\\b[^>]*Id="${primeira[1]}"[^>]*>`));
    const t = rel && rel[0].match(/Target="([^"]+)"/);
    if (t) alvo = t[1].startsWith('/') ? t[1].slice(1) : 'xl/' + t[1].replace(/^\.\//, '');
  }
  if (!zip.has(alvo)) alvo = [...zip.keys()].find(k => /^xl\/worksheets\/[^/]+\.xml$/.test(k)) || alvo;
  const xml = ler(alvo);
  if (!xml) throw new Error('A planilha não tem nenhuma aba com dados.');
  const grade = [];
  for (const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const linha = [];
    let col = 0;
    for (const c of String(row[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], corpo = c[2] || '';
      const r = attrs.match(/\br="([A-Z]+)\d*"/i);
      if (r) col = indice(r[1]);
      const t = (attrs.match(/\bt="([^"]+)"/) || [])[1] || 'n';
      const v = corpo.match(/<v>([\s\S]*?)<\/v>/);
      let valor = '';
      if (t === 's') valor = compartilhadas[Number(v && v[1])] ?? '';
      else if (t === 'inlineStr') valor = textoDe(corpo);
      else if (t === 'b') valor = v && v[1] === '1' ? 'VERDADEIRO' : 'FALSO';
      else valor = v ? desesc(v[1]) : '';
      linha[col++] = valor;
    }
    grade.push(Array.from(linha, x => x ?? ''));
  }
  return grade;
}

function lerCsv(texto) {
  texto = String(texto).replace(/^﻿/, '');
  const primeira = texto.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].map(s => [s, primeira.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const grade = [];
  let linha = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += ch;
    } else if (ch === '"' && campo === '') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); grade.push(linha); linha = []; campo = '';
    } else campo += ch;
  }
  if (campo !== '' || linha.length) { linha.push(campo); grade.push(linha); }
  return grade;
}

// Planilha → {colunas, linhas}. A primeira linha que tiver algum texto é o cabeçalho; linhas vazias são puladas.
function lerPlanilha(buf, nome = '') {
  const csv = /\.(?:csv|txt|tsv)$/i.test(nome) || (buf.length >= 2 && !(buf[0] === 0x50 && buf[1] === 0x4b));
  const grade = (csv ? lerCsv(buf.toString('utf8')) : lerXlsx(buf)).map(l => l.map(v => String(v ?? '').trim()));
  const ini = grade.findIndex(l => l.some(Boolean));
  if (ini < 0) return { colunas: [], linhas: [] };
  const colunas = grade[ini].map((c, i) => c || 'Coluna ' + letra(i));
  const linhas = [];
  for (const l of grade.slice(ini + 1)) {
    if (!l.some(Boolean)) continue;
    const obj = {};
    colunas.forEach((c, i) => { obj[c] = l[i] ?? ''; });
    linhas.push(obj);
  }
  return { colunas, linhas };
}

module.exports = { escreverXlsx, lerPlanilha, lerXlsx, lerCsv, _zip: { zipar, deszipar, crc32 } };
