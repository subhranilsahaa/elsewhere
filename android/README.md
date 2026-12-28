# Elsewhere for Android

Native Kotlin / Jetpack Compose client for the existing Elsewhere Worker. No WebView, new server, or client-side model API keys. Android 8.0+ (API 26), target API 35; no storage permission needed.

## Build

Open the `android` directory in Android Studio (JDK 17, Android SDK platform 35, Build Tools 35.0.0, Gradle 8.11.1). Or from a terminal with these tools installed:

```sh
cd android
gradle testDebugUnitTest lintDebug assembleDebug
```

The installable, debug-signed APK is `app/build/outputs/apk/debug/app-debug.apk`. The Android-only branch has a GitHub Actions workflow that runs unit tests, lint, builds and verifies the APK. Download the artifact from a successful run. A debug signature is not a permanent Play Store signing key; plan production signing before distributing broadly or publishing updates.

## Functionality

- Sign into your existing Elsewhere account. Native login, character discovery, search, character details, grouped conversation history, new chat, live SSE reply streaming and Unicode-safe typewriter animation, TXT transcript export through the document picker, and password changes.
- Admin access via the existing key. Manage character persona JSON, presets and uploaded avatars, publish/unpublish, versions, a private test chat, a single-model synthetic Evaluation Lab, account creation/reset/suspension/deletion, user → bot → conversation history with pagination and TXT exports, and local pairing/inference mode.
- The Android client uses the same HTTPS endpoints and server-side authorization as the website. Session cookies, not passwords, are encrypted with Android Keystore; no model API key is stored in the app. APK uses a fixed first-party HTTPS origin, refuses HTTP and redirects, and uses the original server-side quota/fallback behavior. User chats remain server-owned.
- The Android admin lab runs individual synthetic tests; the website's advanced multi-model batch experiments remain on the website.

- Version 1.1 adds a native, bounded Elsewhere Help chat accessible before login, a copyright notice, and an explicit link to the web account-setup experience. Google OAuth, personal provider keys and private character management remain web-only; the external website uses its own Google browser session. Help sends support messages only, not roleplay history.

## Responsive & refresh behavior

Native Compose lazy lists/grids, stable keys and a dedicated assistant-only streaming state avoid re-rendering the complete chat on every character. Drawer on phones and a persistent navigation sidebar on wide screens; system/keyboard insets handled by Android, input stays above the keyboard, and reverse layout keeps recent messages near the bottom. App asks Android for the highest supported refresh rate up to 120 Hz at the current resolution. This is a preference, not a guarantee: a 60 Hz phone remains 60 Hz, and OEM policies, power saver, thermal conditions and rendering complexity can lower FPS.

## Verify on device

1. Install debug APK; open and sign in using the same account as the site. Confirm saved chats and avatars load.
2. Open a character, send a short original fictional reply, verify streaming and keyboard resize. Turn screen and test back navigation; compare web conversation history. New chat does not delete prior history.
3. Export a chat using Android's document picker; open the TXT and verify contents.
4. As admin, use an unsaved draft to test avatar crop/preview and a valid persona. Only save real changes intentionally.
5. On a 120 Hz Android device, enable the device's high-refresh setting, use Developer Options → Show refresh rate and profile actual rendered frames with Android Studio System Trace / Frame Timeline. Test long lists, keyboard open and streaming at both 60/120 Hz, with battery saver off. The requested refresh rate and delivered FPS are different measurements.
