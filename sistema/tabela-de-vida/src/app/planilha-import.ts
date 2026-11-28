/**
 * Leitura de arquivos de planilha (RF009) sem dependências externas.
 *
 * - CSV / TSV / TXT: decodificação UTF-8 (fallback Windows-1252) e separação
 *   por tabulação, ponto-e-vírgula ou vírgula, respeitando aspas.
 * - XLSX: o arquivo é um ZIP de XMLs (Office Open XML). O ZIP é lido pelo
 *   diretório central e as entradas são descompactadas com DecompressionStream;
 *   o XML é interpretado com DOMParser. Fórmulas usam o valor em cache salvo
 *   pelo Excel/Calc.
 *
 * O resultado (linhas × células) é convertido pelo `planilhaParaTextoImportacao`
 * para o mesmo formato de texto aceito pelo `parseTabularImportText`, de modo
 * que o usuário revise o conteúdo no modal antes de importar.
 */

export interface AbaPlanilha {
  nome: string;
  linhas: string[][];
}

const EXTENSOES_TEXTO = ['csv', 'tsv', 'txt'];
const EXTENSOES_XLSX = ['xlsx', 'xlsm'];

export const ACCEPT_ARQUIVOS_PLANILHA = '.csv,.tsv,.txt,.xlsx,.xlsm';

export async function lerArquivoPlanilha(file: File): Promise<AbaPlanilha[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const bytes = new Uint8Array(await file.arrayBuffer());

  if (EXTENSOES_XLSX.includes(ext) || ehZip(bytes)) {
    return lerXlsx(bytes);
  }
  if (ext === 'xls' || ext === 'ods') {
    throw new Error(
      `Formato .${ext} não suportado. Salve a planilha como .xlsx ou .csv e tente novamente.`,
    );
  }
  if (EXTENSOES_TEXTO.includes(ext) || ext === '') {
    return [{ nome: file.name, linhas: dividirTextoDelimitado(decodificarTexto(bytes)) }];
  }
  throw new Error(`Extensão ".${ext}" não reconhecida. Use CSV, TSV ou XLSX.`);
}

/* ------------------------------------------------------------------ */
/* Texto delimitado (CSV / TSV)                                        */
/* ------------------------------------------------------------------ */

export function decodificarTexto(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function dividirTextoDelimitado(texto: string): string[][] {
  const linhasBrutas = texto.replace(/\r\n?/g, '\n').split('\n');
  const amostra = linhasBrutas.find((l) => l.trim() !== '') ?? '';
  const delimitador = detectarDelimitador(amostra);

  return linhasBrutas.map((linha) =>
    delimitador ? dividirLinha(linha, delimitador) : linha.trim().split(/\s+/),
  );
}

function detectarDelimitador(linha: string): string | null {
  const candidatos = ['\t', ';', ','];
  let melhor: string | null = null;
  let melhorQtd = 0;
  for (const d of candidatos) {
    const qtd = dividirLinha(linha, d).length - 1;
    if (qtd > melhorQtd) {
      melhor = d;
      melhorQtd = qtd;
    }
  }
  return melhor;
}

function dividirLinha(linha: string, delimitador: string): string[] {
  const celulas: string[] = [];
  let atual = '';
  let emAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (emAspas) {
      if (ch === '"' && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else if (ch === '"') {
        emAspas = false;
      } else {
        atual += ch;
      }
    } else if (ch === '"' && atual.trim() === '') {
      emAspas = true;
      atual = '';
    } else if (ch === delimitador) {
      celulas.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  celulas.push(atual.trim());
  return celulas;
}

/* ------------------------------------------------------------------ */
/* XLSX (ZIP + XML)                                                    */
/* ------------------------------------------------------------------ */

function ehZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

async function lerZip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // End of Central Directory: últimos 22 bytes + comentário opcional (até 65535).
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Arquivo XLSX inválido ou corrompido (ZIP sem diretório central).');

  const totalEntradas = view.getUint16(eocd + 10, true);
  let ptr = view.getUint32(eocd + 16, true);
  const arquivos = new Map<string, Uint8Array>();
  const decoder = new TextDecoder();

  for (let n = 0; n < totalEntradas; n++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const metodo = view.getUint16(ptr + 10, true);
    const tamCompactado = view.getUint32(ptr + 20, true);
    const tamNome = view.getUint16(ptr + 28, true);
    const tamExtra = view.getUint16(ptr + 30, true);
    const tamComentario = view.getUint16(ptr + 32, true);
    const offsetLocal = view.getUint32(ptr + 42, true);
    const nome = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + tamNome));
    ptr += 46 + tamNome + tamExtra + tamComentario;

    if (!nome.endsWith('.xml') && !nome.endsWith('.rels')) continue;

    const inicioDados =
      offsetLocal + 30 + view.getUint16(offsetLocal + 26, true) + view.getUint16(offsetLocal + 28, true);
    const dados = bytes.subarray(inicioDados, inicioDados + tamCompactado);

    if (metodo === 0) {
      arquivos.set(nome, dados);
    } else if (metodo === 8) {
      arquivos.set(nome, await inflarRaw(dados));
    }
  }
  return arquivos;
}

