import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LifeTableService } from '../life-table.service';

@Component({
  selector: 'app-tabela-media',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (lifeTable.meanLifeTable(); as mean) {
      <div class="tm-shell">
        <div class="card tm-header">
          <div>
            <h2>3. Tabela de Vida Média dos Talhões & Mortalidade Indispensável (MI<sub>x</sub>)</h2>
            <p>
              Consolidação aritmética sobre todos os <strong>{{ mean.nTalhoes }} talhões</strong> do cenário ativo, com Erro Padrão (EP = s / √n), mortalidade indispensável absoluta (MI<sub>x</sub>) e percentual (%MI<sub>x</sub>).
            </p>
          </div>
          <span class="badge badge-amber">Pereira et al. / Southwood</span>
        </div>

        <div class="data-table-wrapper">
          <table class="data-table">
            <thead>
              <tr>
                <th>Estágio (x)</th>
                <th>L̄<sub>x</sub> ± EP</th>
                <th>d̄<sub>x</sub> ± EP</th>
                <th>DP (L<sub>x</sub>)</th>
                <th>l̄<sub>x</sub> (%)</th>
                <th>100q̄<sub>x</sub> (%)</th>
                <th>100r̄<sub>x</sub> (%)</th>
                <th>S̄<sub>x</sub></th>
                <th>k̄<sub>x</sub> Médio</th>
                <th>MI<sub>x</sub> (Ind.)</th>
                <th>%MI<sub>x</sub></th>
                <th>Aumento Pop. (%)</th>
              </tr>
            </thead>
            <tbody>
              @for (row of mean.rows; track row.stageIndex) {
                <tr [class.highlight-mi]="!row.isAdult && row.stageIndex === mean.maiorMIStageIndex">
                  <td>
                    <div class="stage-col">
                      <strong>{{ row.stageName }}</strong>
                      @if (!row.isAdult && row.stageIndex === mean.maiorMIStageIndex && row.MIx > 0) {
                        <span class="badge badge-amber">Maior MI</span>
                      }
                    </div>
                  </td>
                  <td class="mono">
                    {{ row.meanStdLx | number: '1.2-2' }} ± {{ row.epStdLx | number: '1.2-2' }}
                  </td>
                  <td class="mono">
                    {{ row.isAdult ? '—' : (row.meanStdDx | number: '1.2-2') + ' ± ' + (row.epStdDx | number: '1.2-2') }}
                  </td>
                  <td class="mono">{{ row.dpStdLx | number: '1.2-2' }}</td>
                  <td class="mono">{{ row.meanLxPct | number: '1.2-2' }}%</td>
                  <td class="mono">{{ row.isAdult ? '—' : (row.hundredQx | number: '1.2-2') + '%' }}</td>
                  <td class="mono">{{ row.isAdult ? '—' : (row.hundredRx | number: '1.2-2') + '%' }}</td>
                  <td class="mono">{{ row.isAdult ? '—' : (row.Sx | number: '1.4-4') }}</td>
                  <td class="mono"><strong>{{ row.isAdult ? '—' : (row.kx | number: '1.4-4') }}</strong></td>
                  <td class="mono"><strong>{{ row.isAdult ? '—' : (row.MIx | number: '1.2-2') }}</strong></td>
                  <td class="mono"><strong>{{ row.isAdult ? '—' : (row.percentMIx | number: '1.2-2') + '%' }}</strong></td>
                  <td class="mono">{{ row.isAdult ? '—' : '+' + (row.popIncreasePct | number: '1.1-1') + '%' }}</td>
                </tr>
              }
            </tbody>
            <tfoot>
              <tr>
                <td>Totais / Síntese</td>
                <td class="mono">L̄₀ = {{ mean.meanL0 | number: '1.2-2' }}</td>
                <td class="mono">∑ d̄ₓ = {{ mean.meanTotalDx | number: '1.2-2' }}</td>
                <td class="mono">—</td>
                <td class="mono">Sobrev. {{ mean.sobrevivenciaGlobalPct | number: '1.2-2' }}%</td>
                <td class="mono">—</td>
                <td class="mono">—</td>
                <td class="mono">—</td>
                <td class="mono">K̄ = {{ mean.kTotalMedio | number: '1.4-4' }}</td>
                <td class="mono" colspan="3">
                  Mortalidade Total Média: {{ mean.mortalidadeTotalMediaPct | number: '1.2-2' }}% ± {{ mean.epMortalidadeTotalPct | number: '1.2-2' }}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="summary-grid">
          <div class="exec-card">
            <small>ESTÁGIO COM MAIOR k̄ₓ MÉDIO</small>
            <strong>{{ mean.maiorKStageName }}</strong>
            <span class="mono">K̄ total = {{ mean.kTotalMedio | number: '1.4-4' }}</span>
          </div>
          <div class="exec-card amber-card">
            <small>MAIOR MORTALIDADE INDISPENSÁVEL (MIₓ)</small>
            <strong>{{ mean.maiorMIStageName }}</strong>
            <span class="mono">MIₓ = {{ mean.maiorMIValor | number: '1.2-2' }} indivíduos</span>
          </div>
          <div class="exec-card green-card">
            <small>SOBREVIVÊNCIA GLOBAL (OVO → ADULTO)</small>
            <strong>{{ mean.sobrevivenciaGlobalPct | number: '1.2-2' }}%</strong>
            <span class="mono">Adultos médios: {{ mean.meanAdults | number: '1.2-2' }} / talhão</span>
          </div>
        </div>

        <div class="card method-note">
          <strong>Nota Metodológica — Mortalidade Indispensável (MI<sub>x</sub>):</strong>
          Quantifica o número de indivíduos adultos adicionais que sobreviveriam caso o fator de mortalidade do estágio <em>x</em> fosse removido, mantendo constantes as mortalidades dos estágios posteriores:
          <code class="mono">MIₓ = L̄_final × [100q̄ₓ / (100 − 100q̄ₓ)]</code> e
          <code class="mono">%MIₓ = (MIₓ / L̄₀) × 100</code>.
        </div>
      </div>
    }
  `,
  styles: `
    .tm-shell {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .tm-header {
      padding: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      flex-wrap: wrap;
      gap: 10px;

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

    .stage-col {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .highlight-mi {
      background: #fffbef !important;
    }

    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 12px;
    }

    .exec-card {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 10px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 4px;

      small {
        font-size: 10px;
        font-weight: 700;
        color: var(--text-soft);
      }

      strong {
        font-size: 18px;
        color: var(--text-main);
      }

      span {
        font-size: 12px;
        color: var(--text-muted);
      }

      &.amber-card {
        border-color: #dec276;
        background: #fffcf2;
      }

      &.green-card {
        border-color: #b4d5bf;
        background: #f2f8f4;
      }
    }

    .method-note {
      padding: 12px 16px;
      font-size: 12px;
      color: var(--text-muted);
      line-height: 1.55;

      code {
        background: #f4efe6;
        padding: 2px 6px;
        border-radius: 4px;
        color: var(--text-main);
      }
    }
  `,
})
export class TabelaMediaComponent {
  protected readonly lifeTable = inject(LifeTableService);
}
