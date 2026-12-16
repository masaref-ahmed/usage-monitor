# Usage Monitor (متابعة)

Employee phone usage monitoring for company-owned Android phones.

- `server.js` — Node HTTP server: device reports API, live screen frame relay, company dashboard.
- `dashboard.html` — the company dashboard (Arabic, RTL).

## Run

```
node server.js
```

Env: `PORT` (default 8080), `DATA_FILE` (default `./data.json`), `ADMIN_CODE` (default `ADMIN-2026`).

## API

- `POST /api/report` — device usage report (JSON).
- `POST /api/screen?c=CODE&d=DEVICE` — one JPEG frame (live screen).
- `GET  /api/screen?c=CODE&d=DEVICE` — latest frame.
- `GET  /api/summary?c=CODE` — dashboard data.
- `POST /api/admin` — create a company code (`{adminCode, action:"create-company", code, name}`).
- `GET  /api/health`

## Android app

App package `com.mutabaa.monitor`: shows the employee that the phone is monitored, collects per-app usage
(UsageStats permission), posts it every 15 minutes, and shares the screen only after the employee approves
Android's screen-capture prompt. No messages, photos, locations or keystrokes are collected.
