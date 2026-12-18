# Chatify API

[**Live app**](https://chatify-production-27f9daa2.up.railway.app/) · [**24-second demo**](https://github.com/MahmoudSamir97/chatify-web/raw/refs/heads/main/docs/chatify-demo.mp4) · [Health check](https://chatify-production-27f9daa2.up.railway.app/api/health) · [React client](https://github.com/MahmoudSamir97/chatify-web) · [API reference](docs/REFERENCE.md)

Chatify API powers direct messages and group conversations. Express handles account and message requests, MongoDB stores conversation history and Socket.IO delivers updates to connected users. Both transports use the same HTTP-only session cookie.

![Node.js](https://img.shields.io/badge/Node.js-26-417e38)
![Express](https://img.shields.io/badge/Express-4-333333)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%208-137749)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4-222222)

Each new message records its recipients at send time. A device acknowledges delivery after receiving the content. Reading records a separate time and clears that message from the reader’s count across devices. Only the sender sees the full list of receipts. [Receipt tests](tests/receipts.test.js) cover offline recovery, membership changes, access controls and concurrent retries.

## How a message reaches the other person

```mermaid
sequenceDiagram
    participant A as Sender
    participant API as Express
    participant DB as MongoDB
    participant IO as Socket.IO
    participant B as Recipient
    A->>API: POST /api/message
    API->>API: Authenticate and check membership
    API->>DB: Save message and update the chat preview
    DB-->>API: Stored message
    API->>IO: Send to other members' personal rooms
    IO-->>B: message received
    API-->>A: 201 with the saved message
    B->>API: Fetch history after a reconnect
    API-->>B: Messages in chronological order
```

The [message controller](controllers/messageController.js) gets the sender ID from the authenticated request. It emits the saved record to each recipient's personal room. The [socket server](socket/index.js) tracks multiple connections per user so closing one tab leaves the user's other sessions online.

## API guide

| Area | Contract | Where to look |
| --- | --- | --- |
| Accounts | Register, verify an email address, sign in, reset a password and sign out | [Authentication routes](routes/auth.routes.js) |
| Profiles | Search users, edit a profile and upload a picture processed with Sharp and Cloudinary | [User routes](routes/user.routes.js) |
| Groups | Members can rename a group and change its image. Admins can add or remove others and delete the group. | [Membership checks](middlewares/chatAccess.js) |
| Messaging | Send once, track delivery and reads per recipient, and sync unread counts | [HTTP routes](routes/message.routes.js) and [socket events](docs/REFERENCE.md#socketio-events) |

Browse all [25 REST endpoints](docs/REFERENCE.md#routes), [request and response examples](docs/REFERENCE.md#http-reference), the [data model](docs/REFERENCE.md#data-model) and [security controls](docs/REFERENCE.md#security-controls).

## Getting started

Use Node.js 26 and a local MongoDB instance. The optional Docker command binds MongoDB to the loopback interface. Skip it if MongoDB is already running.

```sh
npm ci
docker run -d --name chatify-mongo -p 127.0.0.1:27017:27017 mongo:8.0
cp .env.example .env
```

Set a random `JWT_SECRET` in the local `.env` and check `DATABASE_URL`. For the [web client](https://github.com/MahmoudSamir97/chatify-web), use `http://localhost:5173` for both `CLIENT_URL` and `BASE_URL`. Start the server with `npm run dev` and check it from another terminal.

```sh
curl -fsS http://localhost:5000/api/health
```

A connected instance returns `status` equal to `ok` and `database` equal to `up`. Check both fields because the process can still respond while MongoDB is disconnected.

## Configuration

Copy settings from [.env.example](.env.example). Keep all signing keys, database credentials and provider secrets on the server.

| Variables | Purpose |
| --- | --- |
| `DATABASE_URL`, `JWT_SECRET` | Required for startup. Use a separate database and signing key for each environment. |
| `NODE_ENV`, `PORT` | Use `production` behind HTTPS. The server listens on port 5000 by default. |
| `BASE_URL`, `CLIENT_URL` | Frontend origin for email links and a comma-separated allowlist for CORS and Socket.IO. |
| `COOKIE_EXPIRES`, `BCRYPT_SALT` | JWT lifetime and password hashing cost. Defaults are `15d` and `10`. |
| `GOOGLE_MAIL_URL`, `GOOGLE_MAIL_KEY` | Configure both for signed Google Apps Script requests over HTTPS. |
| `EMAIL_SERVICE`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE` | SMTP transport settings when both Google settings are empty. |
| `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` | SMTP credentials and optional verified sender. The sender defaults to the login address. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Required for profile and group image uploads. |

### Email verification

The demo sends verification and password reset links through a dedicated Google account. The [mail service](services/googleMail.js) signs each request with HMAC-SHA256. The [Apps Script handler](integrations/google-mail/README.md) verifies the signature and timestamp before sending. Follow the setup guide to configure your own sender. The Google handler requires an HTTPS frontend origin.

Only the most recent password reset link works, for up to ten minutes. A successful reset ends existing sessions. Any reset link issued before this change needs to be requested again.

Registration returns before the mail provider finishes. A successful signup confirms account creation. For delivery problems, check the sender's daily quota, the Apps Script execution history and the recipient's spam folder. Keep email links out of logs and support tickets.

## Tests

```sh
npm test
npm run lint
```

The six [Jest suites](tests) contain 53 tests. HTTP and Socket.IO tests use a disposable MongoDB instance. The first run may download the database binary. Leave `TEST_DATABASE_URL` unset for this setup. Provider tests replace external mail and image services.

- [Accounts](tests/auth.test.js) cover validation, verification, cookie sessions, password recovery, search and profile updates.
- [Chats](tests/chat.test.js) cover membership, admin permissions, group changes, message order and access denial.
- [Sockets](tests/socket.test.js) exercise authenticated delivery and typing events.
- [Google delivery](tests/googleMail.test.js) and [SMTP](tests/sendEmail.test.js) check request signatures, replay handling and sender selection.

The [browser suite](https://github.com/MahmoudSamir97/chatify-web/blob/main/e2e/chat.spec.ts) runs two independent sessions against a pinned API checkout.

## Deployment and trade-offs

The Railway demo serves the client, `/api` and `/socket.io` on one HTTPS origin, keeping browser cookies first-party. MongoDB runs on a private network with persistent storage. The [recording](https://github.com/MahmoudSamir97/chatify-web/raw/refs/heads/main/docs/chatify-demo.mp4) stays available on GitHub during downtime.

For a standalone API deployment, install with `npm ci --omit=dev`, set server variables, run `npm start` and monitor `/api/health`. Forward WebSocket upgrades and serve the frontend's verification and recovery routes through its SPA entry point.

Presence and rate limits live in one Node.js process. Running multiple replicas would require shared state and a Socket.IO adapter. History currently loads in full. Cursor pagination and durable read markers are the next improvements for long conversations.

ISC · [Mahmoud Samir](https://github.com/MahmoudSamir97)
