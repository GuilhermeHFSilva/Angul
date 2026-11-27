import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LifeTableService } from './life-table.service';
import { SelecaoContextService } from './selecao-context.service';
import { ActiveTabId } from './life-table.models';
import { TelaInicialSelecaoComponent } from './components/tela-inicial-selecao.component';
import { CenariosAnaliticosComponent } from './components/cenarios-analiticos.component';
import { ColetaDadosComponent } from './components/coleta-dados.component';
import { TabelaVidaComponent } from './components/tabela-vida.component';
import { TabelaMediaComponent } from './components/tabela-media.component';
import { ImportarModalComponent } from './components/importar-modal.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    TelaInicialSelecaoComponent,
    CenariosAnaliticosComponent,
    ColetaDadosComponent,
    TabelaVidaComponent,
    TabelaMediaComponent,
    ImportarModalComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  protected readonly lifeTable = inject(LifeTableService);
  protected readonly selecaoCtx = inject(SelecaoContextService);

  public readonly showWizard = signal<boolean>(false);
  public readonly showImportModal = signal<boolean>(false);

  public readonly tabTitle = computed(() => {
    switch (this.lifeTable.activeTab()) {
      case 0:
        return '0. Central de Cenários & Marchas Analíticas dos Agrônomos';
      case 1:
        return '1. Coleta de Amostras & Georreferenciamento (UniRV)';
      case 2:
        return '2. Tabela de Vida Ecológica por Talhão';
      case 3:
        return '3. Tabela de Vida Média & Mortalidade Indispensável (MIₓ)';
    }
  });

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.selecaoCtx.carregarCatalogos(),
      this.lifeTable.carregarCenariosDoBackend(),
    ]);
  }

  public selectTab(tab: ActiveTabId): void {
    this.lifeTable.activeTab.set(tab);
  }

  public abrirAssistente(): void {
    this.showWizard.set(true);
  }

  public onWizardCompleted(): void {
    this.showWizard.set(false);
    this.lifeTable.activeTab.set(1);
  }
}
