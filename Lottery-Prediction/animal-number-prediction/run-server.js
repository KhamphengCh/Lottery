#!/usr/bin/env node

const { spawn } = require('child_process');
const path = require('path');

const projectDir = process.cwd();

function startServer() {
  console.log('Starting Next.js server...');
  const server = spawn('npm', ['run', 'start'], {
    cwd: projectDir,
    stdio: 'inherit',
    shell: true
  });

  server.on('close', (code) => {
    console.log(`Server exited with code ${code}, restarting in 5 seconds...`);
    setTimeout(startServer, 5000);
  });

  server.on('error', (err) => {
    console.error('Failed to start server:', err);
    setTimeout(startServer, 5000);
  });
}

startServer();
