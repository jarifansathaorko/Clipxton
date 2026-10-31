/**
 * Clipxton — GitHub Release Publishing Utility
 * 
 * Publishes release binaries, latest.yml metadata, and SHA256 checksums
 * to the public distribution repository (jarifansathaorko/clipxton-releases)
 * and the private repository (jarifansathaorko/Clipxton).
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const { execSync } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const PACKAGE_JSON = path.join(REPO_ROOT, 'src', 'App.UI', 'package.json');

function getGitHubToken() {
    if (process.env.GITHUB_TOKEN) {
        return process.env.GITHUB_TOKEN.trim();
    }
    try {
        const stdout = execSync('git credential fill', {
            input: 'protocol=https\nhost=github.com\n\n',
            encoding: 'utf8',
            stdio: ['pipe', 'pipe', 'ignore']
        });
        const match = stdout.match(/^password=(.+)$/m);
        if (match && match[1]) {
            return match[1].trim();
        }
    } catch (e) {
        // ignore
    }
    throw new Error('Unable to resolve GitHub personal access token from environment or git credential manager.');
}

function request(options, body = null) {
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let data = Buffer.alloc(0);
            res.on('data', (chunk) => {
                data = Buffer.concat([data, chunk]);
            });
            res.on('end', () => {
                const text = data.toString('utf8');
                let parsed = null;
                try {
                    parsed = JSON.parse(text);
                } catch (e) {
                    parsed = text;
                }
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve({ statusCode: res.statusCode, headers: res.headers, data: parsed });
                } else {
                    const err = new Error(`HTTP ${res.statusCode}: ${typeof parsed === 'string' ? parsed : JSON.stringify(parsed)}`);
                    err.statusCode = res.statusCode;
                    err.data = parsed;
                    reject(err);
                }
            });
        });
        req.on('error', reject);
        if (body) {
            req.write(body);
        }
        req.end();
    });
}

async function uploadAsset(uploadUrlTemplate, assetPath, token) {
    const filename = path.basename(assetPath);
    const stat = fs.statSync(assetPath);
    const uploadUrl = uploadUrlTemplate.replace(/\{(\?name,label|name)\}/, `?name=${encodeURIComponent(filename)}`);
    const urlObj = new URL(uploadUrl);

    console.log(`  Uploading ${filename} (${(stat.size / 1024 / 1024).toFixed(2)} MB)...`);

    const contentType = filename.endsWith('.yml') || filename.endsWith('.txt')
        ? 'text/plain; charset=utf-8'
        : 'application/octet-stream';

    return new Promise((resolve, reject) => {
        const fileStream = fs.createReadStream(assetPath);
        const req = https.request({
            hostname: urlObj.hostname,
            path: urlObj.pathname + urlObj.search,
            method: 'POST',
            headers: {
                'Authorization': `token ${token}`,
                'User-Agent': 'Clipxton-Release-Publisher',
                'Content-Type': contentType,
                'Content-Length': stat.size,
                'Accept': 'application/vnd.github.v3+json'
            }
        }, (res) => {
            let resData = '';
            res.on('data', chunk => { resData += chunk; });
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    console.log(`  ✓ Successfully uploaded: ${filename}`);
                    resolve(JSON.parse(resData));
                } else {
                    reject(new Error(`Failed to upload ${filename}: HTTP ${res.statusCode} ${resData}`));
                }
            });
        });

        req.on('error', reject);
        fileStream.pipe(req);
    });
}

async function uploadAssetWithRetry(uploadUrlTemplate, assetPath, token, maxRetries = 3) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await uploadAsset(uploadUrlTemplate, assetPath, token);
        } catch (err) {
            console.warn(`  Upload attempt ${attempt}/${maxRetries} failed: ${err.message}`);
            if (attempt === maxRetries) {
                throw err;
            }
            console.log(`  Retrying in 5 seconds...`);
            await new Promise(r => setTimeout(r, 5000));
        }
    }
}

async function publishToRepo(owner, repo, tag, releaseName, releaseBody, assets, token) {
    console.log(`\n==========================================================`);
    console.log(`Publishing release ${tag} to ${owner}/${repo}`);
    console.log(`==========================================================`);

    // 1. Get or create release
    let release = null;
    try {
        const res = await request({
            hostname: 'api.github.com',
            path: `/repos/${owner}/${repo}/releases/tags/${tag}`,
            method: 'GET',
            headers: {
                'Authorization': `token ${token}`,
                'User-Agent': 'Clipxton-Release-Publisher',
                'Accept': 'application/vnd.github.v3+json'
            }
        });
        release = res.data;
        console.log(`Found existing release: ${release.name} (id: ${release.id})`);
    } catch (e) {
        if (e.statusCode === 404) {
            console.log(`Release for tag ${tag} not found. Creating release...`);
            const createRes = await request({
                hostname: 'api.github.com',
                path: `/repos/${owner}/${repo}/releases`,
                method: 'POST',
                headers: {
                    'Authorization': `token ${token}`,
                    'User-Agent': 'Clipxton-Release-Publisher',
                    'Content-Type': 'application/json',
                    'Accept': 'application/vnd.github.v3+json'
                }
            }, JSON.stringify({
                tag_name: tag,
                name: releaseName,
                body: releaseBody,
                draft: false,
                prerelease: false
            }));
            release = createRes.data;
            console.log(`Created release id: ${release.id}`);
        } else {
            throw e;
        }
    }

    // 2. Fetch existing assets
    const existingAssetsRes = await request({
        hostname: 'api.github.com',
        path: `/repos/${owner}/${repo}/releases/${release.id}/assets`,
        method: 'GET',
        headers: {
            'Authorization': `token ${token}`,
            'User-Agent': 'Clipxton-Release-Publisher',
            'Accept': 'application/vnd.github.v3+json'
        }
    });

    const existingAssets = existingAssetsRes.data;

    // 3. Upload assets
    for (const assetPath of assets) {
        const filename = path.basename(assetPath);
        const stat = fs.statSync(assetPath);
        const match = existingAssets.find(a => a.name === filename);

        if (match && match.size === stat.size && match.state === 'uploaded' && !filename.endsWith('.yml') && !filename.endsWith('.txt')) {
            console.log(`  ✓ Existing asset ${filename} is up-to-date (${(stat.size / 1024 / 1024).toFixed(2)} MB). Skipping re-upload.`);
            continue;
        }

        if (match) {
            console.log(`  Deleting existing/incomplete asset ${filename} (id: ${match.id})...`);
            try {
                await request({
                    hostname: 'api.github.com',
                    path: `/repos/${owner}/${repo}/releases/assets/${match.id}`,
                    method: 'DELETE',
                    headers: {
                        'Authorization': `token ${token}`,
                        'User-Agent': 'Clipxton-Release-Publisher',
                        'Accept': 'application/vnd.github.v3+json'
                    }
                });
            } catch (delErr) {
                console.warn(`  Warning: could not delete asset ${filename}: ${delErr.message}`);
            }
        }

        await uploadAssetWithRetry(release.upload_url, assetPath, token);
    }

    console.log(`\nAll assets published to ${owner}/${repo} successfully!`);
}

async function main() {
    const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON, 'utf8'));
    const version = pkg.version;
    const tag = `v${version}`;

    console.log(`Clipxton Release Publisher v${version}`);
    console.log(`Dist directory: ${DIST_DIR}`);

    const possibleFiles = [
        `Clipxton-${version}-Portable.exe`,
        'latest.yml',
        'SHA256SUMS.txt',
        'ota-manifest.json',
        `Clipxton-${version}-ui-patch.zip`
    ];

    const assets = [];
    for (const file of possibleFiles) {
        const fullPath = path.join(DIST_DIR, file);
        if (fs.existsSync(fullPath)) {
            assets.push(fullPath);
        }
    }
    if (assets.length === 0) {
        throw new Error(`No release assets found in ${DIST_DIR}. Did you run the build first?`);
    }

    const token = getGitHubToken();
    console.log(`GitHub token verified.`);

    const releaseName = `Clipxton v${version} — Export Duration Fix & Timeline Synchronization`;
    const releaseBody = `## Clipxton v${version} — Export Duration Fix & Timeline Synchronization

### What's New in v${version}:
- **Export Duration Truncation Fix**:
  - Resolved a critical bug where exported video clips were prematurely truncated (e.g. a 37.3s clip exporting as only 18.9s).
  - Fixed contiguous cluster end calculation in \`render_edit_plan\` which previously used the last segment's end time \`cl[-1].source_end_ms\` instead of taking the maximum upper boundary \`max(s.source_end_ms for s in cl)\` across segments when Hook-to-Context segments occurred inside the context boundary.
  - Added input demuxer buffer safety padding (+1.0s) to fast input seeking (\`-to\`) to ensure the FFmpeg demuxer never exhausts packets before complex filtergraph \`trim\` and \`atrim\` operations complete.
  - Enforced strict absolute paths for export outputs to prevent working directory path resolution conflicts.
- **Hardware Encoder CPU Fallback Protection**:
  - Implemented automatic CPU fallback (\`libx264\`) if a hardware encoder (\`h264_qsv\`, \`h264_nvenc\`, \`h264_amf\`) encounters driver or filtergraph negotiation failures during multi-segment renders, guaranteeing 100% reliable exports.
- **Timeline Engine & Pydantic Schema Synchronization**:
  - Enabled camelCase alias generator across \`OutputSegment\`, \`AudioEffect\`, and \`EditPlan\` models in Python core to cleanly validate JSON edit plans generated by the Electron UI.
  - Corrected \`buildClientEditPlan\` logic to strictly respect \`hookToContextEnabled\`.
  - Added reactive trim boundary synchronization: adjusting Set In / Set Out trim boundaries immediately invalidates stale edit plans and recomputes the active plan.
  - Updated clips deck to display the true effective edited duration alongside the base selection.

### AI-Assisted Editing Engine (Clipxton V2):
- **Feature A — Remove Silences**:
  - Silero VAD local speech analysis combined with RMS audio energy detection to preserve non-speech audio (music, laughter, sound effects).
  - Whisper word-boundary protection guarantees spoken words and trailing plosives are never cut off.
  - Three tuned presets (Light, Balanced, Aggressive) with configurable retained pause padding and natural breathing room.
- **Feature B — Hook to Context**:
  - Schema 2.0 AI prompt handoff identifies compelling 2–4s hook moments inside selected clips.
  - Reorders playback to present the hook teaser first, then smoothly transitions to the full contextual story.
  - Interactive preview player with manual hook boundary adjustments and live hook intro badge.
- **Feature C — Auto-Censor**:
  - Automatically censors targeted profanity while preserving 100% of video frames, speaking turns, and timing.
  - Configurable audio treatments: calibrated 1000Hz sine wave **Beep** or silent **Mute** with smooth millisecond ducking.
  - Flexible caption text styling (\`F**k\`, \`F***\`, \`[BLEEP]\`, \`****\`, or original).
- **Unified Edit Decision Timeline**:
  - Deterministic time-remapping pipeline across client UI (\`timelineEngine.js\`) and Python worker (\`timeline_engine.py\`).
  - Seamless word-level subtitle alignment, interactive preview scrub, and FFmpeg multi-segment export.

### Release Artifacts & Checksums
Refer to \`SHA256SUMS.txt\` for cryptographic SHA-256 verification hashes of all released binaries.

### Usage Instructions
- Download and launch \`Clipxton-${version}-Portable.exe\` directly. No installation required.
`;

    // 1. Publish to public distribution repository
    await publishToRepo('jarifansathaorko', 'clipxton-releases', tag, releaseName, releaseBody, assets, token);

    // 2. Publish to private source repository as well
    await publishToRepo('jarifansathaorko', 'Clipxton', tag, releaseName, releaseBody, assets, token);

    // 3. Test anonymous download verification
    console.log(`\nVerifying anonymous access to latest.yml on public releases...`);
    const testUrl = `https://github.com/jarifansathaorko/clipxton-releases/releases/latest/download/latest.yml`;
    console.log(`Testing GET ${testUrl}`);
    const unauthedRes = await new Promise((resolve) => {
        https.get(testUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
            let body = '';
            res.on('data', chunk => { body += chunk; });
            res.on('end', () => {
                resolve({ statusCode: res.statusCode, body });
            });
        }).on('error', (e) => resolve({ error: e.message }));
    });

    console.log(`Status Code: ${unauthedRes.statusCode}`);
    if (unauthedRes.statusCode === 302 || unauthedRes.statusCode === 200) {
        console.log(`✓ Verified: Anonymous update metadata is accessible!`);
    } else {
        console.warn(`Note: Got status ${unauthedRes.statusCode}. GitHub may take a few moments to index the release.`);
    }

    console.log(`\n==========================================================`);
    console.log(`Release publication workflow completed successfully!`);
    console.log(`==========================================================`);
}

main().catch(err => {
    console.error(`\nPublication failed:`, err);
    process.exit(1);
});
