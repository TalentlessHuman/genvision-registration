# Genvision Registration Portal

Standalone individual-participant registration and admin analytics application for Genvision 2027.

## Registration workflow
- Every participant submits their own registration form.
- Participants first choose Individual or Group participation.
- Team name appears as the final, optional field only for Group participation.
- Group participants may leave it blank until the team name is decided.
- The backend normalizes team names (trims leading/trailing whitespace, collapses repeated spaces, and ignores letter case) and automatically groups matching registrations.
- The form collects full name, email, mobile, WhatsApp, gender, college/school, degree/current standard, branch/specialization, and consent.
- A participant email can be registered only once under the same normalized team name.

## Admin
- Participant and team counts, college/gender/degree/branch analytics.
- Team-wise grouped participant details, search, and Excel export.
- Admin APIs require authentication.

## Stack
Next.js 14 App Router, TypeScript, MongoDB/Mongoose, JWT (httpOnly cookie), Recharts and SheetJS.

## Local setup
1. Run `npm install`.
2. Copy `.env.example` to `.env.local`.
3. Set MongoDB URI, JWT secret, admin email and password.
4. Run `npm run dev`.

## Database
The app connects to the `genvision27` database and writes individual entries to a new `participantregistrations` collection. It does not read, modify, or delete the old `teamregistrations` collection used by the previous team-leader submission version. Existing old-format submissions will not appear in this revised dashboard unless separately migrated.

## Environment variables
- `MONGO_URI`: MongoDB Atlas connection URI.
- `JWT_SECRET`: signing secret for this portal's admin session.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`: admin login credentials.
- `CLIENT_ORIGIN`: optional.

## Connection check
With the development server running, open `http://localhost:3000/api/health`. A successful response confirms the app can connect to the `genvision27` database. On failure, the endpoint returns the connection diagnostic without exposing the MongoDB URI or credentials.

## Vercel deployment
Push to GitHub, import into Vercel, add environment variables in Project Settings → Environment Variables, then deploy.

## Authentication note
The portal currently has its own environment-variable admin login. Reusing the same email/password does not by itself create shared single sign-on with the existing Genvision application. The existing backend's actual authentication contract must be inspected and integrated to enable true shared SSO.

## Privacy
Only authorized administrators can list or inspect registrations. Public visitors can submit their own registration. Never expose database credentials or signing secrets in client-side variables.

## Genvision logo
The supplied official Genvision logo is included at `public/genvision-logo.png` and used in the public header and admin workspace.


### Local MongoDB DNS note
For `mongodb+srv://` URIs, `lib/db.ts` explicitly resolves the Atlas SRV and TXT records using a dedicated DNS resolver (Google DNS / Cloudflare DNS), then connects through the equivalent standard `mongodb://` seed-list URI. This avoids the Windows default-resolver `querySrv ECONNREFUSED` issue seen during local testing. If your network blocks external DNS on port 53, use another network or provide a standard non-SRV Atlas connection URI. The app uses the `genvision27` database and writes only to the `participantregistrations` collection.
