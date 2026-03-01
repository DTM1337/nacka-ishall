#!/usr/bin/env node
/**
 * crawl.js
 * Hämtar allmänhetens åkning från nacka.rbok.se med Playwright.
 * Sparar schedule.json som index.html läser.
 *
 * Cron (kl 06:00 och 18:00):
 *   0 6,18 * * * cd /path/to/nacka-ishall && node crawl.js >> crawl.log 2>&1
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const PAGE_URL = 'https://nacka.rbok.se/informationstavla?id=a4d7b5df-2c80-409f-ac9d-da8d6366284b';
const OUT_FILE = path.join(__dirname, 'schedule.json');

const DAYS_SV = ['Söndag','Måndag','Tisdag','Onsdag','Torsdag','Fredag','Lördag'];

async function crawl() {
  const log = (msg) => console.log(`[${new Date().toISOString()}] ${msg}`);

  log('Startar Playwright...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/121 Safari/537.36',
    locale: 'sv-SE',
    timezoneId: 'Europe/Stockholm',
  });
  const page = await context.newPage();

  // Fånga JSON-svar från API-anrop sidan gör
  let capturedSessions = null;

  page.on('response', async (response) => {
    const url = response.url();
    if (!url.includes('rbok.se')) return;
    const ct = response.headers()['content-type'] || '';
    if (!ct.includes('json')) return;
    try {
      const json = await response.json();
      log(`  JSON från: ${url.replace('https://nacka.rbok.se', '')}`);
      // Spara alla JSON-svar för analys
      if (!capturedSessions) capturedSessions = {};
      const key = url.split('/').pop().split('?')[0];
      capturedSessions[key] = json;
    } catch {}
  });

  log(`Laddar: ${PAGE_URL}`);
  await page.goto(PAGE_URL, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(2000);

  // Extrahera text från sidan
  const pageText = await page.evaluate(() => document.body.innerText);
  log(`Sidtext (${pageText.length} tecken):\n${pageText.slice(0, 500)}`);

  // Extrahera alla synliga tider från DOM
  const domData = await page.evaluate(() => {
    const results = [];

    // Försök hitta tider i alla element
    const allText = document.body.innerHTML;

    // Hitta alla element med tidformat HH:MM
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    const timePattern = /\b([0-2]?\d:[0-5]\d)\b/;
    const dayPatterns = [
      /måndag/i, /tisdag/i, /onsdag/i, /torsdag/i,
      /fredag/i, /lördag/i, /söndag/i,
    ];

    while ((node = walker.nextNode())) {
      const text = node.textContent.trim();
      if (timePattern.test(text) || dayPatterns.some(p => p.test(text))) {
        const parent = node.parentElement;
        results.push({
          text,
          tag: parent?.tagName,
          class: parent?.className,
          id: parent?.id,
        });
      }
    }

    // Hämta hela HTML-strukturen för tabeller/listor
    const tables = Array.from(document.querySelectorAll('table')).map(t => t.outerHTML);
    const lists = Array.from(document.querySelectorAll('ul, ol')).map(l => l.outerHTML.slice(0, 500));

    return { textNodes: results, tables, lists };
  });

  log(`DOM: ${domData.textNodes.length} textnoder med tider/dagar`);
  if (domData.tables.length) log(`Tabeller: ${domData.tables.length}`);

  await browser.close();

  // Bygg schedule-objekt
  const schedule = {
    updatedAt: new Date().toISOString(),
    source: PAGE_URL,
    sessions: [],
    rawText: pageText,
    capturedApis: capturedSessions,
    domNodes: domData.textNodes.slice(0, 50),
  };

  // Parsea tider från sidtext
  const sessions = parseScheduleFromText(pageText);
  schedule.sessions = sessions;

  if (sessions.length === 0) {
    log('VARNING: Inga sessioner hittades i sidtexten. Kontrollera rawText i schedule.json');
  } else {
    log(`Hittade ${sessions.length} sessioner:`);
    sessions.forEach(s => log(`  ${DAYS_SV[s.dow]}: ${s.open}–${s.close}`));
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(schedule, null, 2), 'utf8');
  log(`Sparad: ${OUT_FILE}`);
}

function parseScheduleFromText(text) {
  const sessions = [];
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  const DAY_MAP = {
    'måndag': 1, 'tisdag': 2, 'onsdag': 3, 'torsdag': 4,
    'fredag': 5, 'lördag': 6, 'söndag': 0,
    'mån': 1, 'tis': 2, 'ons': 3, 'tor': 4, 'fre': 5, 'lör': 6, 'sön': 0,
  };

  const timeRe = /(\d{1,2}[:.]\d{2})\s*[-–—]\s*(\d{1,2}[:.]\d{2})/;
  const normalizeTime = t => t.replace('.', ':').replace(/^(\d):/, '0$1:');

  let currentDow = null;

  for (const line of lines) {
    const lower = line.toLowerCase();

    // Kolla om raden nämner en dag
    for (const [dayName, dow] of Object.entries(DAY_MAP)) {
      if (lower.includes(dayName)) {
        currentDow = dow;
        break;
      }
    }

    // Kolla om raden innehåller ett tidsintervall
    const match = line.match(timeRe);
    if (match && currentDow !== null) {
      sessions.push({
        dow: currentDow,
        open: normalizeTime(match[1]),
        close: normalizeTime(match[2]),
      });
    }
  }

  return sessions;
}

crawl().catch(err => {
  console.error(`[${new Date().toISOString()}] FEL:`, err.message);
  process.exit(1);
});
