# blockerino: 8x8 grid, break lines!
Web and mobile Block Blast-style puzzle game. Place blocks and break lines for score.

#### In-game screenshot
<img src="./chaos-screenshot.png" width="220" title="hover text"></img>
<img src="./menu-screenshot.png" width="220" title="hover text"></img>

### Installation
1. Clone the repo
```bash
git clone https://github.com/tokaa1/blockerino.git
```
2. Install dependencies
```bash
npm install
```
3. Run the dev server
```bash
npm start
```
blockerino uses Expo - you can use Expo Go, emulators, or the web to run.

### Android APK (ARMv7a + ARMv8a)

Ready-to-install release APKs are attached to the [latest release](https://github.com/zallxdpe/blockerino/releases/latest):

| APK | Supported ABI |
| --- | --- |
| `app-arm64-v8a-release.apk` | arm64-v8a (ARM 64-bit) |
| `app-armeabi-v7a-release.apk` | armeabi-v7a (ARM 32-bit) |
| `app-universal-release.apk` | armeabi-v7a + arm64-v8a |

GitHub Actions rebuilds them on every push to `main` and on manual runs (`.github/workflows/android.yml`): the APKs are uploaded as run artifacts and the rolling `apk-latest` release is refreshed. The two ARM ABIs and the release signing configuration are applied by `.github/scripts/configure-android.js` after `expo prebuild`.

Rebuild locally:

```bash
npm ci
npx expo prebuild -p android --clean
node .github/scripts/configure-android.js
cd android && ./gradlew assembleRelease
```
