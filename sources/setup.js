// The app's GoofyTrack identity: its icon, name and version (rebrand), and on macOS its signature (seal). Changing an
// app breaks its signature, which macOS checks before opening it: seal() signs it again, for this Mac only, after
// every build. Used by goofytrack_core.js (first install) and build.js.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { MAC, EXE, RESOURCES, MOD_NAME } = require('./config');

const ICON = path.join(__dirname, 'images', MAC ? 'goofytrack_icon.icns' : 'goofytrack_icon.ico');

// macOS: the app's Info.plist, read and written with plutil (part of macOS)
const PLIST = path.join(EXE, 'Contents', 'Info.plist');
const plistRead = key => { try { return execFileSync('plutil', ['-extract', key, 'raw', '-o', '-', PLIST], { encoding: 'utf8' }).trim() || null; } catch { return null; } };
const plistWrite = (key, value) => execFileSync('plutil', ['-replace', key, '-string', value, PLIST]);

// The game's icon, name and version (Explorer or Finder, shortcuts, Task Manager). Fails on Windows while the game is running.
function rebrand(version) {
  if (MAC) {
    plistWrite('CFBundleName', MOD_NAME);
    plistWrite('CFBundleDisplayName', MOD_NAME);
    plistWrite('CFBundleShortVersionString', version);
    plistWrite('CFBundleVersion', version);
    const icon = plistRead('CFBundleIconFile') || 'electron.icns';
    fs.copyFileSync(ICON, path.join(RESOURCES, icon.endsWith('.icns') ? icon : icon + '.icns'));
    return;
  }
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'tools', 'rebrand_exe.ps1'),
    EXE, ICON, MOD_NAME, version], { stdio: 'inherit' });
}

// The version written in the game's properties ("2.12.0.0" on Windows, "2.12" on macOS), or null
function exeVersion() {
  if (MAC) return plistRead('CFBundleShortVersionString');
  try {
    return execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${EXE.replace(/'/g, "''")}').VersionInfo.FileVersion`], { encoding: 'utf8' }).trim() || null;
  } catch { return null; }
}
const fullVersion = version => MAC ? version : [...version.split('.'), 0, 0, 0].slice(0, 4).map(n => parseInt(n, 10) || 0).join('.');

// macOS: sign the app again, for this Mac only (any change inside it breaks its signature, and an Apple Silicon Mac
// does not run unsigned code), and drop the "downloaded from the Internet" mark that would make Gatekeeper refuse it
function seal() {
  if (!MAC) return;
  try { execFileSync('xattr', ['-cr', EXE]); } catch { /* nothing to clear */ }
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', EXE], { stdio: 'inherit' });
}

module.exports = { rebrand, exeVersion, fullVersion, seal };
