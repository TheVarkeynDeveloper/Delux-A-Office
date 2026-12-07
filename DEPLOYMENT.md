# Deployment

## Frontend — Render Static Site
- Repository: `TheVarkeynDeveloper/Delux-A-Office`
- Branch: `hfm-foundation`
- Build command: `npm install && npm run build`
- Publish directory: `dist`
- Build variable: `VITE_API_BASE_URL=https://deluxhacktools-api.onrender.com`

## API — Render Web Service
- Runtime: Python
- Root directory: repository root
- Build command: `pip install -r backend/requirements.txt`
- Start command: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
- Health path: `/health`

Required environment variables:
- `DATABASE_URL` — Neon Postgres connection string.
- `JWT_SECRET` — random secret, at least 40 characters.
- `FRONTEND_ORIGIN` — exact static-site origin.
- `COOKIE_SECURE=true` — HTTPS-only session cookie.

Optional one-time role provisioning:
- `BOOTSTRAP_ACCOUNTS_JSON` accepts a JSON array of username/password/role objects. Passwords must be at least 16 characters. Remove this variable after the accounts have been created successfully; do not put credentials in source control or logs.

## Support desk
- Support tables are created automatically at API startup in the existing Neon database.
- Tickets and replies are private to the requester and the admin/developer support team.
- Image attachments are stored privately in PostgreSQL (JPEG, PNG, WebP only; up to 3 per message, 2 MB each, 5 MB total).
- New tickets and requester replies create in-app notifications for admin and developer accounts. Staff replies and status changes notify the requester.
- Notifications are currently in-app only; email and browser push delivery are not configured.

## Release scope
Member registration and role-checked login are implemented. Public registration can create member accounts only; elevated roles require owner-side provisioning. Admins can view accounts and update other users' roles through server-side authorization. The last administrator and the current administrator are protected. Developer accounts receive a technical status area. Billing, moderation workflows, email verification, and password reset are not implemented yet. Do not advertise those features as available.

Render's free API instance may sleep while idle; its first request can take longer to wake it.
