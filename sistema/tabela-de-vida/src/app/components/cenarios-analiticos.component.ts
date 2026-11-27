import {
  Component,
  EventEmitter,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LifeTableService } from '../life-table.service';
import { CenarioAnalitico } from '../life-table.models';
import { sumStageSamples } from '../life-table.math';

@Component({
  selector: 'app-cenarios-analiticos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="cenarios-shell">
      <div class="toolbar-row">
        <div>
          <h2 class="section-title">Cenários Analíticos</h2>
          <p class="section-sub">
            Gerencie as marchas analíticas cadastradas no PostgreSQL. Clique em uma linha para expandir ou acesse diretamente a coleta.
          </p>
        </div>

        <div class="toolbar-controls">
          <input
            type="text"
            class="search-input"
            [(ngModel)]="busca"
            placeholder="Buscar cenário, usuário, cultura ou praga..."
          />
          <button type="button" class="btn btn-sm" (click)="expandirTodos()">
            Expandir Todos
          </button>
          <button type="button" class="btn btn-sm" (click)="recolherTodos()">
            Recolher Todos
          </button>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            (click)="novoCenarioSolicitado.emit()"
          >
            + Novo Cenário
          </button>
        </div>
      </div>

      @if (lifeTable.carregando()) {
        <div class="empty-card">Carregando cenários analíticos do PostgreSQL...</div>
      } @else if (cenariosFiltrados().length === 0) {
        <div class="empty-card">
          Nenhum cenário corresponde à busca "{{ busca }}".
        </div>
      } @else {
        <div class="accordion-list">
          @for (c of cenariosFiltrados(); track c.id) {
            <div
              class="accordion-item"
              [class.active-item]="c.id === lifeTable.cenarioAtivoId()"
            >
              <!-- Linha Única Minimalista (RF004 / RN002 / RNF009) -->
              <div
                class="accordion-summary"
                (click)="toggleExpanded(c.id)"
                role="button"
                tabindex="0"
                (keydown.enter)="toggleExpanded(c.id)"
              >
                <span class="arrow-ind">{{ isExpanded(c.id) ? '▾' : '▸' }}</span>

                @if (c.id === lifeTable.cenarioAtivoId()) {
                  <span class="pill-ativo">ATIVO</span>
                } @else {
                  <span class="pill-idle">•</span>
                }

                <span class="sum-name" [title]="c.nome">{{ c.nome }}</span>
                <span class="sum-pair">{{ c.culturaNome }} · {{ c.pragaNome }}</span>
                <span class="sum-dim mono">
                  {{ c.talhoes.length }}T × {{ c.talhoes[0]?.amostras?.length || 0 }}A
                </span>
                <span class="sum-author" [title]="c.criadoPor">{{ c.criadoPor }}</span>
                <span class="sum-date mono">{{ formatarDataHora(c.criadoEm) }}</span>

                <button
                  type="button"
                  class="btn btn-primary btn-sm btn-open-coleta"
                  (click)="$event.stopPropagation(); abrirColeta(c.id)"
                >
                  Abrir Coleta →
                </button>
              </div>

              <!-- Corpo Expandido -->
              @if (isExpanded(c.id)) {
                <div class="accordion-body">
                  <div class="meta-cards-grid">
                    <div class="meta-card">
                      <small>NOME DO CENÁRIO</small>
                      <strong>{{ c.nome }}</strong>
                    </div>
                    <div class="meta-card">
                      <small>CRIADO POR (USUÁRIO)</small>
                      <strong>{{ c.criadoPor }}</strong>
                    </div>
                    <div class="meta-card">
                      <small>CULTURA / PRAGA</small>
                      <strong>{{ c.culturaNome }} · {{ c.pragaNome }}</strong>
                    </div>
                    <div class="meta-card">
                      <small>DIMENSIONAMENTO & DATA</small>
                      <strong>
                        {{ c.talhoes.length }} talhões · {{ c.talhoes[0]?.amostras?.length || 0 }} amostras · {{ formatarDataHora(c.criadoEm) }}
                      </strong>
                    </div>
                    <div class="meta-card critical-card">
                      <small>ESTÁGIO CRÍTICO (PODOLER & ROGERS)</small>
                      @if (getCritico(c); as crit) {
                        <strong>
                          {{ crit.stageName }} (b = {{ crit.slopeB | number: '1.3-3' }} · R² = {{ (crit.rSquared * 100) | number: '1.1-1' }}%)
                        </strong>
                      } @else {
                        <strong>Aguardando dados</strong>
                      }
                    </div>
                  </div>

                  @if (c.observacoes) {
                    <div class="obs-banner">
                      <strong>Observações técnicas:</strong> {{ c.observacoes }}
                    </div>
                  }

                  @if (editingId() === c.id) {
                    <div class="edit-form-box">
                      <h4>Editar Metadados do Cenário</h4>
                      <div class="edit-grid">
                        <div>
                          <label>Nome do Cenário</label>
                          <input type="text" [(ngModel)]="editNome" />
                        </div>
                        <div>
                          <label>Criado por (Usuário)</label>
                          <input type="text" [(ngModel)]="editCriadoPor" />
                        </div>
                        <div>
                          <label>Data / Hora (ISO)</label>
                          <input type="datetime-local" [(ngModel)]="editDataHora" />
                        </div>
                        <div>
                          <label>Observações</label>
                          <input type="text" [(ngModel)]="editObservacoes" />
                        </div>
                      </div>
                      <div class="edit-actions">
                        <button type="button" class="btn btn-sm" (click)="cancelarEdicao()">
                          Cancelar
                        </button>
                        <button
                          type="button"
                          class="btn btn-primary btn-sm"
                          [disabled]="lifeTable.salvando()"
                          (click)="salvarEdicao(c.id)"
                        >
                          Salvar Alterações
                        </button>
                      </div>
                    </div>
                  }

                  <!-- Prévia das Somas Lx por Talhão e Fase -->
                  <div class="preview-header">
                    <span>Prévia da Densidade Populacional (L<sub>x</sub> = ∑ Amostras)</span>
                    <div class="tab-shortcuts">
                      <button type="button" class="btn btn-sm" (click)="irParaAba(c.id, 1)">
                        1. Coleta & Amostras
                      </button>
                      <button type="button" class="btn btn-sm" (click)="irParaAba(c.id, 2)">
                        2. Tabela de Vida
                      </button>
                      <button type="button" class="btn btn-sm" (click)="irParaAba(c.id, 3)">
                        3. Tabela Média & MI
                      </button>
                    </div>
                  </div>

                  <div class="data-table-wrapper">
                    <table class="data-table">
                      <thead>
                        <tr>
                          <th>Talhão</th>
                          @for (fase of c.fases; track $index) {
                            <th>{{ fase }}</th>
                          }
                        </tr>
                      </thead>
                      <tbody>
                        @for (t of c.talhoes.slice(0, 6); track t.numeroTalhao) {
                          <tr>
                            <td><strong>{{ t.nomeTalhao }}</strong></td>
                            @for (fase of c.fases; track $index) {
                              <td class="mono">{{ somaFase(t, $index) }}</td>
                            }
                          </tr>
                        }
                        @if (c.talhoes.length > 6) {
                          <tr>
                            <td [attr.colspan]="c.fases.length + 1" class="more-rows">
                              ... + {{ c.talhoes.length - 6 }} talhões adicionais neste cenário.
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>

                  <div class="accordion-actions">
                    <div class="left-actions">
                      <button
                        type="button"
                        class="btn btn-sm"
                        (click)="iniciarEdicao(c)"
                      >
                        Editar Dados do Cenário
                      </button>
                      <button
                        type="button"
                        class="btn btn-sm"
                        [disabled]="lifeTable.salvando()"
                        (click)="duplicar(c.id)"
                      >
                        Duplicar Cenário
                      </button>
                      <button
                        type="button"
                        class="btn btn-danger btn-sm"
                        [disabled]="lifeTable.salvando() || lifeTable.cenarios().length <= 1"
                        [title]="lifeTable.cenarios().length <= 1 ? 'Ao menos 1 cenário deve permanecer ativo' : 'Excluir cenário em cascata'"
                        (click)="remover(c)"
                      >
                        Excluir
                      </button>
                    </div>

                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      (click)="abrirColeta(c.id)"
                    >
                      Abrir Coleta deste Cenário →
                    </button>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .cenarios-shell {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .toolbar-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: 12px;
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 12px;
      padding: 14px 18px;
    }

    .section-title {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
    }

    .section-sub {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    .toolbar-controls {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .search-input {
      width: 280px;
      padding: 6px 11px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      font-size: 13px;
      background: #fdfbf7;

      &:focus {
        outline: 2px solid var(--accent-green-light);
        border-color: var(--accent-green);
      }
    }

    .accordion-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .accordion-item {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 10px;
      overflow: hidden;
      transition: border-color 0.15s ease;

      &.active-item {
        border-color: var(--accent-green);
        box-shadow: 0 2px 10px rgba(45, 90, 61, 0.08);
      }
    }

    .accordion-summary {
      display: grid;
      grid-template-columns: 18px 54px minmax(180px, 1.8fr) minmax(150px, 1.1fr) 74px minmax(130px, 1fr) 120px auto;
      align-items: center;
      gap: 10px;
      padding: 9px 14px;
      cursor: pointer;
      white-space: nowrap;

      &:hover {
        background: #faf7f1;
      }
    }

    .arrow-ind {
      color: var(--text-muted);
      font-size: 13px;
      text-align: center;
    }

    .pill-ativo {
      display: inline-flex;
      justify-content: center;
      padding: 2px 6px;
      border-radius: 999px;
      background: var(--accent-green);
      color: #ffffff;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.04em;
    }

    .pill-idle {
      text-align: center;
      color: var(--border-strong);
      font-size: 14px;
    }

    .sum-name {
      font-weight: 700;
      color: var(--text-main);
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .sum-pair {
      font-size: 12px;
      color: var(--accent-green);
      font-weight: 600;
      background: var(--accent-green-light);
      padding: 2px 8px;
      border-radius: 999px;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .sum-dim {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-main);
      text-align: center;
    }

    .sum-author {
      font-size: 12px;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .sum-date {
      font-size: 11px;
      color: var(--text-soft);
      text-align: right;
    }

    .accordion-body {
      border-top: 1px solid var(--border-color);
      background: #fcfaf6;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .meta-cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
      gap: 10px;
    }

    .meta-card {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 8px;
      padding: 9px 12px;
      display: flex;
      flex-direction: column;
      gap: 3px;

      small {
        font-size: 10px;
        font-weight: 700;
        color: var(--text-soft);
      }

      strong {
        font-size: 13px;
        color: var(--text-main);
      }

      &.critical-card {
        border-color: #dec276;
        background: #fffcf3;
      }
    }

    .obs-banner {
      background: #ffffff;
      border-left: 3px solid var(--accent-amber);
      padding: 8px 12px;
      font-size: 12px;
      color: var(--text-muted);
      border-radius: 6px;
    }

    .edit-form-box {
      background: #ffffff;
      border: 1px solid var(--accent-green);
      border-radius: 10px;
      padding: 14px;

      h4 {
        margin: 0 0 10px;
        font-size: 14px;
      }
    }

    .edit-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 10px;

      label {
        display: block;
        font-size: 11px;
        font-weight: 700;
        color: var(--text-muted);
        margin-bottom: 3px;
      }

      input {
        width: 100%;
        padding: 7px 9px;
        border: 1px solid var(--border-strong);
        border-radius: 6px;
        font-size: 13px;
      }
    }

    .edit-actions {
      margin-top: 10px;
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }

    .preview-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 12px;
      font-weight: 700;
      color: var(--text-muted);
    }

    .tab-shortcuts {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .more-rows {
      text-align: center !important;
      font-style: italic;
      color: var(--text-muted);
    }

    .accordion-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      padding-top: 4px;
    }

    .left-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .empty-card {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 12px;
      padding: 28px;
      text-align: center;
      color: var(--text-muted);
    }

    @media (max-width: 1100px) {
      .accordion-summary {
        grid-template-columns: 18px 50px 1fr auto auto;
      }
      .sum-author,
      .sum-date,
      .sum-dim {
        display: none;
      }
    }
  `,
})
export class CenariosAnaliticosComponent {
  protected readonly lifeTable = inject(LifeTableService);

  @Output() novoCenarioSolicitado = new EventEmitter<void>();

  public busca = '';
  private readonly buscaSignal = signal<string>('');
  public readonly expandedIds = signal<Set<string>>(new Set());
  public readonly editingId = signal<string | null>(null);

  public editNome = '';
  public editCriadoPor = '';
  public editDataHora = '';
  public editObservacoes = '';

  public readonly cenariosFiltrados = computed(() => {
    const q = this.buscaSignal().trim().toLowerCase();
    const lista = this.lifeTable.cenarios();
    if (!q) return lista;
    return lista.filter(
      (c) =>
        c.nome.toLowerCase().includes(q) ||
        c.criadoPor.toLowerCase().includes(q) ||
        c.culturaNome.toLowerCase().includes(q) ||
        c.pragaNome.toLowerCase().includes(q) ||
        c.observacoes.toLowerCase().includes(q),
    );
  });

  ngDoCheck(): void {
    if (this.buscaSignal() !== this.busca) {
      this.buscaSignal.set(this.busca);
    }
  }

  public isExpanded(id: string): boolean {
    return this.expandedIds().has(id);
  }

  public toggleExpanded(id: string): void {
    this.expandedIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  public expandirTodos(): void {
    this.expandedIds.set(new Set(this.cenariosFiltrados().map((c) => c.id)));
  }

  public recolherTodos(): void {
    this.expandedIds.set(new Set());
  }

  public abrirColeta(id: string): void {
    this.lifeTable.ativarCenario(id, true);
  }

  public irParaAba(id: string, aba: 1 | 2 | 3): void {
    this.lifeTable.ativarCenario(id, false);
    this.lifeTable.activeTab.set(aba);
  }

  public getCritico(c: CenarioAnalitico) {
    return this.lifeTable.getCriticalSummaryForCenario(c);
  }

  public somaFase(talhao: CenarioAnalitico['talhoes'][number], faseIdx: number): number {
    return sumStageSamples(talhao, faseIdx);
  }

  public iniciarEdicao(c: CenarioAnalitico): void {
    this.editingId.set(c.id);
    this.editNome = c.nome;
    this.editCriadoPor = c.criadoPor;
    this.editObservacoes = c.observacoes;
    const d = new Date(c.criadoEm);
    const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    this.editDataHora = localIso;
  }

  public cancelarEdicao(): void {
    this.editingId.set(null);
  }

  public async salvarEdicao(id: string): Promise<void> {
    if (!this.editNome.trim() || !this.editCriadoPor.trim()) return;
    const isoDate = this.editDataHora
      ? new Date(this.editDataHora).toISOString()
      : undefined;
    await this.lifeTable.atualizarMetadadosCenario(id, {
      nome: this.editNome.trim(),
      criadoPor: this.editCriadoPor.trim(),
      criadoEm: isoDate,
      observacoes: this.editObservacoes.trim(),
    });
    this.editingId.set(null);
  }

  public async duplicar(id: string): Promise<void> {
    const novo = await this.lifeTable.duplicarCenario(id);
    this.expandedIds.update((prev) => new Set(prev).add(novo.id));
  }

  public async remover(c: CenarioAnalitico): Promise<void> {
    await this.lifeTable.excluirCenario(c.id);
  }

  public formatarDataHora(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}
