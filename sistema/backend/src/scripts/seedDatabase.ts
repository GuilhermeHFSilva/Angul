import 'dotenv/config';
import { DatabaseConnection } from '../config/DatabaseConnection';

async function main(): Promise<void> {
  const db = DatabaseConnection.getInstance();
  await db.initialize();
  const scriptPath = db.resolveScriptSqlPath();
  await db.executeSqlScript(scriptPath);
  const health = await db.checkHealth();
  console.log('[Seed] Banco inicializado com sucesso:', health);
  await db.close();
}

main().catch((err) => {
  console.error('[Seed] Erro ao executar script.sql:', err);
  process.exit(1);
});
