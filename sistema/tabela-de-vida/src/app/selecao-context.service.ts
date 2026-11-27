import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  CulturaInfo,
  PragaInfo,
  UnirvExperimentalArea,
  UsuarioInfo,
} from './culturas-pragas.models';

@Injectable({ providedIn: 'root' })
export class SelecaoContextService {
  private readonly http = inject(HttpClient);
  public readonly apiBaseUrl = 'http://localhost:3000/api';

  public readonly culturas = signal<CulturaInfo[]>([]);
  public readonly areasUnirv = signal<UnirvExperimentalArea[]>([]);
  public readonly usuarios = signal<UsuarioInfo[]>([]);

  public readonly culturaAtiva = signal<CulturaInfo | null>(null);
  public readonly pragaAtiva = signal<PragaInfo | null>(null);

  public readonly carregandoCatalogo = signal<boolean>(false);
  public readonly erroCatalogo = signal<string | null>(null);

  public async carregarCatalogos(): Promise<void> {
    this.carregandoCatalogo.set(true);
    this.erroCatalogo.set(null);
    try {
      const [culturas, areas, usuarios] = await Promise.all([
        firstValueFrom(
          this.http.get<CulturaInfo[]>(`${this.apiBaseUrl}/catalogo/culturas`),
        ),
        firstValueFrom(
          this.http.get<UnirvExperimentalArea[]>(
            `${this.apiBaseUrl}/catalogo/areas-unirv`,
          ),
        ),
        firstValueFrom(
          this.http.get<UsuarioInfo[]>(`${this.apiBaseUrl}/catalogo/usuarios`),
        ),
      ]);

      this.culturas.set(culturas);
      this.areasUnirv.set(areas);
      this.usuarios.set(usuarios);

      if (!this.culturaAtiva() && culturas.length > 0) {
        this.culturaAtiva.set(culturas[0]);
        this.pragaAtiva.set(culturas[0].pragas[0] ?? null);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro ao carregar catálogos do servidor REST.';
      this.erroCatalogo.set(msg);
    } finally {
      this.carregandoCatalogo.set(false);
    }
  }

  public selecionarCulturaEPragaPorIds(
    culturaId: string,
    pragaId: string,
  ): void {
    const cultura =
      this.culturas().find((c) => c.id === culturaId) ?? null;
    this.culturaAtiva.set(cultura);
    const praga =
      cultura?.pragas.find((p) => p.id === pragaId) ??
      cultura?.pragas[0] ??
      null;
    this.pragaAtiva.set(praga);
  }
}
