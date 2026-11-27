import { Inject, Injectable } from '@nestjs/common';
import { CatalogoRepository } from '../repositories/CatalogoRepository';
import { CenarioRepository } from '../repositories/CenarioRepository';
import { LifeTableMathEngine } from './LifeTableMathEngine';
import {
  ApiException,
  AreaExperimentalModel,
  AtualizarCelulaContagemDTO,
  AtualizarCenarioMetadadosDTO,
  CenarioAnaliticoModel,
  CompleteEcologicalAnalysis,
  CriarCenarioDTO,
  PontoAmostralModel,
  SincronizarColetaDTO,
} from '../models/DomainModels';

export interface CenarioComAnalise {
  cenario: CenarioAnaliticoModel;
  analise: CompleteEcologicalAnalysis;
}

@Injectable()
export class CenarioService {
  constructor(
    @Inject(CenarioRepository) private readonly cenarioRepo: CenarioRepository,
    @Inject(CatalogoRepository) private readonly catalogoRepo: CatalogoRepository,
    @Inject(LifeTableMathEngine) private readonly mathEngine: LifeTableMathEngine,
  ) {}

  public async listarCenarios(): Promise<CenarioAnaliticoModel[]> {
    return this.cenarioRepo.listarTodosCenariosCompletos();
  }

  public async buscarCenarioComAnalise(id: string): Promise<CenarioComAnalise> {
    const cenario = await this.cenarioRepo.buscarCenarioPorId(id);
    if (!cenario) {
      throw new ApiException(404, `Cenário "${id}" não encontrado.`);
    }
    const analise = this.mathEngine.computeCompleteAnalysis(
      cenario.talhoes,
      cenario.fases,
      cenario.usar100rxPlanilha,
    );
    return { cenario, analise };
  }

