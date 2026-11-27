// Last-resort password reset, only possible on this computer:  bun factory/dashboard/reset-password.ts
// Removes the dashboard password (and logs everyone out). Open the dashboard and create a new password.
import fs from 'node:fs';
import { AUTH_FILE } from './auth';

if (fs.existsSync(AUTH_FILE)) {
  fs.renameSync(AUTH_FILE, `${AUTH_FILE}.old-${Date.now()}`);
  console.log('Password removed. Open the dashboard (http://localhost:4321) and create a new one.');
} else console.log('There is no dashboard password yet. Open the dashboard to create one.');
