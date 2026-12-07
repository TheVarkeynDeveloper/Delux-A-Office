# Security Policy

## Supported deployment

The active deployment follows the \`hfm-foundation\` branch.

## Reporting a vulnerability

Please do not publish exploitable details, personal data, session tokens, or credentials in public issues. Use GitHub's private vulnerability reporting flow for this repository when it is enabled. Include the affected component, impact, and a minimal reproduction that does not access other users' data.

## Authorized testing

Only test systems you own or have explicit permission to assess. Production checks should remain passive and rate-limited unless a separate written scope authorizes other testing.

## Secrets and user data

Never commit \`.env\` files, database URLs, signing keys, API tokens, session cookies, support attachments, or database exports. Rotate any credential suspected of exposure; deleting it from the current branch does not remove it from Git history.
