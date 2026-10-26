const fs = require('fs');
const path = require('path');

const portableNsiPath = path.resolve(__dirname, '..', 'node_modules', 'app-builder-lib', 'templates', 'nsis', 'portable.nsi');

function optimizePortableNsi() {
  if (!fs.existsSync(portableNsiPath)) {
    console.log('[Optimize-Portable] portable.nsi not found at:', portableNsiPath);
    return;
  }

  let content = fs.readFileSync(portableNsiPath, 'utf8');

  // Check if already optimized
  if (content.includes('; Portable workspace is already cached. Skip extraction')) {
    console.log('[Optimize-Portable] portable.nsi is already optimized.');
    return;
  }

  // Target the start of extraction: RMDir /r $INSTDIR followed by SetOutPath $INSTDIR
  const extractionStart = 'RMDir /r $INSTDIR\n  SetOutPath $INSTDIR';
  const extractionStartCrLf = 'RMDir /r $INSTDIR\r\n  SetOutPath $INSTDIR';

  let hasCrLf = content.includes('\r\n');
  let startMarker = hasCrLf ? extractionStartCrLf : extractionStart;

  if (!content.includes(startMarker)) {
    console.warn('[Optimize-Portable] Extraction start marker not found in portable.nsi.');
    return;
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

  const optimizedExtraction = 
    '${If} ${FileExists} "$INSTDIR\\${APP_EXECUTABLE_FILENAME}"' + indent +
    '; Portable workspace is already cached. Skip extraction to open instantly!' + indent +
    '${Else}' + indent +
    '  ' + extractionBlock.trim().replace(/\r?\n/g, lineBreak + '  ') + indent +
    '${EndIf}' + lineBreak + lineBreak + '  ';

  content = content.substring(0, startIndex) + optimizedExtraction + content.substring(envIndex);

  // Target the exit cleanup: replace RMDir /r $INSTDIR at the end with conditional deletion
  const cleanupMarker = hasCrLf ? 'SetOutPath $EXEDIR\r\n\tRMDir /r $INSTDIR' : 'SetOutPath $EXEDIR\n\tRMDir /r $INSTDIR';
  const cleanupMarkerAlt = hasCrLf ? 'SetOutPath $EXEDIR\r\n  RMDir /r $INSTDIR' : 'SetOutPath $EXEDIR\n  RMDir /r $INSTDIR';

  let cleanupFound = false;
  for (const marker of [cleanupMarker, cleanupMarkerAlt]) {
    if (content.includes(marker)) {
      const optimizedCleanup = 
        'SetOutPath $EXEDIR' + indent +
        '!ifndef UNPACK_DIR_NAME' + indent +
        '  RMDir /r $INSTDIR' + indent +
        '!endif';
      content = content.replace(marker, optimizedCleanup);
      cleanupFound = true;
      break;
    }
  }

  if (!cleanupFound) {
    console.warn('[Optimize-Portable] Exit cleanup marker not found.');
  }

  fs.writeFileSync(portableNsiPath, content, 'utf8');
  console.log('✓ Successfully patched portable.nsi with instant-launch extraction caching!');
}

optimizePortableNsi();
