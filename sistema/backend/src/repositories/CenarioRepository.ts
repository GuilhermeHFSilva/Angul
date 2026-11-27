import { Inject, Injectable } from '@nestjs/common';
import {
  DatabaseConnection,
  QueryExecutor,
  QueryResultRow,
} from '../config/DatabaseConnection';
import {
  AtualizarCenarioMetadadosDTO,
  CenarioAnaliticoModel,
  PontoAmostralModel,
  TalhaoModel,
} from '../models/DomainModels';

interface CenarioRow extends QueryResultRow {
  id: string;
  nome: string;
  criado_por: string;
  usuario_id: number | null;
  cultura_id: string;
  cultura_nome: string;
  cultura_cientifico: string;
  cultura_icone: string;
  praga_id: string;
  praga_nome: string;
  praga_cientifico: string;
  praga_icone: string;
  observacoes: string;
  usar_100rx_planilha: boolean;
  criado_em: string | Date;
  atualizado_em: string | Date;
}

interface FaseRow extends QueryResultRow {
  cenario_id: string;
  ordem_fase: number;
  nome_fase: string;
}

interface TalhaoRow extends QueryResultRow {
  id: number;
  cenario_id: string;
  area_experimental_id: string | null;
  area_nome: string | null;
  numero_talhao: number;
  nome_talhao: string;
  lat_centro: number;
  lng_centro: number;
}

interface AmostraRow extends QueryResultRow {
  talhao_id: number;
  indice_amostra: number;
  codigo_amostra: string;
  latitude: number;
  longitude: number;
}

interface ContagemRow extends QueryResultRow {
  talhao_id: number;
  ordem_fase: number;
  indice_amostra: number;
  quantidade_individuos: number;
}

@Injectable()
export class CenarioRepository {
  constructor(@Inject(DatabaseConnection) private readonly db: DatabaseConnection) {}

  private toIso(value: string | Date): string {
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  }

