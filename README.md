# DELUX HACK TOOLS

Turkish-first, defensive and local-first tool platform.

## Working modules
- **HIRA SENTINEL:** bounded, read-only HTTP GET inspection of security headers and TLS details for public URLs the operator owns or is authorized to assess.
- **HTTP Header Inspector:** selected response header inspection using the same restricted GET endpoint.
- **Local Network Notes:** manual device inventory stored only in browser local storage. No network discovery.
- **FPS Overlay Demo:** measures this page's animation-frame rate only; it is not an overlay for other applications.
- **Crosshair Studio:** browser preview and PNG export.
- **Mod Organizer:** local mod list and notes; it does not download or modify game files.

## Stack
- Frontend: React + Vite
- API: FastAPI + aiohttp
- Database: Neon Postgres
- Hosting: Render static site + web service

## Local development

Frontend:
```bash
npm install
npm run dev
```

API:
```bash
python -m venv .venv
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload
```

## API configuration
- `VITE_API_BASE_URL`: frontend build-time API origin. If omitted, the app uses the Render API URL.
- `DATABASE_URL`: Neon Postgres connection string.
- `JWT_SECRET`: random secret with at least 40 characters.
- `FRONTEND_ORIGIN`: exact frontend origin, for example `https://deluxhacktools.onrender.com`.
- `COOKIE_SECURE=true`: secure, HttpOnly session cookie over HTTPS.

The browser sends an authenticated JSON POST to the inspection API. The API then makes only bounded GET requests to the submitted public target. It does not submit forms, log in, crawl, scan ports, or read response bodies.

## Accounts and roles
- Public registration creates **member** accounts only.
- VIP, Admin, and Developer roles must be provisioned by the owner; users cannot grant themselves elevated roles.
- Admin accounts can list users and change another account's role through server-authorized endpoints; the last admin and the current admin account are protected.
- Developer accounts see a technical status area. Billing, email verification, and password-reset workflows are not part of this release.
- Two-factor authentication and CAPTCHA are intentionally disabled in this version.

## Support desk
- Authenticated members and VIPs can open, track, and reply to support tickets.
- Tickets include a subject, category, priority, message, and up to three private image attachments per message (JPEG/PNG/WebP, 2 MB each).
- Admin and developer accounts share a protected support inbox with unread in-app notifications, search, status/priority controls, and reply threads.
- New tickets and member replies notify staff; staff replies and status changes notify the requester.
- Email and browser push delivery are not configured in this release.

## Safety and privacy
- The inspection endpoint requires an authenticated session and explicit authorization confirmation.
- Private/local IP ranges, non-standard ports, and unsafe redirect destinations are rejected.
- Passwords are stored as Argon2 hashes; browser sessions use signed, HttpOnly cookies.
- Local tool records remain in browser local storage unless the user exports them.
- Never commit API keys, credentials, or private user data.


## Additional production safeguards
- API responses include no-store caching, CSP isolation for JSON endpoints, HSTS, frame protection, MIME sniffing protection, and a strict referrer policy.
- The API applies a per-client process-local limit of 180 requests per minute and rejects request bodies over 6 MiB. Network speed-test routes have a separate 8-request-per-minute limit.
- These application limits reduce abuse but are not a substitute for edge DDoS mitigation. Render documents automatic DDoS protection for hosted services.
- The frontend uses a restrictive Content Security Policy and a strict referrer policy. Static-site response headers such as `X-Frame-Options` and `Strict-Transport-Security` must also be configured in the Render Static Site dashboard.


## DELUX GAME ARENA
- Yalnızca 2D oyun üretir; AI çıktısı Phaser 3.90 Canvas renderer veya yerel 2D Canvas ile sınırlandırılır.
- Oyun üretimi sırasında modelden gelen gerçek HTML/JavaScript kaynak kodu SSE üzerinden terminal görünümüne aktarılır; sahte kod akışı veya yerel şablon fallback'i yoktur.
- AI oyun üretimi için API servisinde `GAME_AI_API_KEY` zorunludur; isteğe bağlı `GAME_AI_BASE_URL` ve `GAME_AI_MODEL` ile OpenAI uyumlu sağlayıcı seçilebilir.
- Oyun projeleri kullanıcı hesabına Postgres'te kaydedilir. ZIP dışa aktarma gerçek `index.html`, `src/game.js`, `src/style.css`, `game-config.json` ve `README.md` dosyalarını üretir.
- Üretilen oyunlar ağ erişimi kapalı, izole iframe sandbox içinde çalışır. Phaser CDN betiği için oyun önizlemesinde yalnızca jsDelivr izinlidir.


## Proxy Monitor UI
The Proxy Operations page includes the orange neon live health dashboard, protocol-level aggregate latency metrics, manual refresh, and automatic refresh.
