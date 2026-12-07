// Legt den ersten Benutzer mit dem Recht „Benutzer und Rechte verwalten“ an (Rolle Geschäftsführung).
// Aufruf:  node erster-admin.js <benutzername> "<Name>"
// Das Einmal-Passwort wird nur hier angezeigt und muss beim ersten Anmelden geändert werden.
// Für Test und Pilot:  node erster-admin.js --demo   (legt die 6 Demo-Personen mit Passwort demo2026 an)
'use strict';
const crypto = require('node:crypto');
const { pool, pwHash } = require('./server.js');
(async () => {
  const [a, b] = process.argv.slice(2);
  if (a === '--demo') {
    const demo = [['gf1', 'Geschäftsführung 1', 'gf'], ['gf2', 'Geschäftsführung 2', 'gf'], ['badleitung', 'Badleitung', 'bad'], ['stellvertretung', 'Stellv. Badleitung', 'bad'], ['technik', 'Technikchef', 'tech'], ['buchhaltung', 'Buchhaltung', 'buha']];
    for (const [login, name, rolle] of demo) await pool.query('INSERT INTO benutzer (login, name, rolle, passwort_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (login) DO NOTHING', [login, name, rolle, await pwHash('demo2026')]);
    console.log('Demo-Personen angelegt (Passwort demo2026). Nur für Test und Pilot verwenden!');
  } else {
    if (!a || !b) { console.log('Aufruf: node erster-admin.js <benutzername> "<Name>"'); process.exit(1); }
    const pw = crypto.randomBytes(9).toString('base64url') + '7a';
    await pool.query('INSERT INTO benutzer (login, name, rolle, passwort_hash, muss_aendern) VALUES ($1, $2, $3, $4, true)', [a.toLowerCase(), b, 'gf', await pwHash(pw)]);
    console.log(`Benutzer „${a.toLowerCase()}“ angelegt. Einmal-Passwort: ${pw}\nBitte sicher weitergeben. Beim ersten Anmelden muss ein eigenes Passwort gewählt werden.`);
  }
  await pool.query("INSERT INTO protokoll (art, text) VALUES ('Rechte', $1)", [a === '--demo' ? 'Demo-Personen angelegt' : `Erster Admin „${a}“ angelegt`]);
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
