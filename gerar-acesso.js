'use strict';

// Execute uma vez em ambiente privado: npm run setup
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, '.env');

if (fs.existsSync(file)) {
  console.error('Arquivo .env existente. Não substituído.');
  process.exit(1);
}

const user = 'ubs.tb';
const password = crypto.randomBytes(24).toString('base64url');
const sessionSecret = crypto.randomBytes(48).toString('hex');

const content = [
  'NODE_ENV=development',
  'HOST=127.0.0.1',
  'PORT=3000',
  `TB_ADMIN_USER=${user}`,
  `TB_ADMIN_PASSWORD=${password}`,
  `TB_SESSION_SECRET=${sessionSecret}`,
  ''
].join('\n');

fs.writeFileSync(file, content, { mode: 0o600 });

console.log('Credenciais locais criadas. Guarde em um gerenciador de senhas:');
console.log('Usuário: ' + user);
console.log('Senha: ' + password);
console.log('Arquivo .env privado criado e ignorado pelo Git.');
