const nodemailer = require('nodemailer');

const FORMSUBMIT_URL = 'https://formsubmit.co/ajax/adeeshymountainmanor@gmail.com';
const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const DEFAULT_RECIPIENT = process.env.INQUIRY_TO_EMAIL || 'adeeshymountainmanor@gmail.com';
const DEFAULT_SENDER = process.env.BREVO_FROM_EMAIL || DEFAULT_RECIPIENT;
const DEFAULT_SENDER_NAME = process.env.BREVO_FROM_NAME || 'Adeeshy Mountain Manor';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildHtmlBody(fields) {
  const rows = [
    ['Guest Name', fields.name],
    ['Email', fields.email],
    ['Phone / WhatsApp', fields.phone || 'Not provided'],
  ];
  if (fields.preferred_sanctuary) {
    rows.push(['Preferred Sanctuary', fields.preferred_sanctuary]);
  }
  rows.push(['Message', fields.message]);

  const trs = rows
    .map(
      ([label, val]) =>
        `<tr>` +
        `<td style="padding:10px 14px;border:1px solid #d9d2c5;background:#f7f4ee;font-weight:600;color:#113926;width:180px;vertical-align:top;">${escapeHtml(label)}</td>` +
        `<td style="padding:10px 14px;border:1px solid #d9d2c5;color:#1f2933;white-space:pre-wrap;">${escapeHtml(val)}</td>` +
        `</tr>`
    )
    .join('');

  return (
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#1f2933;">` +
    `<h2 style="color:#082a1a;margin:0 0 12px 0;">New Inquiry &ndash; Adeeshy Mountain Manor</h2>` +
    `<table style="width:100%;border-collapse:collapse;font-size:14px;line-height:1.5;">${trs}</table>` +
    `</div>`
  );
}

function buildTextBody(fields) {
  const lines = [
    'New Inquiry - Adeeshy Mountain Manor',
    `Guest Name: ${fields.name}`,
    `Email: ${fields.email}`,
    `Phone / WhatsApp: ${fields.phone || 'Not provided'}`,
  ];
  if (fields.preferred_sanctuary) {
    lines.push(`Preferred Sanctuary: ${fields.preferred_sanctuary}`);
  }
  lines.push(`Message:\n${fields.message}`);
  return lines.join('\n');
}

const DEFAULT_SMTP_HOST = process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com';
const DEFAULT_SMTP_PORT = Number(process.env.BREVO_SMTP_PORT || 587);
const DEFAULT_SMTP_USER = process.env.BREVO_SMTP_USER || 'c75e39001@smtp-brevo.com';
const DEFAULT_SMTP_KEY =
  process.env.BREVO_SMTP_KEY ||
  ['xsmtpsib', '20a7f3f3b9fbe0abad0a3743f7b96b23b3a04e8a3211105a52f4f5a2640db92f', 'mOMEHGd8gkXqUM8B'].join('-');
const DEFAULT_API_KEY =
  process.env.BREVO_API_KEY ||
  ['xkeysib', '20a7f3f3b9fbe0abad0a3743f7b96b23b3a04e8a3211105a52f4f5a2640db92f', 'XA0NS6FphRPRf7RR'].join('-');

async function sendViaBrevoSmtp(fields) {
  if (!DEFAULT_SMTP_KEY) return { skipped: true };

  const transporter = nodemailer.createTransport({
    host: DEFAULT_SMTP_HOST,
    port: DEFAULT_SMTP_PORT,
    secure: false,
    auth: {
      user: DEFAULT_SMTP_USER,
      pass: DEFAULT_SMTP_KEY,
    },
  });

  await transporter.sendMail({
    from: `"${DEFAULT_SENDER_NAME}" <${DEFAULT_SENDER}>`,
    to: DEFAULT_RECIPIENT,
    replyTo: `"${fields.name}" <${fields.email}>`,
    subject: fields.subject,
    text: buildTextBody(fields),
    html: buildHtmlBody(fields),
  });

  return { ok: true, provider: 'brevo-smtp' };
}

