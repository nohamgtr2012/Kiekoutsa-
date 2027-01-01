const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 30 * 1024 * 1024 });
const PORT = process.env.PORT || 3000;
const uploadDir = path.join(__dirname, "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(uploadDir));
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safe = path.basename(file.originalname).replace(/[^a-zA-Z0-9._ -]/g, "_");
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024, files: 30 } });
app.post("/api/upload", upload.array("tracks", 30), (req, res) => {
  const tracks = (req.files || []).map(f => {
    const raw = path.parse(f.originalname).name.replace(/[_]+/g, " ").trim();
    return {
      url: `/uploads/${encodeURIComponent(f.filename)}`,
      answer: raw,
      originalName: f.originalname
    };
  });
  res.json({ tracks });
});

const rooms = new Map();
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function makeCode() {
  let code;
  do { code = Array.from({length: 6}, () => alphabet[Math.floor(Math.random()*alphabet.length)]).join(""); }
  while (rooms.has(code));
  return code;
}
function cleanName(s) { return String(s || "").trim().slice(0, 18) || "Joueur"; }
function publicRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    players: [...room.players.values()].map(p => ({ id:p.id, name:p.name, score:p.score, host:p.id===room.hostId })),
    state: room.state,
    round: room.round,
    total: room.total,
    currentTrack: room.currentTrack ? { url:room.currentTrack.url, number:room.round+1 } : null,
    revealed: room.revealed,
    winner: room.winner || null
  };
}
function emitRoom(room) { io.to(room.code).emit("room:update", publicRoom(room)); }
function normalize(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/\.[^.]+$/,"").replace(/[^a-z0-9]+/g," ").trim();
}
function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.leave(code);
  socket.data.roomCode = null;
  if (!room) return;
  room.players.delete(socket.id);
  if (!room.players.size) { rooms.delete(code); return; }
  if (room.hostId === socket.id) {
    room.hostId = room.players.keys().next().value;
    io.to(room.hostId).emit("notice", "L'organisateur est parti : tu es maintenant organisateur.");
  }
  emitRoom(room);
}
io.on("connection", socket => {
  socket.on("room:create", ({name}, cb) => {
    leaveRoom(socket);
    const code = makeCode();
    const room = { code, hostId:socket.id, players:new Map(), tracks:[], state:"lobby", round:0, total:0, currentTrack:null, revealed:false, winner:null, used:new Set() };
    room.players.set(socket.id, {id:socket.id, name:cleanName(name), score:0});
    rooms.set(code, room);
    socket.join(code); socket.data.roomCode=code;
    cb?.({ok:true, room:publicRoom(room)});
    emitRoom(room);
  });
  socket.on("room:join", ({code,name}, cb) => {
    leaveRoom(socket);
    const room = rooms.get(String(code||"").toUpperCase());
    if (!room) return cb?.({ok:false,error:"Salon introuvable. Vérifie le code."});
    if (room.state !== "lobby") return cb?.({ok:false,error:"La partie a déjà commencé."});
    if (room.players.size >= 12) return cb?.({ok:false,error:"Le salon est complet (12 joueurs maximum)."});
    room.players.set(socket.id, {id:socket.id,name:cleanName(name),score:0});
    socket.join(room.code); socket.data.roomCode=room.code;
    cb?.({ok:true,room:publicRoom(room)});
    emitRoom(room);
  });
  socket.on("game:start", ({tracks,total}, cb) => {
    const room=rooms.get(socket.data.roomCode);
    if (!room || room.hostId!==socket.id) return cb?.({ok:false,error:"Seul l'organisateur peut lancer la partie."});
    if (!Array.isArray(tracks) || tracks.length<1) return cb?.({ok:false,error:"Ajoute au moins un extrait."});
    room.tracks=tracks.slice(0,30); room.total=Math.min(Math.max(1,Number(total)||10),room.tracks.length);
    room.players.forEach(p=>p.score=0); room.used.clear(); room.round=0; room.state="playing";
    startRound(room); cb?.({ok:true});
  });
  socket.on("game:answer", ({answer}, cb) => {
    const room=rooms.get(socket.data.roomCode);
    if (!room || room.state!=="playing" || room.revealed) return cb?.({ok:false,error:"Cette manche est terminée."});
    const player=room.players.get(socket.id);
    if (!player) return cb?.({ok:false,error:"Joueur introuvable."});
    if (room.winner) return cb?.({ok:false,error:"Quelqu'un a déjà trouvé !"});
    const guess=normalize(answer), target=normalize(room.currentTrack.answer);
    if (!guess) return cb?.({ok:false,error:"Écris une réponse."});
    // Accept a meaningful substring match, avoiding very short accidental matches.
    const correct = guess.length >= 3 && (target.includes(guess) || guess.includes(target));
    if (correct) {
      player.score += 1; room.winner=player.name; room.revealed=true;
      io.to(room.code).emit("game:result",{correct:true,winner:player.name,answer:room.currentTrack.answer});
      emitRoom(room);
      cb?.({ok:true,correct:true});
    } else cb?.({ok:true,correct:false});
  });
  socket.on("game:reveal", cb => {
    const room=rooms.get(socket.data.roomCode);
    if (!room || room.hostId!==socket.id || room.state!=="playing") return cb?.({ok:false});
    room.revealed=true;
    io.to(room.code).emit("game:result",{correct:false,answer:room.currentTrack.answer});
    emitRoom(room); cb?.({ok:true});
  });
  socket.on("game:next", cb => {
    const room=rooms.get(socket.data.roomCode);
    if (!room || room.hostId!==socket.id || room.state!=="playing") return cb?.({ok:false,error:"Seul l'organisateur peut passer à la suite."});
    room.round++;
    if (room.round>=room.total) {
      room.state="finished"; room.currentTrack=null; emitRoom(room);
    } else startRound(room);
    cb?.({ok:true});
  });
  socket.on("room:leave", () => leaveRoom(socket));
  socket.on("disconnect", () => leaveRoom(socket));
});
function startRound(room) {
  const available=room.tracks.map((t,i)=>({t,i})).filter(x=>!room.used.has(x.i));
  const pick=available[Math.floor(Math.random()*available.length)];
  room.used.add(pick.i); room.currentTrack=pick.t; room.revealed=false; room.winner=null;
  emitRoom(room);
}
server.listen(PORT, '0.0.0.0', () => console.log(`Kiekoutsa écoute sur ${PORT}`));
