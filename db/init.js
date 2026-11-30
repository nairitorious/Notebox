// Initializes tables and demo data only if the database has no `users` table yet.
// Safe to run as a pre-deploy command on hosted environments.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../server/config');
const { seed } = require('./seed');

async function main() {
  const { host, port, user, password, database, ssl } = config.db;
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    ssl,
    multipleStatements: true,
    timezone: config.timezone,
  });
  try {
    await conn.query(`SET time_zone = '${config.timezone}'`);
    const [tables] = await conn.query("SHOW TABLES LIKE 'users'");
    if (tables.length) {
      console.log('Database already initialized; skipping schema and seed.');
      return;
    }
    console.log('Empty database detected: creating tables ...');
    await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    console.log('Loading demo data ...');
    await seed(conn);
    console.log('Database initialization complete.');
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error('Database init failed:', e.message);
  process.exit(1);
});
