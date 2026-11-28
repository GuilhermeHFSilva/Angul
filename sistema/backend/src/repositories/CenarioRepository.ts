import { Inject, Injectable } from '@nestjs/common';
import {
  DatabaseConnection,
  QueryExecutor,
  QueryResultRow,
} from '../config/DatabaseConnection';
import {
  AtualizarCenarioMetadadosDTO,
  CenarioAnaliticoModel,
  FaseCenarioModel,
  PontoAmostralModel,
  TalhaoModel,
} from '../models/DomainModels';

interface CenarioRow extends QueryResultRow {
  id: string;
  nome: string;
  usuario_id: number | null;
  usuario_nome: string;
  cultura_id: string;
  cultura_nome: string;
  cultura_cientifico: string;
  praga_id: string;
  praga_nome: string;
  praga_cientifico: string;
  praga_ordem: string | null;
  area_experimental_id: string | null;
  observacoes: string | null;
  ativo: boolean;
  criado_em: string | Date;
  atualizado_em: string | Date;
}

interface FaseRow extends QueryResultRow {
  cenario_id: string;
  codigo_fase: string;
  label: string;
  ordem: number;
  is_initial: boolean;
  is_terminal: boolean;
  is_nymph: boolean;
}

interface TalhaoRow extends QueryResultRow {
  id: number;
  cenario_id: string;
  numero_talhao: number;
  nome: string;
  area_experimental_id: string | null;
  area_nome: string | null;
  area_lat: string | number | null;
  area_lng: string | number | null;
}

interface AmostraRow extends QueryResultRow {
  talhao_id: number;
  indice_amostra: number;
  latitude: string | number;
  longitude: string | number;
  data_hora_coleta: string;
  observacao: string | null;
}

interface ContagemRow extends QueryResultRow {
  talhao_id: number;
  indice_amostra: number;
  codigo_fase: string;
  quantidade: string | number;
}

@Injectable()
export class CenarioRepository {
  constructor(
    @Inject(DatabaseConnection) private readonly db: DatabaseConnection,
  ) {}

  private toIso(value: string | Date): string {
    return value instanceof Date
      ? value.toISOString()
      : new Date(value).toISOString();
  }

  private resolvePestIcon(ordemRaw: string | null): string {
    const o = (ordemRaw || '').toLowerCase();
    if (o.includes('lepidoptera')) return 'assets/pragas/lepidoptera.svg';
    if (o.includes('coleoptera')) return 'assets/pragas/coleoptera.svg';
    if (o.includes('thysanoptera')) return 'assets/pragas/thysanoptera.svg';
    if (o.includes('diptera')) return 'assets/pragas/diptera.svg';
    return 'assets/pragas/hemiptera.svg';
  }

