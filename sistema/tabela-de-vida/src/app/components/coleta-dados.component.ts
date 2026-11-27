import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LifeTableService } from '../life-table.service';
import { MapaColetaComponent } from './mapa-coleta.component';
import { sumStageSamples } from '../life-table.math';

@Component({
  selector: 'app-coleta-dados',
  standalone: true,
  imports: [CommonModule, FormsModule, MapaColetaComponent],
  template: `
    @if (lifeTable.cenarioAtivo(); as cenario) {
      <div class="coleta-shell">
        <div class="info-banner">
          <div>
            <strong>Cenário:</strong> "{{ cenario.nome }}" ·
            <span class="mono">{{ cenario.talhoes.length }} talhões × {{ cenario.talhoes[0]?.amostras?.length || 0 }} amostras</span>
          </div>
          <span class="badge badge-green">Sincronização automática com PostgreSQL</span>
        </div>

        <!-- Barra de Fases do Ciclo de Vida (RF006 / RN008) -->
        <div class="card panel-box">
          <div class="panel-head">
            <div>
              <h3>Fases do Ciclo de Vida (x)</h3>
              <p>Adicione ou remova estágios fenológicos intermediários da marcha analítica.</p>
            </div>
            <div class="add-stage-form">
              <input
                type="text"
                [(ngModel)]="novaFaseNome"
                placeholder="Ex.: Ninfa 5 (N5)"
                (keydown.enter)="adicionarFase()"
              />
              <button type="button" class="btn btn-primary btn-sm" (click)="adicionarFase()">
                + Adicionar Fase
              </button>
            </div>
          </div>

          <div class="stages-chips">
            @for (fase of cenario.fases; track $index) {
              <div class="stage-chip" [class.adult-chip]="$index === cenario.fases.length - 1">
                <span class="stage-idx mono">x={{ $index }}</span>
                <strong>{{ fase }}</strong>
                @if (cenario.fases.length > 2 && $index > 0 && $index < cenario.fases.length - 1) {
                  <button
                    type="button"
                    class="chip-remove"
                    title="Remover estágio"
                    (click)="lifeTable.removeStage($index)"
                  >
                    ✕
                  </button>
                }
              </div>
            }
          </div>
        </div>

        <!-- Seletor Horizontal de Talhões + Matriz de Contagens -->
        <div class="card panel-box">
          <div class="panel-head">
            <div>
              <h3>1. Coleta de Amostras (Matriz por Talhão e Fase)</h3>
              <p>
                Edite as contagens individuais por ponto amostral. A soma L<sub>x</sub> = ∑ A<sub>j</sub> e todos os indicadores recalculam instantaneamente.
              </p>
            </div>
            <div class="plot-actions">
              <button type="button" class="btn btn-sm" (click)="lifeTable.addPlot()">
                + Novo Talhão
              </button>
              <button
                type="button"
                class="btn btn-danger btn-sm"
                [disabled]="cenario.talhoes.length <= 2"
                (click)="lifeTable.removePlot(lifeTable.selectedPlotIndex())"
              >
                Excluir Talhão Atual
              </button>
            </div>
          </div>

          <div class="plots-tabs">
            @for (t of cenario.talhoes; track t.numeroTalhao; let i = $index) {
              <button
                type="button"
                class="plot-tab"
                [class.active]="lifeTable.selectedPlotIndex() === i"
                (click)="lifeTable.selectedPlotIndex.set(i)"
              >
                <span>{{ t.nomeTalhao }}</span>
                <small class="mono">L₀={{ somaFase(t, 0) }}</small>
              </button>
            }
          </div>

          @if (talhaoSelecionado(); as talhao) {
            <div class="data-table-wrapper">
              <table class="data-table matrix-table">
                <thead>
                  <tr>
                    <th>Fases de Desenvolvimento</th>
                    @for (am of talhao.amostras; track am.indiceAmostra) {
                      <th>
                        <div>{{ am.codigoAmostra }}</div>
                        <small class="gps-sub mono">
                          {{ am.latitude.toFixed(4) }}, {{ am.longitude.toFixed(4) }}
                        </small>
                      </th>
                    }
                    <th class="sum-col">Soma (L<sub>x</sub>)</th>
                    <th class="var-col">Var. Fase</th>
                  </tr>
                </thead>
                <tbody>
                  @for (fase of cenario.fases; track $index; let fIdx = $index) {
                    <tr>
                      <td class="stage-name-cell">
                        <span class="badge badge-neutral mono">x={{ fIdx }}</span>
                        <strong>{{ fase }}</strong>
                      </td>
                      @for (am of talhao.amostras; track am.indiceAmostra; let aIdx = $index) {
                        <td class="input-cell">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            class="count-input mono"
                            [ngModel]="talhao.contagensPorFase[fIdx]?.[aIdx] ?? 0"
                            (ngModelChange)="onCellChange(fIdx, aIdx, $event)"
                          />
                        </td>
                      }
                      <td class="sum-cell mono">
                        {{ somaFase(talhao, fIdx) }}
                      </td>
                      <td class="var-cell mono">
                        @if (fIdx < cenario.fases.length - 1) {
                          <span [class.neg-var]="variacaoPct(talhao, fIdx) < 0">
                            {{ variacaoPct(talhao, fIdx) | number: '1.1-1' }}%
                          </span>
                        } @else {
                          <span class="final-lbl">Final</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            @if (lifeTable.selectedPlotLifeTable(); as plotTable) {
              <div class="plot-kpis">
                <div class="kpi-mini">
                  <small>TOTAL DE OVOS INICIAIS (L₀)</small>
                  <strong class="mono">{{ plotTable.L0 }}</strong>
                </div>
                <div class="kpi-mini">
                  <small>ADULTOS SOBREVIVENTES</small>
                  <strong class="mono">{{ plotTable.adultSurvivors }}</strong>
                </div>
                <div class="kpi-mini">
                  <small>MORTALIDADE TOTAL</small>
                  <strong class="mono">{{ plotTable.totalMortalityPct | number: '1.2-2' }}%</strong>
                </div>
                <div class="kpi-mini">
                  <small>K TOTAL (VARLEY & GRADWELL)</small>
                  <strong class="mono">{{ plotTable.kTotal | number: '1.4-4' }}</strong>
                </div>
              </div>
            }
          }
        </div>

        <!-- Georreferenciamento Leaflet UniRV (RF007 + RF008) -->
        <app-mapa-coleta></app-mapa-coleta>
      </div>
    }
  `,
  styles: `
    .coleta-shell {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .info-banner {
      background: #edf5ef;
      border: 1px solid #bfd7c6;
      border-radius: 10px;
      padding: 10px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 13px;
    }

    .panel-box {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .panel-head {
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

    .add-stage-form {
      display: flex;
      gap: 8px;

      input {
        padding: 6px 10px;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        font-size: 13px;
      }
    }

    .stages-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .stage-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 999px;
      background: #f6f2ea;
      border: 1px solid var(--border-strong);
      font-size: 12px;

      &.adult-chip {
        background: var(--accent-green-light);
        border-color: #aacbb5;
      }

      .stage-idx {
        font-size: 10px;
        color: var(--text-muted);
      }
    }

    .chip-remove {
      border: none;
      background: transparent;
      color: var(--accent-terra);
      font-weight: 700;
      padding: 0 2px;
    }

    .plot-actions {
      display: flex;
      gap: 8px;
    }

    .plots-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .plot-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: #fcfaf6;
      font-size: 12px;
      font-weight: 600;

      small {
        color: var(--text-muted);
        font-size: 11px;
      }

      &.active {
        background: var(--accent-green);
        border-color: var(--accent-green);
        color: #ffffff;

        small {
          color: #d7ebd9;
        }
      }
    }

    .gps-sub {
      display: block;
      font-size: 9px;
      font-weight: 400;
      color: var(--text-soft);
    }

    .stage-name-cell {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .input-cell {
      padding: 4px 6px !important;
    }

    .count-input {
      width: 56px;
      padding: 5px 4px;
      text-align: center;
      border-radius: 6px;
      border: 1px solid var(--border-color);
      background: #ffffff;
      font-size: 13px;
      font-weight: 600;

      &:focus {
        outline: 2px solid var(--accent-green-light);
        border-color: var(--accent-green);
      }
    }

    .sum-col,
    .sum-cell {
      background: #faf6ee;
      font-weight: 700;
      color: var(--accent-green);
    }

    .neg-var {
      color: var(--accent-terra);
      font-weight: 600;
    }

    .final-lbl {
      color: var(--text-soft);
      font-size: 11px;
    }

    .plot-kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 10px;
    }

    .kpi-mini {
      background: #fcfaf6;
      border: 1px solid var(--border-color);
      border-radius: 10px;
      padding: 10px 14px;
      display: flex;
      flex-direction: column;
      gap: 3px;

      small {
        font-size: 10px;
        font-weight: 700;
        color: var(--text-soft);
      }

      strong {
        font-size: 18px;
        color: var(--text-main);
      }
    }
  `,
})
export class ColetaDadosComponent {
  protected readonly lifeTable = inject(LifeTableService);

