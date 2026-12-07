// The app runtime, the first time: Electron, the free (MIT) runtime the game's window is made of, in its version
// (ELECTRON), from its official GitHub release, checked against the release's SHA-256 sums. electron.exe becomes
// GoofyTrack.exe (Electron.app becomes GoofyTrack.app on macOS), given the GoofyTrack icon and name (setup.js).
// The game itself is in this folder (game/, then build.js): nothing else is downloaded.
//
//   node sources/goofytrack_core.js                 the app, if missing (build.js runs this)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { MAC, GAME, EXE, RESOURCES, MOD_VERSION } = require('./config');

const ELECTRON = '39.1.1';                                         // the version the game is built and tested with
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const mb = n => (n / 1048576).toFixed(1) + ' Mo';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// a download, tried again when the server is busy (429) or the network fails
async function download(url, onProgress) {
  for (let attempt = 1; ; attempt++) {
    let retry;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'GoofyTrack-installer' } });
      if (res.ok) {
        if (!onProgress) return Buffer.from(await res.arrayBuffer());
        const total = Number(res.headers.get('content-length')) || 0, chunks = [];
        let got = 0;
        for await (const chunk of res.body) { chunks.push(chunk); got += chunk.length; onProgress(got, total); }
        return Buffer.concat(chunks);
      }
      if (res.status !== 429 && res.status < 500) throw Object.assign(new Error(`${url} : erreur ${res.status}`), { final: true });
      retry = (Number(res.headers.get('retry-after')) || 0) * 1000;
    } catch (e) {
      if (e.final) throw e;
      retry = 0;
    }
    if (attempt >= 8) throw new Error(`${url} : téléchargement impossible (serveur injoignable ?)`);
    await wait(Math.max(retry, 1000 * 2 ** Math.min(attempt, 5)));
  }
}

// ---------------------------------------------------------------- the app (Electron)
function electronZip() {
  const platform = MAC ? 'darwin' : 'win32';
  const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'ia32' && !MAC ? 'ia32' : 'x64';
  return `electron-v${ELECTRON}-${platform}-${arch}.zip`;
}

function unzip(zip, dir) {
  if (MAC) return execFileSync('ditto', ['-x', '-k', zip, dir]);
  // Windows 10 and later ship bsdtar, which reads zips (the tar of Git Bash, first in its PATH, does not)
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  if (fs.existsSync(tar)) return execFileSync(tar, ['-xf', zip, '-C', dir]);
  execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${dir.replace(/'/g, "''")}' -Force`]);
}

async function installElectron() {
  const name = electronZip(), base = `https://github.com/electron/electron/releases/download/v${ELECTRON}/`;
  console.log(`Téléchargement d'Electron ${ELECTRON} (${name}), le moteur de l'application…`);
  const sums = (await download(base + 'SHASUMS256.txt')).toString('utf8');
  const expected = new RegExp('^([0-9a-f]{64}) \\*?' + name.replace(/\./g, '\\.') + '$', 'm').exec(sums)?.[1];
  if (!expected) throw new Error(`${name} absent des sommes SHA-256 de la release d'Electron`);
  let shown = -1;
  const zip = await download(base + name, (got, total) => {
    const step = total ? Math.floor(got / total * 10) : -1;
    if (step > shown) { shown = step; console.log(`  ${mb(got)}${total ? ' / ' + mb(total) : ''}`); }
  });
  if (sha256(zip) !== expected) throw new Error(`${name} : le fichier téléchargé ne correspond pas à la release d'Electron`);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'goofytrack-electron-'));
  try {
    const zipFile = path.join(tmp, name), dir = path.join(tmp, 'app');
    fs.writeFileSync(zipFile, zip);
    fs.mkdirSync(dir);
    unzip(zipFile, dir);
    if (MAC) {
      // the whole app at once: ditto keeps the links and permissions of its frameworks
      execFileSync('ditto', [path.join(dir, 'Electron.app'), EXE]);
    } else {
      for (const entry of fs.readdirSync(dir)) {
        // Electron's licence must not replace the one of this repository
        const target = entry === 'electron.exe' ? EXE : path.join(GAME, entry === 'LICENSE' ? 'LICENSE.electron' : entry);
        fs.cpSync(path.join(dir, entry), target, { recursive: true, force: true });
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  // Electron's sample app: the game is resources/app (build.js)
  fs.rmSync(path.join(RESOURCES, 'default_app.asar'), { force: true });
  require('./setup').rebrand(MOD_VERSION);
  console.log(`Application installée : ${EXE}`);
}

async function main() {
  if (!fs.existsSync(EXE)) await installElectron();
}

main().catch(e => { console.error(`Échec : ${e.message}`); process.exitCode = 1; });
