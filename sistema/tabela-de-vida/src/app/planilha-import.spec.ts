import { describe, expect, it } from 'vitest';
import { parseTabularImportText } from './life-table.math';
import {
  dividirTextoDelimitado,
  lerXlsx,
  planilhaParaTextoImportacao,
} from './planilha-import';

/** Monta um ZIP sem compressão (método 0) — suficiente para exercitar o leitor XLSX. */
function montarZipSemCompressao(arquivos: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const locais: Uint8Array[] = [];
  const centrais: Uint8Array[] = [];
  let offset = 0;

  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const nomeBytes = enc.encode(nome);
    const dados = enc.encode(conteudo);

    const local = new Uint8Array(30 + nomeBytes.length + dados.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint32(18, dados.length, true);
    lv.setUint32(22, dados.length, true);
    lv.setUint16(26, nomeBytes.length, true);
    local.set(nomeBytes, 30);
    local.set(dados, 30 + nomeBytes.length);

    const central = new Uint8Array(46 + nomeBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint32(20, dados.length, true);
    cv.setUint32(24, dados.length, true);
    cv.setUint16(28, nomeBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nomeBytes, 46);

    locais.push(local);
    centrais.push(central);
    offset += local.length;
  }

  const tamCentral = centrais.reduce((a, c) => a + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrais.length, true);
  ev.setUint16(10, centrais.length, true);
  ev.setUint32(12, tamCentral, true);
  ev.setUint32(16, offset, true);

  const partes = [...locais, ...centrais, eocd];
  const total = new Uint8Array(partes.reduce((a, p) => a + p.length, 0));
  let pos = 0;
  for (const p of partes) {
    total.set(p, pos);
    pos += p.length;
  }
  return total;
}

describe('Importação de planilhas (RF009)', () => {
  it('converte o leiaute do dados.xlsx ignorando colunas calculadas', () => {
    // Recorte do Talhão 1 da aba "TABELA MEDIA" (colunas A..P)
    const linhas = [
      ['', '', 'Amostras'],
      ['Talhão 1', 'Fases desenvolvimento', '1', '2', '3', 'soma', 'lx', 'dx', '100qx'],
      ['', 'Ov', '9', '0', '8', '17', '30', '17', '56.6'],
      ['', 'N1', '0', '3', '0', '3', '13', '3', '23.0'],
      ['', 'Ad', '4', '4', '2', '10', '10'],
      ['', '', '', '', '', '', '', '', '', 'mort. Total %', '66.6'],
      ['Talhão 2', 'Fases desenvolvimento', '1', '2', '3', 'soma'],
      ['', 'Ov', '5', '', '1', '6'],
      ['', 'N1', '1', '1', '1', '3'],
      ['', 'Ad', '2', '2', '2', '6'],
    ];

    const texto = planilhaParaTextoImportacao(linhas);
    const blocos = parseTabularImportText(texto);

    expect(blocos.length).toBe(2);
    expect(blocos[0].plotLabel).toBe('Talhão 1');
    expect(blocos[0].stages).toEqual(['Ov', 'N1', 'Ad']);
    expect(blocos[0].matrix).toEqual([
      [9, 0, 8],
      [0, 3, 0],
      [4, 4, 2],
    ]);
    expect(blocos[1].plotLabel).toBe('Talhão 2');
    expect(blocos[1].matrix[0]).toEqual([5, 0, 1]);
  });

  it('lê CSV com ponto-e-vírgula, aspas e decimal com vírgula', () => {
    const linhas = dividirTextoDelimitado(
      '﻿Fase;A1;A2\r\n"Ovo";10;"12"\r\nNinfa "N1";4,0;3\r\nAdulto;3;2\r\n',
    );
    const blocos = parseTabularImportText(planilhaParaTextoImportacao(linhas));

    expect(blocos.length).toBe(1);
    expect(blocos[0].stages).toEqual(['Ovo', 'Ninfa "N1"', 'Adulto']);
    expect(blocos[0].matrix).toEqual([
      [10, 12],
      [4, 3],
      [3, 2],
    ]);
  });

  it('lê um arquivo XLSX com shared strings, inline strings e várias abas', async () => {
    const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const nsR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const xlsx = montarZipSemCompressao({
      'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns="${ns}" xmlns:r="${nsR}"><sheets>
        <sheet name="Resumo" sheetId="1" r:id="rId1"/>
        <sheet name="Coleta" sheetId="2" r:id="rId2"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="ws" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Type="ws" Target="/xl/worksheets/sheet2.xml"/></Relationships>`,
      'xl/sharedStrings.xml': `<?xml version="1.0"?><sst xmlns="${ns}">
        <si><t>Fases</t></si><si><r><t>Ov</t></r><r><t>o</t></r></si><si><t>Adulto</t></si></sst>`,
      'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet xmlns="${ns}"><sheetData>
        <row r="1"><c r="A1" t="inlineStr"><is><t>sem dados</t></is></c></row></sheetData></worksheet>`,
      'xl/worksheets/sheet2.xml': `<?xml version="1.0"?><worksheet xmlns="${ns}"><sheetData>
        <row r="2"><c r="B2" t="s"><v>0</v></c><c r="C2" t="inlineStr"><is><t>A1</t></is></c><c r="D2" t="inlineStr"><is><t>A2</t></is></c></row>
        <row r="3"><c r="B3" t="s"><v>1</v></c><c r="C3"><v>7</v></c><c r="D3"><f>C3+1</f><v>8</v></c></row>
        <row r="4"><c r="B4" t="s"><v>2</v></c><c r="D4"><v>3</v></c></row></sheetData></worksheet>`,
    });

    const abas = await lerXlsx(xlsx);
    expect(abas.map((a) => a.nome)).toEqual(['Resumo', 'Coleta']);
    expect(abas[1].linhas[2]).toEqual(['', 'Ovo', '7', '8']);

    const blocos = parseTabularImportText(planilhaParaTextoImportacao(abas[1].linhas));
    expect(blocos[0].stages).toEqual(['Ovo', 'Adulto']);
    expect(blocos[0].matrix).toEqual([
      [7, 8],
      [0, 3],
    ]);
  });
});
