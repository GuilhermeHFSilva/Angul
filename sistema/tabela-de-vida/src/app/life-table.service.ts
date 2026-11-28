import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  ActiveTabId,
  AtualizarMetadadosPayload,
  CenarioAnalitico,
  CriarCenarioPayload,
  ImportMode,
  PlotData,
} from './life-table.models';
import {
  computeCriticalStageSummary,
  computeLifeTableForPlot,
  computeMeanLifeTable,
  parseTabularImportText,
} from './life-table.math';
import { SelecaoContextService } from './selecao-context.service';

@Injectable({ providedIn: 'root' })
export class LifeTableService {
  private readonly http = inject(HttpClient);
  private readonly selecaoCtx = inject(SelecaoContextService);
  public readonly apiBaseUrl = 'http://localhost:3000/api';

  public readonly cenarios = signal<CenarioAnalitico[]>([]);
  public readonly cenarioAtivoId = signal<string>('');
  public readonly selectedPlotIndex = signal<number>(0);
  public readonly activeTab = signal<ActiveTabId>(0);

  public readonly carregando = signal<boolean>(false);
  public readonly salvando = signal<boolean>(false);
  public readonly erroApi = signal<string | null>(null);
  public readonly toastMessage = signal<string | null>(null);

  public readonly cenarioAtivo = computed<CenarioAnalitico | null>(() => {
    const lista = this.cenarios();
    const id = this.cenarioAtivoId();
    return lista.find((c) => c.id === id) ?? lista[0] ?? null;
  });

  public readonly stages = computed<string[]>(
    () => this.cenarioAtivo()?.fases ?? [],
  );

  public readonly plots = computed<PlotData[]>(
    () => this.cenarioAtivo()?.talhoes ?? [],
  );

  public readonly useSpreadsheet100rx = computed<boolean>(
    () => this.cenarioAtivo()?.usar100rxPlanilha ?? false,
  );

  public readonly plotLifeTables = computed(() => {
    const cen = this.cenarioAtivo();
    if (!cen) return [];
    const firstL0 =
      cen.talhoes.length > 0
        ? computeLifeTableForPlot(cen.talhoes[0], cen.fases, false).L0
        : 0;
    return cen.talhoes.map((t) =>
      computeLifeTableForPlot(t, cen.fases, cen.usar100rxPlanilha, firstL0),
    );
  });

  public readonly selectedPlotLifeTable = computed(() => {
    const tables = this.plotLifeTables();
    const idx = Math.min(this.selectedPlotIndex(), Math.max(0, tables.length - 1));
    return tables[idx] ?? null;
  });

  public readonly meanLifeTable = computed(() => {
    const cen = this.cenarioAtivo();
    if (!cen) {
      return computeMeanLifeTable([], [], false);
    }
    return computeMeanLifeTable(
      cen.talhoes,
      cen.fases,
      cen.usar100rxPlanilha,
    );
  });

  public readonly criticalStageSummary = computed(() => {
    const cen = this.cenarioAtivo();
    if (!cen) return null;
    return computeCriticalStageSummary(
      cen.talhoes,
      cen.fases,
      cen.usar100rxPlanilha,
    );
  });