  private async montarCenarios(
    executor: QueryExecutor,
    cenarioIdFiltro?: string,
  ): Promise<CenarioAnaliticoModel[]> {
    const whereClause = cenarioIdFiltro ? 'WHERE c.id = $1' : '';
    const params = cenarioIdFiltro ? [cenarioIdFiltro] : [];

    const cenariosRes = await executor.query<CenarioRow>(
      `SELECT c.id, c.nome, c.criado_por, c.usuario_id,
              c.cultura_id, cu.nome AS cultura_nome, cu.nome_cientifico AS cultura_cientifico, cu.icone AS cultura_icone,
              c.praga_id, pr.nome AS praga_nome, pr.nome_cientifico AS praga_cientifico, pr.icone AS praga_icone,
              c.observacoes, c.usar_100rx_planilha, c.criado_em, c.atualizado_em
       FROM cenarios_analiticos c
       JOIN culturas cu ON cu.id = c.cultura_id
       JOIN pragas pr ON pr.id = c.praga_id
       ${whereClause}
       ORDER BY c.criado_em ASC, c.id ASC`,
      params,
    );

    if (cenariosRes.rows.length === 0) return [];

    const fasesWhere = cenarioIdFiltro ? 'WHERE cenario_id = $1' : '';
    const fasesRes = await executor.query<FaseRow>(
      `SELECT cenario_id, ordem_fase, nome_fase
       FROM cenario_fases
       ${fasesWhere}
       ORDER BY cenario_id ASC, ordem_fase ASC`,
      params,
    );

    const talhoesWhere = cenarioIdFiltro ? 'WHERE t.cenario_id = $1' : '';
    const talhoesRes = await executor.query<TalhaoRow>(
      `SELECT t.id, t.cenario_id, t.area_experimental_id, a.nome AS area_nome,
              t.numero_talhao, t.nome_talhao, t.lat_centro, t.lng_centro
       FROM talhoes t
       LEFT JOIN areas_experimentais a ON a.id = t.area_experimental_id
       ${talhoesWhere}
       ORDER BY t.cenario_id ASC, t.numero_talhao ASC`,
      params,
    );

    const amostrasWhere = cenarioIdFiltro
      ? 'WHERE t.cenario_id = $1'
      : '';
    const amostrasRes = await executor.query<AmostraRow>(
      `SELECT am.talhao_id, am.indice_amostra, am.codigo_amostra, am.latitude, am.longitude
       FROM amostras_coleta am
       JOIN talhoes t ON t.id = am.talhao_id
       ${amostrasWhere}
       ORDER BY am.talhao_id ASC, am.indice_amostra ASC`,
      params,
    );

    const contagensRes = await executor.query<ContagemRow>(
      `SELECT co.talhao_id, co.ordem_fase, co.indice_amostra, co.quantidade_individuos
       FROM contagens_fase co
       JOIN talhoes t ON t.id = co.talhao_id
       ${amostrasWhere}
       ORDER BY co.talhao_id ASC, co.ordem_fase ASC, co.indice_amostra ASC`,
      params,
    );

    const fasesPorCenario = new Map<string, string[]>();
    for (const f of fasesRes.rows) {
      const lista = fasesPorCenario.get(f.cenario_id) ?? [];
      lista.push(f.nome_fase);
      fasesPorCenario.set(f.cenario_id, lista);
    }

    const amostrasPorTalhao = new Map<number, PontoAmostralModel[]>();
    for (const am of amostrasRes.rows) {
      const lista = amostrasPorTalhao.get(Number(am.talhao_id)) ?? [];
      lista.push({
        indiceAmostra: Number(am.indice_amostra),
        codigoAmostra: am.codigo_amostra,
        latitude: Number(am.latitude),
        longitude: Number(am.longitude),
      });
      amostrasPorTalhao.set(Number(am.talhao_id), lista);
    }

    const contagensPorTalhao = new Map<number, Map<string, number>>();
    for (const co of contagensRes.rows) {
      const tid = Number(co.talhao_id);
      let mapa = contagensPorTalhao.get(tid);
      if (!mapa) {
        mapa = new Map<string, number>();
        contagensPorTalhao.set(tid, mapa);
      }
      mapa.set(`${co.ordem_fase}:${co.indice_amostra}`, Number(co.quantidade_individuos));
    }

    const talhoesPorCenario = new Map<string, TalhaoModel[]>();
    for (const t of talhoesRes.rows) {
      const tid = Number(t.id);
      const numFases = (fasesPorCenario.get(t.cenario_id) ?? []).length;
      const amostras = amostrasPorTalhao.get(tid) ?? [];
      const numAmostras = amostras.length;
      const mapaContagem = contagensPorTalhao.get(tid) ?? new Map<string, number>();

      const matriz: number[][] = [];
      for (let fIdx = 0; fIdx < numFases; fIdx++) {
        const linha: number[] = [];
        for (let aIdx = 0; aIdx < numAmostras; aIdx++) {
          linha.push(mapaContagem.get(`${fIdx}:${aIdx}`) ?? 0);
        }
        matriz.push(linha);
      }

      const listaTalhoes = talhoesPorCenario.get(t.cenario_id) ?? [];
      listaTalhoes.push({
        id: tid,
        numeroTalhao: Number(t.numero_talhao),
        nomeTalhao: t.nome_talhao,
        areaExperimentalId: t.area_experimental_id,
        areaExperimentalNome: t.area_nome ?? undefined,
        latCentro: Number(t.lat_centro),
        lngCentro: Number(t.lng_centro),
        amostras,
        contagensPorFase: matriz,
      });
      talhoesPorCenario.set(t.cenario_id, listaTalhoes);
    }

    return cenariosRes.rows.map((c) => ({
      id: c.id,
      nome: c.nome,
      criadoPor: c.criado_por,
      usuarioId: c.usuario_id !== null ? Number(c.usuario_id) : null,
      culturaId: c.cultura_id,
      culturaNome: c.cultura_nome,
      culturaCientifico: c.cultura_cientifico,
      culturaIcone: c.cultura_icone,
      pragaId: c.praga_id,
      pragaNome: c.praga_nome,
      pragaCientifico: c.praga_cientifico,
      pragaIcone: c.praga_icone,
      observacoes: c.observacoes,
      usar100rxPlanilha: Boolean(c.usar_100rx_planilha),
      criadoEm: this.toIso(c.criado_em),
      atualizadoEm: this.toIso(c.atualizado_em),
      fases: fasesPorCenario.get(c.id) ?? [],
      talhoes: talhoesPorCenario.get(c.id) ?? [],
    }));
  }

  public async listarTodosCenariosCompletos(): Promise<CenarioAnaliticoModel[]> {
    return this.montarCenarios(this.db);
  }

  public async buscarCenarioPorId(id: string): Promise<CenarioAnaliticoModel | null> {
    const lista = await this.montarCenarios(this.db, id);
    return lista[0] ?? null;
  }

  public async contarCenarios(): Promise<number> {
    const res = await this.db.query<{ total: number }>(
      'SELECT COUNT(*)::int AS total FROM cenarios_analiticos',
    );
    return Number(res.rows[0]?.total ?? 0);
  }

