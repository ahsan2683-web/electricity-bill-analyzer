# VoltLens — AI Meter & Tariff Intelligence

**VoltLens** is a Next.js web application for smart electricity bill scanning, multi-meter tracking, tariff spike alerts, and role-based analytics.

## Key Features

- **Strict Gemini Vision Bill Verification**: Rejects non-bill or unreadable images (`isBill: false`, `aiVerified: false`) without fabricating default numbers, and marks bills as **AI Analyzed** only when verified by Gemini (`aiVerified === true && source === "gemini"`).
- **Role-Based Auth & Redirects**:
  - Clean Sign-In screen on `/` for logged-out visitors (`Continue with Google` + optional server-configured Admin Sign-In).
  - Google OAuth callback routes `ADMIN_EMAILS` matches (`role === "admin"`) directly to `/admin` and standard users (`role === "user"`) to `/`.
  - Strict `403 Access Denied` RBAC protection on `/admin` and `/api/admin/overview`.
- **Tariff Intelligence Cards**:
  - Previous vs. Current bill `%` comparison with configurable Spike Alert threshold.
  - Weighted Next Month units & cost estimate with 200-unit slab watch.
  - Live Duplicate Period detector & warning.
- **Settings Page (`/settings`) & Slide-Over Drawer**:
  - Profile & role info, default AI language (`Roman Urdu` / `English`), client-side image compression presets (`Original`, `Balanced`, `Data Saver`), DISCO/city & monthly unit target, Light/Dark theme toggle, and CSV/JSON export.
- **Admin Console (`/admin`)**:
  - Overview of registered users & roles, saved bills, and persistent AI rejection logs.
- **Resilient Storage**:
  - Uses MongoDB (`MONGODB_URI`) when reachable, with an automatic local JSON fallback (`.data/local-db.json`) for offline local development.

## Environment Variables

Copy `.env.example` to `.env.local` and configure the required values (never commit `.env.local`):

```env
MONGODB_URI=
AUTH_SECRET=
AI_API_KEY=
AI_MODEL=gemini-3.5-flash-lite
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
ADMIN_EMAILS=
ADMIN_LOGIN_EMAIL=
ADMIN_LOGIN_PASSWORD_HASH=
ENABLE_DEMO_ROLE_SWITCH=false
BLOB_READ_WRITE_TOKEN=
```

- `ADMIN_EMAILS`: Comma-separated Google emails that automatically receive the `admin` role.
- `ADMIN_LOGIN_EMAIL` & `ADMIN_LOGIN_PASSWORD_HASH`: Optional server-side bcrypt credentials for `/api/auth/admin-login`.
- `ENABLE_DEMO_ROLE_SWITCH`: Always disabled in production (`NODE_ENV === "production"`), and `false` by default locally.

## Local Development

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Verification

```bash
npm run lint
npm run build
```

## Deployment

Import this repository on **Vercel**, configure your production environment variables (`AI_API_KEY`, `AI_MODEL`, `MONGODB_URI` pointing to MongoDB Atlas, `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAILS`), and deploy.
