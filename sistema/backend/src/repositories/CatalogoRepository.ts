import { Inject, Injectable } from '@nestjs/common';
import { DatabaseConnection, QueryResultRow } from '../config/DatabaseConnection';
import {
  AreaExperimentalModel,
  CulturaModel,
  PragaModel,
  SeveridadePraga,
  UsuarioModel,
} from '../models/DomainModels';

interface CulturaRow extends QueryResultRow {
  id: string;
  nome: string;
  nome_cientifico: string;
  familia: string;
  descricao: string;
  imagem: string;
}

interface PragaRow extends QueryResultRow {
  id: string;
  cultura_id: string;
  nome_comum: string;
  nome_cientifico: string;
  ordem: string | null;
  fase_critica_tipica: string | null;
  descricao: string;
  imagem: string;
}

interface AreaRow extends QueryResultRow {
  id: string;
  nome: string;
  nome_curto: string;
  descricao: string;
  dms_lat: string;
  dms_lng: string;
  latitude: string | number;
  longitude: string | number;
}

interface UsuarioRow extends QueryResultRow {
  id: number;
  nome: string;
  email: string;
  crea_registro: string | null;
  cargo: string;
  instituicao: string;
  criado_em: string | Date;
}

const DEFAULT_STAGES_PADRAO = [
  'Ovo (Ov)',
  'Ninfa 1 (N1)',
  'Ninfa 2 (N2)',
  'Ninfa 3 (N3)',
  'Ninfa 4 (N4)',
  'Adulto (Ad)',
];

const AREA_CORES: Record<string, { cor: string; ha: number }> = {
  'fontes-do-saber': { cor: '#b8860b', ha: 145 },
  'ctc-comigo': { cor: '#2d5a3d', ha: 220 },
  'area-1-pos': { cor: '#b5452e', ha: 180 },
  'area-2-pos': { cor: '#4a6b82', ha: 210 },
};

const CULTURA_CORES: Record<string, string> = {
  soja: '#3a6b35',
  milho: '#b8860b',
  'cana-de-acucar': '#4d7c2b',
  sorgo: '#8a4f2d',
  algodao: '#4b6b53',
  feijao: '#7c5333',
  arroz: '#5b8e37',
  trigo: '#a67c2e',
};

@Injectable()
export class CatalogoRepository {
  constructor(
    @Inject(DatabaseConnection) private readonly db: DatabaseConnection,
  ) {}

  private resolvePestIcon(ordemRaw: string | null): string {
    const o = (ordemRaw || '').toLowerCase();
    if (o.includes('lepidoptera')) return 'assets/pragas/lepidoptera.svg';
    if (o.includes('coleoptera')) return 'assets/pragas/coleoptera.svg';
    if (o.includes('thysanoptera')) return 'assets/pragas/thysanoptera.svg';
    if (o.includes('diptera')) return 'assets/pragas/diptera.svg';
    return 'assets/pragas/hemiptera.svg';
  }

  private resolveCulturaIcon(culturaId: string): string {
    return `assets/culturas/${culturaId}.svg`;
  }

  private parseOrdemFamilia(ordemRaw: string | null): [string, string] {
    if (!ordemRaw) return ['Insecta', '—'];
    const parts = ordemRaw.split(':').map((p) => p.trim());
    return [parts[0] || 'Insecta', parts[1] || '—'];
  }

  private inferSeveridade(desc: string): SeveridadePraga {
    const lower = desc.toLowerCase();
    if (
      lower.includes('chave') ||
      lower.includes('maior expressão') ||
      lower.includes('vetor primário') ||
      lower.includes('principal')
    ) {
      return 'Chave';
    }
    return 'Principal';
  }

  private mapPraga(row: PragaRow): PragaModel {
    const [ordemTax, familiaTax] = this.parseOrdemFamilia(row.ordem);
    return {
      id: row.id,
      culturaId: row.cultura_id,
      nome: row.nome_comum,
      nomeCientifico: row.nome_cientifico,
      ordemTaxonomica: ordemTax,
      familiaTaxonomica: familiaTax,
      faseCriticaTipica: row.fase_critica_tipica,
      severidade: this.inferSeveridade(row.descricao),
      descricaoDano: row.descricao,
      icone: this.resolvePestIcon(row.ordem),
      fasesSugeridas: [...DEFAULT_STAGES_PADRAO],
    };
  }

