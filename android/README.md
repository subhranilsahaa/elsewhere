# Elsewhere for Android

Native Kotlin / Jetpack Compose client for the existing Elsewhere Worker. No WebView, new server, or client-side model API keys. Android 8.0+ (API 26), target API 35; no storage permission needed.

## Build

Open the `android` directory in Android Studio (JDK 17, Android SDK platform 35, Build Tools 35.0.0, Gradle 8.11.1). Or from a terminal with these tools installed:

```sh
cd android
gradle testDebugUnitTest lintPreview assemblePreview
```

The installable, debug-signed but non-debuggable, R8/resource-optimized preview APK is `app/build/outputs/apk/preview/app-preview.apk`. `assembleDebug` still builds the development variant. The Android-only branch has a GitHub Actions workflow that runs unit tests, lint, builds and verifies the APK. Download the artifact from a successful run or the APK and SHA-256 checksum from the repository's Android preview prerelease. The workflow publishes a distinct preview tag for each verified build. A debug signature is not a permanent Play Store signing key; plan production signing before distributing broadly or publishing updates.

## Functionality

- Sign into your existing Elsewhere account. Native login, character discovery, search, character details, grouped conversation history, new chat, live SSE reply streaming and Unicode-safe typewriter animation, TXT transcript export through the document picker, and password changes.
- Admin access via the existing key. Manage character persona JSON, presets and uploaded avatars, publish/unpublish, versions, a private test chat, a single-model synthetic Evaluation Lab, account creation/reset/suspension/deletion, user → bot → conversation history with pagination and TXT exports, and local pairing/inference mode.
- The Android client uses the same HTTPS endpoints and server-side authorization as the website. Session cookies, not passwords, are encrypted with Android Keystore; no model API key is stored in the app. APK uses a fixed first-party HTTPS origin, refuses HTTP and redirects, and uses the original server-side quota/fallback behavior. User chats remain server-owned.
- The Android admin lab runs individual synthetic tests; the website's advanced multi-model batch experiments remain on the website.

- Version 1.2 adds a native, bounded Elsewhere Help chat accessible before login, a copyright notice, and an explicit link to the web account-setup experience. Version 1.3 adds native Google session sign-in via a verified browser return, personal-character discovery and existing personal chats. My AI and character editing still open the website, whose browser session is separate. After setup, refresh the app. Operator-published bots are exclusive to admin and administrator-created username accounts. Help sends support messages only, not roleplay history.

## Responsive & refresh behavior (1.2.0)

- The site-inspired monochrome interface uses responsive portrait cards, a compact discovery hero, compact action surfaces and accessible 48 dp touch targets. Font scaling and window width change the number of columns.
- Phones use a compact bottom dock with a drawer for recent conversations; medium windows use a navigation rail; wide windows use a permanent sidebar. Chat hides the dock, uses a centered, keyboard-aware composer and message column, and provides a jump-to-latest action rather than forcing readers away from older messages. Conversation history uses a master/detail layout when space allows.
- Short Compose page transitions, selected-state color transitions, lazy grids and lists, retained saveable screen state, and a bounded 8 MiB decoded custom-avatar cache. Decoding is off the UI thread. Streamed replies reveal Unicode code points in frame-sized batches (at most roughly 60 text state publications/sec, under load fewer), without recomposing the full transcript for every tick.
- The app requests a high refresh rate up to 120 Hz where available; the device/OS decides actual rendering rate. No device FPS benchmark is claimed.

## Verify on device

1. Install debug APK; open and sign in using the same account as the site. Confirm saved chats and avatars load.
2. Open a character, send a short original fictional reply, verify streaming and keyboard resize. Turn screen and test back navigation; compare web conversation history. New chat does not delete prior history.
3. Export a chat using Android's document picker; open the TXT and verify contents.
4. As admin, use an unsaved draft to test avatar crop/preview and a valid persona. Only save real changes intentionally.
5. On a 120 Hz Android device, enable the device's high-refresh setting, use Developer Options → Show refresh rate and profile actual rendered frames with Android Studio System Trace / Frame Timeline. Test long lists, keyboard open and streaming at both 60/120 Hz, with battery saver off. The requested refresh rate and delivered FPS are different measurements.
