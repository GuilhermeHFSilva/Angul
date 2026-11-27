import { Controller, Get, Inject, Param } from '@nestjs/common';
import { CatalogoService } from '../services/CatalogoService';

@Controller('catalogo')
export class CatalogoController {
  constructor(@Inject(CatalogoService) private readonly catalogoService: CatalogoService) {}

  @Get('culturas')
  public async listarCulturas() {
    return this.catalogoService.listarCulturas();
  }

  @Get('culturas/:id')
  public async buscarCulturaPorId(@Param('id') id: string) {
    return this.catalogoService.buscarCulturaPorId(id);
  }

  @Get('pragas/:id')
  public async buscarPragaPorId(@Param('id') id: string) {
    return this.catalogoService.buscarPragaPorId(id);
  }

  @Get('areas-unirv')
  public async listarAreasUnirv() {
    return this.catalogoService.listarAreasUnirv();
  }

  @Get('usuarios')
  public async listarUsuarios() {
    return this.catalogoService.listarUsuarios();
  }
}
