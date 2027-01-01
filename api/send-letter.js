'use strict';
/* ============================================================
   POST /api/send-letter
   Validates the letter, builds the keepsake PDF and emails it
   through Resend. Nothing is stored and letter content is never logged.

   Environment variables (set in your host's dashboard, never in the browser):
     RESEND_API_KEY   the Resend API key
     RESEND_FROM      a sender on a domain verified in Resend,
                      e.g. "The Enchanted Garden <letters@yourdomain.com>"

   Written as a plain (req, res) handler so it runs on Vercel as-is;
   see README.md for Netlify or other hosts.
   ============================================================ */

const { buildLetterPdf } = require('../lib/pdf');

const LIMITS = { recipient: 60, title: 100, content: 1500, sender: 60, email: 254 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SUBJECT = 'A Little Letter from the Enchanted Garden';
const BODY_TEXT =
  'Your little letter has bloomed and is ready to be opened. Find your PDF letter attached. May it bring a little magic to your day.';
const MAX_BODY_BYTES = 16 * 1024;

/* ---------- best-effort rate limit ----------
   Kept in memory, so each warm serverless instance counts separately.
   For strict limits across all instances, back this with a shared store
   (for example Upstash Redis or Vercel KV). */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (!times.some((t) => now - t < WINDOW_MS)) hits.delete(key);
    }
  }
  return false;
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return String(forwarded).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (_) { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

const str = (v) => (typeof v === 'string' ? v : '');

function validate(input) {
  const data = {
    recipient: str(input.recipient).trim(),
    title: str(input.title).trim(),
    content: str(input.content),
    sender: str(input.sender).trim(),
    email: str(input.email).trim(),
  };
  const errors = {};
  if (!data.recipient) errors.recipient = 'Please add a recipient name.';
  else if (data.recipient.length > LIMITS.recipient) errors.recipient = 'Recipient name is too long.';
  if (!data.title) errors.title = 'Please give your letter a title.';
  else if (data.title.length > LIMITS.title) errors.title = 'Title is too long.';
  if (!data.content.trim()) errors.content = 'Your letter needs some words in it.';
  else if (data.content.length > LIMITS.content) errors.content = 'Please keep your letter under 1500 characters.';
  if (data.sender.length > LIMITS.sender) errors.sender = 'Sender name is too long.';
  if (!data.email || data.email.length > LIMITS.email || !EMAIL_RE.test(data.email)) {
    errors.email = 'Please enter a valid email address.';
  }
  return { data, errors };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  if (rateLimited(clientIp(req))) {
    return sendJson(res, 429, { error: 'You have written a lot of letters just now. Please rest a little and try again soon.' });
  }

  let input;
  try {
    input = await readBody(req);
  } catch (err) {
    return sendJson(res, err.status || 400, { error: err.status === 413 ? 'Your letter is too large.' : 'We could not read your letter. Please try again.' });
  }
  if (!input || typeof input !== 'object') {
    return sendJson(res, 400, { error: 'We could not read your letter. Please try again.' });
  }

  // Honeypot: real visitors never fill this in. Pretend success so bots learn nothing.
  if (str(input.company).trim()) return sendJson(res, 200, { ok: true });

  const { data, errors } = validate(input);
  const firstError = Object.values(errors)[0];
  if (firstError) return sendJson(res, 400, { error: firstError, fields: errors });

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!apiKey || !from) {
    console.error('Email is not configured: set RESEND_API_KEY and RESEND_FROM.');
    return sendJson(res, 500, { error: 'Letters cannot be sent right now. Please try again later.' });
  }

  try {
    const pdf = buildLetterPdf(data);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [data.email],
        subject: SUBJECT,
        text: BODY_TEXT,
        attachments: [
          { filename: 'enchanted-letter.pdf', content: pdf.toString('base64') },
        ],
      }),
    });

    if (!response.ok) {
      // Log the status only, never the letter or the recipient address.
      console.error(`Resend responded with status ${response.status}`);
      return sendJson(res, 502, { error: 'We could not deliver your letter just now. Please try again.' });
    }
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('Letter delivery failed:', err && err.name ? err.name : 'unknown error');
    return sendJson(res, 500, { error: 'Something went wrong while sending. Please try again.' });
  }
};

module.exports.validate = validate;
