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
  icone: string;
  cor_tema: string;
  ordem_exibicao: number;
}

interface PragaRow extends QueryResultRow {
  id: string;
  cultura_id: string;
  nome: string;
  nome_cientifico: string;
  ordem_taxonomica: string;
  familia_taxonomica: string;
  severidade: SeveridadePraga;
  descricao_dano: string;
  icone: string;
  fases_sugeridas: string[] | string;
}

interface AreaRow extends QueryResultRow {
  id: string;
  nome: string;
  subtitulo: string;
  localizacao: string;
  hectares: string | number;
  lat_centro: number;
  lng_centro: number;
  poligono_coords: [number, number][] | string;
  cor_poligono: string;
  descricao: string;
}

interface UsuarioRow extends QueryResultRow {
  id: number;
  nome: string;
  email: string;
  cargo: string;
  instituicao: string;
  criado_em: string | Date;
}

@Injectable()
export class CatalogoRepository {
  constructor(@Inject(DatabaseConnection) private readonly db: DatabaseConnection) {}

  private parseJson<T>(val: T | string): T {
    if (typeof val === 'string') {
      return JSON.parse(val) as T;
    }
    return val;
  }

  private mapPraga(row: PragaRow): PragaModel {
    return {
      id: row.id,
      culturaId: row.cultura_id,
      nome: row.nome,
      nomeCientifico: row.nome_cientifico,
      ordemTaxonomica: row.ordem_taxonomica,
      familiaTaxonomica: row.familia_taxonomica,
      severidade: row.severidade,
      descricaoDano: row.descricao_dano,
      icone: row.icone,
      fasesSugeridas: this.parseJson<string[]>(row.fases_sugeridas),
    };
  }

  public async listarCulturasComPragas(): Promise<CulturaModel[]> {
    const culturasRes = await this.db.query<CulturaRow>(
      `SELECT id, nome, nome_cientifico, familia, descricao, icone, cor_tema, ordem_exibicao
       FROM culturas
       ORDER BY ordem_exibicao ASC, nome ASC`,
    );

    const pragasRes = await this.db.query<PragaRow>(
      `SELECT id, cultura_id, nome, nome_cientifico, ordem_taxonomica, familia_taxonomica,
              severidade, descricao_dano, icone, fases_sugeridas
       FROM pragas
       ORDER BY CASE severidade WHEN 'Chave' THEN 1 WHEN 'Principal' THEN 2 ELSE 3 END, nome ASC`,
    );

    const pragasPorCultura = new Map<string, PragaModel[]>();
    for (const pRow of pragasRes.rows) {
      const lista = pragasPorCultura.get(pRow.cultura_id) ?? [];
      lista.push(this.mapPraga(pRow));
      pragasPorCultura.set(pRow.cultura_id, lista);
    }

    return culturasRes.rows.map((c) => ({
      id: c.id,
      nome: c.nome,
      nomeCientifico: c.nome_cientifico,
      familia: c.familia,
      descricao: c.descricao,
      icone: c.icone,
      corTema: c.cor_tema,
      ordemExibicao: Number(c.ordem_exibicao),
      pragas: pragasPorCultura.get(c.id) ?? [],
    }));
  }

  public async buscarCulturaPorId(id: string): Promise<CulturaModel | null> {
    const culturaRes = await this.db.query<CulturaRow>(
      `SELECT id, nome, nome_cientifico, familia, descricao, icone, cor_tema, ordem_exibicao
       FROM culturas
       WHERE id = $1`,
      [id],
    );
    if (culturaRes.rows.length === 0) return null;

    const c = culturaRes.rows[0];
    const pragasRes = await this.db.query<PragaRow>(
      `SELECT id, cultura_id, nome, nome_cientifico, ordem_taxonomica, familia_taxonomica,
              severidade, descricao_dano, icone, fases_sugeridas
       FROM pragas
       WHERE cultura_id = $1
       ORDER BY CASE severidade WHEN 'Chave' THEN 1 WHEN 'Principal' THEN 2 ELSE 3 END, nome ASC`,
      [id],
    );

    return {
      id: c.id,
      nome: c.nome,
      nomeCientifico: c.nome_cientifico,
      familia: c.familia,
      descricao: c.descricao,
      icone: c.icone,
      corTema: c.cor_tema,
      ordemExibicao: Number(c.ordem_exibicao),
      pragas: pragasRes.rows.map((row) => this.mapPraga(row)),
    };
  }

  public async buscarPragaPorId(id: string): Promise<PragaModel | null> {
    const res = await this.db.query<PragaRow>(
      `SELECT id, cultura_id, nome, nome_cientifico, ordem_taxonomica, familia_taxonomica,
              severidade, descricao_dano, icone, fases_sugeridas
       FROM pragas
       WHERE id = $1`,
      [id],
    );
    if (res.rows.length === 0) return null;
    return this.mapPraga(res.rows[0]);
  }

  public async listarAreasExperimentais(): Promise<AreaExperimentalModel[]> {
    const res = await this.db.query<AreaRow>(
      `SELECT id, nome, subtitulo, localizacao, hectares, lat_centro, lng_centro,
              poligono_coords, cor_poligono, descricao
       FROM areas_experimentais
       ORDER BY id ASC`,
    );

    return res.rows.map((row) => ({
      id: row.id,
      nome: row.nome,
      subtitulo: row.subtitulo,
      localizacao: row.localizacao,
      hectares: Number(row.hectares),
      latCentro: Number(row.lat_centro),
      lngCentro: Number(row.lng_centro),
      poligonoCoords: this.parseJson<[number, number][]>(row.poligono_coords),
      corPoligono: row.cor_poligono,
      descricao: row.descricao,
    }));
  }

  public async listarUsuarios(): Promise<UsuarioModel[]> {
    const res = await this.db.query<UsuarioRow>(
      `SELECT id, nome, email, cargo, instituicao, criado_em
       FROM usuarios
       ORDER BY id ASC`,
    );

    return res.rows.map((row) => ({
      id: Number(row.id),
      nome: row.nome,
      email: row.email,
      cargo: row.cargo,
      instituicao: row.instituicao,
      criadoEm:
        row.criado_em instanceof Date
          ? row.criado_em.toISOString()
          : String(row.criado_em),
    }));
  }
}
