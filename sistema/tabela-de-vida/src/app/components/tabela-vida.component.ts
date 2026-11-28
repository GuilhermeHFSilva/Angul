import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LifeTableService } from '../life-table.service';

@Component({
  selector: 'app-tabela-vida',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (lifeTable.cenarioAtivo(); as cenario) {
      <div class="tv-shell">
        <div class="card tv-header-card">
          <div class="tv-title-row">
            <div>
              <h2>2. Tabela de Vida Ecológica — {{ lifeTable.selectedPlotLifeTable()?.nomeTalhao }}</h2>
              <p>
                Cálculo das taxas de mortalidade (100q<sub>x</sub>, 100r<sub>x</sub>), sobrevivência acumulada (l<sub>x</sub>), sobrevivência na fase (S<sub>x</sub>) e mortalidade logarítmica (k<sub>x</sub>).
              </p>
            </div>

            <div class="mode-toggle">
              <label class="toggle-check">
                <input
                  type="checkbox"
                  [checked]="lifeTable.useSpreadsheet100rx()"
                  (change)="lifeTable.setUseSpreadsheet100rx($any($event.target).checked)"
                />
                <span>Usar referência 100r<sub>x</sub> estática da planilha (l<sub>x</sub> Ovo Talhão 1)</span>
              </label>
              <button
                type="button"
                class="btn btn-sm"
                (click)="showStandardized.set(!showStandardized())"
              >
                {{ showStandardized() ? 'Ocultar Tabela Padronizada (Base 1000)' : 'Exibir Tabela Padronizada (Base 1000)' }}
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
                {{ t.nomeTalhao }}
              </button>
            }
          </div>
        </div>

        @if (lifeTable.selectedPlotLifeTable(); as table) {
          <div class="data-table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Estágio (x)</th>
                  <th>L<sub>x</sub> (Vivos)</th>
                  <th>d<sub>x</sub> (Mortos)</th>
                  <th>l<sub>x</sub> (% Acum.)</th>
                  <th>100q<sub>x</sub> (Aparente %)</th>
                  <th>100r<sub>x</sub> (Real %)</th>
                  <th>S<sub>x</sub> (Sobrev. Fase)</th>
                  <th>k<sub>x</sub> (Haldane)</th>
                  @if (showStandardized()) {
                    <th>L<sub>x</sub>* (Base 1000)</th>
                    <th>d<sub>x</sub>* (Base 1000)</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of table.rows; track row.stageIndex) {
                  <tr [class.maior-k-row]="!row.isAdult && row.stageIndex === table.maiorKStageIndex">
                    <td>
                      <div class="stage-label-cell">
                        <span class="badge badge-neutral mono">x={{ row.stageIndex }}</span>
                        <strong>{{ row.stageName }}</strong>
                        @if (!row.isAdult && row.stageIndex === table.maiorKStageIndex && row.kx > 0) {
                          <span class="badge badge-amber">Maior k</span>
                        }
                      </div>
                    </td>
                    <td class="mono"><strong>{{ row.Lx }}</strong></td>
                    <td class="mono">{{ row.isAdult ? '—' : row.dx }}</td>
                    <td class="mono">{{ row.lx | number: '1.2-2' }}%</td>
                    <td class="mono">
                      @if (!row.isAdult) {
                        <div class="qx-bar-cell">
                          <span>{{ row.hundredQx | number: '1.2-2' }}%</span>
                          <div class="qx-track">
                            <div
                              class="qx-fill"
                              [style.width.%]="clampPct(row.hundredQx)"
                            ></div>
                          </div>
                        </div>
                      } @else {
                        <span>—</span>
                      }
                    </td>
                    <td class="mono">
                      {{ row.isAdult ? '—' : (row.hundredRx | number: '1.2-2') + '%' }}
                    </td>
                    <td class="mono">
                      {{ row.isAdult ? '—' : (row.Sx | number: '1.4-4') }}
                    </td>
                    <td class="mono">
                      <strong>{{ row.isAdult ? '—' : (row.kx | number: '1.4-4') }}</strong>
                    </td>
                    @if (showStandardized()) {
                      <td class="mono">{{ row.stdLx | number: '1.1-1' }}</td>
                      <td class="mono">{{ row.isAdult ? '—' : (row.stdDx | number: '1.1-1') }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <div class="summary-grid">
            <div class="summary-card">
              <small>COORTE INICIAL (L₀)</small>
              <strong class="mono">{{ table.L0 }} indivíduos</strong>
            </div>
            <div class="summary-card">
              <small>ADULTOS SOBREVIVENTES</small>
              <strong class="mono">{{ table.adultSurvivors }} indivíduos</strong>
            </div>
            <div class="summary-card">
              <small>MORTALIDADE TOTAL (∑ dₓ)</small>
              <strong class="mono">
                {{ table.totalDx }} ({{ table.totalMortalityPct | number: '1.2-2' }}%)
              </strong>
            </div>
            <div class="summary-card highlight-amber">
              <small>MORTALIDADE TOTAL DA GERAÇÃO (K<sub>total</sub>)</small>
              <strong class="mono">{{ table.kTotal | number: '1.4-4' }}</strong>
            </div>
          </div>

          <div class="card formula-box">
            <h4>Memorial de Fórmulas Ecológicas</h4>
            <div class="formulas-grid mono">
              <div>Lₓ = ∑ Somas das fases x … Adulto</div>
              <div>dₓ = Lₓ − Lₓ₊₁</div>
              <div>lₓ = (Lₓ / L₀) × 100</div>
              <div>100qₓ = (dₓ / Lₓ) × 100</div>
              <div>
                100rₓ = {{ lifeTable.useSpreadsheet100rx() ? '(dₓ / L₀_Talhão1) × 100 (Planilha estática)' : '(dₓ / L₀) × 100 (Padrão Ecológico)' }}
              </div>
              <div>Sₓ = Lₓ₊₁ / Lₓ</div>
              <div>kₓ = log₁₀(Lₓ) − log₁₀(Lₓ₊₁)</div>
              <div>K_total = ∑ kₓ = log₁₀(L₀) − log₁₀(L_final)</div>
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: `
    .tv-shell {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .tv-header-card {
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .tv-title-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 12px;

      h2 {
        margin: 0;
        font-size: 18px;
      }

      p {
        margin: 4px 0 0;
        font-size: 12px;
        color: var(--text-muted);
      }
    }

    .mode-toggle {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .toggle-check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      padding: 6px 10px;
      border-radius: 8px;
      background: #f8f5ef;
      border: 1px solid var(--border-color);
      cursor: pointer;
    }

    .plots-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .plot-tab {
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: #fcfaf6;
      font-size: 12px;
      font-weight: 600;

      &.active {
        background: var(--accent-green);
        border-color: var(--accent-green);
        color: #ffffff;
      }
    }

    .stage-label-cell {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .maior-k-row {
      background: #fffbef !important;
    }

    .qx-bar-cell {
      display: inline-flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 3px;
      min-width: 82px;
    }

    .qx-track {
      width: 78px;
      height: 5px;
      border-radius: 999px;
      background: #ece5d8;
      overflow: hidden;
    }

    .qx-fill {
      height: 100%;
      background: var(--accent-terra);
      border-radius: 999px;
    }

    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 10px;
    }

    .summary-card {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 10px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 4px;

      small {
        font-size: 10px;
        font-weight: 700;
        color: var(--text-soft);
      }

      strong {
        font-size: 17px;
      }

      &.highlight-amber {
        border-color: #dec276;
        background: #fffcf2;
      }
    }

    .formula-box {
      padding: 14px 16px;

      h4 {
        margin: 0 0 8px;
        font-size: 13px;
      }
    }

    .formulas-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 8px;
      font-size: 12px;
      color: var(--text-muted);
    }
  `,
})
export class TabelaVidaComponent {
  protected readonly lifeTable = inject(LifeTableService);
  public readonly showStandardized = signal<boolean>(true);

  public clampPct(val: number): number {
    return Math.max(0, Math.min(100, val));
  }
}
