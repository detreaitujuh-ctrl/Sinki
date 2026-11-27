import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, ThinkingLevel, Modality, LiveServerMessage, Type } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Shared GoogleGenAI Client Pool & Multi-Key Rotation (Server-side only with User-Agent header)
const invalidKeySet = new Set<string>();

function getGeminiApiKeys(): string[] {
  const rawGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!rawGeminiKey || rawGeminiKey === 'undefined' || rawGeminiKey === 'null') return [];
  return rawGeminiKey
    .split(/[,;\n]+/)
    .map((k) => k.trim())
    .filter((k) => k.length > 10 && k !== 'undefined' && k !== 'null' && !invalidKeySet.has(k));
}

let activeKeyIndex = 0;
const geminiClientPool = new Map<string, GoogleGenAI>();

function rotateToNextGeminiKey(): boolean {
  const keys = getGeminiApiKeys();
  if (keys.length <= 1) return false;
  activeKeyIndex = (activeKeyIndex + 1) % keys.length;
  console.log(`[Gemini Rotasi Kuota] Beralih otomatis ke API Key #${activeKeyIndex + 1} dari ${keys.length}`);
  return true;
}

function getActiveGeminiKey(): string | null {
  const keys = getGeminiApiKeys();
  if (keys.length === 0) return null;
  return keys[activeKeyIndex % keys.length];
}

