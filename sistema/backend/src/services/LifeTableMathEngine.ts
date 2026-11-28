import { Injectable } from '@nestjs/common';
import {
  AnovaRegressionResult,
  CompleteEcologicalAnalysis,
  CorrelationMatrixResult,
  CorrelationStageSummary,
  CriticalStageComparison,
  KSummaryStats,
  MeanLifeRow,
  MeanLifeTableResult,
  PlotLifeTable,
  StageLifeRow,
} from '../models/DomainModels';

export interface PlotInput {
  numeroTalhao: number;
  nomeTalhao: string;
  contagensPorFase: number[][];
}

@Injectable()
export class LifeTableMathEngine {
  public computeLifeTableForPlot(
    plot: PlotInput,
    stages: string[],
    useSpreadsheet100rx = false,
    referenceL0Plot1?: number,
  ): PlotLifeTable {
    const numStages = stages.length;

    // Soma observada por estágio (M3:M8 na planilha dados.xlsx)
    const somas: number[] = stages.map((_, sIdx) => {
      const row = plot.contagensPorFase[sIdx] ?? [];
      return row.reduce((acc, val) => acc + Math.max(0, Number(val) || 0), 0);
    });

    // Coorte viva acumulada ao entrar no estágio x: L_x = sum(soma[x..Adulto]) (N3:N8 em dados.xlsx)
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

      // Guarda RN016: evita log10(<=0) — matematicamente igual a -log10(1 - 100qx/100)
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

  public computeMeanLifeTable(
    plots: PlotInput[],
    stages: string[],
    useSpreadsheet100rx = false,
  ): MeanLifeTableResult {
    const firstL0 =
      plots.length > 0
        ? this.computeLifeTableForPlot(plots[0], stages, false).L0
        : 0;
    const plotTables = plots.map((p) =>
      this.computeLifeTableForPlot(p, stages, useSpreadsheet100rx, firstL0),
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

      const mL = this.mean(lVals);
      const sL = this.sampleStdDev(lVals);
      meanLxs.push(mL);
      dpLxs.push(sL);
      epLxs.push(sL / Math.sqrt(n));

      const mD = this.mean(dVals);
      const sD = this.sampleStdDev(dVals);
      meanDxs.push(mD);
      epDxs.push(sD / Math.sqrt(n));

      const mStdL = this.mean(stdLVals);
      const sStdL = this.sampleStdDev(stdLVals);
      meanStdLxs.push(mStdL);
      dpStdLxs.push(sStdL);
      epStdLxs.push(sStdL / Math.sqrt(n));

      const mStdD = this.mean(stdDVals);
      const sStdD = this.sampleStdDev(stdDVals);
      meanStdDxs.push(mStdD);
      epStdDxs.push(sStdD / Math.sqrt(n));
    }

    // Consolidação da Tabela Média sobre Base Padronizada 1.000 ovos (idêntica a dados.xlsx R84:R110)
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
      const percentMIx =
        !isAdult && meanStdL0 > 0 ? (MIx / meanStdL0) * 100 : 0;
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
    const mortalidadeTotalMediaPct = this.mean(mortVals);
    const epMortalidadeTotalPct =
      n > 0 ? this.sampleStdDev(mortVals) / Math.sqrt(n) : 0;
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

  public computeKSummaryStats(
    plotTables: PlotLifeTable[],
    stages: string[],
  ): KSummaryStats {
    const immatureCount = Math.max(0, stages.length - 1);
    const stageNames = stages.slice(0, immatureCount);
    const plotNumbers = plotTables.map((p) => p.numeroTalhao);
    const plotNames = plotTables.map((p) => p.nomeTalhao);
    const matrix = plotTables.map((p) =>
      stageNames.map((_, idx) => p.rows[idx]?.kx ?? 0),
    );
    const kTotals = plotTables.map((p) => p.kTotal);
    const mortalityTotalsPct = plotTables.map((p) => p.totalMortalityPct);
    const n = plotTables.length;

    const soma: number[] = [];
    const media: number[] = [];
    const desvioPadrao: number[] = [];
    const erroPadrao: number[] = [];

    for (let j = 0; j < immatureCount; j++) {
      const col = matrix.map((row) => row[j] ?? 0);
      const sumCol = col.reduce((a, b) => a + b, 0);
      const mCol = n > 0 ? sumCol / n : 0;
      const sdCol = this.sampleStdDev(col);
      soma.push(sumCol);
      media.push(mCol);
      desvioPadrao.push(sdCol);
      erroPadrao.push(n > 0 ? sdCol / Math.sqrt(n) : 0);
    }

    const somaKTotal = kTotals.reduce((a, b) => a + b, 0);
    const mediaKTotal = this.mean(kTotals);
    const dpKTotal = this.sampleStdDev(kTotals);
    const epKTotal = n > 0 ? dpKTotal / Math.sqrt(n) : 0;
    const percentKTotal = soma.map((s) =>
      somaKTotal > 0 ? (s / somaKTotal) * 100 : 0,
    );

    return {
      stageNames,
      plotNumbers,
      plotNames,
      matrix,
      kTotals,
      mortalityTotalsPct,
      soma,
      media,
      desvioPadrao,
      erroPadrao,
      percentKTotal,
      somaKTotal,
      mediaKTotal,
      dpKTotal,
      epKTotal,
    };
  }

  public computeCorrelationMatrix(
    plotTables: PlotLifeTable[],
    stages: string[],
  ): CorrelationMatrixResult {
    const immatureCount = Math.max(0, stages.length - 1);
    const labels = [...stages.slice(0, immatureCount), 'K total'];
    const series: number[][] = [];
    for (let i = 0; i < immatureCount; i++) {
      series.push(plotTables.map((t) => t.rows[i]?.kx ?? 0));
    }
    const kTotalSeries = plotTables.map((t) => t.kTotal);
    series.push(kTotalSeries);

    const m = labels.length;
    const matrix: number[][] = Array.from({ length: m }, () =>
      Array(m).fill(0),
    );

    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        matrix[i][j] = i === j ? 1 : this.pearsonR(series[i], series[j]);
      }
    }

    const n = plotTables.length;
    const gl = Math.max(1, n - 2);
    const vsKTotal: CorrelationStageSummary[] = [];
    for (let i = 0; i < immatureCount; i++) {
      const r = matrix[i][m - 1];
      const r2 = r * r;
      const denom = Math.max(1e-12, 1 - r2);
      const tCalc = n > 2 ? r * Math.sqrt((n - 2) / denom) : 0;
      const pValue =
        n > 2 ? this.studentTPValueTwoTailed(Math.abs(tCalc), gl) : 1;
      const significance: '1%' | '5%' | 'ns' =
        pValue < 0.01 ? '1%' : pValue < 0.05 ? '5%' : 'ns';
      vsKTotal.push({
        stageIndex: i,
        stageName: stages[i],
        r,
        r2,
        tCalc,
        gl,
        pValue,
        significance,
      });
    }

    return { labels, matrix, vsKTotal };
  }