  public novaFaseNome = '';

  public readonly talhaoSelecionado = computed(() => {
    const plots = this.lifeTable.plots();
    const idx = Math.min(
      this.lifeTable.selectedPlotIndex(),
      Math.max(0, plots.length - 1),
    );
    return plots[idx] ?? null;
  });

  public somaFase(talhao: { contagensPorFase: number[][] }, fIdx: number): number {
    const row = talhao.contagensPorFase[fIdx] ?? [];
    return row.reduce((acc, v) => acc + Math.max(0, Number(v) || 0), 0);
  }

  public variacaoPct(talhao: { contagensPorFase: number[][] }, fIdx: number): number {
    const atual = sumStageSamples(talhao as never, fIdx);
    const prox = sumStageSamples(talhao as never, fIdx + 1);
    if (atual <= 0) return 0;
    return ((prox - atual) / atual) * 100;
  }

  public onCellChange(fIdx: number, aIdx: number, val: number): void {
    void this.lifeTable.updateSampleValue(
      this.lifeTable.selectedPlotIndex(),
      fIdx,
      aIdx,
      val,
    );
  }

  public async adicionarFase(): Promise<void> {
    if (!this.novaFaseNome.trim()) return;
    const nome = this.novaFaseNome.trim();
    this.novaFaseNome = '';
    await this.lifeTable.addStage(nome);
  }
}