  private showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      if (this.toastMessage() === msg) {
        this.toastMessage.set(null);
      }
    }, 3200);
  }

  public getCriticalSummaryForCenario(cenario: CenarioAnalitico) {
    return computeCriticalStageSummary(
      cenario.talhoes,
      cenario.fases,
      cenario.usar100rxPlanilha,
    );
  }

  public async carregarCenariosDoBackend(preferId?: string): Promise<void> {
    this.carregando.set(true);
    this.erroApi.set(null);
    try {
      const lista = await firstValueFrom(
        this.http.get<CenarioAnalitico[]>(`${this.apiBaseUrl}/cenarios`),
      );
      this.cenarios.set(lista);
      const targetId =
        (preferId && lista.some((c) => c.id === preferId) && preferId) ||
        (lista.some((c) => c.id === this.cenarioAtivoId()) &&
          this.cenarioAtivoId()) ||
        lista[0]?.id ||
        '';

      this.cenarioAtivoId.set(targetId);
      const ativo = lista.find((c) => c.id === targetId);
      if (ativo) {
        this.selecaoCtx.selecionarCulturaEPragaPorIds(
          ativo.culturaId,
          ativo.pragaId,
        );
      }
      this.selectedPlotIndex.set(0);
    } catch (err) {
      this.erroApi.set(this.extractErrorMessage(err));
    } finally {
      this.carregando.set(false);
    }
  }

  public ativarCenario(id: string, irParaColeta = false): void {
    const encontrado = this.cenarios().find((c) => c.id === id);
    if (!encontrado) return;
    this.cenarioAtivoId.set(id);
    this.selectedPlotIndex.set(0);
    this.selecaoCtx.selecionarCulturaEPragaPorIds(
      encontrado.culturaId,
      encontrado.pragaId,
    );
    if (irParaColeta) {
      this.activeTab.set(1);
    }
  }

  public async criarCenario(
    payload: CriarCenarioPayload,
  ): Promise<CenarioAnalitico> {
    this.salvando.set(true);
    this.erroApi.set(null);
    try {
      const criado = await firstValueFrom(
        this.http.post<CenarioAnalitico>(
          `${this.apiBaseUrl}/cenarios`,
          payload,
        ),
      );
      this.cenarios.update((prev) => [...prev, criado]);
      this.ativarCenario(criado.id, true);
      this.showToast(`Cenário "${criado.nome}" criado e salvo no PostgreSQL.`);
      return criado;
    } catch (err) {
      const msg = this.extractErrorMessage(err);
      this.erroApi.set(msg);
      throw new Error(msg);
    } finally {
      this.salvando.set(false);
    }
  }

  public async atualizarMetadadosCenario(
    id: string,
    payload: AtualizarMetadadosPayload,
  ): Promise<CenarioAnalitico> {
    this.salvando.set(true);
    this.erroApi.set(null);
    try {
      const atualizado = await firstValueFrom(
        this.http.put<CenarioAnalitico>(
          `${this.apiBaseUrl}/cenarios/${id}`,
          payload,
        ),
      );
      this.replaceCenarioInSignal(atualizado);
      this.showToast('Metadados do cenário atualizados.');
      return atualizado;
    } catch (err) {
      const msg = this.extractErrorMessage(err);
      this.erroApi.set(msg);
      throw new Error(msg);
    } finally {
      this.salvando.set(false);
    }
  }

  public async duplicarCenario(id: string): Promise<CenarioAnalitico> {
    this.salvando.set(true);
    this.erroApi.set(null);
    try {
      const clonado = await firstValueFrom(
        this.http.post<CenarioAnalitico>(
          `${this.apiBaseUrl}/cenarios/${id}/duplicar`,
          {},
        ),
      );
      this.cenarios.update((prev) => [...prev, clonado]);
      this.showToast(`Cenário duplicado: "${clonado.nome}".`);
      return clonado;
    } catch (err) {
      const msg = this.extractErrorMessage(err);
      this.erroApi.set(msg);
      throw new Error(msg);
    } finally {
      this.salvando.set(false);
    }
  }

  public async excluirCenario(id: string): Promise<void> {
    this.salvando.set(true);
    this.erroApi.set(null);
    try {
      await firstValueFrom(
        this.http.delete(`${this.apiBaseUrl}/cenarios/${id}`),
      );
      const restantes = this.cenarios().filter((c) => c.id !== id);
      this.cenarios.set(restantes);
      if (this.cenarioAtivoId() === id && restantes.length > 0) {
        this.ativarCenario(restantes[0].id, false);
      }
      this.showToast('Cenário excluído em cascata.');
    } catch (err) {
      const msg = this.extractErrorMessage(err);
      this.erroApi.set(msg);
      throw new Error(msg);
    } finally {
      this.salvando.set(false);
    }
  }

  public async updateSampleValue(
    plotIdx: number,
    stageIdx: number,
    sampleIdx: number,
    rawVal: number,
  ): Promise<void> {
    const cen = this.cenarioAtivo();
    if (!cen) return;
    const val = Math.max(0, Math.round(Number(rawVal) || 0));
    const plot = cen.talhoes[plotIdx];
    if (!plot) return;

    this.cenarios.update((lista) =>
      lista.map((c) => {
        if (c.id !== cen.id) return c;
        const novosTalhoes = c.talhoes.map((t, tIdx) => {
          if (tIdx !== plotIdx) return t;
          const novaMatriz = t.contagensPorFase.map((row, fIdx) =>
            fIdx === stageIdx
              ? row.map((v, aIdx) => (aIdx === sampleIdx ? val : v))
              : row,
          );
          return { ...t, contagensPorFase: novaMatriz };
        });
        return { ...c, talhoes: novosTalhoes };
      }),
    );

    try {
      await firstValueFrom(
        this.http.patch(
          `${this.apiBaseUrl}/cenarios/${cen.id}/talhoes/${plot.numeroTalhao}/contagem`,
          {
            ordemFase: stageIdx,
            indiceAmostra: sampleIdx,
            quantidadeIndividuos: val,
          },
        ),
      );
    } catch (err) {
      this.erroApi.set(this.extractErrorMessage(err));
    }
  }

  public async addStage(nomeFase: string): Promise<void> {
    const cen = this.cenarioAtivo();
    const nome = nomeFase.trim();
    if (!cen || !nome) return;

    const insertPos = Math.max(1, cen.fases.length - 1);
    const novasFases = [
      ...cen.fases.slice(0, insertPos),
      nome,
      ...cen.fases.slice(insertPos),
    ];
    const novosTalhoes = cen.talhoes.map((t) => {
      const zeros = Array(t.amostras.length).fill(0);
      return {
        ...t,
        contagensPorFase: [
          ...t.contagensPorFase.slice(0, insertPos),
          zeros,
          ...t.contagensPorFase.slice(insertPos),
        ],
      };
    });

    await this.sincronizarCenarioAtivoNoBackend(novasFases, novosTalhoes);
    this.showToast(`Estágio "${nome}" adicionado ao cenário.`);
  }

  public async removeStage(stageIdx: number): Promise<void> {
    const cen = this.cenarioAtivo();
    if (!cen || cen.fases.length <= 2) return;

    const novasFases = cen.fases.filter((_, idx) => idx !== stageIdx);
    const novosTalhoes = cen.talhoes.map((t) => ({
      ...t,
      contagensPorFase: t.contagensPorFase.filter((_, idx) => idx !== stageIdx),
    }));

    await this.sincronizarCenarioAtivoNoBackend(novasFases, novosTalhoes);
    this.showToast('Estágio removido do cenário.');
  }

  public async addPlot(): Promise<void> {
    const cen = this.cenarioAtivo();
    if (!cen) return;

    const areas = this.selecaoCtx.areasUnirv();
    const num = cen.talhoes.length + 1;
    const areaRef = areas[(num - 1) % Math.max(1, areas.length)];
    const latCenter = areaRef ? areaRef.latCentro + 0.0009 : -17.7865;
    const lngCenter = areaRef ? areaRef.lngCentro + 0.0009 : -50.962;

    const qtdAmostras = cen.talhoes[0]?.amostras.length ?? 10;
    const cols = Math.max(2, Math.ceil(Math.sqrt(qtdAmostras)));
    const rows = Math.ceil(qtdAmostras / cols);
    const amostras = Array.from({ length: qtdAmostras }, (_, aIdx) => ({
      indiceAmostra: aIdx,
      codigoAmostra: `A${aIdx + 1}`,
      latitude: Number(
        (latCenter + (Math.floor(aIdx / cols) - (rows - 1) / 2) * 0.0004).toFixed(6),
      ),
      longitude: Number(
        (lngCenter + ((aIdx % cols) - (cols - 1) / 2) * 0.0004).toFixed(6),
      ),
    }));

    const novoTalhao: PlotData = {
      numeroTalhao: num,
      nomeTalhao: `Talhão ${num}`,
      areaExperimentalId: areaRef?.id ?? null,
      areaExperimentalNome: areaRef?.nome,
      latCentro: latCenter,
      lngCentro: lngCenter,
      amostras,
      contagensPorFase: cen.fases.map(() => Array(qtdAmostras).fill(0)),
    };

    const novosTalhoes = [...cen.talhoes, novoTalhao];
    await this.sincronizarCenarioAtivoNoBackend(cen.fases, novosTalhoes);
    this.selectedPlotIndex.set(novosTalhoes.length - 1);
    this.showToast(`Talhão ${num} adicionado.`);
  }

  public async removePlot(plotIdx: number): Promise<void> {
    const cen = this.cenarioAtivo();
    if (!cen || cen.talhoes.length <= 2) return;

    const novosTalhoes = cen.talhoes
      .filter((_, idx) => idx !== plotIdx)
      .map((t, idx) => ({
        ...t,
        numeroTalhao: idx + 1,
        nomeTalhao: `Talhão ${idx + 1}`,
      }));

    await this.sincronizarCenarioAtivoNoBackend(cen.fases, novosTalhoes);
    this.selectedPlotIndex.set(
      Math.min(plotIdx, Math.max(0, novosTalhoes.length - 1)),
    );
    this.showToast('Talhão removido.');
  }

  public async setUseSpreadsheet100rx(usePlanilha: boolean): Promise<void> {
    const cen = this.cenarioAtivo();
    if (!cen) return;
    this.cenarios.update((lista) =>
      lista.map((c) =>
        c.id === cen.id ? { ...c, usar100rxPlanilha: usePlanilha } : c,
      ),
    );
  }

  public async movePlotToCoordinates(
    plotIdx: number,
    lat: number,
    lng: number,
  ): Promise<CenarioAnalitico | null> {
    const cen = this.cenarioAtivo();
    const plot = cen?.talhoes[plotIdx];
    if (!cen || !plot) return null;

    this.salvando.set(true);
    this.erroApi.set(null);
    try {
      const atualizado = await firstValueFrom(
        this.http.post<CenarioAnalitico>(
          `${this.apiBaseUrl}/cenarios/${cen.id}/talhoes/${plot.numeroTalhao}/mover-regiao`,
          { latitude: lat, longitude: lng },
        ),
      );
      this.replaceCenarioInSignal(atualizado);
      const movedPlot = atualizado.talhoes[plotIdx];
      this.showToast(
        `${plot.nomeTalhao} realocado para ${movedPlot?.areaExperimentalNome ?? 'nova região'}.`,
      );
      return atualizado;
    } catch (err) {
      this.erroApi.set(this.extractErrorMessage(err));
      return null;
    } finally {
      this.salvando.set(false);
    }
  }

  public async updateSampleCoordinates(
    plotIdx: number,
    sampleIdx: number,
    latitude: number,
    longitude: number,
  ): Promise<void> {
    const cen = this.cenarioAtivo();
    if (!cen) return;

    const novosTalhoes = cen.talhoes.map((t, tIdx) => {
      if (tIdx !== plotIdx) return t;
      const novasAmostras = t.amostras.map((a, aIdx) =>
        aIdx === sampleIdx
          ? {
              ...a,
              latitude: Number(latitude.toFixed(6)),
              longitude: Number(longitude.toFixed(6)),
            }
          : a,
      );
      const latCentro =
        novasAmostras.reduce((s, a) => s + a.latitude, 0) /
        Math.max(1, novasAmostras.length);
      const lngCentro =
        novasAmostras.reduce((s, a) => s + a.longitude, 0) /
        Math.max(1, novasAmostras.length);
      return {
        ...t,
        latCentro: Number(latCentro.toFixed(6)),
        lngCentro: Number(lngCentro.toFixed(6)),
        amostras: novasAmostras,
      };
    });

    await this.sincronizarCenarioAtivoNoBackend(cen.fases, novosTalhoes);
    this.showToast(`Coordenadas GPS da amostra A${sampleIdx + 1} atualizadas.`);
  }

  public async importFromTSV(
    rawText: string,
    mode: ImportMode,
    targetPlotIdx = 0,
  ): Promise<{ importedPlots: number; stagesCount: number }> {
    const cen = this.cenarioAtivo();
    if (!cen) {
      throw new Error('Nenhum cenário ativo para importar.');
    }
    const blocks = parseTabularImportText(rawText);
    if (blocks.length === 0) {
      throw new Error(
        'Não foi possível identificar linhas de fases e valores numéricos no texto colado.',
      );
    }

    const areas = this.selecaoCtx.areasUnirv();

    const makePlotFromBlock = (
      numero: number,
      block: (typeof blocks)[number],
      existingPlot?: PlotData,
    ): PlotData => {
      const sampleCount = block.matrix[0]?.length ?? 1;
      const area = areas[(numero - 1) % Math.max(1, areas.length)];
      const latCenter = existingPlot?.latCentro ?? area?.latCentro ?? -17.7865;
      const lngCenter = existingPlot?.lngCentro ?? area?.lngCentro ?? -50.962;

      const cols = Math.max(2, Math.ceil(Math.sqrt(sampleCount)));
      const rows = Math.ceil(sampleCount / cols);

      const amostras = Array.from({ length: sampleCount }, (_, aIdx) => {
        const prev = existingPlot?.amostras[aIdx];
        if (prev) {
          return { ...prev, indiceAmostra: aIdx, codigoAmostra: `A${aIdx + 1}` };
        }
        return {
          indiceAmostra: aIdx,
          codigoAmostra: `A${aIdx + 1}`,
          latitude: Number(
            (latCenter + (Math.floor(aIdx / cols) - (rows - 1) / 2) * 0.0004).toFixed(6),
          ),
          longitude: Number(
            (lngCenter + ((aIdx % cols) - (cols - 1) / 2) * 0.0004).toFixed(6),
          ),
        };
      });

      return {
        numeroTalhao: numero,
        nomeTalhao: block.plotLabel || `Talhão ${numero}`,
        areaExperimentalId: existingPlot?.areaExperimentalId ?? area?.id ?? null,
        latCentro: latCenter,
        lngCentro: lngCenter,
        amostras,
        contagensPorFase: block.matrix,
      };
    };

    let novasFases = cen.fases;
    let novosTalhoes: PlotData[] = [];

    if (mode === 'replace') {
      if (blocks.length < 2) {
        throw new Error(
          'O modo "Substituir todos os talhões" requer ao menos 2 blocos de talhões (separe com # Talhão N ou linha em branco).',
        );
      }
      novasFases = blocks[0].stages;
      novosTalhoes = blocks.map((b, idx) =>
        makePlotFromBlock(idx + 1, b, cen.talhoes[idx]),
      );
    } else if (mode === 'append') {
      const baseNum = cen.talhoes.length;
      const added = blocks.map((b, idx) =>
        makePlotFromBlock(baseNum + idx + 1, {
          ...b,
          matrix: cen.fases.map(
            (_, fIdx) =>
              b.matrix[fIdx] ?? Array(b.matrix[0]?.length ?? 1).fill(0),
          ),
        }),
      );
      novosTalhoes = [...cen.talhoes, ...added];
    } else {
      const block = blocks[0];
      const safeIdx = Math.min(targetPlotIdx, Math.max(0, cen.talhoes.length - 1));
      novosTalhoes = cen.talhoes.map((t, idx) =>
        idx === safeIdx
          ? makePlotFromBlock(
              t.numeroTalhao,
              {
                ...block,
                matrix: cen.fases.map(
                  (_, fIdx) =>
                    block.matrix[fIdx] ??
                    Array(block.matrix[0]?.length ?? t.amostras.length).fill(0),
                ),
              },
              t,
            )
          : t,
      );
    }

    await this.sincronizarCenarioAtivoNoBackend(novasFases, novosTalhoes);
    this.showToast(
      `Importação concluída (${blocks.length} bloco(s)) e salva no PostgreSQL.`,
    );
    return { importedPlots: blocks.length, stagesCount: novasFases.length };
  }

  public async sincronizarCenarioAtivoNoBackend(
    fases: string[],
    talhoes: PlotData[],
  ): Promise<void> {
    const cen = this.cenarioAtivo();
    if (!cen) return;

    this.salvando.set(true);
    this.erroApi.set(null);
    try {
      const atualizado = await firstValueFrom(
        this.http.put<CenarioAnalitico>(
          `${this.apiBaseUrl}/cenarios/${cen.id}/coleta`,
          {
            fases,
            usar100rxPlanilha: cen.usar100rxPlanilha,
            talhoes: talhoes.map((t, idx) => ({
              numeroTalhao: idx + 1,
              nomeTalhao: t.nomeTalhao,
              areaExperimentalId: t.areaExperimentalId,
              latCentro: t.latCentro,
              lngCentro: t.lngCentro,
              amostras: t.amostras,
              contagensPorFase: t.contagensPorFase,
            })),
          },
        ),
      );
      this.replaceCenarioInSignal(atualizado);
    } catch (err) {
      const msg = this.extractErrorMessage(err);
      this.erroApi.set(msg);
      throw new Error(msg);
    } finally {
      this.salvando.set(false);
    }
  }

  public async restaurarBancoPadrao(): Promise<void> {
    this.carregando.set(true);
    this.erroApi.set(null);
    try {
      await firstValueFrom(
        this.http.post(`${this.apiBaseUrl}/database/seed`, {}),
      );
      await this.selecaoCtx.carregarCatalogos();
      await this.carregarCenariosDoBackend();
      this.showToast('Banco PostgreSQL restaurado com a carga inicial padrão.');
    } catch (err) {
      this.erroApi.set(this.extractErrorMessage(err));
    } finally {
      this.carregando.set(false);
    }
  }

  private replaceCenarioInSignal(atualizado: CenarioAnalitico): void {
    this.cenarios.update((lista) =>
      lista.map((c) => (c.id === atualizado.id ? atualizado : c)),
    );
  }

  private extractErrorMessage(err: unknown): string {
    if (err && typeof err === 'object' && 'error' in err) {
      const httpErr = err as { error?: { erro?: string; message?: string }; message?: string };
      return (
        httpErr.error?.erro ??
        httpErr.error?.message ??
        httpErr.message ??
        'Erro na comunicação com a API REST.'
      );
    }
    if (err instanceof Error) return err.message;
    return 'Erro inesperado na comunicação com a API.';
  }
}
