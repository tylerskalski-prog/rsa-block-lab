/* Loads every core file in browser order so Node tests see the same globalThis.RBL the page does.
 * Missing files are skipped, so a suite can run while other modules are still being written. */
'use strict';
const path = require('path');
const fs = require('fs');

const ORDER = ['bigmath', 'sha256', 'primes', 'machine', 'rsa', 'oaep', 'text', 'quiz'];
const loaded = [];
for (const name of ORDER) {
  const file = path.join(__dirname, '..', 'js', 'core', name + '.js');
  if (fs.existsSync(file)) { require(file); loaded.push(name); }
}
module.exports = globalThis.RBL;
module.exports.__loaded = loaded;
