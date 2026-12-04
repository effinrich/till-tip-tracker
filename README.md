# Till - Tip Tracker


A tip and sales book for servers and bartenders. Log cash and card tips, attach them to a shift, photograph a receipt, and close out the day. It runs in the browser and on iOS. Accounts are Clerk. The book syncs to Supabase and stays usable offline on the device.

## Accounts and cloud sync

Clerk signs people in. Supabase stores their shifts, checks, and receipt photos. The phone or browser keeps a local copy, so logging a tip still works with no connection. The first time someone signs in on a device that already has a book, Till asks whether to upload it.

The official Expo SDK is `@clerk/expo` (Clerk Core 3). It replaced `@clerk/clerk-expo`, which does not support Expo SDK 58.

Copy `.env.example` to `.env`. These are the only keys the app reads. Restart Metro after changing them. Do not commit `.env`, and do not put a Clerk secret key or a Supabase service role key in `EXPO_PUBLIC_*`.

| Variable | Where it comes from |
| --- | --- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk Dashboard → API keys. `pk_test_...` or `pk_live_...`. |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase Dashboard → Project Settings → Data API. `https://<project-ref>.supabase.co`. |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | The anon key, or the newer publishable key (`sb_publishable_...`). `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is accepted as an alias. |

Without the Clerk key the app shows a setup screen instead of the book. Without the Supabase URL and key, sign-in still works and the book stays on the device.

Local Metro reads `.env`. An EAS build does not upload that file. The same three names have to exist as EAS environment variables for the `development`, `preview`, and `production` environments. The commands are in [Ship to TestFlight](#ship-to-testflight). Use visibility `plaintext`. These are publishable keys and the app reads them in JavaScript. Visibility `secret` is not inlined into the client bundle. Never commit a real key, and never put a Clerk secret key or a Supabase service role key in `EXPO_PUBLIC_*`.

### 1. Create the Clerk application

1. Create an application at [dashboard.clerk.com](https://dashboard.clerk.com).
2. Under **User & authentication → Email**, enable email address, password, and email verification code.
3. Under **SSO connections** (or **Social connections**), enable **Google** and **Apple**.
   - Google: use Clerk's shared credentials for development, or add your own OAuth client. Production needs a Google Cloud OAuth client (Web client id and secret in Clerk).
   - Apple: enable the Apple connection. Continue with Apple in the app is Clerk's in-app browser flow (`oauth_apple`), not a native `ASAuthorization` button. On a production Clerk instance that flow still needs the Services ID and key from the Apple Developer account, and the instance needs a domain even when there is no website.
4. Open **Native applications** and enable the **Native API** on the instance you ship. Development and production are separate, so a TestFlight build against the production instance needs the production toggle on. Add the iOS app with:
   - Bundle ID `com.effinrich.till`. That string is only `expo.ios.bundleIdentifier` in `app.json`. Change it there, then use the new value in Apple and Clerk.
   - Team ID: the App ID Prefix shown on that identifier in the Apple Developer portal. It is usually the 10-character Team ID.
   Turn on Sign in with Apple for that App ID. The app config sets `ios.usesAppleSignIn` and the `expo-apple-authentication` plugin, which is what EAS uses to turn the capability on. The `@clerk/expo` plugin writes the same entitlement. If a build fails because the profile lacks it, enable Sign in with Apple on the identifier and build again.
   Add the Android package `com.till.closeout` before an Android build.
5. Allow the OAuth redirect. The app scheme is `till` (`expo.scheme`). Native Google and Apple sign-in call `AuthSession.makeRedirectUri({ path: "sso-callback" })`, which is `till://sso-callback` in a development build or a store build. Allowlist that exact URL in both places:
   - **Native applications → Allowlist for mobile SSO redirect**
   - **Configure → Paths** (or **Account Portal → Redirect URLs**)
   Web dev also needs `http://localhost:43123/sso-callback` and `http://localhost:43123/`. Expo Go uses an `exp://` redirect. If Google or Apple returns to the browser instead of the app, copy the redirect Expo reports and allowlist that exact URL.