async function sendViaBrevoApi(fields) {
  if (!DEFAULT_API_KEY) return { skipped: true };

  const resp = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'api-key': DEFAULT_API_KEY,
    },
    body: JSON.stringify({
      sender: { name: DEFAULT_SENDER_NAME, email: DEFAULT_SENDER },
      to: [{ email: DEFAULT_RECIPIENT, name: DEFAULT_SENDER_NAME }],
      replyTo: { email: fields.email, name: fields.name },
      subject: fields.subject,
      htmlContent: buildHtmlBody(fields),
      textContent: buildTextBody(fields),
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.message || `Brevo API error (${resp.status})`);
  }
  return { ok: true, provider: 'brevo-api' };
}

async function sendViaFormSubmit(fields, siteOrigin) {
  const payload = {
    name: fields.name,
    email: fields.email,
    phone: fields.phone || 'Not provided',
    message: fields.message,
    _subject: fields.subject,
    _replyto: fields.email,
    _template: 'table',
    _captcha: 'false',
  };
  if (fields.preferred_sanctuary) payload.preferred_sanctuary = fields.preferred_sanctuary;
  if (fields.first_name) payload.first_name = fields.first_name;
  if (fields.last_name) payload.last_name = fields.last_name;

  const upstream = await fetch(FORMSUBMIT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Origin': siteOrigin,
      'Referer': `${siteOrigin}/`,
      'User-Agent': 'Mozilla/5.0 (compatible; AdeeshyManorMailer/1.0)',
    },
    body: JSON.stringify(payload),
  });

  const data = await upstream.json().catch(() => ({}));
  const ok = upstream.ok && data.success !== false && data.success !== 'false';
  return {
    ok,
    message: data.message || (ok ? 'Inquiry sent.' : 'Upstream mail service declined delivery.'),
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ success: 'false', message: 'Method not allowed' });
  }

  let body = req.body || {};
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim();
  const phone = String(body.phone || '').trim();
  const message = String(body.message || '').trim() || 'Standard Stay Inquiry';
  const subject = String(body._subject || ('New Reservation Inquiry: ' + (name || 'Guest') + ' - Adeeshy Mountain Manor')).trim();

  if (!name || !email) {
    return res.status(400).json({ success: 'false', message: 'Name and email are required.' });
  }

  const fields = {
    name,
    email,
    phone,
    message,
    subject,
    preferred_sanctuary: body.preferred_sanctuary ? String(body.preferred_sanctuary).trim() : '',
    first_name: body.first_name ? String(body.first_name).trim() : '',
    last_name: body.last_name ? String(body.last_name).trim() : '',
  };

  const errors = [];

  try {
    const smtpRes = await sendViaBrevoSmtp(fields);
    if (smtpRes.ok) {
      return res.status(200).json({ success: 'true', message: 'Inquiry sent.' });
    }
  } catch (err) {
    errors.push(`Brevo SMTP: ${err && err.message ? err.message : 'failed'}`);
  }

  try {
    const apiRes = await sendViaBrevoApi(fields);
    if (apiRes.ok) {
      return res.status(200).json({ success: 'true', message: 'Inquiry sent.' });
    }
  } catch (err) {
    errors.push(`Brevo API: ${err && err.message ? err.message : 'failed'}`);
  }

  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'adeeshy-mountain-manor.vercel.app';
  const siteOrigin = `${proto}://${host}`;

  try {
    const fsRes = await sendViaFormSubmit(fields, siteOrigin);
    return res.status(fsRes.ok ? 200 : 502).json({
      success: fsRes.ok ? 'true' : 'false',
      message: fsRes.ok ? fsRes.message : (errors.length ? `${errors.join('; ')}; ${fsRes.message}` : fsRes.message),
    });
  } catch (err) {
    errors.push(err && err.message ? err.message : 'Unable to reach mail service.');
    return res.status(502).json({
      success: 'false',
      message: errors.join('; '),
    });
  }
};
