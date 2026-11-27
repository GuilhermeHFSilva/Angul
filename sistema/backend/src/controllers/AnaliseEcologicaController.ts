import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { LifeTableMathEngine } from '../services/LifeTableMathEngine';
import { ApiException, CalcularAnaliseDTO } from '../models/DomainModels';

@Controller('analise')
export class AnaliseEcologicaController {
  constructor(@Inject(LifeTableMathEngine) private readonly mathEngine: LifeTableMathEngine) {}

  @Post('calcular')
  @HttpCode(200)
  public calcularTabelaDeVida(@Body() dto: CalcularAnaliseDTO) {
    if (!Array.isArray(dto.fases) || dto.fases.length < 2) {
      throw new ApiException(
        400,
        'Informe ao menos 2 fases fenológicas para calcular a tabela de vida.',
      );
    }
    if (!Array.isArray(dto.talhoes) || dto.talhoes.length === 0) {
      throw new ApiException(
        400,
        'Informe ao menos 1 talhão com matriz de contagens.',
      );
    }
    return this.mathEngine.computeCompleteAnalysis(
      dto.talhoes,
      dto.fases,
      Boolean(dto.usar100rxPlanilha),
    );
  }
}
