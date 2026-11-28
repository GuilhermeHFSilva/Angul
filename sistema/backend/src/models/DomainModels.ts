export class ApiException extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiException';
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, ApiException.prototype);
  }
}

export interface UsuarioModel {
  id: number;
  nome: string;
  email: string;
  creaRegistro?: string | null;
  cargo: string;
  instituicao: string;
  criadoEm?: string;
}

export interface AreaExperimentalModel {
  id: string;
  nome: string;
  nomeCurto: string;
  subtitulo: string;
  localizacao: string;
  dmsLat: string;
  dmsLng: string;
  hectares: number;
  latCentro: number;
  lngCentro: number;
  poligonoCoords: [number, number][];
  corPoligono: string;
  descricao: string;
}

export type SeveridadePraga = 'Principal' | 'Chave' | 'Secundária';

export interface PragaModel {
  id: string;
  culturaId: string;
  nome: string;
  nomeCientifico: string;
  ordemTaxonomica: string;
  familiaTaxonomica: string;
  faseCriticaTipica?: string | null;
  severidade: SeveridadePraga;
  descricaoDano: string;
  icone: string;
  fasesSugeridas: string[];
}

export interface CulturaModel {
  id: string;
  nome: string;
  nomeCientifico: string;
  familia: string;
  descricao: string;
  icone: string;
  corTema: string;
  ordemExibicao: number;
  pragas: PragaModel[];
}

export interface FaseCenarioModel {
  codigoFase: string;
  label: string;
  ordem: number;
  isInitial: boolean;
  isTerminal: boolean;
  isNymph: boolean;
}

export interface PontoAmostralModel {
  indiceAmostra: number;
  codigoAmostra: string;
  latitude: number;
  longitude: number;
  dataHoraColeta?: string;
  observacao?: string | null;
}

export interface TalhaoModel {
  id?: number;
  numeroTalhao: number;
  nomeTalhao: string;
  areaExperimentalId: string | null;
  areaExperimentalNome?: string;
  latCentro: number;
  lngCentro: number;
  amostras: PontoAmostralModel[];
  /** Matriz [ordemFase][indiceAmostra] */
  contagensPorFase: number[][];
}

export interface CenarioAnaliticoModel {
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
  areaExperimentalId?: string | null;
  observacoes: string;
  ativo: boolean;
  usar100rxPlanilha: boolean;
  criadoEm: string;
  atualizadoEm: string;
  fases: string[];
  fasesMeta?: FaseCenarioModel[];
  talhoes: TalhaoModel[];
}

export interface CriarCenarioDTO {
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

export interface AtualizarCenarioMetadadosDTO {
  nome: string;
  criadoPor: string;
  criadoEm?: string;
  observacoes?: string;
  usar100rxPlanilha?: boolean;
}

export interface SincronizarColetaDTO {
  fases: string[];
  usar100rxPlanilha?: boolean;
  talhoes: Array<{
    numeroTalhao: number;
    nomeTalhao: string;
    areaExperimentalId: string | null;
    latCentro: number;
    lngCentro: number;
    amostras: PontoAmostralModel[];
    contagensPorFase: number[][];
  }>;
}

export interface AtualizarCelulaContagemDTO {
  ordemFase: number;
  indiceAmostra: number;
  quantidadeIndividuos: number;
}

export interface MoverRegiaoTalhaoDTO {
  latitude: number;
  longitude: number;
}

export interface CalcularAnaliseDTO {
  fases: string[];
  usar100rxPlanilha?: boolean;
  talhoes: Array<{
    numeroTalhao: number;
    nomeTalhao: string;
    contagensPorFase: number[][];
  }>;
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

export interface KSummaryStats {
  stageNames: string[];
  plotNumbers: number[];
  plotNames: string[];
  matrix: number[][];
  kTotals: number[];
  mortalityTotalsPct: number[];
  soma: number[];
  media: number[];
  desvioPadrao: number[];
  erroPadrao: number[];
  percentKTotal: number[];
  somaKTotal: number;
  mediaKTotal: number;
  dpKTotal: number;
  epKTotal: number;
}

export interface CorrelationStageSummary {
  stageIndex: number;
  stageName: string;
  r: number;
  r2: number;
  tCalc: number;
  gl: number;
  pValue: number;
  significance: '1%' | '5%' | 'ns';
}

export interface CorrelationMatrixResult {
  labels: string[];
  matrix: number[][];
  vsKTotal: CorrelationStageSummary[];
}

export interface AnovaRegressionResult {
  stageIndex: number;
  stageName: string;
  xLabel: string;
  yLabel: string;
  n: number;
  rMultiple: number;
  rSquared: number;
  adjustedRSquared: number;
  standardError: number;
  interceptA: number;
  slopeB: number;
  interceptSE: number;
  slopeSE: number;
  interceptT: number;
  slopeT: number;
  interceptP: number;
  slopeP: number;
  interceptCI95: [number, number];
  slopeCI95: [number, number];
  dfReg: number;
  dfRes: number;
  dfTotal: number;
  ssReg: number;
  ssRes: number;
  ssTotal: number;
  msReg: number;
  msRes: number;
  fStat: number;
  fPValue: number;
  equation: string;
  points: Array<{ numeroTalhao: number; x: number; y: number; yHat: number }>;
}

export interface CriticalStageComparison {
  stageIndex: number;
  stageName: string;
  slopeB: number;
  interceptA: number;
  r: number;
  rSquared: number;
  fStat: number;
  pValue: number;
  slopeCI95: [number, number];
  meanKx: number;
  epKx: number;
  meanMIx: number;
  percentMIx: number;
  mean100qx: number;
  meanSx: number;
  popIncreaseFactor: number;
  isCritical: boolean;
}

export interface CompleteEcologicalAnalysis {
  plotLifeTables: PlotLifeTable[];
  meanLifeTable: MeanLifeTableResult;
  kSummaryStats: KSummaryStats;
  correlationMatrix: CorrelationMatrixResult;
  anovaByStage: AnovaRegressionResult[];
  criticalStages: CriticalStageComparison[];
  criticalStage: CriticalStageComparison | null;
}
