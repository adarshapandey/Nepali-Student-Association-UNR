import {randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {makeHash} from '../server/auth.js';

const [username = 'nsa-admin', path] = process.argv.slice(2);
if (!/^[a-zA-Z0-9_.@-]{1,80}$/.test(username)) {
  console.error('Use a username with 1–80 letters, numbers, periods, underscores, @ signs, or hyphens.');
  process.exit(1);
}
const password = randomBytes(32).toString('base64url');
const values = [
  `ADMIN_USERNAME=${username}`,
  `ADMIN_PASSWORD_HASH=${await makeHash(password)}`,
  `SESSION_SECRET=${randomBytes(32).toString('base64url')}`,
].join('\n') + '\n';

if (path) await writeFile(path, values, {flag: 'wx', mode: 0o600});
else process.stdout.write(values);
console.log(`\nAdministrator password (store in the committee password manager): ${password}`);
