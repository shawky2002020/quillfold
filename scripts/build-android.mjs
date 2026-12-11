import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const windows = process.platform === 'win32';
const cwd = fileURLToPath(new URL('../android/', import.meta.url));
const executable = windows ? process.env.ComSpec || 'cmd.exe' : 'bash';
const command = windows ? ['/d', '/c', 'gradlew.bat', 'assembleDebug'] : ['gradlew', 'assembleDebug'];
const result = spawnSync(executable, command, { cwd, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