6. Copy the publishable key into `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.

On iOS and Android, Google and Apple open an in-app browser (`useSSO`). On the web they use a full-page redirect, because the SQLite headers (`Cross-Origin-Opener-Policy: same-origin`) would otherwise sever the OAuth popup from this window. Email and password, and email codes, are custom screens in the app.

Sessions on a phone are stored with Clerk's `expo-secure-store` token cache (iOS Keychain, Android Keystore). On the web the same cache uses `localStorage`, because SecureStore is not available there.

### 2. Connect Clerk to Supabase

Use Clerk's native Supabase integration. Do not create a Clerk JWT template. That older integration is deprecated.

1. In the Clerk Dashboard open [Connect with Supabase](https://dashboard.clerk.com/setup/supabase) and activate the integration. This adds `role: "authenticated"` to session tokens and shows your Clerk Frontend API domain, like `https://<your-instance>.clerk.accounts.dev`.
2. In the Supabase Dashboard go to **Authentication → Sign In / Providers** (or **Third-party auth**), add **Clerk**, and paste that domain.
3. For the Supabase CLI or local stack, set the same domain in `supabase/config.toml`:

```toml
[auth.third_party.clerk]
enabled = true
domain = "your-instance.clerk.accounts.dev"
```

The app passes the Clerk session token to supabase-js with the `accessToken` option (`session.getToken()` with no template). Supabase checks that JWT itself. Row Level Security reads the user id from `auth.jwt() ->> 'sub'`.

### 3. Create the Supabase project and run migrations

