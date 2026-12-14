import { buildApp } from './app.js';
import { config } from './config.js';
import { closeDb } from './db/index.js';

async function main(): Promise<void> {
  const app = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down Contextia API...');
    await app.close();
    await closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({ port: config.PORT, host: config.HOST });
    app.log.info(`Contextia API listening on http://${config.HOST}:${config.PORT}`);
  } catch (err) {
    app.log.error(err, 'Failed to start Contextia API');
    await closeDb();
    process.exit(1);
  }
}

void main();
