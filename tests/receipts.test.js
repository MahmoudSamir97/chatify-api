const { randomUUID } = require('crypto');
const { connectDB, disconnectDB, createLoggedInUser } = require('./helpers');
const Message = require('../models/messageModel');

beforeAll(async () => {
  await connectDB();
  await Message.init();
});
afterAll(disconnectDB);

async function group() {
  const [a, b, c] = await Promise.all(
    Array.from({ length: 3 }, () => createLoggedInUser()),
  );
  const { body } = await a.agent
    .post('/api/chat/create-group')
    .send({ groupName: 'Team', users: [b.user.id, c.user.id] })
    .expect(201);
  const chatId = body._id;
  const send = (clientId, content = 'Hello') =>
    a.agent.post('/api/message').send({ chatId, clientId, content });
  const ack = (who, messageIds, status = 'read') =>
    who.agent
      .post('/api/message/' + chatId + '/receipts')
      .send({ messageIds, status, userId: c.user.id });
  const list = async (who) =>
    (await who.agent.get('/api/chat').expect(200)).body.populatedChats[0];
  const history = async (who) =>
    (await who.agent.get('/api/message/' + chatId).expect(200)).body.messages;
  return { a, b, c, chatId, send, ack, list, history };
}
const pending = async (who) =>
  (await who.agent.get('/api/message/pending').expect(200)).body.messages;

it('counts unread per member across delivery, partial reads and duplicate requests', async () => {
  const { a, b, c, send, ack, list, history } = await group();
  const ids = await Promise.all(
    [send(), send()].map(
      async (request) => (await request.expect(201)).body.newMessage._id,
    ),
  );
  expect((await list(a)).unreadCount).toBe(0);
  expect((await list(b)).latestMessage.receipts).toBeUndefined();
  expect(await pending(b)).toHaveLength(2);
  await ack(b, ids, 'delivered').expect(200);
  expect(await pending(b)).toEqual([]);
  expect((await list(b)).unreadCount).toBe(2);
  const first = await ack(b, [ids[0], ids[0]]).expect(200);
  expect(first.body.updates[0].readAt).toBeTruthy();
  expect((await ack(b, [ids[0]], 'delivered')).body).toEqual(first.body);
  expect((await ack(b, [ids[0]])).body).toEqual(first.body);
  expect((await list(b)).unreadCount).toBe(1);
  expect((await list(c)).unreadCount).toBe(2);
  expect((await history(b))[0].receipts).toHaveLength(1);
  expect((await history(c))[0].receipts).toEqual([{ userId: c.user.id }]);
  const sent = (await history(a)).find((m) => m._id === ids[0]);
  expect(sent.receipts).toContainEqual({ userId: c.user.id });
  expect(sent.receipts).toContainEqual(
    expect.objectContaining({
      userId: b.user.id,
      readAt: first.body.updates[0].readAt,
    }),
  );
});

it('restricts reads to the signed-in recipient and this conversation', async () => {
  const { a, b, send, ack, chatId } = await group();
  const id = (await send()).body.newMessage._id;
  const outsider = await createLoggedInUser();
  await ack(outsider, [id]).expect(403);
  expect((await ack(a, [id])).body.updates).toEqual([]);
  const otherChat = (
    await b.agent.post('/api/chat').send({ userId: a.user.id })
  ).body.newChatWithPopulated._id;
  const wrong = await b.agent
    .post('/api/message/' + otherChat + '/receipts')
    .send({ messageIds: [id], status: 'read' })
    .expect(200);
  expect(wrong.body.updates).toEqual([]);
  expect(await pending(b)).toHaveLength(1);
  await a.agent
    .patch('/api/chat/remove-user')
    .send({ chatId, userId: b.user.id })
    .expect(200);
  await ack(b, [id]).expect(403);
  expect(await pending(b)).toEqual([]);
});

it('ignores historical messages and captures membership at send time', async () => {
  const { a, b, send, chatId, list, history, ack } = await group();
  await Message.create({ sender: a.user._id, chat: chatId, content: 'Legacy' });
  const id = (await send()).body.newMessage._id;
  const late = await createLoggedInUser();
  await a.agent
    .patch('/api/chat/add-user')
    .send({ chatId, userId: late.user.id })
    .expect(200);
  expect((await list(b)).unreadCount).toBe(1);
  expect((await list(late)).unreadCount).toBe(0);
  expect((await history(late))[0].receipts).toBeUndefined();
  expect((await ack(late, [id])).body.updates).toEqual([]);
  const { updates } = (await ack(b, [id])).body;
  expect(updates[0].deliveredAt).toBeTruthy();
  expect(updates[0].deliveredAt).toBe(updates[0].readAt);
  expect((await list(b)).unreadCount).toBe(0);
});

it('validates acknowledgement shape and batch size', async () => {
  const { b, ack, send } = await group();
  await ack(b, []).expect(400);
  await ack(b, [b.user.id], 'sent').expect(400);
  await ack(b, [{ $ne: null }]).expect(400);
  await ack(b, Array(101).fill(b.user.id)).expect(400);
  await send('invalid').expect(400);
});

it('deduplicates concurrent retries without changing content or inflating unread', async () => {
  const { b, send, list } = await group();
  const key = randomUUID();
  const replies = await Promise.all([send(key), send(key)]);
  expect(replies.map((r) => r.status).sort()).toEqual([200, 201]);
  expect(replies[0].body.newMessage._id).toBe(replies[1].body.newMessage._id);
  expect(replies[0].body.newMessage.clientId).toBeUndefined();
  await send(key, 'Another').expect(409);
  expect((await list(b)).unreadCount).toBe(1);
});

it('drains offline deliveries in bounded batches without clearing unread', async () => {
  const { a, b, ack, chatId, list } = await group();
  await Message.insertMany(
    Array.from({ length: 101 }, (_, i) => ({
      chat: chatId,
      sender: a.user._id,
      content: 'Batch ' + i,
      receipts: [{ userId: b.user._id }],
    })),
  );
  const batch = await pending(b);
  expect(batch).toHaveLength(100);
  await ack(
    b,
    batch.map((m) => m._id),
    'delivered',
  ).expect(200);
  expect(await pending(b)).toHaveLength(1);
  expect((await list(b)).unreadCount).toBe(101);
});
