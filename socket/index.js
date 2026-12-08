require("dotenv").config({ path: "./.env" });
const socketIO = require("socket.io");
const http = require("http");
const express = require("express");
const cors = require("cors");

function createSocketServer({ clientUrls = process.env.CLIENT_URLS || "http://localhost:3000" } = {}) {
  const app = express();
  const server = http.createServer(app);

  const allowed = clientUrls.split(",").map((s) => s.trim());

  const io = socketIO(server, { cors: { origin: allowed, credentials: true } });

  app.use(cors({ origin: allowed, credentials: true }));
  app.use(express.json());

  app.get("/", (req, res) => res.send("Socket server is running"));
  app.get("/health", (req, res) => res.json({ status: "ok" }));

  let users = [];

  const addUser = (userId, socketId) => {
    if (!userId) return;
    users = users.filter((u) => u.userId !== userId);
    users.push({ userId, socketId });
  };
  const removeUser = (socketId) => {
    users = users.filter((u) => u.socketId !== socketId);
  };
  const getUser = (receiverId) => users.find((u) => u.userId === receiverId);

  io.on("connection", (socket) => {
    socket.on("addUser", (userId) => {
      addUser(userId, socket.id);
      io.emit("getUsers", users);
    });

    // Messages are persisted through the REST API (authenticated). This only relays
    // them live; if the receiver is offline they simply load from the DB later.
    socket.on("sendMessage", ({ senderId, receiverId, text, images }) => {
      const receiver = getUser(receiverId);
      if (!receiver) return;
      io.to(receiver.socketId).emit("getMessage", { senderId, receiverId, text, images, seen: false, createdAt: Date.now() });
    });

    socket.on("updateLastMessage", ({ lastMessage, lastMessageId }) => {
      io.emit("getLastMessage", { lastMessage, lastMessageId });
    });

    // generic live notification relay (e.g. called by clients after an order event)
    socket.on("notify", ({ receiverId, payload }) => {
      const receiver = getUser(receiverId);
      if (receiver) io.to(receiver.socketId).emit("notification", payload);
    });

    socket.on("disconnect", () => {
      removeUser(socket.id);
      io.emit("getUsers", users);
    });
  });

  return { app, server, io };
}

if (require.main === module) {
  const { server } = createSocketServer();
  const port = process.env.PORT || 4000;
  server.listen(port, () => console.log(`Socket server running on port ${port}`));
}

module.exports = createSocketServer;
