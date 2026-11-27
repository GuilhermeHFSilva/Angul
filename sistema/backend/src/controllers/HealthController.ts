import { Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { DatabaseConnection } from '../config/DatabaseConnection';

@Controller()
export class HealthController {
  constructor(@Inject(DatabaseConnection) private readonly db: DatabaseConnection) {}

  @Get('health')
  public async health() {
    const status = await this.db.checkHealth();
    return {
      status: 'ok',
      service: 'tabela-vida-backend-nestjs',
      database: status,
      timestamp: new Date().toISOString(),
    };
  }

  @Post('database/seed')
  @HttpCode(200)
  public async seedDatabase() {
    const scriptPath = this.db.resolveScriptSqlPath();
    await this.db.executeSqlScript(scriptPath);
    const status = await this.db.checkHealth();
    return {
      ok: true,
      mensagem: 'Carga inicial restaurada com sucesso a partir de script.sql.',
      database: status,
      timestamp: new Date().toISOString(),
    };
  }
}
