const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const distDir = path.resolve(__dirname, '..', 'dist');
const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'src', 'App.UI', 'package.json'), 'utf8'));
const version = pkg.version;
const exeFilename = `Clipxton-${version}-Portable.exe`;
const exePath = path.join(distDir, exeFilename);

if (!fs.existsSync(exePath)) {
  console.error(`Cannot generate latest.yml: ${exePath} does not exist.`);
  process.exit(1);
}

const buffer = fs.readFileSync(exePath);
const sha512 = crypto.createHash('sha512').update(buffer).digest('base64');
const size = buffer.length;
const isoDate = new Date().toISOString();

const yamlContent = `version: ${version}
files:
  - url: ${exeFilename}
    sha512: ${sha512}
    size: ${size}
path: ${exeFilename}
sha512: ${sha512}
releaseDate: '${isoDate}'
`;

const outputPath = path.join(distDir, 'latest.yml');
fs.writeFileSync(outputPath, yamlContent, 'utf8');
console.log(`Generated ${outputPath}:\n${yamlContent}`);
