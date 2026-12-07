// Datenbank-Verbindung über PGHOST, PGUSER, PGPASSWORD, PGDATABASE (wie der Server)
'use strict';
const { Pool } = require('pg');
const pool = new Pool({ max: Number(process.env.PG_POOL_MAX || 4) });
pool.on('error', (e) => console.error('Datenbankverbindung unterbrochen:', e.message)); // nicht abstürzen
module.exports = pool;
