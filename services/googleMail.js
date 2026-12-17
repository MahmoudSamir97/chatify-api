const { createHmac } = require('node:crypto');

const sendGoogleMail = async (to, link) => {
  const { GOOGLE_MAIL_URL: endpoint, GOOGLE_MAIL_KEY: key } = process.env;
  if (
    !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(
      endpoint,
    ) ||
    !key ||
    key.length < 32
  ) {
    throw new Error('Invalid Google mail configuration');
  }

  const payload = JSON.stringify({ time: Date.now(), to, link });
  const signature = createHmac('sha256', key).update(payload).digest('hex');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload, signature }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok || (await response.json()).ok !== true) {
    throw new Error('Google mail delivery was not confirmed');
  }
};

module.exports = sendGoogleMail;
