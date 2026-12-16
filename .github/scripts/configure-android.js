#!/usr/bin/env node
/*
 * configure-android.js
 *
 * Post-`expo prebuild` tuning so the generated Android project produces a
 * small, installable ARM APK set:
 *
 *  - native libraries limited to armeabi-v7a (ARM 32-bit) + arm64-v8a (ARM 64-bit)
 *  - one release APK per ABI, plus a universal APK as a fallback
 *  - R8/minify + resource shrinking ON, with broad keep rules for React Native,
 *    Expo modules, reanimated and the codegen'd TurboModule/ViewManager classes
 *  - debug symbols stripped: android.packagingOptions.doNotStrip is removed
 *  - native libraries compressed inside the APK (smaller file to download, the
 *    app extracts them once at install time)
 *  - release APKs signed with the keystore coming from the repo secrets
 *    (ANDROID_KEYSTORE_PATH / ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_ALIAS /
 *     ANDROID_KEY_PASSWORD); when no keystore is found the debug signing config
 *    stays so the build still succeeds
 *
 * It appends a single extra `android { ... }` block and the keep rules instead
 * of rewriting the Expo/React Native template, so it keeps working when the
 * template changes between SDK versions.
 *
 * Usage: node .github/scripts/configure-android.js
 */
const fs = require('fs');
const path = require('path');

const ABIS = ['armeabi-v7a', 'arm64-v8a'];
const root = path.resolve(__dirname, '..', '..');
const androidDir = path.join(root, 'android');
const gradlePropsPath = path.join(androidDir, 'gradle.properties');
const appGradlePath = path.join(androidDir, 'app', 'build.gradle');
const proguardPath = path.join(androidDir, 'app', 'proguard-rules.pro');
const keystorePath = process.env.ANDROID_KEYSTORE_PATH || path.join(androidDir, 'app', 'release.keystore');
const hasKeystore = fs.existsSync(keystorePath);
const hasKeystoreSecrets = Boolean(process.env.ANDROID_KEYSTORE_PASSWORD && process.env.ANDROID_KEY_PASSWORD);

const GRADLE_MARKER = '// >>> blockerino build tuning (configure-android.js)';
const PROGUARD_MARKER = '# >>> blockerino keep rules (configure-android.js)';

function read(file, hint) {
  if (!fs.existsSync(file)) {
    throw new Error('missing file: ' + file + (hint ? ' (' + hint + ')' : ''));
  }
  return fs.readFileSync(file, 'utf8');
}

/* Rewrite scalar `key=value` lines: `sets` replaces or adds, `drops` removes. */
function rewriteProperties(content, sets, drops) {
  const pending = new Map(Object.entries(sets));
  const dropSet = new Set(drops || []);
  const kept = [];
  for (const line of content.split('\n')) {
    const eq = line.indexOf('=');
    const key = eq > 0 && !line.trimStart().startsWith('#') ? line.slice(0, eq).trim() : '';
    if (dropSet.has(key)) continue;
    if (pending.has(key)) {
      kept.push(key + '=' + pending.get(key));
      pending.delete(key);
      continue;
    }
    kept.push(line);
  }
  while (kept.length && kept[kept.length - 1].trim() === '') kept.pop();
  for (const entry of pending) kept.push(entry[0] + '=' + entry[1]);
  kept.push('');
  return kept.join('\n');
}

/* 1. gradle.properties: ABI list, R8 + resource shrinking, lib compression, no unstripped symbols */
const props = rewriteProperties(
  read(gradlePropsPath, 'run "npx expo prebuild -p android" first'),
  {
    reactNativeArchitectures: ABIS.join(','),
    'android.enableProguardInReleaseBuilds': 'true',
    'android.enableShrinkResourcesInReleaseBuilds': 'true',
    'android.enablePngCrunchInReleaseBuilds': 'true',
    'expo.useLegacyPackaging': 'true',
  },
  ['android.packagingOptions.doNotStrip']
);
fs.writeFileSync(gradlePropsPath, props);

