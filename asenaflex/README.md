# AsenaFlex

AsenaFlex is a Turkish-first community chat platform with accounts, servers, text channels, role permissions, invites, direct messages, and LiveKit voice rooms.

## Run locally

1. Create a PostgreSQL database.
2. Set `DATABASE_URL` and a long random `SESSION_SECRET`.
3. Install dependencies: `pip install -r requirements.txt`
4. Run: `uvicorn app:app --reload`

The application creates its schema on startup. For voice rooms, set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`. The key and secret must be stored as server-side environment variables and never placed in frontend code.

## Feature status

- Registration, login, logout, persistent sessions: implemented.
- PostgreSQL-backed servers, channels, members, invites, roles, messages and DMs: implemented.
- Text channel live updates: WebSocket with polling fallback.
- Voice-room token endpoint: implemented; requires LiveKit API credentials before voice can connect.
- Attachments, screen share/video, mobile push notifications, message search, rich embeds and production moderation tooling: not included in this initial release.