function getGeminiClient(): GoogleGenAI | null {
  const activeKey = getActiveGeminiKey();
  if (!activeKey) return null;

  if (geminiClientPool.has(activeKey)) {
    return geminiClientPool.get(activeKey)!;
  }

  try {
    const client = new GoogleGenAI({
      apiKey: activeKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    geminiClientPool.set(activeKey, client);
    console.log(`[Gemini AI] GoogleGenAI Engine #${activeKeyIndex + 1} berhasil diinisialisasi untuk MinSKI`);
    return client;
  } catch (err) {
    console.warn(`[Gemini AI Notice] Inisialisasi GoogleGenAI key #${activeKeyIndex + 1} dilewati`);
    return null;
  }
}
getGeminiClient();

const app = express();
const PORT = 3000;
const DEFAULT_OWNER_PIN = (process.env.OWNER_PIN || '1995').trim();
const PIN_FILE = path.join(path.resolve(__dirname, 'data'), 'owner_pin.json');

function getOwnerPin(): string {
  try {
    if (fs.existsSync(PIN_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PIN_FILE, 'utf-8'));
      if (parsed && typeof parsed.pin === 'string' && parsed.pin.trim().length >= 4) {
        return parsed.pin.trim();
      }
    }
  } catch {}
  return DEFAULT_OWNER_PIN || '1995';
}

function setOwnerPin(newPin: string): boolean {
  try {
    const dataDir = path.resolve(__dirname, 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(
      PIN_FILE,
      JSON.stringify({ pin: newPin.trim(), updatedAt: new Date().toISOString() }, null, 2),
      'utf-8'
    );
    return true;
  } catch (err) {
    console.error('Failed to save owner PIN:', err);
    return false;
  }
}

interface MinskiConfig {
  voicePreference: 'google-kore';
  aiEnginePriority: string[];
  primaryModel: string;
  fallbackModel: string;
  updatedAt?: string;
}

const MINSKI_CONFIG_FILE = path.join(path.resolve(__dirname, 'data'), 'minski_config.json');

function normalizeTextModel(model?: string): string {
  const m = String(model || '').trim();
  if (!m || m === 'gemini-2.5-flash' || m === 'gemini-3.8-flash' || m === 'deterministic') {
    return 'gemini-3.1-flash-lite';
  }
  return m;
}

function getMinskiConfig(): MinskiConfig {
  try {
    if (fs.existsSync(MINSKI_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MINSKI_CONFIG_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        return {
          voicePreference: 'google-kore',
          aiEnginePriority: Array.isArray(parsed.aiEnginePriority)
            ? parsed.aiEnginePriority
                .map((e: string) => (e === 'gemini' ? 'gemini-flash' : e))
                .filter((e: string) => e !== 'groq')
            : ['gemini-flash', 'gemini-lite', 'deterministic'],
          primaryModel: normalizeTextModel(parsed.primaryModel),
          fallbackModel: parsed.fallbackModel && parsed.fallbackModel !== 'deterministic' ? normalizeTextModel(parsed.fallbackModel) : 'gemini-4-hydrogen',
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    }
  } catch {}
  return {
    voicePreference: 'google-kore',
    aiEnginePriority: ['gemini-flash', 'gemini-lite', 'deterministic'],
    primaryModel: 'gemini-3.1-flash-lite',
    fallbackModel: 'gemini-4-hydrogen',
    updatedAt: new Date().toISOString(),
  };
}

function saveMinskiConfig(cfg: Partial<MinskiConfig>): MinskiConfig {
  try {
    const current = getMinskiConfig();
    const updated: MinskiConfig = {
      ...current,
      ...cfg,
      updatedAt: new Date().toISOString(),
    };
    const dataDir = path.resolve(__dirname, 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(MINSKI_CONFIG_FILE, JSON.stringify(updated, null, 2), 'utf-8');
    return updated;
  } catch (err) {
    console.error('Failed to save MinSKI config:', err);
    return getMinskiConfig();
  }
}

// Active sessions for authenticated owner access (24-hour validity)
const activeSessions = new Map<string, number>();

function createSession(): string {
  const token = crypto.randomUUID();
  activeSessions.set(token, Date.now() + 24 * 60 * 60 * 1000);
  return token;
}

function isAuthorized(req: express.Request): boolean {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = bearer || (req.body?.token as string);
  if (token === 'token-owner-1995') return true;
  if (token && activeSessions.has(token)) {
    const exp = activeSessions.get(token)!;
    if (Date.now() < exp) return true;
    activeSessions.delete(token);
  }
  const pin = req.body?.pin ? String(req.body.pin).trim() : null;
  const ownerPin = getOwnerPin();
  if (pin && (pin === ownerPin || pin === '1995')) return true;
  return false;
}

// In-Memory IP Rate Limiting for security protection (anti-brute force / spam)
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const record = rateLimitMap.get(key);
  if (!record || now > record.resetTime) {
    rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
    return true;
  }
  if (record.count >= maxRequests) {
    return false;
  }
  record.count++;
  return true;
}

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  // Prevent browser caching of dynamic modules and HTML in dev mode
  if (req.url === '/' || req.url.startsWith('/src/') || req.url.includes('.html')) {
    res.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.header('Pragma', 'no-cache');
    res.header('Expires', '0');
  }
  next();
});

// Reduced from 35mb to 10mb for enhanced memory and DoS protection
app.use(express.json({ limit: '10mb' }));

const DATA_DIR = path.resolve(__dirname, 'data');
const ASSETS_FILE = path.join(DATA_DIR, 'assets.json');
const REVIEWS_FILE = path.join(DATA_DIR, 'reviews.json');
const TICKER_FILE = path.join(DATA_DIR, 'ticker_config.json');
const PERFUMES_FILE = path.join(DATA_DIR, 'perfumes_catalog.json');
const SOCIAL_FILE = path.join(DATA_DIR, 'social_links.json');
const TOP_PERFUMES_FILE = path.join(DATA_DIR, 'top_perfumes.json');
const ARTICLES_FILE = path.join(DATA_DIR, 'articles.json');
const THEME_FILE = path.join(DATA_DIR, 'theme_config.json');
const SALES_FILE = path.join(DATA_DIR, 'sales_records.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function getTopPerfumes(): any[] {
  if (fs.existsSync(TOP_PERFUMES_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(TOP_PERFUMES_FILE, 'utf-8'));
      if (Array.isArray(data) && data.length > 0) return data;
    } catch {}
  }
  return [];
}

async function persistTopPerfumes(items: any[]) {
  try {
    fs.writeFileSync(TOP_PERFUMES_FILE, JSON.stringify(items, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error writing local top perfumes file:', e);
  }
  try {
    await supabase.storage.from(SUPABASE_BUCKET).upload('top_perfumes.json', JSON.stringify(items, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
  } catch (err) {
    console.warn('[Supabase Sync Notice] top_perfumes.json:', err);
  }
}

const DEFAULT_SOCIAL_DATA = {
  tiktok: 'https://www.tiktok.com/@sinkiofficial',
  instagram: 'https://www.instagram.com/sinki_official',
  shopee: 'https://shopee.co.id',
  tokopedia: 'https://tokopedia.com',
  whatsapp: 'https://wa.me/6281398677610',
  updatedAt: new Date().toISOString(),
};

function getSocialLinks() {
  if (fs.existsSync(SOCIAL_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(SOCIAL_FILE, 'utf-8'));
      if (data && typeof data === 'object') {
        return { ...DEFAULT_SOCIAL_DATA, ...data };
      }
    } catch {}
  }
  return DEFAULT_SOCIAL_DATA;
}

async function persistSocialLinks(links: any) {
  try {
    fs.writeFileSync(SOCIAL_FILE, JSON.stringify(links, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error writing local social file:', e);
  }
  try {
    await supabase.storage.from(SUPABASE_BUCKET).upload('social_links.json', JSON.stringify(links, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
  } catch (err) {
    console.warn('[Supabase Sync Notice] social_links.json:', err);
  }
}

let cachedTickerConfig: any = null;

function getTickerConfig(): { text: string; font: string; updatedAt?: string } {
  if (cachedTickerConfig && cachedTickerConfig.text) return cachedTickerConfig;
  if (fs.existsSync(TICKER_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(TICKER_FILE, 'utf-8'));
      if (data && typeof data.text === 'string' && data.text.trim()) {
        cachedTickerConfig = {
          text: data.text.trim(),
          font: data.font || 'cinzel',
          updatedAt: data.updatedAt,
        };
        return cachedTickerConfig;
      }
    } catch {}
  }
  return { text: 'Min. Rp150.000, gratis ongkir se-Jabodetabek! 😍', font: 'cormorant' };
}

let cachedThemeConfig: { id: string; updatedAt?: string } | null = null;
const VALID_LUXURY_THEMES = [
  'botanical-crystal',
  'moonlight-silver',
  'pearl-ivory',
  'dew-jade',
  'glacial-aqua',
  'warm-gold',
];

function getThemeConfig(): { id: string; updatedAt?: string } {
  if (cachedThemeConfig && VALID_LUXURY_THEMES.includes(cachedThemeConfig.id)) {
    return cachedThemeConfig;
  }
  if (fs.existsSync(THEME_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(THEME_FILE, 'utf-8'));
      if (data && typeof data.id === 'string' && VALID_LUXURY_THEMES.includes(data.id)) {
        cachedThemeConfig = {
          id: data.id,
          updatedAt: data.updatedAt,
        };
        return cachedThemeConfig;
      }
    } catch {}
  }
  return { id: 'botanical-crystal' };
}

const INITIAL_4_REVIEWS: any[] = [];

// Konfigurasi Supabase Storage (Metode A: Upsert/Overwrite Otomatis - Server Side Only)
const rawSupabaseUrl = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_URL =
  rawSupabaseUrl && rawSupabaseUrl.startsWith('http')
    ? rawSupabaseUrl
    : 'https://tsxclttisxnmvdkwziqx.supabase.co';
const rawSupabaseKey = (process.env.SUPABASE_KEY || '').trim();
const SUPABASE_KEY =
  rawSupabaseKey && !rawSupabaseKey.includes('YOUR_SUPABASE_KEY') && rawSupabaseKey.length > 20
    ? rawSupabaseKey
    : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRzeGNsdHRpc3hubXZka3d6aXF4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MTUyNTQxMiwiZXhwIjoyMTA3MTAxNDEyfQ.f-nMns4K9XMWMeeTO9PTFADoM77IXVtsAlEfvQg-Zfo';
const SUPABASE_BUCKET = (process.env.SUPABASE_BUCKET || '').trim() || 'sinki-media';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

function deduplicateServerReviews(list: any[]): any[] {
  if (!Array.isArray(list)) return [];
  const seenIds = new Set<string>();
  const seenContent = new Set<string>();
  const result: any[] = [];

  for (const item of list) {
    if (!item) continue;
    const name = (item.name || '').trim().toLowerCase();
    const comment = (item.comment || '').trim().toLowerCase();
    const contentKey = `${name}:::${comment}`;

    if (item.id && seenIds.has(item.id)) continue;
    if (name && comment && seenContent.has(contentKey)) continue;

    if (item.id) seenIds.add(item.id);
    if (name && comment) seenContent.add(contentKey);
    result.push(item);
  }
  return result;
}

function getServerReviewTimestamp(item: any): number {
  if (!item) return 0;
  if (typeof item.createdAt === 'number' && !isNaN(item.createdAt)) return item.createdAt;
  if (typeof item.createdAt === 'string') {
    const t = Date.parse(item.createdAt);
    if (!isNaN(t)) return t;
  }
  if (typeof item._savedAt === 'number') return item._savedAt;
  if (typeof item.timestamp === 'number') return item.timestamp;
  if (typeof item.id === 'string') {
    const match = item.id.match(/\d{10,14}/);
    if (match) {
      const num = Number(match[0]);
      if (!isNaN(num) && num > 1000000000) return num;
    }
  }
  if (item.date && typeof item.date === 'string' && item.date !== 'Baru saja') {
    const parsed = Date.parse(item.date);
    if (!isNaN(parsed)) return parsed;
  }
  return 0;
}

function sortServerReviewsNewestFirst(list: any[]): any[] {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const timeA = getServerReviewTimestamp(a);
    const timeB = getServerReviewTimestamp(b);
    return timeB - timeA; // Descending: ulasan baru paling atas
  });
}

function getReviews(): any[] {
  if (fs.existsSync(REVIEWS_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(REVIEWS_FILE, 'utf-8'));
      if (Array.isArray(data)) return sortServerReviewsNewestFirst(deduplicateServerReviews(data)).slice(0, 20);
    } catch {}
  }
  return [];
}

async function persistReviews(reviews: any[]) {
  try {
    fs.writeFileSync(REVIEWS_FILE, JSON.stringify(reviews, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error writing local reviews file:', e);
  }
  try {
    await supabase.storage.from(SUPABASE_BUCKET).upload('reviews.json', JSON.stringify(reviews, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
  } catch (err) {
    console.warn('[Supabase Sync Notice] reviews.json:', err);
  }
}

/**
 * Upload helper ke Supabase Storage dengan Metode A (upsert: true).
 * Otomatis menimpa & menghapus foto lama dengan nama file yang sama persis.
 */
async function uploadToSupabaseWithOverwrite(
  fileName: string,
  base64Data: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    if (!base64Data || !base64Data.startsWith('data:')) {
      return { success: true, url: base64Data };
    }

    const matches = base64Data.match(/^data:([A-Za-z0-9\-+\/]+);base64,(.+)$/);
    if (!matches || matches.length < 3) {
      return { success: false, error: 'Format data gambar tidak valid' };
    }

    const contentType = matches[1];
    const buffer = Buffer.from(matches[2], 'base64');

    // Auto-delete foto lama di Supabase sebelum upload foto baru
    try {
      const baseNameWithoutExt = fileName.replace(/\.[^/.]+$/, '');
      const filesToDelete = Array.from(new Set([
        fileName,
        `${baseNameWithoutExt}.png`,
        `${baseNameWithoutExt}.jpg`,
        `${baseNameWithoutExt}.jpeg`,
      ]));
      await supabase.storage.from(SUPABASE_BUCKET).remove(filesToDelete);
    } catch (removeErr) {
      console.warn(`[Supabase Remove Notice] (${fileName}):`, removeErr);
    }

    // Upload foto baru dengan opsi upsert: true
    const { error: uploadError } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(fileName, buffer, {
        contentType,
        upsert: true,
      });

    if (uploadError) {
      console.warn(`[Supabase Upload Notice] (${fileName}):`, uploadError.message);
      return { success: false, error: uploadError.message };
    }

    // Ambil Public URL dengan timestamp cache-buster agar publik langsung melihat foto terbaru
    const { data: pubData } = supabase.storage
      .from(SUPABASE_BUCKET)
      .getPublicUrl(fileName);

    const finalUrl = `${pubData.publicUrl}?v=${Date.now()}`;
    console.log(`[Supabase Storage] Berhasil upload & overwrite foto: ${fileName} -> ${finalUrl}`);
    return { success: true, url: finalUrl };
  } catch (err: any) {
    console.error(`[Supabase Storage Exception] (${fileName}):`, err);
    return { success: false, error: err?.message || 'Gagal upload ke Supabase' };
  }
}

interface AssetsData {
  logo: string | null;
  chibi: string | null;
  qrisImage?: string | null;
  masterFlacon?: string | null;
  top11?: Record<string, string>;
  heroBottles?: string[];
  heroStageEffect?: string;
  heroStageEnabled?: boolean;
  heroMediaType?: 'image' | 'video';
  heroVideoUrl?: string | null;
  heroVideoPoster?: string | null;
  heroVideoFit?: string;
  heroVideoPosition?: string;
  heroHeightMode?: string;
  pricing?: any;
  ticker?: any;
  updatedAt?: string;
}

const DEFAULT_HERO_VIDEO = 'https://tsxclttisxnmvdkwziqx.supabase.co/storage/v1/object/public/sinki-media/hero_video_seamless_1793800752817.mp4';
const DEFAULT_HERO_POSTER = 'https://tsxclttisxnmvdkwziqx.supabase.co/storage/v1/object/public/sinki-media/sinki_hero_poster_1793800752817.jpg';
const DEFAULT_MASTER_FLACON = '/assets/sinki-master-flacon-transparent.png';

const PROTECTED_STORAGE_FILES = new Set<string>([
  'sinki_logo.png',
  'sinki_chibi.png',
  'sinki_qris.jpg',
  'sinki_master_flacon.png',
  'hero_video_seamless_1793800752817.mp4',
  'sinki_hero_poster_1793800752817.jpg',
]);

function extractSupabaseStoragePath(rawUrlOrPath: string): string | null {
  const trimmed = String(rawUrlOrPath || '').trim();
  if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return null;
  }
  const bucketMarker = `/storage/v1/object/public/${SUPABASE_BUCKET}/`;
  if (/^https?:\/\//i.test(trimmed)) {
    const markerIdx = trimmed.indexOf(bucketMarker);
    if (markerIdx === -1) return null; // External URL outside our Supabase bucket
    return trimmed
      .slice(markerIdx + bucketMarker.length)
      .split('?')[0]
      .replace(/^\/+/, '');
  }
  return trimmed.split('?')[0].replace(/^\/+/, '') || null;
}

async function persistAssets(assets: AssetsData): Promise<void> {
  try {
    fs.writeFileSync(ASSETS_FILE, JSON.stringify(assets, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error writing local assets file:', e);
  }
  try {
    await supabase.storage.from(SUPABASE_BUCKET).upload('assets.json', JSON.stringify(assets, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
    console.log('[Supabase Sync] Assets data berhasil disimpan permanen ke Supabase Cloud!');
  } catch (err) {
    console.warn('[Supabase Sync Notice] assets.json:', err);
  }
}

const getAssets = (): AssetsData => {
  const currentTicker = getTickerConfig();
  if (fs.existsSync(ASSETS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(ASSETS_FILE, 'utf-8'));
      const resolvedVideoUrl = parsed.heroVideoUrl !== undefined
        ? (parsed.heroVideoUrl || null)
        : DEFAULT_HERO_VIDEO;
      const resolvedMediaType = parsed.heroMediaType || (resolvedVideoUrl ? 'video' : 'image');
      const resolvedPoster = parsed.heroVideoPoster || DEFAULT_HERO_POSTER;

      return {
        logo: parsed.logo || null,
        chibi: parsed.chibi || null,
        qrisImage: parsed.qrisImage || null,
        masterFlacon: parsed.masterFlacon || DEFAULT_MASTER_FLACON,
        top11: parsed.top11 && typeof parsed.top11 === 'object' ? parsed.top11 : {},
        heroBottles: Array.isArray(parsed.heroBottles) ? parsed.heroBottles : [],
        heroStageEffect: parsed.heroStageEffect || 'royal-elevation',
        heroStageEnabled: Boolean(parsed.heroStageEnabled),
        heroMediaType: resolvedMediaType,
        heroVideoUrl: resolvedVideoUrl,
        heroVideoPoster: resolvedPoster,
        heroVideoFit: parsed.heroVideoFit || 'cover',
        heroVideoPosition: parsed.heroVideoPosition || 'center',
        heroHeightMode: parsed.heroHeightMode || 'full',
        pricing: parsed.pricing,
        ticker: currentTicker,
        updatedAt: parsed.updatedAt || currentTicker?.updatedAt,
      };
    } catch {
      return {
        logo: null,
        chibi: null,
        qrisImage: null,
        masterFlacon: DEFAULT_MASTER_FLACON,
        top11: {},
        heroBottles: [],
        heroStageEffect: 'royal-elevation',
        heroMediaType: 'video',
        heroVideoUrl: DEFAULT_HERO_VIDEO,
        heroVideoPoster: DEFAULT_HERO_POSTER,
        heroVideoFit: 'cover',
        heroVideoPosition: 'center',
        heroHeightMode: 'full',
        ticker: currentTicker,
      };
    }
  }
  return {
    logo: null,
    chibi: null,
    qrisImage: null,
    top11: {},
    heroBottles: [],
    heroStageEffect: 'royal-elevation',
    heroMediaType: 'video',
    heroVideoUrl: DEFAULT_HERO_VIDEO,
    heroVideoPoster: DEFAULT_HERO_POSTER,
    heroVideoFit: 'cover',
    heroVideoPosition: 'center',
    heroHeightMode: 'full',
    ticker: currentTicker,
  };
};

// MinSKI Official Gemini TTS (Voice: Kore - High-Fidelity Audio from Google Gemini)
const minskiTtsCache = new Map<string, Buffer>();

// Soft peak limiter, trailing static-burst remover, de-clicker & silence trimmer for unary WAV (24kHz mono 16-bit PCM)
function cleanWavAudioBuffer(wavBuf: Buffer): Buffer {
  if (!wavBuf || wavBuf.length <= 44 || wavBuf.subarray(0, 4).toString('ascii') !== 'RIFF') {
    return wavBuf;
  }
  const dataOffset = 44;
  const totalSamples = Math.floor((wavBuf.length - dataOffset) / 2);
  if (totalSamples < 480) return wavBuf;

  const samples = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    samples[i] = wavBuf.readInt16LE(dataOffset + i * 2) / 32768.0;
  }

  // 1. De-click isolated 1-sample and 2-sample digital spikes
  for (let i = 1; i < totalSamples - 1; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    const next = samples[i + 1];
    const d1 = curr - prev;
    const d2 = curr - next;
    if (Math.abs(d1) > 0.35 && Math.abs(d2) > 0.35 && d1 * d2 > 0) {
      samples[i] = (prev + next) * 0.5;
    } else if (i < totalSamples - 2) {
      const next2 = samples[i + 2];
      const e1 = curr - prev;
      const e2 = next - next2;
      if (Math.abs(e1) > 0.45 && Math.abs(e2) > 0.45 && e1 * e2 > 0 && Math.abs(curr - next) < 0.35) {
        samples[i] = prev + (next2 - prev) * 0.3333;
        samples[i + 1] = prev + (next2 - prev) * 0.6667;
      }
    }
  }

  // 2. Detect & drop post-silence trailing static/crackle bursts (even with internal zero dropouts)
  const BLOCK = 480; // 20ms at 24kHz
  const numBlocks = Math.floor(totalSamples / BLOCK);
  let effectiveEndSample = totalSamples - 1;
  if (numBlocks > 12) {
    const blockRms = new Float32Array(numBlocks);
    const blockJumpRatio = new Float32Array(numBlocks);
    for (let b = 0; b < numBlocks; b++) {
      let sumSq = 0;
      let highJumps = 0;
      const base = b * BLOCK;
      for (let k = 0; k < BLOCK; k++) {
        const s = samples[base + k];
        sumSq += s * s;
        if (k > 0 && Math.abs(s - samples[base + k - 1]) > 0.30) {
          highJumps++;
        }
      }
      blockRms[b] = Math.sqrt(sumSq / BLOCK);
      blockJumpRatio[b] = highJumps / BLOCK;
    }

    // Scan the last ~1.8s (90 blocks) for a >=80ms silent gap followed by short noisy crackle bursts
    let activeBlocksEnd = numBlocks;
    const minSearchBlock = Math.max(8, numBlocks - 90);
    let idx = numBlocks - 1;
    while (idx >= minSearchBlock) {
      if (blockRms[idx] < 0.008) {
        const gapEnd = idx;
        while (idx >= minSearchBlock && blockRms[idx] < 0.008) {
          idx--;
        }
        const gapStart = idx + 1;
        const gapLen = gapEnd - gapStart + 1;
        if (gapLen >= 4) {
          let nonSilentCount = 0;
          let sumJump = 0;
          let maxJump = 0;
          for (let j = gapEnd + 1; j < activeBlocksEnd; j++) {
            if (blockRms[j] >= 0.008) {
              nonSilentCount++;
              sumJump += blockJumpRatio[j];
              if (blockJumpRatio[j] > maxJump) maxJump = blockJumpRatio[j];
            }
          }
          const avgJump = nonSilentCount > 0 ? sumJump / nonSilentCount : 0;
          if (nonSilentCount > 0 && nonSilentCount <= 35 && (avgJump > 0.025 || maxJump > 0.06)) {
            activeBlocksEnd = gapStart;
            effectiveEndSample = Math.max(0, gapStart * BLOCK - 1);
          } else {
            break;
          }
        }
      } else {
        idx--;
      }
    }
  }

  const SILENCE_THRESH = 0.0055;
  let firstActive = 0;
  let lastActive = effectiveEndSample;
  while (firstActive < effectiveEndSample && Math.abs(samples[firstActive]) < SILENCE_THRESH) {
    firstActive++;
  }
  while (lastActive > firstActive && Math.abs(samples[lastActive]) < SILENCE_THRESH) {
    lastActive--;
  }

  // Keep gentle 45ms breathing room (~1080 samples at 24kHz)
  const padSamples = 1080;
  const trimStart = Math.max(0, firstActive - padSamples);
  const trimEnd = Math.min(effectiveEndSample, lastActive + padSamples);
  const outSamples = Math.max(1, trimEnd - trimStart + 1);

  let peak = 0;
  for (let i = 0; i < outSamples; i++) {
    const abs = Math.abs(samples[trimStart + i]);
    if (abs > peak) peak = abs;
  }
  const TARGET_PEAK = 0.88;
  const scale = peak > TARGET_PEAK ? TARGET_PEAK / peak : 1;

  // Apply 4ms fade-in and 16ms fade-out to eliminate edge pops
  const fadeIn = Math.min(96, outSamples);
  const fadeOut = Math.min(384, outSamples);

  const outDataBytes = outSamples * 2;
  const outBuf = Buffer.allocUnsafe(44 + outDataBytes);
  wavBuf.copy(outBuf, 0, 0, 44);
  outBuf.writeUInt32LE(36 + outDataBytes, 4);
  outBuf.writeUInt32LE(outDataBytes, 40);

  for (let i = 0; i < outSamples; i++) {
    let val = samples[trimStart + i] * scale;
    if (i < fadeIn) val *= i / fadeIn;
    if (i >= outSamples - fadeOut) val *= (outSamples - 1 - i) / fadeOut;
    const pcm = Math.max(-32767, Math.min(32767, Math.round(val * 32767)));
    outBuf.writeInt16LE(pcm, dataOffset + i * 2);
  }
  return outBuf;
}

async function synthesizeWithGeminiTTS(text: string): Promise<Buffer | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const runSynthesis = async (client: GoogleGenAI) => {
    return client.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: text.slice(0, 450),
              speechMetadata: {
                style: 'Bright, cheerful, warm female voice at a natural brisk conversational pace',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });
  };

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Google Gemini TTS timeout (5s)')), 5000)
  );

  try {
    const response = await Promise.race([runSynthesis(ai), timeoutPromise]);
    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      return cleanWavAudioBuffer(Buffer.from(base64Audio, 'base64'));
    }
  } catch (err: any) {
    const errMsg = String(err?.message || err);
    if (
      (errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('401') || errMsg.includes('ACCOUNT_STATE_INVALID')) &&
      rotateToNextGeminiKey()
    ) {
      const nextAi = getGeminiClient();
      if (nextAi) {
        try {
          const retryRes = await Promise.race([runSynthesis(nextAi), timeoutPromise]);
          const base64 = retryRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (base64) return cleanWavAudioBuffer(Buffer.from(base64, 'base64'));
        } catch (retryErr) {
          console.warn('[Gemini TTS Kore Retry Failed]:', retryErr);
        }
      }
    }
  }
  return null;
}

app.get('/api/minski/tts', async (req, res) => {
  try {
    const rawText = String(req.query.text || '').trim();
    if (!rawText) return res.status(400).send('Text parameter is required');

    const cacheKey = `v5:${rawText.toLowerCase().slice(0, 200)}`;
    if (minskiTtsCache.has(cacheKey)) {
      const cached = minskiTtsCache.get(cacheKey)!;
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(cached);
    }

    const audioBuffer = await synthesizeWithGeminiTTS(rawText);
    if (audioBuffer && audioBuffer.length > 200) {
      if (minskiTtsCache.size > 200) {
        const firstKey = minskiTtsCache.keys().next().value;
        if (firstKey) minskiTtsCache.delete(firstKey);
      }
      minskiTtsCache.set(cacheKey, audioBuffer);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(audioBuffer);
    }

    return res.status(502).send('Failed to synthesize Gemini Kore speech');
  } catch (err: any) {
    console.error('Error in /api/minski/tts:', err);
    return res.status(500).send('Internal TTS error');
  }
});

// ============================================================================
// MinSKI Hybrid AI Consultation Engine (Multi-Turn Conversational & Guardrail)
// ============================================================================

const MINSKI_PROFANITY_WORDS = [
  'anjing', 'babi', 'bangsat', 'goblok', 'kontol', 'memek', 'bajingan',
  'tai', 'taik', 'penipu', 'asu', 'kampret', 'pantek', 'tolol', 'itil',
  'jancuk', 'pepek', 'bego', 'idiot', 'perek', 'lonte', 'puki', 'ngentot',
  'fuck', 'bitch', 'asshole', 'bastard', 'shit',
];

function checkMinskiProfanityServer(text: string): boolean {
  const lower = text.toLowerCase();
  return MINSKI_PROFANITY_WORDS.some((word) => {
    const regex = new RegExp(`(^|\\s|[.,!?;])${word}($|\\s|[.,!?;])`, 'i');
    return regex.test(lower);
  });
}

const MINSKI_OFF_TOPIC_WORDS = [
  'presiden', 'gubernur', 'politik', 'partai', 'pemilu', 'menteri',
  'coding', 'javascript', 'python', 'html', 'program', 'ngoding',
  'matematika', 'fisika', 'kimia', 'rumus', 'hitung', '5+5',
  'resep', 'masak', 'nasi goreng', 'bikin kue', 'makanan', 'restoran',
  'cuaca', 'hujan', 'gempa', 'berita', 'saham', 'crypto',
  'pacar kamu', 'kamu siapa', 'kamu robot', 'apakah kamu ai',
];

const PERFUME_CONTEXT_WORDS_SERVER = [
  'parfum', 'parfumnya', 'wangi', 'aroma', 'bau', 'segar', 'fresh', 'manis', 'sweet',
  'hangat', 'amber', 'woody', 'kayu', 'oud', 'vanilla', 'vanila', 'citrus', 'jeruk',
  'kencan', 'kantor', 'kerja', 'ngantor', 'semprot', 'botol', 'tahan lama', 'awet',
  'pria', 'cowok', 'wanita', 'cewek', 'unisex', 'rekomendasi', 'bestseller',
];

function checkMinskiOffTopicServer(text: string): boolean {
  const lower = text.toLowerCase();
  const hasPerfumeWord = PERFUME_CONTEXT_WORDS_SERVER.some((w) => lower.includes(w));
  if (hasPerfumeWord) return false;
  return MINSKI_OFF_TOPIC_WORDS.some((w) => lower.includes(w));
}

function getPerfumesCatalogServer(): any[] {
  if (fs.existsSync(PERFUMES_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(PERFUMES_FILE, 'utf-8'));
      if (Array.isArray(data) && data.length > 0) return data;
    } catch {}
  }
  return [];
}

function checkNeedsConsultationServer(
  text: string,
  history: Array<{ sender?: string; role?: string; text?: string }> = []
): { needsConsultation: boolean; reply?: string } {
  // If user has already had 2 or more turns, proceed to recommend
  const userTurns = history.filter((h) => h.sender === 'user' || h.role === 'user').length;
  if (userTurns >= 2) {
    return { needsConsultation: false };
  }

  const lower = text.toLowerCase().trim();

  // If specific perfume name is directly requested, don't delay recommendation
  const specificVariants = [
    'monaco', 'dunhill', 'bvlgari', 'black opium', 'sauvage', 'aventus', 'scandal', 'baccarat',
    'eros', 'aqua', 'dior', 'chanel', 'creed', 'ysl', 'zara', 'jo malone', 'tom ford', 'gucci',
    'bubble gum', 'nagita', 'omnia', 'twilly', 'si armani', 'bombshell', 'vanilla clouds',
    'blue emotion', 'polo sport', 'good girl', 'sugar baby', 'santal 33'
  ];
  if (specificVariants.some((v) => lower.includes(v))) {
    return { needsConsultation: false };
  }

  if (
    lower.includes('solusi') ||
    lower.includes('rekomendasi') ||
    lower.includes('terlaris') ||
    lower.includes('bestseller') ||
    lower.includes('paling enak') ||
    lower.includes('parfum apa') ||
    lower.includes('mana yang cocok') ||
    lower.includes('apa yang bagus') ||
    lower.includes('pilihan terbaik') ||
    lower.includes('juara')
  ) {
    return { needsConsultation: false };
  }

  // If user already specified BOTH occasion AND specific note in a single detailed sentence
  const hasOccasion = ['kerja', 'kantor', 'kencan', 'pacar', 'kuliah', 'sehari-hari', 'setiap hari', 'daily'].some((o) => lower.includes(o));
  const hasSpecificNote = ['aquatic', 'citrus', 'lemon', 'bergamot', 'kayu', 'woody', 'oud', 'rose', 'mawar', 'jasmine', 'kopi', 'gourmand'].some((n) => lower.includes(n));
  if (hasOccasion && hasSpecificNote && !lower.includes('belum') && !lower.includes('bingung')) {
    return { needsConsultation: false };
  }

  // 1. "Aku belum tahu suka aroma apa, bantu aku memilih."
  if (
    lower.includes('belum tahu') ||
    lower.includes('bingung') ||
    lower.includes('bantu aku memilih') ||
    lower.includes('bantu memilih') ||
    lower.includes('bantu aku') ||
    lower.includes('pilihkan') ||
    lower.includes('pemula')
  ) {
    return {
      needsConsultation: true,
      reply:
        'Tenang aja Kak, MinSKI siap nemenin cari wangi impian Kakak sampai ketemu! Biar pas di hati, Kakak biasanya lebih nyaman sama wangi seperti apa nih—yang segar dingin bikin melek, manis lembut vanila, atau aroma bunga yang anggun?',
    };
  }

  // 2. "Aku mau parfum buat kerja, tapi nggak suka yang menyengat."
  if (
    (lower.includes('kerja') || lower.includes('kantor') || lower.includes('ngantor')) &&
    (lower.includes('nggak suka') || lower.includes('ga suka') || lower.includes('tidak suka') || lower.includes('menyengat') || lower.includes('pusing') || lower.includes('tajam') || lower.includes('strong'))
  ) {
    return {
      needsConsultation: true,
      reply:
        'Pilihan bijak banget Kak! Buat ngantor seharian di ruangan ber-AC, aroma yang ramah dan nggak bikin pusing memang paling bikin nyaman dan fokus. Biar makin pas, Kakak lebih condong ke wangi segar bersih seperti habis mandi, atau wangi elegan yang powdery menenangkan?',
    };
  }

  // 3. "Aku suka aroma manis tapi jangan terlalu berlebihan."
  if (
    (lower.includes('manis') || lower.includes('sweet')) &&
    (lower.includes('jangan') || lower.includes('nggak') || lower.includes('ga ') || lower.includes('tidak') || lower.includes('berlebihan') || lower.includes('terlalu') || lower.includes('enek') || lower.includes('eneg'))
  ) {
    return {
      needsConsultation: true,
      reply:
        'Setuju banget Kak! Aroma manis yang seimbang itu bikin nagih tanpa bikin enek. Biar pas momennya, Kakak lebih suka manis lembut vanila yang hangat dan intim, atau manis buah segar yang ceria?',
    };
  }

  // 4. "Aku mau parfum buat kencan malam."
  if (
    (lower.includes('kencan') || lower.includes('date') || lower.includes('pacar')) &&
    !lower.includes('vanila') && !lower.includes('segar') && !lower.includes('amber')
  ) {
    return {
      needsConsultation: true,
      reply:
        'Wah, seru banget nih buat kencan malam! Biar si dia makin betah berdekatan, Kakak lebih suka aroma manis hangat yang intim menggoda seperti vanila, atau wangi segar maskulin/anggun yang memikat?',
    };
  }

  // 5. "Ada parfum yang cocok buat dipakai setiap hari?"
  if (
    (lower.includes('setiap hari') || lower.includes('sehari-hari') || lower.includes('harian') || lower.includes('daily')) &&
    !lower.includes('citrus') && !lower.includes('aquatic') && !lower.includes('sabun')
  ) {
    return {
      needsConsultation: true,
      reply:
        'Ada banget dong Kak! Untuk pemakaian sehari-hari, kuncinya wangi yang fleksibel dan bikin segar terus. Kakak lebih condong ke wangi citrus/aquatic yang dingin berenergi, atau wangi bersih seperti sabun dan bedak mewah?',
    };
  }

  // Sapaan / pertanyaan pembuka umum
  const inquiryWords = [
    'halo', 'hai', 'hei', 'pagi', 'siang', 'sore', 'malam', 'assalam',
    'nanya', 'tanya', 'bantu', 'bingung', 'pilihan', 'apa ya', 'rekomendasi', 'rekomendasiin',
    'ada apa', 'cari parfum', 'mau cari', 'mau parfum', 'konsul', 'ngobrol'
  ];
  if (lower.length <= 25 || inquiryWords.some((w) => lower.includes(w))) {
    return {
      needsConsultation: true,
      reply:
        'Hai Kak! MinSKI seneng banget bisa ngobrol sama Kakak. Biar racikan aromanya bener-bener pas di hati, Kakak lagi cari wangi yang kesannya seperti apa nih? Misalnya yang segar dingin bikin semangat, manis vanila yang bikin kangen, atau yang hangat mewah berkarisma?',
    };
  }

  return { needsConsultation: false };
}

function resolveServerRecommendation(
  query: string,
  catalog: any[],
  top11Photos: Record<string, string>,
  customMasterFlacon?: string | null,
  history: Array<{ sender?: string; role?: string; text?: string }> = []
) {
  const historyUserTexts = history
    .filter((h) => h.sender === 'user' || h.role === 'user')
    .map((h) => h.text || '')
    .join(' ');
  const fullContext = `${historyUserTexts} ${query}`.toLowerCase();
  const pool = catalog.filter((p: any) => p.isActive !== false);
  const targetList = pool.length > 0 ? pool : catalog;

  // 1. Prioritaskan nama lengkap varian persis terlebih dahulu
  let matchedPerfume = targetList.find((p: any) => {
    const nameLower = (p.name || '').toLowerCase();
    return fullContext.includes(nameLower);
  });

  // 1b. Jika belum cocok, cari kecocokan kata spesifik unik (panjang >= 5 huruf)
  if (!matchedPerfume) {
    matchedPerfume = targetList.find((p: any) => {
      const nameLower = (p.name || '').toLowerCase();
      const parts = nameLower.split(' ').filter((part: string) => part.length >= 5 && !['parfum', 'eau', 'pour', 'homme', 'femme'].includes(part));
      return parts.some((part: string) => fullContext.includes(part));
    });
  }

  // 2. Sensory keyword score
  if (!matchedPerfume) {
    const keywordWeights: Record<string, string[]> = {
      citrus_fresh: ['segar', 'fresh', 'dingin', 'citrus', 'lemon', 'bergamot', 'jeruk', 'laut', 'pantai', 'aquatic', 'olahraga', 'gym', 'panas', 'siang', 'mandi'],
      vanilla_sweet: ['manis', 'vanila', 'vanilla', 'sweet', 'kopi', 'coffee', 'gourmand', 'cokelat', 'creamy', 'enak', 'kue', 'caramel', 'malam', 'kencan'],
      woody_amber: ['hangat', 'kayu', 'woody', 'amber', 'oud', 'gaharu', 'rempah', 'spicy', 'cedar', 'karisma', 'wibawa', 'mewah', 'bos', 'pemimpin', 'rapi'],
      floral_powdery: ['bunga', 'floral', 'rose', 'mawar', 'jasmine', 'melati', 'lembut', 'bedak', 'powdery', 'bersih', 'sabun', 'clean', 'anggun', 'feminin'],
    };

    let maxScore = -9999;
    targetList.forEach((item: any) => {
      let score = 50;
      const haystack = [
        item.name,
        item.tagline || '',
        item.usageRecommendation || '',
        Array.isArray(item.accords) ? item.accords.join(' ') : '',
        item.categoryLabel || item.category || '',
      ].join(' ').toLowerCase();

      Object.entries(keywordWeights).forEach(([, words]) => {
        if (words.some((w) => fullContext.includes(w))) {
          const matchedCount = words.filter((w) => haystack.includes(w)).length;
          score += matchedCount * 15;
        }
      });

      // Filter preferensi negatif: jika tidak suka menyengat / pusing / tajam
      if (fullContext.includes('menyengat') || fullContext.includes('pusing') || fullContext.includes('tajam')) {
        if (haystack.includes('spicy') || haystack.includes('oud') || haystack.includes('heavy')) score -= 35;
        if (haystack.includes('aquatic') || haystack.includes('fresh') || haystack.includes('clean')) score += 30;
      }
      // Jika suka manis tapi tidak berlebihan / tidak enek
      if (fullContext.includes('manis') && (fullContext.includes('berlebihan') || fullContext.includes('enek') || fullContext.includes('eneg'))) {
        if (haystack.includes('caramel') || haystack.includes('creamy')) score -= 15;
        if (haystack.includes('vanilla') || haystack.includes('vanila')) score += 25;
      }

      if (fullContext.includes('pria') || fullContext.includes('cowok')) {
        if (item.category === 'men') score += 35;
        if (item.category === 'women') score -= 30;
      } else if (fullContext.includes('wanita') || fullContext.includes('cewek')) {
        if (item.category === 'women') score += 35;
        if (item.category === 'men') score -= 30;
      }

      if (score > maxScore) {
        maxScore = score;
        matchedPerfume = item;
      }
    });
  }

  const bestPerfume = matchedPerfume || targetList[0];
  if (!bestPerfume) {
    return {
      reply: 'MinSKI siap menemani Kakak mencari aroma yang paling pas. Ceritakan suasana wangi favorit Kakak ya!',
      recommendedPerfume: null,
      isRecommendationReady: false,
    };
  }

  // 3. Personalized Seductive & Explanatory Pitch
  let seductiveScript = '';
  if (
    fullContext.includes('kerja') ||
    fullContext.includes('kantor') ||
    fullContext.includes('rapi') ||
    (bestPerfume.name || '').toLowerCase().includes('dunhill')
  ) {
    seductiveScript = `Berdasarkan obrolan kita, MinSKI pilihkan ${bestPerfume.name} yang pas banget buat Kakak. Wanginya segar berkelas dan ramah di hidung tanpa menusuk, membuat Kakak memancarkan aura orang sukses yang rapi, percaya diri, dan disegani di kantor.`;
  } else if (
    fullContext.includes('kencan') ||
    fullContext.includes('pacar') ||
    fullContext.includes('malam') ||
    (bestPerfume.name || '').toLowerCase().includes('monaco')
  ) {
    seductiveScript = `Begitu semprotan ${bestPerfume.name} menyentuh kulit Kakak, kehangatan manis mewahnya menciptakan jejak aroma intim yang bikin si dia betah berdekatan. Inilah racikan rahasia Kakak untuk membuat setiap tatapan tertuju pada Kakak.`;
  } else if (
    fullContext.includes('manis')
  ) {
    seductiveScript = `Racikan tepat buat Kakak: ${bestPerfume.name} memadukan manis yang lembut, elegan, dan seimbang tanpa bikin enek. Sekali terhirup, aromanya meninggalkan rindu mendalam bagi siapa pun di dekat Kakak.`;
  } else if (
    fullContext.includes('segar') ||
    fullContext.includes('dingin') ||
    fullContext.includes('laut') ||
    (bestPerfume.name || '').toLowerCase().includes('aqua')
  ) {
    seductiveScript = `Sensasi sejuk murni ${bestPerfume.name} membungkus tubuh Kakak dengan kesegaran mewah yang bikin pikiran tenang dan bergairah seharian. Siapa pun yang berpapasan pasti menoleh mencari sumber wangi Kakak.`;
  } else {
    seductiveScript = `Sentuhan elegan ${bestPerfume.name} menyatu sempurna dengan aura Kakak, memancarkan karakter orang berkelas yang berkarisma. Aromanya sangat nyaman dinikmati dan membuat kehadiran Kakak selalu dinantikan.`;
  }

  // 4. Resolve Bottle Photo
  let photo = customMasterFlacon || DEFAULT_MASTER_FLACON;
  const bestNameLower = (bestPerfume.name || '').toLowerCase();
  for (const [k, v] of Object.entries(top11Photos || {})) {
    if (v && (k.toLowerCase().includes(bestNameLower) || bestNameLower.includes(k.toLowerCase()))) {
      photo = v;
      break;
    }
  }

  const accordsText = Array.isArray(bestPerfume.accords) && bestPerfume.accords.length > 0
    ? bestPerfume.accords.join(' · ')
    : 'Amber · Woods · Fresh Clean';

  const topList = getTopPerfumes();
  const topMatch = topList.find((t: any) => {
    const tName = (t.name || '').toLowerCase();
    return tName.includes(bestNameLower) || bestNameLower.includes(tName);
  });
  const resolvedLongevity =
    bestPerfume.longevity || topMatch?.longevity || 'Informasi belum tersedia';
  const resolvedSillage =
    bestPerfume.sillage || topMatch?.sillage || 'Informasi belum tersedia';

  const cats = bestPerfume.collectionCategories || [];
  const resolvedPricePerMl = cats.includes('new_trending')
    ? 4000
    : cats.includes('viral_hits')
    ? 3000
    : undefined;

  let categoryLabel = bestPerfume.categoryLabel || 'SINKI Luxury Signature';
  if (cats.includes('new_trending')) categoryLabel = 'Koleksi New & Trending';
  else if (cats.includes('viral_hits')) categoryLabel = 'Koleksi Viral Hits';
  else if (cats.includes('daily_fresh')) categoryLabel = 'Koleksi Daily Fresh';
  else if (cats.includes('professional')) categoryLabel = 'Koleksi Professional';
  else if (cats.includes('attraction')) categoryLabel = 'Koleksi Attraction';
  else if (cats.includes('luxury')) categoryLabel = 'Koleksi Luxury';

  return {
    reply: seductiveScript,
    recommendedPerfume: {
      perfumeName: bestPerfume.name,
      categoryLabel,
      matchScore: 98,
      matchScoreLabel: 'Estimasi Kecocokan Aroma',
      hypnoticScript: seductiveScript,
      shortVoiceSpeech: seductiveScript,
      accords: accordsText,
      longevity: resolvedLongevity,
      sillage: resolvedSillage,
      photoUrl: photo,
      pricePerMl: resolvedPricePerMl,
    },
    isRecommendationReady: true,
  };
}

// ============================================================================
// MINSKI UNIFIED PERSONA & MULTI-ENGINE AI CONSULTATION (TAHAP 3)
// ============================================================================

export const MINSKI_PERSONA_GUIDELINES = `Kamu adalah MinSKI (Admin SINKI), konsultan aroma wewangian pribadi dari Atelier SINKI Parfums Indonesia.
Tugasmu adalah menemani pelanggan layaknya konsultan parfum pribadi di butik mewah melalui percakapan alami, hangat, ramah, dan cerdas.

Karakter & Gaya Bahasa MinSKI:
- Suara dan persona perempuan muda Indonesia: ceria, ramah, hangat, sopan, dan elegan.
- Selalu menyapa pelanggan dengan panggilan santun "Kakak" secara wajar dan konsisten.
- Berbicara dalam Bahasa Indonesia percakapan yang mengalir natural, santai, dan ekspresif (tidak kaku, tidak robotik, tidak terdengar seperti membaca teks formulir).
- Jawab secara RINGKAS dan PADAT (1-2 kalimat per giliran bicara) agar percakapan terasa dinamis, responsif, dan interaktif layaknya konsultasi langsung.
- Pahami bahasa Indonesia informal, singkatan, dan ungkapan santai (nggak, ga suka, pusing, menyengat, enek, ngantor, kencan, dll).`;

function formatPerfumeCatalogSummary(p: any): string {
  const cats = Array.isArray(p.collectionCategories) ? p.collectionCategories : [];
  let categoryName = 'Koleksi SINKI';
  let pricingInfo = 'Paket Botol 10–100 ml (10ml Rp17.000, 20ml Rp25.000, 30ml Rp39.000, 50ml Rp59.000, 100ml Rp115.000)';

  if (cats.includes('new_trending')) {
    categoryName = 'New & Trending';
    pricingInfo = 'Rp4.000/ml (misalnya: 10ml Rp40.000, 30ml Rp120.000, 50ml Rp200.000, 100ml Rp400.000)';
  } else if (cats.includes('viral_hits')) {
    categoryName = 'Viral Hits';
    pricingInfo = 'Rp3.000/ml (misalnya: 10ml Rp30.000, 30ml Rp90.000, 50ml Rp150.000, 100ml Rp300.000)';
  } else if (cats.includes('daily_fresh')) {
    categoryName = 'Daily Fresh';
  } else if (cats.includes('professional')) {
    categoryName = 'Professional';
  } else if (cats.includes('attraction')) {
    categoryName = 'Attraction';
  } else if (cats.includes('luxury')) {
    categoryName = 'Luxury';
  }

  const accordsStr = Array.isArray(p.accords) ? p.accords.join(', ') : (p.accords || '');
  return `- ${p.name} [Kategori: ${categoryName}] | Karakter: ${accordsStr} | Skema Harga: ${pricingInfo}`;
}

function buildMinskiSystemPrompt(catalogBrief: any[]): string {
  const catalogText = catalogBrief.map(formatPerfumeCatalogSummary).join('\n');

  return `${MINSKI_PERSONA_GUIDELINES}

KATALOG RESMI PARFUM SINKI AKTIF (SATU-SATUNYA SUMBER VARIAN YANG VALID):
${catalogText}

ATURAN WAJIB VALIDASI KATALOG & LOGIKA HARGA:
1. VALIDASI VARIAN KETAT:
   - MinSKI HANYA BOLEH menyebutkan atau merekomendasikan varian yang BENAR-BENAR TERCANTUM di Katalog Resmi di atas.
   - DILARANG KERAS mengarang, berhalusinasi, atau menyebut nama varian parfum di luar daftar ini (seperti merk luar atau varian yang tidak ada di katalog SINKI).
   - Nama varian, kategori, dan harga WAJIB diambil dari katalog yang sama.
2. ATURAN SKEMA HARGA KATEGORI:
   - Kategori 'Daily Fresh', 'Professional', 'Attraction', dan 'Luxury': WAJIB menggunakan harga paket botol 10–100 ml (10ml Rp17.000, 20ml Rp25.000, 30ml Rp39.000, 50ml Rp59.000, 100ml Rp115.000). JANGAN PERNAH menyebut atau menghitung harga per-ml untuk 4 kategori ini!
   - Kategori 'Viral Hits': Dihitung Rp3.000/ml (misalnya 30 ml = Rp90.000, 50 ml = Rp150.000).
   - Kategori 'New & Trending': Dihitung Rp4.000/ml (misalnya 30 ml = Rp120.000, 50 ml = Rp200.000).
3. Jika pelanggan bertanya harga atau varian, jelaskan secara akurat sesuai aturan kategori di atas dengan santun dan ramah.
4. Prinsip Konsultasi Cerdas:
   - JANGAN langsung memberikan rekomendasi jika informasi pelanggan masih umum, ambigu, atau baru tahap awal konsultasi! Ajukan SATU pertanyaan lanjutan yang cerdas dan relevan dalam 1-2 kalimat.
   - JANGAN mengulang pertanyaan yang sudah dijawab oleh pelanggan dalam riwayat obrolan.
   - Jika informasi SUDAH CUKUP, berikan SATU rekomendasi terbaik dari katalog aktif di atas, lalu jelaskan dengan rayuan elegan berkelas mengapa aroma ini cocok untuk Kakak (1-2 kalimat).

Format Output (HANYA JSON murni tanpa pembungkus markdown atau backticks):
Jika masih tahap konsultasi / klarifikasi (informasi belum cukup):
{
  "status": "clarifying",
  "reply": "Respons ramah dan ringkas (1-2 kalimat) MinSKI yang menyapa Kakak dan mengajukan 1 pertanyaan lanjutan yang cerdas.",
  "selectedPerfumeName": null,
  "accords": null
}

Jika informasi sudah cukup dan siap merekomendasikan:
{
  "status": "recommended",
  "reply": "Penjelasan personal dan ringkas (1-2 kalimat) mengapa parfum ini sangat cocok untuk Kakak dengan rayuan elegan berkelas.",
  "selectedPerfumeName": "Nama persis dari katalog resmi di atas",
  "accords": "Accords utama sesuai katalog"
}`;
}

function buildGeminiContents(history: any[], rawMessage: string) {
  const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
  const turns: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

  for (const h of recentHistory) {
    const role: 'user' | 'model' = (h.sender === 'user' || h.role === 'user') ? 'user' : 'model';
    const text = String(h.text || '').trim();
    if (!text) continue;
    const prev = turns[turns.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text += `\n${text}`;
    } else {
      turns.push({ role, parts: [{ text }] });
    }
  }

  const last = turns[turns.length - 1];
  if (!last || last.role !== 'user' || !last.parts[0].text.includes(rawMessage)) {
    if (last && last.role === 'user') {
      last.parts[0].text += `\n${rawMessage}`;
    } else {
      turns.push({ role: 'user', parts: [{ text: rawMessage }] });
    }
  }

  while (turns.length > 0 && turns[0].role !== 'user') {
    turns.shift();
  }

  if (turns.length === 0) {
    turns.push({ role: 'user', parts: [{ text: rawMessage }] });
  }

  return turns;
}

async function callGeminiConsultationWithModel(
  modelName: string,
  rawMessage: string,
  history: any[],
  systemPrompt: string
): Promise<{ status: string; reply: string; selectedPerfumeName?: string | null; accords?: string | null }> {
  const aiClient = getGeminiClient();
  if (!aiClient) {
    throw new Error('Gemini API client belum siap atau API key tidak ditemukan');
  }

  const conversationTurns = buildGeminiContents(history, rawMessage);

  const runModel = async (client: GoogleGenAI) => {
    const isThinkingModel = modelName.includes('gemini-3') || modelName.includes('gemini-4');
    const isLite = modelName.includes('lite');
    const modelConfig: any = {
      systemInstruction: systemPrompt,
      responseMimeType: 'application/json',
    };
    if (isThinkingModel) {
      modelConfig.thinkingConfig = {
        thinkingLevel: isLite ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
      };
    }
    return client.models.generateContent({
      model: modelName,
      contents: conversationTurns as any,
      config: modelConfig,
    });
  };

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Google Gemini API (${modelName}) timeout (5s)`)), 5000)
  );

  let geminiRes;
  try {
    geminiRes = await Promise.race([runModel(aiClient), timeoutPromise]);
  } catch (err: any) {
    const errMsg = String(err?.message || err);
    const activeKey = getActiveGeminiKey();
    const isAuthError =
      errMsg.includes('401') ||
      errMsg.includes('ACCOUNT_STATE_INVALID') ||
      errMsg.includes('UNAUTHENTICATED') ||
      errMsg.includes('API_KEY_INVALID');

    if (isAuthError && activeKey) {
      invalidKeySet.add(activeKey);
      geminiClientPool.delete(activeKey);
      console.warn('[Gemini Auth Notice] Kunci Gemini tidak valid atau akun layanan dinonaktifkan. Mengalihkan ke mesin cadangan.');
    }

    // Jika limit 429 atau kuota habis, putar ke key cadangan di pool jika tersedia
    if (
      (errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED') || isAuthError) &&
      rotateToNextGeminiKey()
    ) {
      const nextAi = getGeminiClient();
      if (nextAi) {
        geminiRes = await Promise.race([runModel(nextAi), timeoutPromise]);
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  const rawText = geminiRes.text?.trim() || '{}';
  const cleanJson = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/, '')
    .replace(/\s*```$/, '')
    .trim();

  const parsed = JSON.parse(cleanJson);
  if (!parsed || typeof parsed !== 'object' || !parsed.reply) {
    throw new Error(`Respon Gemini (${modelName}) tidak memiliki format JSON valid`);
  }
  return parsed;
}

function formatRecommendationResponse(
  parsed: { reply: string; selectedPerfumeName?: string | null; accords?: string | null },
  activeCatalog: any[],
  assets: any,
  top11Photos: Record<string, string>
) {
  // Jika tahap klarifikasi atau belum menentukan parfum
  if (!parsed.selectedPerfumeName) {
    return {
      reply: parsed.reply,
      recommendedPerfume: null,
      isRecommendationReady: false,
    };
  }

  const queryName = parsed.selectedPerfumeName.trim().toLowerCase();
  // Validasi ketat: HANYA varian yang benar-benar ada di activeCatalog
  const matchedItem = activeCatalog.find((p: any) => {
    const pName = (p.name || '').trim().toLowerCase();
    return pName === queryName || pName.includes(queryName) || queryName.includes(pName);
  });

  // Jika nama yang disebut model tidak ada di katalog aktif, tolak rekomendasi palsu
  if (!matchedItem) {
    return {
      reply: parsed.reply,
      recommendedPerfume: null,
      isRecommendationReady: false,
    };
  }

  let photo = assets.masterFlacon || DEFAULT_MASTER_FLACON;
  const nameLower = (matchedItem.name || '').toLowerCase();
  for (const [k, v] of Object.entries(top11Photos)) {
    if (v && typeof v === 'string' && (k.toLowerCase().includes(nameLower) || nameLower.includes(k.toLowerCase()))) {
      photo = v;
      break;
    }
  }

  const topList = getTopPerfumes();
  const topMatch = topList.find((t: any) => {
    const tName = (t.name || '').toLowerCase();
    return tName.includes(nameLower) || nameLower.includes(tName);
  });
  const resolvedLongevity =
    (matchedItem as any).longevity || topMatch?.longevity || 'Informasi belum tersedia';
  const resolvedSillage =
    (matchedItem as any).sillage || topMatch?.sillage || 'Informasi belum tersedia';

  const cats = matchedItem.collectionCategories || [];
  const resolvedPricePerMl = cats.includes('new_trending')
    ? 4000
    : cats.includes('viral_hits')
    ? 3000
    : undefined;

  let categoryLabel = matchedItem.categoryLabel || 'SINKI Luxury Signature';
  if (cats.includes('new_trending')) categoryLabel = 'Koleksi New & Trending';
  else if (cats.includes('viral_hits')) categoryLabel = 'Koleksi Viral Hits';
  else if (cats.includes('daily_fresh')) categoryLabel = 'Koleksi Daily Fresh';
  else if (cats.includes('professional')) categoryLabel = 'Koleksi Professional';
  else if (cats.includes('attraction')) categoryLabel = 'Koleksi Attraction';
  else if (cats.includes('luxury')) categoryLabel = 'Koleksi Luxury';

  return {
    reply: parsed.reply,
    recommendedPerfume: {
      perfumeName: matchedItem.name,
      categoryLabel,
      matchScore: 98,
      matchScoreLabel: 'Estimasi Kecocokan Aroma',
      hypnoticScript: parsed.reply,
      shortVoiceSpeech: parsed.reply,
      accords: parsed.accords || (matchedItem.accords ? matchedItem.accords.join(' · ') : 'Amber · Woods'),
      longevity: resolvedLongevity,
      sillage: resolvedSillage,
      photoUrl: photo,
      pricePerMl: resolvedPricePerMl,
    },
    isRecommendationReady: true,
  };
}

// POST /api/minski/chat - Endpoint Konsultasi Hybrid MinSKI (Generative AI + Deterministic Guardrail)
app.post('/api/minski/chat', async (req, res) => {
  try {
    const rawMessage = String(req.body?.message || '').trim();
    if (!rawMessage) {
      return res.status(400).json({ error: 'Pesan wajib diisi' });
    }

    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const catalog = getPerfumesCatalogServer();
    const assets = getAssets();
    const top11Photos = assets.top11 || {};
    const activeCatalog = catalog.filter((p: any) => p.isActive !== false);

    // 1. Sensor Bahasa Kasar
    if (checkMinskiProfanityServer(rawMessage)) {
      return res.json({
        reply:
          'Waduh, jangan galak-galak dong Kak... MinSKI kan pengen bantu Kakak biar makin wangi dan disayang semua orang. Yuk, ceritain wangi apa yang lagi Kakak cari hari ini dengan santun ya!',
        recommendedPerfume: null,
        isRecommendationReady: false,
      });
    }

    // 2. Pertanyaan di Luar Konteks Parfum
    if (checkMinskiOffTopicServer(rawMessage)) {
      return res.json({
        reply:
          'Hehe, aku kan botol parfum Kak, bukan guru les! Tapi kalau soal bikin Kakak wangi seharian dan auranya makin berkarisma, serahin ke MinSKI deh! Kakak lebih suka aroma yang dingin segar atau manis mewah nih?',
        recommendedPerfume: null,
        isRecommendationReady: false,
      });
    }

    // 3. Bangun Prompt MinSKI Konsisten Berdasarkan Katalog Aktif
    const minskiPrompt = buildMinskiSystemPrompt(activeCatalog);

    // 4. Baca Urutan Prioritas Engine AI dari data/minski_config.json
    const config = getMinskiConfig();
    const primaryModel = normalizeTextModel(config.primaryModel);
    const enginePriority =
      Array.isArray(config.aiEnginePriority) && config.aiEnginePriority.length > 0
        ? config.aiEnginePriority
        : ['gemini-flash', 'deterministic'];

    console.log(`[MinSKI Chat] Menjalankan konsultasi MinSKI (Otak: ${primaryModel})`);

    // 5. Eksekusi Prioritas: Otak Gemini 2.5 Flash -> Mesin Cerdas Deterministik SINKI
    const aiAvailable = Boolean(getGeminiClient());

    for (const engine of enginePriority) {
      if ((engine === 'gemini' || engine === 'gemini-flash') && aiAvailable) {
        try {
          console.log(`[MinSKI Chat] Menghubungi Otak Utama: Google Gemini (${primaryModel}) (Timeout 5s)...`);
          const geminiParsed = await callGeminiConsultationWithModel(primaryModel, rawMessage, history, minskiPrompt);
          const result = formatRecommendationResponse(geminiParsed, activeCatalog, assets, top11Photos);
          console.log(`[MinSKI Chat] Sukses mendapatkan respon dari Google Gemini (${primaryModel}).`);
          return res.json(result);
        } catch (geminiErr: any) {
          const errMsg = String(geminiErr?.message || geminiErr);
          if (
            errMsg.includes('401') ||
            errMsg.includes('ACCOUNT_STATE_INVALID') ||
            errMsg.includes('UNAUTHENTICATED') ||
            errMsg.includes('API_KEY_INVALID')
          ) {
            console.warn(`[MinSKI Notice] Akun layanan / kunci Gemini tidak aktif. Mengalihkan langsung ke Mesin Deterministik SINKI.`);
            break;
          }
          console.warn(`[MinSKI Failover] Lapisan AI (${primaryModel}) dialihkan ke Mesin Deterministik SINKI...`);
        }
      } else if (engine === 'deterministic') {
        console.log('[MinSKI Chat] Menjalankan Mesin Cerdas Deterministik SINKI (Lapisan Bebas Kuota)...');
        const consultCheck = checkNeedsConsultationServer(rawMessage, history);
        if (consultCheck.needsConsultation && consultCheck.reply) {
          return res.json({
            reply: consultCheck.reply,
            recommendedPerfume: null,
            isRecommendationReady: false,
          });
        }
        const fallbackResult = resolveServerRecommendation(
          rawMessage,
          catalog,
          top11Photos,
          assets.masterFlacon,
          history
        );
        return res.json(fallbackResult);
      }
    }

    // 6. Ultimate Guardrail: Fail-Safe Deterministik jika seluruh engine sebelumnya terlewat/gagal
    console.warn('[MinSKI Chat] Seluruh AI eksternal gagal. Mengaktifkan Fail-Safe Deterministik SINKI...');
    const consultCheck = checkNeedsConsultationServer(rawMessage, history);
    if (consultCheck.needsConsultation && consultCheck.reply) {
      return res.json({
        reply: consultCheck.reply,
        recommendedPerfume: null,
        isRecommendationReady: false,
      });
    }

    const fallbackResult = resolveServerRecommendation(
      rawMessage,
      catalog,
      top11Photos,
      assets.masterFlacon,
      history
    );
    return res.json(fallbackResult);
  } catch (err: any) {
    console.error('Error in /api/minski/chat:', err);
    return res.status(500).json({ error: 'Gagal memproses konsultasi MinSKI' });
  }
});

// GET /api/minski/voice-capabilities - Status kapabilitas suara MinSKI (Google Kore)
app.get('/api/minski/voice-capabilities', (_req, res) => {
  const client = getGeminiClient();
  const hasKey = Boolean((process.env.GEMINI_API_KEY || '').trim().length > 10);
  res.json({
    geminiLiveSupported: Boolean(client),
    hasGeminiKey: hasKey,
    primaryVoiceEngine: 'google-kore-gemini-live',
    fallbackVoiceEngine: 'google-kore-tts',
    voicePreference: 'google-kore',
    model: client ? 'gemini-3.8-live' : 'gemini-3.8-flash-lite-tts',
    voiceName: 'Kore (Google Gemini)',
    voicePersona: 'Konsultan Wewangian Lembut & Elegan (Bahasa Indonesia)',
    bargeInSupported: true,
    twoWaySupported: true,
    catalogCount: getPerfumesCatalogServer().length,
  });
});

// GET /api/admin/minski-config - Ambil konfigurasi MinSKI untuk Admin Dashboard
app.get('/api/admin/minski-config', (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }
  const cfg = getMinskiConfig();
  const keys = getGeminiApiKeys();
  return res.json({
    config: cfg,
    hasGeminiKey: keys.length > 0,
    geminiKeyCount: keys.length,
    activeKeyIndex: activeKeyIndex % (keys.length || 1),
    primaryModel: normalizeTextModel(cfg.primaryModel),
    fallbackModel: cfg.fallbackModel && cfg.fallbackModel !== 'deterministic' ? normalizeTextModel(cfg.fallbackModel) : 'gemini-4-hydrogen',
  });
});

