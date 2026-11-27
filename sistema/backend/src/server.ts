import 'dotenv/config';
import { AppServer } from './AppServer';

const server = new AppServer(Number(process.env.PORT || 3000));

server.start().catch((err) => {
  console.error('[FATAL] Falha ao iniciar servidor NestJS:', err);
  process.exit(1);
});
