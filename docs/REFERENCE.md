# Chatify API reference

[Project overview](../README.md) · [Routes](#routes) · [HTTP](#http-reference) · [Socket.IO](#socketio-events) · [Architecture](#architecture) · [Data model](#data-model) · [Security controls](#security-controls)

Examples use a local API with sample accounts. Keep real cookies, password reset links and verification tokens private.

## Routes

> 🔓 Public · 🔒 Requires login (auth cookie) · 👥 Chat member · 👑 Group admin · ⏱ Strict rate limit

| # | Method | Endpoint | Access | Description |
| :-: | --- | --- | :-: | --- |
| **Auth** | | | | |
| 1 | `POST` | `/api/auth/signup` | 🔓 ⏱ | Register a new account |
| 2 | `GET` | `/api/auth/:id/verify/:token` | 🔓 | Verify email address |
| 3 | `POST` | `/api/auth/login` | 🔓 ⏱ | Log in, sets the auth cookie |
| 4 | `POST` | `/api/auth/logout` | 🔓 | Log out, clears the auth cookie |
| 5 | `POST` | `/api/auth/forget-password` | 🔓 ⏱ | Request a password-reset email |
| 6 | `POST` | `/api/auth/reset-password/:id/:token` | 🔓 ⏱ | Set a new password |
| **Users** | | | | |
| 7 | `GET` | `/api/user/profile` | 🔒 | Get my profile |
| 8 | `PATCH` | `/api/user/profile` | 🔒 | Update my profile |
| 9 | `POST` | `/api/user/profile-image` | 🔒 | Upload profile picture |
| 10 | `DELETE` | `/api/user/profile-image` | 🔒 | Remove profile picture |
| 11 | `GET` | `/api/user/find?search=` | 🔒 | Search users |
| 12 | `GET` | `/api/user/conversations` | 🔒 | List all other users |
| **Chats** | | | | |
| 13 | `GET` | `/api/chat` | 🔒 | List my chats |
| 14 | `POST` | `/api/chat` | 🔒 | Open or create a private chat |
| 15 | `POST` | `/api/chat/create-group` | 🔒 | Create a group chat |
| 16 | `PATCH` | `/api/chat/rename-group` | 👥 | Rename a group |
| 17 | `PATCH` | `/api/chat/update-image` | 👥 | Change a group's image |
| 18 | `PATCH` | `/api/chat/add-user` | 👑 | Add a member to a group |
| 19 | `PATCH` | `/api/chat/remove-user` | 👑 / self | Remove a member, or leave a group |
| 20 | `POST` | `/api/chat/delete-group` | 👑 | Delete a group and its messages |
| **Messages** | | | | |
| 21 | `GET` | `/api/message/:chatId` | 👥 | Get chat history |
| 22 | `POST` | `/api/message` | 👥 | Send a message (real-time delivery) |
| 23 | `GET` | `/api/message/pending` | 🔒 | Fetch undelivered content |
| 24 | `POST` | `/api/message/:chatId/receipts` | 👥 | Confirm delivery or reading |
| **System** | | | | |
| 25 | `GET` | `/api/health` | 🔓 | Health check |

---

## HTTP reference

### Conventions

| | |
| --- | --- |
| **Base URL** | `http://localhost:5000` |
| **Request format** | `application/json`; image uploads use `multipart/form-data` |
| **Authentication** | `POST /api/auth/login` sets an **httpOnly `token` cookie**. Send it with every 🔒 request: browsers use `credentials: 'include'` / `withCredentials: true`; curl uses `-c cookies.txt` to save and `-b cookies.txt` to send |
| **Success responses** | JSON, documented per endpoint below |
| **Error responses** | `{ "status": "fail" \| "error", "message": "..." }`. In development a `stack` field is added |
| **Validation errors** | `{ "status": "fail", "errors": [{ "message", "path", "type", "context" }] }` |

#### Status codes

| Code | Meaning |
| --- | --- |
| `200` | OK |
| `201` | Created |
| `400` | Bad request: validation failed, malformed JSON, invalid id |
| `401` | Unauthenticated: no/invalid/expired token, wrong credentials, unverified email |
| `403` | Forbidden: not a chat member / not the group admin |
| `404` | Not found |
| `413` | Payload too large (JSON body > 10 KB) |
| `429` | Too many requests (rate limit) |
| `500` | Unexpected server error (no details in production) |
| `502` | Image provider (Cloudinary) failed |

#### Errors common to every 🔒 endpoint

| Status | Message | When |
| :-: | --- | --- |
| `401` | `Unauthorized - No Token Provided` | No `token` cookie |
| `401` | `Invalid token, please log in again` | Tampered / invalid token |
| `401` | `Your session has expired, please log in again` | Token expired |
| `401` | `The user belonging to this token no longer exists` | User was deleted |
| `429` | `Too many requests, try again later.` | > 1,000 requests / 15 min / IP |

#### Chat access errors

| Status | Message | When |
| :-: | --- | --- |
| `400` | `A valid chat id is required` | `chatId` missing or not an ObjectId |
| `404` | `Chat not found` | No chat with this id |
| `403` | `You are not a member of this chat` | Caller isn't in `chat.users` |
| `400` | `This action is only for group chats` | Group action on a private chat |
| `403` | `Only the group admin can do this` | 👑 action by a non-admin |

---

### Response objects

These objects appear in the responses below.

<details open>
<summary><b>User</b></summary>

```json
{
  "_id": "6650f1c2a1b2c3d4e5f60789",
  "fullname": "Jane Developer",
  "username": "janedev1",
  "email": "jane@example.com",
  "phoneNumber": "+20 1000000000",
  "bio": "Backend engineer",
  "profileImage": {
    "secure_url": "https://res.cloudinary.com/<cloud>/image/upload/v1716/Chatify-profiles/abc.jpg",
    "public_id": "Chatify-profiles/abc"
  },
  "isVerified": true,
  "createdAt": "2024-05-24T10:00:00.000Z",
  "updatedAt": "2024-05-24T10:00:00.000Z"
}
```

> The `password` field is **never** included in any response.

</details>

<details>
<summary><b>Chat</b></summary>

```json
{
  "_id": "6650f2d3a1b2c3d4e5f60790",
  "chatName": "Project Team",
  "isGroupChat": true,
  "users": [ "<User>", "<User>", "<User>" ],
  "groupAdmin": "<User>",
  "latestMessage": "<Message>",
  "chatImage": { "secure_url": "", "public_id": "" },
  "createdAt": "2024-05-24T10:01:00.000Z",
  "updatedAt": "2024-05-24T10:05:00.000Z"
}
```

| Field | Notes |
| --- | --- |
| `chatName` | Group name. Private chats use the default `"sender"`, so clients show the other user's name instead |
| `users` | Populated `User` objects |
| `groupAdmin` | Populated `User`, groups only |
| `latestMessage` | Populated in `GET /api/chat` (with `sender`), used for the chat-list preview |

</details>

<details>
<summary><b>Message</b></summary>

```json
{
  "_id": "6650f3e4a1b2c3d4e5f60791",
  "sender": {
    "_id": "6650f1c2a1b2c3d4e5f60789",
    "username": "janedev1",
    "email": "jane@example.com",
    "profileImage": { "secure_url": "", "public_id": "" }
  },
  "content": "Hello there 👋",
  "chat": "<Chat>",
  "createdAt": "2024-05-24T10:05:00.000Z",
  "updatedAt": "2024-05-24T10:05:00.000Z"
}
```

</details>

---

### 🔐 Auth Endpoints

#### 1. Sign up

`POST /api/auth/signup` · 🔓 Public · ⏱ 20 req / 15 min

Creates an **unverified** account and starts sending a link to `BASE_URL/auth/:id/verify/:token`. The response confirms account creation. Email delivery finishes asynchronously.

**Request body**

| Field | Type | Required | Rules |
| --- | --- | :-: | --- |
| `fullname` | string | ✅ | At least 8 characters |
| `username` | string | ✅ | 6+ letters followed by digits/symbols (e.g. `janedev1`), unique |
| `email` | string | ✅ | Valid email, unique |
| `password` | string | ✅ | Starts with uppercase, 5+ letters/digits, ends with one of `@#$%^&*` (e.g. `Password1@`) |
| `confirmPassword` | string | ✅ | Must equal `password` |

> Unknown fields (e.g. `isVerified`) are **rejected**, which protects against mass assignment.

```bash
curl -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"fullname":"Jane Developer","username":"janedev1","email":"jane@example.com","password":"Password1@","confirmPassword":"Password1@"}'
```

**Response `201`**

```json
{ "message": "Please verify your email address" }
```

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `400` | `{ "status": "fail", "errors": [...] }` | Validation failed (see example below) |
| `400` | `User already exists` | Email already registered |
| `400` | `Duplicate username value, please choose unique value` | Username taken |

<details>
<summary>Validation error example</summary>

```json
{
  "status": "fail",
  "errors": [
    {
      "message": "password\" must start with Uppercase and includes special character.",
      "path": ["password"],
      "type": "string.pattern.base"
    }
  ]
}
```

</details>

---

#### 2. Verify email

`GET /api/auth/:id/verify/:token` · 🔓 Public

Marks the account as verified and deletes the one-time token. Calling it again after success is **harmless** (email scanners and double clicks are common).

| Param | Description |
| --- | --- |
| `id` | User id from the email link |
| `token` | Verification token from the email link |

**Response `200`**

```json
{ "message": "Email verified successfully" }
```

```json
{ "message": "Email already verified" }
```

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `400` | `Invalid link` | No user with this id |
| `400` | `Invalid or expired link` | Token doesn't match |
| `400` | `Invalid _id with value ...` | `id` isn't a valid ObjectId |

---

#### 3. Log in

`POST /api/auth/login` · 🔓 Public · ⏱ 20 req / 15 min

Validates the credentials and sets the `token` cookie (httpOnly, 15 days).

| Field | Type | Required |
| --- | --- | :-: |
| `email` | string | ✅ |
| `password` | string | ✅ |

```bash
curl -X POST http://localhost:5000/api/auth/login -c cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"email":"jane@example.com","password":"Password1@"}'
```

**Response `200`**

```http
Set-Cookie: token=eyJhbGciOi...; Max-Age=1296000; Path=/; HttpOnly; SameSite=Lax
```

```json
{
  "status": "success",
  "user": "<User>"
}
```

> In production the cookie is `Secure; SameSite=None` so cross-site clients can use it.

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `400` | `Please provide email and password` | A field is missing |
| `401` | `Invalid email or password` | Wrong credentials (same message for both cases) |
| `401` | `Please verify your email!` | Account not verified yet |

---

#### 4. Log out

`POST /api/auth/logout` · 🔓 Public

Clears the `token` cookie.

**Response `200`**

```json
{ "message": "Logged out successfully" }
```

---

#### 5. Forgot password

`POST /api/auth/forget-password` · 🔓 Public · ⏱ 20 req / 15 min

For a registered address, the API sends a link to `BASE_URL/auth/reset-password/:id/:token`. This replaces the previous reset link and preserves pending email verification. The response has the same status and message for known and unknown addresses.

| Field | Type | Required |
| --- | --- | :-: |
| `email` | string | ✅ |

**Response `200`**

```json
{
  "status": "success",
  "message": "If this email is registered, a reset link has been sent!"
}
```

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `400` | `Please provide your email` | `email` missing |

---

#### 6. Reset password

`POST /api/auth/reset-password/:id/:token` · 🔓 Public · ⏱ 20 req / 15 min

Sets a new password. Only the latest link works. It expires after **10 minutes**. Changing the password consumes the link, revokes prior sessions and disconnects existing sockets. Sign in again with the new password.

| Field | Type | Required | Rules |
| --- | --- | :-: | --- |
| `newPassword` | string | ✅ | Same rules as the sign-up password |
| `confirmNewPassword` | string | ✅ | Must equal `newPassword` |

**Response `200`**

```json
{ "status": "success", "message": "Password updated successfully!" }
```

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `401` | `Invalid or expired reset link` | Missing account, invalid, superseded, used or expired link |
| `400` | `{ "status": "fail", "errors": [...] }` | Password rules not met / passwords don't match |

---

### 👤 User Endpoints

#### 7. Get my profile

`GET /api/user/profile` · 🔒 Logged in

**Response `200`**

```json
{ "user": "<User>" }
```

---

#### 8. Update my profile

`PATCH /api/user/profile` · 🔒 Logged in

Send only the fields to change. Empty `fullname` / `username` are ignored; `bio` and `phoneNumber` can be cleared with `""`. Other fields (email, password, `isVerified`, …) are rejected.

| Field | Type | Rules |
| --- | --- | --- |
| `fullname` | string | At least 8 characters |
| `username` | string | Same pattern as sign-up, unique |
| `phoneNumber` | string | |
| `bio` | string | |

```bash
curl -X PATCH http://localhost:5000/api/user/profile -b cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"bio":"Backend engineer"}'
```

**Response `200`**

```json
{
  "status": "success",
  "message": "data updated successfully",
  "updatedUser": "<User>"
}
```

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `400` | `{ "status": "fail", "errors": [...] }` | Validation failed / unknown field |
| `400` | `Duplicate username value, please choose unique value` | Username taken |

---

#### 9. Upload profile picture

`POST /api/user/profile-image` · 🔒 Logged in · `multipart/form-data`

The image is auto-rotated, resized to at most 1000px wide, compressed to JPEG (80%) and uploaded to Cloudinary. The previous picture is deleted.

| Field | Type | Required | Rules |
| --- | --- | :-: | --- |
| `profileImage` | file | ✅ | Image MIME type, ≤ 5 MB |

```bash
curl -X POST http://localhost:5000/api/user/profile-image -b cookies.txt \
  -F "profileImage=@./avatar.png"
```

**Response `200`**

```json
{ "status": "success", "user": "<User>" }
```

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `400` | `No image provided` | No file sent |
| `400` | `Only image files are allowed` | Not an image |
| `400` | `File too large` | Larger than 5 MB |
| `502` | `Image upload failed, please try again` | Cloudinary error |

---

#### 10. Remove profile picture

`DELETE /api/user/profile-image` · 🔒 Logged in

Deletes the image from Cloudinary and clears `profileImage`.

**Response `200`**

```json
{
  "status": "success",
  "message": "Image deleted successfully",
  "user": "<User>"
}
```

---

#### 11. Search users

`GET /api/user/find?search=<text>` · 🔒 Logged in

Case-insensitive partial match on **username or email**. The input is matched literally (regex characters are escaped). Returns at most **20** users and never includes the caller.

| Query | Description |
| --- | --- |
| `search` | Text to search for. Empty → `[]` |

```bash
curl "http://localhost:5000/api/user/find?search=jane" -b cookies.txt
```

**Response `200`**

```json
[
  {
    "_id": "6650f1c2a1b2c3d4e5f60789",
    "fullname": "Jane Developer",
    "username": "janedev1",
    "email": "jane@example.com",
    "profileImage": { "secure_url": "", "public_id": "" }
  }
]
```

---

#### 12. List other users

`GET /api/user/conversations` · 🔒 Logged in

Returns every user except the caller.

**Response `200`**

```json
[ "<User>", "<User>" ]
```

---

### 💬 Chat Endpoints

#### 13. List my chats

`GET /api/chat` · 🔒 Logged in

Each chat includes the caller’s `unreadCount`. MongoDB counts unread recipient entries across all devices. Messages from before tracking began and messages sent before joining have no receipt for the new reader.

All chats the caller belongs to, **most recently active first**, with `users`, `groupAdmin` and `latestMessage` (+ its `sender`) populated.

**Response `200`**

```json
{ "populatedChats": [ "<Chat>", "<Chat>" ] }
```

---

#### 14. Open or create a private chat

`POST /api/chat` · 🔒 Logged in

Returns the **existing** private chat between the caller and `userId`, or creates it. There's never more than one private chat per pair of users.

| Field | Type | Required |
| --- | --- | :-: |
| `userId` | ObjectId | ✅ |

**Response `200`** (already exists) / **`201`** (created)

```json
{ "newChatWithPopulated": "<Chat>" }
```

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `400` | `A valid user id is required` | Missing / invalid `userId` |
| `400` | `You cannot start a chat with yourself` | `userId` is the caller |
| `404` | `User not found` | No such user |

---

#### 15. Create a group

`POST /api/chat/create-group` · 🔒 Logged in · `multipart/form-data`

Creates a group with the caller as **admin**. Member ids are de-duplicated and the caller is added automatically.

| Field | Type | Required | Rules |
| --- | --- | :-: | --- |
| `groupName` | string | ✅ | Non-empty |
| `users` | string | ✅ | Comma-separated user ids, **at least 2 other users** |
| `groupImage` | file | | Image, ≤ 5 MB |

```bash
curl -X POST http://localhost:5000/api/chat/create-group -b cookies.txt \
  -F "groupName=Project Team" \
  -F "users=6650f1c2a1b2c3d4e5f60790,6650f1c2a1b2c3d4e5f60791" \
  -F "groupImage=@./team.png"
```

**Response `201`**: the created `<Chat>` (not wrapped)

**Errors**

| Status | Message | When |
| :-: | --- | --- |
| `400` | `Please fill all the fields` | Missing `groupName` or `users` |
| `400` | `Invalid user id provided` | An id isn't a valid ObjectId |
| `400` | `At least 2 other users are required to form a group chat` | Too few members |
| `404` | `Some of the selected users do not exist` | Unknown user id |
| `502` | `Image upload failed, please try again` | Cloudinary error |

---

#### 16. Rename a group

`PATCH /api/chat/rename-group` · 👥 Group member

| Field | Type | Required |
| --- | --- | :-: |
| `chatId` | ObjectId | ✅ |
| `chatName` | string | ✅ |

**Response `200`**

```json
{ "updatedChat": "<Chat>" }
```

**Errors:** [chat access errors](#chat-access-errors), plus `400 Group name is required`.

---

#### 17. Change group image

`PATCH /api/chat/update-image` · 👥 Group member · `multipart/form-data`

| Field | Type | Required |
| --- | --- | :-: |
| `chatId` | ObjectId | ✅ |
| `chatImage` | file | ✅ (image, ≤ 5 MB) |

**Response `200`**

```json
{ "updatedChat": "<Chat>" }
```

**Errors:** [chat access errors](#chat-access-errors), plus `400 No image provided`, `400 Only image files are allowed`, `502 Image upload failed, please try again`.

---

#### 18. Add a member

`PATCH /api/chat/add-user` · 👑 Group admin

| Field | Type | Required |
| --- | --- | :-: |
| `chatId` | ObjectId | ✅ |
| `userId` | ObjectId | ✅ |

**Response `200`**

```json
{ "updatedChat": "<Chat>" }
```

**Errors:** [chat access errors](#chat-access-errors), plus:

| Status | Message | When |
| :-: | --- | --- |
| `404` | `User not found` | Invalid / unknown `userId` |
| `400` | `User already in group chat` | Already a member |

---

#### 19. Remove a member / leave a group

`PATCH /api/chat/remove-user` · 👑 Group admin, or 👥 a member removing **themselves**

| Field | Type | Required |
| --- | --- | :-: |
| `chatId` | ObjectId | ✅ |
| `userId` | ObjectId | ✅ (your own id to leave) |

**Response `200`**

```json
{ "updatedChat": "<Chat>" }
```

**Errors:** [chat access errors](#chat-access-errors), plus:

| Status | Message | When |
| :-: | --- | --- |
| `403` | `Only the group admin can remove users` | A member tries to remove someone else |
| `400` | `Cannot remove group admin` | Target is the admin |

---

#### 20. Delete a group

`POST /api/chat/delete-group` · 👑 Group admin

Deletes the group, **all its messages**, and its image.

| Field | Type | Required |
| --- | --- | :-: |
| `chatId` | ObjectId | ✅ |

**Response `200`**

```json
{ "message": "Group deleted successfully" }
```

**Errors:** [chat access errors](#chat-access-errors).

---

### ✉️ Message Endpoints

#### 21. Get chat history

`GET /api/message/:chatId` · 👥 Chat member

New messages carry `receipts`, an array of `{ userId, deliveredAt?, readAt? }` with ISO timestamps. Authors see the original audience. Other members see only their own entry. Previews omit receipts. Legacy messages have no receipt field.

All messages of the chat, **oldest first**, with `sender` and `chat` populated.

```bash
curl http://localhost:5000/api/message/6650f2d3a1b2c3d4e5f60790 -b cookies.txt
```

**Response `200`**

```json
{ "messages": [ "<Message>", "<Message>" ] }
```

**Errors:** [chat access errors](#chat-access-errors). Outsiders get `403 You are not a member of this chat`.

---

#### 22. Send a message

`POST /api/message` · 👥 Chat member

An optional UUID `clientId` is unique within the sender and chat. Retrying the same text with that ID returns the original message with HTTP 200 without repeating events. Different text returns 409.

Saves the message, updates the chat's `latestMessage`, and **pushes it in real time** (`message received` socket event) to every other member of the chat.

| Field | Type | Required | Rules |
| --- | --- | :-: | --- |
| `chatId` | ObjectId | ✅ | A chat you belong to |
| `content` | string | ✅ | Non-empty after trimming, ≤ 5,000 characters |

```bash
curl -X POST http://localhost:5000/api/message -b cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"chatId":"6650f2d3a1b2c3d4e5f60790","content":"Hello there 👋"}'
```

**Response `201`**

```json
{ "newMessage": "<Message>" }
```

**Errors:** [chat access errors](#chat-access-errors), plus:

| Status | Message | When |
| :-: | --- | --- |
| `400` | `Message content is required` | Empty / whitespace-only |
| `400` | `Message is longer than 5000 characters` | Too long |

---

#### 23. Catch up on delivery

`GET /api/message/pending` returns up to 100 undelivered messages for the authenticated user in current chats as `{ messages: [{ _id, chat, sender, content, createdAt }] }`. Chat and sender are IDs. Fetching alone leaves the records pending. Acknowledge the received IDs per chat, then request the next batch.

#### 24. Acknowledge messages

`POST /api/message/:chatId/receipts` takes `{ "messageIds": ["6650f2d3a1b2c3d4e5f60790"], "status": "read" }`. Supply 1–100 message IDs and either `delivered` or `read`. Reading also confirms delivery. The server keeps the earliest timestamps, infers the reader from the cookie and ignores IDs outside this chat or recipient list. The response matches the socket event below. Invalid batches return 400 and nonmembers receive 403.

---

### 🩺 Health Endpoint

#### 25. Health check

`GET /api/health` · 🔓 Public · not rate-limited

For uptime monitors and load-balancer health checks.

**Response `200`**

```json
{ "status": "ok", "database": "up", "uptime": 3605 }
```

`database` is `"down"` when the MongoDB connection is lost. Unknown routes return `404 Can't find <url> on this server!`.

---

## Socket.IO events

Clients connect to the same host as the API. The handshake checks the `token` cookie. Invalid sessions receive `Unauthorized`. Each socket automatically joins a private room named after its user id, which is where `message received` is delivered.

```js
import { io } from 'socket.io-client';

const socket = io('http://localhost:5000', { withCredentials: true });

socket.on('connect_error', (err) => console.log(err.message)); // "Unauthorized"
socket.on('getOnlineUsers', (userIds) => {});
socket.on('message received', (message) => {});
socket.on('typing', (chatId) => {});
socket.on('stop typing', (chatId) => {});

// Join only after selecting a chat that belongs to this account.
socket.emit('join chat', chatId);
socket.emit('typing', chatId);
socket.emit('stop typing', chatId);
```

| Direction | Event | Payload | Description |
| --- | --- | --- | --- |
| client → server | `join chat` | `chatId` | Join a chat room to receive its typing events (**members only**, otherwise ignored) |
| client → server | `typing` | `chatId` | Notify the chat that I'm typing |
| client → server | `stop typing` | `chatId` | Notify the chat that I stopped typing |
| server → client | `getOnlineUsers` | `string[]` | Online user ids, broadcast on every connect/disconnect (multi-tab aware) |
| server → client | `message sent` | `<Message>` | Stored message on the author's devices |
| server → client | `message receipts` | `{ chatId, updates: [{ messageId, userId, deliveredAt, readAt? }] }` | Only the reader and each affected sender receive their respective updates |
| server → client | `message received` | `<Message>` | New message in one of my chats (sent by the API after `POST /api/message`) |
| server → client | `typing` | `chatId` | Someone is typing in that chat |
| server → client | `stop typing` | `chatId` | They stopped typing |

---

## Architecture

### Request lifecycle

```mermaid
flowchart LR
    R([Request]) --> C[cors<br/>origin allow-list]
    C --> H[helmet]
    H --> J[express.json<br/>10kb limit]
    J --> CP[cookieParser]
    CP --> MS[mongoSanitize<br/>+ hpp]
    MS --> RL[rate limiter]
    RL --> RT{router}
    RT --> P[protectRoute<br/>verify JWT]
    P --> A[chatAccess<br/>member / admin]
    A --> V[Joi validation]
    V --> CT[controller]
    CT --> RES([JSON response])
    CT -. "throws / next(err)" .-> EH[globalErrorHandler]
    P -. 401 .-> EH
    A -. 403 / 404 .-> EH
    EH --> RES
```

- Controllers are wrapped in `catchAsync`, so every async error reaches the **global error handler**.
- The handler maps known errors (invalid ObjectId, duplicate key, Mongoose validation, JWT, Multer, malformed JSON) to clean `4xx` responses. Unknown errors are logged and returned as a generic `500` in production.

### Real-time message flow

```mermaid
sequenceDiagram
    autonumber
    participant A as Alice (client)
    participant API as Express API
    participant DB as MongoDB
    participant IO as Socket.IO server
    participant B as Bob (client)

    Note over A,B: Sockets are authenticated with the JWT cookie<br/>and join a personal room (user id)
    A->>IO: emit "typing" (chatId)
    IO-->>B: "typing" (chatId)
    A->>API: POST /api/message { chatId, content }
    API->>API: protectRoute → chatAccess (member?)
    API->>DB: save message · update chat.latestMessage
    API->>IO: emit to each other member's room
    IO-->>B: "message received"
    API-->>A: 201 { newMessage }
```

> The server takes the sender ID from the authenticated session and emits the stored message. The client supplies the chat ID and content.

---

## Data model

```mermaid
erDiagram
    USER ||--o{ MESSAGE : sends
    USER }o--o{ CHAT : "is member of"
    USER ||--o{ CHAT : "admins (groups)"
    CHAT ||--o{ MESSAGE : contains
    CHAT |o--o| MESSAGE : "latestMessage"
    USER ||--o{ TOKEN : "email verification"

    USER {
        ObjectId _id PK
        string fullname
        string username UK
        string email UK
        string password "bcrypt hash"
        string resetDigest "SHA-256"
        date resetExpiresAt
        number sessionVersion
        string phoneNumber
        string bio
        object profileImage "secure_url, public_id"
        boolean isVerified
    }
    CHAT {
        ObjectId _id PK
        string chatName
        boolean isGroupChat
        ObjectId[] users FK
        ObjectId groupAdmin FK
        ObjectId latestMessage FK
        object chatImage "secure_url, public_id"
    }
    MESSAGE {
        ObjectId _id PK
        ObjectId sender FK
        ObjectId chat FK
        string content
    }
    TOKEN {
        ObjectId _id PK
        ObjectId userId FK
        string token "32 random bytes (hex)"
        date createdAt
    }
```

| Collection | Notes |
| --- | --- |
| `users` | `username` & `email` unique; `password` has `select: false`; timestamps |
| `chats` | Private and group chats in one collection (`isGroupChat`); timestamps (`updatedAt` sorts the chat list) |
| `messages` | Compound index `{ chat: 1, createdAt: 1 }` for ordered history, recipient indexes for unread and pending delivery, and a partial unique index for sender, chat and clientId |
| `tokens` | Email verification tokens. Password reset credentials are stored separately as a digest and expiry on the user. |

---

## Security controls

| Threat | Mitigation |
| --- | --- |
| Token theft via XSS | JWT in an **httpOnly** cookie; `Secure` + `SameSite=None` in production, `SameSite=Lax` locally |
| Password exposure | bcrypt hashing. Login explicitly selects the hash and removes it from the response. |
| Accessing other users' chats (IDOR) | `chatAccess` middleware: **membership** check on every chat/message route, **admin** check for adding or removing others and deleting groups |
| Message spoofing | Authenticated socket handshake; messages emitted **by the server** after authorization |
| Mass assignment | Joi rejects unknown fields; explicit field whitelists on create/update |
| NoSQL injection | `express-mongo-sanitize`, ObjectId validation |
| ReDoS / regex injection | Search input escaped, results capped at 20 |
| Brute force | 20 req / 15 min on signup, login and password recovery, 1,000 req / 15 min on the API |
| Account enumeration | Identical "forgot password" response for known and unknown emails; same login error for wrong email or password |
| Oversized / malicious payloads | 10 KB JSON limit, image-only uploads ≤ 5 MB, `hpp` |
| Common web attacks | `helmet` security headers; CORS + Socket.IO origin allow-list |
| Information disclosure | No stack traces or internal messages in production |
| Dependency review | Run `npm audit --omit=dev` against the current lockfile before deploying. |
