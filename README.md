# DELUX HACK TOOLS

Turkish-first, defensive and local-first tool platform.

## Working modules
- HIRA SENTINEL: bounded, read-only HTTP GET inspection of security headers and TLS details for public URLs the operator owns or is authorized to assess.
- HTTP Header Inspector: selected response header inspection, using the same restricted GET endpoint.
- Local Network Notes: manual device inventory stored only in browser local storage. No network discovery.
- FPS Overlay Demo: measures this page's animation-frame rate only; it is not an overlay for other applications.
- Crosshair Studio: browser preview and PNG export.
- Mod Organizer: local mod list and notes; does not download or modify game files.

## Stack
- Frontend: React + Vite
- API: FastAPI + aiohttp
- Hosting: Render static site + free web service

## Local development
Frontend:
\`npm install\`
\`npm run dev\`

API:
\`python -m venv .venv\`
\`pip install -r backend/requirements.txt\`
\`uvicorn backend.main:app --reload\`

## API configuration
Set \`VITE_API_BASE_URL\` on the static-site build to the API service origin. If omitted, the app uses \`https://deluxhacktools-api.onrender.com\`.

## Safety and privacy
- API requests use GET only, no login, no form submission, no crawling, no port scanning, and no response-body download.
- The API rejects private, local, non-global IP targets and non-standard ports, validates redirect destinations, and applies per-IP rate limiting.
- Local tool records remain in browser local storage unless exported by the user.
- No account, admin, VIP, payment, or server-side user database is enabled in this version.
- Never commit API keys, credentials, or private user data.
