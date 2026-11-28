import { describe, expect, it } from 'vitest';
import {
  computeLifeTableForPlot,
  computeMeanLifeTable,
  parseTabularImportText,
} from './life-table.math';
import { PlotData } from './life-table.models';

describe('Tabela de Vida — Motor Matemático & Parser TSV (dados.xlsx)', () => {
  const stages = [
    'Ovo (Ov)',
    'Ninfa 1 (N1)',
    'Ninfa 2 (N2)',
    'Ninfa 3 (N3)',
    'Ninfa 4 (N4)',
    'Adulto (Ad)',
  ];

  // Dados reais do Talhão 1 e Talhão 3 da planilha oficial dados.xlsx / script.sql
  const talhao1: PlotData = {
    numeroTalhao: 1,
    nomeTalhao: 'Talhão 1',
    areaExperimentalId: 'fontes-do-saber',
    latCentro: -17.785303,
    lngCentro: -50.964869,
    amostras: Array.from({ length: 10 }, (_, i) => ({
      indiceAmostra: i,
      codigoAmostra: `A${i + 1}`,
      latitude: -17.785303,
      longitude: -50.964869,
    })),
    contagensPorFase: [
      [9, 0, 8, 6, 5, 2, 5, 0, 0, 2], // soma = 37
      [0, 0, 0, 0, 0, 3, 0, 0, 0, 0], // soma = 3
      [0, 0, 2, 0, 0, 0, 1, 1, 0, 0], // soma = 4
      [1, 0, 1, 0, 2, 1, 3, 8, 0, 5], // soma = 21
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // soma = 0
      [4, 4, 4, 0, 4, 4, 4, 4, 4, 4], // soma = 36
    ],
  };

  it('deve reproduzir exatamente o Talhão 1 da planilha oficial dados.xlsx', () => {
    const t1 = computeLifeTableForPlot(talhao1, stages, false);
    expect(t1.L0).toBe(101);
    expect(t1.adultSurvivors).toBe(36);
    expect(t1.rows[0].Lx).toBe(101);
    expect(t1.rows[0].dx).toBe(37);
    expect(t1.rows[0].hundredQx).toBeCloseTo(36.6337, 4);
    expect(t1.rows[0].kx).toBeCloseTo(0.1981, 4);
    expect(t1.rows[3].kx).toBeCloseTo(0.1996, 4);
    expect(t1.kTotal).toBeCloseTo(0.4480, 4);
    expect(t1.totalMortalityPct).toBeCloseTo(64.3564, 4);

    // Tabela Média e MIx
    const mean = computeMeanLifeTable([talhao1], stages, false);
    expect(mean.meanL0).toBeCloseTo(1000, 4);
    expect(mean.rows[0].MIx).toBeGreaterThan(0);
  });

  it('deve interpretar matrizes TSV/CSV com múltiplos talhões e cabeçalhos', () => {
    const raw = [
      '# Talhão 1',
      'Fases\tA1\tA2\tA3',
      'Ovo\t10\t12\t14',
      'Ninfa 1\t6\t7\t8',
      'Adulto\t2\t3\t2',
      '',
      '# Talhão 2',
      'Ovo;15;16;14',
      'Ninfa 1;8;9;7',
      'Adulto;3;2;3',
    ].join('\n');

    const blocks = parseTabularImportText(raw);
    expect(blocks.length).toBe(2);
    expect(blocks[0].plotLabel).toBe('Talhão 1');
    expect(blocks[0].stages).toEqual(['Ovo', 'Ninfa 1', 'Adulto']);
    expect(blocks[0].matrix[0]).toEqual([10, 12, 14]);
    expect(blocks[1].matrix[2]).toEqual([3, 2, 3]);
  });
});
