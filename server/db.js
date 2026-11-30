const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  ssl: config.db.ssl,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true,       // DECIMAL columns come back as numbers, not strings
  timezone: config.timezone,
  charset: 'utf8mb4',
});

// Every connection uses the same time zone, so "today" in a report means the same thing everywhere.
pool.pool.on('connection', (conn) => {
  conn.query(`SET time_zone = '${config.timezone}'`);
});

module.exports = pool;