/* 2. app/build.gradle: ABI filters + per-ABI splits + compression + release build type */
const gradle = read(appGradlePath, 'run "npx expo prebuild -p android" first');
if (!gradle.includes(GRADLE_MARKER)) {
  const abiList = ABIS.map((abi) => '"' + abi + '"').join(', ');
  const signing = hasKeystore
    ? [
        '',
        '    signingConfigs {',
        '        release {',
        '            storeFile file(' + JSON.stringify(keystorePath) + ')',
        '            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")',
        '            keyAlias System.getenv("ANDROID_KEY_ALIAS") ?: "blockerino"',
        '            keyPassword System.getenv("ANDROID_KEY_PASSWORD")',
        '        }',
        '    }',
        '',
      ].join('\n')
    : '';
  const tuning = [
    '',
    GRADLE_MARKER,
    'android {',
    '    defaultConfig {',
    '        // ARM 32-bit + ARM 64-bit only (no x86 / x86_64)',
    '        ndk {',
    '            abiFilters ' + abiList,
    '        }',
    '    }',
    '',
    '    // one APK per ABI, plus a universal APK as a fallback',
    '    splits {',
    '        abi {',
    '            reset()',
    '            enable true',
    '            universalApk true',
    '            include ' + abiList,
    '        }',
    '    }',
    '',
    '    packaging {',
    '        jniLibs {',
    '            // compress the native libraries: smaller file to download,',
    '            // the app extracts them once at install time',
    '            useLegacyPackaging = true',
    '        }',
    '    }',
    signing,
    '    buildTypes {',
    '        release {',
    hasKeystore
      ? '            signingConfig signingConfigs.release'
      : '            // no keystore found: keep the debug signing config',
    '            minifyEnabled true',
    '            shrinkResources true',
    '            proguardFiles getDefaultProguardFile("proguard-android.txt"), "proguard-rules.pro"',
    '            ndk {',
    '                // never ship unstripped debug symbols in a release APK',
    '                debugSymbolLevel = "none"',
    '            }',
    '        }',
    '    }',
    '}',
    '',
  ].join('\n');
  fs.writeFileSync(appGradlePath, gradle.trimEnd() + '\n' + tuning);
}

/* 3. app/proguard-rules.pro: the keeps R8 must not break */
if (!fs.existsSync(proguardPath)) fs.writeFileSync(proguardPath, '');
const rules = fs.readFileSync(proguardPath, 'utf8');
if (!rules.includes(PROGUARD_MARKER)) {
  const keepRules = [
    '',
    PROGUARD_MARKER,
    '# keep stack traces readable',
    '-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions,SourceFile,LineNumberTable',
    '',
    '# React Native core, JNI bridge, SoLoader, Hermes',
    '-keep class com.facebook.react.** { *; }',
    '-keep class com.facebook.jni.** { *; }',
    '-keep class com.facebook.soloader.** { *; }',
    '-keep class com.facebook.hermes.** { *; }',
    '-keep class com.facebook.proguard.annotations.** { *; }',
    '-keep class com.facebook.yoga.** { *; }',
    '-keep class com.facebook.fbreact.** { *; }',
    '-keep class com.facebook.react.turbomodule.** { *; }',
    '',
    '# reanimated / gesture handler',
    '-keep class com.swmansion.** { *; }',
    '-keep class com.swmansion.reanimated.** { *; }',
    '-keep class com.swmansion.gesturehandler.** { *; }',
    '',
    '# Expo modules',
    '-keep class expo.** { *; }',
    '-keep class expo.modules.** { *; }',
    '-keep class host.exp.exponent.** { *; }',
    '',
    '# community native modules',
    '-keep class com.reactnativecommunity.** { *; }',
    '-keep class org.unimodules.** { *; }',
    '',
    '# this app',
    '-keep class com.zallxdpe.blockerino.** { *; }',
    '',
    '# classes the bridge and codegen look up by reflection',
    '-keep class * implements com.facebook.react.bridge.NativeModule { *; }',
    '-keep class * implements com.facebook.react.bridge.JavaScriptModule { *; }',
    '-keep class * extends com.facebook.react.bridge.BaseJavaModule { *; }',
    '-keep class * extends com.facebook.react.bridge.ReactContextBaseJavaModule { *; }',
    '-keep class * extends com.facebook.react.bridge.ReactContext { *; }',
    '-keep class * extends com.facebook.react.ReactActivity { *; }',
    '-keep class * extends com.facebook.react.ReactApplication { *; }',
    '-keep class * extends com.facebook.react.ReactInstanceManager { *; }',
    '-keep class * extends com.facebook.react.uimanager.ViewManager { *; }',
    '-keepclassmembers class * {',
    '    @com.facebook.react.bridge.ReactMethod <methods>;',
    '    @com.facebook.react.module.annotations.ReactModule <methods>;',
    '}',
    '-keepnames class * implements com.facebook.react.bridge.NativeModule',
    '',
    '# libraries that reference classes shipped elsewhere',
    '-dontwarn com.facebook.**',
    '-dontwarn expo.**',
    '-dontwarn com.swmansion.**',
    '-dontwarn org.unimodules.**',
    '-dontwarn com.reactnativecommunity.**',
    '-dontwarn okhttp3.**',
    '-dontwarn okio.**',
    '-dontwarn javax.annotation.**',
    '-dontwarn kotlin.**',
    '-dontwarn kotlinx.**',
    '',
  ].join('\n');
  fs.writeFileSync(proguardPath, rules.trimEnd() + '\n' + keepRules);
}

console.log('[configure-android] ABIs: ' + ABIS.join(', ') + ' (one APK per ABI + universal fallback)');
console.log('[configure-android] release: minifyEnabled + shrinkResources on, symbols stripped, native libs compressed');
console.log('[configure-android] release signing: ' + (hasKeystore ? 'keystore ' + keystorePath : 'debug keystore (no keystore found)'));
if (hasKeystore && !hasKeystoreSecrets) {
  console.warn('[configure-android] keystore found but ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_PASSWORD are not set');
}
