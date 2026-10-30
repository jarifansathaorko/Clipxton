#!/usr/bin/env node
/**
 * generate_ota_manifest.js
 * Generates dist/ota-manifest.json for Clipxton OTA update system.
 *
 * Usage:
 *   node tools/generate_ota_manifest.js [--min-version <ver>] [--from-version <ver>]
 *
 * Exits with code 1 if the portable EXE is missing or any critical error occurs.
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const crypto = require('crypto');

// ─── Paths ────────────────────────────────────────────────────────────────────
const rootDir  = path.resolve(__dirname, '..');
const distDir  = path.join(rootDir, 'dist');
const uiDir    = path.join(rootDir, 'src', 'App.UI');

// ─── CLI argument parsing ─────────────────────────────────────────────────────
const args = process.argv.slice(2);
let minVersion  = '1.0.0';
let fromVersion = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--min-version'  && args[i + 1]) { minVersion  = args[++i]; }
  if (args[i] === '--from-version' && args[i + 1]) { fromVersion = args[++i]; }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha512Base64(buf) {
  return crypto.createHash('sha512').update(buf).digest('base64');
}

function readFileSafe(filePath) {
  try { return fs.readFileSync(filePath); } catch { return null; }
}

function readTextSafe(filePath) {
  const buf = readFileSafe(filePath);
  return buf ? buf.toString('utf8').trim() : null;
}

// ─── Step 1: Read version from package.json ───────────────────────────────────
const pkgPath = path.join(uiDir, 'package.json');
let version;
try {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  version = pkg.version;
  if (!version) throw new Error('version field is empty');
} catch (err) {
  console.error(`[ERROR] Could not read version from ${pkgPath}: ${err.message}`);
  process.exit(1);
}
console.log(`[INFO]  App version: ${version}`);

// ─── Step 2: Verify portable EXE exists ───────────────────────────────────────
const exeFilename = `Clipxton-${version}-Portable.exe`;
const exePath     = path.join(distDir, exeFilename);

if (!fs.existsSync(exePath)) {
  console.error(`[ERROR] Portable EXE not found: ${exePath}`);
  console.error('        Build the application first (npm run dist or build-windows.ps1).');
  process.exit(1);
}

// ─── Step 3: Compute hashes of the EXE ────────────────────────────────────────
console.log(`[INFO]  Hashing ${exeFilename} …`);
const exeBuf     = fs.readFileSync(exePath);
const exeSha512  = sha512Base64(exeBuf);
const exeSha256  = sha256Hex(exeBuf);
const exeSize    = exeBuf.length;
console.log(`[INFO]  EXE size : ${(exeSize / 1024 / 1024).toFixed(2)} MB`);
console.log(`[INFO]  SHA-256  : ${exeSha256}`);
console.log(`[INFO]  SHA-512  : ${exeSha512.slice(0, 40)}…`);

// ─── Step 4: UI patch zip (optional) ─────────────────────────────────────────
const uiPatchFilename = `Clipxton-${version}-ui-patch.zip`;
const uiPatchPath     = path.join(distDir, uiPatchFilename);
let uiPatchInfo = null;

if (fs.existsSync(uiPatchPath)) {
  const buf      = fs.readFileSync(uiPatchPath);
  uiPatchInfo = {
    patchUrl        : uiPatchFilename,
    patchSha256     : sha256Hex(buf),
    patchSize       : buf.length,
    patchFromVersion: fromVersion || null,
  };
  console.log(`[INFO]  UI patch found: ${uiPatchFilename} (${buf.length} bytes)`);
} else {
  console.log(`[INFO]  No UI patch found at ${uiPatchPath} — patchUrl will be omitted.`);
}

// ─── Step 5: Worker zip (optional) ───────────────────────────────────────────
const workerFilename = `Clipxton-${version}-worker.zip`;
const workerPath     = path.join(distDir, workerFilename);
let workerInfo = null;

if (fs.existsSync(workerPath)) {
  const buf   = fs.readFileSync(workerPath);
  workerInfo = {
    packageUrl    : workerFilename,
    packageSha256 : sha256Hex(buf),
    packageSize   : buf.length,
  };
  console.log(`[INFO]  Worker zip found: ${workerFilename} (${buf.length} bytes)`);
} else {
  console.log(`[INFO]  No worker zip found at ${workerPath} — packageUrl will be omitted.`);
}

// ─── Step 6: FFmpeg version ───────────────────────────────────────────────────
const ffmpegVersionFile = path.join(distDir, 'ffmpeg-version.txt');
let ffmpegVersion = '7.1'; // sensible default
const ffmpegText = readTextSafe(ffmpegVersionFile);
if (ffmpegText) {
  // File may contain e.g. "ffmpeg version 7.1.1-essentials_build …" — extract the semver-ish part
  const match = ffmpegText.match(/(\d+\.\d+[\.\d]*)/);
  if (match) { ffmpegVersion = match[1]; }
  console.log(`[INFO]  FFmpeg version from file: ${ffmpegVersion}`);
} else {
  console.log(`[INFO]  ffmpeg-version.txt not found — using default: ${ffmpegVersion}`);
}

// ─── Step 7: Release notes ────────────────────────────────────────────────────
let releaseNotes = `Clipxton ${version} release.`;

const releaseNotesFile = path.join(distDir, 'release-notes.txt');
const changelogFile    = path.join(rootDir, 'CHANGELOG.md');

if (fs.existsSync(releaseNotesFile)) {
  releaseNotes = readTextSafe(releaseNotesFile) || releaseNotes;
  console.log(`[INFO]  Release notes read from dist/release-notes.txt`);
} else if (fs.existsSync(changelogFile)) {
  // Extract the first version section from CHANGELOG.md
  const cl = readTextSafe(changelogFile) || '';
  // Match from first ## heading to the next ## heading (or EOF)
  const m = cl.match(/^##\s.+?\n([\s\S]*?)(?=^##\s|\z)/m);
  if (m && m[1].trim()) {
    releaseNotes = m[1].trim();
    console.log(`[INFO]  Release notes extracted from CHANGELOG.md`);
  } else {
    console.log(`[INFO]  CHANGELOG.md found but no parseable section — using default notes.`);
  }
} else {
  console.log(`[INFO]  No release notes source found — using default.`);
}

// ─── Build manifest ───────────────────────────────────────────────────────────
const releaseDate = new Date().toISOString();

const uiComponent = {
  version  : version,
  sha256   : exeSha256,    // full-exe sha used as UI component integrity ref
  size     : exeSize,
};

if (uiPatchInfo) {
  uiComponent.patchUrl         = `https://github.com/jarifansathaorko/clipxton-releases/releases/download/v${version}/${uiPatchFilename}`;
  uiComponent.patchSha256      = uiPatchInfo.patchSha256;
  uiComponent.patchSize        = uiPatchInfo.patchSize;
  if (uiPatchInfo.patchFromVersion) {
    uiComponent.patchFromVersion = uiPatchInfo.patchFromVersion;
  }
}

const workerComponent = {
  version : version,
  sha256  : exeSha256,
  size    : exeSize,
};
if (workerInfo) {
  workerComponent.packageUrl    = workerInfo.packageUrl;
  workerComponent.packageSha256 = workerInfo.packageSha256;
  workerComponent.packageSize   = workerInfo.packageSize;
}

const manifest = {
  schemaVersion : '1',
  version       : version,
  channel       : 'stable',
  releaseDate   : releaseDate,
  minVersion    : minVersion,
  releaseNotes  : releaseNotes,
  components    : {
    ui     : uiComponent,
    worker : workerComponent,
    ffmpeg : {
      version : ffmpegVersion,
      sha256  : '0000000000000000000000000000000000000000000000000000000000000000',
      size    : 0,
    },
  },
  fullExe       : {
    url    : `https://github.com/jarifansathaorko/clipxton-releases/releases/download/v${version}/${exeFilename}`,
    sha512 : exeSha512,
    sha256 : exeSha256,
    size   : exeSize,
  },
  compatibility : {
    minWindowsVersion : '10',
    arch              : 'x64',
  },
};

// ─── Step 8: Validate JSON (round-trip) ──────────────────────────────────────
let jsonOutput;
try {
  jsonOutput = JSON.stringify(manifest, null, 2);
  JSON.parse(jsonOutput); // validate
} catch (err) {
  console.error(`[ERROR] JSON validation failed: ${err.message}`);
  process.exit(1);
}

// ─── Step 9: Write output ────────────────────────────────────────────────────
const outputPath = path.join(distDir, 'ota-manifest.json');

// Ensure dist dir exists
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

fs.writeFileSync(outputPath, jsonOutput, 'utf8');

// ─── Summary ─────────────────────────────────────────────────────────────────
console.log('');
console.log('╔══════════════════════════════════════════════════════════╗');
console.log('║              OTA Manifest Generated Successfully          ║');
console.log('╚══════════════════════════════════════════════════════════╝');
console.log(`  Output   : ${outputPath}`);
console.log(`  Version  : ${version}`);
console.log(`  Channel  : stable`);
console.log(`  minVer   : ${minVersion}`);
console.log(`  EXE size : ${(exeSize / 1024 / 1024).toFixed(2)} MB`);
console.log(`  UI patch : ${uiPatchInfo ? uiPatchFilename : 'not included'}`);
console.log(`  Worker   : ${workerInfo ? workerFilename : 'not included'}`);
console.log(`  FFmpeg   : ${ffmpegVersion}`);
console.log('');