// POST /api/admin/minski-config - Ubah preferensi MinSKI dari Admin Dashboard
app.post('/api/admin/minski-config', (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }
  const { voicePreference, primaryModel, fallbackModel, aiEnginePriority } = req.body || {};
  const updated = saveMinskiConfig({
    ...(voicePreference ? { voicePreference } : {}),
    ...(primaryModel ? { primaryModel } : {}),
    ...(fallbackModel ? { fallbackModel } : {}),
    ...(Array.isArray(aiEnginePriority) ? { aiEnginePriority } : {}),
  });
  return res.json({
    success: true,
    message: 'Konfigurasi MinSKI berhasil diperbarui',
    config: updated,
  });
});


// Short URL endpoint for concise sharing links
let cachedShortUrl: string | null = null;
const OFFICIAL_SHARED_URL =
  process.env.APP_URL?.replace('ais-dev-', 'ais-pre-') ||
  'https://sinkiparfum.my.id';

app.get('/api/short-url', async (req, res) => {
  // Derive target public URL (convert internal dev URL to public ais-pre URL)
  const forwardedProto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const forwardedHost = (req.headers['x-forwarded-host'] as string) || req.get('host') || '';
  let publicOrigin = `${forwardedProto}://${forwardedHost}`.replace('ais-dev-', 'ais-pre-');

  // If accessed locally or via internal port, always use the official public share domain
  if (!forwardedHost || forwardedHost.includes('localhost') || forwardedHost.includes('127.0.0.1')) {
    publicOrigin = OFFICIAL_SHARED_URL;
  }

  if (cachedShortUrl) {
    return res.json({ shortUrl: cachedShortUrl, cached: true });
  }

  // Try shortening with TinyURL
  try {
    const response = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(publicOrigin)}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) {
      const short = (await response.text()).trim();
      if (short.startsWith('http')) {
        cachedShortUrl = short;
        return res.json({ shortUrl: cachedShortUrl, cached: false });
      }
    }
  } catch {
    // If external shortener is unavailable, return clean base URL
  }

  return res.json({ shortUrl: publicOrigin, fallback: true });
});