  public linearRegressionAnova(
    x: number[],
    y: number[],
    stageIndex: number,
    stageName: string,
    xLabel = 'K total',
    yLabel = stageName,
    plotNumbers?: number[],
  ): AnovaRegressionResult {
    const n = Math.min(x.length, y.length);
    if (n < 2) {
      return {
        stageIndex,
        stageName,
        xLabel,
        yLabel,
        n,
        rMultiple: 0,
        rSquared: 0,
        adjustedRSquared: 0,
        standardError: 0,
        interceptA: 0,
        slopeB: 0,
        interceptSE: 0,
        slopeSE: 0,
        interceptT: 0,
        slopeT: 0,
        interceptP: 1,
        slopeP: 1,
        interceptCI95: [0, 0],
        slopeCI95: [0, 0],
        dfReg: 1,
        dfRes: 0,
        dfTotal: Math.max(0, n - 1),
        ssReg: 0,
        ssRes: 0,
        ssTotal: 0,
        msReg: 0,
        msRes: 0,
        fStat: 0,
        fPValue: 1,
        equation: `${yLabel} = 0.0000 + 0.0000 * ${xLabel}`,
        points: [],
      };
    }

    const xMean = this.mean(x);
    const yMean = this.mean(y);
    let sxx = 0;
    let syy = 0;
    let sxy = 0;

    for (let i = 0; i < n; i++) {
      const dx = x[i] - xMean;
      const dy = y[i] - yMean;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }

    const slopeB = sxx > 1e-12 ? sxy / sxx : 0;
    const interceptA = yMean - slopeB * xMean;

    let ssRes = 0;
    const points: Array<{
      numeroTalhao: number;
      x: number;
      y: number;
      yHat: number;
    }> = [];
    for (let i = 0; i < n; i++) {
      const yHat = interceptA + slopeB * x[i];
      const err = y[i] - yHat;
      ssRes += err * err;
      points.push({
        numeroTalhao: plotNumbers?.[i] ?? i + 1,
        x: x[i],
        y: y[i],
        yHat,
      });
    }

    const ssTotal = syy;
    const ssReg = Math.max(0, ssTotal - ssRes);
    const dfReg = 1;
    const dfRes = Math.max(1, n - 2);
    const dfTotal = n - 1;
    const msReg = ssReg / dfReg;
    const msRes = n > 2 ? ssRes / dfRes : 0;
    const standardError = Math.sqrt(Math.max(0, msRes));
    const rSquared = ssTotal > 1e-12 ? ssReg / ssTotal : 0;
    const rMultiple = Math.sqrt(Math.max(0, rSquared));
    const adjustedRSquared =
      n > 2 ? 1 - ((1 - rSquared) * (n - 1)) / (n - 2) : rSquared;

    const fStat = msRes > 1e-12 ? msReg / msRes : 0;
    const fPValue =
      n > 2 && fStat > 0 ? this.fDistPValue(fStat, dfReg, dfRes) : 1;

    const slopeSE = sxx > 1e-12 && msRes > 0 ? Math.sqrt(msRes / sxx) : 0;
    const interceptSE =
      sxx > 1e-12 && msRes > 0
        ? Math.sqrt(msRes * (1 / n + (xMean * xMean) / sxx))
        : 0;

    const interceptT = interceptSE > 1e-12 ? interceptA / interceptSE : 0;
    const slopeT = slopeSE > 1e-12 ? slopeB / slopeSE : 0;
    const interceptP =
      n > 2 && interceptSE > 1e-12
        ? this.studentTPValueTwoTailed(Math.abs(interceptT), dfRes)
        : 1;
    const slopeP =
      n > 2 && slopeSE > 1e-12
        ? this.studentTPValueTwoTailed(Math.abs(slopeT), dfRes)
        : 1;

    const tCrit = n > 2 ? this.tCritical95(dfRes) : 1.96;
    const interceptCI95: [number, number] = [
      interceptA - tCrit * interceptSE,
      interceptA + tCrit * interceptSE,
    ];
    const slopeCI95: [number, number] = [
      slopeB - tCrit * slopeSE,
      slopeB + tCrit * slopeSE,
    ];

    const sign = slopeB >= 0 ? '+' : '-';
    const equation = `${yLabel} = ${interceptA.toFixed(4)} ${sign} ${Math.abs(slopeB).toFixed(4)} * ${xLabel}`;

    return {
      stageIndex,
      stageName,
      xLabel,
      yLabel,
      n,
      rMultiple,
      rSquared,
      adjustedRSquared,
      standardError,
      interceptA,
      slopeB,
      interceptSE,
      slopeSE,
      interceptT,
      slopeT,
      interceptP,
      slopeP,
      interceptCI95,
      slopeCI95,
      dfReg,
      dfRes,
      dfTotal,
      ssReg,
      ssRes,
      ssTotal,
      msReg,
      msRes,
      fStat,
      fPValue,
      equation,
      points,
    };
  }

