#!/usr/bin/env node
/**
 * create_ui_patch.js
 * Creates a lightweight UI-only patch zip for Clipxton OTA updates.
 *
 * The zip contains only the hot-updatable UI assets:
 *   renderer.js, styles.css, index.html
 *
 * Implementation: uses PowerShell Compress-Archive (always available on
 * Windows) so no npm dependencies are required.
 *
 * Usage:
 *   node tools/create_ui_patch.js
 */

'use strict';

const fs         = require('fs');
const path       = require('path');
const crypto     = require('crypto');
const { execSync } = require('child_process');
const os         = require('os');

// ─── Paths ────────────────────────────────────────────────────────────────────
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const uiDir   = path.join(rootDir, 'src', 'App.UI');

// ─── Version ─────────────────────────────────────────────────────────────────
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

// ─── Source files ─────────────────────────────────────────────────────────────
const UI_FILES = [
  'renderer.js',
  'styles.css',
  'index.html',
  'timelineEngine.js',
  'package.json',
];

const missingFiles = UI_FILES.filter(f => !fs.existsSync(path.join(uiDir, f)));
if (missingFiles.length > 0) {
  console.error(`[ERROR] Missing UI source files: ${missingFiles.join(', ')}`);
  console.error(`        Expected them in: ${uiDir}`);
  process.exit(1);
}
console.log(`[INFO]  All UI source files found: ${UI_FILES.join(', ')}`);

// ─── Output paths ─────────────────────────────────────────────────────────────
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

const zipFilename = `Clipxton-${version}-ui-patch.zip`;
const zipPath     = path.join(distDir, zipFilename);

// Remove stale zip if present
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
  console.log(`[INFO]  Removed stale ${zipFilename}`);
}

// ─── Stage files to a temp directory ─────────────────────────────────────────
// We stage the files so that the zip retains the correct relative path structure
// (matching where the updater should place them relative to the app root).
const stageDir = path.join(os.tmpdir(), `clipxton-ui-patch-${Date.now()}`);
fs.mkdirSync(stageDir, { recursive: true });

for (const relFile of UI_FILES) {
  const src  = path.join(uiDir, relFile);
  const dest = path.join(stageDir, relFile);
  fs.copyFileSync(src, dest);
  const size = fs.statSync(dest).size;
  console.log(`[INFO]  Staged ${relFile} (${size} bytes)`);
}

// ─── Create zip using PowerShell Compress-Archive ─────────────────────────────
console.log(`[INFO]  Creating ${zipFilename} via PowerShell Compress-Archive …`);

// Escape paths for PowerShell
const escapePsPath = p => p.replace(/'/g, "''");
const psStageDir  = escapePsPath(stageDir);
const psZipPath   = escapePsPath(zipPath);

const psCmd = [
  `$items = Get-ChildItem -Path '${psStageDir}' -File`,
  `Compress-Archive -Path $items.FullName -DestinationPath '${psZipPath}' -CompressionLevel Optimal -Force`,
].join('; ');

try {
  execSync(`powershell -NoProfile -NonInteractive -Command "${psCmd}"`, {
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 60000,
  });
} catch (err) {
  console.error(`[ERROR] PowerShell Compress-Archive failed:`);
  console.error(err.stderr ? err.stderr.toString() : err.message);
  // Clean up staging dir
  try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}
  process.exit(1);
}

// ─── Clean up staging directory ───────────────────────────────────────────────
try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}

// ─── Validate output ─────────────────────────────────────────────────────────
if (!fs.existsSync(zipPath)) {
  console.error(`[ERROR] Zip file was not created: ${zipPath}`);
  process.exit(1);
}

const zipBuf  = fs.readFileSync(zipPath);
const zipSize = zipBuf.length;

if (zipSize === 0) {
  console.error(`[ERROR] Created zip file has zero size: ${zipPath}`);
  process.exit(1);
}

const zipSha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');

// ─── Summary ─────────────────────────────────────────────────────────────────
console.log('');
console.log('╔══════════════════════════════════════════════════════════╗');
console.log('║              UI Patch Zip Created Successfully            ║');
console.log('╚══════════════════════════════════════════════════════════╝');
console.log(`  Output  : ${zipPath}`);
console.log(`  Files   : ${UI_FILES.join(', ')}`);
console.log(`  Size    : ${zipSize} bytes (${(zipSize / 1024).toFixed(2)} KB)`);
console.log(`  SHA-256 : ${zipSha256}`);
console.log('');
