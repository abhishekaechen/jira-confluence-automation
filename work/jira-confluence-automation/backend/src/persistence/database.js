const { Pool } = require('pg');

function createDatabasePool(env = process.env) {
  for (const name of ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB']) {
    if (typeof env[name] !== 'string' || env[name].trim() === '') {
      throw new Error(`${name} must be set`);
    }
  }

  const host = env.POSTGRES_HOST === undefined ? '127.0.0.1' : env.POSTGRES_HOST;
  const port = env.POSTGRES_PORT === undefined ? '5432' : env.POSTGRES_PORT;
  if (typeof host !== 'string' || host.trim() === '') {
    throw new Error('POSTGRES_HOST must be nonempty');
  }
  if (typeof port !== 'string' || !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('POSTGRES_PORT must be a valid TCP port');
  }

  const pool = new Pool({
    host,
    port: Number(port),
    user: env.POSTGRES_USER,
    password: env.POSTGRES_PASSWORD,
    database: env.POSTGRES_DB
  });
  pool.on('error', () => {
    console.error('An idle PostgreSQL client encountered an error.');
  });
  return pool;
}

module.exports = { createDatabasePool };