  private makeStageCode(label: string, idx: number, total: number): string {
    const paren = label.match(/\(([^)]+)\)/);
    if (paren && paren[1].trim().length <= 18) {
      return paren[1].trim();
    }
    if (idx === 0) return 'Ov';
    if (idx === total - 1) return 'Ad';
    return `F${idx}`;
  }

  private async montarCenarios(
    executor: QueryExecutor,
    cenarioIdFiltro?: string,
  ): Promise<CenarioAnaliticoModel[]> {
    const whereClause = cenarioIdFiltro ? 'WHERE c.id = $1' : '';
    const params = cenarioIdFiltro ? [cenarioIdFiltro] : [];

    const cenariosRes = await executor.query<CenarioRow>(
      `SELECT c.id, c.nome, c.usuario_id, c.usuario_nome,
              c.cultura_id, cu.nome AS cultura_nome, cu.nome_cientifico AS cultura_cientifico,
              c.praga_id, pr.nome_comum AS praga_nome, pr.nome_cientifico AS praga_cientifico, pr.ordem AS praga_ordem,
              c.area_experimental_id, c.observacoes, c.ativo, c.criado_em, c.atualizado_em
       FROM cenarios_analiticos c
       JOIN culturas cu ON cu.id = c.cultura_id
       JOIN pragas pr ON pr.id = c.praga_id
       ${whereClause}
       ORDER BY c.ativo DESC, c.criado_em DESC, c.id ASC`,
      params,
    );

    if (cenariosRes.rows.length === 0) return [];

    const fasesWhere = cenarioIdFiltro ? 'WHERE cenario_id = $1' : '';
    const fasesRes = await executor.query<FaseRow>(
      `SELECT cenario_id, codigo_fase, label, ordem, is_initial, is_terminal, is_nymph
       FROM cenario_fases
       ${fasesWhere}
       ORDER BY cenario_id ASC, ordem ASC`,
      params,
    );

    const talhoesWhere = cenarioIdFiltro ? 'WHERE t.cenario_id = $1' : '';
    const talhoesRes = await executor.query<TalhaoRow>(
      `SELECT t.id, t.cenario_id, t.numero_talhao, t.nome,
              t.area_experimental_id, a.nome_curto AS area_nome,
              a.latitude AS area_lat, a.longitude AS area_lng
       FROM talhoes t
       LEFT JOIN areas_experimentais a ON a.id = t.area_experimental_id
       ${talhoesWhere}
       ORDER BY t.cenario_id ASC, t.numero_talhao ASC`,
      params,
    );

    const amostrasWhere = cenarioIdFiltro ? 'WHERE t.cenario_id = $1' : '';
    const amostrasRes = await executor.query<AmostraRow>(
      `SELECT am.talhao_id, am.indice_amostra, am.latitude, am.longitude, am.data_hora_coleta, am.observacao
       FROM amostras_coleta am
       JOIN talhoes t ON t.id = am.talhao_id
       ${amostrasWhere}
       ORDER BY am.talhao_id ASC, am.indice_amostra ASC`,
      params,
    );

    const contagensRes = await executor.query<ContagemRow>(
      `SELECT co.talhao_id, co.indice_amostra, co.codigo_fase, co.quantidade
       FROM contagens_fase co
       JOIN talhoes t ON t.id = co.talhao_id
       ${amostrasWhere}
       ORDER BY co.talhao_id ASC, co.indice_amostra ASC`,
      params,
    );

    const fasesPorCenario = new Map<string, FaseCenarioModel[]>();
    for (const f of fasesRes.rows) {
      const lista = fasesPorCenario.get(f.cenario_id) ?? [];
      lista.push({
        codigoFase: f.codigo_fase,
        label: f.label,
        ordem: Number(f.ordem),
        isInitial: Boolean(f.is_initial),
        isTerminal: Boolean(f.is_terminal),
        isNymph: Boolean(f.is_nymph),
      });
      fasesPorCenario.set(f.cenario_id, lista);
    }

    const amostrasPorTalhao = new Map<number, PontoAmostralModel[]>();
    for (const am of amostrasRes.rows) {
      const idx = Number(am.indice_amostra);
      const lista = amostrasPorTalhao.get(Number(am.talhao_id)) ?? [];
      lista.push({
        indiceAmostra: idx,
        codigoAmostra: `A${idx + 1}`,
        latitude: Number(am.latitude),
        longitude: Number(am.longitude),
        dataHoraColeta: am.data_hora_coleta,
        observacao: am.observacao,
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
      mapa.set(`${co.codigo_fase}:${co.indice_amostra}`, Number(co.quantidade));
    }

    const talhoesPorCenario = new Map<string, TalhaoModel[]>();
    for (const t of talhoesRes.rows) {
      const tid = Number(t.id);
      const fasesMeta = fasesPorCenario.get(t.cenario_id) ?? [];
      const amostras = amostrasPorTalhao.get(tid) ?? [];
      const numAmostras = amostras.length;
      const mapaContagem =
        contagensPorTalhao.get(tid) ?? new Map<string, number>();

      const matriz: number[][] = fasesMeta.map((fm) =>
        Array.from(
          { length: numAmostras },
          (_, aIdx) => mapaContagem.get(`${fm.codigoFase}:${aIdx}`) ?? 0,
        ),
      );

      const latCentro =
        amostras.length > 0
          ? Number(
              (
                amostras.reduce((s, a) => s + a.latitude, 0) / amostras.length
              ).toFixed(6),
            )
          : Number(t.area_lat ?? -17.785303);
      const lngCentro =
        amostras.length > 0
          ? Number(
              (
                amostras.reduce((s, a) => s + a.longitude, 0) / amostras.length
              ).toFixed(6),
            )
          : Number(t.area_lng ?? -50.964869);

      const listaTalhoes = talhoesPorCenario.get(t.cenario_id) ?? [];
      listaTalhoes.push({
        id: tid,
        numeroTalhao: Number(t.numero_talhao),
        nomeTalhao: t.nome,
        areaExperimentalId: t.area_experimental_id,
        areaExperimentalNome: t.area_nome ?? undefined,
        latCentro,
        lngCentro,
        amostras,
        contagensPorFase: matriz,
      });
      talhoesPorCenario.set(t.cenario_id, listaTalhoes);
    }

    return cenariosRes.rows.map((c) => {
      const fasesMeta = fasesPorCenario.get(c.id) ?? [];
      return {
        id: c.id,
        nome: c.nome,
        criadoPor: c.usuario_nome,
        usuarioId: c.usuario_id !== null ? Number(c.usuario_id) : null,
        culturaId: c.cultura_id,
        culturaNome: c.cultura_nome,
        culturaCientifico: c.cultura_cientifico,
        culturaIcone: `assets/culturas/${c.cultura_id}.svg`,
        pragaId: c.praga_id,
        pragaNome: c.praga_nome,
        pragaCientifico: c.praga_cientifico,
        pragaIcone: this.resolvePestIcon(c.praga_ordem),
        areaExperimentalId: c.area_experimental_id,
        observacoes: c.observacoes ?? '',
        ativo: Boolean(c.ativo),
        usar100rxPlanilha: false,
        criadoEm: this.toIso(c.criado_em),
        atualizadoEm: this.toIso(c.atualizado_em),
        fases: fasesMeta.map((f) => f.label),
        fasesMeta,
        talhoes: talhoesPorCenario.get(c.id) ?? [],
      };
    });
  }

  public async listarTodosCenariosCompletos(): Promise<CenarioAnaliticoModel[]> {
    return this.montarCenarios(this.db);
  }

  public async buscarCenarioPorId(
    id: string,
  ): Promise<CenarioAnaliticoModel | null> {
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
    const usedCodes = new Set<string>();
    const codigosFase = fases.map((label, idx) => {
      let code = this.makeStageCode(label, idx, fases.length);
      let suffix = 2;
      while (usedCodes.has(code)) {
        code = `${code}_${suffix++}`;
      }
      usedCodes.add(code);
      return code;
    });

    for (let fIdx = 0; fIdx < fases.length; fIdx++) {
      const isInitial = fIdx === 0;
      const isTerminal = fIdx === fases.length - 1;
      await tx.query(
        `INSERT INTO cenario_fases (cenario_id, codigo_fase, label, ordem, is_initial, is_terminal, is_nymph)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          cenarioId,
          codigosFase[fIdx],
          fases[fIdx],
          fIdx + 1,
          isInitial,
          isTerminal,
          !isInitial && !isTerminal,
        ],
      );
    }

    for (const talhao of talhoes) {
      const talhaoRes = await tx.query<{ id: number }>(
        `INSERT INTO talhoes (cenario_id, numero_talhao, nome, area_experimental_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [
          cenarioId,
          talhao.numeroTalhao,
          talhao.nomeTalhao,
          talhao.areaExperimentalId,
        ],
      );
      const talhaoId = Number(talhaoRes.rows[0].id);

      for (const amostra of talhao.amostras) {
        await tx.query(
          `INSERT INTO amostras_coleta (talhao_id, indice_amostra, latitude, longitude, data_hora_coleta, observacao)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            talhaoId,
            amostra.indiceAmostra,
            amostra.latitude,
            amostra.longitude,
            amostra.dataHoraColeta ?? '2026-11-10 08:30',
            amostra.observacao ??
              `${talhao.nomeTalhao} — Amostra ${amostra.indiceAmostra + 1}`,
          ],
        );
      }

      for (let fIdx = 0; fIdx < fases.length; fIdx++) {
        const linha = talhao.contagensPorFase[fIdx] ?? [];
        for (let aIdx = 0; aIdx < talhao.amostras.length; aIdx++) {
          const qtd = Math.max(0, Number(linha[aIdx] ?? 0));
          await tx.query(
            `INSERT INTO contagens_fase (talhao_id, indice_amostra, codigo_fase, quantidade)
             VALUES ($1, $2, $3, $4)`,
            [talhaoId, aIdx, codigosFase[fIdx], qtd],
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
    areaExperimentalId: string | null;
    observacoes: string;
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
      const numTalhoes = input.talhoes.length;
      const numAmostras = input.talhoes[0]?.amostras.length ?? 10;

      await tx.query(
        `INSERT INTO cenarios_analiticos
           (id, nome, usuario_id, usuario_nome, cultura_id, praga_id, area_experimental_id,
            num_talhoes, num_amostras_por_talhao, observacoes, ativo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, FALSE)`,
        [
          input.id,
          input.nome,
          input.usuarioId,
          input.criadoPor,
          input.culturaId,
          input.pragaId,
          input.areaExperimentalId,
          numTalhoes,
          numAmostras,
          input.observacoes,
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
           usuario_nome = $3,
           criado_em = COALESCE($4::timestamp, criado_em),
           observacoes = COALESCE($5, observacoes),
           atualizado_em = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id`,
      [
        id,
        dto.nome,
        dto.criadoPor,
        dto.criadoEm ? dto.criadoEm.replace('T', ' ').replace('Z', '').slice(0, 19) : null,
        dto.observacoes ?? null,
      ],
    );
    if (res.rows.length === 0) return null;
    const updated = await this.buscarCenarioPorId(id);
    if (updated && dto.usar100rxPlanilha !== undefined) {
      updated.usar100rxPlanilha = dto.usar100rxPlanilha;
    }
    return updated;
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
  ): Promise<CenarioAnaliticoModel | null> {
    const encontrado = await this.db.withTransaction(async (tx) => {
      const check = await tx.query<{ id: string }>(
        'SELECT id FROM cenarios_analiticos WHERE id = $1',
        [cenarioId],
      );
      if (check.rows.length === 0) return false;

      const numTalhoes = talhoes.length;
      const numAmostras = talhoes[0]?.amostras.length ?? 1;

      await tx.query(
        `UPDATE cenarios_analiticos
         SET num_talhoes = $2,
             num_amostras_por_talhao = $3,
             atualizado_em = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [cenarioId, numTalhoes, numAmostras],
      );

      await tx.query('DELETE FROM cenario_fases WHERE cenario_id = $1', [
        cenarioId,
      ]);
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

      const fasesRes = await tx.query<{ codigo_fase: string }>(
        `SELECT codigo_fase FROM cenario_fases WHERE cenario_id = $1 ORDER BY ordem ASC`,
        [cenarioId],
      );
      const faseRow = fasesRes.rows[ordemFase];
      if (!faseRow) return false;

      const talhaoId = Number(talhaoRes.rows[0].id);

      await tx.query(
        `INSERT INTO contagens_fase (talhao_id, indice_amostra, codigo_fase, quantidade)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (talhao_id, indice_amostra, codigo_fase)
         DO UPDATE SET quantidade = EXCLUDED.quantidade`,
        [talhaoId, indiceAmostra, faseRow.codigo_fase, quantidade],
      );

      await tx.query(
        'UPDATE cenarios_analiticos SET atualizado_em = CURRENT_TIMESTAMP WHERE id = $1',
        [cenarioId],
      );
      return true;
    });
  }

  public async moverRegiaoTalhao(
    cenarioId: string,
    numeroTalhao: number,
    areaExperimentalId: string | null,
    novasAmostras: PontoAmostralModel[],
  ): Promise<CenarioAnaliticoModel | null> {
    const atualizado = await this.db.withTransaction(async (tx) => {
      const talhaoRes = await tx.query<{ id: number }>(
        `UPDATE talhoes
         SET area_experimental_id = $3
         WHERE cenario_id = $1 AND numero_talhao = $2
         RETURNING id`,
        [cenarioId, numeroTalhao, areaExperimentalId],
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
        'UPDATE cenarios_analiticos SET atualizado_em = CURRENT_TIMESTAMP WHERE id = $1',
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
      areaExperimentalId: original.areaExperimentalId ?? null,
      observacoes: original.observacoes,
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
