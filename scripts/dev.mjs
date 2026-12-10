#!/usr/bin/env node
/**
 * Development runner: starts the API (Node, native TypeScript) and the Vite
 * dev server together, forwarding output and shutting both down together.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(import.meta.dirname, '..');
const isWindows = process.platform === 'win32';
const npm = isWindows ? process.env.ComSpec || 'cmd.exe' : 'npm';
const npmArgs = (args) => (isWindows ? ['/c', 'npm', ...args] : args);

const children = [];

function start(name, command, args, cwd = root) {
  // shell:true breaks paths containing spaces on Windows ("C:\Program Files\..."),
  // so npm is launched through cmd.exe explicitly instead.
  const child = spawn(command, args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' },
    shell: false,
  });
  children.push(child);
  const prefix = `[${name}]`;
  const forward = (stream, target) => {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) target.write(`${prefix} ${line}\n`);
    });
  };
  forward(child.stdout, process.stdout);
  forward(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${prefix} exited with code ${code}`);
    shutdown();
  });
  return child;
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      try {
        if (isWindows) {
          spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
        } else {
          child.kill('SIGTERM');
        }
      } catch {
        /* best effort */
      }
    }
  }
  setTimeout(() => process.exit(0), 500);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log('Starting OPENCALL API on :8787 and web dev server on :5173…');
start('api', process.execPath, ['--watch', 'server/src/index.ts']);
start('web', npm, npmArgs(['run', 'dev', '-w', 'web']));
