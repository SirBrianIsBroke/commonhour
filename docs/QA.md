# Commonhour verification

## Automated

`npm run verify` runs the same checks locally and in GitHub Actions:

- Formatting, lint, TypeScript checking, client build, and server compilation.
- 33 regression tests covering interval edges, ranking, breaks, local weekdays, overnight windows, New York spring/fall changes, Lord Howe half-hour transitions, quarter-hour offsets, and strict input bounds.
- Calendar escaping and UTF-8 folding; stable UID, UTC endpoints, CRLF, and tentative status.
- SQLite persistence across restart, repeat-save receipts, key conflicts, owner isolation, invalid-slot rejection, and proposal limits.
- HTTP cookie attributes, cross-site rejection, JSON/body limits, schema validation, authenticated-by-capability downloads, and throttling.
- A deterministic September/November 2026 clock-change proof in `artifacts/clock-proof.json`.
- Compiled-app smoke checks for the HTML, JavaScript asset, CSP, planning, notebook cookie, save/replay, and ICS response.

## Browser inspection

The production build was inspected in the in-app browser at 320, 390, 768, 1024, and 1280px viewport widths with no document-level horizontal overflow. Browser inspection is not an automated browser regression suite, and viewport checks are not a substitute for physical-device testing.

Checked: initial scenario; protected-break timeline; no-overlap scenario; repeated-hour decision and resolution; local UTC offsets; edited-brief stale state; refreshed result; proposal save; safe repeat save; saved history; page overflow and 16px mobile text/time/select inputs.

The timeline intentionally scrolls horizontally on narrow screens while the document stays within the viewport. Reduced-motion CSS disables smooth scrolling and decorative movement. All planning fields have labels; focus indicators and a skip link are provided.

ICS output was checked programmatically. Import behavior in individual versions of Apple Calendar, Outlook, and Google Calendar has not been manually tested. There is no live-calendar integration to certify.

All examples and screenshots use fictional people and entered working hours. No genuine calendar availability or production usage metrics are implied.
