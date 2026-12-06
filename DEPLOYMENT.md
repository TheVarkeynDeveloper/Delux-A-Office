# Deployment notes

## Frontend (Render Static Site)
- Branch: \`hfm-foundation\`
- Build: \`npm install && npm run build\`
- Publish directory: \`dist\`
- Set build-time environment variable \`VITE_API_BASE_URL\` to the API origin.

## API (Render Web Service)
- Runtime: Python
- Build: \`pip install -r backend/requirements.txt\`
- Start: \`uvicorn backend.main:app --host 0.0.0.0 --port $PORT\`
- Root directory: repository root
- Free instances may sleep when idle; first API request can be slow.

## Launch scope
This is a working utility release, not a production membership or payment platform. Accounts, roles, admin moderation, VIP billing, persistent user database, and email/Telegram workflows are not enabled. Do not collect passwords or payment details until those features are implemented, tested, and reviewed.
