import { spawn } from 'child_process';
import fs from 'fs';
import { createRequire } from 'module';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');
const nextCliPath = require.resolve('next/dist/bin/next', { paths: [frontendDir] });

/**
 * One dedicated frontend port per staff/employee role (starting at 3000)
 * so each role session stays isolated in its own origin localStorage.
 */
const ROLE_SLOTS = [
  { port: 3000, role: 'ADMIN', label: 'სისტემური ადმინისტრატორი', route: '/ops' },
  { port: 3001, role: 'HR', label: 'HR მენეჯერი', route: '/hr' },
  { port: 3002, role: 'ANALYST', label: 'ანალიტიკოსი', route: '/analyst' },
  { port: 3003, role: 'LEGAL', label: 'იურისტი', route: '/legal' },
  { port: 3004, role: 'OPERATOR', label: 'კრედიტ მენეჯერი', route: '/crm' },
  { port: 3005, role: 'FIELD_OFFICER', label: 'ვიზიტორი', route: '/field-officer' },
  { port: 3006, role: 'ACCOUNTANT', label: 'მთავარი ბუღალტერი', route: '/accountant' },
  { port: 3007, role: 'CONTENT_MANAGER', label: 'კონტენტ მენეჯერი', route: '/content-manager' },
];

function isPortInUse(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', (err) => {
      resolve(err.code === 'EADDRINUSE');
    });
    tester.once('listening', () => {
      tester.close(() => resolve(false));
    });
    tester.listen(port);
  });
}

function prefixStream(stream, prefix, target) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.trim()) {
        target.write(`${prefix} ${line}\n`);
      }
    }
  });
  stream.on('end', () => {
    if (buffer.trim()) {
      target.write(`${prefix} ${buffer}\n`);
    }
  });
}

const children = [];
let shuttingDown = false;

function shutdownAll(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[dev:roles] Stopping ${children.length} frontend dev server(s) (${signal})...`);
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(0), 300);
}

process.on('SIGINT', () => shutdownAll('SIGINT'));
process.on('SIGTERM', () => shutdownAll('SIGTERM'));

async function main() {
  console.log('\n=== Debitinfo Multi-Role Frontend Dev Launcher ===');
  for (const slot of ROLE_SLOTS) {
    console.log(
      `  http://localhost:${slot.port}${slot.route.padEnd(18)} | ${slot.role.padEnd(15)} | ${slot.label}`,
    );
  }
  console.log('==================================================\n');

  for (const slot of ROLE_SLOTS) {
    if (shuttingDown) break;

    const busy = await isPortInUse(slot.port);
    if (busy) {
      console.warn(
        `[${slot.port}:${slot.role}] Port ${slot.port} is already in use — keeping existing server on this port.`,
      );
      continue;
    }

    const tsConfigName = `.next-roles-tsconfig-${slot.port}.json`;
    const tsConfigPath = path.join(frontendDir, tsConfigName);
    if (!fs.existsSync(tsConfigPath)) {
      fs.writeFileSync(
        tsConfigPath,
        JSON.stringify({ extends: './tsconfig.json' }, null, 2),
        'utf8',
      );
    }

    const child = spawn(
      process.execPath,
      [nextCliPath, 'dev', '-p', String(slot.port)],
      {
        cwd: frontendDir,
        env: {
          ...process.env,
          NEXT_DIST_DIR: `.next-roles-${slot.port}`,
          NEXT_TSCONFIG_PATH: tsConfigName,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    children.push(child);
    const tag = `[${slot.port}:${slot.role}]`;
    prefixStream(child.stdout, tag, process.stdout);
    prefixStream(child.stderr, tag, process.stderr);

    child.on('exit', (code, sig) => {
      if (!shuttingDown) {
        console.log(`${tag} exited (code=${code}, signal=${sig})`);
      }
    });

    // Slight stagger avoids simultaneous startup lock contention on tsconfig/next.config
    await new Promise((r) => setTimeout(r, 350));
  }

  if (children.length === 0) {
    console.log('[dev:roles] All ports were already occupied. Nothing new spawned.');
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('[dev:roles] Fatal error:', err);
  shutdownAll('ERROR');
});
