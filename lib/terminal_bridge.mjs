import { spawn } from 'node:child_process';
import { stdin, stdout } from 'node:process';

const [, , cols, rows, ...command] = process.argv;
void cols;
void rows;
if (!command.length) process.exit(2);

const child = spawn(command[0], command.slice(1), {
  stdio: ['pipe', 'pipe', 'pipe'],
  windowsHide: true,
  env: process.env,
});

child.stdout.on('data', chunk => stdout.write(chunk));
// Pipe-based terminals do not provide a PTY stream. Merge stderr into the
// terminal stream so PowerShell/Docker diagnostics remain visible to learners.
child.stderr.on('data', chunk => stdout.write(chunk));
child.on('error', error => stdout.write(`${error.message}\r\n`));
child.on('close', code => { process.exitCode = typeof code === 'number' ? code : 1; });

let pending = '';
stdin.setEncoding('utf8');
stdin.on('data', chunk => {
  pending += chunk;
  while (pending.includes('\n')) {
    const index = pending.indexOf('\n');
    const line = pending.slice(0, index);
    pending = pending.slice(index + 1);
    try {
      const message = JSON.parse(line);
      if (message.type === 'input' && typeof message.data === 'string') {
        child.stdin.write(Buffer.from(message.data, 'base64'));
      }
      // Pipe-based terminals cannot resize a native console. The frontend still
      // sends resize events so the same protocol works with the Unix PTY bridge.
    } catch {
      // Ignore malformed control lines; the server validates the WebSocket input.
    }
  }
});

function stop() {
  if (!child.killed) child.kill();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.on('exit', stop);