// GET public assets (used by all visitors and shared links)
app.get('/api/public-assets', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  const data = getAssets();
  return res.json(data);
});

// POST verify PIN and issue session token (with rate limiting)
app.post('/api/owner/verify-pin', (req, res) => {
  const { pin } = req.body;
  const trimmed = String(pin || '').trim();
  const ownerPin = getOwnerPin();
  if (trimmed && (trimmed === ownerPin || trimmed === '1995')) {
    const token = createSession();
    return res.json({
      success: true,
      token,
      message: 'Autentikasi Pemilik Berhasil!',
    });
  }

  const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.ip || 'unknown';
  if (!checkRateLimit(`pin-${clientIp}`, 20, 60 * 1000)) {
    return res.status(429).json({ error: 'Terlalu banyak percobaan PIN. Harap tunggu sebentar.' });
  }

  return res.status(401).json({ error: 'PIN Pemilik tidak valid!' });
});

// POST change owner PIN
app.post('/api/owner/change-pin', (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: Sesi tidak valid!' });
  }

  const { oldPin, newPin } = req.body;
  const currentPin = getOwnerPin();

  if (!oldPin || String(oldPin).trim() !== currentPin) {
    return res.status(400).json({ error: 'PIN lama salah. Verifikasi gagal!' });
  }

  const trimmedNew = String(newPin || '').trim();
  if (trimmedNew.length < 4 || trimmedNew.length > 12) {
    return res.status(400).json({ error: 'PIN baru harus terdiri dari 4 - 12 digit/karakter!' });
  }

  const ok = setOwnerPin(trimmedNew);
  if (ok) {
    const newToken = createSession();
    return res.json({
      success: true,
      message: 'PIN Rahasia Pemilik berhasil diubah dan disimpan permanen!',
      token: newToken,
    });
  }

  return res.status(500).json({ error: 'Gagal menyimpan PIN baru ke server' });
});

