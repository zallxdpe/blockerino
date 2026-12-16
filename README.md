# blockerino

Block-breaking puzzle game (Expo / React Native). Sumber asli: <https://github.com/tokaa1/blockerino>, versi web ada di <https://tokaa1.github.io/blockerino/>.

Repo ini adalah salinan pribadi `zallxdpe/blockerino` yang dibangun otomatis menjadi **APK Android siap instal** untuk dua arsitektur CPU:

| APK | Arch | Untuk HP |
| --- | --- | --- |
| `app-arm64-v8a-release.apk` | ARM 64-bit | hampir semua HP Android 2018 ke atas (termasuk Samsung A02s) |
| `app-armeabi-v7a-release.apk` | ARM 32-bit | HP lama / 32-bit |
| `app-universal-release.apk` | keduanya | cadangan kalau tidak yakin |

## Unduh dan instal

1. Buka <https://github.com/zallxdpe/blockerino/releases/latest> di HP.
2. Unduh `app-arm64-v8a-release.apk` (atau `app-universal-release.apk` kalau ragu).
3. Buka berkas APK → izinkan "Instal aplikasi tidak dikenal" → Instal.

Paket aplikasi: `com.zallxdpe.blockerino`. APK sudah ditandatangani dengan keystore release resmi repo ini, jadi bisa dipasang di atas versi sebelumnya.

## Optimisasi yang terpasang

Ukuran dan performa:

- R8/ProGuard (`minifyEnabled`) + `shrinkResources` + PNG crunch, dengan keep rules React Native, Expo, reanimated, gesture-handler dan DnD.
- Symbol debug native dibuang (`debugSymbolLevel = "none"`) dan `.so` dikompres di dalam APK (`useLegacyPackaging = true`).
- `resConfigs` dibatasi ke `en` + `in` sehingga string resource library lain tidak ikut.
- Dependensi yang tidak dipakai dibuang: `expo-av`, `expo-audio`, `expo-blur`, `expo-linear-gradient`, `expo-symbols`, `expo-web-browser`, `react-native-webview`, `react-native-svg`, `react-native-animated-numbers`, `react-native-responsive-fontsize`, plus plugin React Compiler yang tidak aktif.

Kecepatan dan kelancaran:

- **Hermes** sebagai JS engine (`hermesEnabled=true`, `jsEngine: "hermes"`), plus New Architecture (Fabric/TurboModules) aktif.
- JS bundle tidak dikompres di dalam APK (`expo.enableBundleCompression=false`) supaya cold start lebih cepat.
- Hanya dua ABI yang di-build (`armeabi-v7a`, `arm64-v8a`), tanpa x86/x86_64.
- `org.gradle.parallel` + `org.gradle.caching` untuk mempercepat build.

## Build otomatis

`.github/workflows/android.yml` berjalan setiap push ke `main`:

1. `npm install` → `npx expo prebuild --platform android --clean`.
2. `.github/scripts/configure-android.js` menyetel ABI, optimisasi, dan signing setelah project native dibuat ulang.
3. `./gradlew assembleRelease` → APK diunggah sebagai artifact run dan diperbarui ke release `apk-latest`.

Catatan:

- Folder `android/` tidak di-commit; selalu dihasilkan ulang oleh `expo prebuild`, jadi semua perubahan native ditulis lewat skrip di atas.
- Keystore release disimpan sebagai secret repo (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`, `ANDROID_KEY_ALIAS`), bukan di dalam repo.
- Versi saat ini: `1.0.2` (versionCode 3). Naikkan `expo.android.versionCode` di `app.json` setiap kali ingin merilis build baru.
