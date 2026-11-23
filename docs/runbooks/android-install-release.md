# Runbook: install the release build on a phone (`./gradlew installRelease`)

Use this runbook to install the **release** build on a real phone, signed with the
Play App Signing **upload key**. It also confirms that the app starts on a device,
ideally one with 16 KB memory pages. This is the "Needs device check" step for
DIST-01.

`installRelease` builds a release **APK** (not the AAB), signs it with the upload
key and installs it with adb. The AAB you upload to Play is built from the same
code and the same signing config (see
[Android release bundle](../../AGENTS.md#commands)).

**Time:** about 15 minutes the first time, then 2–3 minutes per run.

No upload key yet? See [Quick look: debug install](#quick-look-debug-install-no-key-needed).

## 0. Where to run it

| Situation | Run from |
| --- | --- |
| Checking job 001 before `/factory approve` | `../feed-reader-factory/001-android-app-bundle` (the job's worktree) |
| After the Android project is merged | the repo root |

Every command below runs from that folder. Run `npm ci` there once if you haven't.

## Quick look: debug install (no key needed)

To try the app on your phone without an upload key, install the **debug** build
instead. Gradle signs it with the Android SDK's debug key
(`~/.android/debug.keystore`), which it creates on first use.

1. Do [1. Toolchain](#1-toolchain-once-per-machine) and
   [3. Prepare the phone](#3-prepare-the-phone-once-per-phone). Skip step 2.
2. Build and install:

   ```bash
   npm run build && npx cap sync android && (cd android && ./gradlew installDebug)
   ```

   The APK is at `android/app/build/outputs/apk/debug/app-debug.apk`.
3. Check that it starts: run step 2 of [5. Verify](#5-verify) and look at the phone.
   Skip the signing check in step 1: the debug key is expected here.
4. To debug the web layer, open `chrome://inspect` in desktop Chrome while the app
   runs. This works for debug builds only.

What a debug install does **not** prove:
- that release signing works with the upload key;
- that the build Play will serve works: release builds aren't debuggable and run
  Android's release-build checks.

That's why DIST-01 still needs the release install below before `/factory approve`
or the first Play upload.

**Switching between debug and release:** the two are signed with different keys,
so one can't install over the other (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). Run
`adb uninstall app.ambulando.feedreader` first. This deletes the app's data on the
phone.

## 1. Toolchain (once per machine)

1. **JDK 21.** Gradle 8.14.3 fails with any other JDK. With Homebrew:

   ```bash
   brew install openjdk@21
   export JAVA_HOME="$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home"
   "$JAVA_HOME/bin/java" -version     # must print 21.x
   ```

   Don't rely on `/usr/libexec/java_home -v 21`. Homebrew's `openjdk@21` is keg-only,
   so that command silently returns another JDK (JDK 11 on this machine). To make the
   setting permanent, put `org.gradle.java.home=<the JAVA_HOME path above>` in
   `~/.gradle/gradle.properties`. Never put it in the repo.

2. **Android SDK** with platform 36 and build-tools 36 (Android Studio's SDK Manager):

   ```bash
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export PATH="$ANDROID_HOME/platform-tools:$PATH"   # use the SDK's adb first
   adb version
   ```

   If `android/local.properties` exists, Gradle reads `sdk.dir` from it instead.

3. **Make it permanent.** The `export` lines above only last for the current
   terminal. Add them to `~/.zshrc` so every terminal, checkout and factory worktree
   gets them:

   ```bash
   cat >> ~/.zshrc <<'EOF'

   # Android builds (feed-reader): JDK 21 + Android SDK
   export JAVA_HOME="$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home"
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export PATH="$ANDROID_HOME/platform-tools:$PATH"
   EOF
   source ~/.zshrc
   echo "$JAVA_HOME" "$ANDROID_HOME"   # both must print a path
   ```

   Without `ANDROID_HOME`, every fresh checkout or worktree fails with
   `SDK location not found`. `android/local.properties` is gitignored, so it is
   never copied into a new checkout.

## 2. Upload key (once)

Skip the first step if you already have an upload keystore.

1. Create the keystore **outside the repo**:

   ```bash
   mkdir -p ~/.android-keys && chmod 700 ~/.android-keys
   "$JAVA_HOME/bin/keytool" -genkeypair -v \
     -keystore ~/.android-keys/feed-reader-upload.jks \
     -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

   keytool creates a PKCS12 keystore. In a PKCS12 keystore the key password is the
   same as the store password, so use that one password for both properties below.

2. Back up the `.jks` file and its password in your password manager. With Play App
   Signing, Play Console can reset a lost upload key, but that takes days and blocks
   uploads in the meantime.

3. Add the four properties to `~/.gradle/gradle.properties` (create the file if it
   doesn't exist):

   ```properties
   FEED_READER_UPLOAD_STORE_FILE=/Users/<you>/.android-keys/feed-reader-upload.jks
   FEED_READER_UPLOAD_STORE_PASSWORD=<password>
   FEED_READER_UPLOAD_KEY_ALIAS=upload
   FEED_READER_UPLOAD_KEY_PASSWORD=<same password>
   ```

   ```bash
   chmod 600 ~/.gradle/gradle.properties
   ```

   - Use an **absolute path**. Gradle does not expand `~`.
   - Don't pass the values with `-P...` on the command line: the passwords would end
     up in your shell history.

## 3. Prepare the phone (once per phone)

1. Turn on Developer options: Settings → About phone → tap **Build number** 7 times.
2. Turn on Developer options → **USB debugging**. On Xiaomi/HyperOS phones, also turn
   on **Install via USB**.
3. Connect the phone over USB, unlock it, and accept the **Allow USB debugging?**
   prompt (tick "Always allow").
4. Check the connection:

   ```bash
   adb devices -l            # the phone must show "device", not "unauthorized"
   adb shell getconf PAGE_SIZE
   ```

   `16384` means a 16 KB-page device (the best test). `4096` is still a valid install
   test, but it doesn't prove that the native libraries load on 16 KB pages; see
   [16 KB pages](#16-kb-pages).

To use Wi-Fi instead of a cable, open Developer options → **Wireless debugging** →
**Pair device with pairing code**, then run `adb pair <ip>:<port>` and
`adb connect <ip>:<port>`.

## 4. Build and install

```bash
npm run build && npx cap sync android && (cd android && ./gradlew installRelease)
```

- `npm run build` + `npx cap sync android` copy the current web app into the Android
  project. If you skip them, the phone gets old or missing web assets.
- When the upload key is not configured, `installRelease` doesn't exist: Gradle fails
  with `Task 'installRelease' not found` (Android's Gradle plugin creates install
  tasks only for signed builds). `bundleRelease` and `assembleRelease` instead stop at
  `:app:checkUploadSigning` and name the missing properties.
- If more than one device is connected, pick one: `ANDROID_SERIAL=<serial from adb
  devices> ./gradlew installRelease`.

When it succeeds, Gradle ends with `Installed on 1 device.` and `BUILD SUCCESSFUL`.
The APK is at `android/app/build/outputs/apk/release/app-release.apk`.

## 5. Verify

1. **It's the right build, signed with the upload key:**

   ```bash
   "$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs \
     android/app/build/outputs/apk/release/app-release.apk
   "$JAVA_HOME/bin/keytool" -list -v -alias upload \
     -keystore ~/.android-keys/feed-reader-upload.jks | grep SHA256
   adb shell dumpsys package app.ambulando.feedreader | grep -E 'versionCode|versionName'
   ```

   The two SHA-256 digests must match. Expect `versionName=0.1.0`, `minSdk=26` and
   `targetSdk=36`.

2. **It starts and stays up:**

   ```bash
   adb logcat -c
   adb shell am start -n app.ambulando.feedreader/.MainActivity
   sleep 10
   adb shell pidof app.ambulando.feedreader                   # prints a PID
   adb logcat -d -b crash | grep app.ambulando.feedreader     # prints nothing
   adb logcat -d | grep -E 'UnsatisfiedLinkError|dlopen failed|16 KB|page size'  # prints nothing
   ```

3. **On the phone:** the app opens and shows the **"feed-reader"** toolbar under the
   status bar. Close it and open it again from the launcher icon.

4. Write the result (pass/fail, phone model, Android version, `PAGE_SIZE`) in the
   job's notes or tell the factory session before running `/factory approve`.

## 16 KB pages

Play requires native libraries to be 16 KB-aligned. `npm run check:16kb` checks the
files themselves. Only a 16 KB-page device proves they load at runtime. Options:

- **Phone:** some Pixel phones (Pixel 8 and newer, Android 15 or later) have
  Developer options → **Boot with 16KB page size**. It can require an unlocked
  bootloader and can wipe the phone, so read Google's notes for your model first.
- **Emulator:** in Android Studio's Device Manager, create a device from an API 36
  system image whose name includes **16 KB Page Size**. Boot it, then run steps 4–5
  against it (`adb shell getconf PAGE_SIZE` must print `16384`).

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `Task 'installRelease' not found … Some candidates are: 'uninstallRelease'` | The upload key isn't configured, so the release build has no signing key and Gradle never creates the install task. Do step 2. To check which properties are missing, run `(cd android && ./gradlew assembleRelease)`: it names them. To try the app without a key, use the [debug install](#quick-look-debug-install-no-key-needed). |
| `Release signing is not configured. Missing Gradle properties: …` | Gradle can't see one or more of the four properties. Fix the names in `~/.gradle/gradle.properties` (step 2). |
| `Keystore file '…/~/…' not found` | `FEED_READER_UPLOAD_STORE_FILE` uses `~`. Use the absolute path. |
| `Keystore was tampered with, or password was incorrect` | Wrong `FEED_READER_UPLOAD_STORE_PASSWORD`. |
| `Cannot recover key` | Wrong `FEED_READER_UPLOAD_KEY_PASSWORD`. For a PKCS12 keystore it equals the store password. |
| `Unsupported class file major version`, or Gradle complains about the JVM | Not running on JDK 21. Check `echo $JAVA_HOME` and `./gradlew -version` (step 1). |
| `SDK location not found` | `ANDROID_HOME` isn't set in this terminal, and the checkout has no `android/local.properties` (it's gitignored, so new checkouts and factory worktrees never have one). Add the lines from [step 1.3](#1-toolchain-once-per-machine) to `~/.zshrc` and open a new terminal. For a one-off fix, run `echo "sdk.dir=$HOME/Library/Android/sdk" > android/local.properties`. |
| `No connected devices!` | Run `adb devices`. Fix an `unauthorized` phone by unlocking it and accepting the prompt. If it's still unauthorized, revoke the USB debugging authorizations in Developer options and reconnect. |
| `adb server version (…) doesn't match this client` | Two adb binaries are fighting: Homebrew's `/opt/homebrew/bin/adb` and the SDK's. Run `adb kill-server` and use only the SDK one (step 1 puts it first on `PATH`). |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | The installed copy was signed with a different key (a debug build, or a Play install). Run `adb uninstall app.ambulando.feedreader`. This deletes the app's data on the phone. |
| `INSTALL_FAILED_VERSION_DOWNGRADE` | The installed copy has a higher `versionCode`. Uninstall it as above. |
| `INSTALL_FAILED_USER_RESTRICTED` | Xiaomi/HyperOS: turn on **Install via USB** in Developer options. |
| `Could not find :android-js-engine-release:` | The background-runner `flatDir` line in `android/app/build.gradle` is missing, or `node_modules` is missing. Run `npm ci` and check that line. |
| App opens to a blank white screen | The web assets weren't built or synced. Re-run the full command in step 4. Release builds can't be inspected in `chrome://inspect`; use a debug build to investigate. |
| Crash at start with `UnsatisfiedLinkError` / `dlopen failed` on a 16 KB device | A native library isn't 16 KB-aligned. Run `npm run check:16kb -- android/app/build/outputs/apk/release/app-release.apk` and update the plugin that ships the failing `.so`. |

## Cleanup

```bash
adb uninstall app.ambulando.feedreader   # optional: removes the app and its data
```

The keystore and `~/.gradle/gradle.properties` stay where they are. Never copy them
into the repo; `.gitignore` already blocks `*.jks` and `*.keystore`.
