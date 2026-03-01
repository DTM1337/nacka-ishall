# Nacka ishall – Allmänhetens åkning

Crawlar schemat från nacka.rbok.se med Playwright och visar det i en snygg mobilsajt.

## Kom igång

```bash
npm install
npm run setup        # Installerar Chromium (~170 MB)
node crawl.js        # Testa att det funkar
```

## Filer

| Fil | Beskrivning |
|-----|-------------|
| `crawl.js` | Öppnar sidan med riktig webbläsare, extraherar schema |
| `schedule.json` | Genereras av crawl.js, läses av index.html |
| `index.html` | Mobilsajten – öppna direkt i webbläsaren |

## Cron – 2 gånger per dygn (06:00 och 18:00)

```bash
crontab -e
```

Lägg till:
```
0 6,18 * * * cd /FULL/SÖKVÄG/nacka-ishall && node crawl.js >> crawl.log 2>&1
```

Ersätt `/FULL/SÖKVÄG/nacka-ishall` med den faktiska sökvägen.

## Visa sajten

Öppna `index.html` direkt i webbläsaren – ingen webbserver behövs.

Eller kör en lokal server:
```bash
npx serve .
```

## Felsökning

Om `schedule.json` saknar sessioner:
- Kolla `crawl.log` för felmeddelanden
- Rbok-sidan kan ha bytt struktur → kolla `rawText` i schedule.json
- Kör `node crawl.js` manuellt och se vad som loggas
