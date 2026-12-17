const { Schema, Types, model } = require('mongoose');

const tokenSchema = new Schema({
  userId: {
    type: Types.ObjectId,
    ref: 'User',
    required: true,
  },

  token: {
    type: String,
    required: true,
  },

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

const Token = model('Token', tokenSchema);

module.exports = Token;
