# HACKING FOR ME

A Turkish-first cyber tools directory and moderation platform foundation.

## Current status
This repository was empty at inspection. The initial foundation is being added on a dedicated `hfm-foundation` branch; the default `main` branch is kept as the untouched starting point.

## Stack
- Frontend: React + Vite
- Backend: FastAPI
- Database: PostgreSQL (configured later through environment variables)
- Deployment: static frontend + API service

## Local development
### Frontend
```bash
npm install
npm run dev
```

### Backend
```bash
python -m venv .venv
# activate the virtual environment
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload
```

## Security principles
- Never commit passwords, bot tokens, API keys, database URLs, or production user data.
- Passwords must be stored using a modern password hashing algorithm, never as readable text.
- Collect only data necessary for a clearly stated security purpose and retention period.
- Admin and developer actions must be audited.
- Developer access must be explicitly provisioned; it is not automatically granted based on claimed public office.
- Tool listings are moderated and limited to lawful, authorized defensive/security and benign game customization uses.

## Deployment
See `DEPLOYMENT.md`. Configure secrets in the hosting provider's environment settings, not in source files.
