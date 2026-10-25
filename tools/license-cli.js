#!/usr/bin/env node
/**
 * Clipxton Developer-Only Licensing CLI
 * 
 * Used ONLY by developers and release engineers to:
 * 1. Generate Ed25519 cryptographic keypairs.
 * 2. Issue cryptographically signed offline licenses for customers.
 * 3. Verify and inspect signed licenses.
 * 
 * SECURITY NOTICE:
 * This script and the resulting private key (ed25519_private.pem) must NEVER
 * be bundled in client application releases or committed to version control.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Canonical JSON serializer to guarantee deterministic binary representation
function canonicalizeJson(obj) {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(item => canonicalizeJson(item)).join(',') + ']';
  }
  const sortedKeys = Object.keys(obj).sort();
  return '{' + sortedKeys.map(key => `${JSON.stringify(key)}:${canonicalizeJson(obj[key])}`).join(',') + '}';
}

const DEFAULT_FEATURES = [
  'cloud_ai',
  'batch_export',
  'export_4k',
  'all_subtitles',
  'pro_audio',
  'unlimited_projects'
];

function printHelp() {
  console.log(`
Clipxton Offline Licensing Tool (Developer Only)

Usage:
  node tools/license-cli.js generate-keys [--out-dir <dir>]
  node tools/license-cli.js issue [options]
  node tools/license-cli.js verify <license-file> [--public-key <path>]
  node tools/license-cli.js inspect <license-file>

Commands:
  generate-keys    Generates an Ed25519 keypair (ed25519_private.pem & ed25519_public.pem).
  issue            Issues and signs a customer license file.
  verify           Verifies a signed license against the public key.
  inspect          Inspects and displays the payload of a license file.

Options for 'issue':
  --key, -k        Path to ed25519_private.pem (required)
  --name, -n       Licensee name (default: "Clipxton Customer")
  --email, -e      Licensee email (default: "customer@clipxton.app")
  --plan, -p       License plan: 'pro', 'studio', 'trial', 'creator' (default: "pro")
  --type, -t       'perpetual' or 'trial' (default: "perpetual")
  --days, -d       Validity duration in days (sets expiresAt). Required if type is trial.
  --features, -f   Comma-separated list of features.
  --id             Custom license ID (default: auto-generated UUID)
  --out, -o        Output file path (default: stdout / out.clipx-license)
  --order-ref      Order reference or invoice ID (optional)
`);
}

function parseArgs(args) {
  const result = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
        result[key] = args[++i];
      } else {
        result[key] = true;
      }
    } else if (arg.startsWith('-')) {
      const key = arg.slice(1);
      if (i + 1 < args.length && !args[i + 1].startsWith('-')) {
        result[key] = args[++i];
      } else {
        result[key] = true;
      }
    } else {
      result._.push(arg);
    }
  }
  return result;
}

function commandGenerateKeys(opts) {
  const outDir = opts['out-dir'] || opts.o || path.resolve(process.cwd(), 'keys');
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });

  const privPath = path.join(outDir, 'ed25519_private.pem');
  const pubPath = path.join(outDir, 'ed25519_public.pem');

  fs.writeFileSync(privPath, privateKey, { mode: 0o600 });
  fs.writeFileSync(pubPath, publicKey, { mode: 0o644 });

  console.log(`\n======================================================`);
  console.log(`[SUCCESS] Generated Ed25519 keypair in: ${outDir}`);
  console.log(`  Private Key: ${privPath}`);
  console.log(`  Public Key:  ${pubPath}`);
  console.log(`======================================================`);
  console.log(`CRITICAL SECURITY WARNING:`);
  console.log(`* Keep '${privPath}' strictly confidential.`);
  console.log(`* NEVER commit the private key to GitHub or bundle it with the app.`);
  console.log(`* Embed ONLY the public key ('${pubPath}') in the client application.`);
  console.log(`\nPublic Key PEM for embedding:\n`);
  console.log(publicKey.trim());
  console.log(`\n======================================================\n`);
}

function commandIssue(opts) {
  const keyPath = opts.key || opts.k || path.resolve(process.cwd(), 'keys', 'ed25519_private.pem');
  if (!fs.existsSync(keyPath)) {
    console.error(`[ERROR] Private key not found at: ${keyPath}`);
    console.error(`Run 'node tools/license-cli.js generate-keys' first or pass --key <path>`);
    process.exit(1);
  }

  const privateKeyPem = fs.readFileSync(keyPath, 'utf8');
  const privateKey = crypto.createPrivateKey(privateKeyPem);

  const plan = (opts.plan || opts.p || 'pro').toLowerCase();
  let type = (opts.type || opts.t || (plan === 'trial' ? 'trial' : 'perpetual')).toLowerCase();
  const days = opts.days || opts.d ? parseInt(opts.days || opts.d, 10) : (type === 'trial' ? 14 : null);

  const now = new Date();
  let expiresAt = null;
  if (days && days > 0) {
    const exp = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    expiresAt = exp.toISOString();
    if (type !== 'trial') {
      type = 'subscription';
    }
  }

  let features = DEFAULT_FEATURES;
  if (opts.features || opts.f) {
    const raw = String(opts.features || opts.f);
    features = raw.split(',').map(s => s.trim()).filter(Boolean);
  }

  const payload = {
    version: 1,
    productId: 'clipxton',
    licenseId: opts.id || `clx-${crypto.randomUUID()}`,
    licensee: {
      name: opts.name || opts.n || 'Clipxton Customer',
      email: opts.email || opts.e || 'customer@clipxton.app'
    },
    plan: plan,
    type: type,
    issuedAt: now.toISOString(),
    expiresAt: expiresAt,
    features: features,
    metadata: {
      orderReference: opts['order-ref'] || null,
      issuer: 'Clipxton Licensing Authority'
    }
  };

  const canonical = canonicalizeJson(payload);
  const signature = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey);
  const signatureBase64 = signature.toString('base64');

  const licenseFileObject = {
    payload: payload,
    signature: signatureBase64
  };

  const formattedOutput = JSON.stringify(licenseFileObject, null, 2);
  const outPath = opts.out || opts.o;

  if (outPath) {
    fs.writeFileSync(path.resolve(outPath), formattedOutput, 'utf8');
    console.log(`[SUCCESS] Signed license written to: ${outPath}`);
    console.log(`  License ID: ${payload.licenseId}`);
    console.log(`  Plan:       ${payload.plan.toUpperCase()} (${payload.type})`);
    console.log(`  Licensee:   ${payload.licensee.name} <${payload.licensee.email}>`);
    console.log(`  Issued:     ${payload.issuedAt}`);
    console.log(`  Expires:    ${payload.expiresAt || 'Never (Perpetual)'}`);
    console.log(`  Features:   ${payload.features.join(', ')}`);
  } else {
    console.log(formattedOutput);
  }
}

function commandVerify(targetFile, opts) {
  if (!targetFile) {
    console.error(`[ERROR] Missing license file path. Usage: node tools/license-cli.js verify <file>`);
    process.exit(1);
  }
  const fullPath = path.resolve(targetFile);
  if (!fs.existsSync(fullPath)) {
    console.error(`[ERROR] File not found: ${fullPath}`);
    process.exit(1);
  }

  const pubKeyPath = opts['public-key'] || path.resolve(process.cwd(), 'keys', 'ed25519_public.pem');
  if (!fs.existsSync(pubKeyPath)) {
    console.error(`[ERROR] Public key not found at: ${pubKeyPath}`);
    process.exit(1);
  }

  const publicKeyPem = fs.readFileSync(pubKeyPath, 'utf8');
  const rawContent = fs.readFileSync(fullPath, 'utf8');
  let licenseData;
  try {
    licenseData = JSON.parse(rawContent);
  } catch (err) {
    console.error(`[FAIL] Malformed JSON: ${err.message}`);
    process.exit(1);
  }

  if (!licenseData.payload || !licenseData.signature) {
    console.error(`[FAIL] Invalid license envelope: Missing 'payload' or 'signature'`);
    process.exit(1);
  }

  const canonical = canonicalizeJson(licenseData.payload);
  const signatureBuffer = Buffer.from(licenseData.signature, 'base64');
  const publicKey = crypto.createPublicKey(publicKeyPem);

  const isValidSig = crypto.verify(null, Buffer.from(canonical, 'utf8'), publicKey, signatureBuffer);
  if (!isValidSig) {
    console.error(`[FAIL] INVALID SIGNATURE! Payload has been tampered with or key does not match.`);
    process.exit(1);
  }

  console.log(`[SUCCESS] Cryptographic signature is VALID (Ed25519).`);
  console.log(`  Product ID: ${licenseData.payload.productId}`);
  console.log(`  License ID: ${licenseData.payload.licenseId}`);
  console.log(`  Plan:       ${licenseData.payload.plan}`);
  console.log(`  Licensee:   ${licenseData.payload.licensee?.name} (${licenseData.payload.licensee?.email})`);
  console.log(`  Issued:     ${licenseData.payload.issuedAt}`);
  console.log(`  Expires:    ${licenseData.payload.expiresAt || 'Never (Perpetual)'}`);
}

function commandInspect(targetFile) {
  if (!targetFile) {
    console.error(`[ERROR] Missing license file path. Usage: node tools/license-cli.js inspect <file>`);
    process.exit(1);
  }
  const fullPath = path.resolve(targetFile);
  if (!fs.existsSync(fullPath)) {
    console.error(`[ERROR] File not found: ${fullPath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(fullPath, 'utf8');
  const parsed = JSON.parse(raw);
  console.log(JSON.stringify(parsed, null, 2));
}

// Main CLI dispatch
const rawArgs = process.argv.slice(2);
if (rawArgs.length === 0) {
  printHelp();
  process.exit(0);
}

const parsed = parseArgs(rawArgs);
const subCommand = parsed._[0];

switch (subCommand) {
  case 'generate-keys':
    commandGenerateKeys(parsed);
    break;
  case 'issue':
    commandIssue(parsed);
    break;
  case 'verify':
    commandVerify(parsed._[1], parsed);
    break;
  case 'inspect':
    commandInspect(parsed._[1]);
    break;
  default:
    console.error(`Unknown command: '${subCommand}'`);
    printHelp();
    process.exit(1);
}
