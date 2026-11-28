export interface SamplePoint {
  indiceAmostra: number;
  codigoAmostra: string;
  latitude: number;
  longitude: number;
  dataHoraColeta?: string;
  observacao?: string | null;
}

export interface PlotData {
  id?: number;
  numeroTalhao: number;
  nomeTalhao: string;
  areaExperimentalId: string | null;
  areaExperimentalNome?: string;
  latCentro: number;
  lngCentro: number;
  amostras: SamplePoint[];
  /** Matriz [ordemFase][indiceAmostra] */
  contagensPorFase: number[][];
}

export interface CenarioAnalitico {
  id: string;
  nome: string;
  criadoPor: string;
  usuarioId: number | null;
  culturaId: string;
  culturaNome: string;
  culturaCientifico?: string;
  culturaIcone?: string;
  pragaId: string;
  pragaNome: string;
  pragaCientifico?: string;
  pragaIcone?: string;
  observacoes: string;
  usar100rxPlanilha: boolean;
  criadoEm: string;
  atualizadoEm: string;
  fases: string[];
  talhoes: PlotData[];
}

export interface CriarCenarioPayload {
  nome: string;
  criadoPor: string;
  usuarioId?: number | null;
  culturaId: string;
  pragaId: string;
  observacoes?: string;
  quantidadeTalhoes: number;
  amostrasPorTalhao: number;
  iniciarZerado?: boolean;
}

export interface AtualizarMetadadosPayload {
  nome: string;
  criadoPor: string;
  criadoEm?: string;
  observacoes?: string;
  usar100rxPlanilha?: boolean;
}

export interface StageLifeRow {
  stageIndex: number;
  stageName: string;
  soma: number;
  Lx: number;
  dx: number;
  lx: number;
  hundredQx: number;
  hundredRx: number;
  Sx: number;
  kx: number;
  stdLx: number;
  stdDx: number;
  isAdult: boolean;
}

export interface PlotLifeTable {
  numeroTalhao: number;
  nomeTalhao: string;
  rows: StageLifeRow[];
  L0: number;
  adultSurvivors: number;
  totalDx: number;
  totalMortalityPct: number;
  kTotal: number;
  maiorKStageIndex: number;
  maiorKStageName: string;
}

export interface MeanLifeRow {
  stageIndex: number;
  stageName: string;
  meanLx: number;
  epLx: number;
  dpLx: number;
  meanDx: number;
  epDx: number;
  meanStdLx: number;
  epStdLx: number;
  dpStdLx: number;
  meanStdDx: number;
  epStdDx: number;
  meanLxPct: number;
  hundredQx: number;
  hundredRx: number;
  Sx: number;
  kx: number;
  MIx: number;
  percentMIx: number;
  popIncreasePct: number;
  isAdult: boolean;
}

export interface MeanLifeTableResult {
  rows: MeanLifeRow[];
  nTalhoes: number;
  meanL0: number;
  meanAdults: number;
  meanTotalDx: number;
  mortalidadeTotalMediaPct: number;
  epMortalidadeTotalPct: number;
  sobrevivenciaGlobalPct: number;
  kTotalMedio: number;
  maiorKStageIndex: number;
  maiorKStageName: string;
  maiorMIStageIndex: number;
  maiorMIStageName: string;
  maiorMIValor: number;
}

export interface CriticalStageSummary {
  stageIndex: number;
  stageName: string;
  slopeB: number;
  r: number;
  rSquared: number;
}

export type ActiveTabId = 0 | 1 | 2 | 3;

export type ImportMode = 'replace' | 'append' | 'single';
