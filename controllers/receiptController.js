const Chat = require('../models/chatModel');
const Message = require('../models/messageModel');
const AppError = require('../utils/error-handlers/AppError');
const { catchAsync } = require('../utils/error-handlers/catchAsync');
const LIMIT = 100;

exports.pending = catchAsync(async (req, res) => {
  const userId = req.user._id;
  const chats = await Chat.find({ users: userId }).distinct('_id');
  const messages = await Message.find({
    chat: { $in: chats },
    receipts: { $elemMatch: { userId, deliveredAt: null } },
  })
    .select('chat content sender createdAt')
    .sort({ _id: 1 })
    .limit(LIMIT)
    .lean();
  res.set('Cache-Control', 'no-store').json({ messages });
});

function notify(req, rows, updates) {
  const io = req.app.get('io');
  const chatId = req.chat._id;
  const members = new Set(req.chat.users.map(String));
  const bySender = new Map();
  rows.forEach(({ sender }, i) => {
    const id = String(sender);
    if (!members.has(id)) return;
    if (!bySender.has(id)) bySender.set(id, []);
    bySender.get(id).push(updates[i]);
  });
  for (const [id, items] of bySender)
    io?.to(id).emit('message receipts', { chatId, updates: items });
  io?.to(String(req.user._id)).emit('message receipts', { chatId, updates });
}

exports.acknowledge = catchAsync(async (req, res, next) => {
  const { messageIds, status } = req.body ?? {};
  if (
    !Array.isArray(messageIds) ||
    !messageIds.length ||
    messageIds.length > LIMIT ||
    !messageIds.every(
      (id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id),
    ) ||
    !['read', 'delivered'].includes(status)
  )
    return next(
      new AppError(400, 'Expected delivered or read and 1 to 100 message IDs'),
    );
  const userId = req.user._id;
  const chatId = req.chat._id;
  const filter = {
    chat: chatId,
    _id: { $in: messageIds },
    receipts: { $elemMatch: { userId } },
  };
  // First acknowledgement wins across tabs. Reading implies delivery.
  const now = new Date();
  const times = { 'receipts.$.deliveredAt': now };
  if (status === 'read') times['receipts.$.readAt'] = now;
  const result = await Message.updateMany(
    filter,
    { $min: times },
    { timestamps: false },
  );
  const rows = await Message.find(filter)
    .select({ sender: 1, receipts: { $elemMatch: { userId } } })
    .lean();
  const updates = rows.map((row) => ({
    messageId: row._id,
    ...row.receipts[0],
  }));
  if (result.modifiedCount) notify(req, rows, updates);
  res.json({ chatId, updates });
});
