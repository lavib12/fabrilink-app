# FabriLink: notes for Claude

B2B marketplace for surplus garment fabric in Bangladesh. The owner writes in Banglish;
reply in Banglish, in plain words.

This repository is **public**. Never commit passwords, keys, connection strings, or
anyone's phone number or email.

## Parts

- `backend/`: Django REST API, live on Render at `https://fabrilink-backend.onrender.com/api/v1`
- `mobile/`: Expo app (Android APK, also runs on web). This is the app people use.
- `frontend/`: older React web app
- `docs/mail-script.gs`: Google Apps Script that sends password reset emails

## Set up a new PC (Windows PowerShell)

Needs Git, Python 3.12 and Node.js. Clone the `live` branch; `main` on GitHub is an
old, unrelated upload. Use a short path such as `C:\FabriLink`, because some package
paths are too long for Windows otherwise.

```powershell
git clone -b live https://github.com/lavib12/fabrilink-app.git C:\FabriLink
cd C:\FabriLink
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements\development.txt
Copy-Item .env.example .env
cd mobile
npm ci
```

Local database with demo data: `python manage.py migrate`, then `python manage.py seed_demo`
(run in `backend/` with the venv's Python). Demo logins are in `README.md`; they are for
local use, and the live server has different passwords.

## Check a change

- Backend, in `backend/`: `..\.venv\Scripts\python.exe -m pytest -q` and `-m ruff check .`
- Mobile, in `mobile/`: `npx tsc --noEmit` and `npx jest`
- New text goes in both `mobile/src/i18n/en.json` and `bn.json`; a test checks this.

## Deploy

- **Server:** pushing to the `live` branch deploys to Render, so `git push origin live` goes
  straight to real users. Run the tests first. `build.sh` runs the migrations.
- **APK:** from `mobile/`, signed in to the owner's Expo account (`npx eas-cli login`):

  ```powershell
  $env:EAS_NO_VCS='1'; $env:EAS_PROJECT_ROOT=(Get-Location).Path
  npx eas-cli@latest build --platform android --profile preview
  ```

## How the live server is set up

- Database: Neon free Postgres (moved from Render's expiring one on 2026-12-07).
  `DATABASE_URL` is set by hand on Render.
- Reset emails: Render's free plan blocks SMTP, so the server calls the Apps Script in
  `docs/mail-script.gs` (`MAIL_WEBHOOK_URL`, `MAIL_WEBHOOK_SECRET` on Render). The limit is
  about 100 emails a day. Admins can also read open codes in the app.
- Showcase accounts (`seed_showcase`, runs on every deploy and only adds what is missing):
  seller1/2/3 and buyer at `fabrilink.com.bd`. They and the seeded demo accounts take their
  password from `DEMO_USER_PASSWORD` on Render, the admin from `DEMO_ADMIN_PASSWORD`; a
  change applies at the next deploy. If these were made easy for a demo, make them strong
  again afterwards: an admin can read reset codes and change the payment accounts.
- Secrets live only in Render's Environment tab. The owner pastes them there.
- Push notifications go through Expo's push service (`backend/apps/notifications`). Android
  needs Firebase project `fabrilink-dad5f`: its FCM V1 key is uploaded on expo.dev
  (Credentials), and `mobile/google-services.json` is git-ignored but sent to EAS through
  `mobile/.easignore`. On a new PC, download that file again from the Firebase console.
  Push code is native, so it needs a new APK (app version 1.1.0+); never send it by OTA to 1.0.0.
- bKash, Nagad and bank transfer are manual (Send Money plus transaction ID). Checkout hides
  each one until an admin saves its account under "Payment receiving accounts".

## Where things stand (2026-12-20)

Done and live: photos that match each fabric, colour swatch for listings without photos,
edit / remove / put back a listing, forgot password with emailed code, return to the
product after login. The latest APK is v7 (app version 1.1.0, with push notifications).

Left for the owner:

1. Save the bKash/Nagad receiving number in the app as admin.
2. Decide whether the two test-looking listings ("Seller-wSes-Ccn5-y2kN" and "Seller")
   should be removed from the catalog.
