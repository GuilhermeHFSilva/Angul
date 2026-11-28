import {
  CriticalStageSummary,
  MeanLifeRow,
  MeanLifeTableResult,
  PlotData,
  PlotLifeTable,
  StageLifeRow,
} from './life-table.models';

export function sumStageSamples(plot: PlotData, stageIndex: number): number {
  const row = plot.contagensPorFase[stageIndex] ?? [];
  return row.reduce((acc, v) => acc + Math.max(0, Number(v) || 0), 0);
}

export function computeLifeTableForPlot(
  plot: PlotData,
  stages: string[],
  useSpreadsheet100rx = false,
  referenceL0Plot1?: number,
): PlotLifeTable {
  const numStages = stages.length;
  const somas = stages.map((_, idx) => sumStageSamples(plot, idx));

  // Coorte viva acumulada ao entrar no estágio x (fórmula SUM(M3:M8) da planilha dados.xlsx)
  const lxTotals: number[] = Array(numStages).fill(0);
  let running = 0;
  for (let i = numStages - 1; i >= 0; i--) {
    running += somas[i] ?? 0;
    lxTotals[i] = running;
  }

  const L0 = lxTotals[0] ?? 0;
  const adultSurvivors = lxTotals[numStages - 1] ?? 0;
  const refL0 =
    useSpreadsheet100rx && referenceL0Plot1 && referenceL0Plot1 > 0
      ? referenceL0Plot1
      : L0;

  const rows: StageLifeRow[] = [];
  let kTotal = 0;
  let maiorK = -Infinity;
  let maiorKStageIndex = 0;
  let stdLxCurrent = L0 > 0 ? 1000 : 0;

  for (let i = 0; i < numStages; i++) {
    const isAdult = i === numStages - 1;
    const soma = somas[i] ?? 0;
    const Lx = lxTotals[i] ?? 0;
    const nextLx = !isAdult ? (lxTotals[i + 1] ?? 0) : 0;
    const dx = !isAdult ? Lx - nextLx : 0;
    const lx = L0 > 0 ? (100 * Lx) / L0 : 0;
    const hundredQx = !isAdult && Lx > 0 ? (dx * 100) / Lx : 0;
    const hundredRx = !isAdult && refL0 > 0 ? (dx * 100) / refL0 : 0;
    const Sx = !isAdult && Lx > 0 && nextLx > 0 ? nextLx / Lx : 0;
    const kx =
      !isAdult && Lx > 0 && nextLx > 0
        ? Math.log10(Lx) - Math.log10(nextLx)
        : 0;

    if (!isAdult) {
      kTotal += kx;
      if (kx > maiorK) {
        maiorK = kx;
        maiorKStageIndex = i;
      }
    }

    const stdLx = stdLxCurrent;
    const stdDx = !isAdult && Lx > 0 ? (stdLx * dx) / Lx : 0;
    if (!isAdult) {
      stdLxCurrent = stdLx - stdDx;
    }

    rows.push({
      stageIndex: i,
      stageName: stages[i],
      soma,
      Lx,
      dx,
      lx,
      hundredQx,
      hundredRx,
      Sx,
      kx,
      stdLx,
      stdDx,
      isAdult,
    });
  }

  const totalDx = L0 - adultSurvivors;
  const totalMortalityPct = L0 > 0 ? (totalDx / L0) * 100 : 0;

  return {
    numeroTalhao: plot.numeroTalhao,
    nomeTalhao: plot.nomeTalhao,
    rows,
    L0,
    adultSurvivors,
    totalDx,
    totalMortalityPct,
    kTotal,
    maiorKStageIndex,
    maiorKStageName: stages[maiorKStageIndex] ?? '',
  };
}

