# Kindle-Dashboard (Kalender + Wetter)

Rendert alle 30 Minuten per GitHub Actions ein Graustufen-PNG (Google Kalender + Open-Meteo-Wetter)
und veröffentlicht es auf GitHub Pages. Das jailbroken Kindle holt das Bild per *Online Screensaver*.

## Einrichten
1. Neues GitHub-Repo anlegen, diesen Ordner hochladen.
2. **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions**
   - Secret `ICS_URL`: Google Kalender → Einstellungen des Kalenders → „Geheime Adresse im iCal-Format".
   - (optional) Variables `CITY`, `LAT`, `LON` (Standard: Bonn).
4. **Actions → „Dashboard rendern" → Run workflow**. Danach ist das Bild unter
   `https://<user>.github.io/<repo>/dashboard.png` erreichbar.
5. Auf dem Kindle (Online Screensaver): diese URL eintragen, Intervall z. B. 30 Min.

## Lokal testen
    npm install
    npm run demo                       # Beispieldaten -> public/dashboard.png
    ROTATE=0 OUT=vorschau.png node render.js --demo   # unrotiert, zum Ansehen

`ROTATE=90` (Standard) dreht das Bild für ein im Querformat aufgestelltes Kindle; bei falscher Richtung `ROTATE=270`.

## Datenschutz
GitHub Pages ist öffentlich erreichbar: Wer die URL kennt, sieht die Termintitel. Bei sensiblen Terminen
den Titel in `render.js` durch „Termin" ersetzen oder ein internes Hosting nutzen.
