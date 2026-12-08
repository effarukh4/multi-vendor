const assert = require("node:assert/strict");
const { afterEach, beforeEach, test } = require("node:test");
const { io: createClient } = require("socket.io-client");
const createSocketServer = require("../index");

const allowedOrigin = "http://localhost:3000";
let server;
let io;
let baseUrl;
let clients;

function waitFor(socket, event, predicate = () => true, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const onEvent = (value) => {
      if (!predicate(value)) return;
      clearTimeout(timer);
      socket.off(event, onEvent);
      resolve(value);
    };
    socket.on(event, onEvent);
  });
}

async function connectClient() {
  const client = createClient(baseUrl, { reconnection: false, transports: ["websocket"] });
  clients.add(client);
  await waitFor(client, "connect");
  return client;
}

async function addUser(client, userId) {
  const presence = waitFor(client, "getUsers", (users) => users.some((user) => user.userId === userId));
  client.emit("addUser", userId);
  return presence;
}

beforeEach(async () => {
  ({ server, io } = createSocketServer({ clientUrls: allowedOrigin }));
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  clients = new Set();
});

afterEach(async () => {
  for (const client of clients) client.disconnect();
  if (io) await new Promise((resolve) => io.close(resolve));
});

test("serves health routes and only allows configured origins", async () => {
  const root = await fetch(baseUrl);
  assert.equal(root.status, 200);
  assert.equal(await root.text(), "Socket server is running");

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "ok" });

  const allowed = await fetch(`${baseUrl}/health`, { headers: { Origin: allowedOrigin } });
  assert.equal(allowed.headers.get("access-control-allow-origin"), allowedOrigin);

  const blocked = await fetch(`${baseUrl}/health`, { headers: { Origin: "https://untrusted.example" } });
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
});

test("tracks presence, replaces reconnecting users, and ignores stale disconnects", async () => {
  const original = await connectClient();
  const originalUsers = await addUser(original, "buyer-1");
  assert.equal(originalUsers.filter((user) => user.userId === "buyer-1").length, 1);

  const replacement = await connectClient();
  const replacementUsers = addUser(replacement, "buyer-1");
  const currentUsers = await replacementUsers;
  const currentUser = currentUsers.filter((user) => user.userId === "buyer-1");
  assert.equal(currentUser.length, 1);
  assert.equal(currentUser[0].socketId, replacement.id);

  const afterOldDisconnect = waitFor(replacement, "getUsers", (users) =>
    users.some((user) => user.userId === "buyer-1" && user.socketId === replacement.id));
  original.disconnect();
  const remainingUsers = await afterOldDisconnect;
  assert.equal(remainingUsers.filter((user) => user.userId === "buyer-1").length, 1);
});

test("delivers messages and notifications only to the online recipient", async () => {
  const sender = await connectClient();
  const recipient = await connectClient();
  const outsider = await connectClient();
  await addUser(sender, "sender-1");
  await addUser(recipient, "recipient-1");
  await addUser(outsider, "outsider-1");

  const outsiderEvents = [];
  outsider.on("getMessage", (message) => outsiderEvents.push(message));
  outsider.on("notification", (notification) => outsiderEvents.push(notification));

  const messagePromise = waitFor(recipient, "getMessage");
  sender.emit("sendMessage", {
    senderId: "sender-1",
    receiverId: "recipient-1",
    text: "hello",
    images: [],
  });
  const message = await messagePromise;
  assert.deepEqual({ ...message, createdAt: undefined }, {
    senderId: "sender-1",
    receiverId: "recipient-1",
    text: "hello",
    images: [],
    seen: false,
    createdAt: undefined,
  });
  assert.equal(typeof message.createdAt, "number");

  const notificationPromise = waitFor(recipient, "notification");
  sender.emit("notify", { receiverId: "recipient-1", payload: { type: "order", id: "order-1" } });
  assert.deepEqual(await notificationPromise, { type: "order", id: "order-1" });

  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(outsiderEvents, []);
});

test("broadcasts the last-message payload using the frontend field name", async () => {
  const sender = await connectClient();
  const otherUser = await connectClient();
  const expected = { lastMessage: "latest", lastMessageId: "sender-1" };
  const senderUpdate = waitFor(sender, "getLastMessage");
  const otherUpdate = waitFor(otherUser, "getLastMessage");

  sender.emit("updateLastMessage", expected);

  assert.deepEqual(await senderUpdate, expected);
  assert.deepEqual(await otherUpdate, expected);
});