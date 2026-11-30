// Creates the database (if you give an admin login), builds the tables and loads the demo data.
//   npm run db:setup
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../server/config');
const { seed } = require('./seed');

async function main() {
  const { host, port, user, password, database, ssl, adminUser, adminPassword } = config.db;

  if (adminUser) {
    console.log(`Creating database "${database}" and user "${user}" as ${adminUser} ...`);
    const admin = await mysql.createConnection({ host, port, user: adminUser, password: adminPassword, ssl });
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4`);
    for (const h of ['localhost', '127.0.0.1', '%']) {
      await admin.query(`CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?`, [user, h, password]);
      await admin.query(`GRANT ALL ON \`${database}\`.* TO ?@?`, [user, h]);
    }
    await admin.query('FLUSH PRIVILEGES');
    await admin.end();
  }

  const conn = await mysql.createConnection({ host, port, user, password, database, ssl, multipleStatements: true, timezone: config.timezone });
  await conn.query(`SET time_zone = '${config.timezone}'`);
  console.log('Creating tables ...');
  await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  console.log('Loading demo data ...');
  await seed(conn);
  await conn.end();
  console.log('\nDone. Start the app with: npm start');
  console.log('  Admin:    admin@oms.com / Admin@123');
  console.log('  Customer: demo@oms.com  / Demo@1234');
}

main().catch((e) => {
  console.error('\nSetup failed:', e.message);
  if (e.code === 'ECONNREFUSED') console.error('Is MySQL running on', config.db.host + ':' + config.db.port, '?');
  if (e.code === 'ER_ACCESS_DENIED_ERROR') console.error('Check DB_USER / DB_PASSWORD (or DB_ADMIN_USER / DB_ADMIN_PASSWORD) in .env.');
  process.exit(1);
});
