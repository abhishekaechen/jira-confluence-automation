const express = require('express');
const { createApiRouter } = require('./routes/api');
const { notFound, handleError } = require('./middleware/api');

function createApp(confirmationService) {
  const app = express();

  app.use('/api', createApiRouter(undefined, confirmationService));
  app.use(notFound);
  app.use(handleError);

  return app;
}

const app = createApp();

module.exports = app;
module.exports.createApp = createApp;
