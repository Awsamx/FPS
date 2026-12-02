export class LobbyNetwork {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.selfId = null;
    this.roomCode = null;
    this.hostId = null;
    this.botsEnabled = false;
    this.botDifficulty = 'medium';
    this.players = [];

    this.onStatusChange = null;
    this.onLobbyJoined = null;
    this.onLobbyError = null;
    this.onRosterUpdate = null;
    this.onBotsToggled = null;
    this.onRemoteState = null;
    this.onRemoteFire = null;
    this.onTargetShattered = null;
    this.onRocketExploded = null;
    this.onPlayerDamaged = null;
    this.onPlayerEliminated = null;
    this.onPlayerRespawned = null;

    this._pendingAction = null;
    this._lastStateSent = 0;
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      this.ws = new WebSocket(url);
    } catch {
      this._setStatus('offline');
      return;
    }

    this._setStatus('connecting');

    this.ws.addEventListener('open', () => {
      this.connected = true;
      this._setStatus('online');
      if (this._pendingAction) {
        this._send(this._pendingAction);
        this._pendingAction = null;
      }
    });

    this.ws.addEventListener('close', () => {
      this.connected = false;
      this._setStatus('offline');
    });

    this.ws.addEventListener('error', () => {
      this.connected = false;
      this._setStatus('offline');
    });

    this.ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'welcome') {
        this.selfId = msg.id;
      } else if (msg.type === 'lobby_joined') {
        this.roomCode = msg.code;
        this.selfId = msg.selfId;
        this.hostId = msg.hostId;
        this.botsEnabled = Boolean(msg.botsEnabled);
        if (msg.botDifficulty) this.botDifficulty = msg.botDifficulty;
        this.players = msg.players || [];
        if (this.onLobbyJoined) this.onLobbyJoined(msg);
      } else if (msg.type === 'lobby_error') {
        if (this.onLobbyError) this.onLobbyError(msg.message);
      } else if (msg.type === 'player_joined' || msg.type === 'player_left') {
        if (msg.hostId) this.hostId = msg.hostId;
        this.players = msg.players || [];
        if (this.onRosterUpdate) this.onRosterUpdate(this.players, msg);
      } else if (msg.type === 'bots_toggled') {
        this.botsEnabled = Boolean(msg.botsEnabled);
        if (msg.botDifficulty) this.botDifficulty = msg.botDifficulty;
        if (this.onBotsToggled) this.onBotsToggled(this.botsEnabled, this.botDifficulty);
      } else if (msg.type === 'player_state') {
        if (this.onRemoteState) this.onRemoteState(msg);
      } else if (msg.type === 'player_fire') {
        if (this.onRemoteFire) this.onRemoteFire(msg);
      } else if (msg.type === 'target_shattered') {
        if (this.onTargetShattered) this.onTargetShattered(msg.targetId);
      } else if (msg.type === 'rocket_exploded') {
        if (this.onRocketExploded) this.onRocketExploded(msg.pos);
      } else if (msg.type === 'player_damaged') {
        if (this.onPlayerDamaged) this.onPlayerDamaged(msg);
      } else if (msg.type === 'player_eliminated') {
        this.players = msg.players || this.players;
        if (this.onPlayerEliminated) this.onPlayerEliminated(msg);
      } else if (msg.type === 'player_respawned') {
        if (this.onPlayerRespawned) this.onPlayerRespawned(msg);
      }
    });
  }

  _setStatus(status) {
    if (this.onStatusChange) this.onStatusChange(status);
  }

  _send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  isHost() {
    return Boolean(this.roomCode && this.selfId && this.hostId === this.selfId);
  }

  createLobby(name, botsEnabled = false, botDifficulty = 'medium', customCode = '') {
    const payload = { type: 'create_lobby', name, botsEnabled, botDifficulty, code: customCode };
    if (!this._send(payload)) {
      this._pendingAction = payload;
      this.connect();
    }
  }

  joinLobby(code, name) {
    const payload = { type: 'join_lobby', code, name };
    if (!this._send(payload)) {
      this._pendingAction = payload;
      this.connect();
    }
  }

  leaveLobby() {
    this._send({ type: 'leave_lobby' });
    this.roomCode = null;
    this.hostId = null;
    this.players = [];
  }

  setBots(botsEnabled, botDifficulty = 'medium') {
    this._send({ type: 'set_bots', botsEnabled, botDifficulty });
  }

  sendState(nowMs, player) {
    if (!this.roomCode || nowMs - this._lastStateSent < 33) return;
    this._lastStateSent = nowMs;
    this._send({
      type: 'state',
      pos: {
        x: Number(player.pos.x.toFixed(3)),
        y: Number(player.pos.y.toFixed(3)),
        z: Number(player.pos.z.toFixed(3)),
      },
      vel: {
        x: Number(player.vel.x.toFixed(2)),
        y: Number(player.vel.y.toFixed(2)),
        z: Number(player.vel.z.toFixed(2)),
      },
      yaw: Number(player.yaw.toFixed(4)),
      pitch: Number(player.pitch.toFixed(4)),
      isGliding: Boolean(player.isGliding),
    });
  }

  sendFire(start, end, color) {
    if (!this.roomCode) return;
    this._send({
      type: 'fire',
      start: [Number(start.x.toFixed(2)), Number(start.y.toFixed(2)), Number(start.z.toFixed(2))],
      end: [Number(end.x.toFixed(2)), Number(end.y.toFixed(2)), Number(end.z.toFixed(2))],
      color,
    });
  }

  sendHitPlayer(targetId, isHead, weapon = 'carbine', damage = null) {
    if (!this.roomCode) return;
    this._send({ type: 'hit_player', targetId, isHead, weapon, damage });
  }

  sendRocketExplode(pos) {
    if (!this.roomCode) return;
    this._send({
      type: 'rocket_explode',
      pos: [Number(pos.x.toFixed(2)), Number(pos.y.toFixed(2)), Number(pos.z.toFixed(2))],
    });
  }

  sendTargetHit(targetId) {
    if (!this.roomCode) return;
    this._send({ type: 'target_hit', targetId });
  }

  sendHpRegen(hp) {
    if (!this.roomCode) return;
    this._send({ type: 'hp_regen', hp: Math.round(hp) });
  }
}
