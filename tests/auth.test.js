jest.mock('../services/sendEmail');

const request = require('supertest');
const {
  app,
  PASSWORD,
  connectDB,
  disconnectDB,
  createLoggedInUser,
} = require('./helpers');
const sendEmail = require('../services/sendEmail');
const User = require('../models/userModel');
const Token = require('../models/tokenModel');

beforeAll(connectDB);
afterAll(disconnectDB);
beforeEach(() => jest.clearAllMocks());

const newUser = {
  fullname: 'Jane Developer',
  username: 'janedev1',
  email: 'jane@test.com',
  password: PASSWORD,
  confirmPassword: PASSWORD,
};

describe('app', () => {
  it('exposes a health check', async () => {
    const res = await request(app).get('/api/health').expect(200);

    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist').expect(404);

    expect(res.body.status).toBe('fail');
  });

  it('rejects malformed JSON with 400', async () => {
    await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":')
      .expect(400);
  });
});

describe('signup & email verification', () => {
  it('rejects invalid signup data', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...newUser, password: 'weak' })
      .expect(400);

    expect(res.body.errors[0].path).toContain('password');
  });

  it('ignores fields a client must not control', async () => {
    await request(app)
      .post('/api/auth/signup')
      .send({ ...newUser, isVerified: true })
      .expect(400);
  });

  it('creates an unverified user and emails a verification link', async () => {
    await request(app).post('/api/auth/signup').send(newUser).expect(201);

    const user = await User.findOne({ email: newUser.email }).select(
      '+password',
    );
    expect(user.isVerified).toBe(false);
    expect(user.password).not.toBe(PASSWORD);

    const [, subject, , url] = sendEmail.mock.calls[0];
    expect(subject).toBe('Verify email');
    expect(url).toMatch(`http://localhost:3000/auth/${user._id}/verify/`);
  });

  it('rejects a duplicate email', async () => {
    await request(app).post('/api/auth/signup').send(newUser).expect(400);
  });

  it('blocks login until the email is verified', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: PASSWORD })
      .expect(401);

    expect(res.body.message).toMatch(/verify/i);
  });

  it('verifies the email, and opening the link again is harmless', async () => {
    const user = await User.findOne({ email: newUser.email });
    const { token } = await Token.findOne({ userId: user._id });
    const url = `/api/auth/${user._id}/verify/${token}`;

    await request(app).get(url).expect(200);
    await request(app).get(url).expect(200);

    expect((await User.findById(user._id)).isVerified).toBe(true);
    expect(await Token.countDocuments({ userId: user._id })).toBe(0);
  });

  it('rejects a bad verification token', async () => {
    const other = await User.create({
      ...newUser,
      email: 'other@test.com',
      username: 'otheruser1',
    });

    await request(app).get(`/api/auth/${other._id}/verify/nope`).expect(400);
  });
});

describe('login & logout', () => {
  it('rejects a wrong password', async () => {
    await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: 'Wrong1234@' })
      .expect(401);
  });

  it('sets an httpOnly cookie and never returns the password hash', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: PASSWORD })
      .expect(200);

    expect(res.body.user.email).toBe(newUser.email);
    expect(res.body.user.password).toBeUndefined();
    expect(res.headers['set-cookie'][0]).toMatch(/^token=.+HttpOnly/);
  });

  it('protects private routes', async () => {
    await request(app).get('/api/user/profile').expect(401);

    await request(app)
      .get('/api/user/profile')
      .set('Cookie', 'token=not-a-jwt')
      .expect(401);
  });

  it('clears the auth cookie on logout', async () => {
    const { agent } = await createLoggedInUser();

    await agent.get('/api/user/profile').expect(200);

    const res = await agent.post('/api/auth/logout').expect(200);
    expect(res.headers['set-cookie'][0]).toMatch(/^token=;/);

    await agent.get('/api/user/profile').expect(401);
  });
});

