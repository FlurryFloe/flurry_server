const { WebSocketServer } = require("ws");
const wss = new WebSocketServer({ port: process.env.PORT || 8080 });

// rooms[code] = { host: ws, peers: Map<id, ws>, nextId: 2 }
const rooms = {};

function generateCode() {
  let code;
  do {
    code = Math.floor(10000 + Math.random() * 90000).toString();
  } while (rooms[code]);
  return code;
}

wss.on("connection", (ws) => {
  let currentRoom = null;
  let myId = 0;
  ws.isAlive = true;

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.type === "create") {
      const code = generateCode();
      currentRoom = code;
      myId = 1;
      rooms[code] = { host: ws, peers: new Map([[1, ws]]), nextId: 2 };
      ws.send(JSON.stringify({ type: "created", room: code }));
    } else if (msg.type === "join") {
      const room = rooms[msg.room];
      if (!room) {
        return ws.send(
          JSON.stringify({
            type: "error",
            reason: "Invalid room code or host offline.",
          })
        );
      }
      if (room.peers.size >= 4) {
        return ws.send(
          JSON.stringify({ type: "error", reason: "Room is full!" })
        );
      }
      currentRoom = msg.room;
      myId = room.nextId++;
      room.peers.set(myId, ws);

      ws.send(JSON.stringify({ type: "joined", room: currentRoom, id: myId }));
      if (room.host && room.host.readyState === 1) {
        room.host.send(JSON.stringify({ type: "peer_joined", id: myId }));
      }
    } else if (["offer", "answer", "candidate"].includes(msg.type)) {
      const room = rooms[currentRoom];
      const targetId = Number(msg.to);
      const target = room?.peers.get(targetId);
      if (target && target.readyState === 1) {
        msg.from = myId;
        target.send(JSON.stringify(msg));
      }
    }
  });

  ws.on("close", () => {
    if (!currentRoom || !rooms[currentRoom]) return;
    if (myId === 1) {
      delete rooms[currentRoom];
    } else {
      rooms[currentRoom].peers.delete(myId);
    }
  });
});

// Keep Render WebSocket connections alive
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 25000);

console.log("Signaling server running on port", process.env.PORT || 8080);
