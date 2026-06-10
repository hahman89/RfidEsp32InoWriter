const express = require('express');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');

const app = express();
app.use(express.json());
app.use(express.static('public'));

const ARDUINO_CLI = 'C:\\Program Files\\Arduino CLI\\arduino-cli.exe';
const INO_PATH = path.join(__dirname, 'change_UID_ESP32_backup.ino', 'change_UID_ESP32_backup.ino.ino');
const SAVED_PATH = path.join(__dirname, 'saved_uids.json');
const FQBN = 'esp32:esp32:esp32';

// --- Saved UIDs ---

function loadSaved() {
  if (!fs.existsSync(SAVED_PATH)) return [];
  try { return JSON.parse(fs.readFileSync(SAVED_PATH, 'utf8')); } catch { return []; }
}

function saveSaved(data) {
  fs.writeFileSync(SAVED_PATH, JSON.stringify(data, null, 2));
}

app.get('/api/saved', (req, res) => res.json(loadSaved()));

app.post('/api/saved', (req, res) => {
  const { name, uid } = req.body;
  if (!name || !uid || !/^[0-9A-Fa-f]{8}$/.test(uid))
    return res.status(400).json({ error: 'Invalid name or UID' });
  const saved = loadSaved();
  saved.push({ id: Date.now(), name, uid: uid.toUpperCase() });
  saveSaved(saved);
  res.json(saved);
});

app.delete('/api/saved/:id', (req, res) => {
  const id = Number(req.params.id);
  const saved = loadSaved().filter(e => e.id !== id);
  saveSaved(saved);
  res.json(saved);
});

// --- List ports ---

app.get('/api/ports', (req, res) => {
  const proc = spawn(ARDUINO_CLI, ['board', 'list', '--format', 'json']);
  let out = '';
  proc.stdout.on('data', d => out += d);
  proc.on('close', () => {
    try {
      const json = JSON.parse(out);
      const ports = (json.detected_ports || []).map(p => ({
        port: p.port.address,
        label: `${p.port.address} — ${p.port.label || p.matching_boards?.[0]?.name || 'Unknown'}`,
      }));
      res.json(ports);
    } catch {
      res.json([]);
    }
  });
});

// --- Upload via SSE (compile + upload + serial monitor) ---

function uidToDefine(hex) {
  const bytes = hex.match(/.{2}/g).map(b => '0x' + b.toUpperCase());
  return `{${bytes.join(', ')}}`;
}

// Track active serial port so we can close it on demand
let activeSerial = null;

app.get('/api/stop-monitor', (req, res) => {
  if (activeSerial) {
    try { activeSerial.close(); } catch {}
    activeSerial = null;
  }
  res.json({ ok: true });
});

app.get('/api/upload', (req, res) => {
  const { uid, port } = req.query;
  if (!uid || !/^[0-9A-Fa-f]{8}$/.test(uid))
    return res.status(400).end('Invalid UID');
  if (!port)
    return res.status(400).end('No port specified');

  // Close any existing serial monitor
  if (activeSerial) {
    try { activeSerial.close(); } catch {}
    activeSerial = null;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const send = (type, msg) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ type, msg })}\n\n`);
      res.flush?.();
    }
  };

  // Patch the .ino
  try {
    let src = fs.readFileSync(INO_PATH, 'utf8');
    src = src.replace(/^#define NEW_UID \{[^}]*\}.*$/m, `#define NEW_UID ${uidToDefine(uid)} // ts:${Date.now()}`);
    fs.writeFileSync(INO_PATH, src);
    send('info', `UID set to ${uidToDefine(uid)}`);
  } catch (e) {
    send('error', 'Failed to patch .ino: ' + e.message);
    res.end();
    return;
  }

  // Compile
  send('info', 'Compiling...');
  const sketchDir = path.dirname(INO_PATH);
  const compile = spawn(ARDUINO_CLI, ['compile', '--fqbn', FQBN, '--verbose', sketchDir]);

  compile.stdout.on('data', d => send('log', d.toString()));
  compile.stderr.on('data', d => send('log', d.toString()));
  compile.on('close', code => {
    if (code !== 0) {
      send('error', 'Compilation failed.');
      res.end();
      return;
    }
    send('info', 'Compilation OK. Uploading...');

    const upload = spawn(ARDUINO_CLI, ['upload', '--fqbn', FQBN, '--port', port, sketchDir]);
    upload.stdout.on('data', d => send('log', d.toString()));
    upload.stderr.on('data', d => send('log', d.toString()));
    upload.on('close', ucode => {
      if (ucode !== 0) {
        send('error', 'Upload failed. If you saw "Connecting..." press the BOOT button and try again.');
        res.end();
        return;
      }

      send('info', 'Upload successful! Opening serial monitor...');

      // Give the board a moment to reboot before opening the port
      setTimeout(() => {
        try {
          const sp = new SerialPort({ path: port, baudRate: 115200 });
          activeSerial = sp;
          const parser = sp.pipe(new ReadlineParser({ delimiter: '\n' }));

          parser.on('data', line => send('serial', line));
          sp.on('error', err => send('error', 'Serial error: ' + err.message));
          sp.on('close', () => {
            if (!res.writableEnded) {
              send('info', 'Serial monitor closed.');
              res.end();
            }
          });

          send('monitor', 'Serial monitor open at 115200 baud. Tap your RFID card now.');
          // Keep SSE open — browser drives closure via /api/stop-monitor
        } catch (e) {
          send('error', 'Could not open serial port: ' + e.message);
          res.end();
        }
      }, 2000);
    });
  });

  req.on('close', () => {
    if (activeSerial) {
      try { activeSerial.close(); } catch {}
      activeSerial = null;
    }
  });
});

const PORT = 3000;
app.listen(PORT, () => console.log(`RFID Writer UI: http://localhost:${PORT}`));
