# The Enchanted Letter Garden

Hosted site: https://littlefairyletters.vercel.app/

A dreamy pastel fairy garden where a visitor writes a little letter and has it
delivered as a keepsake PDF.

- **Garden:** layered parallax scenery, flowers that bloom petal by petal
  (click them, or they bloom on their own), and six animated butterflies with
  independently flapping wings that fly curved paths and land on open flowers.
- **Letter:** the envelope opens, the paper unfolds, and a live vintage preview
  updates as you write.
- **Delivery:** the visitor enters an email address and the server emails the
  PDF through Resend. No accounts, passwords or database.

## Files

```
dev-server.js        local start script (npm start) that also serves the email endpoint
public/             the website (the only folder published online)
  index.html        the four screens and the garden stage
  styles.css        palette, layout, bloom and butterfly animation, reduced motion
  app.js            flowers, butterflies, screen flow, letter form
  music.js          soft generated background music
api/send-letter.js  the email logic (validation, honeypot, rate limit, Resend)
netlify/functions/  Netlify wrapper for the email logic
netlify.toml        Netlify settings
lib/pdf.js          keepsake PDF builder, no dependencies
.env.example        the two environment variables you need
```

## Run it on your computer

You need Node.js 18 or newer (download from nodejs.org).

1. Unzip the folder and open a terminal inside it.
2. Copy `.env.example` to a file called `.env` and fill in the two values
   (see "Set up email" below). You can skip this at first to look at the site.
3. Start it:

   ```bash
   npm start
   ```

4. Open http://localhost:3000 in your browser. Press Ctrl+C in the terminal to stop.

The terminal tells you whether email is configured. Errors and send failures
show up in the same terminal window.

## Set up email (Resend)

1. Create a Resend account and an API key.
2. **Verify a domain** in Resend (for example `yourdomain.com`), then create a
   sender on it such as `letters@yourdomain.com`. Resend only sends from
   domains you own. A `gmail.com` address cannot be verified, so it can't be the sender.
3. Add these environment variables in your host's dashboard (never in the
   browser code):

   ```
   RESEND_API_KEY=re_...
   RESEND_FROM="The Enchanted Garden <letters@yourdomain.com>"
   ```

Until both are set, the endpoint returns a friendly error and sends nothing.

## Deploy on Netlify

Only the `public/` folder is published on the web. `.env`, `api/` and `lib/`
are never served. The email endpoint runs as a Netlify Function in
`netlify/functions/`, and `netlify.toml` routes `/api/send-letter` to it.

**Option A: from GitHub (recommended, redeploys on every change)**

1. Create a GitHub repository and push this folder. `.gitignore` keeps `.env` out.
2. In Netlify, choose **Add new site → Import an existing project** and pick the repository.
3. Netlify reads `netlify.toml`, so leave the build settings as they are. Click **Deploy**.

**Option B: Netlify CLI (no GitHub)**

```bash
npm install -g netlify-cli
netlify login
netlify deploy --prod
```

Accept the defaults (publish folder `public`, functions folder `netlify/functions`).

**Add the two environment variables on Netlify**

1. Open your site in Netlify, then go to **Site configuration → Environment variables → Add a variable**.
2. Add `RESEND_API_KEY` with your key (starts with `re_`).
3. Add `RESEND_FROM` with the sender. Type it without quotes, for example:
   `The Enchanted Garden <onboarding@resend.dev>`
4. Click **Deploys → Trigger deploy → Deploy site**. Changed variables only apply to a new deploy.

**About `onboarding@resend.dev`:** keep it while you test. Resend only delivers
from that sender to the email address on your Resend account, so letters to
anyone else won't arrive. Before you share the site, verify your own domain
in Resend and change `RESEND_FROM` on Netlify to an address on it, for example
`letters@yourdomain.com`, then trigger a new deploy.

**Keep `.env` on your computer only.** Use it for local testing. Netlify has its
own copy of the two values, so you don't need to delete `.env`.

**Rate limiting on Netlify** is per function instance, as described below.

## What is and isn't guaranteed

- **Rate limiting is per warm instance.** The built-in limit (5 letters per IP
  every 10 minutes) lives in memory, so serverless instances don't share it.
  For a strict limit, back it with Upstash Redis or Vercel KV.
- **Letter content is never stored or logged.** The server logs only status
  codes and error names.
- **PDF text uses the built-in Times fonts.** Characters outside Latin-1 (most
  emoji, some non-Western scripts) show as `?`. Switching to an embedded font
  removes this limit.
- **Reduced motion:** with `prefers-reduced-motion`, butterflies sit still,
  flowers appear already open, and particles stop.
- **Phones:** fewer butterflies and particles, and the flowers behind the
  envelope are left out so the table stays clear.

## Testing done

These were run against the real code before handing it over:

- PDF output checked with `qpdf --check` and `pdfinfo` (A4, title metadata,
  correct cross-reference table), and the text extracts correctly.
- Email endpoint: 24 checks covering validation of every field, the
  honeypot, method and size limits, the rate limit, and the Resend request
  (sender, recipient, subject, body, PDF attachment, no API key in the payload).
  Resend was stubbed, so **no real email was sent**.
- Browser journey in Chrome: intro, entering the garden, butterflies moving and
  landing on open flowers, flowers blooming petal by petal, the envelope
  opening, the live preview, invalid email rejected, and a successful send
  through to the confirmation screen. Layout checked at 390, 768, 1366 and
  1920 px wide.

**Still to do before launch:** send one real email from the deployed site to
your own inbox, using a verified sender domain, and check the attachment opens.
