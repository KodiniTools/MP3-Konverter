# 🎵 MP3 Konverter

Vue-3-Anwendung von KodiniTools, die Audiodateien in MP3 oder AAC (.m4a) umwandelt.
Die Umwandlung läuft **auf dem Server** (`backend/server.js`, ffmpeg); im Browser laufen
nur Oberfläche, Vorhören und Speichern.

Öffentlich: https://kodinitools.com/mp3konverter/ (Landingpage) und `/mp3konverter/app/` (Anwendung).

## Funktionen

- Dateien hinzufügen per Auswahl, Ziehen, Strg+O oder Strg+V (Audio, höchstens 100 MB pro Datei, `MAX_FILE_MB` in `src/stores/converter.js`)
- Playliste mit Vorhören (Player-Leiste, Originaldatei im Browser)
- Ausgabe MP3 (LAME) oder AAC als .m4a, 128–320 kbps, immer 44,1 kHz Stereo
- Mehrere Dateien nacheinander; eine fehlerhafte Datei wird markiert, die übrigen laufen weiter; „Erneut versuchen“ wiederholt nur fehlgeschlagene
- „Speichern“ mit Speichern-unter-Dialog (Chrome/Edge) oder Download; danach wird das Ergebnis auf dem Server gelöscht
- Deutsch/Englisch, helles/dunkles Theme (globale Navigation)

## Entwicklung

```bash
npm install
npm run dev        # http://localhost:5173/mp3konverter/
npm test           # Vitest
npm run build
```

Backend (eigenes Paket, siehe `backend/README.md`):

```bash
cd backend && npm install
PORT=9009 node server.js
```

## Aufbau

```
src/
  views/LandingView.vue       Landingpage (/)
  views/ConverterView.vue     Anwendung (/app/), Tastenkürzel, Einfügen
  stores/converter.js         Dateien, Konvertierung, Ergebnisse, Fehler
  components/converter/       Upload, Playliste, Optionen, Fortschritt, Ergebnisse, Player
  locales/de.json, en.json    Texte (Sie-Form)
backend/
  server.js                   POST /api/convert, DELETE /api/converted/:name, /files
  test/cleanup.test.cjs       Integrationstest (mit test/ffmpeg-stub.sh lauffähig ohne ffmpeg)
```

## Datenschutz und Löschung (Code-Stand)

- Die hochgeladene Originaldatei wird direkt nach der Umwandlung gelöscht.
- Das Ergebnis wird gelöscht, sobald der Nutzer es speichert oder verwirft, eine neue Umwandlung startet oder die Seite verlässt, sonst nach `CONVERT_TTL_MS` (60 min), auch nach einem Server-Neustart.
- Bricht der Nutzer ab, beendet der Server ffmpeg und verwirft die Ausgabe.

## Lizenz

MIT Lizenz

## Autor

Dinko Ramić Kodini Tools kodinitools.com
