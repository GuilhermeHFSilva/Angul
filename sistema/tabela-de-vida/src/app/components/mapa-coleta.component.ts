import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import * as L from 'leaflet';
import { LifeTableService } from '../life-table.service';
import { SelecaoContextService } from '../selecao-context.service';
import { UnirvExperimentalArea } from '../culturas-pragas.models';

@Component({
  selector: 'app-mapa-coleta',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="mapa-card">
      <div class="mapa-top-header">
        <div>
          <h3>Mapeamento Georreferenciado — Áreas Experimentais UniRV (Rio Verde — GO)</h3>
          <p>
            Visualize polígonos das 4 estações experimentais da UniRV, pontos amostrais A1..An e realoque talhões por clique no mapa.
          </p>
        </div>

        <div class="map-controls-bar">
          <div class="map-btn-group">
            <button
              type="button"
              class="btn btn-sm"
              [class.btn-primary]="layerMode() === 'satellite'"
              (click)="setLayerMode('satellite')"
            >
              Satélite Esri
            </button>
            <button
              type="button"
              class="btn btn-sm"
              [class.btn-primary]="layerMode() === 'osm'"
              (click)="setLayerMode('osm')"
            >
              Mapa de Ruas
            </button>
          </div>

          <div class="map-btn-group">
            <button
              type="button"
              class="btn btn-sm"
              [class.btn-primary]="viewMode() === 'plot'"
              (click)="focarTalhaoAtivo()"
            >
              Foco Talhão
            </button>
            <button
              type="button"
              class="btn btn-sm"
              [class.btn-primary]="viewMode() === 'all'"
              (click)="enquadrarTodosTalhoes()"
            >
              Todos os Talhões
            </button>
            <button
              type="button"
              class="btn btn-sm"
              [class.btn-primary]="viewMode() === 'areas'"
              (click)="verQuatroAreasUnirv()"
            >
              4 Áreas UniRV
            </button>
          </div>
        </div>
      </div>

      <!-- 4 Áreas Experimentais da UniRV (RF007) -->
      <div class="unirv-areas-grid">
        @for (area of areasUnirv(); track area.id) {
          <div
            class="unirv-area-card"
            [class.has-active-plot]="talhaoAtivo()?.areaExperimentalId === area.id"
          >
            <div class="area-head">
              <strong>{{ area.nome }}</strong>
              <span class="area-ha mono">{{ area.hectares }} ha</span>
            </div>
            <div class="area-sub">{{ area.subtitulo }}</div>
            <div class="area-coords mono">
              {{ area.latCentro.toFixed(4) }}, {{ area.lngCentro.toFixed(4) }} ·
              <span>{{ contarTalhoesNaArea(area.id) }} talhão(ões)</span>
            </div>
            <div class="area-actions">
              <button type="button" class="btn btn-sm" (click)="voarParaArea(area)">
                Ver no Mapa
              </button>
              <button
                type="button"
                class="btn btn-amber btn-sm"
                (click)="moverTalhaoAtualParaPonto(area.latCentro, area.lngCentro)"
              >
                Mover {{ talhaoAtivo()?.nomeTalhao || 'Talhão' }} Aqui
              </button>
            </div>
          </div>
        }
      </div>

      <!-- Modo Clique no Mapa (RF008) -->
      <div class="click-mode-bar" [class.active-mode]="clickRegionEnabled()">
        <div class="click-mode-info">
          <button
            type="button"
            class="btn btn-sm btn-click-region"
            [class.btn-primary]="clickRegionEnabled()"
            (click)="clickRegionEnabled.set(!clickRegionEnabled())"
          >
            {{ clickRegionEnabled() ? '✓ Clique no Mapa Muda Região do Talhão (ATIVO)' : 'Ativar Clique no Mapa para Mover Talhão' }}
          </button>

          <div class="click-target-toggle">
            <label>
              <input
                type="radio"
                name="clickScope"
                value="plot"
                [checked]="clickScope() === 'plot'"
                (change)="clickScope.set('plot')"
              />
              Mover todas as amostras do {{ talhaoAtivo()?.nomeTalhao }}
            </label>
            <label>
              <input
                type="radio"
                name="clickScope"
                value="sample"
                [checked]="clickScope() === 'sample'"
                (change)="clickScope.set('sample')"
              />
              Mover apenas amostra ativa (A{{ selectedSampleIndex() + 1 }})
            </label>
          </div>
        </div>

        <div class="sample-pills">
          @for (am of talhaoAtivo()?.amostras ?? []; track am.indiceAmostra) {
            <button
              type="button"
              class="sample-pill"
              [class.active]="selectedSampleIndex() === am.indiceAmostra"
              (click)="selectedSampleIndex.set(am.indiceAmostra)"
            >
              {{ am.codigoAmostra }}
            </button>
          }
        </div>
      </div>

      <!-- Canvas Leaflet 1.9 -->
      <div
        #mapContainer
        id="leaflet-coleta-map"
        class="leaflet-canvas"
        [class.crosshair]="clickRegionEnabled()"
      ></div>

      <!-- Grade Expansível de Edição Fina de Coordenadas GPS (RF008) -->
      <div class="coords-section">
        <button
          type="button"
          class="btn btn-sm"
          (click)="coordsExpanded.set(!coordsExpanded())"
        >
          {{ coordsExpanded() ? '▾ Ocultar Coordenadas GPS das Amostras' : '▸ Editar Coordenadas GPS por Amostra (Lat / Lng)' }}
        </button>

        @if (coordsExpanded() && talhaoAtivo(); as t) {
          <div class="coords-grid">
            @for (am of t.amostras; track am.indiceAmostra) {
              <div class="coord-cell" [class.active-cell]="selectedSampleIndex() === am.indiceAmostra">
                <div class="coord-label">
                  <strong>{{ am.codigoAmostra }}</strong>
                  <span>{{ t.nomeTalhao }}</span>
                </div>
                <div class="coord-inputs">
                  <label>
                    Lat
                    <input
                      type="number"
                      step="0.00001"
                      [ngModel]="am.latitude"
                      (change)="onCoordChange(am.indiceAmostra, $any($event.target).value, am.longitude)"
                    />
                  </label>
                  <label>
                    Lng
                    <input
                      type="number"
                      step="0.00001"
                      [ngModel]="am.longitude"
                      (change)="onCoordChange(am.indiceAmostra, am.latitude, $any($event.target).value)"
                    />
                  </label>
                </div>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .mapa-card {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 12px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .mapa-top-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 12px;

      h3 {
        margin: 0;
        font-size: 16px;
      }

      p {
        margin: 3px 0 0;
        font-size: 12px;
        color: var(--text-muted);
      }
    }

    .map-controls-bar {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }

    .map-btn-group {
      display: inline-flex;
      gap: 4px;
      background: #f4efe6;
      padding: 3px;
      border-radius: 8px;
      border: 1px solid var(--border-color);
    }

    .unirv-areas-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(225px, 1fr));
      gap: 10px;
    }

    .unirv-area-card {
      background: #fcfaf6;
      border: 1px solid var(--border-color);
      border-radius: 10px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 5px;

      &.has-active-plot {
        border-color: var(--accent-green);
        background: #f2f8f4;
      }
    }

    .area-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      font-size: 12px;
    }

    .area-ha {
      font-size: 11px;
      font-weight: 700;
      color: var(--accent-amber);
      white-space: nowrap;
    }

    .area-sub {
      font-size: 11px;
      color: var(--text-muted);
    }

    .area-coords {
      font-size: 11px;
      color: var(--text-soft);

      span {
        color: var(--accent-green);
        font-weight: 700;
      }
    }

    .area-actions {
      display: flex;
      gap: 6px;
      margin-top: 3px;
      flex-wrap: wrap;
    }

    .click-mode-bar {
      border: 1px solid var(--border-color);
      background: #f8f5ef;
      border-radius: 10px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;

      &.active-mode {
        background: #edf7f0;
        border-color: #9dc9ad;
      }
    }

    .click-mode-info {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .click-target-toggle {
      display: flex;
      gap: 14px;
      flex-wrap: wrap;
      font-size: 12px;
      font-weight: 600;

      label {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        cursor: pointer;
      }
    }

    .sample-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .sample-pill {
      padding: 3px 9px;
      border-radius: 999px;
      border: 1px solid var(--border-strong);
      background: #ffffff;
      font-size: 11px;
      font-weight: 700;

      &.active {
        background: var(--accent-terra);
        border-color: var(--accent-terra);
        color: #ffffff;
      }
    }

    .leaflet-canvas {
      width: 100%;
      height: 410px;
      border-radius: 10px;
      border: 1px solid var(--border-strong);
      overflow: hidden;
      z-index: 1;

      &.crosshair {
        cursor: crosshair !important;
      }
    }

    .coords-section {
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-start;
    }

    .coords-grid {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(215px, 1fr));
      gap: 8px;
    }

    .coord-cell {
      border: 1px solid var(--border-color);
      border-radius: 8px;
      padding: 8px 10px;
      background: #fcfaf6;

      &.active-cell {
        border-color: var(--accent-terra);
        background: #fff7f5;
      }
    }

    .coord-label {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      margin-bottom: 5px;

      span {
        color: var(--text-muted);
      }
    }

    .coord-inputs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;

      label {
        font-size: 10px;
        font-weight: 700;
        color: var(--text-muted);
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      input {
        width: 100%;
        padding: 4px 6px;
        border: 1px solid var(--border-strong);
        border-radius: 6px;
        font-size: 11px;
        font-family: 'JetBrains Mono', monospace;
      }
    }
  `,
})
export class MapaColetaComponent implements AfterViewInit, OnDestroy {
  private readonly lifeTable = inject(LifeTableService);
  private readonly selecaoCtx = inject(SelecaoContextService);

  @ViewChild('mapContainer') private mapContainer!: ElementRef<HTMLDivElement>;

  public readonly layerMode = signal<'satellite' | 'osm'>('satellite');
  public readonly viewMode = signal<'plot' | 'all' | 'areas'>('plot');
  public readonly clickRegionEnabled = signal<boolean>(true);
  public readonly clickScope = signal<'plot' | 'sample'>('plot');
  public readonly selectedSampleIndex = signal<number>(0);
  public readonly coordsExpanded = signal<boolean>(false);

  public readonly areasUnirv = this.selecaoCtx.areasUnirv;
  public readonly talhaoAtivo = computed(() => {
    const plots = this.lifeTable.plots();
    const idx = Math.min(
      this.lifeTable.selectedPlotIndex(),
      Math.max(0, plots.length - 1),
    );
    return plots[idx] ?? null;
  });

  private map: L.Map | null = null;
  private satelliteLayer: L.TileLayer | null = null;
  private satelliteLabelsLayer: L.TileLayer | null = null;
  private osmLayer: L.TileLayer | null = null;
  private areasLayerGroup: L.LayerGroup | null = null;
  private plotsLayerGroup: L.LayerGroup | null = null;
  private samplesLayerGroup: L.LayerGroup | null = null;

  constructor() {
    effect(() => {
      const plots = this.lifeTable.plots();
      const activeIdx = this.lifeTable.selectedPlotIndex();
      const areas = this.areasUnirv();
      const sampleIdx = this.selectedSampleIndex();
      if (this.map) {
        this.renderMapEntities(plots, activeIdx, areas, sampleIdx);
      }
    });
  }

  ngAfterViewInit(): void {
    this.initLeafletMap();
  }

  ngOnDestroy(): void {
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }

  public contarTalhoesNaArea(areaId: string): number {
    return this.lifeTable
      .plots()
      .filter((t) => t.areaExperimentalId === areaId).length;
  }

  private initLeafletMap(): void {
    if (!this.mapContainer?.nativeElement) return;

    this.map = L.map(this.mapContainer.nativeElement, {
      center: [-17.7865, -50.962],
      zoom: 16,
      zoomControl: true,
    });

    this.satelliteLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri — World Imagery',
        maxZoom: 19,
      },
    );

    this.satelliteLabelsLayer = L.tileLayer(
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19 },
    );

    this.osmLayer = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      },
    );

    this.satelliteLayer.addTo(this.map);
    this.satelliteLabelsLayer.addTo(this.map);

    this.areasLayerGroup = L.layerGroup().addTo(this.map);
    this.plotsLayerGroup = L.layerGroup().addTo(this.map);
    this.samplesLayerGroup = L.layerGroup().addTo(this.map);

    this.map.on('click', (ev: L.LeafletMouseEvent) => {
      if (!this.clickRegionEnabled()) return;
      const { lat, lng } = ev.latlng;
      const idx = this.lifeTable.selectedPlotIndex();
      if (this.clickScope() === 'sample') {
        void this.lifeTable.updateSampleCoordinates(
          idx,
          this.selectedSampleIndex(),
          lat,
          lng,
        );
      } else {
        void this.moverTalhaoAtualParaPonto(lat, lng);
      }
    });

    this.renderMapEntities(
      this.lifeTable.plots(),
      this.lifeTable.selectedPlotIndex(),
      this.areasUnirv(),
      this.selectedSampleIndex(),
    );
    this.focarTalhaoAtivo();

    setTimeout(() => this.map?.invalidateSize(), 150);
  }

  public setLayerMode(mode: 'satellite' | 'osm'): void {
    this.layerMode.set(mode);
    if (!this.map) return;

    if (mode === 'satellite') {
      if (this.osmLayer && this.map.hasLayer(this.osmLayer)) {
        this.map.removeLayer(this.osmLayer);
      }
      this.satelliteLayer?.addTo(this.map);
      this.satelliteLabelsLayer?.addTo(this.map);
    } else {
      if (this.satelliteLayer && this.map.hasLayer(this.satelliteLayer)) {
        this.map.removeLayer(this.satelliteLayer);
      }
      if (
        this.satelliteLabelsLayer &&
        this.map.hasLayer(this.satelliteLabelsLayer)
      ) {
        this.map.removeLayer(this.satelliteLabelsLayer);
      }
      this.osmLayer?.addTo(this.map);
    }
  }

  public focarTalhaoAtivo(): void {
    this.viewMode.set('plot');
    const talhao = this.talhaoAtivo();
    if (!this.map || !talhao) return;
    if (talhao.amostras.length > 0) {
      const bounds = L.latLngBounds(
        talhao.amostras.map((a) => [a.latitude, a.longitude] as [number, number]),
      );
      this.map.fitBounds(bounds.pad(0.45), { maxZoom: 17 });
    } else {
      this.map.flyTo([talhao.latCentro, talhao.lngCentro], 17);
    }
  }

  public enquadrarTodosTalhoes(): void {
    this.viewMode.set('all');
    const plots = this.lifeTable.plots();
    if (!this.map || plots.length === 0) return;
    const coords = plots.flatMap((t) =>
      t.amostras.length > 0
        ? t.amostras.map((a) => [a.latitude, a.longitude] as [number, number])
        : [[t.latCentro, t.lngCentro] as [number, number]],
    );
    if (coords.length > 0) {
      this.map.fitBounds(L.latLngBounds(coords).pad(0.2));
    }
  }

  public verQuatroAreasUnirv(): void {
    this.viewMode.set('areas');
    const areas = this.areasUnirv();
    if (!this.map || areas.length === 0) return;
    const coords = areas.flatMap((a) => a.poligonoCoords);
    if (coords.length > 0) {
      this.map.fitBounds(L.latLngBounds(coords).pad(0.15));
    }
  }

  public voarParaArea(area: UnirvExperimentalArea): void {
    if (!this.map) return;
    this.map.flyTo([area.latCentro, area.lngCentro], 16, { duration: 0.7 });
  }

  public async moverTalhaoAtualParaPonto(
    lat: number,
    lng: number,
  ): Promise<void> {
    const idx = this.lifeTable.selectedPlotIndex();
    await this.lifeTable.movePlotToCoordinates(idx, lat, lng);
    if (this.map) {
      this.map.panTo([lat, lng]);
    }
  }

  public async onCoordChange(
    sampleIdx: number,
    latStr: string | number,
    lngStr: string | number,
  ): Promise<void> {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    await this.lifeTable.updateSampleCoordinates(
      this.lifeTable.selectedPlotIndex(),
      sampleIdx,
      lat,
      lng,
    );
  }

  private renderMapEntities(
    plots: ReturnType<LifeTableService['plots']>,
    activeIdx: number,
    areas: UnirvExperimentalArea[],
    selectedSampleIdx: number,
  ): void {
    if (
      !this.areasLayerGroup ||
      !this.plotsLayerGroup ||
      !this.samplesLayerGroup
    ) {
      return;
    }

    this.areasLayerGroup.clearLayers();
    this.plotsLayerGroup.clearLayers();
    this.samplesLayerGroup.clearLayers();

    // 1. Polígonos das 4 Áreas Experimentais da UniRV
    for (const area of areas) {
      if (area.poligonoCoords.length >= 3) {
        L.polygon(area.poligonoCoords, {
          color: '#d4a73c',
          weight: 2,
          dashArray: '6 5',
          fillColor: area.corPoligono,
          fillOpacity: 0.12,
        })
          .bindTooltip(`${area.nome} (${area.hectares} ha)`)
          .addTo(this.areasLayerGroup);
      }
    }

    // 2. Polígonos dos Talhões
    plots.forEach((talhao, idx) => {
      const isAtivo = idx === activeIdx;
      const pts = talhao.amostras;
      if (pts.length >= 3) {
        const lats = pts.map((p) => p.latitude);
        const lngs = pts.map((p) => p.longitude);
        const pad = 0.00018;
        const rect: [number, number][] = [
          [Math.min(...lats) - pad, Math.min(...lngs) - pad],
          [Math.min(...lats) - pad, Math.max(...lngs) + pad],
          [Math.max(...lats) + pad, Math.max(...lngs) + pad],
          [Math.max(...lats) + pad, Math.min(...lngs) - pad],
        ];
        const poly = L.polygon(rect, {
          color: isAtivo ? '#2d5a3d' : '#7b7166',
          weight: isAtivo ? 2.5 : 1.3,
          fillColor: isAtivo ? '#2d5a3d' : '#7b7166',
          fillOpacity: isAtivo ? 0.2 : 0.08,
        }).bindTooltip(talhao.nomeTalhao);
        poly.on('click', () => this.lifeTable.selectedPlotIndex.set(idx));
        poly.addTo(this.plotsLayerGroup!);
      }

      // 3. Marcadores numerados das amostras do talhão ativo
      if (isAtivo) {
        pts.forEach((am) => {
          const isSelected = am.indiceAmostra === selectedSampleIdx;
          const icon = L.divIcon({
            className: `leaflet-sample-pin ${isSelected ? 'active-pin' : ''}`,
            html: `${am.codigoAmostra}`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          });
          const marker = L.marker([am.latitude, am.longitude], { icon })
            .bindTooltip(
              `${talhao.nomeTalhao} · ${am.codigoAmostra} (${am.latitude.toFixed(5)}, ${am.longitude.toFixed(5)})`,
            );
          marker.on('click', (ev) => {
            L.DomEvent.stopPropagation(ev);
            this.selectedSampleIndex.set(am.indiceAmostra);
          });
          marker.addTo(this.samplesLayerGroup!);
        });
      }
    });
  }
}