function mean(vals: number[]): number {
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function sampleStdDev(vals: number[]): number {
  if (vals.length < 2) return 0;
  const m = mean(vals);
  const sq = vals.reduce((acc, v) => acc + (v - m) * (v - m), 0);
  return Math.sqrt(sq / (vals.length - 1));
}

export function computeMeanLifeTable(
  plots: PlotData[],
  stages: string[],
  useSpreadsheet100rx = false,
): MeanLifeTableResult {
  const firstL0 =
    plots.length > 0
      ? computeLifeTableForPlot(plots[0], stages, false).L0
      : 0;
  const plotTables = plots.map((p) =>
    computeLifeTableForPlot(p, stages, useSpreadsheet100rx, firstL0),
  );
  const n = plotTables.length;
  const numStages = stages.length;

  if (n === 0 || numStages === 0) {
    return {
      rows: [],
      nTalhoes: 0,
      meanL0: 0,
      meanAdults: 0,
      meanTotalDx: 0,
      mortalidadeTotalMediaPct: 0,
      epMortalidadeTotalPct: 0,
      sobrevivenciaGlobalPct: 0,
      kTotalMedio: 0,
      maiorKStageIndex: 0,
      maiorKStageName: '',
      maiorMIStageIndex: 0,
      maiorMIStageName: '',
      maiorMIValor: 0,
    };
  }

  const meanLxs: number[] = [];
  const dpLxs: number[] = [];
  const epLxs: number[] = [];
  const meanDxs: number[] = [];
  const epDxs: number[] = [];
  const meanStdLxs: number[] = [];
  const dpStdLxs: number[] = [];
  const epStdLxs: number[] = [];
  const meanStdDxs: number[] = [];
  const epStdDxs: number[] = [];

  for (let s = 0; s < numStages; s++) {
    const lVals = plotTables.map((t) => t.rows[s]?.Lx ?? 0);
    const dVals = plotTables.map((t) => t.rows[s]?.dx ?? 0);
    const stdLVals = plotTables.map((t) => t.rows[s]?.stdLx ?? 0);
    const stdDVals = plotTables.map((t) => t.rows[s]?.stdDx ?? 0);

    const mL = mean(lVals);
    const sL = sampleStdDev(lVals);
    meanLxs.push(mL);
    dpLxs.push(sL);
    epLxs.push(sL / Math.sqrt(n));

    const mD = mean(dVals);
    const sD = sampleStdDev(dVals);
    meanDxs.push(mD);
    epDxs.push(sD / Math.sqrt(n));

    const mStdL = mean(stdLVals);
    const sStdL = sampleStdDev(stdLVals);
    meanStdLxs.push(mStdL);
    dpStdLxs.push(sStdL);
    epStdLxs.push(sStdL / Math.sqrt(n));

    const mStdD = mean(stdDVals);
    const sStdD = sampleStdDev(stdDVals);
    meanStdDxs.push(mStdD);
    epStdDxs.push(sStdD / Math.sqrt(n));
  }

  const meanStdL0 = meanStdLxs[0] ?? 0;
  const meanStdLFinal = meanStdLxs[numStages - 1] ?? 0;
  const rows: MeanLifeRow[] = [];

  let kTotalMedio = 0;
  let maiorK = -Infinity;
  let maiorKStageIndex = 0;
  let maiorMI = -Infinity;
  let maiorMIStageIndex = 0;

  for (let i = 0; i < numStages; i++) {
    const isAdult = i === numStages - 1;
    const mStdL = meanStdLxs[i] ?? 0;
    const nextMStdL = !isAdult ? (meanStdLxs[i + 1] ?? 0) : 0;
    const mStdD = !isAdult ? (meanStdDxs[i] ?? 0) : 0;

    const meanLxPct = meanStdL0 > 0 ? (100 * mStdL) / meanStdL0 : 0;
    const hundredQx = !isAdult && mStdL > 0 ? (mStdD * 100) / mStdL : 0;
    const hundredRx = !isAdult && meanStdL0 > 0 ? (mStdD * 100) / meanStdL0 : 0;
    const Sx = !isAdult && mStdL > 0 && nextMStdL > 0 ? nextMStdL / mStdL : 0;
    const kx =
      !isAdult && hundredQx < 100
        ? -Math.log10(Math.max(1e-12, 1 - hundredQx / 100))
        : 0;

    const denomMI = 100 - hundredQx;
    const MIx =
      !isAdult && denomMI > 1e-9 ? meanStdLFinal * (hundredQx / denomMI) : 0;
    const percentMIx = !isAdult && meanStdL0 > 0 ? (MIx / meanStdL0) * 100 : 0;
    const popIncreasePct =
      !isAdult && denomMI > 1e-9 ? (hundredQx / denomMI) * 100 : 0;

    if (!isAdult) {
      kTotalMedio += kx;
      if (kx > maiorK) {
        maiorK = kx;
        maiorKStageIndex = i;
      }
      if (MIx > maiorMI) {
        maiorMI = MIx;
        maiorMIStageIndex = i;
      }
    }

    rows.push({
      stageIndex: i,
      stageName: stages[i],
      meanLx: meanLxs[i],
      epLx: epLxs[i],
      dpLx: dpLxs[i],
      meanDx: meanDxs[i],
      epDx: epDxs[i],
      meanStdLx: mStdL,
      epStdLx: epStdLxs[i],
      dpStdLx: dpStdLxs[i],
      meanStdDx: mStdD,
      epStdDx: epStdDxs[i],
      meanLxPct,
      hundredQx,
      hundredRx,
      Sx,
      kx,
      MIx,
      percentMIx,
      popIncreasePct,
      isAdult,
    });
  }

  const mortVals = plotTables.map((t) => t.totalMortalityPct);
  const mortalidadeTotalMediaPct = mean(mortVals);
  const epMortalidadeTotalPct = sampleStdDev(mortVals) / Math.sqrt(n);
  const sobrevivenciaGlobalPct =
    meanStdL0 > 0 ? (meanStdLFinal / meanStdL0) * 100 : 0;

  return {
    rows,
    nTalhoes: n,
    meanL0: meanStdL0,
    meanAdults: meanStdLFinal,
    meanTotalDx: meanStdL0 - meanStdLFinal,
    mortalidadeTotalMediaPct,
    epMortalidadeTotalPct,
    sobrevivenciaGlobalPct,
    kTotalMedio,
    maiorKStageIndex,
    maiorKStageName: stages[maiorKStageIndex] ?? '',
    maiorMIStageIndex,
    maiorMIStageName: stages[maiorMIStageIndex] ?? '',
    maiorMIValor: Math.max(0, maiorMI),
  };
}

export function computeCriticalStageSummary(
  plots: PlotData[],
  stages: string[],
  useSpreadsheet100rx = false,
): CriticalStageSummary | null {
  const immatureCount = Math.max(0, stages.length - 1);
  if (plots.length < 2 || immatureCount === 0) return null;

  const firstL0 = computeLifeTableForPlot(plots[0], stages, false).L0;
  const tables = plots.map((p) =>
    computeLifeTableForPlot(p, stages, useSpreadsheet100rx, firstL0),
  );
  const x = tables.map((t) => t.kTotal);
  const xMean = mean(x);
  const sxx = x.reduce((acc, val) => acc + (val - xMean) ** 2, 0);

  let best: CriticalStageSummary | null = null;
  for (let i = 0; i < immatureCount; i++) {
    const y = tables.map((t) => t.rows[i]?.kx ?? 0);
    const yMean = mean(y);
    let syy = 0;
    let sxy = 0;
    for (let k = 0; k < x.length; k++) {
      const dx = x[k] - xMean;
      const dy = y[k] - yMean;
      syy += dy * dy;
      sxy += dx * dy;
    }
    const slopeB = sxx > 1e-12 ? sxy / sxx : 0;
    const denom = Math.sqrt(sxx * syy);
    const r = denom > 1e-12 ? sxy / denom : 0;
    const rSquared = r * r;

    if (!best || slopeB > best.slopeB) {
      best = {
        stageIndex: i,
        stageName: stages[i],
        slopeB,
        r,
        rSquared,
      };
    }
  }

  return best;
}

export interface ParsedTsvBlock {
  plotLabel?: string;
  stages: string[];
  matrix: number[][];
}

export function parseTabularImportText(rawText: string): ParsedTsvBlock[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const rawBlocks: string[][] = [];
  let currentBlock: string[] = [];
  let currentLabel: string | undefined;
  const blockLabels: Array<string | undefined> = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (currentBlock.length > 0) {
        rawBlocks.push(currentBlock);
        blockLabels.push(currentLabel);
        currentBlock = [];
        currentLabel = undefined;
      }
      continue;
    }

    if (trimmed.startsWith('#')) {
      if (currentBlock.length > 0) {
        rawBlocks.push(currentBlock);
        blockLabels.push(currentLabel);
        currentBlock = [];
      }
      currentLabel = trimmed.replace(/^#+\s*/, '').trim();
      continue;
    }

    currentBlock.push(rawLine);
  }
  if (currentBlock.length > 0) {
    rawBlocks.push(currentBlock);
    blockLabels.push(currentLabel);
  }

  const results: ParsedTsvBlock[] = [];
  rawBlocks.forEach((blockLines, bIdx) => {
    const stages: string[] = [];
    const matrix: number[][] = [];

    for (const line of blockLines) {
      const delimiter = line.includes('\t')
        ? '\t'
        : line.includes(';')
          ? ';'
          : line.includes(',')
            ? ','
            : null;

      const cells = delimiter
        ? line.split(delimiter).map((c) => c.trim())
        : line.trim().split(/\s+/);

      if (cells.length === 0) continue;

      const firstNorm = cells[0].toLowerCase();
      const secondIsHeader =
        cells.length > 1 &&
        (cells[1].toLowerCase().startsWith('a') ||
          cells[1].toLowerCase().includes('amostra') ||
          Number.isNaN(Number(cells[1].replace(',', '.'))));

      if (
        (firstNorm.includes('fase') ||
          firstNorm.includes('estagio') ||
          firstNorm.includes('estágio') ||
          firstNorm.includes('talhao') ||
          firstNorm.includes('talhão')) &&
        secondIsHeader
      ) {
        continue;
      }

      let stageName = '';
      let numericTokens: string[] = [];

      const firstAsNum = Number(cells[0].replace(',', '.'));
      if (Number.isNaN(firstAsNum) || cells[0].trim() === '') {
        stageName = cells[0].trim();
        numericTokens = cells.slice(1);
      } else {
        stageName = `Fase ${matrix.length + 1}`;
        numericTokens = cells;
      }

      const nums = numericTokens
        .map((tok) => {
          const cleaned = tok.replace(',', '.').trim();
          const n = Number(cleaned);
          return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN;
        })
        .filter((n) => !Number.isNaN(n));

      if (nums.length > 0) {
        stages.push(stageName || `Fase ${matrix.length + 1}`);
        matrix.push(nums);
      }
    }

    if (matrix.length >= 2) {
      const maxCols = Math.max(...matrix.map((r) => r.length));
      const normalizedMatrix = matrix.map((r) =>
        Array.from({ length: maxCols }, (_, i) => r[i] ?? 0),
      );
      results.push({
        plotLabel: blockLabels[bIdx],
        stages,
        matrix: normalizedMatrix,
      });
    }
  });

  return results;
}
