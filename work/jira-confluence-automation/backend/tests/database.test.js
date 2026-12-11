const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createDatabasePool } = require('../src/persistence/database');

const settings = {
  POSTGRES_USER: 'synthetic-user',
  POSTGRES_PASSWORD: 'synthetic-password',
  POSTGRES_DB: 'synthetic-db'
};

test('database pool requires valid explicit settings', async () => {
  for (const name of ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB']) {
    assert.throws(() => createDatabasePool({ ...settings, [name]: '' }), new RegExp(name));
  }
  for (const port of ['', '0', '65536', '1.5', 'not-a-port']) {
    assert.throws(() => createDatabasePool({ ...settings, POSTGRES_PORT: port }), /POSTGRES_PORT/);
  }
  assert.throws(() => createDatabasePool({ ...settings, POSTGRES_HOST: '' }), /POSTGRES_HOST/);

  const pool = createDatabasePool(settings);
  assert.equal(pool.options.host, '127.0.0.1');
  assert.equal(pool.options.port, 5432);
  await pool.end();
});