  private async inserirEstruturaFilha(
    tx: QueryExecutor,
    cenarioId: string,
    fases: string[],
    talhoes: Array<{
      numeroTalhao: number;
      nomeTalhao: string;
      areaExperimentalId: string | null;
      latCentro: number;
      lngCentro: number;
      amostras: PontoAmostralModel[];
      contagensPorFase: number[][];
    }>,
  ): Promise<void> {
    for (let fIdx = 0; fIdx < fases.length; fIdx++) {
      await tx.query(
        `INSERT INTO cenario_fases (cenario_id, ordem_fase, nome_fase)
         VALUES ($1, $2, $3)`,
        [cenarioId, fIdx, fases[fIdx]],
      );
    }

    for (const talhao of talhoes) {
      const talhaoRes = await tx.query<{ id: number }>(
        `INSERT INTO talhoes (cenario_id, area_experimental_id, numero_talhao, nome_talhao, lat_centro, lng_centro)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
          cenarioId,
          talhao.areaExperimentalId,
          talhao.numeroTalhao,
          talhao.nomeTalhao,
          talhao.latCentro,
          talhao.lngCentro,
        ],
      );
      const talhaoId = Number(talhaoRes.rows[0].id);

      for (const amostra of talhao.amostras) {
        await tx.query(
          `INSERT INTO amostras_coleta (talhao_id, indice_amostra, codigo_amostra, latitude, longitude)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            talhaoId,
            amostra.indiceAmostra,
            amostra.codigoAmostra,
            amostra.latitude,
            amostra.longitude,
          ],
        );
      }

