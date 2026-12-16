#!/usr/bin/env node
/*
 * configure-android.js
 *
 * Post-`expo prebuild` configuration so the generated Android project builds an
 * installable APK set for ARM 32-bit (armeabi-v7a) and ARM 64-bit (arm64-v8a).
 *
 *  - React Native / Expo native libraries are limited to armeabi-v7a + arm64-v8a
 *  - Gradle ABI splits produce one APK per ABI plus one universal APK
 *  - release builds are signed with a real keystore when one is provided
 *    (env ANDROID_KEYSTORE_PATH / ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_ALIAS /
 *     ANDROID_KEY_PASSWORD, or a file at android/app/release.keystore); otherwise the
 *    debug signing config is kept so the build still succeeds.
 *
 * Usage: node .github/scripts/configure-android.js
 */
const fs = require('fs');
const path = require('path');

const ABIS = ['armeabi-v7a', 'arm64-v8a'];
const root = path.resolve(__dirname, '..', '..');
const androidDir = path.join(root, 'android');
const gradleProps = path.join(androidDir, 'gradle.properties');
const appGradle = path.join(androidDir, 'app', 'build.gradle');
const keystorePath = process.env.ANDROID_KEYSTORE_PATH || path.join(androidDir, 'app', 'release.keystore');
const hasKeystore = fs.existsSync(keystorePath);
const hasKeystoreSecrets = Boolean(process.env.ANDROID_KEYSTORE_PASSWORD && process.env.ANDROID_KEY_PASSWORD);

function read(p) {
  if (!fs.existsSync(p)) throw new Error(`missing file: ${p} (run "npx expo prebuild -p android" first)`);
  return fs.readFileSync(p, 'utf8');
}
function write(p, s) {
  fs.writeFileSync(p, s);
}
function replaceOnce(src, from, to, label) {
  if (!src.includes(from)) throw new Error(`anchor not found: ${label}`);
  if (src.split(from).length - 1 !== 1) throw new Error(`anchor not unique: ${label}`);
  return src.replace(from, to);
}

/* 1. gradle.properties: ABI list used by the React Native gradle plugin */
let props = read(gradleProps);
const abiLine = `reactNativeArchitectures=${ABIS.join(',')}`;
if (/^reactNativeArchitectures=.*$/m.test(props)) {
  props = props.replace(/^reactNativeArchitectures=.*$/m, abiLine);
} else {
  props += `\n${abiLine}\n`;
}
if (!/^android\.packagingOptions\.doNotStrip=/m.test(props)) {
  // keep bundled .so files untouched: the build then needs no NDK strip tool
  props += 'android.packagingOptions.doNotStrip=**/*.so\n';
}
write(gradleProps, props);

/* 2. app/build.gradle: ABI filters + ABI splits + release signing */
let gradle = read(appGradle);

gradle = replaceOnce(
  gradle,
  `        versionCode 1\n        versionName "1.0.0"\n    }`,
  `        versionCode 1\n        versionName "1.0.0"\n        ndk {\n            // ARM 32-bit + ARM 64-bit only\n            abiFilters ${ABIS.map((a) => `"${a}"`).join(', ')}\n        }\n    }\n\n    splits {\n        abi {\n            reset()\n            enable true\n            universalApk true\n            include ${ABIS.map((a) => `"${a}"`).join(', ')}\n        }\n    }`,
  'defaultConfig block'
);

if (hasKeystore) {
  gradle = replaceOnce(
    gradle,
    `        debug {\n            storeFile file('debug.keystore')\n            storePassword 'android'\n            keyAlias 'androiddebugkey'\n            keyPassword 'android'\n        }\n    }`,
    `        debug {\n            storeFile file('debug.keystore')\n            storePassword 'android'\n            keyAlias 'androiddebugkey'\n            keyPassword 'android'\n        }\n        release {\n            storeFile file(${JSON.stringify(keystorePath)})\n            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")\n            keyAlias System.getenv("ANDROID_KEY_ALIAS") ?: "blockerino"\n            keyPassword System.getenv("ANDROID_KEY_PASSWORD")\n        }\n    }`,
    'signingConfigs block'
  );
  gradle = replaceOnce(
    gradle,
    `            signingConfig signingConfigs.debug\n            shrinkResources`,
    `            signingConfig signingConfigs.release\n            shrinkResources`,
    'release buildType'
  );
  if (!hasKeystoreSecrets) {
    console.warn('[configure-android] keystore found but ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_PASSWORD are not set');
  }
} else {
  console.warn('[configure-android] no keystore found, the release APK stays debug-signed (still installable)');
}

write(appGradle, gradle);
console.log(`[configure-android] ABIs: ${ABIS.join(', ')} (splits + universal APK)`);
console.log(`[configure-android] release signing: ${hasKeystore ? `keystore ${keystorePath}` : 'debug keystore'}`);