  public async criarNovoCenario(
    dto: CriarCenarioDTO,
  ): Promise<CenarioAnaliticoModel> {
    const nome = dto.nome?.trim();
    const criadoPor = dto.criadoPor?.trim();
    if (!nome) {
      throw new ApiException(400, 'O nome do cenário analítico é obrigatório.');
    }
    if (!criadoPor) {
      throw new ApiException(400, 'O nome do agrônomo/usuário responsável é obrigatório.');
    }

    const qtdTalhoes = Number(dto.quantidadeTalhoes);
    const amostrasPorTalhao = Number(dto.amostrasPorTalhao);
    if (!Number.isInteger(qtdTalhoes) || qtdTalhoes < 2 || qtdTalhoes > 50) {
      throw new ApiException(
        400,
        'A quantidade de talhões deve ser um número inteiro entre 2 e 50.',
      );
    }
    if (
      !Number.isInteger(amostrasPorTalhao) ||
      amostrasPorTalhao < 1 ||
      amostrasPorTalhao > 100
    ) {
      throw new ApiException(
        400,
        'A quantidade de amostras por talhão deve ser um número inteiro entre 1 e 100.',
      );
    }

    const cultura = await this.catalogoRepo.buscarCulturaPorId(dto.culturaId);
    if (!cultura) {
      throw new ApiException(404, `Cultura "${dto.culturaId}" não encontrada.`);
    }
    const praga = await this.catalogoRepo.buscarPragaPorId(dto.pragaId);
    if (!praga || praga.culturaId !== cultura.id) {
      throw new ApiException(
        400,
        `A praga "${dto.pragaId}" não pertence à cultura "${cultura.nome}".`,
      );
    }

    const areas = await this.catalogoRepo.listarAreasExperimentais();
    if (areas.length === 0) {
      throw new ApiException(
        500,
        'Nenhuma área experimental da UniRV cadastrada no banco de dados.',
      );
    }

    const fases =
      praga.fasesSugeridas.length >= 2
        ? praga.fasesSugeridas
        : ['Ovo', 'Jovem', 'Adulto'];

    const talhoes = this.gerarTalhoesIniciais(
      qtdTalhoes,
      amostrasPorTalhao,
      fases.length,
      areas,
      Boolean(dto.iniciarZerado),
    );

    const id = `cenario-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    return this.cenarioRepo.criarCenario({
      id,
      nome,
      criadoPor,
      usuarioId: dto.usuarioId ?? null,
      culturaId: cultura.id,
      pragaId: praga.id,
      observacoes: dto.observacoes?.trim() ?? '',
      usar100rxPlanilha: false,
      fases,
      talhoes,
    });
  }

  public async atualizarMetadados(
    id: string,
    dto: AtualizarCenarioMetadadosDTO,
  ): Promise<CenarioAnaliticoModel> {
    if (!dto.nome?.trim() || !dto.criadoPor?.trim()) {
      throw new ApiException(
        400,
        'Nome do cenário e responsável técnico são obrigatórios.',
      );
    }
    const atualizado = await this.cenarioRepo.atualizarMetadados(id, {
      nome: dto.nome.trim(),
      criadoPor: dto.criadoPor.trim(),
      criadoEm: dto.criadoEm,
      observacoes: dto.observacoes,
      usar100rxPlanilha: dto.usar100rxPlanilha,
    });
    if (!atualizado) {
      throw new ApiException(404, `Cenário "${id}" não encontrado.`);
    }
    return atualizado;
  }

  public async sincronizarColeta(
    id: string,
    dto: SincronizarColetaDTO,
  ): Promise<CenarioAnaliticoModel> {
    if (!Array.isArray(dto.fases) || dto.fases.length < 2) {
      throw new ApiException(
        400,
        'O cenário deve possuir ao menos 2 fases fenológicas.',
      );
    }
    if (!Array.isArray(dto.talhoes) || dto.talhoes.length < 2) {
      throw new ApiException(
        400,
        'O cenário deve possuir ao menos 2 talhões para análise estatística.',
      );
    }

    const fasesLimpa = dto.fases.map((f) => String(f).trim()).filter(Boolean);
    if (fasesLimpa.length < 2) {
      throw new ApiException(400, 'Nomes das fases fenológicas inválidos.');
    }

    const talhoesNormalizados = dto.talhoes.map((t, idx) => {
      const amostras = (t.amostras ?? []).map((a, aIdx) => ({
        indiceAmostra: aIdx,
        codigoAmostra: a.codigoAmostra || `A${aIdx + 1}`,
        latitude: Number(a.latitude),
        longitude: Number(a.longitude),
      }));
      const contagens = fasesLimpa.map((_, fIdx) =>
        amostras.map((_, aIdx) =>
          Math.max(0, Math.round(Number(t.contagensPorFase?.[fIdx]?.[aIdx] ?? 0))),
        ),
      );
      return {
        numeroTalhao: idx + 1,
        nomeTalhao: t.nomeTalhao?.trim() || `Talhão ${idx + 1}`,
        areaExperimentalId: t.areaExperimentalId ?? null,
        latCentro: Number(t.latCentro),
        lngCentro: Number(t.lngCentro),
        amostras,
        contagensPorFase: contagens,
      };
    });

    const atualizado = await this.cenarioRepo.substituirTalhoesEFases(
      id,
      fasesLimpa,
      talhoesNormalizados,
      dto.usar100rxPlanilha,
    );
    if (!atualizado) {
      throw new ApiException(404, `Cenário "${id}" não encontrado.`);
    }
    return atualizado;
  }

  public async atualizarCelulaContagem(
    cenarioId: string,
    numeroTalhao: number,
    dto: AtualizarCelulaContagemDTO,
  ): Promise<{ ok: boolean; cenarioId: string; numeroTalhao: number }> {
    const ordemFase = Number(dto.ordemFase);
    const indiceAmostra = Number(dto.indiceAmostra);
    const quantidade = Number(dto.quantidadeIndividuos);

    if (
      !Number.isInteger(numeroTalhao) ||
      numeroTalhao < 1 ||
      !Number.isInteger(ordemFase) ||
      ordemFase < 0 ||
      !Number.isInteger(indiceAmostra) ||
      indiceAmostra < 0
    ) {
      throw new ApiException(400, 'Índices de talhão, fase ou amostra inválidos.');
    }
    if (!Number.isFinite(quantidade) || quantidade < 0) {
      throw new ApiException(
        400,
        'A quantidade de indivíduos deve ser um inteiro não-negativo.',
      );
    }

    const ok = await this.cenarioRepo.atualizarValorAmostra(
      cenarioId,
      numeroTalhao,
      ordemFase,
      indiceAmostra,
      Math.round(quantidade),
    );
    if (!ok) {
      throw new ApiException(
        404,
        `Talhão ${numeroTalhao} do cenário "${cenarioId}" não encontrado.`,
      );
    }

    return { ok: true, cenarioId, numeroTalhao };
  }

  public async moverRegiaoDoTalhao(
    cenarioId: string,
    numeroTalhao: number,
    lat: number,
    lng: number,
  ): Promise<CenarioAnaliticoModel> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new ApiException(400, 'Latitude e longitude válidas são obrigatórias.');
    }

    const cenario = await this.cenarioRepo.buscarCenarioPorId(cenarioId);
    if (!cenario) {
      throw new ApiException(404, `Cenário "${cenarioId}" não encontrado.`);
    }

    const talhao = cenario.talhoes.find((t) => t.numeroTalhao === numeroTalhao);
    if (!talhao) {
      throw new ApiException(
        404,
        `Talhão ${numeroTalhao} não encontrado no cenário "${cenarioId}".`,
      );
    }

    const deltaLat = lat - talhao.latCentro;
    const deltaLng = lng - talhao.lngCentro;

    const novasAmostras: PontoAmostralModel[] = talhao.amostras.map((am) => ({
      indiceAmostra: am.indiceAmostra,
      codigoAmostra: am.codigoAmostra,
      latitude: Number((am.latitude + deltaLat).toFixed(6)),
      longitude: Number((am.longitude + deltaLng).toFixed(6)),
    }));

    const areas = await this.catalogoRepo.listarAreasExperimentais();
    const areaMaisProxima = this.encontrarAreaMaisProxima(lat, lng, areas);

    const atualizado = await this.cenarioRepo.moverRegiaoTalhao(
      cenarioId,
      numeroTalhao,
      Number(lat.toFixed(6)),
      Number(lng.toFixed(6)),
      areaMaisProxima?.id ?? null,
      novasAmostras,
    );
    if (!atualizado) {
      throw new ApiException(404, 'Falha ao atualizar posição do talhão.');
    }
    return atualizado;
  }

  public async duplicarCenario(id: string): Promise<CenarioAnaliticoModel> {
    const novoId = `cenario-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const clonado = await this.cenarioRepo.duplicarCenario(id, novoId);
    if (!clonado) {
      throw new ApiException(404, `Cenário "${id}" não encontrado.`);
    }
    return clonado;
  }

