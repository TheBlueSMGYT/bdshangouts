const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3000;
const users = new Map();

app.get("/", (req, res) => {
  res.json({
    name: "BDS Hangouts",
    status: "online"
  });
});

app.get("/health", (req, res) => {
  res.json({
    status: "ok"
  });
});

function cleanUsername(username) {
  return String(username || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 24);
}

function cleanMessage(text) {
  return String(text || "")
    .trim()
    .slice(0, 2000);
}

function getOnlineUsernames() {
  return [...users.values()].map((user) => user.username);
}

function sendOnlineUsers() {
  io.emit("online-users", getOnlineUsernames());
}

function makeMessage(username, text, type, target = null) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    username,
    text: cleanMessage(text),
    type,
    target,
    timestamp: new Date().toISOString()
  };
}

io.on("connection", (socket) => {
  socket.on("join", ({ username }, callback) => {
    const cleanName = cleanUsername(username);

    if (!cleanName) {
      callback?.({
        ok: false,
        error: "Please enter a username."
      });
      return;
    }

    const usernameTaken = [...users.values()].some(
      (user) => user.username.toLowerCase() === cleanName.toLowerCase()
    );

    if (usernameTaken) {
      callback?.({
        ok: false,
        error: "That username is already online."
      });
      return;
    }

    const user = {
      username: cleanName,
      socketId: socket.id
    };

    users.set(socket.id, user);
    socket.data.username = cleanName;

    callback?.({
      ok: true,
      username: cleanName
    });

    socket.emit("joined", {
      username: cleanName
    });

    socket.broadcast.emit("system-message", {
      text: `${cleanName} joined BDS Hangouts.`,
      timestamp: new Date().toISOString()
    });

    sendOnlineUsers();
  });

  socket.on("group-message", (text) => {
    const user = users.get(socket.id);
    const messageText = cleanMessage(text);

    if (!user || !messageText) return;

    const message = makeMessage(
      user.username,
      messageText,
      "group"
    );

    io.emit("group-message", message);
  });

  socket.on("direct-message", ({ to, text }) => {
    const sender = users.get(socket.id);
    const messageText = cleanMessage(text);

    if (!sender || !messageText || !to) return;

    const recipient = [...users.values()].find(
      (user) => user.username.toLowerCase() === String(to).toLowerCase()
    );

    if (!recipient) {
      socket.emit("message-error", {
        error: "That user is no longer online."
      });
      return;
    }

    const message = makeMessage(
      sender.username,
      messageText,
      "direct",
      recipient.username
    );

    socket.emit("direct-message", message);

    if (recipient.socketId !== socket.id) {
      io.to(recipient.socketId).emit("direct-message", {
        ...message,
        target: sender.username
      });
    }
  });

  socket.on("disconnect", () => {
    const user = users.get(socket.id);

    if (!user) return;

    users.delete(socket.id);

    socket.broadcast.emit("system-message", {
      text: `${user.username} went offline.`,
      timestamp: new Date().toISOString()
    });

    sendOnlineUsers();
  });
});

server.listen(PORT, () => {
  console.log(`BDS Hangouts running on port ${PORT}`);
});
