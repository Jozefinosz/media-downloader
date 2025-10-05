// server.js
const express = require('express');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const app = express();
app.use(express.json({ limit: '1mb' }));

let clients = [];

app.get('/progress', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  clients.push(res);
  req.on('close', () => {
    clients = clients.filter(c => c !== res);
  });
});

function sendProgress(percent, message) {
  clients.forEach(c => {
    c.write(`data: ${JSON.stringify({ percent, message })}\n\n`);
  });
}

const downloadDir = path.join(os.tmpdir(), 'downloads');
if (!fs.existsSync(downloadDir)) fs.mkdirSync(downloadDir, { recursive: true });

function validateURL(url, network) {
  try {
    const u = new URL(url);
    if (network === 'youtube') return /^(www\.)?(youtube\.com|youtu\.be)$/.test(u.hostname);
    if (network === 'facebook') return /^(www\.)?facebook\.com$/.test(u.hostname);
    if (network === 'instagram') return /^(www\.)?instagram\.com$/.test(u.hostname);
    return false;
  } catch (e) { return false; }
}

app.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.post('/download', (req, res) => {
  const { url, network } = req.body;
  if (!validateURL(url, network)) return res.status(400).send('Neplatný odkaz');

  const id = crypto.randomUUID();
  const outPath = path.join(downloadDir, id + '.%(ext)s');
  const args = ['-o', outPath, url];

  const proc = spawn('yt-dlp', args);
  let stderr = '';

  proc.stderr.on('data', b => stderr += b.toString());
  proc.stdout.on('data', b => {
    const line = b.toString();
    const m = line.match(/([0-9]{1,3}\.?[0-9]*)%/);
    if (m) {
      const percent = parseFloat(m[1]);
      sendProgress(percent, 'Sťahovanie... ' + percent + '%');
    }
  });

  proc.on('close', code => {
    if (code === 0) {
      sendProgress(100, 'Dokončené');
      const files = fs.readdirSync(downloadDir).filter(f => f.startsWith(id));
      if (files.length > 0) {
        res.download(path.join(downloadDir, files[0]));
      } else res.status(500).send('Súbor sa nenašiel');
    } else {
      res.status(500).send('yt-dlp zlyhal: ' + stderr);
    }
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Server beží na porte ${PORT}`));
