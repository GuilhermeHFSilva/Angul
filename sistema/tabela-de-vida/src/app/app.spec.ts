import { describe, expect, it } from 'vitest';
import {
  computeCriticalStageSummary,
  computeLifeTableForPlot,
  computeMeanLifeTable,
  parseTabularImportText,
} from './life-table.math';
import { PlotData } from './life-table.models';

describe('Tabela de Vida — Motor Matemático & Parser TSV (Frontend)', () => {
  const stages = ['Ovo', 'Ninfa 1', 'Ninfa 2', 'Adulto'];

  const samplePlots: PlotData[] = [
    {
      numeroTalhao: 1,
      nomeTalhao: 'Talhão 1',
      areaExperimentalId: 'fontes-do-saber',
      latCentro: -17.7865,
      lngCentro: -50.962,
      amostras: [
        { indiceAmostra: 0, codigoAmostra: 'A1', latitude: -17.7865, longitude: -50.962 },
        { indiceAmostra: 1, codigoAmostra: 'A2', latitude: -17.7866, longitude: -50.9621 },
      ],
      contagensPorFase: [
        [50, 50], // L0 = 100
        [30, 30], // L1 = 60
        [15, 15], // L2 = 30
        [5, 5],   // L3 = 10
      ],
    },
    {
      numeroTalhao: 2,
      nomeTalhao: 'Talhão 2',
      areaExperimentalId: 'ctc-comigo',
      latCentro: -17.7625,
      lngCentro: -51.0335,
      amostras: [
        { indiceAmostra: 0, codigoAmostra: 'A1', latitude: -17.7625, longitude: -51.0335 },
        { indiceAmostra: 1, codigoAmostra: 'A2', latitude: -17.7626, longitude: -51.0336 },
      ],
      contagensPorFase: [
        [60, 60], // L0 = 120
        [20, 20], // L1 = 40
        [10, 10], // L2 = 20
        [5, 5],   // L3 = 10
      ],
    },
  ];

  it('deve calcular corretamente Lx, dx, 100qx, 100rx (ambos os modos) e kx', () => {
    const ecol = computeLifeTableForPlot(samplePlots[0], stages, false);
    expect(ecol.L0).toBe(100);
    expect(ecol.rows[0].dx).toBe(40);
    expect(ecol.rows[0].hundredQx).toBeCloseTo(40, 4);
    expect(ecol.rows[1].hundredRx).toBeCloseTo(30, 4);
    expect(ecol.kTotal).toBeCloseTo(1.0, 6);

    const planilha = computeLifeTableForPlot(samplePlots[0], stages, true);
    expect(planilha.rows[1].hundredRx).toBeCloseTo((30 / 100) * 100, 4);
  });

  it('deve calcular Tabela Média, Mortalidade Indispensável (MIx) e estágio crítico', () => {
    const mean = computeMeanLifeTable(samplePlots, stages, false);
    expect(mean.nTalhoes).toBe(2);
    expect(mean.meanL0).toBe(110);
    expect(mean.meanAdults).toBe(10);
    expect(mean.rows[0].MIx).toBeGreaterThan(0);

    const crit = computeCriticalStageSummary(samplePlots, stages, false);
    expect(crit).not.toBeNull();
    expect(crit?.stageName).toBe('Ovo');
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