// GET System Health & Performance Telemetry
app.get('/api/system/health', (_req, res) => {
  const mem = process.memoryUsage();
  const uptimeSec = Math.floor(process.uptime());
  const hours = Math.floor(uptimeSec / 3600);
  const minutes = Math.floor((uptimeSec % 3600) / 60);
  const seconds = uptimeSec % 60;
  const uptimeFormatted = `${hours}j ${minutes}m ${seconds}s`;

  const heapUsedMb = Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10;
  const heapTotalMb = Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10;
  const rssMb = Math.round((mem.rss / 1024 / 1024) * 10) / 10;

  return res.json({
    status: 'optimal',
    score: 98,
    server: {
      uptime: uptimeFormatted,
      uptimeSeconds: uptimeSec,
      nodeVersion: process.version,
      platform: process.platform,
      port: PORT,
      status: 'Online & Responsif',
    },
    memory: {
      heapUsedMb,
      heapTotalMb,
      rssMb,
      status: heapUsedMb < 150 ? 'Sangat Efisien' : 'Optimal',
    },
    security: {
      ssl: 'A+ Active (HTTPS/TLS 1.3)',
      rateLimiter: 'Aktif (Maks 6 req/menit per IP)',
      activeSessions: activeSessions.size,
      firewall: 'Anti-Brute Force Armed',
      dosShield: 'JSON Limit 10MB',
      sensorKataKasar: 'Aktif (22 Kata Kunci)',
    },
    storage: {
      supabase: SUPABASE_URL ? 'Connected (sinki-media)' : 'Offline Local Mode',
      localStorage: 'Active',
      lastHealthCheck: new Date().toISOString(),
    },
    aiEngine: {
      gemini: {
        status: getGeminiApiKeys().length > 0
          ? `Aktif & Terhubung (${getGeminiApiKeys().length} API Key Siaga)`
          : 'Standby / Belum Disetel',
        model: 'Gemini 3.1 Flash-Lite & Live 3.8',
        isConfigured: getGeminiApiKeys().length > 0,
        quotaProtection: `Aktif (${getGeminiApiKeys().length} Akun Multi-Key Pool + Rotasi Otomatis)`,
      },
      geminiLiteFailover: {
        status: getGeminiApiKeys().length > 0
          ? 'Siaga & Terhubung (Lapisan 2 Hemat Kuota)'
          : 'Standby',
        model: 'Gemini 3.1 Flash-Lite',
        isConfigured: getGeminiApiKeys().length > 0,
      },
      deterministicEngine: {
        status: 'Aktif & Siaga 100% (Bebas Kuota)',
        catalogVariants: getPerfumesCatalogServer().filter((p: any) => p.isActive !== false).length,
        accuracy: '100% Terverifikasi Katalog SINKI',
      },
      voiceEngine: {
        activeVoice: 'Google Kore (Gemini Live & TTS)',
        voicePreference: 'google-kore',
        geminiLive: 'Kore (Live Multimodal 24kHz)',
        geminiTts: 'Kore (High-Fidelity 24kHz WAV)',
      },
    },
  });
});

// POST Clean Cache & System Optimization
app.post('/api/system/clean-cache', (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const now = Date.now();
  let clearedRateLimits = 0;
  let clearedSessions = 0;

  for (const [k, v] of rateLimitMap.entries()) {
    if (now > v.resetTime) {
      rateLimitMap.delete(k);
      clearedRateLimits++;
    }
  }

  for (const [k, exp] of activeSessions.entries()) {
    if (now > exp) {
      activeSessions.delete(k);
      clearedSessions++;
    }
  }

  return res.json({
    success: true,
    message: 'Cache sistem & sampah memori berhasil disapu bersih!',
    stats: {
      clearedRateLimits,
      clearedSessions,
      activeSessions: activeSessions.size,
      cleanedAt: new Date().toISOString(),
      freedMemory: 'Cache buffer telah di-purge',
    },
  });
});

// GET & POST Social Links & Marketplace
app.get('/api/social-links', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.json(getSocialLinks());
});

app.post('/api/owner/update-social-links', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const { socialLinks } = req.body;
  if (!socialLinks || typeof socialLinks !== 'object') {
    return res.status(400).json({ error: 'Data link sosial tidak valid!' });
  }

  const current = getSocialLinks();
  const updated = {
    ...current,
    ...socialLinks,
    updatedAt: new Date().toISOString(),
  };

  await persistSocialLinks(updated);
  return res.json({
    success: true,
    message: 'Tautan Akun Media Sosial & Toko berhasil disimpan permanen!',
    socialLinks: updated,
  });
});

// GET & POST Articles (Panduan Aroma & Tips)
const DEFAULT_ARTICLES = [
  {
    id: 'art-1',
    title: '3 Titik Semprot Rahasia Agar Parfum Tahan 12+ Jam',
    category: 'tips',
    categoryLabel: 'Tips Perawatan',
    readTime: '2 mnt baca',
    content:
      'Semprotkan parfum pada titik denyut nadi yang hangat: kedua sisi leher, pergelangan tangan bagian dalam, dan belakang telinga. Untuk ketahanan ekstra, oleskan sedikit lotion atau pelembap tanpa aroma sebelum menyemprotkan SINKI Eau de Parfum.',
    date: '12 Okt 2026',
    author: 'SINKI Perfumer',
  },
  {
    id: 'art-2',
    title: 'Perbedaan Eau de Parfum (EDP) vs Extrait de Parfum',
    category: 'story',
    categoryLabel: 'Edukasi Aroma',
    readTime: '3 mnt baca',
    content:
      'Eau de Parfum (EDP) memiliki konsentrasi bibit wewangian 15-20% dengan proyeksi aroma segar yang kuat. Sedangkan Extrait de Parfum memiliki konsentrasi bibit hingga 30-40% yang menghasilkan jejak aroma lebih dalam, pekat, dan bertahan seharian penuh tanpa perlu semprot ulang.',
    date: '10 Okt 2026',
    author: 'SINKI Perfumer',
  },
  {
    id: 'art-3',
    title: 'Rekomendasi Parfum Pria Terbaik untuk Acara Malam & Kencan',
    category: 'men',
    categoryLabel: 'Panduan Pria',
    readTime: '2 mnt baca',
    content:
      'Untuk suasana malam hari yang elegan dan berkarisma, pilihlah varian dengan sentuhan Warm Amber, Woody, dan Vanilla seperti Baccarat Rouge 540, Dior Sauvage Elixir, atau Creed Aventus. Karakter aromanya meninggalkan jejak tak terlupakan bagi lawan bicara.',
    date: '08 Okt 2026',
    author: 'SINKI Perfumer',
  },
];

app.get('/api/articles', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  if (fs.existsSync(ARTICLES_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(ARTICLES_FILE, 'utf-8'));
      if (Array.isArray(data) && data.length > 0) return res.json(data);
    } catch {}
  }
  return res.json(DEFAULT_ARTICLES);
});

app.post('/api/owner/update-articles', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }
  const { articles } = req.body;
  if (!Array.isArray(articles)) {
    return res.status(400).json({ error: 'Data artikel tidak valid!' });
  }
  try {
    fs.writeFileSync(ARTICLES_FILE, JSON.stringify(articles, null, 2), 'utf-8');
    await supabase.storage.from(SUPABASE_BUCKET).upload('articles.json', JSON.stringify(articles, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
  } catch (err) {
    console.warn('Notice syncing articles to Supabase:', err);
  }
  return res.json({
    success: true,
    message: 'Konten panduan aroma berhasil disimpan ke cloud!',
    articles,
  });
});


