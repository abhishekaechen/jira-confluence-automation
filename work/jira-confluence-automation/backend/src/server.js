const app = require('./app');

const port = process.env.PORT || 3000;

app.listen(port, '0.0.0.0', () => {
  console.log(`Backend listening on 0.0.0.0:${port}`);
});
