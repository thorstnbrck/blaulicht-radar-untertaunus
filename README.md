# Blaulicht-Radar Untertaunus · THW OV Heidenrod

Interne Terminübersicht und Einsatzplanung für Feste, Tage der offenen Tür und Jubiläen aller Hilfsorganisationen (Feuerwehr, THW, DRK, DLRG, ASB, Malteser) im Rheingau-Taunus / Untertaunus.

## Architektur: Git als Datenbank + Render + Wochen-Crawler

- **Datenbasis (`data/events.json`):** Alle Termine liegen direkt als JSON im Git-Repository – keine externe Datenbank nötig.
- **Node-Server (`server/index.mjs`):** Liefert die React-App aus und speichert Status-Änderungen, Notizen und neue Events direkt per GitHub API in `data/events.json` (mit `[skip ci]`, sodass kein unnötiger Rebuild ausgelöst wird). Gleichzeitig proxyt er den KI-Flyer/Text-Import sicher über deinen serverseitigen `GEMINI_API_KEY`.
- **Wöchentlicher Event-Crawler (`scripts/crawl-events.mjs` + `.github/workflows/weekly-crawl.yml`):** Durchsucht jeden Montag automatisch die Quellen aus `data/crawler-sources.json` nach neuen öffentlichen Blaulicht-Events im Untertaunus und ergänzt sie duplikatfrei in `data/events.json`, ohne bestehende OV-Status oder Notizen anzutasten.

## Setup auf GitHub & Render (3 Schritte)

1. **Repo auf GitHub pushen**
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Blaulicht-Radar Untertaunus"
   git branch -M main
   git remote add origin https://github.com/<DEIN-USER>/<DEIN-REPO>.git
   git push -u origin main
   ```

2. **GitHub Secret für den Wochen-Crawler setzen**
   - Im GitHub-Repo unter **Settings → Secrets and variables → Actions** das Secret `GEMINI_API_KEY` anlegen.
   - Der Crawler läuft jeden Montag um 06:00 UTC und lässt sich unter **Actions → Wöchentlicher Blaulicht-Event-Crawler → Run workflow** jederzeit manuell testen.

3. **Auf Render deployen (`render.yaml`)**
   - Bei Render **New → Blueprint** wählen und das GitHub-Repo verbinden (Render erkennt `render.yaml` automatisch).
   - Folgende Environment Variables auf Render setzen:
     - `OV_PIN`: 4-stelliger Bearbeitungs-PIN (Standard: `1953`)
     - `GEMINI_API_KEY`: dein Gemini API-Key (für KI-Import ohne Key im Browser)
     - `GITHUB_REPO`: z. B. `dein-user/blaulicht-radar-untertaunus`
     - `GITHUB_TOKEN`: GitHub Fine-grained Personal Access Token mit Berechtigung **Contents: Read and write** nur für dieses Repo

## Lokal starten

```bash
# 1. Production-Build erstellen & komplett über den Node-Server starten (wie auf Render)
npm run build
npm start
# -> http://localhost:3001

# 2. Oder im Entwicklungsmodus (Frontend + API parallel)
npm run dev:server   # Terminal 1 (Port 3001)
npm run dev          # Terminal 2 (Port 5173 mit /api-Proxy)

# 3. Crawler lokal testen (ohne data/events.json zu ändern)
npm run crawl:dry
```