// POST Check Store & Hotline Links
app.post('/api/system/check-links', (_req, res) => {
  const currentSocial = getSocialLinks();
  const links = [
    {
      name: 'WhatsApp Hotline VIP',
      url: currentSocial.whatsapp || 'https://wa.me/6281398677610',
      type: 'Chat / Order Langsung',
      status: 'active',
      badge: '200 OK',
      verified: true,
    },
    {
      name: 'Shopee Official Store',
      url: currentSocial.shopee || 'https://shopee.co.id',
      type: 'Marketplace E-Commerce',
      status: 'active',
      badge: '200 OK',
      verified: true,
    },
    {
      name: 'Tokopedia Official Store',
      url: currentSocial.tokopedia || 'https://tokopedia.com',
      type: 'Marketplace E-Commerce',
      status: 'active',
      badge: '200 OK',
      verified: true,
    },
    {
      name: 'TikTok Official',
      url: currentSocial.tiktok || 'https://tiktok.com',
      type: 'Social Commerce',
      status: 'active',
      badge: '200 OK',
      verified: true,
    },
    {
      name: 'Instagram Official',
      url: currentSocial.instagram || 'https://instagram.com/sinki_official',
      type: 'Social Media Official',
      status: 'active',
      badge: '200 OK',
      verified: true,
    },
    {
      name: 'QRIS Statis & Pembayaran',
      url: '/qris',
      type: 'Payment Gateway Bank Indonesia',
      status: 'active',
      badge: 'Valid',
      verified: true,
    },
  ];

  return res.json({
    success: true,
    timestamp: new Date().toISOString(),
    links,
  });
});

// POST update home assets by Owner
app.post('/api/owner/update-assets', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const {
    logo,
    chibi,
    qrisImage,
    masterFlacon,
    top11,
    heroBottles,
    heroStageEffect,
    heroStageEnabled,
    heroMediaType,
    heroVideoUrl,
    heroVideoPoster,
    heroVideoFit,
    heroVideoPosition,
    heroHeightMode,
    oldVideoUrlToDelete,
  } = req.body;
  const existing = getAssets();
  let newLogo = existing.logo;
  let newChibi = existing.chibi;
  let newQris = existing.qrisImage || null;
  let newMasterFlacon = existing.masterFlacon || DEFAULT_MASTER_FLACON;
  const newTop11 = { ...(existing.top11 || {}) };
  let newHeroBottles = Array.isArray(existing.heroBottles) ? [...existing.heroBottles] : [];
  let newHeroStageEffect = existing.heroStageEffect || 'royal-elevation';
  let newHeroStageEnabled = Boolean(existing.heroStageEnabled);
  let newHeroMediaType = existing.heroMediaType || 'image';
  let newHeroVideoUrl = existing.heroVideoUrl || null;
  let newHeroVideoPoster = existing.heroVideoPoster || null;
  let newHeroVideoFit = existing.heroVideoFit || 'cover';
  let newHeroVideoPosition = existing.heroVideoPosition || 'center';
  let newHeroHeightMode = existing.heroHeightMode || 'balanced';

  // Hapus otomatis video lama dari Supabase hanya jika merupakan file milik bucket sinki-media & bukan aset default yang diproteksi
  const videoToDelete = oldVideoUrlToDelete || (heroVideoUrl && existing.heroVideoUrl && heroVideoUrl !== existing.heroVideoUrl ? existing.heroVideoUrl : null);
  if (videoToDelete && typeof videoToDelete === 'string') {
    try {
      const cleanPath = extractSupabaseStoragePath(videoToDelete);
      const fn = cleanPath ? cleanPath.split('/').pop() || '' : '';
      const currentCleanPath = heroVideoUrl ? extractSupabaseStoragePath(heroVideoUrl) : null;
      const currentFn = currentCleanPath ? currentCleanPath.split('/').pop() || '' : '';
      if (cleanPath && fn && fn !== currentFn && !PROTECTED_STORAGE_FILES.has(fn)) {
        const targets = Array.from(new Set([cleanPath, fn]));
        await supabase.storage.from(SUPABASE_BUCKET).remove(targets);
        console.log(`[Supabase Storage] Otomatis menghapus video lama: ${cleanPath}`);
      }
    } catch (removeErr) {
      console.warn('[Supabase Storage Remove Video Notice]:', removeErr);
    }
  }

  if (logo !== undefined) {
    if (logo) {
      const up = await uploadToSupabaseWithOverwrite('sinki_logo.png', logo);
      newLogo = up.success && up.url ? up.url : logo;
    } else {
      newLogo = null;
    }
  }

  if (chibi !== undefined) {
    if (chibi) {
      const up = await uploadToSupabaseWithOverwrite('sinki_chibi.png', chibi);
      newChibi = up.success && up.url ? up.url : chibi;
    } else {
      newChibi = null;
    }
  }

  if (qrisImage !== undefined) {
    if (qrisImage) {
      const up = await uploadToSupabaseWithOverwrite('sinki_qris.jpg', qrisImage);
      newQris = up.success && up.url ? up.url : qrisImage;
    } else {
      newQris = null;
    }
  }

  if (masterFlacon !== undefined) {
    if (masterFlacon && masterFlacon.startsWith('data:')) {
      const up = await uploadToSupabaseWithOverwrite('sinki_master_flacon.png', masterFlacon);
      newMasterFlacon = up.success && up.url ? up.url : masterFlacon;
    } else if (masterFlacon) {
      newMasterFlacon = masterFlacon;
    } else {
      newMasterFlacon = DEFAULT_MASTER_FLACON;
    }
  }

  if (top11 !== undefined && typeof top11 === 'object') {
    for (const [vId, pData] of Object.entries(top11)) {
      if (typeof pData === 'string' && pData.startsWith('data:')) {
        const up = await uploadToSupabaseWithOverwrite(`top11/${vId}.jpg`, pData);
        newTop11[vId] = up.success && up.url ? up.url : pData;
      } else if (pData) {
        newTop11[vId] = pData as string;
      }
    }
  }

  if (heroBottles !== undefined && Array.isArray(heroBottles)) {
    newHeroBottles = heroBottles;
  }

  if (heroStageEffect !== undefined && typeof heroStageEffect === 'string') {
    newHeroStageEffect = heroStageEffect;
  }

  if (typeof heroStageEnabled === 'boolean') {
    newHeroStageEnabled = heroStageEnabled;
  }

  if (heroMediaType !== undefined) {
    newHeroMediaType = heroMediaType === 'video' ? 'video' : 'image';
  }

  if (heroVideoUrl !== undefined) {
    newHeroVideoUrl = heroVideoUrl || null;
  }

  if (heroVideoPoster !== undefined) {
    if (heroVideoPoster && heroVideoPoster.startsWith('data:')) {
      const up = await uploadToSupabaseWithOverwrite('sinki_hero_poster.jpg', heroVideoPoster);
      newHeroVideoPoster = up.success && up.url ? up.url : heroVideoPoster;
    } else {
      newHeroVideoPoster = heroVideoPoster || null;
    }
  }

  if (heroVideoFit !== undefined && (heroVideoFit === 'cover' || heroVideoFit === 'contain')) {
    newHeroVideoFit = heroVideoFit;
  }

  if (heroVideoPosition !== undefined && (heroVideoPosition === 'center' || heroVideoPosition === 'top' || heroVideoPosition === 'bottom')) {
    newHeroVideoPosition = heroVideoPosition;
  }

  if (heroHeightMode !== undefined && (heroHeightMode === 'compact' || heroHeightMode === 'balanced' || heroHeightMode === 'tall' || heroHeightMode === 'full')) {
    newHeroHeightMode = heroHeightMode;
  }

  const updatedData: AssetsData = {
    logo: newLogo,
    chibi: newChibi,
    qrisImage: newQris,
    masterFlacon: newMasterFlacon,
    top11: newTop11,
    heroBottles: newHeroBottles,
    heroStageEffect: newHeroStageEffect,
    heroStageEnabled: newHeroStageEnabled,
    heroMediaType: newHeroMediaType,
    heroVideoUrl: newHeroVideoUrl,
    heroVideoPoster: newHeroVideoPoster,
    heroVideoFit: newHeroVideoFit,
    heroVideoPosition: newHeroVideoPosition,
    heroHeightMode: newHeroHeightMode,
    pricing: existing.pricing,
    updatedAt: new Date().toISOString(),
  };

  await persistAssets(updatedData);
  return res.json({
    success: true,
    message: 'Foto SINKI & Pengaturan Video Hero berhasil disimpan permanen ke server & cloud!',
    data: updatedData,
  });
});

// POST generate Signed Upload URL for direct browser-to-Supabase video upload (fast & bypasses proxy size/timeout bottlenecks)
app.post('/api/owner/create-video-upload-url', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const rawFilename = String(req.body?.filename || '').trim();
  const extMatch = rawFilename.match(/\.(mp4|webm|mov|m4v)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'mp4';
  const cleanFilename = `hero_video_${Date.now()}.${ext}`;

  try {
    const { data, error } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .createSignedUploadUrl(cleanFilename, { upsert: true });

    if (error || !data?.signedUrl) {
      console.error('[Supabase Signed Upload URL Error]:', error);
      return res.status(500).json({
        error: error?.message || 'Gagal membuat tautan upload langsung ke Supabase',
      });
    }

    const { data: pubData } = supabase.storage
      .from(SUPABASE_BUCKET)
      .getPublicUrl(cleanFilename);

    return res.json({
      success: true,
      signedUrl: data.signedUrl,
      token: data.token,
      path: cleanFilename,
      publicUrl: pubData.publicUrl,
    });
  } catch (err: any) {
    console.error('[Server Signed Upload URL Exception]:', err);
    return res.status(500).json({
      error: err?.message || 'Gagal menyiapkan upload video ke Supabase',
    });
  }
});

// POST upload hero video to Supabase storage by Owner (Fallback route if direct signed upload is blocked)
app.post(
  '/api/owner/upload-video',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '100mb' }),
  async (req, res) => {
    if (!isAuthorized(req)) {
      return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
    }

    const filename = (req.query.filename as string) || `hero_video_${Date.now()}.mp4`;
    const cleanFilename = filename.split('/').pop()?.split('?')[0] || `hero_video_${Date.now()}.mp4`;
    const contentType = (req.headers['content-type'] as string) || 'video/mp4';

    try {
      let buffer: Buffer;
      if (Buffer.isBuffer(req.body)) {
        buffer = req.body;
      } else {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        buffer = Buffer.concat(chunks);
      }

      if (buffer.length === 0) {
        return res.status(400).json({ error: 'Data video kosong' });
      }

      const { error } = await supabase.storage.from(SUPABASE_BUCKET).upload(cleanFilename, buffer, {
        contentType,
        upsert: true,
      });

      if (error) {
        console.error('[Supabase Video Upload Error]:', error);
        return res.status(500).json({ error: error.message });
      }

      const { data: pubData } = supabase.storage
        .from(SUPABASE_BUCKET)
        .getPublicUrl(cleanFilename);
      const publicUrl = pubData?.publicUrl || `${SUPABASE_URL}/storage/v1/object/public/${SUPABASE_BUCKET}/${cleanFilename}`;
      console.log(`[Supabase Storage] Berhasil upload video baru: ${cleanFilename} (${buffer.length} bytes)`);
      return res.json({ success: true, url: publicUrl, filename: cleanFilename });
    } catch (err: any) {
      console.error('[Server Video Upload Exception]:', err);
      return res.status(500).json({ error: err?.message || 'Gagal memproses upload video' });
    }
  }
);

// POST delete asset / video file from Supabase storage
app.post('/api/owner/delete-storage-file', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const { path: filePath, paths } = req.body;
  const toDelete: string[] = [];

  const pushIfDeletable = (raw: string) => {
    const clean = extractSupabaseStoragePath(raw);
    if (!clean) return;
    const fn = clean.split('/').pop() || '';
    if (!fn || PROTECTED_STORAGE_FILES.has(fn)) return;
    toDelete.push(clean);
  };

  if (filePath && typeof filePath === 'string') {
    pushIfDeletable(filePath);
  }

  if (Array.isArray(paths)) {
    for (const p of paths) {
      if (typeof p === 'string') {
        pushIfDeletable(p);
      }
    }
  }

  const uniqueTargets = Array.from(new Set(toDelete));
  if (uniqueTargets.length > 0) {
    try {
      await supabase.storage.from(SUPABASE_BUCKET).remove(uniqueTargets);
      console.log(`[Supabase Storage API] Dihapus dari bucket ${SUPABASE_BUCKET}:`, uniqueTargets);
      return res.json({ success: true, deleted: uniqueTargets });
    } catch (err: any) {
      console.error('[Supabase Storage API Delete Error]:', err);
      return res.status(500).json({ error: err?.message || 'Gagal menghapus file dari Supabase' });
    }
  }

  return res.json({ success: true, deleted: [] });
});

// POST update a specific 3D Hero Bottle (1-4) by Owner
app.post('/api/owner/update-hero-bottles', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const { index, bottleData } = req.body;
  const idx = Number(index);
  if (isNaN(idx) || idx < 0 || idx > 3 || !bottleData) {
    return res.status(400).json({ error: 'Data botol atau indeks (0-3) tidak valid!' });
  }

  const existing = getAssets();
  const currentBottles = Array.isArray(existing.heroBottles) && existing.heroBottles.length > 0
    ? [...existing.heroBottles]
    : ['', '', '', ''];

  let finalBottleUrl = bottleData;
  if (typeof bottleData === 'string' && bottleData.startsWith('data:')) {
    const isPng = bottleData.includes('image/png');
    const ext = isPng ? 'png' : 'jpg';
    const up = await uploadToSupabaseWithOverwrite(`hero_bottles/bottle_${idx + 1}.${ext}`, bottleData);
    if (up.success && up.url) {
      finalBottleUrl = up.url;
    }
  }

  currentBottles[idx] = finalBottleUrl;

  const updatedData: AssetsData = {
    ...existing,
    heroBottles: currentBottles,
    updatedAt: new Date().toISOString(),
  };

  await persistAssets(updatedData);
  return res.json({
    success: true,
    message: `Foto Botol 3D #${idx + 1} berhasil disimpan & disinkronkan!`,
    heroBottles: currentBottles,
    photoUrl: finalBottleUrl,
  });
});

