const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHmac } = require('node:crypto');
const sendEmail = require('../services/sendEmail');
const sendGoogleMail = require('../services/googleMail');

const originalEnv = process.env;
const originalFetch = global.fetch;
const key = 'a'.repeat(64);
const endpoint = 'https://script.google.com/macros/s/test/exec';
const recipient = 'alex@example.com';
const id = 'f'.repeat(24);
const token = 'b'.repeat(64);
const verify = 'https://chat.example.com/auth/' + id + '/verify/' + token;
const reset =
  'https://chat.example.com/auth/reset-password/' + id + '/' + token;
const deliver = jest.fn();
const quota = jest.fn();
const used = new Map();

// Exercise the deployed script with only the Apps Script services replaced.
const context = vm.createContext({
  PropertiesService: {
    getScriptProperties: () => ({ getProperty: () => key }),
  },
  Utilities: {
    Charset: { UTF_8: 'utf8' },
    computeHmacSha256Signature: (body, secret) =>
      Array.from(
        new Int8Array(createHmac('sha256', secret).update(body).digest()),
      ),
  },
  ContentService: {
    MimeType: { JSON: 'json' },
    createTextOutput: (json) => ({ setMimeType: () => JSON.parse(json) }),
  },
  CacheService: {
    getScriptCache: () => ({
      get: (k) => used.get(k),
      put: (k, v) => used.set(k, v),
    }),
  },
  LockService: {
    getScriptLock: () => ({ waitLock: jest.fn(), releaseLock: jest.fn() }),
  },
  MailApp: { sendEmail: deliver, getRemainingDailyQuota: quota },
});
vm.runInContext(
  fs.readFileSync(
    path.join(__dirname, '../integrations/google-mail/Code.gs'),
    'utf8',
  ),
  context,
);
const post = (contents) => context.doPost({ postData: { contents } });
const signed = (data) => {
  const payload = JSON.stringify(data);
  return JSON.stringify({
    payload,
    signature: createHmac('sha256', key).update(payload).digest('hex'),
  });
};

beforeEach(() => {
  used.clear();
  jest.clearAllMocks();
  process.env = {
    ...originalEnv,
    GOOGLE_MAIL_KEY: key,
    GOOGLE_MAIL_URL: endpoint,
  };
  global.fetch = jest.fn(async (_, options) => ({
    ok: true,
    json: async () => post(options.body),
  }));
});
afterEach(() => {
  global.fetch = originalFetch;
  process.env = originalEnv;
});

it.each([
  [verify, 'Verify your Chatify email'],
  [reset, 'Reset your Chatify password'],
])(
  'delivers only the intended account action for %s',
  async (link, subject) => {
    await sendEmail({ email: recipient }, 'Ignored', jest.fn(), link);
    expect(global.fetch).toHaveBeenCalledWith(
      endpoint,
      expect.objectContaining({ method: 'POST' }),
    );
    const body = global.fetch.mock.calls[0][1].body;
    expect(body).not.toContain(key);
    expect(deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        to: recipient,
        name: 'Chatify',
        subject,
        htmlBody: expect.stringContaining(link),
      }),
    );
    expect(post(body).ok).toBe(false);
    expect(deliver).toHaveBeenCalledTimes(1);
  },
);

it('rejects invalid signatures, stale requests, extra recipients and unrelated links', () => {
  const data = { to: recipient, link: verify, time: Date.now() };
  for (const body of [
    '{}',
    signed(data).replace('alex', 'maya'),
    signed({ ...data, time: data.time - 180000 }),
    signed({ ...data, to: 'alex@example.com,bob@example.com' }),
    signed({ ...data, link: 'https://example.com/' }),
  ]) {
    expect(post(body).ok).toBe(false);
  }
  expect(deliver).not.toHaveBeenCalled();
});

it('checks available quota without sending a message', () => {
  const body = signed({ time: Date.now(), check: true });
  quota.mockReturnValueOnce(5).mockReturnValueOnce(0);
  expect(post(body).ok).toBe(true);
  expect(post(body).ok).toBe(false);
  expect(deliver).not.toHaveBeenCalled();
});

it('rejects incomplete configuration before sending', async () => {
  delete process.env.GOOGLE_MAIL_KEY;
  await expect(sendGoogleMail(recipient, verify)).rejects.toThrow(
    'configuration',
  );
  expect(global.fetch).not.toHaveBeenCalled();
});

it('checks the relay result even on HTTP 200', async () => {
  global.fetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ ok: false }),
  });
  await expect(sendGoogleMail(recipient, verify)).rejects.toThrow(
    'not confirmed',
  );
});
