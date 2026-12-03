const FORMSUBMIT_URL = 'https://formsubmit.co/ajax/adeeshymountainmanor@gmail.com';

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

  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'adeeshy-mountain-manor.vercel.app';
  const siteOrigin = `${proto}://${host}`;

  const payload = {
    name,
    email,
    phone: phone || 'Not provided',
    message,
    _subject: subject,
    _replyto: email,
    _template: 'table',
    _captcha: 'false',
  };
  if (body.preferred_sanctuary) payload.preferred_sanctuary = String(body.preferred_sanctuary).trim();
  if (body.first_name) payload.first_name = String(body.first_name).trim();
  if (body.last_name) payload.last_name = String(body.last_name).trim();

  try {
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
    return res.status(ok ? 200 : 502).json({
      success: ok ? 'true' : 'false',
      message: data.message || (ok ? 'Inquiry sent.' : 'Upstream mail service declined delivery.'),
    });
  } catch (err) {
    return res.status(502).json({
      success: 'false',
      message: (err && err.message) ? err.message : 'Unable to reach mail service.',
    });
  }
};