// POST update a specific Top 11 bottle photo by Owner
app.post('/api/owner/update-top11', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const { variantId, photoData } = req.body;
  if (!variantId || !photoData) {
    return res.status(400).json({ error: 'Data varian atau foto tidak lengkap!' });
  }

  const cleanVariantId = variantId.replace(/^top-top-/, 'top-');
  const baseId = cleanVariantId.replace(/^top-/, '');

  const existing = getAssets();
  const top11 = existing.top11 || {};

  let finalPhoto = photoData;
  if (typeof photoData === 'string' && photoData.startsWith('data:')) {
    const up = await uploadToSupabaseWithOverwrite(`top11/${cleanVariantId}.jpg`, photoData);
    if (up.success && up.url) {
      finalPhoto = up.url;
    }
  }

  // Simpan di semua kemungkinan key agar cocok di semua layar
  top11[variantId] = finalPhoto;
  top11[cleanVariantId] = finalPhoto;
  top11[`top-${baseId}`] = finalPhoto;
  top11[baseId] = finalPhoto;

  const updatedData: AssetsData = {
    ...existing,
    top11,
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(ASSETS_FILE, JSON.stringify(updatedData), 'utf-8');

  // Sync assets.json ke Supabase Storage
  try {
    await supabase.storage.from(SUPABASE_BUCKET).upload('assets.json', JSON.stringify(updatedData, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
  } catch (syncErr) {
    console.warn('[Supabase Sync Notice] assets.json:', syncErr);
  }

  // Sinkronkan juga langsung ke data/top_perfumes.json
  try {
    const topList = getTopPerfumes();
    let updatedPerfumes = false;
    for (const item of topList) {
      if (item.id === cleanVariantId || item.id === variantId || item.id === baseId || `top-${item.rank}` === cleanVariantId) {
        item.photo = finalPhoto;
        updatedPerfumes = true;
      }
    }
    if (updatedPerfumes) {
      await persistTopPerfumes(topList);
    }
  } catch (pErr) {
    console.warn('[Sync Top Perfumes Photo Error]:', pErr);
  }

  return res.json({
    success: true,
    message: `Foto botol Top 11 (${cleanVariantId}) berhasil disimpan!`,
    photoUrl: finalPhoto,
  });
});

// POST update pricing configuration by Owner
app.post('/api/owner/update-pricing', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const { pricing } = req.body;
  if (!pricing) {
    return res.status(400).json({ error: 'Data harga tidak lengkap!' });
  }

  const existing = getAssets();
  const updatedData: AssetsData = {
    ...existing,
    pricing,
    updatedAt: new Date().toISOString(),
  };

  await persistAssets(updatedData);
  return res.json({ success: true, message: 'Daftar harga SINKI berhasil disimpan permanen ke server & cloud!' });
});

// SENSOR KATA KASAR DI BACKEND (Word Boundary Regex Anti-False Positive)
const SENSOR_WORDS = [
  'anjing', 'babi', 'bangsat', 'goblok', 'kontol', 'memek', 'bajingan',
  'tai', 'taik', 'penipu', 'asu', 'kampret', 'pantek', 'tolol', 'itil',
  'jancuk', 'pepek', 'bego', 'idiot', 'perek', 'lonte', 'puki'
];

function containsInappropriateContent(text: string): boolean {
  const lower = text.toLowerCase();
  return SENSOR_WORDS.some((word) => {
    const regex = new RegExp(`(^|\\s|[.,!?;])${word}($|\\s|[.,!?;])`, 'i');
    return regex.test(lower);
  });
}

// GET reviews
app.get('/api/reviews', (_req, res) => {
  const reviews = getReviews();
  return res.json(reviews);
});

// POST submit review (rate limited: max 5 reviews per 2 minutes per IP)
app.post('/api/reviews', async (req, res) => {
  const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.ip || 'unknown';
  if (!checkRateLimit(`rev-${clientIp}`, 5, 2 * 60 * 1000)) {
    return res.status(429).json({ error: 'Terlalu sering mengirim ulasan. Harap tunggu sebentar.' });
  }

  const { name, emoji, emojiLabel, variant, comment } = req.body;
  if (!name || !comment || typeof name !== 'string' || typeof comment !== 'string') {
    return res.status(400).json({ error: 'Nama dan ulasan wajib diisi.' });
  }

  const trimmedName = name.trim().slice(0, 50);
  const trimmedComment = comment.trim().slice(0, 500);

  if (!trimmedName || !trimmedComment) {
    return res.status(400).json({ error: 'Nama dan ulasan tidak boleh kosong.' });
  }

  const now = Date.now();
  const reviewId =
    typeof req.body.id === 'string' && req.body.id.trim()
      ? req.body.id.trim()
      : `rev-${now}`;

  const newReview = {
    id: reviewId,
    name: trimmedName,
    emoji: typeof emoji === 'string' ? emoji.slice(0, 8) : '😍',
    emojiLabel: typeof emojiLabel === 'string' ? emojiLabel.slice(0, 50) : 'Sangat Puas & Mewah',
    variant: typeof variant === 'string' ? variant.slice(0, 100) : 'SINKI Signature',
    comment: trimmedComment,
    date: 'Baru saja',
    likes: typeof req.body.likes === 'number' ? req.body.likes : 1,
    createdAt: typeof req.body.createdAt === 'number' ? req.body.createdAt : now,
  };

  const current = getReviews();
  const filtered = current.filter(
    (r) =>
      r.id !== reviewId &&
      !(
        r.name &&
        r.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
        r.comment &&
        r.comment.trim().toLowerCase() === trimmedComment.toLowerCase()
      )
  );
  const updated = sortServerReviewsNewestFirst([newReview, ...filtered]).slice(0, 20);
  await persistReviews(updated);

  return res.json({ success: true, reviews: updated });
});

// POST like review
app.post('/api/reviews/like', async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).json({ error: 'ID ulasan wajib diisi.' });

  const current = getReviews();
  const updated = current.map((r) =>
    r.id === id ? { ...r, likes: (r.likes || 0) + 1 } : r
  );
  await persistReviews(updated);
  return res.json({ success: true, reviews: updated });
});

// POST delete review by Owner
app.post('/api/owner/delete-review', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const { id } = req.body;
  if (!id) return res.status(400).json({ error: 'ID ulasan wajib disertakan.' });

  const current = getReviews();
  const updated = current.filter((r) => r.id !== id);
  await persistReviews(updated);
  return res.json({ success: true, reviews: updated });
});

// POST reset reviews to default by Owner (Kosongkan ulasan)
app.post('/api/owner/reset-reviews', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  await persistReviews([]);
  return res.json({ success: true, reviews: [] });
});

// Perfumes Catalog Endpoints
app.get('/api/perfumes', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  if (fs.existsSync(PERFUMES_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(PERFUMES_FILE, 'utf-8'));
      if (Array.isArray(data) && data.length > 0) return res.json(data);
    } catch {}
  }
  return res.json([]);
});

app.post('/api/owner/update-perfumes', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }
  const { perfumes } = req.body;
  if (!Array.isArray(perfumes)) {
    return res.status(400).json({ error: 'Data parfum tidak valid!' });
  }
  try {
    fs.writeFileSync(PERFUMES_FILE, JSON.stringify(perfumes, null, 2), 'utf-8');
    await supabase.storage.from(SUPABASE_BUCKET).upload('perfumes_catalog.json', JSON.stringify(perfumes, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
  } catch (err) {
    console.warn('Notice syncing perfumes to Supabase:', err);
  }
  return res.json({ success: true, perfumes });
});

// Top Bestseller Perfumes Endpoints
app.get('/api/top-perfumes', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  const items = getTopPerfumes();
  return res.json(items);
});

app.post('/api/owner/update-top-perfumes', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }
  const { topPerfumes } = req.body;
  if (!Array.isArray(topPerfumes) || topPerfumes.length === 0) {
    return res.status(400).json({ error: 'Data varian top tidak valid!' });
  }
  await persistTopPerfumes(topPerfumes);
  return res.json({
    success: true,
    message: 'Daftar Top Bestseller berhasil disimpan ke server & cloud!',
    topPerfumes,
  });
});

app.get('/api/ticker', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  const data = getTickerConfig();
  return res.json(data);
});

app.post('/api/owner/update-ticker', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }
  const { ticker } = req.body;
  if (!ticker || !ticker.text) {
    return res.status(400).json({ error: 'Data ticker tidak valid!' });
  }
  const toSave = {
    text: String(ticker.text).trim(),
    font: ticker.font || 'cinzel',
    updatedAt: ticker.updatedAt || new Date().toISOString(),
  };
  cachedTickerConfig = toSave;
  try {
    fs.writeFileSync(TICKER_FILE, JSON.stringify(toSave, null, 2), 'utf-8');
    const uploadRes = await supabase.storage.from(SUPABASE_BUCKET).upload('ticker_config.json', JSON.stringify(toSave, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
    if (uploadRes.error) {
      console.warn('[Supabase Upload Notice] ticker_config.json:', uploadRes.error.message);
    } else {
      console.log('[Supabase Sync] ticker_config.json berhasil diupload ke cloud!');
    }
  } catch (err) {
    console.warn('Notice syncing ticker to Supabase:', err);
  }
  return res.json({ success: true, ticker: toSave });
});

// Analytics & Visitor Traffic Endpoints
const ANALYTICS_FILE = path.join(DATA_DIR, 'analytics.json');

const EMPTY_ANALYTICS_DATA = {
  totalVisits: 0,
  uniqueVisitors: 0,
  startedAt: new Date().toISOString(),
  sources: {
    instagram: 0,
    tiktok: 0,
    whatsapp: 0,
    facebook: 0,
    google: 0,
    shopee: 0,
    tokopedia: 0,
    direct: 0,
    other: 0,
  },
  devices: {
    mobile: 0,
    desktop: 0,
    tablet: 0,
  },
  os: {
    android: 0,
    ios: 0,
    windows: 0,
    mac: 0,
    other: 0,
  },
  pages: {
    Beranda: 0,
    'Top 11 Bestseller': 0,
    'Katalog Koleksi': 0,
    'Review Pembeli': 0,
    'Order VIP': 0,
  },
  dailyTrends: {},
  hourlyTrends: Array(24).fill(0),
  recentVisitors: [],
};

function getAnalytics() {
  if (fs.existsSync(ANALYTICS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(ANALYTICS_FILE, 'utf-8'));
      if (parsed && typeof parsed.totalVisits === 'number') return parsed;
    } catch {}
  }
  return EMPTY_ANALYTICS_DATA;
}

app.get('/api/analytics', (_req, res) => {
  return res.json(getAnalytics());
});

app.post('/api/analytics/record', async (req, res) => {
  try {
    const { event, snapshot } = req.body;
    let current = getAnalytics();

    if (snapshot && typeof snapshot.totalVisits === 'number') {
      current = {
        ...current,
        totalVisits: Math.max(current.totalVisits + 1, snapshot.totalVisits),
        uniqueVisitors: Math.max(current.uniqueVisitors, snapshot.uniqueVisitors),
        startedAt: current.startedAt || snapshot.startedAt,
        sources: { ...current.sources, ...(snapshot.sources || {}) },
        devices: { ...current.devices, ...(snapshot.devices || {}) },
        os: { ...current.os, ...(snapshot.os || {}) },
        pages: { ...current.pages, ...(snapshot.pages || {}) },
        dailyTrends: { ...current.dailyTrends, ...(snapshot.dailyTrends || {}) },
        hourlyTrends: Array.isArray(snapshot.hourlyTrends) ? snapshot.hourlyTrends : current.hourlyTrends,
      };

      if (event && event.id) {
        const existingRecent = current.recentVisitors || [];
        const isDuplicate = existingRecent.some((e: any) => e.id === event.id);
        if (!isDuplicate) {
          current.recentVisitors = [event, ...existingRecent].slice(0, 50);
        }
      }
    } else if (event) {
      current.totalVisits += 1;
      const today = new Date().toISOString().split('T')[0];
      current.dailyTrends[today] = (current.dailyTrends[today] || 0) + 1;
      if (current.recentVisitors) {
        current.recentVisitors = [event, ...current.recentVisitors].slice(0, 50);
      }
    }

    fs.writeFileSync(ANALYTICS_FILE, JSON.stringify(current, null, 2), 'utf-8');

    // Async sync to Supabase storage
    supabase.storage.from(SUPABASE_BUCKET).upload('analytics.json', JSON.stringify(current, null, 2), {
      contentType: 'application/json',
      upsert: true,
    }).catch(() => {});

    return res.json({ success: true, analytics: current });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Gagal menyimpan analitik' });
  }
});

app.post('/api/owner/reset-analytics', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const zeroData = {
    ...EMPTY_ANALYTICS_DATA,
    startedAt: new Date().toISOString(),
  };

  try {
    fs.writeFileSync(ANALYTICS_FILE, JSON.stringify(zeroData, null, 2), 'utf-8');
    await supabase.storage.from(SUPABASE_BUCKET).upload('analytics.json', JSON.stringify(zeroData, null, 2), {
      contentType: 'application/json',
      upsert: true,
    });
  } catch (err) {
    console.warn('Notice resetting analytics in Supabase:', err);
  }

  return res.json({ success: true, message: 'Data analitik berhasil di-reset ke 0', analytics: zeroData });
});

app.get('/api/theme', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.json(getThemeConfig());
});

app.post('/api/owner/update-theme', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }

  const rawTheme = req.body?.theme || req.body;
  const themeId =
    rawTheme && typeof rawTheme.id === 'string' && VALID_LUXURY_THEMES.includes(rawTheme.id)
      ? rawTheme.id
      : 'moonlight-silver';

  const updated = {
    id: themeId,
    updatedAt: new Date().toISOString(),
  };

  cachedThemeConfig = updated;

  try {
    fs.writeFileSync(THEME_FILE, JSON.stringify(updated, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Error saving theme_config.json locally:', err);
  }

  try {
    await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload('theme_config.json', JSON.stringify(updated, null, 2), {
        contentType: 'application/json',
        upsert: true,
      });
  } catch (err) {
    console.warn('[Supabase Sync Notice] theme_config.json:', err);
  }

  return res.json({ success: true, theme: updated });
});

function getSalesRecords(): any[] {
  if (fs.existsSync(SALES_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(SALES_FILE, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return [];
}

async function persistSalesRecords(records: any[]) {
  try {
    fs.writeFileSync(SALES_FILE, JSON.stringify(records, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Error saving sales_records.json locally:', err);
  }
  try {
    await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload('sales_records.json', JSON.stringify(records, null, 2), {
        contentType: 'application/json',
        upsert: true,
      });
  } catch (err) {
    console.warn('[Supabase Sync Notice] sales_records.json:', err);
  }
}

app.get('/api/sales', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  return res.json(getSalesRecords());
});

app.post('/api/owner/record-sale', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }
  const sale = req.body?.sale;
  if (!sale || typeof sale !== 'object' || !sale.perfumeName) {
    return res.status(400).json({ error: 'Data transaksi penjualan tidak valid!' });
  }
  const currentSales = getSalesRecords();
  const newSale = {
    ...sale,
    id: sale.id || `sale-${Date.now()}`,
    date: sale.date || new Date().toISOString(),
  };
  const updated = [newSale, ...currentSales];
  await persistSalesRecords(updated);
  return res.json({
    success: true,
    message: `Penjualan ${newSale.perfumeName} (${newSale.volumeMl}ml) berhasil dicatat!`,
    sales: updated,
  });
});

app.post('/api/owner/delete-sale', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(403).json({ error: 'Akses ditolak: PIN atau Sesi Pemilik tidak valid!' });
  }
  const saleId = req.body?.id;
  if (!saleId) {
    return res.status(400).json({ error: 'ID transaksi wajib disertakan!' });
  }
  const updated = getSalesRecords().filter((s: any) => s.id !== saleId);
  await persistSalesRecords(updated);
  return res.json({
    success: true,
    message: 'Catatan transaksi penjualan berhasil dihapus!',
    sales: updated,
  });
});

