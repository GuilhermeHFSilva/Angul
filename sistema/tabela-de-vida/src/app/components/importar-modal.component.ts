import {
  Component,
  EventEmitter,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LifeTableService } from '../life-table.service';
import { ImportMode } from '../life-table.models';
import { parseTabularImportText } from '../life-table.math';

@Component({
  selector: 'app-importar-modal',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="modal-backdrop" (click)="closed.emit()">
      <div class="modal-box" (click)="$event.stopPropagation()">
        <div class="modal-header">
          <div>
            <h3>Importar / Colar Matriz de Contagens (Excel, Calc, TSV / CSV)</h3>
            <p>
              Cole diretamente células copiadas de planilhas separadas por tabulação, ponto-e-vírgula ou espaços.
            </p>
          </div>
          <button type="button" class="close-btn" (click)="closed.emit()">✕</button>
        </div>

        <div class="modal-body">
          <div class="modes-row">
            <label class="mode-option">
              <input type="radio" name="importMode" value="replace" [(ngModel)]="mode" />
              <span>Substituir todos os talhões (múltiplos blocos)</span>
            </label>
            <label class="mode-option">
              <input type="radio" name="importMode" value="append" [(ngModel)]="mode" />
              <span>Adicionar como novos talhões</span>
            </label>
            <label class="mode-option">
              <input type="radio" name="importMode" value="single" [(ngModel)]="mode" />
              <span>Importar em um talhão específico</span>
            </label>

            @if (mode === 'single') {
              <select [(ngModel)]="targetPlotIdx" class="plot-select">
                @for (t of lifeTable.plots(); track t.numeroTalhao; let i = $index) {
                  <option [ngValue]="i">{{ t.nomeTalhao }}</option>
                }
              </select>
            }
          </div>

          <div class="helper-bar">
            <span class="hint">
              Para múltiplos talhões, separe os blocos com uma linha em branco ou <code># Talhão N</code>.
            </span>
            <button type="button" class="btn btn-sm" (click)="preencherExemplo()">
              Preencher Exemplo de Teste
            </button>
          </div>

          <textarea
            class="import-textarea mono"
            [(ngModel)]="rawText"
            rows="11"
            placeholder="Ovo&#9;10&#9;12&#9;9&#9;11&#9;10&#10;Ninfa 1&#9;7&#9;8&#9;6&#9;7&#9;7&#10;Ninfa 2&#9;5&#9;6&#9;5&#9;5&#9;4&#10;Adulto&#9;3&#9;4&#9;3&#9;3&#9;2"
          ></textarea>

          <div class="preview-status">
            @if (previewBlocks().length > 0) {
              <span class="badge badge-green">
                Reconhecido(s): {{ previewBlocks().length }} talhão(ões) ·
                {{ previewBlocks()[0].stages.length }} fase(s) ·
                {{ previewBlocks()[0].matrix[0]?.length || 0 }} amostras
              </span>
            } @else {
              <span class="badge badge-neutral">
                Cole os dados acima para pré-visualizar a estrutura reconhecida.
              </span>
            }
          </div>

          @if (errorMsg()) {
            <div class="err-box">{{ errorMsg() }}</div>
          }
        </div>

        <div class="modal-footer">
          <button type="button" class="btn" (click)="closed.emit()">Cancelar</button>
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="salvando() || previewBlocks().length === 0"
            (click)="importar()"
          >
            {{ salvando() ? 'Sincronizando...' : 'Processar e Importar' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: `
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2100;
      background: rgba(24, 19, 14, 0.7);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }

    .modal-box {
      width: min(760px, 100%);
      background: #ffffff;
      border-radius: 14px;
      border: 1px solid var(--border-strong);
      box-shadow: 0 22px 54px rgba(0, 0, 0, 0.25);
      overflow: hidden;
    }

    .modal-header {
      padding: 16px 20px;
      border-bottom: 1px solid var(--border-color);
      display: flex;
      justify-content: space-between;
      align-items: flex-start;

      h3 {
        margin: 0;
        font-size: 17px;
      }

      p {
        margin: 4px 0 0;
        font-size: 12px;
        color: var(--text-muted);
      }
    }

    .close-btn {
      border: 1px solid var(--border-color);
      background: #ffffff;
      width: 30px;
      height: 30px;
      border-radius: 8px;
    }

    .modal-body {
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .modes-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      background: #f8f5ef;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--border-color);
    }

    .mode-option {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .plot-select {
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid var(--border-strong);
      font-size: 12px;
    }

    .helper-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;

      .hint {
        font-size: 12px;
        color: var(--text-muted);
      }
    }

    .import-textarea {
      width: 100%;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      font-size: 12px;
      line-height: 1.5;
      resize: vertical;
      background: #fcfaf6;
    }

    .err-box {
      padding: 8px 12px;
      border-radius: 8px;
      background: var(--accent-terra-light);
      color: var(--accent-terra);
      font-size: 12px;
      font-weight: 600;
    }

    .modal-footer {
      padding: 14px 20px;
      border-top: 1px solid var(--border-color);
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      background: #fcfaf6;
    }
  `,
})
export class ImportarModalComponent {
  protected readonly lifeTable = inject(LifeTableService);

  @Output() closed = new EventEmitter<void>();

  public mode: ImportMode = 'single';
  public targetPlotIdx = 0;
  public rawText = '';
  private readonly rawTextSig = signal<string>('');
  public readonly salvando = signal<boolean>(false);
  public readonly errorMsg = signal<string | null>(null);

  public readonly previewBlocks = computed(() =>
    parseTabularImportText(this.rawTextSig()),
  );

  ngDoCheck(): void {
    if (this.rawTextSig() !== this.rawText) {
      this.rawTextSig.set(this.rawText);
    }
  }

  public preencherExemplo(): void {
    const fases = this.lifeTable.stages();
    const numAmostras = Math.max(5, this.lifeTable.plots()[0]?.amostras.length ?? 6);
    const makeBlock = (label: string, mult: number) => {
      const header = ['Fases', ...Array.from({ length: numAmostras }, (_, i) => `A${i + 1}`)].join('\t');
      const rows = fases.map((f, fIdx) => {
        const vals = Array.from({ length: numAmostras }, (_, aIdx) =>
          Math.max(1, Math.round((14 - fIdx * 2 + ((aIdx + mult) % 3)))),
        );
        return [f, ...vals].join('\t');
      });
      return `# ${label}\n${header}\n${rows.join('\n')}`;
    };

    if (this.mode === 'replace') {
      this.rawText = `${makeBlock('Talhão 1', 1)}\n\n${makeBlock('Talhão 2', 2)}\n\n${makeBlock('Talhão 3', 3)}`;
    } else {
      this.rawText = makeBlock('Talhão Importado', 1);
    }
  }

  public async importar(): Promise<void> {
    this.salvando.set(true);
    this.errorMsg.set(null);
    try {
      await this.lifeTable.importFromTSV(
        this.rawText,
        this.mode,
        this.targetPlotIdx,
      );
      this.closed.emit();
    } catch (err) {
      this.errorMsg.set(
        err instanceof Error ? err.message : 'Erro ao processar importação.',
      );
    } finally {
      this.salvando.set(false);
    }
  }
}
