'use strict';

const { createMockConfluenceAdapter } = require('./adapters/mock-confluence-adapter');
const { createConfirmationService } = require('./operations/confirmation-service');
const { createOperationRecoveryService } = require('./operations/recovery-service');
const { createDatabasePool } = require('./persistence/database');
const { createOperationRepository } = require('./persistence/operation-repository');
const { createApp } = require('./app');
const { previewService } = require('./previews/preview-service');

async function startServer(env = process.env) {
  const pool = createDatabasePool(env);
  const operations = createOperationRepository(pool);
  const confluenceAdapter = createMockConfluenceAdapter();
  const recovery = createOperationRecoveryService({ operations, confluenceAdapter });
  const confirmationService = createConfirmationService({
    previews: previewService,
    operations,
    confluenceAdapter,
    recovery
  });

  try {
    await confirmationService.initialize();
    const port = env.PORT || 3000;
    const server = await new Promise((resolve, reject) => {
      const listeningServer = createApp(confirmationService).listen(port, '0.0.0.0', () => {
        resolve(listeningServer);
      });
      listeningServer.once('error', reject);
    });

    server.once('close', () => {
      pool.end().catch(() => {
        console.error('The operation database pool could not be closed cleanly.');
      });
    });
    console.log(`Backend listening on 0.0.0.0:${port}`);
    return server;
  } catch (error) {
    await pool.end();
    throw error;
  }
}

if (require.main === module) {
  startServer().catch(() => {
    console.error('Backend startup failed before accepting requests.');
    process.exitCode = 1;
  });
}

module.exports = { startServer };
