import { WebSocketServer } from 'ws';

const SPAWN_POINTS = [
  { x: -3.5, y: 32.05, z: 3.5, yaw: -0.78 },
  { x: 3.5, y: 32.05, z: -3.5, yaw: 2.35 },
  { x: -3.5, y: 32.05, z: -3.5, yaw: -2.35 },
  { x: 3.5, y: 32.05, z: 3.5, yaw: 0.78 },
  { x: 0, y: 32.05, z: 4.5, yaw: 0 },
  { x: 0, y: 32.05, z: -4.5, yaw: Math.PI },
];

const PLAYER_COLORS = [0x0284c7, 0x10b981, 0xf97316, 0x8b5cf6, 0xec4899, 0xeab308];

function isInSpawnSafeZone(pos) {
  return Boolean(pos && Math.abs(pos.x) <= 8.8 && Math.abs(pos.z) <= 8.8 && pos.y >= 30.8);
}

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function attachLobbyServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map();
  let nextClientId = 1;

  httpServer.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', 'http://localhost');
    if (url.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  function send(ws, payload) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcast(room, payload, excludeId = null) {
    const raw = JSON.stringify(payload);
    for (const p of room.players.values()) {
      if (p.id !== excludeId && p.ws.readyState === 1) {
        p.ws.send(raw);
      }
    }
  }

  function serializeRoomRoster(room) {
    return Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      kills: p.kills,
      deaths: p.deaths,
      hp: p.hp,
      alive: p.alive,
      tier: p.tier || 1,
      isHost: p.id === room.hostId,
      pos: p.pos,
      yaw: p.yaw,
      pitch: p.pitch,
    }));
  }

  function removePlayerFromRoom(client) {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    if (!room) {
      client.roomCode = null;
      return;
    }

    room.players.delete(client.id);
    if (room.players.size === 0) {
      rooms.delete(client.roomCode);
    } else {
      if (room.hostId === client.id) {
        room.hostId = room.players.keys().next().value;
      }
      broadcast(room, {
        type: 'player_left',
        id: client.id,
        hostId: room.hostId,
        players: serializeRoomRoster(room),
      });
    }
    client.roomCode = null;
  }

  wss.on('connection', (ws) => {
    const client = {
      id: `p${nextClientId++}`,
      ws,
      name: 'Player',
      roomCode: null,
    };

    send(ws, { type: 'welcome', id: client.id });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'create_lobby') {
        removePlayerFromRoom(client);
        let code = (msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
        if (!code || rooms.has(code)) {
          do {
            code = randomCode();
          } while (rooms.has(code));
        }

        client.name = String(msg.name || 'Player').trim().slice(0, 16) || 'Player';
        const spawn = SPAWN_POINTS[0];
        const room = {
          code,
          hostId: client.id,
          botsEnabled: Boolean(msg.botsEnabled),
          botDifficulty: ['easy', 'medium', 'hard'].includes(msg.botDifficulty) ? msg.botDifficulty : 'medium',
          players: new Map(),
        };

        const playerObj = {
          id: client.id,
          ws,
          name: client.name,
          color: PLAYER_COLORS[0],
          kills: 0,
          deaths: 0,
          hp: 100,
          alive: true,
          tier: 1,
          pos: { x: spawn.x, y: spawn.y, z: spawn.z },
          yaw: spawn.yaw,
          pitch: 0.05,
        };

        room.players.set(client.id, playerObj);
        rooms.set(code, room);
        client.roomCode = code;

        send(ws, {
          type: 'lobby_joined',
          code,
          selfId: client.id,
          hostId: room.hostId,
          botsEnabled: room.botsEnabled,
          botDifficulty: room.botDifficulty,
          spawn,
          players: serializeRoomRoster(room),
        });
        return;
      }

      if (msg.type === 'join_lobby') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          send(ws, { type: 'lobby_error', message: `Lobby "${code}" not found.` });
          return;
        }

        removePlayerFromRoom(client);
        client.name = String(msg.name || 'Player').trim().slice(0, 16) || 'Player';
        const idx = room.players.size;
        const spawn = SPAWN_POINTS[idx % SPAWN_POINTS.length];

        const playerObj = {
          id: client.id,
          ws,
          name: client.name,
          color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
          kills: 0,
          deaths: 0,
          hp: 100,
          alive: true,
          tier: 1,
          pos: { x: spawn.x, y: spawn.y, z: spawn.z },
          yaw: spawn.yaw,
          pitch: 0.05,
        };

        room.players.set(client.id, playerObj);
        client.roomCode = code;

        send(ws, {
          type: 'lobby_joined',
          code,
          selfId: client.id,
          hostId: room.hostId,
          botsEnabled: room.botsEnabled,
          botDifficulty: room.botDifficulty,
          spawn,
          players: serializeRoomRoster(room),
        });

        broadcast(
          room,
          {
            type: 'player_joined',
            player: {
              id: playerObj.id,
              name: playerObj.name,
              color: playerObj.color,
              kills: 0,
              deaths: 0,
              hp: 100,
              alive: true,
              tier: 1,
              isHost: false,
              pos: playerObj.pos,
              yaw: playerObj.yaw,
              pitch: playerObj.pitch,
            },
            players: serializeRoomRoster(room),
          },
          client.id
        );
        return;
      }

      if (msg.type === 'leave_lobby') {
        removePlayerFromRoom(client);
        return;
      }

      const room = client.roomCode ? rooms.get(client.roomCode) : null;
      if (!room) return;
      const selfPlayer = room.players.get(client.id);
      if (!selfPlayer) return;

      if (msg.type === 'set_bots' && room.hostId === client.id) {
        room.botsEnabled = Boolean(msg.botsEnabled);
        if (['easy', 'medium', 'hard'].includes(msg.botDifficulty)) {
          room.botDifficulty = msg.botDifficulty;
        }
        broadcast(room, {
          type: 'bots_toggled',
          botsEnabled: room.botsEnabled,
          botDifficulty: room.botDifficulty,
        });
        return;
      }

      if (msg.type === 'state') {
        selfPlayer.pos = msg.pos;
        selfPlayer.yaw = msg.yaw;
        selfPlayer.pitch = msg.pitch;
        selfPlayer.isGliding = Boolean(msg.isGliding);
        broadcast(
          room,
          {
            type: 'player_state',
            id: client.id,
            pos: msg.pos,
            vel: msg.vel,
            yaw: msg.yaw,
            pitch: msg.pitch,
            isGliding: selfPlayer.isGliding,
          },
          client.id
        );
        return;
      }

      if (msg.type === 'fire') {
        broadcast(
          room,
          {
            type: 'player_fire',
            id: client.id,
            start: msg.start,
            end: msg.end,
            color: msg.color,
          },
          client.id
        );
        return;
      }

      if (msg.type === 'target_hit') {
        broadcast(
          room,
          {
            type: 'target_shattered',
            targetId: msg.targetId,
          },
          client.id
        );
        return;
      }

      if (msg.type === 'rocket_explode') {
        broadcast(
          room,
          {
            type: 'rocket_exploded',
            pos: msg.pos,
          },
          client.id
        );
        return;
      }

      if (msg.type === 'hit_player') {
        const victim = room.players.get(msg.targetId);
        if (!victim || !victim.alive || victim.id === client.id) return;
        // Spawn Island Safe Zone: neither attacker nor victim on spawn island can fight
        if (isInSpawnSafeZone(selfPlayer.pos) || isInSpawnSafeZone(victim.pos)) return;

        const fallbackDmg = msg.isHead ? 50 : 34;
        const dmg = Math.max(1, Math.min(150, Math.round(Number(msg.damage) || fallbackDmg)));
        victim.hp = Math.max(0, victim.hp - dmg);

        if (victim.hp <= 0) {
          victim.alive = false;
          victim.deaths += 1;
          victim.tier = 1; // Death resets weapon progression
          selfPlayer.kills += 1;
          selfPlayer.tier = Math.min(10, (selfPlayer.tier || 1) + 1);

          const spawn = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
          broadcast(room, {
            type: 'player_eliminated',
            killerId: selfPlayer.id,
            killerName: selfPlayer.name,
            killerTier: selfPlayer.tier,
            victimId: victim.id,
            victimName: victim.name,
            isHead: Boolean(msg.isHead),
            players: serializeRoomRoster(room),
          });

          setTimeout(() => {
            if (!rooms.has(room.code) || !room.players.has(victim.id)) return;
            victim.hp = 100;
            victim.alive = true;
            victim.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
            broadcast(room, {
              type: 'player_respawned',
              id: victim.id,
              spawn,
              hp: 100,
            });
          }, 2000);
        } else {
          broadcast(room, {
            type: 'player_damaged',
            victimId: victim.id,
            attackerId: selfPlayer.id,
            hp: victim.hp,
            damage: dmg,
          });
        }
        return;
      }

      if (msg.type === 'hp_regen' && selfPlayer.alive) {
        selfPlayer.hp = Math.min(100, Math.max(selfPlayer.hp, Number(msg.hp) || selfPlayer.hp));
      }
    });

    ws.on('close', () => {
      removePlayerFromRoom(client);
    });
  });

  return wss;
}
