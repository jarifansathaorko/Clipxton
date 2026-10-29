const fs = require('fs');
const path = require('path');

const portableNsiPath = path.resolve(__dirname, '..', 'node_modules', 'app-builder-lib', 'templates', 'nsis', 'portable.nsi');

function optimizePortableNsi() {
  if (!fs.existsSync(portableNsiPath)) {
    console.log('[Optimize-Portable] portable.nsi not found at:', portableNsiPath);
    return;
  }

  let content = fs.readFileSync(portableNsiPath, 'utf8');

  // If content contains old optimization, unwrap it cleanly to raw extraction
  const oldOptRegex = /\$\{If\}\s+\$\{FileExists\}[\s\S]*?; Portable workspace is already cached[\s\S]*?\$\{Else\}\r?\n([\s\S]*?)\r?\n\s*\$\{EndIf\}\r?\n\r?\n\s*/;
  if (oldOptRegex.test(content)) {
    content = content.replace(oldOptRegex, (m, p1) => {
      return p1.replace(/FileOpen \$R9[\s\S]*?FileClose \$R9\r?\n\s*/g, '').trim() + '\r\n\r\n  ';
    });
  }

  // Target the start of extraction: RMDir /r $INSTDIR followed by SetOutPath $INSTDIR
  const extractionStart = 'RMDir /r $INSTDIR\n  SetOutPath $INSTDIR';
  const extractionStartCrLf = 'RMDir /r $INSTDIR\r\n  SetOutPath $INSTDIR';

  let hasCrLf = content.includes('\r\n');
  let startMarker = hasCrLf ? extractionStartCrLf : extractionStart;

  if (!content.includes(startMarker)) {
    // Also try with leading spaces
    const alt1 = '  RMDir /r $INSTDIR\r\n    SetOutPath $INSTDIR';
    const alt2 = '    RMDir /r $INSTDIR\r\n    SetOutPath $INSTDIR';
    const alt3 = '  RMDir /r $INSTDIR\n    SetOutPath $INSTDIR';
    if (content.includes(alt1)) startMarker = alt1;
    else if (content.includes(alt2)) startMarker = alt2;
    else if (content.includes(alt3)) startMarker = alt3;
    else {
      console.warn('[Optimize-Portable] Extraction start marker not found in portable.nsi.');
      return;
    }
  }

  // Target the end of extraction before SetEnvironmentVariable
  const envVarMarker = 'System::Call \'Kernel32::SetEnvironmentVariable(t, t)i ("PORTABLE_EXECUTABLE_DIR"';
  const envIndex = content.indexOf(envVarMarker);
  if (envIndex === -1) {
    console.warn('[Optimize-Portable] Environment variable marker not found.');
    return;
  }

  const startIndex = content.indexOf(startMarker);
  const extractionBlock = content.substring(startIndex, envIndex);

  const indent = hasCrLf ? '\r\n  ' : '\n  ';
  const lineBreak = hasCrLf ? '\r\n' : '\n';

  // Read app version from package.json to stamp the cache precisely
  const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8'));
  const version = pkg.version || '1.0.0';
  const buildStamp = `v${version}_stamp`;

  const optimizedExtraction = 
    '${If} ${FileExists} "$INSTDIR\\${APP_EXECUTABLE_FILENAME}"' + indent +
    '${AndIf} ${FileExists} "$INSTDIR\\build_stamp_' + buildStamp + '.txt"' + indent +
    '; Portable workspace is already cached for this exact version. Skip extraction to open instantly!' + indent +
    '${Else}' + indent +
    '  ' + extractionBlock.trim().replace(/\r?\n/g, lineBreak + '  ') + indent +
    '  FileOpen $R9 "$INSTDIR\\build_stamp_' + buildStamp + '.txt" w' + indent +
    '  FileClose $R9' + indent +
    '${EndIf}' + lineBreak + lineBreak + '  ';

  content = content.substring(0, startIndex) + optimizedExtraction + content.substring(envIndex);

  // Target the exit cleanup: replace RMDir /r $INSTDIR at the end with conditional deletion
  const cleanupMarker = hasCrLf ? 'SetOutPath $EXEDIR\r\n\tRMDir /r $INSTDIR' : 'SetOutPath $EXEDIR\n\tRMDir /r $INSTDIR';
  const cleanupMarkerAlt = hasCrLf ? 'SetOutPath $EXEDIR\r\n  RMDir /r $INSTDIR' : 'SetOutPath $EXEDIR\n  RMDir /r $INSTDIR';

  for (const marker of [cleanupMarker, cleanupMarkerAlt]) {
    if (content.includes(marker)) {
      const optimizedCleanup = 
        'SetOutPath $EXEDIR' + indent +
        '!ifndef UNPACK_DIR_NAME' + indent +
        '  RMDir /r $INSTDIR' + indent +
        '!endif';
      content = content.replace(marker, optimizedCleanup);
      break;
    }
  }

  fs.writeFileSync(portableNsiPath, content, 'utf8');
  console.log('✓ Successfully patched portable.nsi with instant-launch extraction caching (Stamp: ' + buildStamp + ')!');
}

optimizePortableNsi();
