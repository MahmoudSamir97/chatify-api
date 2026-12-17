jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const nodemailer = require('nodemailer');
const sendEmail = require('../services/sendEmail');
const sendMail = jest.fn().mockResolvedValue({});
const originalEnv = process.env;

beforeAll(() => {
  process.env = {
    ...originalEnv,
    EMAIL_USER: 'login@example.com',
    EMAIL_PASSWORD: 'test-only',
  };
  delete process.env.EMAIL_FROM;
  delete process.env.GOOGLE_MAIL_URL;
  delete process.env.GOOGLE_MAIL_KEY;
  nodemailer.createTransport.mockReturnValue({ sendMail });
});

afterAll(() => {
  process.env = originalEnv;
});

it.each([
  ['sender@example.com', 'sender@example.com'],
  ['', 'login@example.com'],
])(
  'uses the verified sender or falls back to the SMTP login for "%s"',
  async (from, expected) => {
    process.env.EMAIL_FROM = from;
    const user = { email: 'recipient@example.com', username: 'janedev1' };
    await sendEmail(
      user,
      'Verify email',
      () => '<p>Verify</p>',
      'https://example.com',
    );
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        auth: { user: 'login@example.com', pass: 'test-only' },
      }),
    );
    expect(sendMail).toHaveBeenLastCalledWith(
      expect.objectContaining({
        from: `"Chatify" <${expected}>`,
        to: user.email,
      }),
    );
  },
);
