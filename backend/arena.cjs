'use strict';
// Online arena relay. The host's browser runs the fight; this only passes messages between the pilots in a room.
// A host opens /api/arena/ws?host=1 and gets a room code; up to three guests join with ?room=CODE. What a guest
// sends goes to the host as {t:'from',id,m}; the host sends {to,m} and m goes to that guest, or to every guest
// when `to` is null. Plain WebSocket framing, so the server needs no new packages.
const crypto = require('node:crypto');

const MAX_PILOTS = 4, MAX_MESSAGE = 256 * 1024, GUEST_RATE = 120, LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function socketPeer(socket, onMessage, onClose) {
  let buffer = Buffer.alloc(0), parts = [], closed = false;
  const peer = { alive: true };
  function frame(opcode, payload) {
    const n = payload.length, head = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255])
      : Buffer.concat([Buffer.from([0x80 | opcode, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
    if (!closed && socket.writable) socket.write(Buffer.concat([head, payload]));
  }
  peer.send = data => frame(1, Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)));
  peer.close = (code = 1000) => {
    if (closed) return;
    const b = Buffer.alloc(2); b.writeUInt16BE(code); frame(8, b);
    closed = true; socket.end(); finish();
  };
  let finished = false;
  function finish() { if (finished) return; finished = true; clearInterval(peer.ping); onClose(); }
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const fin = buffer[0] & 0x80, opcode = buffer[0] & 15, masked = buffer[1] & 0x80;
      let len = buffer[1] & 127, at = 2;
      if (len === 126) { if (buffer.length < 4) return; len = buffer.readUInt16BE(2); at = 4; }
      else if (len === 127) { if (buffer.length < 10) return; const big = buffer.readBigUInt64BE(2); if (big > BigInt(MAX_MESSAGE)) return peer.close(1009); len = Number(big); at = 10; }
      if (len > MAX_MESSAGE || !masked) return peer.close(len > MAX_MESSAGE ? 1009 : 1002);
      if (buffer.length < at + 4 + len) return;
      const mask = buffer.subarray(at, at + 4), data = Buffer.from(buffer.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
      buffer = buffer.subarray(at + 4 + len);
      if (opcode === 8) { peer.close(); return; }
      if (opcode === 9) { frame(10, data); continue; }
      if (opcode === 10) { peer.alive = true; continue; }
      if (opcode === 1 || opcode === 0) {
        parts.push(data);
        if (parts.reduce((n, p) => n + p.length, 0) > MAX_MESSAGE) return peer.close(1009);
        if (fin) { const text = Buffer.concat(parts).toString('utf8'); parts = []; let msg; try { msg = JSON.parse(text); } catch { continue; } onMessage(msg); }
      }
    }
  });
  socket.on('close', finish);
  socket.on('error', finish);
  // Proxies drop quiet connections; a ping every 25 s keeps the line open and finds dead ones.
  peer.ping = setInterval(() => { if (!peer.alive) { socket.destroy(); return; } peer.alive = false; frame(9, Buffer.alloc(0)); }, 25000);
  return peer;
}

module.exports = function arena({ auth, origins }) {
  const rooms = new Map();
  const newCode = () => { let c; do c = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); while (rooms.has(c)); return c; };
  const refuse = (socket, status, text) => { socket.end('HTTP/1.1 ' + status + ' ' + text + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); };
  const roster = room => [room.host, ...room.guests.values()].map(p => ({ id: p.id, name: p.name }));

  return async function upgrade(req, socket) {
    socket.on('error', () => {});
    const url = new URL(req.url, 'http://api');
    if (url.pathname !== '/api/arena/ws') return refuse(socket, 404, 'Not Found');
    if (req.headers.origin && !origins.has(req.headers.origin)) return refuse(socket, 403, 'Forbidden');
    const key = req.headers['sec-websocket-key'];
    if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') return refuse(socket, 400, 'Bad Request');
    let user;
    try { user = await auth(req); } catch { return refuse(socket, 401, 'Unauthorized'); }
    const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    socket.setNoDelay(true);
    const id = crypto.randomBytes(4).toString('hex'), name = String(user.username || 'Pilot').slice(0, 24);

    if (url.searchParams.get('host') === '1') {
      // One room per pilot: hosting again closes the old one. A host reconnecting after a server restart asks for its
      // old code back (?code=) and gets it if no other room has taken it, so its guests can rejoin the same code.
      for (const room of rooms.values()) if (room.userId === user.id) room.host.close();
      const want = String(url.searchParams.get('code') || '').toUpperCase();
      const room = { code: /^[A-Z]{4}$/.test(want) && !rooms.has(want) ? want : newCode(), userId: user.id, guests: new Map() };
      room.host = Object.assign(socketPeer(socket, msg => {
        if (!msg || typeof msg !== 'object' || !msg.m || typeof msg.m !== 'object') return;
        const text = JSON.stringify(msg.m);
        if (msg.to == null) for (const guest of room.guests.values()) guest.send(text);
        else room.guests.get(String(msg.to))?.send(text);
      }, () => {
        rooms.delete(room.code);
        for (const guest of room.guests.values()) { guest.send({ t: 'closed', reason: 'The host closed the arena.' }); guest.close(); }
      }), { id, name });
      rooms.set(room.code, room);
      room.host.send({ t: 'room', code: room.code, you: { id, name }, host: true, peers: [] });
      return;
    }

    const room = rooms.get(String(url.searchParams.get('room') || '').toUpperCase());
    const turnAway = text => { const peer = socketPeer(socket, () => {}, () => {}); peer.send({ t: 'error', text }); peer.close(); };
    if (!room) return turnAway('No arena with that code is open.');
    if (room.guests.size + 1 >= MAX_PILOTS) return turnAway('That arena is full.');
    let budget = GUEST_RATE, since = Date.now();
    const guest = Object.assign(socketPeer(socket, msg => {
      const now = Date.now();
      budget = Math.min(GUEST_RATE, budget + (now - since) / 1000 * GUEST_RATE); since = now;
      if (budget < 1 || !msg || typeof msg !== 'object') return;
      budget--;
      room.host.send({ t: 'from', id, m: msg });
    }, () => {
      if (!room.guests.delete(id)) return;
      room.host.send({ t: 'leave', id, name });
      for (const other of room.guests.values()) other.send({ t: 'leave', id, name });
    }), { id, name });
    guest.send({ t: 'room', code: room.code, you: { id, name }, host: false, peers: roster(room) });
    for (const other of room.guests.values()) other.send({ t: 'join', id, name });
    room.guests.set(id, guest);
    room.host.send({ t: 'join', id, name });
  };
};
