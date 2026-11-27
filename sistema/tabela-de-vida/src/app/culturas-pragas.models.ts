export type SeveridadePraga = 'Principal' | 'Chave' | 'Secundária';

export interface PragaInfo {
  id: string;
  culturaId: string;
  nome: string;
  nomeCientifico: string;
  ordemTaxonomica: string;
  familiaTaxonomica: string;
  severidade: SeveridadePraga;
  descricaoDano: string;
  icone: string;
  fasesSugeridas: string[];
}

export interface CulturaInfo {
  id: string;
  nome: string;
  nomeCientifico: string;
  familia: string;
  descricao: string;
  icone: string;
  corTema: string;
  ordemExibicao: number;
  pragas: PragaInfo[];
}

export interface UnirvExperimentalArea {
  id: string;
  nome: string;
  subtitulo: string;
  localizacao: string;
  hectares: number;
  latCentro: number;
  lngCentro: number;
  poligonoCoords: [number, number][];
  corPoligono: string;
  descricao: string;
}

export interface UsuarioInfo {
  id: number;
  nome: string;
  email: string;
  cargo: string;
  instituicao: string;
}
