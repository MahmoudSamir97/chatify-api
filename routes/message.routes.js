const messageRouter = require('express').Router();
const protectRoute = require('../middlewares/protectRoute');
const chatAccess = require('../middlewares/chatAccess');
const {
  getMessages,
  sendMessage,
} = require('../controllers/messageController');

const { pending, acknowledge } = require('../controllers/receiptController');
messageRouter.use(protectRoute);
messageRouter.get('/pending', pending);
messageRouter.post('/:chatId/receipts', chatAccess(), acknowledge);

messageRouter.get('/:chatId', chatAccess(), getMessages);

messageRouter.post('/', chatAccess(), sendMessage);

module.exports = messageRouter;
