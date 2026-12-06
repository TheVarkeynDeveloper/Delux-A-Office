# Deployment checklist

The repository currently contains a frontend preview and a minimal FastAPI health API. It is not a production-ready membership platform yet.

## Frontend
- Build command: `npm ci && npm run build`
- Publish directory: `dist`
- Configure the API base URL as a hosting environment variable when the API integration is added.

## Backend
- Build/install: `pip install -r backend/requirements.txt`
- Start: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
- Add PostgreSQL only after defining migrations and backup/retention policy.

## Before public launch
- Add database migrations and tested authentication.
- Hash passwords with Argon2id or bcrypt; never display or store plaintext passwords.
- Add email verification, rate limits, secure cookies/session rotation, CSRF protection where applicable, and MFA for privileged accounts.
- Implement server-side role checks for Developer, Admin, Moderator, VIP and Member.
- Add audit logs for privileged actions; restrict access to security logs and define retention.
- Add privacy notice, data minimization, deletion/export workflows, and jurisdiction-appropriate legal review.
- Keep Telegram bot tokens and all credentials in host secret storage, never in Git.
- Review every tool submission before publication; block credential theft, malware, unauthorized access and multiplayer cheating tools.
- Test backups, restore procedures, access control and deployment rollback.
