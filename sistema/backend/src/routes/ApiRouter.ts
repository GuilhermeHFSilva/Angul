import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { DatabaseConnection } from '../config/DatabaseConnection';
import { CatalogoRepository } from '../repositories/CatalogoRepository';
import { CenarioRepository } from '../repositories/CenarioRepository';
import { CatalogoService } from '../services/CatalogoService';
import { CenarioService } from '../services/CenarioService';
import { LifeTableMathEngine } from '../services/LifeTableMathEngine';
import { HealthController } from '../controllers/HealthController';
import { CatalogoController } from '../controllers/CatalogoController';
import { CenarioController } from '../controllers/CenarioController';
import { AnaliseEcologicaController } from '../controllers/AnaliseEcologicaController';
import { HttpLoggerMiddleware } from '../middlewares/ErrorHandlerMiddleware';

@Module({
  controllers: [
    HealthController,
    CatalogoController,
    CenarioController,
    AnaliseEcologicaController,
  ],
  providers: [
    {
      provide: DatabaseConnection,
      useFactory: () => DatabaseConnection.getInstance(),
    },
    CatalogoRepository,
    CenarioRepository,
    LifeTableMathEngine,
    CatalogoService,
    CenarioService,
  ],
  exports: [
    DatabaseConnection,
    CatalogoRepository,
    CenarioRepository,
    LifeTableMathEngine,
    CatalogoService,
    CenarioService,
  ],
})
export class ApiRouter implements NestModule {
  public configure(consumer: MiddlewareConsumer): void {
    consumer.apply(HttpLoggerMiddleware).forRoutes('*');
  }
}
