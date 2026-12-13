import { closeDb, initDatabase } from './db/database.js';
import { assertProductionDbConfig, closeAsyncDb } from './db/dbAdapter.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4000);
const dbMode = assertProductionDbConfig();
if (dbMode === 'sqlite') {
  initDatabase();
}
const app = createApp();

const server = app.listen(PORT, () => {
  console.log(`Careerly API server listening on http://localhost:${PORT} (db: ${dbMode})`);
});

function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down Careerly server...`);
  server.close(async () => {
    await closeAsyncDb();
    closeDb();
    process.exit(0);
  });
  setTimeout(() => {
    closeDb();
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason instanceof Error ? reason.name : 'UnknownRejection');
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err.name);
  shutdown('uncaughtException');
});