  public async listarCulturasComPragas(): Promise<CulturaModel[]> {
    const culturasRes = await this.db.query<CulturaRow>(
      `SELECT id, nome, nome_cientifico, familia, descricao, imagem
       FROM culturas
       ORDER BY nome ASC`,
    );

    const pragasRes = await this.db.query<PragaRow>(
      `SELECT id, cultura_id, nome_comum, nome_cientifico, ordem, fase_critica_tipica, descricao, imagem
       FROM pragas
       ORDER BY nome_comum ASC`,
    );

    const pragasPorCultura = new Map<string, PragaModel[]>();
    for (const pRow of pragasRes.rows) {
      const lista = pragasPorCultura.get(pRow.cultura_id) ?? [];
      lista.push(this.mapPraga(pRow));
      pragasPorCultura.set(pRow.cultura_id, lista);
    }

    return culturasRes.rows.map((c, idx) => ({
      id: c.id,
      nome: c.nome,
      nomeCientifico: c.nome_cientifico,
      familia: c.familia,
      descricao: c.descricao,
      icone: this.resolveCulturaIcon(c.id),
      corTema: CULTURA_CORES[c.id] ?? '#2d5a3d',
      ordemExibicao: idx + 1,
      pragas: pragasPorCultura.get(c.id) ?? [],
    }));
  }

  public async buscarCulturaPorId(id: string): Promise<CulturaModel | null> {
    const culturaRes = await this.db.query<CulturaRow>(
      `SELECT id, nome, nome_cientifico, familia, descricao, imagem
       FROM culturas
       WHERE id = $1`,
      [id],
    );
    if (culturaRes.rows.length === 0) return null;

    const c = culturaRes.rows[0];
    const pragasRes = await this.db.query<PragaRow>(
      `SELECT id, cultura_id, nome_comum, nome_cientifico, ordem, fase_critica_tipica, descricao, imagem
       FROM pragas
       WHERE cultura_id = $1
       ORDER BY nome_comum ASC`,
      [id],
    );

    return {
      id: c.id,
      nome: c.nome,
      nomeCientifico: c.nome_cientifico,
      familia: c.familia,
      descricao: c.descricao,
      icone: this.resolveCulturaIcon(c.id),
      corTema: CULTURA_CORES[c.id] ?? '#2d5a3d',
      ordemExibicao: 1,
      pragas: pragasRes.rows.map((row) => this.mapPraga(row)),
    };
  }

  public async buscarPragaPorId(id: string): Promise<PragaModel | null> {
    const res = await this.db.query<PragaRow>(
      `SELECT id, cultura_id, nome_comum, nome_cientifico, ordem, fase_critica_tipica, descricao, imagem
       FROM pragas
       WHERE id = $1`,
      [id],
    );
    if (res.rows.length === 0) return null;
    return this.mapPraga(res.rows[0]);
  }

  public async listarAreasExperimentais(): Promise<AreaExperimentalModel[]> {
    const res = await this.db.query<AreaRow>(
      `SELECT id, nome, nome_curto, descricao, dms_lat, dms_lng, latitude, longitude
       FROM areas_experimentais
       ORDER BY id ASC`,
    );

    return res.rows.map((row) => {
      const lat = Number(row.latitude);
      const lng = Number(row.longitude);
      const meta = AREA_CORES[row.id] ?? { cor: '#b8860b', ha: 150 };
      const dLat = 0.0024;
      const dLng = 0.0032;
      return {
        id: row.id,
        nome: row.nome_curto,
        nomeCurto: row.nome_curto,
        subtitulo: row.nome,
        localizacao: `${row.dms_lat} | ${row.dms_lng}`,
        dmsLat: row.dms_lat,
        dmsLng: row.dms_lng,
        hectares: meta.ha,
        latCentro: lat,
        lngCentro: lng,
        poligonoCoords: [
          [Number((lat + dLat).toFixed(6)), Number((lng - dLng).toFixed(6))],
          [Number((lat + dLat).toFixed(6)), Number((lng + dLng).toFixed(6))],
          [Number((lat - dLat).toFixed(6)), Number((lng + dLng).toFixed(6))],
          [Number((lat - dLat).toFixed(6)), Number((lng - dLng).toFixed(6))],
        ],
        corPoligono: meta.cor,
        descricao: row.descricao,
      };
    });
  }

  public async listarUsuarios(): Promise<UsuarioModel[]> {
    const res = await this.db.query<UsuarioRow>(
      `SELECT id, nome, email, crea_registro, cargo, instituicao, criado_em
       FROM usuarios
       ORDER BY id ASC`,
    );

    return res.rows.map((row) => ({
      id: Number(row.id),
      nome: row.nome,
      email: row.email,
      creaRegistro: row.crea_registro,
      cargo: row.cargo,
      instituicao: row.instituicao,
      criadoEm:
        row.criado_em instanceof Date
          ? row.criado_em.toISOString()
          : String(row.criado_em),
    }));
  }
}
