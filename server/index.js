import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validatePublicUrl } from './security.js';
import { analyzeWebsite } from './analyzer.js';
import { generateFrontend, modifyFrontend } from './ai.js';

const app = express();
const PORT = Number(process.env.PORT || 3001);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const allowedOrigins = CLIENT_ORIGIN.split(',').map(x => x.trim()).filter(Boolean);
const MAX_REQUESTS_PER_HOUR = Math.max(1, Number(process.env.MAX_REQUESTS_PER_HOUR || 5));
const MAX_CONCURRENT_JOBS = Math.max(1, Number(process.env.MAX_CONCURRENT_JOBS || 1));
let activeJobs = 0;
const buckets = new Map();
const WINDOW = 60 * 60 * 1000;

app.disable('x-powered-by');
app.use(cors({ origin: (origin, callback) => {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  callback(new Error('Origin not allowed by CORS'));
}}));
app.use(express.json({ limit: '2mb' }));

function requireAccessToken(req, res, next) {
  const expected = process.env.CLONER_ACCESS_TOKEN;
  if (!expected || expected.length < 16) {
    return res.status(503).json({ error: 'CLONER_ACCESS_TOKEN must be configured (at least 16 characters).' });
  }
  const received = req.get('x-cloner-token') || '';
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Invalid access token.' });
  }
  next();
}

function rateLimit(req, res, next) {
  const now = Date.now();
  const ip = req.ip;
  // In-memory limiter is per process. Use an external gateway for production-scale hosting.
  if (buckets.size > 5000) {
    for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  }
  const bucket = buckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW });
    return next();
  }
  if (bucket.count >= MAX_REQUESTS_PER_HOUR) {
    res.set('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
    return res.status(429).json({ error: 'Hourly request limit reached. Please try later.' });
  }
  bucket.count += 1;
  next();
}

async function limitedJob(res, operation) {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.startsWith('your_')) {
    return res.status(503).json({ error: 'OpenAI API key is not configured on the server.' });
  }
  if (activeJobs >= MAX_CONCURRENT_JOBS) {
    return res.status(429).json({ error: 'Server is busy. Please retry shortly.' });
  }
  activeJobs++;
  try {
    const value = await operation();
    return res.json(value);
  } catch (err) {
    console.error('Cloner task failed:', err);
    const message = err instanceof Error ? err.message : 'The request failed.';
    return res.status(400).json({ error: message });
  } finally {
    activeJobs--;
  }
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'ai-frontend-cloner' }));
app.post('/api/clone', requireAccessToken, rateLimit, async (req, res) => {
  return limitedJob(res, async () => {
    if (typeof req.body?.url !== 'string' || req.body.url.length > 2048) {
      throw new Error('Enter a public URL up to 2048 characters.');
    }
    const url = await validatePublicUrl(req.body.url);
    const site = await analyzeWebsite(url);
    const generated = await generateFrontend(site);
    return { url, title: site.title, analysis: site.analysis, screenshot: site.screenshot, generated };
  });
});
app.post('/api/modify', requireAccessToken, rateLimit, async (req, res) => {
  return limitedJob(res, async () => {
    const { jsx, css, instruction, summary } = req.body || {};
    if (typeof jsx !== 'string' || typeof css !== 'string' || typeof instruction !== 'string' ||
        !jsx.trim() || !css.trim() || !instruction.trim() ||
        jsx.length > 100000 || css.length > 80000 || instruction.length > 1000) {
      throw new Error('A valid JSX, CSS and instruction (up to 1000 characters) are required.');
    }
    const generated = await modifyFrontend({ jsx, css, instruction, sourceSummary: typeof summary === 'string' ? summary.slice(0, 2000) : '' });
    return { generated };
  });
});

const distPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'dist');
app.use(express.static(distPath));
app.get(/^(?!\/api\/).*/, (req, res, next) => {
  res.sendFile(path.join(distPath, 'index.html'), err => { if (err) next(err); });
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error('Server error:', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});
app.listen(PORT, '0.0.0.0', () => console.log('AI Cloner listening on port ' + PORT));