  public computeCompleteAnalysis(
    plots: PlotInput[],
    stages: string[],
    useSpreadsheet100rx = false,
  ): CompleteEcologicalAnalysis {
    const firstL0 =
      plots.length > 0
        ? this.computeLifeTableForPlot(plots[0], stages, false).L0
        : 0;
    const plotLifeTables = plots.map((p) =>
      this.computeLifeTableForPlot(p, stages, useSpreadsheet100rx, firstL0),
    );
    const meanLifeTable = this.computeMeanLifeTable(
      plots,
      stages,
      useSpreadsheet100rx,
    );
    const kSummaryStats = this.computeKSummaryStats(plotLifeTables, stages);
    const correlationMatrix = this.computeCorrelationMatrix(
      plotLifeTables,
      stages,
    );

    const kTotalX = plotLifeTables.map((t) => t.kTotal);
    const plotNums = plotLifeTables.map((t) => t.numeroTalhao);
    const immatureCount = Math.max(0, stages.length - 1);

    const anovaByStage: AnovaRegressionResult[] = [];
    for (let i = 0; i < immatureCount; i++) {
      const y = plotLifeTables.map((t) => t.rows[i]?.kx ?? 0);
      anovaByStage.push(
        this.linearRegressionAnova(
          kTotalX,
          y,
          i,
          stages[i],
          'K total',
          stages[i],
          plotNums,
        ),
      );
    }

    let bestIdx = 0;
    let bestSlope = -Infinity;
    for (let i = 0; i < immatureCount; i++) {
      const b = anovaByStage[i]?.slopeB ?? 0;
      if (b > bestSlope) {
        bestSlope = b;
        bestIdx = i;
      }
    }

    const criticalStages: CriticalStageComparison[] = [];
    for (let i = 0; i < immatureCount; i++) {
      const anova = anovaByStage[i];
      const corr = correlationMatrix.vsKTotal[i];
      const meanRow = meanLifeTable.rows[i];
      const sx = meanRow?.Sx ?? 0;
      criticalStages.push({
        stageIndex: i,
        stageName: stages[i],
        slopeB: anova?.slopeB ?? 0,
        interceptA: anova?.interceptA ?? 0,
        r: corr?.r ?? 0,
        rSquared: anova?.rSquared ?? 0,
        fStat: anova?.fStat ?? 0,
        pValue: anova?.fPValue ?? 1,
        slopeCI95: anova?.slopeCI95 ?? [0, 0],
        meanKx: kSummaryStats.media[i] ?? 0,
        epKx: kSummaryStats.erroPadrao[i] ?? 0,
        meanMIx: meanRow?.MIx ?? 0,
        percentMIx: meanRow?.percentMIx ?? 0,
        mean100qx: meanRow?.hundredQx ?? 0,
        meanSx: sx,
        popIncreaseFactor: sx > 1e-9 ? 1 / sx : 0,
        isCritical: i === bestIdx && immatureCount > 0,
      });
    }

    return {
      plotLifeTables,
      meanLifeTable,
      kSummaryStats,
      correlationMatrix,
      anovaByStage,
      criticalStages,
      criticalStage: criticalStages.find((s) => s.isCritical) ?? null,
    };
  }