  public async excluirCenario(id: string): Promise<{ deletedId: string }> {
    const total = await this.cenarioRepo.contarCenarios();
    if (total <= 1) {
      throw new ApiException(
        400,
        'Não é possível excluir o único cenário restante. Mantenha ao menos um cenário ativo.',
      );
    }
    const removido = await this.cenarioRepo.excluirCenario(id);
    if (!removido) {
      throw new ApiException(404, `Cenário "${id}" não encontrado.`);
    }
    return { deletedId: id };
  }

  private encontrarAreaMaisProxima(
    lat: number,
    lng: number,
    areas: AreaExperimentalModel[],
  ): AreaExperimentalModel | null {
    let melhor: AreaExperimentalModel | null = null;
    let menorDist = Infinity;
    for (const area of areas) {
      const dist = this.haversineKm(lat, lng, area.latCentro, area.lngCentro);
      if (dist < menorDist) {
        menorDist = dist;
        melhor = area;
      }
    }
    return melhor;
  }

  private haversineKm(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private gerarTalhoesIniciais(
    qtdTalhoes: number,
    amostrasPorTalhao: number,
    qtdFases: number,
    areas: AreaExperimentalModel[],
    iniciarZerado: boolean,
  ) {
    const cols = Math.max(2, Math.ceil(Math.sqrt(amostrasPorTalhao)));
    const rows = Math.ceil(amostrasPorTalhao / cols);

    return Array.from({ length: qtdTalhoes }, (_, tIdx) => {
      const area = areas[tIdx % areas.length];
      const latCenter = Number(
        (area.latCentro + ((Math.floor(tIdx / areas.length) % 3) - 1) * 0.0014).toFixed(6),
      );
      const lngCenter = Number(
        (area.lngCentro + (((tIdx % 2) - 0.5) * 0.0016)).toFixed(6),
      );

      const amostras: PontoAmostralModel[] = Array.from(
        { length: amostrasPorTalhao },
        (_, aIdx) => {
          const r = Math.floor(aIdx / cols);
          const c = aIdx % cols;
          return {
            indiceAmostra: aIdx,
            codigoAmostra: `A${aIdx + 1}`,
            latitude: Number(
              (latCenter + (r - (rows - 1) / 2) * 0.00042).toFixed(6),
            ),
            longitude: Number(
              (lngCenter + (c - (cols - 1) / 2) * 0.00045).toFixed(6),
            ),
          };
        },
      );

      const contagensPorFase: number[][] = Array.from(
        { length: qtdFases },
        (_, fIdx) =>
          Array.from({ length: amostrasPorTalhao }, (_, aIdx) => {
            if (iniciarZerado) return 0;
            const fatorSobrevivencia = Math.pow(0.76, fIdx);
            const variacaoTalhao = 1 + ((tIdx % 4) - 1.5) * 0.14;
            const base = (12 + ((tIdx + aIdx) % 5)) * variacaoTalhao;
            return Math.max(1, Math.round(base * fatorSobrevivencia));
          }),
      );

      // Garante L_x >= L_{x+1} na geração realista
      if (!iniciarZerado) {
        for (let aIdx = 0; aIdx < amostrasPorTalhao; aIdx++) {
          for (let fIdx = 1; fIdx < qtdFases; fIdx++) {
            if (contagensPorFase[fIdx][aIdx] >= contagensPorFase[fIdx - 1][aIdx]) {
              contagensPorFase[fIdx][aIdx] = Math.max(
                1,
                contagensPorFase[fIdx - 1][aIdx] - 1,
              );
            }
          }
        }
      }

      return {
        numeroTalhao: tIdx + 1,
        nomeTalhao: `Talhão ${tIdx + 1}`,
        areaExperimentalId: area.id,
        latCentro: latCenter,
        lngCentro: lngCenter,
        amostras,
        contagensPorFase,
      };
    });
  }
}
