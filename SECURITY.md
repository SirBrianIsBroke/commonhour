# Security and deployment notes

Commonhour is a local reference application. Use fictional meeting data. It is not an authenticated organization calendar or a hardened public scheduling service.

## Implemented boundaries

- Strict schema validation, supported durations, 2–6 participants, and a seven-day maximum search.
- A 20 KB JSON body limit, request-rate limits, and a 20-proposal per-notebook quota.
- Server-side recomputation before a suggestion becomes a stored proposal.
- Parameterized SQL, scoped reads, unique retry keys, and transactional writes.
- A random 256-bit notebook cookie with HttpOnly and SameSite=Strict. HTTPS configuration adds Secure.
- Origin and Fetch Metadata checks for browser POST requests; no cross-origin API access is configured. The Vite development origin is allowed only for the default loopback-style setup.
- No API caching; built assets receive a same-origin CSP plus framing, referrer, and content-type protections.
- React text rendering and calendar TEXT escaping, control-character removal, and UTF-8-aware folding.

The cookie is a bearer capability, not a logged-in identity. Anyone who has it can access that notebook. Database access also exposes these records and capabilities. The database is not encrypted by this application.

## Before any public deployment

Add real authentication and authorization, a retention/deletion policy, encrypted backups, monitoring, durable shared rate limits, and global storage quotas. A new cookie can create another notebook; the per-notebook limit is not an abuse prevention system. Review dependencies and the threat model for your environment.

The server binds to loopback. If intentionally exposing it through a reverse proxy, configure HTTPS and the exact `PUBLIC_ORIGIN`. Review proxy trust and client-IP handling before relying on per-IP limits. Browser CSRF defenses are not authentication for arbitrary HTTP clients.

Saved proposals persist until the operator deletes or rotates the database. A 30-day cookie lifetime does not erase stored data. There is no recovery workflow when that cookie is lost. Do not store confidential plans here.

The server does not fetch user-provided URLs, talk to calendar providers, accept email addresses, or send invitations. An exported ICS file contains the entered names, time zones, and meeting details. Treat that file as shareable only with its intended recipients.

If you find a vulnerability, please contact Brian through [his portfolio](https://www.brianbuitrago.com/) before publishing sensitive reproduction details.
