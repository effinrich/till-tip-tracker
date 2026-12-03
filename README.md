# Till - Tip Tracker


A tip and sales book for servers and bartenders. Log cash and card tips, attach them to a shift, photograph a receipt, and close out the day. It runs in the browser and on iOS, and it keeps everything on the device. There is no account.

## Run on the web

```bash
npm install
npm run web
```

The app is served at [http://localhost:43123](http://localhost:43123).

## Run on iOS

### Expo Go

```bash
npx expo start
```

Scan the QR code with Expo Go for SDK 58. Logging, shifts, summaries, and receipt photos work. The first receipt read downloads an English OCR model. After that, the model is cached. The photo and the amounts stay on the phone.

### Development build

Apple Vision needs a development build. Expo Go does not include that native module.

```bash
npx expo run:ios
```

That command needs macOS and Xcode. In the dev build, scanning uses Apple Vision offline and falls back to Tesseract if Vision cannot read the photo. The same module uses ML Kit on Android.

## Demo data and the sample receipt

Open Settings and choose **Load a demo week**. That replaces the book on this device with shifts at The Copper Tap and Halden Room, including an open shift today.

**Scan the sample receipt** runs the same pipeline as the camera on `assets/samples/copper-tap-receipt.png`. The receipt’s subtotal is $39.00 and the tip is $8.00. Suggested percentages on the slip are ignored.

Regenerate the image and the app icon with:

```bash
python3 scripts/render-assets.py
```

## Tests

```bash
npm test
npm run typecheck
npm run lint
```

`npm test` parses receipt text and runs Tesseract on the sample image, then checks that sales and tip prefill as $39.00 and $8.00.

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

`src/data/repository.ts` is the only persistence API the screens use. The default implementation is SQLite (`till.db`) through `expo-sqlite`, on web as well as iOS. Web SQLite needs `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`. The dev server sets those headers, and the Expo Router plugin in `app.json` sets them for hosting.

If SQLite cannot open in the browser, the app uses the same repository interface over `localStorage`. A sync backend can implement `TillRepository` later without changing the screens.

Amounts are integer cents. A shift’s end time can pass midnight: it is stored as minutes after the start date’s midnight.

## What the screens do

- **Today** is the tip-out. It opens on today’s tips, sales, and tip percent. One tap switches to the current shift or a custom time range, and Copy close-out puts the numbers on the clipboard.
- **Shifts** creates a shift (date, start, end, role, venue) and shows that shift’s tips, sales, tip percent, and hourly rate.
- **Summary** shows day, week, and month totals, a tip chart, and hourly rate when shift times exist. Weeks start on Monday.
- **Scan** opens the camera, reads the receipt, and prefills a check for you to confirm.
- **Log a tip** is the same form, with camera or library attached when you want a photo.

## Limitations

- This environment is Linux, so the iOS app was not launched here. The Vision path is wired and typechecked; it runs in an iOS development build.
- The first OCR on web or in Expo Go needs a network connection to fetch the English model.
- Receipt reading is English, and it expects a printed guest check rather than handwriting.
- Tip percent is total tips divided by total sales for the period, not an average of each check’s percent.
- Hourly rate uses the hours of shifts that overlap the period. A check with no shift still counts toward tips and sales, and it does not add hours.
- An open shift counts hours up to the current time. “On the clock” for a day also includes any earlier shift that runs past midnight into that day, so it can be longer than the shift you are still on.