async function inflarRaw(dados: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([dados as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function parseXml(bytes: Uint8Array | undefined): Document | null {
  if (!bytes) return null;
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  return doc.getElementsByTagName('parsererror').length > 0 ? null : doc;
}

function elementos(raiz: Document | Element, nomeLocal: string): Element[] {
  return Array.from(raiz.getElementsByTagNameNS('*', nomeLocal));
}

function filhos(el: Element, nomeLocal: string): Element[] {
  return Array.from(el.children).filter((c) => c.localName === nomeLocal);
}

function atributoRelId(el: Element): string | null {
  for (const attr of Array.from(el.attributes)) {
    if (attr.localName === 'id' && attr.namespaceURI?.includes('relationships')) return attr.value;
  }
  return null;
}

function resolverAlvo(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const partes = `xl/${target}`.split('/');
  const pilha: string[] = [];
  for (const p of partes) {
    if (p === '..') pilha.pop();
    else if (p !== '.') pilha.push(p);
  }
  return pilha.join('/');
}

function indiceColuna(ref: string): number {
  const letras = /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() ?? '';
  let idx = 0;
  for (const ch of letras) idx = idx * 26 + (ch.charCodeAt(0) - 64);
  return idx - 1;
}

function textoRico(el: Element): string {
  // Concatena os <t> ignorando a guia fonética (<rPh>).
  return elementos(el, 't')
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent ?? '')
    .join('');
}

export async function lerXlsx(bytes: Uint8Array): Promise<AbaPlanilha[]> {
  const zip = await lerZip(bytes);
  const workbook = parseXml(zip.get('xl/workbook.xml'));
  if (!workbook) throw new Error('Arquivo XLSX inválido: xl/workbook.xml ausente.');

  const rels = new Map<string, string>();
  const relsDoc = parseXml(zip.get('xl/_rels/workbook.xml.rels'));
  if (relsDoc) {
    for (const r of elementos(relsDoc, 'Relationship')) {
      rels.set(r.getAttribute('Id') ?? '', resolverAlvo(r.getAttribute('Target') ?? ''));
    }
  }

  const sharedStrings: string[] = [];
  const ssDoc = parseXml(zip.get('xl/sharedStrings.xml'));
  if (ssDoc) {
    for (const si of elementos(ssDoc, 'si')) sharedStrings.push(textoRico(si));
  }

  const abas: AbaPlanilha[] = [];
  elementos(workbook, 'sheet').forEach((sheetEl, i) => {
    const relId = atributoRelId(sheetEl);
    const caminho = (relId && rels.get(relId)) || `xl/worksheets/sheet${i + 1}.xml`;
    const sheetDoc = parseXml(zip.get(caminho));
    if (!sheetDoc) return;
    abas.push({
      nome: (sheetEl.getAttribute('name') ?? `Planilha ${i + 1}`).trim(),
      linhas: lerLinhasDaAba(sheetDoc, sharedStrings),
    });
  });

  if (abas.length === 0) throw new Error('Nenhuma aba legível foi encontrada no arquivo XLSX.');
  return abas;
}

function lerLinhasDaAba(doc: Document, sharedStrings: string[]): string[][] {
  const linhas: string[][] = [];
  let proximaLinha = 0;

  for (const rowEl of elementos(doc, 'row')) {
    const r = Number(rowEl.getAttribute('r'));
    const idxLinha = Number.isInteger(r) && r > 0 ? r - 1 : proximaLinha;
    proximaLinha = idxLinha + 1;

    const celulas: string[] = [];
    let proximaCol = 0;
    for (const c of filhos(rowEl, 'c')) {
      const ref = c.getAttribute('r');
      const col = ref ? indiceColuna(ref) : proximaCol;
      proximaCol = col + 1;

      const tipo = c.getAttribute('t');
      const v = filhos(c, 'v')[0]?.textContent ?? '';
      let valor: string;
      if (tipo === 's') valor = sharedStrings[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = filhos(c, 'is').map(textoRico).join('');
      else if (tipo === 'e') valor = '';
      else valor = v;

      while (celulas.length < col) celulas.push('');
      celulas[col] = valor;
    }
    while (linhas.length < idxLinha) linhas.push([]);
    linhas[idxLinha] = celulas;
  }
  return linhas;
}

/* ------------------------------------------------------------------ */
/* Conversão linhas → texto do importador                              */
/* ------------------------------------------------------------------ */

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const ehNumero = (s: string) => s.trim() !== '' && Number.isFinite(Number(s.trim().replace(',', '.')));

const RE_CABECALHO_FASE = /^(fases?|estagios?)(\s|$)/;
const RE_ROTULO_TALHAO = /^talhao\s*\d+/;
/** Colunas calculadas da planilha (soma, lx, dx, 100qx...) encerram a faixa de amostras. */
const RE_COLUNA_CALCULADA = /^(soma|total|media|lx|dx|sx|kx|k$|mm$|100|l\s*x|d\s*x)/;

/**
 * Converte as linhas de uma planilha no texto aceito pelo `parseTabularImportText`.
 *
 * Reconhece o leiaute do `dados.xlsx` (rótulo "Talhão N" na coluna A, cabeçalho
 * "Fases desenvolvimento" + números das amostras e colunas calculadas soma/lx/dx à
 * direita) e também matrizes simples "Fase;A1;A2;...".
 */
export function planilhaParaTextoImportacao(linhas: string[][]): string {
  const saida: string[] = [];
  let faixa: { colNome: number; ini: number; fim: number } | null = null;

  const separarBloco = (rotulo?: string) => {
    if (saida.length > 0 && saida[saida.length - 1] !== '') saida.push('');
    if (rotulo) saida.push(`# ${rotulo}`);
  };

  for (const linhaBruta of linhas) {
    const cel = (linhaBruta ?? []).map((c) => (c ?? '').toString().trim());

    if (cel.every((c) => c === '')) {
      separarBloco();
      continue;
    }

    const primeira = cel.find((c) => c !== '') ?? '';
    if (primeira.startsWith('#')) {
      separarBloco(primeira.replace(/^#+\s*/, ''));
      continue;
    }

    const idxRotulo = cel.findIndex((c) => RE_ROTULO_TALHAO.test(normalizar(c)));
    const idxCabecalho = cel.findIndex(
      (c) => RE_CABECALHO_FASE.test(normalizar(c)) || normalizar(c) === 'talhao',
    );

    if (idxCabecalho >= 0) {
      const ini = idxCabecalho + 1;
      let fim = ini;
      while (fim < cel.length && cel[fim] !== '' && !RE_COLUNA_CALCULADA.test(normalizar(cel[fim]))) {
        fim++;
      }
      faixa = fim > ini ? { colNome: idxCabecalho, ini, fim } : null;
      separarBloco(idxRotulo >= 0 ? cel[idxRotulo] : undefined);
      continue;
    }

    let nome: string;
    let valores: string[];
    if (faixa) {
      nome = cel[faixa.colNome] ?? '';
      valores = Array.from({ length: faixa.fim - faixa.ini }, (_, i) => cel[faixa!.ini + i] ?? '');
    } else {
      const ini = cel.findIndex((c) => c !== '');
      const temNome = !ehNumero(cel[ini]);
      nome = temNome ? cel[ini] : '';
      valores = [];
      for (let i = temNome ? ini + 1 : ini; i < cel.length; i++) {
        if (cel[i] !== '' && !ehNumero(cel[i])) break;
        valores.push(cel[i]);
      }
      while (valores.length > 0 && valores[valores.length - 1] === '') valores.pop();
    }

    if (!valores.some(ehNumero)) {
      if (idxRotulo >= 0) separarBloco(cel[idxRotulo]);
      continue;
    }

    saida.push([nome, ...valores.map((v) => (ehNumero(v) ? v.replace(',', '.') : '0'))].join('\t'));
  }

  while (saida.length > 0 && saida[saida.length - 1] === '') saida.pop();
  return saida.join('\n');
}
