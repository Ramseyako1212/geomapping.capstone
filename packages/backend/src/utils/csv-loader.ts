import * as fs from 'fs';
import * as path from 'path';

// ── Types ────────────────────────────────────────────────────────────────────

/** Map of word → sentiment score (can be -2, -1, 0, +1, +2, etc.) */
export type SentimentLexicon = Map<string, number>;

/** Map of word → descriptive category (e.g. "Service Quality", "Payment") */
export type DescriptiveLexicon = Map<string, string>;

// ── Internal Cache ───────────────────────────────────────────────────────────

let _sentimentCache: SentimentLexicon | null = null;
let _descriptiveCache: DescriptiveLexicon | null = null;

// ── Helpers ──────────────────────────────────────────────────────────────────

function resolveDataPath(filename: string): string {
  // Works both in ts-node (src/) and compiled dist/
  return path.join(__dirname, '..', 'data', filename);
}

function parseCSV(filepath: string): string[][] {
  if (!fs.existsSync(filepath)) {
    console.warn(`[csv-loader] ⚠️  File not found: ${filepath}`);
    return [];
  }

  const raw = fs.readFileSync(filepath, 'utf-8');
  const lines = raw.split(/\r?\n/);

  // Skip header row (first line)
  return lines
    .slice(1)
    .map(line => line.split(',').map(cell => cell.trim()))
    .filter(cols => cols.length >= 2 && cols[0].length > 0);
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Load and cache the sentiment lexicon from sentiment_lexicon.csv.
 * Returns a Map<word, score> where score is a signed integer.
 */
export function getSentimentLexicon(): SentimentLexicon {
  if (_sentimentCache) return _sentimentCache;

  const filepath = resolveDataPath('sentiment_lexicon.csv');
  const rows = parseCSV(filepath);
  _sentimentCache = new Map<string, number>();

  for (const [word, scoreStr] of rows) {
    const score = parseFloat(scoreStr);
    if (!isNaN(score)) {
      _sentimentCache.set(word.toLowerCase(), score);
    }
  }

  console.log(`[csv-loader] ✅ Sentiment lexicon loaded — ${_sentimentCache.size} entries`);
  return _sentimentCache;
}

/**
 * Load and cache the descriptive lexicon from descriptive_lexicon.csv.
 * Returns a Map<word, category>.
 */
export function getDescriptiveLexicon(): DescriptiveLexicon {
  if (_descriptiveCache) return _descriptiveCache;

  const filepath = resolveDataPath('descriptive_lexicon.csv');
  const rows = parseCSV(filepath);
  _descriptiveCache = new Map<string, string>();

  for (const [word, category] of rows) {
    if (category) {
      _descriptiveCache.set(word.toLowerCase(), category);
    }
  }

  console.log(`[csv-loader] ✅ Descriptive lexicon loaded — ${_descriptiveCache.size} entries`);
  return _descriptiveCache;
}

/**
 * Preload both lexicons at startup so the first request isn't slow.
 */
export function preloadLexicons(): void {
  getSentimentLexicon();
  getDescriptiveLexicon();
}
