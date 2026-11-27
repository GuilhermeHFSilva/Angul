import {
  Component,
  EventEmitter,
  Input,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CulturaInfo, PragaInfo } from '../culturas-pragas.models';
import { SelecaoContextService } from '../selecao-context.service';
import { LifeTableService } from '../life-table.service';

@Component({
  selector: 'app-tela-inicial-selecao',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="wizard-backdrop" (click)="fecharSePermitido()">
      <div class="wizard-modal" (click)="$event.stopPropagation()">
        <div class="wizard-header">
          <div>
            <div class="wizard-step-label">ETAPA {{ step() }} DE 3</div>
            @if (step() === 1) {
              <h2>Selecione a Cultura Agrícola</h2>
              <p>Escolha a cultura hospedeira para parametrizar a tabela de vida e análise de fator-chave.</p>
            } @else if (step() === 2) {
              <h2>Selecione a Praga-Alvo</h2>
              <p>Defina a praga entomológica associada à cultura para carregar os estágios fenológicos padrão.</p>
            } @else {
              <h2>Dimensionamento Amostral e Identificação</h2>
              <p>Informe os metadados da marcha analítica e o esforço amostral em talhões e pontos.</p>
            }
          </div>
          @if (canClose) {
            <button type="button" class="close-btn" (click)="cancelled.emit()" title="Fechar assistente">
              ✕
            </button>
          }
        </div>

        <div class="stepper-bar">
          <div class="step-pill" [class.active]="step() === 1" [class.done]="step() > 1">
            <span>1</span> Cultura
          </div>
          <div class="step-sep">→</div>
          <div class="step-pill" [class.active]="step() === 2" [class.done]="step() > 2">
            <span>2</span> Praga-Alvo
          </div>
          <div class="step-sep">→</div>
          <div class="step-pill" [class.active]="step() === 3">
            <span>3</span> Amostragem
          </div>
        </div>

        <div class="wizard-body">
          @if (selecaoCtx.carregandoCatalogo()) {
            <div class="loading-box">Carregando catálogo de culturas e pragas do PostgreSQL...</div>
          } @else if (selecaoCtx.erroCatalogo()) {
            <div class="error-box">
              {{ selecaoCtx.erroCatalogo() }}
              <button type="button" class="btn btn-sm" (click)="selecaoCtx.carregarCatalogos()">
                Tentar novamente
              </button>
            </div>
          } @else {
            @if (step() === 1) {
              <div class="culturas-grid">
                @for (c of culturas(); track c.id) {
                  <button
                    type="button"
                    class="cultura-card"
                    (click)="selecionarCultura(c)"
                  >
                    <div class="cultura-top">
                      <img [src]="c.icone" [alt]="c.nome" class="cultura-img" />
                      <span class="familia-badge">{{ c.familia }}</span>
                    </div>
                    <div class="cultura-nome">{{ c.nome }}</div>
                    <div class="cultura-sci">{{ c.nomeCientifico }}</div>
                    <p class="cultura-desc">{{ c.descricao }}</p>
                    <div class="cultura-footer">
                      <span>{{ c.pragas.length }} pragas catalogadas</span>
                      <span class="go-link">Selecionar →</span>
                    </div>
                  </button>
                }
              </div>
            } @else if (step() === 2) {
              @if (culturaSelecionada(); as cult) {
                <div class="cultura-selected">
                  <div class="cultura-selected-info">
                    <img [src]="cult.icone" [alt]="cult.nome" class="mini-img" />
                    <div>
                      <div class="ctx-title">
                        <strong>{{ cult.nome }}</strong>
                        <em>({{ cult.nomeCientifico }})</em>
                      </div>
                      <div class="ctx-sub">{{ cult.descricao }}</div>
                    </div>
                  </div>
                  <button type="button" class="btn btn-sm" (click)="voltarParaCulturas()">
                    ← Trocar Cultura
                  </button>
                </div>

                <div class="pragas-grid">
                  @for (p of cult.pragas; track p.id) {
                    <button
                      type="button"
                      class="praga-card"
                      (click)="selecionarPraga(p)"
                    >
                      <div class="praga-top">
                        <img [src]="p.icone" [alt]="p.nome" class="praga-img" />
                        <span
                          class="sev-badge"
                          [class.chave]="p.severidade === 'Chave'"
                          [class.principal]="p.severidade === 'Principal'"
                        >
                          {{ p.severidade }}
                        </span>
                      </div>
                      <div class="praga-nome">{{ p.nome }}</div>
                      <div class="praga-sci">{{ p.nomeCientifico }}</div>
                      <div class="praga-tax">
                        {{ p.ordemTaxonomica }} · {{ p.familiaTaxonomica }}
                      </div>
                      <p class="praga-dano">{{ p.descricaoDano }}</p>
                      <div class="stage-pills-row">
                        @for (fase of p.fasesSugeridas; track $index) {
                          <span class="stage-pill">{{ fase }}</span>
                        }
                      </div>
                      <div class="praga-footer">Dimensionar Amostragem →</div>
                    </button>
                  }
                </div>
              }
            } @else {
              @if (culturaSelecionada(); as cult) {
                @if (pragaSelecionada(); as praga) {
                  <div class="step3-context-row">
                    <div class="ctx-chip">
                      <img [src]="cult.icone" [alt]="cult.nome" class="mini-img" />
                      <div>
                        <small>CULTURA SELECIONADA</small>
                        <div><strong>{{ cult.nome }}</strong> <em>({{ cult.nomeCientifico }})</em></div>
                      </div>
                      <button type="button" class="btn btn-sm" (click)="voltarParaCulturas()">
                        Trocar Cultura
                      </button>
                    </div>
                    <div class="ctx-chip">
                      <img [src]="praga.icone" [alt]="praga.nome" class="mini-img" />
                      <div>
                        <small>PRAGA-ALVO SELECIONADA</small>
                        <div><strong>{{ praga.nome }}</strong> <em>({{ praga.nomeCientifico }})</em></div>
                      </div>
                      <button type="button" class="btn btn-sm" (click)="step.set(2)">
                        Trocar Praga
                      </button>
                    </div>
                  </div>

                  <div class="meta-form-grid">
                    <div class="field-group">
                      <label>NOME DO CENÁRIO ANALÍTICO (MARCHA ANALÍTICA)</label>
                      <input
                        type="text"
                        [(ngModel)]="nomeCenario"
                        placeholder="Ex.: Monitoramento Safra 2026/27 — Fontes do Saber"
                      />
                    </div>
                    <div class="field-group">
                      <label>CRIADO POR (USUÁRIO / AGRÔNOMO RESPONSÁVEL)</label>
                      <input
                        type="text"
                        [(ngModel)]="criadoPor"
                        list="usuarios-unirv-list"
                        placeholder="Nome do engenheiro agrônomo"
                      />
                      <datalist id="usuarios-unirv-list">
                        @for (u of selecaoCtx.usuarios(); track u.id) {
                          <option [value]="u.nome">{{ u.cargo }}</option>
                        }
                      </datalist>
                    </div>
                  </div>

                  <div class="meta-obs-group">
                    <label>OBSERVAÇÕES TÉCNICAS (OPCIONAL)</label>
                    <input
                      type="text"
                      [(ngModel)]="observacoes"
                      placeholder="Cultivar, manejo adotado, estádio fenológico da cultura..."
                    />
                  </div>

                  <div class="dim-grid">
                    <div class="dim-card">
                      <div class="dim-tag">UNIDADES DE ÁREA</div>
                      <h3>Número de Talhões (T)</h3>
                      <p>Repetições espaciais avaliadas no experimento (mínimo 2 e máximo 50 talhões para regressão).</p>
                      <div class="stepper-control">
                        <button type="button" class="step-btn" (click)="ajustarTalhoes(-1)">−</button>
                        <input
                          type="number"
                          min="2"
                          max="50"
                          [ngModel]="quantidadeTalhoes()"
                          (ngModelChange)="setTalhoes($event)"
                        />
                        <button type="button" class="step-btn" (click)="ajustarTalhoes(1)">+</button>
                        <span class="unit-lbl">talhões</span>
                      </div>
                      <div class="quick-chips">
                        @for (v of talhoesAtalhos; track v) {
                          <button
                            type="button"
                            class="chip-btn"
                            [class.selected]="quantidadeTalhoes() === v"
                            (click)="setTalhoes(v)"
                          >
                            {{ v }}
                          </button>
                        }
                      </div>
                    </div>

                    <div class="dim-card">
                      <div class="dim-tag">PONTOS DE COLETA</div>
                      <h3>Amostras por Talhão (A)</h3>
                      <p>Quantidade de pontos amostrais georreferenciados coletados dentro de cada talhão (1 a 100).</p>
                      <div class="stepper-control">
                        <button type="button" class="step-btn" (click)="ajustarAmostras(-1)">−</button>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          [ngModel]="amostrasPorTalhao()"
                          (ngModelChange)="setAmostras($event)"
                        />
                        <button type="button" class="step-btn" (click)="ajustarAmostras(1)">+</button>
                        <span class="unit-lbl">amostras/talhão</span>
                      </div>
                      <div class="quick-chips">
                        @for (v of amostrasAtalhos; track v) {
                          <button
                            type="button"
                            class="chip-btn"
                            [class.selected]="amostrasPorTalhao() === v"
                            (click)="setAmostras(v)"
                          >
                            {{ v }}
                          </button>
                        }
                      </div>
                    </div>
                  </div>

                  <div class="effort-summary">
                    <div>
                      <strong>Esforço Amostral:</strong>
                      <span class="mono">{{ quantidadeTalhoes() }}</span> talhões ×
                      <span class="mono">{{ amostrasPorTalhao() }}</span> amostras =
                      <strong class="mono">{{ totalPontos() }} pontos georreferenciados</strong>
                      ·
                      <span class="mono">{{ totalCelulas() }} células</span> de contagem
                      ({{ praga.fasesSugeridas.length }} fases)
                    </div>
                    @if (erroCriacao()) {
                      <div class="err-inline">{{ erroCriacao() }}</div>
                    }
                  </div>
                }
              }
            }
          }
        </div>

        @if (step() === 3) {
          <div class="wizard-footer">
            <button type="button" class="btn" (click)="step.set(2)">
              ← Voltar para Pragas
            </button>
            <div class="footer-actions">
              <button
                type="button"
                class="btn"
                [disabled]="salvando()"
                (click)="confirmarParametrizacao(true)"
              >
                Iniciar com Planilha Zerada
              </button>
              <button
                type="button"
                class="btn btn-primary btn-confirm"
                [disabled]="salvando()"
                (click)="confirmarParametrizacao(false)"
              >
                {{ salvando() ? 'Salvando no PostgreSQL...' : 'Confirmar e Iniciar Análise (' + quantidadeTalhoes() + ' Talhões × ' + amostrasPorTalhao() + ' Amostras) →' }}
              </button>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .wizard-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2000;
      background: rgba(24, 19, 14, 0.72);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }

    .wizard-modal {
      width: min(1140px, 100%);
      max-height: 92vh;
      background: #fdfbf7;
      border-radius: 16px;
      border: 1px solid var(--border-strong);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.28);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .wizard-header {
      padding: 18px 24px 12px;
      border-bottom: 1px solid var(--border-color);
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      background: #ffffff;

      .wizard-step-label {
        font-size: 11px;
        font-weight: 700;
        color: var(--accent-green);
        letter-spacing: 0.08em;
        margin-bottom: 2px;
      }

      h2 {
        margin: 0;
        font-size: 21px;
        font-weight: 700;
      }

      p {
        margin: 4px 0 0;
        color: var(--text-muted);
        font-size: 13px;
      }
    }

    .close-btn {
      border: 1px solid var(--border-color);
      background: #ffffff;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      font-size: 15px;
      color: var(--text-muted);

      &:hover {
        background: var(--bg-subtle);
        color: var(--text-main);
      }
    }

    .stepper-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 24px;
      background: #f6f2ea;
      border-bottom: 1px solid var(--border-color);
      font-size: 12px;
      font-weight: 600;
    }

    .step-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 11px;
      border-radius: 999px;
      background: #e9e2d5;
      color: var(--text-muted);

      span {
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: rgba(0, 0, 0, 0.1);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 11px;
      }

      &.active {
        background: var(--accent-green);
        color: #ffffff;
        span {
          background: rgba(255, 255, 255, 0.25);
        }
      }

      &.done {
        background: var(--accent-green-light);
        color: var(--accent-green);
      }
    }

    .step-sep {
      color: var(--text-soft);
    }

    .wizard-body {
      padding: 20px 24px;
      overflow-y: auto;
      flex: 1;
    }

    .culturas-grid,
    .pragas-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(245px, 1fr));
      gap: 14px;
    }

    .cultura-card,
    .praga-card {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 12px;
      padding: 14px;
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: all 0.16s ease;

      &:hover {
        border-color: var(--accent-green);
        transform: translateY(-2px);
        box-shadow: var(--shadow-md);
      }
    }

    .cultura-top,
    .praga-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }

    .cultura-img,
    .praga-img {
      width: 78px;
      height: 58px;
      border-radius: 8px;
      object-fit: cover;
      border: 1px solid var(--border-color);
    }

    .familia-badge,
    .sev-badge {
      font-size: 10px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 999px;
      background: var(--bg-subtle);
      color: var(--text-muted);
    }

    .sev-badge.chave {
      background: var(--accent-terra-light);
      color: var(--accent-terra);
    }

    .sev-badge.principal {
      background: var(--accent-amber-light);
      color: #8a6200;
    }

    .cultura-nome,
    .praga-nome {
      font-size: 16px;
      font-weight: 700;
      color: var(--text-main);
    }

    .cultura-sci,
    .praga-sci {
      font-size: 12px;
      font-style: italic;
      color: var(--text-muted);
    }

    .praga-tax {
      font-size: 11px;
      color: var(--accent-green);
      font-weight: 600;
    }

    .cultura-desc,
    .praga-dano {
      margin: 2px 0 4px;
      font-size: 12px;
      color: var(--text-muted);
      line-height: 1.4;
      flex: 1;
    }

    .cultura-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-top: 8px;
      border-top: 1px solid var(--border-color);
      font-size: 12px;
      color: var(--text-muted);

      .go-link {
        color: var(--accent-green);
        font-weight: 700;
      }
    }

    .stage-pills-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin: 4px 0;
    }

    .stage-pill {
      font-size: 10px;
      padding: 2px 6px;
      border-radius: 6px;
      background: #f4efe6;
      border: 1px solid var(--border-color);
      color: var(--text-main);
      font-weight: 600;
    }

    .praga-footer {
      margin-top: 4px;
      padding-top: 8px;
      border-top: 1px solid var(--border-color);
      font-size: 12px;
      font-weight: 700;
      color: var(--accent-green);
      text-align: right;
    }

    .cultura-selected {
      background: #ffffff;
      border: 1px solid var(--border-strong);
      border-radius: 12px;
      padding: 12px 16px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }

    .cultura-selected-info {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .mini-img {
      width: 52px;
      height: 40px;
      border-radius: 8px;
      border: 1px solid var(--border-color);
      object-fit: cover;
    }

    .ctx-sub {
      font-size: 12px;
      color: var(--text-muted);
    }

    .step3-context-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 12px;
      margin-bottom: 16px;
    }

    .ctx-chip {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 10px;
      padding: 10px 12px;
      display: flex;
      align-items: center;
      gap: 10px;

      > div {
        flex: 1;
      }

      small {
        font-size: 10px;
        font-weight: 700;
        color: var(--text-soft);
      }
    }

    .meta-form-grid {
      display: grid;
      grid-template-columns: 1.4fr 1fr;
      gap: 12px;
      margin-bottom: 10px;
    }

    .field-group,
    .meta-obs-group {
      display: flex;
      flex-direction: column;
      gap: 4px;

      label {
        font-size: 11px;
        font-weight: 700;
        color: var(--text-muted);
      }

      input {
        padding: 9px 11px;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: #ffffff;
        font-size: 13px;

        &:focus {
          outline: 2px solid var(--accent-green-light);
          border-color: var(--accent-green);
        }
      }
    }

    .meta-obs-group {
      margin-bottom: 14px;
    }

    .dim-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 14px;
    }

    .dim-card {
      background: #ffffff;
      border: 1px solid var(--border-color);
      border-radius: 12px;
      padding: 14px 16px;

      .dim-tag {
        font-size: 10px;
        font-weight: 700;
        color: var(--accent-amber);
        letter-spacing: 0.06em;
      }

      h3 {
        margin: 2px 0 4px;
        font-size: 16px;
      }

      p {
        margin: 0 0 12px;
        font-size: 12px;
        color: var(--text-muted);
      }
    }

    .stepper-control {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 10px;

      input {
        width: 78px;
        text-align: center;
        padding: 7px;
        border: 1px solid var(--border-strong);
        border-radius: 8px;
        font-weight: 700;
        font-size: 15px;
      }

      .unit-lbl {
        font-size: 12px;
        color: var(--text-muted);
        font-weight: 600;
      }
    }

    .step-btn {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: #f6f2ea;
      font-size: 16px;
      font-weight: 700;

      &:hover {
        background: #e8e0d2;
      }
    }

    .quick-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .chip-btn {
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--border-color);
      background: #f8f5ef;
      font-size: 12px;
      font-weight: 600;

      &.selected {
        background: var(--accent-green);
        border-color: var(--accent-green);
        color: #ffffff;
      }
    }

    .effort-summary {
      margin-top: 14px;
      padding: 11px 14px;
      border-radius: 10px;
      background: var(--accent-green-light);
      border: 1px solid #bfd9c8;
      color: #1c4129;
      font-size: 13px;
    }

    .err-inline {
      margin-top: 6px;
      color: var(--accent-terra);
      font-weight: 600;
    }

    .wizard-footer {
      padding: 14px 24px;
      border-top: 1px solid var(--border-color);
      background: #ffffff;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .footer-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }

    .loading-box,
    .error-box {
      padding: 28px;
      text-align: center;
      color: var(--text-muted);
    }

    @media (max-width: 760px) {
      .meta-form-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class TelaInicialSelecaoComponent {
  protected readonly selecaoCtx = inject(SelecaoContextService);
  private readonly lifeTable = inject(LifeTableService);

  @Input() canClose = true;
  @Output() cancelled = new EventEmitter<void>();
  @Output() completed = new EventEmitter<void>();

  public readonly step = signal<1 | 2 | 3>(1);
  public readonly culturaSelecionada = signal<CulturaInfo | null>(null);
  public readonly pragaSelecionada = signal<PragaInfo | null>(null);

  public readonly quantidadeTalhoes = signal<number>(10);
  public readonly amostrasPorTalhao = signal<number>(10);
  public readonly salvando = signal<boolean>(false);
  public readonly erroCriacao = signal<string | null>(null);

  public nomeCenario = '';
  public criadoPor = 'Eng. Agr. Dr. Sergio Souza Novak';
  public observacoes = '';

  public readonly talhoesAtalhos = [5, 7, 10, 12, 15, 20];
  public readonly amostrasAtalhos = [5, 10, 15, 20, 25, 30];

  public readonly culturas = this.selecaoCtx.culturas;

  public readonly totalPontos = computed(
    () => this.quantidadeTalhoes() * this.amostrasPorTalhao(),
  );

  public readonly totalCelulas = computed(() => {
    const fases = this.pragaSelecionada()?.fasesSugeridas.length ?? 6;
    return this.totalPontos() * fases;
  });

  public fecharSePermitido(): void {
    if (this.canClose) {
      this.cancelled.emit();
    }
  }

  public selecionarCultura(cultura: CulturaInfo): void {
    this.culturaSelecionada.set(cultura);
    this.pragaSelecionada.set(null);
    this.step.set(2);
  }

  public voltarParaCulturas(): void {
    this.step.set(1);
  }

  public selecionarPraga(praga: PragaInfo): void {
    const cult = this.culturaSelecionada();
    this.pragaSelecionada.set(praga);
    if (!this.nomeCenario.trim() && cult) {
      this.nomeCenario = `Monitoramento ${praga.nome} em ${cult.nome} — UniRV`;
    }
    this.step.set(3);
  }

  public ajustarTalhoes(delta: number): void {
    this.setTalhoes(this.quantidadeTalhoes() + delta);
  }

  public setTalhoes(val: number): void {
    const n = Math.max(2, Math.min(50, Math.round(Number(val) || 2)));
    this.quantidadeTalhoes.set(n);
  }

  public ajustarAmostras(delta: number): void {
    this.setAmostras(this.amostrasPorTalhao() + delta);
  }

  public setAmostras(val: number): void {
    const n = Math.max(1, Math.min(100, Math.round(Number(val) || 1)));
    this.amostrasPorTalhao.set(n);
  }

  public async confirmarParametrizacao(iniciarZerado: boolean): Promise<void> {
    const cult = this.culturaSelecionada();
    const praga = this.pragaSelecionada();
    if (!cult || !praga) return;

    const nome =
      this.nomeCenario.trim() ||
      `Monitoramento ${praga.nome} em ${cult.nome} — UniRV`;
    const autor = this.criadoPor.trim() || 'Eng. Agr. Responsável';

    this.salvando.set(true);
    this.erroCriacao.set(null);
    try {
      const usuarioEncontrado = this.selecaoCtx
        .usuarios()
        .find((u) => u.nome.toLowerCase() === autor.toLowerCase());

      await this.lifeTable.criarCenario({
        nome,
        criadoPor: autor,
        usuarioId: usuarioEncontrado?.id ?? null,
        culturaId: cult.id,
        pragaId: praga.id,
        observacoes: this.observacoes.trim(),
        quantidadeTalhoes: this.quantidadeTalhoes(),
        amostrasPorTalhao: this.amostrasPorTalhao(),
        iniciarZerado,
      });

      this.completed.emit();
    } catch (err) {
      this.erroCriacao.set(
        err instanceof Error ? err.message : 'Erro ao criar cenário.',
      );
    } finally {
      this.salvando.set(false);
    }
  }
}