1. Create a project at [supabase.com](https://supabase.com).
2. Copy the project URL and the anon or publishable key into `.env`.
3. Apply the migrations in `supabase/migrations`, in filename order. `20261203120000_till_book.sql` creates the book. `20261204120000_tip_outs_and_pooled_days.sql` adds tip-outs and pooled days.

With the CLI, from this repo:

```bash
bunx supabase link --project-ref <project-ref>
bunx supabase db push
```

Or paste each migration into the Supabase SQL editor and run it once, in filename order. If the first migration is already applied, run only `20261204120000_tip_outs_and_pooled_days.sql`.

The first migration creates `shifts`, `tip_entries`, and `receipts`. The second adds `tip_outs` (bartender, host, busser, support amounts on a shift) and `service_days` (a pooled flag and the user's share for one calendar date). `user_id` defaults to the Clerk subject and policies limit every row to that id. Receipt photos go in a private Storage bucket named `receipts`, at `{clerk user id}/{entry id}.jpg`, with storage policies that only allow that folder.

### 4. Run the app

Set the three variables, then:

```bash
bun install
bun run web
```

Sign up with email, or with Google or Apple. The book behind the sign-in screen is the same Today, Shifts, Summary, Scan, and tip-out flow as before. Settings shows the account and signs out.

## Run on the web

```bash
bun install
bun run web
```

The app is served at [http://localhost:43123](http://localhost:43123).

## Run on iOS

### Expo Go

```bash
bunx expo start --go
```

Scan the QR code with Expo Go for SDK 58. Logging, shifts, summaries, and receipt photos work. The first receipt read downloads an English OCR model. After that, the model is cached. The book is on the phone even when the network drops, and it syncs when Supabase is configured.

### Development build

Apple Vision needs a development build. Expo Go does not include that native module.

```bash
bun run ios
```

That script runs `expo run:ios`. It needs macOS and Xcode, and it installs a development client. `bun run android` runs `expo run:android` the same way. The iOS dev client can also be built in the cloud with `bunx eas-cli build --platform ios --profile development`. Expo Go is `bunx expo start --go`. With `expo-dev-client` installed, `bunx expo start` opens a development build. In the dev build, scanning uses Apple Vision offline and falls back to Tesseract if Vision cannot read the photo. `expo-text-extractor` is an autolinked Expo module (Apple Vision on iOS, ML Kit on Android) and does not ship a config plugin. The production build compiles it through autolinking.

## Ship to TestFlight

Run these on your machine, logged into the Expo account `effinrich`. TestFlight takes a store build. `bunx eas-cli build --platform ios` uses the `production` profile when you leave off `--profile`. That profile is store distribution, bumps the iOS build number from EAS (`cli.appVersionSource` is `remote`), and loads the `production` environment variables. Bun is the package manager on every profile (`bun` in `eas.json`, and `bun.lock` in the repo).

The iOS bundle id is `com.effinrich.till`. Change `expo.ios.bundleIdentifier` in `app.json` if it should be something else, then use that same string for the Apple App ID and the Clerk iOS app. The Expo project is already linked: `extra.eas.projectId` in `app.json` is the id `eas init` wrote. Leave that value as it is.

1. Install dependencies and log in to Expo.

```bash
bun install
bunx eas-cli login
```

2. The project id is already in `app.json`. Run this only if `extra.eas.projectId` is missing:

```bash
bunx eas-cli init
```

3. Create the three public keys in each EAS environment. Replace the placeholders with your own values. Do not commit them. Visibility has to be `plaintext` so the client bundle can read them. `eas env:create` is still accepted. Current EAS CLI prints that it is deprecated and that `eas env:set` takes the same flags.

```bash
# development
bunx eas-cli env:create --environment development --name EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY --value "pk_test_replace_me" --visibility plaintext
bunx eas-cli env:create --environment development --name EXPO_PUBLIC_SUPABASE_URL --value "https://your-project-ref.supabase.co" --visibility plaintext
bunx eas-cli env:create --environment development --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "your-anon-or-publishable-key" --visibility plaintext

# preview
bunx eas-cli env:create --environment preview --name EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY --value "pk_test_replace_me" --visibility plaintext
bunx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value "https://your-project-ref.supabase.co" --visibility plaintext
bunx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "your-anon-or-publishable-key" --visibility plaintext

# production (this is what the TestFlight build embeds)
bunx eas-cli env:create --environment production --name EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY --value "pk_live_replace_me" --visibility plaintext
bunx eas-cli env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value "https://your-project-ref.supabase.co" --visibility plaintext
bunx eas-cli env:create --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "your-anon-or-publishable-key" --visibility plaintext
```

Use the same value in more than one environment by repeating `--environment`, if one Clerk app and one Supabase project back all three. Confirm production before building:

```bash
bunx eas-cli env:list --environment production
```

4. Build the iOS app.

```bash
bunx eas-cli build --platform ios
```

The first build asks you to sign in with the Apple Developer account. Let EAS create the distribution certificate and the App Store provisioning profile, and accept Sign in with Apple when it offers to enable that capability. The account holder has to have accepted the latest Apple Developer Program agreement, or Apple rejects the signing step.

5. Upload that build to App Store Connect.

```bash
bunx eas-cli submit --platform ios
```

Choose the build from the previous step. The first submit asks for an Apple ID or an App Store Connect API key. It can create the App Store Connect record for `com.effinrich.till`. Do not put an App Store Connect app id in `eas.json` until you have one. `submit.production` is empty so the CLI asks on your machine.

6. Add the internal tester. After Apple finishes processing the build, open [App Store Connect](https://appstoreconnect.apple.com) → Till → **TestFlight** → **Internal Testing**. Create an internal group if you need one, then add the tester. An internal tester has to already be a user on the App Store Connect team (**Users and Access**) before that list shows them. They install Till from the TestFlight app on the phone. Internal testing does not go through Beta App Review.

`ios.config.usesNonExemptEncryption` is `false` (HTTPS only, through the system), so the build should not sit on Missing Compliance. Clerk still has to allow `till://sso-callback` and the bundle id before sign-in works in this build. That setup is in [Accounts and cloud sync](#accounts-and-cloud-sync).

## Demo data and the sample receipt

Open Settings and choose **Load a demo week**. That replaces the book on this device with shifts at The Copper Tap and Halden Room, including an open shift today.

**Scan the sample receipt** runs the same pipeline as the camera on `assets/samples/copper-tap-receipt.png`. The receipt’s subtotal is $39.00 and the tip is $8.00. Suggested percentages on the slip are ignored.

Regenerate the image and the app icon with:

```bash
python3 scripts/render-assets.py
```

## Tests

```bash
bun run test
bun run typecheck
bun run lint
```

`bun run test` parses receipt text and runs Tesseract on the sample image, then checks that sales and tip prefill as $39.00 and $8.00.

## Receipt reading

Copy `.env.example` to `.env` only if you want to change the engine. No key is required for the defaults. Keys are read from `EXPO_PUBLIC_*` variables and are never written into source.

| `EXPO_PUBLIC_OCR_ENGINE` | Behavior |
| --- | --- |
| `auto` (default) | Web uses Tesseract in the browser. iOS and Android try Apple Vision or ML Kit, then Tesseract, then a cloud endpoint if one is set. |
| `tesseract` | Always Tesseract. On iOS this runs in a hidden WebView, including inside Expo Go. |
| `native` | Apple Vision on iOS, ML Kit on Android. Requires a development build. |
| `cloud` | POST the photo to `EXPO_PUBLIC_OCR_ENDPOINT`. |

Cloud request:

```json
{ "imageBase64": "<jpeg>", "mimeType": "image/jpeg" }
```

Cloud response:

```json
{ "text": "recognized text" }
```

If `EXPO_PUBLIC_OCR_API_KEY` is set, it is sent as `Authorization: Bearer <key>`.

On the web, Tesseract processes the image in the browser. The first scan downloads the English model from jsDelivr (about a few megabytes). The image itself is not uploaded. In Expo Go on iOS, the same library runs inside a hidden WebView and also needs that first download.

The parser lives in `src/ocr/parseReceipt.ts`. It looks for a subtotal (or the total minus tax), a tip or service charge, and ignores suggested tip percentages. The confirm screen is where you fix anything it misread.

## Data

`src/data/repository.ts` is the only persistence API the screens use. The on-device book is SQLite (`till.db`) through `expo-sqlite`, on web as well as iOS. Web SQLite needs `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`. The dev server sets those headers, and the Expo Router plugin in `app.json` sets them for hosting.

If SQLite cannot open in the browser, the app uses the same repository interface over `localStorage`.

When the Supabase variables are set, `createSyncedRepository` keeps that local book as the cache. Reads come from the device. Writes land locally first, then an outbox uploads them and pulls everyone else's changes. Last write wins by `updated_at`. If the first pull finds rows that exist only on this device, Till asks before uploading them. Declining keeps those rows on the device; later edits, and new checks, still sync. The first account that signs in on a phone claims the pre-account book stored there.

Receipt bytes are not stored in Postgres. The `receipts` table is metadata. The JPEG is in the private `receipts` bucket.

Amounts are integer cents. A shift’s end time can pass midnight: it is stored as minutes after the start date’s midnight.

## What the screens do

- **Today** is the tip-out. It opens on today’s tips, sales, and tip percent. One tap switches to the current shift or a custom time range, and Copy close-out puts the numbers on the clipboard.
- **Shifts** creates a shift (date, start, end, role, venue) and shows that shift’s tips, sales, tip percent, and hourly rate.
- **Summary** shows day, week, and month totals, a tip chart, and hourly rate when shift times exist. Weeks start on Monday.
- **Scan** opens the camera, reads the receipt, and prefills a check for you to confirm.
- **Log a tip** is the same form, with camera or library attached when you want a photo.

## Limitations

- This environment is Linux, so the iOS app was not launched here. The Vision path and the Clerk native token cache are wired and typechecked; they run on a device. Sign-in against a live Clerk instance needs the keys above.
- Google and Apple have to be enabled on the Clerk instance, and the redirect URLs have to be allowlisted, or those buttons return an error from Clerk.
- The first OCR on web or in Expo Go needs a network connection to fetch the English model.
- Receipt reading is English, and it expects a printed guest check rather than handwriting.
- Tip percent is total tips divided by total sales for the period, not an average of each check’s percent.
- Hourly rate uses the hours of shifts that overlap the period. A check with no shift still counts toward tips and sales, and it does not add hours.
- An open shift counts hours up to the current time. “On the clock” for a day also includes any earlier shift that runs past midnight into that day, so it can be longer than the shift you are still on.
