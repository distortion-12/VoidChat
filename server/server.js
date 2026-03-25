import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import Datastore from "@seald-io/nedb";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const app = express();
const httpServer = createServer(app);

const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";
const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET || "voidchat_dev_secret";
const __dirname = dirname(fileURLToPath(import.meta.url));
const usersDbPath = join(__dirname, "data", "users.db");
const chatsDbPath = join(__dirname, "data", "chats.db");
const messagesDbPath = join(__dirname, "data", "messages.db");

const usersDb = new Datastore({
  filename: usersDbPath,
  autoload: true
});

const chatsDb = new Datastore({
  filename: chatsDbPath,
  autoload: true
});

const messagesDb = new Datastore({
  filename: messagesDbPath,
  autoload: true
});

const ensureIndex = (db, options) =>
  new Promise((resolve, reject) => {
    db.ensureIndex(options, (error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });

const findOne = (db, query) =>
  new Promise((resolve, reject) => {
    db.findOne(query, (error, document) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(document);
    });
  });

const findMany = (db, query, sort = {}) =>
  new Promise((resolve, reject) => {
    db.find(query)
      .sort(sort)
      .exec((error, documents) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(documents);
      });
  });

const insertOne = (db, document) =>
  new Promise((resolve, reject) => {
    db.insert(document, (error, createdDocument) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(createdDocument);
    });
  });

const updateOne = (db, query, update, options = {}) =>
  new Promise((resolve, reject) => {
    db.update(query, update, options, (error, count) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(count);
    });
  });

await Promise.all([
  ensureIndex(usersDb, { fieldName: "username", unique: true }),
  ensureIndex(usersDb, { fieldName: "email", unique: true }),
  ensureIndex(chatsDb, { fieldName: "id", unique: true }),
  ensureIndex(messagesDb, { fieldName: "id", unique: true }),
  ensureIndex(messagesDb, { fieldName: "chatId" }),
  ensureIndex(messagesDb, { fieldName: "timestamp" })
]);

const USERNAME_REGEX = /^[a-z0-9._]{3,20}$/;

const normalizeUsername = (value = "") => value.trim().toLowerCase();
const normalizeEmail = (value = "") => value.trim().toLowerCase();

const toPublicUser = (user) => ({
  id: user.id,
  name: user.name,
  username: user.username,
  email: user.email
});

const directChatId = (userAId, userBId) => {
  const [first, second] = [userAId, userBId].sort();
  return `dm:${first}:${second}`;
};

const getChatViewForUser = async (chat, currentUserId) => {
  if (chat.type !== "direct") {
    return {
      id: chat.id,
      type: chat.type,
      name: "Chat",
      status: "online"
    };
  }

  const peerId = chat.participantIds.find((id) => id !== currentUserId);
  const peer = peerId ? await findOne(usersDb, { id: peerId }) : null;

  return {
    id: chat.id,
    type: "direct",
    name: peer?.name || "User",
    username: peer?.username || "unknown",
    status: peer?.username ? `@${peer.username}` : "online"
  };
};

const getMessagesForChat = async (chatId) => {
  const messages = await findMany(messagesDb, { chatId }, { timestamp: 1 });
  return messages.map((message) => ({
    id: message.id,
    chatId: message.chatId,
    text: message.text,
    senderId: message.senderId,
    senderName: message.senderName,
    senderUsername: message.senderUsername,
    timestamp: message.timestamp
  }));
};

const signAuthToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      username: user.username,
      name: user.name
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );

const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (_error) {
    res.status(401).json({ message: "Invalid or expired token" });
  }
};

app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "voidchat-server" });
});

app.post("/api/auth/signup", async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const username = normalizeUsername(req.body?.username);
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || "");

    if (!name || !username || !email || !password) {
      res.status(400).json({ message: "All fields are required" });
      return;
    }

    if (!USERNAME_REGEX.test(username)) {
      res.status(400).json({ message: "Username must be 3-20 chars: letters, numbers, dot, underscore" });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({ message: "Password must be at least 6 characters" });
      return;
    }

    const existingUserByUsername = await findOne(usersDb, { username });
    if (existingUserByUsername) {
      res.status(409).json({ message: "Username is already taken" });
      return;
    }

    const existingUserByEmail = await findOne(usersDb, { email });
    if (existingUserByEmail) {
      res.status(409).json({ message: "Email is already in use" });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await insertOne(usersDb, {
      id: randomUUID(),
      name,
      username,
      email,
      passwordHash,
      createdAt: Date.now()
    });

    res.status(201).json({
      token: signAuthToken(user),
      user: toPublicUser(user)
    });
  } catch (_error) {
    res.status(500).json({ message: "Signup failed" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!identifier || !password) {
      res.status(400).json({ message: "Identifier and password are required" });
      return;
    }

    const user =
      (await findOne(usersDb, { username: identifier })) ||
      (await findOne(usersDb, { email: identifier }));

    if (!user) {
      res.status(401).json({ message: "Invalid credentials" });
      return;
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      res.status(401).json({ message: "Invalid credentials" });
      return;
    }

    res.json({
      token: signAuthToken(user),
      user: toPublicUser(user)
    });
  } catch (_error) {
    res.status(500).json({ message: "Login failed" });
  }
});

