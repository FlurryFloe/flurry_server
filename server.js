const { WebSocketServer } = require("ws");
const PORT = process.env.PORT || 8080;
const wss = new WebSocketServer({ port: PORT });

const lobbies = {}; // { "ABCD": { host: ws, clients: { peerId: ws }, nextId: 2 } }

function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return lobbies[code] ? makeCode() : code;
}

wss.on("connection", (ws) => {
  ws.lobby = null;
  ws.peerId = null;
  ws.send(JSON.stringify({ type: "connected" }));

  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === "create_lobby") {
      const code = makeCode();
      lobbies[code] = { host: ws, clients: { 1: ws }, nextId: 2 };
      ws.lobby = code;
      ws.peerId = 1;
      ws.send(JSON.stringify({ type: "lobby_created", lobby: code }));
    }

    else if (msg.type === "join_lobby") {
      const code = (msg.lobby || "").toUpperCase();
      const lobby = lobbies[code];
      if (!lobby) return ws.send(JSON.stringify({ type: "error", message: "Room not found" }));

      const id = lobby.nextId++;
      lobby.clients[id] = ws;
      ws.lobby = code;
      ws.peerId = id;

      ws.send(JSON.stringify({ type: "lobby_joined", lobby: code, id }));

      // Tell everyone in the room a new player arrived so they can start WebRTC handshake
      for (const [otherId, clientWs] of Object.entries(lobby.clients)) {
        if (Number(otherId) !== id && clientWs.readyState === 1) {
          clientWs.send(JSON.stringify({ type: "peer_joined", id }));
        }
      }
    }

    // Forward WebRTC offers, answers, and ICE candidates between peers
    else if (["offer", "answer", "ice"].includes(msg.type)) {
      const lobby = lobbies[ws.lobby];
      const targetWs = lobby?.clients[msg.target];
      if (targetWs && targetWs.readyState === 1) {
        targetWs.send(JSON.stringify(msg));
      }
    }
  });

  ws.on("close", () => {
    const lobby = lobbies[ws.lobby];
    if (!lobby) return;
    delete lobby.clients[ws.peerId];
    if (ws.peerId === 1 || Object.keys(lobby.clients).length === 0) {
      delete lobbies[ws.lobby];
    }
  });
});

console.log(`Signaling server running on port ${PORT}`);