      for (let fIdx = 0; fIdx < fases.length; fIdx++) {
        const linha = talhao.contagensPorFase[fIdx] ?? [];
        for (let aIdx = 0; aIdx < talhao.amostras.length; aIdx++) {
          const qtd = Math.max(0, Math.round(Number(linha[aIdx] ?? 0)));
          await tx.query(
            `INSERT INTO contagens_fase (talhao_id, ordem_fase, indice_amostra, quantidade_individuos)
             VALUES ($1, $2, $3, $4)`,
            [talhaoId, fIdx, aIdx, qtd],
          );
        }
      }
    }
  }

  public async criarCenario(input: {
    id: string;
    nome: string;
    criadoPor: string;
    usuarioId: number | null;
    culturaId: string;
    pragaId: string;
    observacoes: string;
    usar100rxPlanilha: boolean;
    fases: string[];
    talhoes: Array<{
      numeroTalhao: number;
      nomeTalhao: string;
      areaExperimentalId: string | null;
      latCentro: number;
      lngCentro: number;
      amostras: PontoAmostralModel[];
      contagensPorFase: number[][];
    }>;
  }): Promise<CenarioAnaliticoModel> {
    await this.db.withTransaction(async (tx) => {
      await tx.query(
        `INSERT INTO cenarios_analiticos
           (id, nome, criado_por, usuario_id, cultura_id, praga_id, observacoes, usar_100rx_planilha)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          input.id,
          input.nome,
          input.criadoPor,
          input.usuarioId,
          input.culturaId,
          input.pragaId,
          input.observacoes,
          input.usar100rxPlanilha,
        ],
      );

      await this.inserirEstruturaFilha(tx, input.id, input.fases, input.talhoes);
    });

    const criado = await this.buscarCenarioPorId(input.id);
    if (!criado) {
      throw new Error('Falha ao recuperar cenário recém-criado.');
    }
    return criado;
  }

  public async atualizarMetadados(
    id: string,
    dto: AtualizarCenarioMetadadosDTO,
  ): Promise<CenarioAnaliticoModel | null> {
    const res = await this.db.query<{ id: string }>(
      `UPDATE cenarios_analiticos
       SET nome = $2,
           criado_por = $3,
           criado_em = COALESCE($4::timestamptz, criado_em),
           observacoes = COALESCE($5, observacoes),
           usar_100rx_planilha = COALESCE($6, usar_100rx_planilha),
           atualizado_em = NOW()
       WHERE id = $1
       RETURNING id`,
      [
        id,
        dto.nome,
        dto.criadoPor,
        dto.criadoEm ?? null,
        dto.observacoes ?? null,
        dto.usar100rxPlanilha ?? null,
      ],
    );
    if (res.rows.length === 0) return null;
    return this.buscarCenarioPorId(id);
  }

  public async substituirTalhoesEFases(
    cenarioId: string,
    fases: string[],
    talhoes: Array<{
      numeroTalhao: number;
      nomeTalhao: string;
      areaExperimentalId: string | null;
      latCentro: number;
      lngCentro: number;
      amostras: PontoAmostralModel[];
      contagensPorFase: number[][];
    }>,
    usar100rxPlanilha?: boolean,
  ): Promise<CenarioAnaliticoModel | null> {
    const encontrado = await this.db.withTransaction(async (tx) => {
      const check = await tx.query<{ id: string }>(
        'SELECT id FROM cenarios_analiticos WHERE id = $1',
        [cenarioId],
      );
      if (check.rows.length === 0) return false;

      await tx.query(
        `UPDATE cenarios_analiticos
         SET usar_100rx_planilha = COALESCE($2, usar_100rx_planilha),
             atualizado_em = NOW()
         WHERE id = $1`,
        [cenarioId, usar100rxPlanilha ?? null],
      );

      await tx.query('DELETE FROM cenario_fases WHERE cenario_id = $1', [cenarioId]);
      await tx.query('DELETE FROM talhoes WHERE cenario_id = $1', [cenarioId]);

      await this.inserirEstruturaFilha(tx, cenarioId, fases, talhoes);
      return true;
    });

    if (!encontrado) return null;
    return this.buscarCenarioPorId(cenarioId);
  }

  public async atualizarValorAmostra(
    cenarioId: string,
    numeroTalhao: number,
    ordemFase: number,
    indiceAmostra: number,
    quantidade: number,
  ): Promise<boolean> {
    return this.db.withTransaction(async (tx) => {
      const talhaoRes = await tx.query<{ id: number }>(
        `SELECT id FROM talhoes WHERE cenario_id = $1 AND numero_talhao = $2`,
        [cenarioId, numeroTalhao],
      );
      if (talhaoRes.rows.length === 0) return false;

      const talhaoId = Number(talhaoRes.rows[0].id);

      await tx.query(
        `INSERT INTO contagens_fase (talhao_id, ordem_fase, indice_amostra, quantidade_individuos)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (talhao_id, ordem_fase, indice_amostra)
         DO UPDATE SET quantidade_individuos = EXCLUDED.quantidade_individuos`,
        [talhaoId, ordemFase, indiceAmostra, quantidade],
      );

      await tx.query(
        'UPDATE cenarios_analiticos SET atualizado_em = NOW() WHERE id = $1',
        [cenarioId],
      );
      return true;
    });
  }

  public async moverRegiaoTalhao(
    cenarioId: string,
    numeroTalhao: number,
    latCentro: number,
    lngCentro: number,
    areaExperimentalId: string | null,
    novasAmostras: PontoAmostralModel[],
  ): Promise<CenarioAnaliticoModel | null> {
    const atualizado = await this.db.withTransaction(async (tx) => {
      const talhaoRes = await tx.query<{ id: number }>(
        `UPDATE talhoes
         SET lat_centro = $3,
             lng_centro = $4,
             area_experimental_id = $5
         WHERE cenario_id = $1 AND numero_talhao = $2
         RETURNING id`,
        [cenarioId, numeroTalhao, latCentro, lngCentro, areaExperimentalId],
      );
      if (talhaoRes.rows.length === 0) return false;

      const talhaoId = Number(talhaoRes.rows[0].id);
      for (const am of novasAmostras) {
        await tx.query(
          `UPDATE amostras_coleta
           SET latitude = $3, longitude = $4
           WHERE talhao_id = $1 AND indice_amostra = $2`,
          [talhaoId, am.indiceAmostra, am.latitude, am.longitude],
        );
      }

      await tx.query(
        'UPDATE cenarios_analiticos SET atualizado_em = NOW() WHERE id = $1',
        [cenarioId],
      );
      return true;
    });

    if (!atualizado) return null;
    return this.buscarCenarioPorId(cenarioId);
  }

  public async duplicarCenario(
    origemId: string,
    novoId: string,
  ): Promise<CenarioAnaliticoModel | null> {
    const original = await this.buscarCenarioPorId(origemId);
    if (!original) return null;

    return this.criarCenario({
      id: novoId,
      nome: `${original.nome} (Cópia)`,
      criadoPor: original.criadoPor,
      usuarioId: original.usuarioId,
      culturaId: original.culturaId,
      pragaId: original.pragaId,
      observacoes: original.observacoes,
      usar100rxPlanilha: original.usar100rxPlanilha,
      fases: original.fases,
      talhoes: original.talhoes.map((t) => ({
        numeroTalhao: t.numeroTalhao,
        nomeTalhao: t.nomeTalhao,
        areaExperimentalId: t.areaExperimentalId,
        latCentro: t.latCentro,
        lngCentro: t.lngCentro,
        amostras: t.amostras,
        contagensPorFase: t.contagensPorFase,
      })),
    });
  }

  public async excluirCenario(id: string): Promise<boolean> {
    const res = await this.db.query<{ id: string }>(
      'DELETE FROM cenarios_analiticos WHERE id = $1 RETURNING id',
      [id],
    );
    return res.rows.length > 0;
  }
}
