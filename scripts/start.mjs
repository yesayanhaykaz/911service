import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('.next/standalone/.next', { recursive: true });
cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
process.env.HOSTNAME = process.env.BIND_HOST || '127.0.0.1';
await import('../.next/standalone/server.js');