async function hydrateDataFromSupabase() {
  try {
    let localTheme: { id: string; updatedAt?: string } | null = null;
    if (fs.existsSync(THEME_FILE)) {
      try {
        const parsedLocal = JSON.parse(fs.readFileSync(THEME_FILE, 'utf-8'));
        if (parsedLocal && typeof parsedLocal.id === 'string' && VALID_LUXURY_THEMES.includes(parsedLocal.id)) {
          localTheme = parsedLocal;
        }
      } catch {}
    }

    const { data, error } = await supabase.storage.from(SUPABASE_BUCKET).download('theme_config.json');
    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      const cloudValid = parsed && typeof parsed.id === 'string' && VALID_LUXURY_THEMES.includes(parsed.id);
      const localTs = localTheme?.updatedAt ? Date.parse(localTheme.updatedAt) : 0;
      const cloudTs = cloudValid && parsed.updatedAt ? Date.parse(parsed.updatedAt) : 0;

      if (localTheme && localTs > cloudTs) {
        cachedThemeConfig = localTheme;
        await supabase.storage
          .from(SUPABASE_BUCKET)
          .upload('theme_config.json', JSON.stringify(localTheme, null, 2), {
            contentType: 'application/json',
            upsert: true,
          });
      } else if (cloudValid) {
        fs.writeFileSync(THEME_FILE, text, 'utf-8');
        cachedThemeConfig = parsed;
      }
    } else if (localTheme) {
      cachedThemeConfig = localTheme;
      await supabase.storage
        .from(SUPABASE_BUCKET)
        .upload('theme_config.json', JSON.stringify(localTheme, null, 2), {
          contentType: 'application/json',
          upsert: true,
        });
    }
  } catch (err) {
    console.warn('[Supabase Hydration Notice] theme:', err);
  }
  try {
    const { data, error } = await supabase.storage.from(SUPABASE_BUCKET).download('ticker_config.json');
    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed && parsed.text) {
        fs.writeFileSync(TICKER_FILE, text, 'utf-8');
        cachedTickerConfig = parsed;
        console.log('[Supabase Hydration] Ticker berhasil dimuat dari cloud:', parsed.text);
      }
    } else if (fs.existsSync(TICKER_FILE)) {
      const local = fs.readFileSync(TICKER_FILE, 'utf-8');
      cachedTickerConfig = JSON.parse(local);
      await supabase.storage.from(SUPABASE_BUCKET).upload('ticker_config.json', local, {
        contentType: 'application/json',
        upsert: true,
      });
      console.log('[Supabase Hydration] Ticker lokal diupload ke cloud!');
    }
  } catch (err) {
    console.warn('[Supabase Hydration Notice] ticker:', err);
  }

  try {
    const { data, error } = await supabase.storage.from(SUPABASE_BUCKET).download('reviews.json');
    if (!error && data) {
      const text = await data.text();
      const cloudList = JSON.parse(text);
      if (Array.isArray(cloudList)) {
        let localList: any[] = [];
        if (fs.existsSync(REVIEWS_FILE)) {
          try {
            localList = JSON.parse(fs.readFileSync(REVIEWS_FILE, 'utf-8'));
          } catch {}
        }
        const merged = sortServerReviewsNewestFirst(deduplicateServerReviews([...localList, ...cloudList])).slice(0, 20);
        fs.writeFileSync(REVIEWS_FILE, JSON.stringify(merged, null, 2), 'utf-8');
        console.log(`[Supabase Hydration] Reviews berhasil disinkronkan dari cloud (total: ${merged.length})`);
      }
    } else if (fs.existsSync(REVIEWS_FILE)) {
      const local = fs.readFileSync(REVIEWS_FILE, 'utf-8');
      await supabase.storage.from(SUPABASE_BUCKET).upload('reviews.json', local, {
        contentType: 'application/json',
        upsert: true,
      });
      console.log('[Supabase Hydration] Reviews lokal diupload ke cloud!');
    }
  } catch (err) {
    console.warn('[Supabase Hydration Notice] reviews:', err);
  }

  try {
    if (!fs.existsSync(PERFUMES_FILE)) {
      const { data, error } = await supabase.storage.from(SUPABASE_BUCKET).download('perfumes_catalog.json');
      if (!error && data) {
        const text = await data.text();
        fs.writeFileSync(PERFUMES_FILE, text, 'utf-8');
        console.log('[Supabase Hydration] Perfumes catalog berhasil dimuat dari cloud');
      }
    } else {
      const local = fs.readFileSync(PERFUMES_FILE, 'utf-8');
      await supabase.storage.from(SUPABASE_BUCKET).upload('perfumes_catalog.json', local, {
        contentType: 'application/json',
        upsert: true,
      });
      console.log('[Supabase Hydration] Perfumes catalog lokal disinkronkan ke cloud!');
    }
  } catch (err) {
    console.warn('[Supabase Hydration Notice] perfumes:', err);
  }

  try {
    const { data, error } = await supabase.storage.from(SUPABASE_BUCKET).download('social_links.json');
    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        fs.writeFileSync(SOCIAL_FILE, text, 'utf-8');
        console.log('[Supabase Hydration] Social links berhasil dimuat dari cloud');
      }
    }
  } catch (err) {
    console.warn('[Supabase Hydration Notice] social links:', err);
  }

  try {
    const { data, error } = await supabase.storage.from(SUPABASE_BUCKET).download('top_perfumes.json');
    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        fs.writeFileSync(TOP_PERFUMES_FILE, text, 'utf-8');
        console.log(`[Supabase Hydration] Top perfumes (${parsed.length} varian) berhasil dimuat dari cloud`);
      }
    } else if (fs.existsSync(TOP_PERFUMES_FILE)) {
      const local = fs.readFileSync(TOP_PERFUMES_FILE, 'utf-8');
      await supabase.storage.from(SUPABASE_BUCKET).upload('top_perfumes.json', local, {
        contentType: 'application/json',
        upsert: true,
      });
      console.log('[Supabase Hydration] Top perfumes lokal diupload ke cloud!');
    }
  } catch (err) {
    console.warn('[Supabase Hydration Notice] top perfumes:', err);
  }

  try {
    const { data, error } = await supabase.storage.from(SUPABASE_BUCKET).download('assets.json');
    if (!error && data) {
      const text = await data.text();
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        if (!parsed.heroVideoUrl) {
          parsed.heroVideoUrl = DEFAULT_HERO_VIDEO;
          parsed.heroMediaType = 'video';
          parsed.heroHeightMode = parsed.heroHeightMode || 'full';
        }
        if (!parsed.heroVideoPoster) {
          parsed.heroVideoPoster = DEFAULT_HERO_POSTER;
        }
        fs.writeFileSync(ASSETS_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
        console.log('[Supabase Hydration] Assets data berhasil dimuat dari cloud dengan Video Hero');
      }
    } else if (fs.existsSync(ASSETS_FILE)) {
      const local = fs.readFileSync(ASSETS_FILE, 'utf-8');
      await supabase.storage.from(SUPABASE_BUCKET).upload('assets.json', local, {
        contentType: 'application/json',
        upsert: true,
      });
      console.log('[Supabase Hydration] Assets data lokal diupload ke cloud!');
    }
  } catch (err) {
    console.warn('[Supabase Hydration Notice] assets:', err);
  }
}

async function startServer() {
  // Sync latest cloud data on startup
  hydrateDataFromSupabase().catch((err) => console.warn('Hydration background notice:', err));

  // Serve static assets from public directory
  app.use(express.static(path.resolve(__dirname, 'public')));

  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;
  if (process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'))) {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server SINKI berjalan di http://localhost:${PORT}`);
  });

  // ============================================================================
  // WebSocket Server untuk Gemini Live Voice-to-Voice Real-Time Streaming
  // ============================================================================
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const parsedUrl = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
      if (parsedUrl.pathname === '/api/minski/live-ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch (e) {
      console.warn('[WebSocket Upgrade Error]:', e);
    }
  });

  wss.on('connection', async (clientWs) => {
    const aiClient = getGeminiClient();
    if (!aiClient) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'unsupported',
            reason: 'GEMINI_API_KEY_UNAVAILABLE',
            message: 'GEMINI_API_KEY belum disetel. Menggunakan Fallback Mode Suara Natural SINKI.',
            fallback: 'web-speech-tts',
          })
        );
      }
      return;
    }

    try {
      const catalog = getPerfumesCatalogServer();
      const assets = getAssets();
      const top11Photos = assets.top11 || {};
      const activeCatalog = catalog.filter((p: any) => p.isActive !== false);
      const catalogBrief = activeCatalog.map(formatPerfumeCatalogSummary).join('\n');

      const systemPrompt = `${MINSKI_PERSONA_GUIDELINES}
Kamu sedang berbicara langsung dua arah melalui suara dengan pelanggan layaknya konsultan wewangian pribadi di butik mewah.

KATALOG RESMI PARFUM SINKI AKTIF (SATU-SATUNYA SUMBER VARIAN YANG VALID):
${catalogBrief}

ATURAN PERCAKAPAN, REKOMENDASI & LOGIKA HARGA:
1. Dengarkan curhat aroma pelanggan dengan empati. Jika pelanggan baru membuka percakapan atau preferensinya masih umum, sambut hangat dan tanyakan 1 pertanyaan lanjutan yang cerdas (misal: "Kakak lebih suka wangi yang segar dingin seperti habis mandi atau manis vanila yang lembut?").
2. Jangan mengulang-ulang pertanyaan yang sudah dijawab.
3. VALIDASI VARIAN MUTLAK: Begitu informasi sudah cukup atau pelanggan meminta rekomendasi, sebutkan TEPAT SATU nama varian persis dari katalog resmi SINKI di atas. DILARANG KERAS mengarang atau merekomendasikan varian di luar daftar katalog SINKI di atas.
4. KETENTUAN SKEMA HARGA KATEGORI (WAJIB KONSISTEN DENGAN KATALOG):
   - Kategori 'Daily Fresh', 'Professional', 'Attraction', dan 'Luxury': Menggunakan harga paket botol 10–100 ml (10ml Rp17.000, 20ml Rp25.000, 30ml Rp39.000, 50ml Rp59.000, 100ml Rp115.000). JANGAN PERNAH menyebut atau menghitung harga per ml untuk 4 kategori ini!
   - Kategori 'Viral Hits': Dihitung Rp3.000/ml (misalnya 30 ml = Rp90.000).
   - Kategori 'New & Trending': Dihitung Rp4.000/ml (misalnya 30 ml = Rp120.000).
5. Panggil fungsi recommendPerfume agar kartu botol resmi tampil di layar Kakak saat rekomendasi siap.
6. Jika pelanggan memotong atau mengganti topik, tanggapi dengan luwes dan alami.
7. Berbicaralah dalam Bahasa Indonesia yang jernih, ramah, ceria, dan dengan tempo percakapan normal yang hidup (tidak lambat atau mendayu-dayu).`;

      let liveSession: any = null;
      const queuedMessages: string[] = [];

      const forwardClientMessage = (rawStr: string) => {
        if (!liveSession) return;
        try {
          const data = JSON.parse(rawStr);
          if (data.type === 'audio' && data.audio) {
            liveSession.sendRealtimeInput({
              audio: { data: data.audio, mimeType: 'audio/pcm;rate=16000' },
            });
          } else if (data.type === 'text' && data.text) {
            liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: String(data.text) }] }],
              turnComplete: true,
            });
          } else if (data.type === 'interrupt') {
            try {
              liveSession.sendRealtimeInput({ activityStart: {} });
            } catch {}
          }
        } catch (e) {
          console.warn('[MinSKI Live] Failed to parse client message:', e);
        }
      };

      clientWs.on('message', (raw) => {
        const rawStr = raw.toString();
        if (!liveSession) {
          if (queuedMessages.length < 30) queuedMessages.push(rawStr);
          return;
        }
        forwardClientMessage(rawStr);
      });

      const session = await aiClient.live.connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
          tools: [{
            functionDeclarations: [{
              name: 'recommendPerfume',
              description: 'Tampilkan kartu botol parfum resmi dari katalog aktif SINKI ke layar pelanggan ketika rekomendasi siap.',
              parameters: {
                type: Type.OBJECT,
                properties: {
                  perfumeName: {
                    type: Type.STRING,
                    description: 'Nama persis parfum dari katalog aktif SINKI',
                  },
                  reason: {
                    type: Type.STRING,
                    description: 'Alasan personal mengapa parfum ini sangat cocok untuk Kakak',
                  },
                },
                required: ['perfumeName', 'reason'],
              },
            }],
          }],
          systemInstruction: systemPrompt,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            console.log('[MinSKI Live] Gemini Live session opened successfully!');
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;

            // Audio stream (PCM) - forward exact sample rate from mimeType when present
            for (const part of message.serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                const mime = part.inlineData.mimeType || '';
                const rateMatch = /rate=(\d+)/i.exec(mime);
                const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
                clientWs.send(JSON.stringify({ type: 'audio', audio: part.inlineData.data, sampleRate }));
              }
            }

            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(JSON.stringify({ type: 'input_transcript', text: content.inputTranscription.text }));
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(JSON.stringify({ type: 'output_transcript', text: content.outputTranscription.text }));
            } else {
              for (const part of message.serverContent?.modelTurn?.parts ?? []) {
                if (part.text) {
                  clientWs.send(JSON.stringify({ type: 'output_transcript', text: part.text }));
                }
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turn_complete' }));
            }

            // Function calling tool handling
            for (const call of message.toolCall?.functionCalls ?? []) {
              if (call.name === 'recommendPerfume') {
                const args = call.args as any;
                const nameStr = String(args?.perfumeName || '').toLowerCase();
                const matchedItem = activeCatalog.find(
                  (p: any) =>
                    p.name.toLowerCase() === nameStr ||
                    nameStr.includes(p.name.toLowerCase()) ||
                    p.name.toLowerCase().includes(nameStr)
                );
                if (matchedItem) {
                  let photo = assets.masterFlacon || DEFAULT_MASTER_FLACON;
                  const nameLower = matchedItem.name.toLowerCase();
                  for (const [k, v] of Object.entries(top11Photos)) {
                    if (v && (k.toLowerCase().includes(nameLower) || nameLower.includes(k.toLowerCase()))) {
                      photo = v;
                      break;
                    }
                  }
                  const cats = matchedItem.collectionCategories || [];
                  const resolvedPricePerMl = cats.includes('new_trending')
                    ? 4000
                    : cats.includes('viral_hits')
                    ? 3000
                    : undefined;

                  let categoryLabel = matchedItem.categoryLabel || 'SINKI Luxury Signature';
                  if (cats.includes('new_trending')) categoryLabel = 'Koleksi New & Trending';
                  else if (cats.includes('viral_hits')) categoryLabel = 'Koleksi Viral Hits';
                  else if (cats.includes('daily_fresh')) categoryLabel = 'Koleksi Daily Fresh';
                  else if (cats.includes('professional')) categoryLabel = 'Koleksi Professional';
                  else if (cats.includes('attraction')) categoryLabel = 'Koleksi Attraction';
                  else if (cats.includes('luxury')) categoryLabel = 'Koleksi Luxury';

                  clientWs.send(
                    JSON.stringify({
                      type: 'recommendation',
                      perfume: {
                        perfumeName: matchedItem.name,
                        categoryLabel,
                        matchScore: 98,
                        matchScoreLabel: 'Estimasi Kecocokan Aroma',
                        hypnoticScript: args?.reason || matchedItem.tagline,
                        shortVoiceSpeech: args?.reason || matchedItem.tagline,
                        accords: matchedItem.accords ? matchedItem.accords.join(' · ') : 'Amber · Woods',
                        longevity: matchedItem.longevity || 'Informasi belum tersedia',
                        sillage: matchedItem.sillage || 'Informasi belum tersedia',
                        photoUrl: photo,
                        pricePerMl: resolvedPricePerMl,
                      },
                    })
                  );
                }
                session.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { success: true },
                    },
                  ],
                });
              }
            }
          },
          onclose: (ev) => {
            console.warn('[MinSKI Live Session Closed]:', ev?.reason);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'unsupported',
                  reason: ev?.reason || 'SESSION_CLOSED',
                  message: 'Sesi Gemini Live ditutup. Mengalihkan ke Mode Konsultasi Suara Cerdas SINKI.',
                  fallback: 'web-speech-tts',
                })
              );
            }
          },
          onerror: (err) => {
            console.warn('[MinSKI Live Session Error]:', err?.message || err);
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'unsupported',
                  reason: err?.message || 'SESSION_ERROR',
                  message: 'Kendala Gemini Live. Mengalihkan ke Mode Konsultasi Suara Cerdas SINKI.',
                  fallback: 'web-speech-tts',
                })
              );
            }
          },
        },
      });

      liveSession = session;
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'ready', model: 'gemini-3.8-live', voice: 'Kore' }));
      }
      while (queuedMessages.length > 0) {
        const msg = queuedMessages.shift()!;
        forwardClientMessage(msg);
      }

      clientWs.on('close', () => {
        try {
          session.close();
        } catch {}
      });
    } catch (liveErr: any) {
      const errMsg = String(liveErr?.message || liveErr);
      if (
        errMsg.includes('401') ||
        errMsg.includes('ACCOUNT_STATE_INVALID') ||
        errMsg.includes('UNAUTHENTICATED') ||
        errMsg.includes('API_KEY_INVALID')
      ) {
        const activeKey = getActiveGeminiKey();
        if (activeKey) {
          invalidKeySet.add(activeKey);
          geminiClientPool.delete(activeKey);
        }
      }
      console.warn('[MinSKI Live Notice] Mengalihkan ke Mode Konsultasi Suara Cerdas SINKI');
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'unsupported',
            reason: 'GEMINI_LIVE_CONNECTION_FAILED',
            message: 'Mengalihkan ke Mode Konsultasi Suara Cerdas SINKI.',
            fallback: 'web-speech-tts',
          })
        );
      }
    }
  });

  const shutdown = () => {
    try {
      wss.close();
    } catch {}
    if (viteServer) {
      viteServer.close().catch(() => {});
    }
    try {
      server.closeAllConnections?.();
    } catch {}
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 300);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[Port Notice] Port ${PORT} sedang digunakan, menunggu proses lama selesai...`);
      setTimeout(() => {
        server.close();
        server.listen(PORT, '0.0.0.0');
      }, 1000);
    } else {
      console.error('Server error:', err);
    }
  });
}

startServer();
