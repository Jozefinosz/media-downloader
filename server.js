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

function sendProgress(percent, message){
  clients.forEach(c=>{
    c.write(`data: ${JSON.stringify({percent,message})}\n\n`);
  });
}

// Ukladanie do Downloads aktuálneho používateľa
const downloadDir = path.join(os.homedir(), 'Downloads');
if(!fs.existsSync(downloadDir)) fs.mkdirSync(downloadDir,{recursive:true});

function validateURL(url, network){
  try{
    const u = new URL(url);
    if(network==='youtube') return /^(www\.)?(youtube\.com|youtu\.be)$/.test(u.hostname);
    if(network==='facebook') return /^(www\.)?facebook\.com$/.test(u.hostname);
    if(network==='instagram') return /^(www\.)?instagram\.com$/.test(u.hostname);
    return false;
  }catch(e){return false;}
}

app.get('/', (req,res)=>{
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="sk">
<head>
<meta charset="utf-8">
<title>Media Downloader</title>
<style>
body {
  background-image: url('https://i0.wp.com/www.kridha.net/wp-content/uploads/2020/07/Light-Orange-Cream-Background-Abstract-1.png?fit=8006%2C4506&ssl=1');
  background-size: cover;
  background-repeat: repeat-y;
  background-position: center top;
  font-family: Arial, sans-serif;
  padding:20px; margin:0; min-height:100vh; display:flex; flex-direction:column; align-items:center;
}
h1{color:#333;margin-bottom:20px;}
#url{width:80%;padding:8px;border-radius:5px;border:1px solid #ccc;margin-bottom:10px;}
#network-buttons{margin-top:10px;display:flex;gap:15px;}
.network-btn{background-color:transparent;border:none;padding:0;cursor:pointer;}
.network-btn img{width:40px;height:40px;}
#download-btn{margin-top:10px;padding:8px 16px;border:none;border-radius:5px;background-color:#ff8000;color:#fff;font-weight:bold;cursor:pointer;}
#prog{width:80%;height:30px;margin-top:15px;border-radius:5px;overflow:hidden;background: rgba(255,255,255,0.5);position: relative;}
#prog::-webkit-progress-value{
  background: linear-gradient(270deg,#ff8000,#ffc04d,#ff8000);
  background-size: 600% 600%;
  animation: wave 2s linear infinite;
  border-radius:5px;
  transition: width 0.3s ease;
}
@keyframes wave{
  0%{background-position:0% 50%;}
  50%{background-position:100% 50%;}
  100%{background-position:0% 50%;}
}
#log{margin-top:10px;font-weight:bold;color:#333;}
#file-link{margin-top:10px;font-weight:bold;color:#0066cc;cursor:pointer;}
.footer-right{position:absolute;right:10px;bottom:5px;font-size:12px;font-weight:bold;color:#555;}
.footer-center{position:absolute;left:50%;bottom:5px;transform:translateX(-50%);font-size:12px;font-weight:bold;color:#555;}
.footer-left{position:absolute;left:10px;bottom:5px;font-size:12px;font-weight:bold;color:#555;}
</style>
</head>
<body>
<h1 id="main-title">Media Downloader</h1>
<input type="text" id="url" placeholder="Vlož URL">
<div id="network-buttons">
  <button class="network-btn" data-network="youtube" title="YouTube"><img src="https://upload.wikimedia.org/wikipedia/commons/e/ef/Youtube_logo.png"></button>
  <button class="network-btn" data-network="facebook" title="Facebook"><img src="https://upload.wikimedia.org/wikipedia/commons/c/cd/Facebook_logo_%28square%29.png"></button>
  <button class="network-btn" data-network="instagram" title="Instagram"><img src="https://upload.wikimedia.org/wikipedia/commons/a/a5/Instagram_icon.png"></button>
</div>
<button id="download-btn">Stiahnuť</button>
<progress id="prog" value="0" max="100"></progress>
<div id="log"></div>
<div id="file-link"></div>
<div class="footer-left">v1.0</div>
<div class="footer-right">Made by Jozef Števko</div>
<div class="footer-center">All rights reserved</div>

<script>
let selectedNetwork = 'youtube';
const logEl = document.getElementById('log');
const urlEl = document.getElementById('url');
const titleEl = document.getElementById('main-title');
const progEl = document.getElementById('prog');
const fileLinkEl = document.getElementById('file-link');

function log(msg){ logEl.textContent = msg; }

document.querySelectorAll('.network-btn').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    selectedNetwork = btn.dataset.network;
    titleEl.textContent = btn.title + ' Downloader';
  });
});

document.getElementById('download-btn').addEventListener('click', async ()=>{
  const url = urlEl.value.trim();
  fileLinkEl.textContent='';
  if(!validateURL(url, selectedNetwork)){
    log('Vložte odkaz do príslušnej kategórie');
    return;
  }
  log('Odosielanie požiadavky na server...');
  progEl.value = 0;

  const evtSource = new EventSource('/progress');
  evtSource.onmessage = e=>{
    const data = JSON.parse(e.data);
    progEl.value = data.percent;
    log(data.message);
  };

  try{
    const resp = await fetch('/download',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({url, network:selectedNetwork})
    });
    evtSource.close();
    if(!resp.ok){
      const t = await resp.text();
      log('Server error: '+resp.status+' — '+t);
      return;
    }
    const disposition = resp.headers.get('content-disposition')||'';
    let filename='download.bin';
    const m = /filename="(.+?)"/.exec(disposition);
    if(m) filename = m[1];
    const blob = await resp.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.textContent = filename;
    fileLinkEl.textContent = '';
    fileLinkEl.appendChild(a);
    log('Sťahovanie dokončené: '+filename);
  }catch(e){
    log('Chyba: '+e.message);
  }
});

function validateURL(url, network){
  try{
    const u = new URL(url);
    if(network==='youtube') return /^(www\.)?(youtube\.com|youtu\.be)$/.test(u.hostname);
    if(network==='facebook') return /^(www\.)?facebook\.com$/.test(u.hostname);
    if(network==='instagram') return /^(www\.)?instagram\.com$/.test(u.hostname);
    return false;
  }catch(e){return false;}
}
</script>
</body>
</html>`);
});

// Endpoint stiahnutia
app.post('/download',(req,res)=>{
  const {url, network} = req.body;
  if(!validateURL(url, network)) return res.status(400).send('Neplatný odkaz');

  const id = crypto.randomUUID();
  const outPath = path.join(downloadDir,id+'.%(ext)s');
  const args = ['-o', outPath, url];

  const proc = spawn('yt-dlp', args);
  let stderr='';
  proc.stderr.on('data', b=>stderr+=b.toString());
  proc.stdout.on('data', b=>{
    const line=b.toString();
    const m=line.match(/([0-9]{1,3}\.?[0-9]*)%/);
    if(m){
      const percent=parseFloat(m[1]);
      sendProgress(percent,'Sťahovanie... '+percent+'%');
    }
  });

  proc.on('close', code=>{
    if(code===0){
      sendProgress(100,'Dokončené');
      const files = fs.readdirSync(downloadDir).filter(f=>f.startsWith(id));
      if(files.length>0){
        res.download(path.join(downloadDir,files[0]));
      } else res.status(500).send('Súbor sa nenašiel');
    } else res.status(500).send('yt-dlp zlyhal: '+stderr);
  });
});

const PORT=3000;
app.listen(PORT,()=>console.log(`Server beží: http://localhost:${PORT}`));
