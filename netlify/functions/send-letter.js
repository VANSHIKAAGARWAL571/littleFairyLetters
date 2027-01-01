'use strict';
/* ============================================================
   Netlify Function wrapper for the email endpoint.
   The real logic lives in api/send-letter.js (shared with the local
   server). This file only translates Netlify's event into the
   (req, res) shape that logic expects, and back again.
   Reached at /api/send-letter thanks to the redirect in netlify.toml.
   ============================================================ */
const handler = require('../../api/send-letter.js');

const lowerKeys = (obj) => Object.fromEntries(
  Object.entries(obj || {}).map(([k, v]) => [k.toLowerCase(), v])
);

exports.handler = async (event) => {
  const headers = lowerKeys(event.headers);
  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : (event.body || '{}');

  let resolveResponse;
  const response = new Promise((resolve) => { resolveResponse = resolve; });

  const req = {
    method: event.httpMethod,
    headers,
    body: rawBody,
    socket: { remoteAddress: headers['x-nf-client-connection-ip'] || '' },
  };
  const res = {
    statusCode: 200,
    _headers: {},
    setHeader(name, value) { this._headers[name] = value; },
    end(body) {
      resolveResponse({ statusCode: this.statusCode, headers: this._headers, body });
    },
  };

  handler(req, res).catch(() => {
    resolveResponse({
      statusCode: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ error: 'Something went wrong while sending. Please try again.' }),
    });
  });

  return response;
};
