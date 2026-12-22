# FabriLink — Android app

The FabriLink marketplace as an Android app. It has the Buyer, Supplier and Admin portals and the product configurator pop-up, which lets you choose the section, colour and quality.

## 1. Run it on your phone (about 15 minutes the first time)

1. Install **Android Studio** (free) from https://developer.android.com/studio
2. Unzip this folder. In Android Studio choose **File → Open** and select the `FabriLink-Android` folder.
3. Wait while Android Studio downloads Gradle and the Android SDK. You need internet for this, and it only happens the first time. If it asks to "trust the project", say yes.
4. On your phone, turn on Developer options and USB debugging:
   - Go to **Settings → About phone** and tap **Build number** 7 times.
   - Go to **Settings → Developer options** and turn on **USB debugging**.
5. Connect the phone with a USB cable, pick it in the device list at the top, and press the green **Run ▶** button.

## 2. Make an APK file to share

**Build → Build App Bundle(s) / APK(s) → Build APK(s)**, then click **locate**.
The file is `app/build/outputs/apk/debug/app-debug.apk`. Send it to any Android phone and open it to install. The phone has to allow "Install unknown apps".

For the **Google Play Store**, use **Build → Generate Signed App Bundle / APK** instead. It creates a signing key; keep that key safe, because you need it for every update.

## 3. Demo mode vs live mode

- **Demo mode (default):** each phone keeps its own data and you pick a company to sign in, with no password. This is good for showing the app to someone.
- **Live mode:** every phone shares the same data, and people sign in with their **email and password** (Firebase Authentication). A supplier's new product appears for buyers, a buyer's RFQ reaches suppliers, and so on.

### Turn on live mode

1. Create a free project at https://console.firebase.google.com
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** (production mode).
4. **Firestore Database → Rules:** paste the contents of `firestore.rules` from this folder and press **Publish**.
5. **Project settings → Your apps → Web app (</>)** and copy the `firebaseConfig` values.
6. Paste them into `app/src/main/assets/www/config.js`, replacing `firebase: null`, then build the app again.

### Make yourself the admin

1. Open the app and create an account (any company name will do).
2. In the Firebase console go to **Firestore Database → Data → users**, open the document with your user ID (you can find it under **Authentication → Users**), and change `role` to `admin`.
3. Sign out and sign in again: you now get the Admin portal. On the first admin sign-in the app loads the starter sections, colours, companies, fabrics, RFQs and orders.

### How sign-in works

- **Create account:** a buyer or supplier enters their company details, email and password. Their business starts as *KYC pending* until an admin verifies it.
- **Sign in / Sign out**, and **Forgot password?**, which emails a reset link.
- Only an admin can verify or suspend a business, change catalog options, or make someone an admin. The Firestore rules enforce this, not just the app.
- A suspended business can't sign in.

> The rules for products, RFQs, bids, orders and messages let any signed-in member read and write them. Tighten them per collection before a public launch.

### Test locally without a Firebase project

With the Firebase CLI installed, run `firebase emulators:start --only auth,firestore --project demo-fabrilink` in this folder and add `emulator: { host: "127.0.0.1" }` to `config.js` next to a placeholder `firebase` config with `projectId: "demo-fabrilink"`.

## 4. Changing the app

All the screens are in `app/src/main/assets/www/index.html`. The native Android part is just `MainActivity.java`, which shows that page, handles the back button and keeps the app clear of the status bar.

| What | Where |
|---|---|
| App name | `app/src/main/res/values/strings.xml` |
| App icon | `app/src/main/res/mipmap-*/ic_launcher*.png` |
| Package ID (Play Store) | `applicationId` in `app/build.gradle` |
| Version for updates | `versionCode` / `versionName` in `app/build.gradle` |

## Notes

- In demo mode, login is a portal and company picker with no passwords. Live mode uses email and password.
- Payments are simulated. No money moves.
- The app needs Android 7.0 or newer.
- An iPhone version needs a Mac with Xcode. The same `www` folder can be wrapped there.