describe('password reset', () => {
  it('does not reveal whether an email is registered', async () => {
    const unknown = await request(app)
      .post('/api/auth/forget-password')
      .send({ email: 'nobody@test.com' })
      .expect(200);
    const known = await request(app)
      .post('/api/auth/forget-password')
      .send({ email: newUser.email })
      .expect(200);

    expect(unknown.body.message).toBe(known.body.message);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  const requestLink = async (email) => {
    await request(app)
      .post('/api/auth/forget-password')
      .send({ email })
      .expect(200);
    return '/api' + new URL(sendEmail.mock.calls.at(-1)[3]).pathname;
  };
  const nextPassword = {
    newPassword: 'Updated1@',
    confirmNewPassword: 'Updated1@',
  };

  it('preserves the verification link and keeps each link specific to its action', async () => {
    const data = {
      ...newUser,
      email: 'pending@example.com',
      username: 'pending2',
    };
    await request(app).post('/api/auth/signup').send(data).expect(201);
    const verify = '/api' + new URL(sendEmail.mock.calls[0][3]).pathname;
    const link = await requestLink(data.email);
    const user = await User.findOne({ email: data.email });
    await request(app)
      .post(
        '/api/auth/reset-password/' + user.id + '/' + verify.split('/').pop(),
      )
      .send(nextPassword)
      .expect(401);
    await request(app)
      .get('/api/auth/' + user.id + '/verify/' + link.split('/').pop())
      .expect(400);
    await request(app).get(verify).expect(200);
    await request(app).post(link).send(nextPassword).expect(200);
  });

  it('accepts only the newest reset link, stores a digest and never exposes it', async () => {
    const { agent, user } = await createLoggedInUser();
    const previous = await requestLink(user.email);
    const latest = await requestLink(user.email);
    const stored = await User.findById(user.id).select('+resetDigest');
    expect(stored.resetDigest).toHaveLength(64);
    expect(stored.resetDigest).not.toEqual(latest.split('/').pop());
    const profile = await agent.get('/api/user/profile').expect(200);
    for (const field of ['resetDigest', 'resetExpiresAt', 'sessionVersion'])
      expect(profile.body.user).not.toHaveProperty(field);
    await request(app).post(previous).send(nextPassword).expect(401);
    await request(app)
      .post(latest)
      .send({ ...nextPassword, confirmNewPassword: 'bad' })
      .expect(400);
    await request(app).post(latest).send(nextPassword).expect(200);
    await agent.get('/api/user/profile').expect(401);
    await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: PASSWORD })
      .expect(401);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: nextPassword.newPassword })
      .expect(200);
    await request(app)
      .get('/api/user/profile')
      .set('Cookie', login.headers['set-cookie'])
      .expect(200);
  });

  it('rejects expired links without ending the current session', async () => {
    const { user, agent } = await createLoggedInUser();
    const link = await requestLink(user.email);
    await User.updateOne({ _id: user.id }, { resetExpiresAt: new Date(0) });
    await request(app).post(link).send(nextPassword).expect(401);
    await agent.get('/api/user/profile').expect(200);
  });

  it('consumes a link once even with concurrent password submissions', async () => {
    const { user } = await createLoggedInUser();
    const link = await requestLink(user.email);
    const responses = await Promise.all(
      [1, 2].map(() => request(app).post(link).send(nextPassword)),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('resets the password with the emailed link, once', async () => {
    const url = await requestLink(newUser.email);
    const newPassword = 'Newpassword9#';

    await request(app)
      .post(url)
      .send({ newPassword, confirmNewPassword: newPassword })
      .expect(200);

    await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: newPassword })
      .expect(200);

    await request(app)
      .post(url)
      .send({ newPassword, confirmNewPassword: newPassword })
      .expect(401);
  });
});

describe('profile', () => {
  it('updates allowed fields and ignores empty username', async () => {
    const { agent, user } = await createLoggedInUser();

    const res = await agent
      .patch('/api/user/profile')
      .send({ username: '', bio: 'Hello there' })
      .expect(200);

    expect(res.body.updatedUser.username).toBe(user.username);
    expect(res.body.updatedUser.bio).toBe('Hello there');
  });

  it('searches users literally (no regex injection)', async () => {
    const { agent } = await createLoggedInUser();

    const all = await agent.get('/api/user/find?search=.*').expect(200);
    expect(all.body).toEqual([]);

    const found = await agent.get('/api/user/find?search=JANEDEV').expect(200);
    expect(found.body.map((u) => u.username)).toEqual(['janedev1']);
  });
});
