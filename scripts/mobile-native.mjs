#!/usr/bin/env node
/**
 * After `cap add android` / `cap add ios`: give the native projects what the app needs.
 *
 *   node scripts/mobile-native.mjs android   AndroidManifest.xml: camera, microphone, speech
 *   node scripts/mobile-native.mjs ios       Info.plist: camera, microphone, speech reasons
 *
 * Safe to run again: anything already there is left alone.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const mobile = fileURLToPath(new URL('../apps/mobile/', import.meta.url));
const which = process.argv[2];

function patch(file, edit) {
  if (!existsSync(file)) {
    console.error(`${file} is missing: run "npx cap add ${which}" in apps/mobile first`);
    process.exit(1);
  }
  const before = readFileSync(file, 'utf8');
  const after = edit(before);
  if (after !== before) writeFileSync(file, after);
  console.log(`${after !== before ? 'updated' : 'already set'}: ${file}`);
}

if (which === 'android') {
  patch(`${mobile}android/app/src/main/AndroidManifest.xml`, (xml) => {
    const add = [];
    // hands and AR use the camera, voice the microphone (WebRTC also needs audio settings)
    for (const p of ['INTERNET', 'CAMERA', 'RECORD_AUDIO', 'MODIFY_AUDIO_SETTINGS']) {
      if (!xml.includes(`android.permission.${p}"`)) add.push(`    <uses-permission android:name="android.permission.${p}" />`);
    }
    // phones without a camera can still install it
    if (!xml.includes('android.hardware.camera"')) add.push('    <uses-feature android:name="android.hardware.camera" android:required="false" />');
    if (!xml.includes('android.hardware.microphone"')) add.push('    <uses-feature android:name="android.hardware.microphone" android:required="false" />');
    // Android 11+: the speech recognizer service must be visible to the app
    if (!xml.includes('android.speech.RecognitionService')) {
      add.push('    <queries>\n        <intent>\n            <action android:name="android.speech.RecognitionService" />\n        </intent>\n    </queries>');
    }
    return add.length ? xml.replace(/\n?<\/manifest>\s*$/, `\n${add.join('\n')}\n</manifest>\n`) : xml;
  });
} else if (which === 'ios') {
  patch(`${mobile}ios/App/App/Info.plist`, (plist) => {
    const reasons = {
      NSCameraUsageDescription: 'Omni Workspace uses the camera to follow your hands, and to turn photos into 3D elements in the AR studio. Camera frames stay on this device.',
      NSMicrophoneUsageDescription: 'Omni Workspace listens for your voice commands while voice is switched on.',
      NSSpeechRecognitionUsageDescription: 'Omni Workspace turns what you say into commands, such as "open notes" or "new chart".',
    };
    const add = Object.entries(reasons)
      .filter(([k]) => !plist.includes(`<key>${k}</key>`))
      .map(([k, v]) => `\t<key>${k}</key>\n\t<string>${v}</string>`);
    if (!add.length) return plist;
    const at = plist.lastIndexOf('</dict>');
    return `${plist.slice(0, at)}${add.join('\n')}\n${plist.slice(at)}`;
  });
} else {
  console.error('usage: node scripts/mobile-native.mjs <android|ios>');
  process.exit(2);
}
