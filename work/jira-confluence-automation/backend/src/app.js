const express = require('express');
const apiRoutes = require('./routes/api');
const { notFound, handleError } = require('./middleware/api');

const app = express();

app.use('/api', apiRoutes);
app.use(notFound);
app.use(handleError);

module.exports = app;
