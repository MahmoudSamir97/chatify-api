const { Schema, Types, model } = require('mongoose');

const receiptSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true },
    deliveredAt: Date,
    readAt: Date,
  },
  { _id: false },
);

const messageSchema = new Schema(
  {
    // Snapshot the audience on send. Legacy messages have no receipts.
    receipts: { type: [receiptSchema], default: undefined },
    clientId: { type: String, select: false },
    sender: {
      type: Types.ObjectId,
      ref: 'User',
    },
    content: {
      type: String,
      trim: true,
    },
    chat: {
      type: Types.ObjectId,
      ref: 'Chat',
    },
  },
  { timestamps: true },
);

// Messages are always loaded per chat in chronological order
messageSchema.index({ chat: 1, createdAt: 1 });

messageSchema.index({ 'receipts.userId': 1, 'receipts.readAt': 1, chat: 1 });
messageSchema.index({
  'receipts.userId': 1,
  'receipts.deliveredAt': 1,
  chat: 1,
});
messageSchema.index(
  { sender: 1, chat: 1, clientId: 1 },
  { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } },
);

const Message = model('Message', messageSchema);

module.exports = Message;
