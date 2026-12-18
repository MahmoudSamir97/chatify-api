const Chat = require('../models/chatModel');
const Message = require('../models/messageModel');
const User = require('../models/userModel');
const AppError = require('../utils/error-handlers/AppError');
const { catchAsync } = require('../utils/error-handlers/catchAsync');

const MAX_MESSAGE_LENGTH = 5000;

exports.sendMessage = catchAsync(async (req, res, next) => {
  const content =
    typeof req.body.content === 'string' ? req.body.content.trim() : '';
  const { chat } = req;

  if (!content) return next(new AppError(400, 'Message content is required'));

  if (content.length > MAX_MESSAGE_LENGTH)
    return next(
      new AppError(
        400,
        `Message is longer than ${MAX_MESSAGE_LENGTH} characters`,
      ),
    );

  const { clientId } = req.body;
  if (
    clientId !== undefined &&
    (typeof clientId !== 'string' ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(clientId))
  )
    return next(new AppError(400, 'Invalid clientId'));
  const sender = req.user._id;
  const identity = { sender, chat: chat._id, clientId };
  const receipts = chat.users
    .filter((id) => !id.equals(sender))
    .map((userId) => ({ userId }));
  let newMessage;
  let replay = false;
  try {
    newMessage = await Message.create({ ...identity, content, receipts });
  } catch (error) {
    if (error.code !== 11000 || !clientId) throw error;
    newMessage = await Message.findOne(identity);
    if (!newMessage || newMessage.content !== content)
      return next(
        new AppError(
          409,
          'This clientId already identifies a different message',
        ),
      );
    replay = true;
  }
  newMessage.clientId = undefined;

  newMessage = await newMessage.populate('sender', 'username profileImage');

  newMessage = await newMessage.populate('chat');

  newMessage = await User.populate(newMessage, {
    path: 'chat.users',
    select: 'username profileImage email',
  });

  if (replay) return res.status(200).json({ newMessage });

  await Chat.findByIdAndUpdate(chat._id, { latestMessage: newMessage._id });
  const io = req.app.get('io');
  const payload = newMessage.toObject();
  io?.to(String(sender)).emit('message sent', payload);
  for (const receipt of payload.receipts) {
    io?.to(String(receipt.userId)).emit('message received', {
      ...payload,
      receipts: [receipt],
    });
  }

  res.status(201).json({ newMessage });
});

exports.getMessages = catchAsync(async (req, res, next) => {
  const messages = await Message.find({ chat: req.chat._id })
    .sort({ createdAt: 1, _id: 1 })
    .populate('sender', 'username profileImage email')
    .populate('chat');

  for (const message of messages) {
    if (message.receipts && !message.sender?._id.equals(req.user._id)) {
      message.receipts = message.receipts.filter((r) =>
        r.userId.equals(req.user._id),
      );
    }
  }
  res.status(200).json({ messages });
});