app.get("/api/auth/me", authMiddleware, async (req, res) => {
  const user = await findOne(usersDb, { id: req.user.id });

  if (!user) {
    res.status(404).json({ message: "User not found" });
    return;
  }

  res.json({ user: toPublicUser(user) });
});

app.get("/api/users/by-username/:username", async (req, res) => {
  const username = normalizeUsername(req.params.username);
  const user = await findOne(usersDb, { username });

  if (!user) {
    res.status(404).json({ message: "User not found" });
    return;
  }

  res.json({
    user: {
      name: user.name,
      username: user.username,
      profileUrl: `/u/${user.username}`
    }
  });
});

app.post("/api/chats/start", authMiddleware, async (req, res) => {
  const username = normalizeUsername(String(req.body?.username || "").replace(/^@+/, ""));

  if (!username) {
    res.status(400).json({ message: "Username is required" });
    return;
  }

  const currentUser = await findOne(usersDb, { id: req.user.id });
  if (!currentUser) {
    res.status(401).json({ message: "User session invalid" });
    return;
  }

  if (currentUser.username === username) {
    res.status(400).json({ message: "You cannot start chat with yourself" });
    return;
  }

  const targetUser = await findOne(usersDb, { username });
  if (!targetUser) {
    res.status(404).json({ message: "User not found" });
    return;
  }

  const chatId = directChatId(currentUser.id, targetUser.id);
  let chat = await findOne(chatsDb, { id: chatId });

  if (!chat) {
    chat = await insertOne(chatsDb, {
      id: chatId,
      type: "direct",
      participantIds: [currentUser.id, targetUser.id],
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
  }

  const chatView = await getChatViewForUser(chat, currentUser.id);
  const messages = await getMessagesForChat(chat.id);

  res.json({ chat: { ...chatView, messages } });
});

app.get("/api/chats", authMiddleware, async (req, res) => {
  const user = await findOne(usersDb, { id: req.user.id });

  if (!user) {
    res.status(401).json({ message: "User session invalid" });
    return;
  }

  const chats = await findMany(chatsDb, { participantIds: user.id }, { updatedAt: -1 });
  const chatsWithMessages = await Promise.all(
    chats.map(async (chat) => {
      const chatView = await getChatViewForUser(chat, user.id);
      const messages = await getMessagesForChat(chat.id);

      return {
        ...chatView,
        messages
      };
    })
  );

  res.json({ chats: chatsWithMessages });
});

const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ["GET", "POST"]
  }
});

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;

  if (!token) {
    next(new Error("Authentication required"));
    return;
  }

  try {
    socket.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (_error) {
    next(new Error("Invalid token"));
  }
});

io.on("connection", (socket) => {
  socket.on("join_chat", (chatId) => {
    if (!chatId) {
      return;
    }

    socket.join(chatId);
  });

  socket.on("leave_chat", (chatId) => {
    if (!chatId) {
      return;
    }

    socket.leave(chatId);
  });

  socket.on("send_message", (payload) => {
    const { chatId, text } = payload ?? {};
    const cleanedText = text?.trim();

    if (!chatId || !cleanedText) {
      return;
    }

    Promise.resolve()
      .then(async () => {
        const chat = await findOne(chatsDb, { id: chatId });
        if (!chat) {
          return;
        }

        if (!chat.participantIds?.includes(socket.user.id)) {
          return;
        }

        const message = {
          id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          chatId,
          text: cleanedText,
          senderId: socket.user.id,
          senderName: socket.user.name,
          senderUsername: socket.user.username,
          timestamp: Date.now()
        };

        await insertOne(messagesDb, message);
        await updateOne(chatsDb, { id: chatId }, { $set: { updatedAt: Date.now() } });
        io.to(chatId).emit("receive_message", message);
      })
      .catch(() => {
      });
  });
});

httpServer.listen(PORT, () => {
  console.log(`VoidChat server running on http://localhost:${PORT}`);
});