  private mean(values: number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((a, b) => a + b, 0) / values.length;
  }

  private sampleStdDev(values: number[]): number {
    if (values.length < 2) return 0;
    const m = this.mean(values);
    const sq = values.reduce((acc, v) => acc + (v - m) * (v - m), 0);
    return Math.sqrt(sq / (values.length - 1));
  }

  private pearsonR(x: number[], y: number[]): number {
    const n = Math.min(x.length, y.length);
    if (n < 2) return 0;
    const mx = this.mean(x);
    const my = this.mean(y);
    let num = 0;
    let dx2 = 0;
    let dy2 = 0;
    for (let i = 0; i < n; i++) {
      const dx = x[i] - mx;
      const dy = y[i] - my;
      num += dx * dy;
      dx2 += dx * dx;
      dy2 += dy * dy;
    }
    const denom = Math.sqrt(dx2 * dy2);
    if (denom <= 1e-12) return 0;
    return Math.max(-1, Math.min(1, num / denom));
  }

  private studentTPValueTwoTailed(absT: number, df: number): number {
    if (!Number.isFinite(absT) || df <= 0) return 1;
    if (absT === 0) return 1;
    const x = df / (df + absT * absT);
    const ib = this.regularizedIncompleteBeta(x, df / 2, 0.5);
    return Math.max(0, Math.min(1, ib));
  }

  private fDistPValue(f: number, df1: number, df2: number): number {
    if (!Number.isFinite(f) || f <= 0 || df1 <= 0 || df2 <= 0) return 1;
    const x = df2 / (df2 + df1 * f);
    const ib = this.regularizedIncompleteBeta(x, df2 / 2, df1 / 2);
    return Math.max(0, Math.min(1, ib));
  }

  private tCritical95(df: number): number {
    let low = 1.0;
    let high = 20.0;
    for (let iter = 0; iter < 50; iter++) {
      const mid = (low + high) / 2;
      const p = this.studentTPValueTwoTailed(mid, df);
      if (p > 0.05) {
        low = mid;
      } else {
        high = mid;
      }
    }
    return (low + high) / 2;
  }

  private regularizedIncompleteBeta(x: number, a: number, b: number): number {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(
      this.logGamma(a + b) -
        this.logGamma(a) -
        this.logGamma(b) +
        a * Math.log(x) +
        b * Math.log(1 - x),
    );
    if (x < (a + 1) / (a + b + 2)) {
      return (bt * this.betaContinuedFraction(a, b, x)) / a;
    }
    return 1 - (bt * this.betaContinuedFraction(b, a, 1 - x)) / b;
  }

  private betaContinuedFraction(a: number, b: number, x: number): number {
    const MAXIT = 200;
    const EPS = 3e-12;
    const FPMIN = 1e-30;
    const qab = a + b;
    const qap = a + 1;
    const qam = a - 1;
    let c = 1;
    let d = 1 - (qab * x) / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m;
      let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      h *= d * c;
      aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
      d = 1 + aa * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  }

  private logGamma(z: number): number {
    const cof = [
      76.18009172947146, -86.50532032941677, 24.01409824083091,
      -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
    ];
    let x = z;
    let y = z;
    let tmp = x + 5.5;
    tmp -= (x + 0.5) * Math.log(tmp);
    let ser = 1.000000000190015;
    for (let j = 0; j < 6; j++) {
      y += 1;
      ser += cof[j] / y;
    }
    return -tmp + Math.log((2.5066282746310005 * ser) / x);
  }
}
