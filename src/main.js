import * as THREE from 'three';
import { setupLightingAndRenderer } from './lighting.js';
import { PhysicsWorld } from './physics.js';
import { buildArena } from './arena.js';
import { SoundEffects } from './audio.js';
import { PulseWeapon, isInSpawnSafeZone } from './weapon.js';
import { WEAPONS } from './weaponsCatalog.js';
import { EnemyManager } from './enemies.js';
import { LobbyNetwork } from './network.js';
import { RemotePlayerManager } from './remotePlayers.js';

const canvas = document.getElementById('game-canvas');
const overlay = document.getElementById('overlay');
const playBtn = document.getElementById('play-btn');
const sensSlider = document.getElementById('sens-slider');
const sensDisplay = document.getElementById('sens-display');
const crosshair = document.getElementById('crosshair');
const hitmarker = document.getElementById('hitmarker');
const scoreEl = document.getElementById('score-val');
const streakEl = document.getElementById('streak-val');
const speedEl = document.getElementById('speed-val');
const hpEl = document.getElementById('hp-val');
const hpPill = document.querySelector('.hp-pill');
const damageVignette = document.getElementById('damage-vignette');
const respawnBanner = document.getElementById('respawn-banner');
const unlockBanner = document.getElementById('unlock-banner');
const glidePromptEl = document.getElementById('glide-prompt');
const liveSbRowsEl = document.getElementById('live-sb-rows');
const aiPanelEl = document.getElementById('ai-panel');
const aiListEl = document.getElementById('ai-list');
const aiDiffBadgeEl = document.getElementById('ai-diff-badge');
const bulletPipsEl = document.getElementById('bullet-pips');
const weaponNameEl = document.getElementById('weapon-name');
const tierBadgeEl = document.getElementById('tier-badge');
const nextWeaponHintEl = document.getElementById('next-weapon-hint');
const ammoDisplayEl = document.getElementById('ammo-display');
const healToastEl = document.getElementById('heal-toast');

// Lobby & Multiplayer DOM elements
const playerNameInput = document.getElementById('player-name-input');
const netStatusEl = document.getElementById('net-status');
const lobbySetupEl = document.getElementById('lobby-setup');
const lobbyActiveEl = document.getElementById('lobby-active');
const createLobbyBtn = document.getElementById('create-lobby-btn');
const joinCodeInput = document.getElementById('join-code-input');
const joinLobbyBtn = document.getElementById('join-lobby-btn');
const lobbyCodeDisplay = document.getElementById('lobby-code-display');
const copyCodeBtn = document.getElementById('copy-code-btn');
const leaveLobbyBtn = document.getElementById('leave-lobby-btn');
const lobbyRosterEl = document.getElementById('lobby-roster');
const botsToggle = document.getElementById('bots-toggle');
const botDiffRowEl = document.getElementById('bot-diff-row');
const diffBtns = Array.from(document.querySelectorAll('.diff-btn'));
const lobbyErrorEl = document.getElementById('lobby-error');
const lobbyHudEl = document.getElementById('lobby-hud');
const hudLobbyCodeEl = document.getElementById('hud-lobby-code');
const hudPlayerCountEl = document.getElementById('hud-player-count');
const hudBotsBadgeEl = document.getElementById('hud-bots-badge');
const killfeedEl = document.getElementById('killfeed');
const scoreboardEl = document.getElementById('scoreboard');
const sbRowsEl = document.getElementById('sb-rows');

const { scene, camera, composer } = setupLightingAndRenderer(canvas);
scene.add(camera);

const physics = new PhysicsWorld();
const arena = buildArena(scene, physics);
const audio = new SoundEffects();
const weapon = new PulseWeapon(scene, camera, audio, arena);
const enemies = new EnemyManager(scene, physics, arena, audio);
const remotePlayers = new RemotePlayerManager(scene);
const network = new LobbyNetwork();

// Player state (spawn on the Sky-Lobby Platform looking down over the bright arena)
const player = {
  pos: new THREE.Vector3(0, 32.05, 4.5),
  vel: new THREE.Vector3(0, 0, 0),
  radius: 0.42,
  height: 1.85,
  eyeHeight: 1.62,
  grounded: false,
  isGliding: false,
  yaw: 0,
  pitch: -0.32,
  coyoteTimer: 0,
  jumpBufferTimer: 0,
  justLandedSpeed: 0,
  hitJumpPad: null,
};

let sensitivity = 1.0;
let score = 0;
let streak = 0;
let playerHp = 100;
let playerAlive = true;
let timeSinceHurt = 0;
let damageFlashTimer = 0;
let aiToastTimer = 0;
let unlockBannerTimer = 0;
let healToastTimer = 0;
let hitmarkerTimer = 0;
let recoilCrosshairTimer = 0;
let lastSyncedHp = 100;

function healFromOrbit(amount) {
  if (!playerAlive || amount <= 0) return;
  playerHp = Math.min(100, playerHp + amount);
  hpEl.textContent = String(Math.round(playerHp));
  hpPill.classList.toggle('low', playerHp <= 35);
  healToastEl.textContent = `+${amount}`;
  healToastEl.classList.remove('hidden');
  healToastTimer = 1.1;
  network.sendHpRegen(Math.round(playerHp));
}

function triggerGunUpgrade(reasonPrefix) {
  const res = weapon.advanceTier();
  unlockBanner.textContent = res.upgraded
    ? `${reasonPrefix} → TIER ${res.tier}/10: ${res.def.name}`
    : `MAX TIER 10/10 DOMINANCE: ${res.def.name}`;
  unlockBanner.classList.remove('hidden');
  unlockBannerTimer = 3.2;
  renderScoreboards();
}

function addKillfeedMessage(text) {
  const item = document.createElement('div');
  item.className = 'kf-item';
  item.textContent = text;
  killfeedEl.prepend(item);
  while (killfeedEl.children.length > 4) {
    killfeedEl.lastChild.remove();
  }
  setTimeout(() => item.remove(), 4200);
}

function applyBotDifficulty(level) {
  enemies.setDifficulty(level);
  aiDiffBadgeEl.textContent = level.toUpperCase();
  for (const btn of diffBtns) {
    btn.classList.toggle('active', btn.dataset.diff === level);
  }
}

function applyBotsEnabled(enabled) {
  enemies.setEnabled(enabled);
  botsToggle.checked = enabled;
  botDiffRowEl.classList.toggle('disabled', !enabled || (Boolean(network.roomCode) && !network.isHost()));
  aiPanelEl.classList.toggle('hidden', !enabled);
  hudBotsBadgeEl.textContent = enabled ? `BOTS ${enemies.difficulty.toUpperCase()}` : 'BOTS OFF';
  renderScoreboards();
  updatePlayButtonLabel();
}

function updatePlayButtonLabel() {
  if (network.roomCode) {
    playBtn.textContent = `ENTER ARENA (LOBBY ${network.roomCode})`;
  } else {
    playBtn.textContent = botsToggle.checked
      ? `PLAY SOLO (${enemies.difficulty.toUpperCase()} BOTS)`
      : 'PLAY SOLO (NO BOTS)';
  }
}

function renderScoreboards() {
  if (network.roomCode) {
    const sorted = [...network.players].sort((a, b) => b.kills - a.kills);
    sbRowsEl.innerHTML = sorted
      .map(
        (p) =>
          `<div class="sb-row"><span>${p.name}${p.id === network.selfId ? ' (You)' : ''}</span><span>T${p.id === network.selfId ? weapon.tier : p.tier || 1} • ${p.kills}K/${p.deaths}D</span></div>`
      )
      .join('');
    liveSbRowsEl.innerHTML = sorted
      .slice(0, 5)
      .map(
        (p) =>
          `<div class="lsb-row${p.id === network.selfId ? ' self' : ''}"><span>${p.name}</span><span class="lsb-stat">T${p.id === network.selfId ? weapon.tier : p.tier || 1} · ${p.kills}K</span></div>`
      )
      .join('');
  } else {
    const myName = (playerNameInput.value || 'Player').trim();
    const rows = [
      { name: myName, stat: `T${weapon.tier}/10 · ${score} PTS`, sortVal: score, isSelf: true },
      ...(enemies.enabled
        ? enemies.bots.map((b) => ({
            name: b.name,
            stat: `${b.kills}K ${b.deaths}D`,
            sortVal: b.kills * 5 - b.deaths,
            isSelf: false,
          }))
        : []),
    ];
    sbRowsEl.innerHTML = rows
      .map((r) => `<div class="sb-row"><span>${r.name}</span><span>${r.stat}</span></div>`)
      .join('');
    liveSbRowsEl.innerHTML = rows
      .map(
        (r) =>
          `<div class="lsb-row${r.isSelf ? ' self' : ''}"><span>${r.name}</span><span class="lsb-stat">${r.stat}</span></div>`
      )
      .join('');
  }
}

function renderLobbyUi() {
  const inRoom = Boolean(network.roomCode);
  lobbySetupEl.classList.toggle('hidden', inRoom);
  lobbyActiveEl.classList.toggle('hidden', !inRoom);
  lobbyHudEl.classList.toggle('hidden', !inRoom);

  if (inRoom) {
    lobbyCodeDisplay.textContent = network.roomCode;
    hudLobbyCodeEl.textContent = network.roomCode;
    const count = network.players.length;
    hudPlayerCountEl.textContent = `${count} ${count === 1 ? 'Player' : 'Players'}`;
    botsToggle.disabled = !network.isHost();

    lobbyRosterEl.innerHTML = network.players
      .map(
        (p) =>
          `<span class="roster-chip">${p.name}${p.isHost ? ' (Host)' : ''}${p.id === network.selfId ? ' • You' : ''}</span>`
      )
      .join('');
  } else {
    botsToggle.disabled = false;
  }
  renderScoreboards();
  updatePlayButtonLabel();
}

// Connect WebSocket lobby on startup
network.onStatusChange = (status) => {
  netStatusEl.className = `net-pill ${status === 'online' ? 'online' : status === 'offline' ? 'offline' : ''}`;
  netStatusEl.textContent = status === 'online' ? 'Lobby Ready' : status === 'offline' ? 'Offline' : 'Connecting...';
};

network.onLobbyJoined = (msg) => {
  lobbyErrorEl.textContent = '';
  if (msg.spawn) {
    player.pos.set(msg.spawn.x, msg.spawn.y, msg.spawn.z);
    player.vel.set(0, 0, 0);
    player.yaw = msg.spawn.yaw || 0;
    smoothPosY = player.pos.y;
  }
  playerHp = 100;
  playerAlive = true;
  hpEl.textContent = '100';
  hpPill.classList.remove('low');
  remotePlayers.syncRoster(msg.players, msg.selfId);
  if (msg.botDifficulty) applyBotDifficulty(msg.botDifficulty);
  applyBotsEnabled(Boolean(msg.botsEnabled));
  renderLobbyUi();
};

network.onLobbyError = (message) => {
  lobbyErrorEl.textContent = message;
};

network.onRosterUpdate = (players, msg) => {
  remotePlayers.syncRoster(players, network.selfId);
  renderLobbyUi();
  if (msg.type === 'player_joined' && msg.player) {
    addKillfeedMessage(`${msg.player.name} joined the lobby`);
  }
};

network.onBotsToggled = (enabled, difficulty) => {
  if (difficulty) applyBotDifficulty(difficulty);
  applyBotsEnabled(enabled);
  addKillfeedMessage(enabled ? `Host enabled ${enemies.difficulty.toUpperCase()} Bots` : 'Host disabled Bots (PvP only)');
};

network.onRemoteState = (msg) => {
  remotePlayers.applyState(msg);
};

network.onRemoteFire = (msg) => {
  remotePlayers.spawnRemoteTracer(msg.start, msg.end, msg.color);
};

network.onTargetShattered = (targetId) => {
  weapon.shatterTargetById(targetId);
};

network.onRocketExploded = (posArr) => {
  if (Array.isArray(posArr) && posArr.length === 3) {
    weapon.spawnExplosionVisual(new THREE.Vector3(...posArr));
  }
};

network.onPlayerDamaged = (msg) => {
  if (msg.victimId === network.selfId) {
    playerHp = msg.hp;
    timeSinceHurt = 0;
    damageFlashTimer = 0.22;
    damageVignette.classList.add('active');
    audio.playPlayerHurt();
    hpEl.textContent = String(Math.round(playerHp));
    hpPill.classList.toggle('low', playerHp <= 35);
  } else {
    remotePlayers.applyDamageVisual(msg.victimId, msg.hp);
  }
};

network.onPlayerEliminated = (msg) => {
  addKillfeedMessage(`${msg.killerName} eliminated ${msg.victimName}${msg.isHead ? ' (CRIT)' : ''}`);
  if (msg.killerId === network.selfId) {
    score += 5;
    streak += 1;
    scoreEl.textContent = String(score);
    streakEl.textContent = String(streak);
    audio.playEnemyEliminated();
    triggerGunUpgrade('KILL');
  }
  if (msg.victimId === network.selfId) {
    playerHp = 0;
    playerAlive = false;
    streak = 0;
    weapon.resetTier();
    streakEl.textContent = '0';
    hpEl.textContent = '0';
    hpPill.classList.add('low');
    respawnBanner.textContent = `ELIMINATED BY ${msg.killerName.toUpperCase()} — RESET TO TIER 1`;
    respawnBanner.classList.remove('hidden');
  } else {
    remotePlayers.applyElimination(msg.victimId);
  }
  renderLobbyUi();
};

network.onPlayerRespawned = (msg) => {
  if (msg.id === network.selfId) {
    playerHp = msg.hp ?? 100;
    playerAlive = true;
    player.isGliding = false;
    respawnBanner.classList.add('hidden');
    if (msg.spawn) {
      player.pos.set(msg.spawn.x, msg.spawn.y, msg.spawn.z);
      player.vel.set(0, 0, 0);
      player.yaw = msg.spawn.yaw || 0;
      player.pitch = -0.32;
      smoothPosY = player.pos.y;
    }
    hpEl.textContent = String(playerHp);
    hpPill.classList.remove('low');
  } else {
    remotePlayers.applyRespawn(msg.id, msg.spawn, msg.hp);
  }
};

createLobbyBtn.addEventListener('click', () => {
  lobbyErrorEl.textContent = '';
  const name = playerNameInput.value.trim() || 'Player';
  network.createLobby(name, botsToggle.checked, enemies.difficulty);
});

joinLobbyBtn.addEventListener('click', () => {
  lobbyErrorEl.textContent = '';
  const code = joinCodeInput.value.trim().toUpperCase();
  if (!code) {
    lobbyErrorEl.textContent = 'Enter a lobby code to join.';
    return;
  }
  const name = playerNameInput.value.trim() || 'Player';
  network.joinLobby(code, name);
});

copyCodeBtn.addEventListener('click', () => {
  if (!network.roomCode) return;
  navigator.clipboard?.writeText(network.roomCode).catch(() => {});
  copyCodeBtn.textContent = 'COPIED!';
  setTimeout(() => {
    copyCodeBtn.textContent = 'COPY';
  }, 1500);
});

leaveLobbyBtn.addEventListener('click', () => {
  network.leaveLobby();
  remotePlayers.clearAll();
  renderLobbyUi();
});

botsToggle.addEventListener('change', () => {
  if (network.roomCode) {
    if (network.isHost()) {
      network.setBots(botsToggle.checked, enemies.difficulty);
    }
  } else {
    applyBotsEnabled(botsToggle.checked);
  }
});

for (const btn of diffBtns) {
  btn.addEventListener('click', () => {
    const level = btn.dataset.diff;
    applyBotDifficulty(level);
    if (network.roomCode && network.isHost()) {
      network.setBots(botsToggle.checked, level);
    } else {
      applyBotsEnabled(botsToggle.checked);
    }
  });
}

// Pre-fill lobby code if ?lobby=XXXX in URL
const urlLobby = new URLSearchParams(window.location.search).get('lobby');
if (urlLobby) {
  joinCodeInput.value = urlLobby.toUpperCase();
}

network.connect();
applyBotDifficulty('medium');
applyBotsEnabled(false);
renderLobbyUi();

function renderAiHud() {
  if (!enemies.enabled) return;
  aiListEl.innerHTML = enemies.bots
    .map(
      (b) =>
        `<div class="ai-row"><span class="ai-name">${b.name}</span><span class="ai-lesson">${b.alive ? `${Math.round(b.hp)} HP` : 'RESPAWN'}</span></div>`
    )
    .join('');
}
renderAiHud();

enemies.onBotEliminatedCallback = (bot) => {
  score += 3;
  streak += 1;
  scoreEl.textContent = String(score);
  streakEl.textContent = String(streak);
  triggerGunUpgrade(`${bot.name} ELIMINATED`);
  renderAiHud();
};

enemies.onPlayerHitCallback = (damage, attackerBot) => {
  if (isInSpawnSafeZone(player.pos)) return;
  playerHp = Math.max(0, playerHp - damage);
  timeSinceHurt = 0;
  damageFlashTimer = 0.22;
  damageVignette.classList.add('active');
  audio.playPlayerHurt();

  if (playerHp <= 0) {
    attackerBot.kills += 1;
    playerHp = 100;
    streak = 0;
    weapon.resetTier();
    streakEl.textContent = '0';
    player.isGliding = false;
    player.pos.set(0, 32.05, 4.5);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = -0.32;
    smoothPosY = player.pos.y;
    respawnBanner.textContent = `ELIMINATED BY ${attackerBot.name} — RESET TO TIER 1`;
    respawnBanner.classList.remove('hidden');
    setTimeout(() => respawnBanner.classList.add('hidden'), 2200);
    renderScoreboards();
  }
  hpEl.textContent = String(Math.round(playerHp));
  hpPill.classList.toggle('low', playerHp <= 35);
};

const keys = new Set();
let isMouseDown = false;
let isAdsDown = false;
let isShiftDown = false;
let isPlaying = false;
let isPointerLocked = false;
let pointerLockSkipEvents = 0;
let lastMousePos = null;

function setPlaying(active) {
  isPlaying = active;
  overlay.classList.toggle('hidden', active);
  lastMousePos = null;
  if (!active) {
    keys.clear();
    isMouseDown = false;
    isAdsDown = false;
    isShiftDown = false;
  }
}

function tryRequestPointerLock() {
  try {
    const res = canvas.requestPointerLock?.();
    if (res && typeof res.catch === 'function') {
      res.catch(() => {
        // Fallback drag-look / key-look stays active when pointer lock is unavailable
      });
    }
  } catch {
    // Fallback mode stays active
  }
}

// Start / resume play
playBtn.addEventListener('click', () => {
  audio.ensureContext();
  setPlaying(true);
  tryRequestPointerLock();
});

canvas.addEventListener('click', () => {
  if (isPlaying && !isPointerLocked) {
    tryRequestPointerLock();
  }
});

document.addEventListener('pointerlockchange', () => {
  isPointerLocked = document.pointerLockElement === canvas;
  lastMousePos = null;
  if (isPointerLocked) {
    // Ignore initial cursor-warp movement spike emitted when pointer lock engages
    pointerLockSkipEvents = 2;
  } else if (isPlaying) {
    setPlaying(false);
  }
});

document.addEventListener('pointerlockerror', () => {
  // Ignore pointer lock rejection in restricted frames; fallback controls remain active
});

window.addEventListener('mouseleave', () => {
  lastMousePos = null;
});

window.addEventListener('mouseenter', () => {
  lastMousePos = null;
});

sensSlider.addEventListener('input', () => {
  sensitivity = parseFloat(sensSlider.value);
  sensDisplay.textContent = `${sensitivity.toFixed(1)}x`;
});

document.addEventListener('mousemove', (e) => {
  if (!isPlaying) return;
  isShiftDown = Boolean(e.shiftKey || keys.has('ShiftLeft') || keys.has('ShiftRight'));

  let dx = 0;
  let dy = 0;
  if (isPointerLocked) {
    if (pointerLockSkipEvents > 0) {
      pointerLockSkipEvents -= 1;
      return;
    }
    dx = e.movementX;
    dy = e.movementY;
  } else {
    if (lastMousePos) {
      dx = e.clientX - lastMousePos.x;
      dy = e.clientY - lastMousePos.y;
    }
    lastMousePos = { x: e.clientX, y: e.clientY };
  }

  // Drop OS/browser cursor-warp spikes so camera never snaps unexpectedly
  if (Math.abs(dx) > 220 || Math.abs(dy) > 220) return;
  dx = THREE.MathUtils.clamp(dx, -95, 95);
  dy = THREE.MathUtils.clamp(dy, -95, 95);
  if (dx === 0 && dy === 0) return;

  const sensScale = 0.0021 * sensitivity * (isAdsDown ? 0.65 : 1.0);
  player.yaw -= dx * sensScale;
  player.pitch -= dy * sensScale;
  const maxPitch = Math.PI / 2 - 0.08;
  player.pitch = Math.max(-maxPitch, Math.min(maxPitch, player.pitch));

  weapon.addLookDelta(dx, dy);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && isPlaying) {
    e.preventDefault();
    scoreboardEl.classList.remove('hidden');
    return;
  }
  if (e.code === 'Escape' && isPlaying && !isPointerLocked) {
    setPlaying(false);
    return;
  }
  if (e.code === 'Space' && isPlaying) {
    e.preventDefault();
    if (!e.repeat) {
      if (!player.grounded && player.coyoteTimer <= 0 && player.pos.y > 2.2) {
        player.isGliding = !player.isGliding;
        if (player.isGliding) {
          audio.playGlideDeploy();
        }
      } else {
        player.jumpBufferTimer = 0.14;
      }
    }
  }
  if (e.code === 'KeyR' && isPlaying && !e.repeat) {
    weapon.startReload();
  }
  keys.add(e.code);
  isShiftDown = Boolean(e.shiftKey || keys.has('ShiftLeft') || keys.has('ShiftRight'));
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Tab') {
    scoreboardEl.classList.add('hidden');
    return;
  }
  keys.delete(e.code);
  isShiftDown = Boolean(e.shiftKey || keys.has('ShiftLeft') || keys.has('ShiftRight'));
});

let fireBuffered = false;

window.addEventListener('blur', () => {
  keys.clear();
  isMouseDown = false;
  fireBuffered = false;
  isAdsDown = false;
  isShiftDown = false;
  weapon.releaseTrigger();
});

window.addEventListener('mousedown', (e) => {
  if (!isPlaying) return;
  if (e.button === 0) {
    isMouseDown = true;
    fireBuffered = true;
  }
  if (e.button === 2) isAdsDown = true;
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    isMouseDown = false;
    if (!fireBuffered) weapon.releaseTrigger();
  }
  if (e.button === 2) isAdsDown = false;
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

const WALK_SPEED = 6.2;
const SPRINT_SPEED = 10.0;
const MAX_BHOP_SPEED = 13.2;
const JUMP_VELOCITY = 8.3;
const RISE_GRAVITY = 20.5;
const FALL_GRAVITY = 25.5;
const AIR_BASE_ACCEL = 14.0;
const AIR_STRAFE_ACCEL = 34.0;
const AIR_WISH_CAP = 1.65;
const BHOP_GRACE_WINDOW = 0.09;

const forwardVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const wishDir = new THREE.Vector3();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

let lastTime = performance.now();
let elapsed = 0;
let chargeGlow = 1.0;
let cameraLandOffset = 0;
let cameraLandVel = 0;
let cameraRoll = 0;
let headBobPhase = 0;
let smoothPosY = player.pos.y;
let jumpPadAirborne = false;
let groundedTime = 0;

function updatePlayer(dt) {
  // Compute horizontal forward & right vectors from yaw
  forwardVec.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  rightVec.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  let moveF = 0;
  let moveR = 0;
  if (isPlaying) {
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveF += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveF -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveR += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveR -= 1;
  }

  wishDir.set(0, 0, 0);
  wishDir.addScaledVector(forwardVec, moveF);
  wishDir.addScaledVector(rightVec, moveR);
  if (wishDir.lengthSq() > 0) wishDir.normalize();

  const wantsSprint = isShiftDown || keys.has('ShiftLeft') || keys.has('ShiftRight');
  const isSprinting =
    isPlaying &&
    wantsSprint &&
    wishDir.lengthSq() > 0 &&
    moveF >= 0 &&
    !isAdsDown;
  const targetMaxSpeed = isSprinting ? SPRINT_SPEED : isAdsDown ? WALK_SPEED * 0.68 : WALK_SPEED;

  // Coyote time & jump buffering evaluated BEFORE ground friction so timed bhops keep momentum
  if (player.grounded) {
    player.coyoteTimer = 0.11;
    player.isGliding = false;
    jumpPadAirborne = false;
    groundedTime += dt;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
    groundedTime = 0;
  }

  let jumpedThisTick = false;
  if (player.jumpBufferTimer > 0) {
    player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
    if (player.coyoteTimer > 0) {
      player.vel.y = JUMP_VELOCITY;
      player.grounded = false;
      player.isGliding = false;
      player.coyoteTimer = 0;
      player.jumpBufferTimer = 0;
      groundedTime = 0;
      jumpPadAirborne = false;
      jumpedThisTick = true;
      audio.playJump();
    }
  }

  if (player.isGliding && !player.grounded) {
    // Quick Elytra-style glide: fast horizontal sweep & brisk dive down into the arena
    const diveFactor = THREE.MathUtils.clamp(-player.pitch / 1.0, -0.3, 1.0);
    const brakeScale = moveF < 0 ? 0.68 : 1.0;
    const targetHoriz = (17.5 + Math.max(0, diveFactor) * 13.0) * brakeScale;
    const targetVy = -6.2 - Math.max(0, diveFactor) * 16.5;

    const glideDir = new THREE.Vector3();
    glideDir.addScaledVector(forwardVec, 1.0);
    glideDir.addScaledVector(rightVec, moveR * 0.48);
    if (glideDir.lengthSq() > 0) glideDir.normalize();

    const glideBlend = 1 - Math.exp(-6.5 * dt);
    player.vel.x = THREE.MathUtils.lerp(player.vel.x, glideDir.x * targetHoriz, glideBlend);
    player.vel.z = THREE.MathUtils.lerp(player.vel.z, glideDir.z * targetHoriz, glideBlend);
    player.vel.y = THREE.MathUtils.lerp(player.vel.y, targetVy, 1 - Math.exp(-7.5 * dt));
  } else {
    // Natural ground movement + skill-based air-strafe bhop with anti-glitch speed cap
    if (player.grounded && !jumpedThisTick) {
      const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
      // Preserve bhop momentum during the brief 90ms landing grace window; otherwise smoothly settle to target speed
      if (groundedTime > BHOP_GRACE_WINDOW || horizSpeed <= targetMaxSpeed) {
        const targetVx = wishDir.x * targetMaxSpeed;
        const targetVz = wishDir.z * targetMaxSpeed;
        const rate = wishDir.lengthSq() > 0 ? (horizSpeed > targetMaxSpeed + 0.5 ? 5.5 : 10.5) : 8.5;
        const blend = 1 - Math.exp(-rate * dt);
        player.vel.x = THREE.MathUtils.lerp(player.vel.x, targetVx, blend);
        player.vel.z = THREE.MathUtils.lerp(player.vel.z, targetVz, blend);
      }
    } else if (wishDir.lengthSq() > 0) {
      const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
      const currentProj = player.vel.x * wishDir.x + player.vel.z * wishDir.z;

      // 1. Natural air adjustment when below walk speed (e.g. jumping onto a nearby block from standstill)
      if (horizSpeed < WALK_SPEED) {
        const addBase = WALK_SPEED - currentProj;
        if (addBase > 0) {
          const accelBase = Math.min(addBase, AIR_BASE_ACCEL * dt);
          player.vel.x += wishDir.x * accelBase;
          player.vel.z += wishDir.z * accelBase;
        }
      }

      // 2. Source-style air-strafe acceleration (orthogonal wish cap + diminishing returns up to MAX_BHOP_SPEED)
      const updatedProj = player.vel.x * wishDir.x + player.vel.z * wishDir.z;
      const addStrafe = AIR_WISH_CAP - updatedProj;
      if (addStrafe > 0) {
        const overRatio = Math.max(0, (horizSpeed - SPRINT_SPEED) / (MAX_BHOP_SPEED - SPRINT_SPEED));
        const gainScale = Math.max(0.12, 1.0 - overRatio * 0.85);
        const accelStrafe = Math.min(addStrafe, AIR_STRAFE_ACCEL * gainScale * dt);
        player.vel.x += wishDir.x * accelStrafe;
        player.vel.z += wishDir.z * accelStrafe;
      }

      // Hard anti-glitch speed ceiling
      const newHorizSpeed = Math.hypot(player.vel.x, player.vel.z);
      if (newHorizSpeed > MAX_BHOP_SPEED) {
        const scale = MAX_BHOP_SPEED / newHorizSpeed;
        player.vel.x *= scale;
        player.vel.z *= scale;
      }
    }

    // Natural asymmetric gravity + gentle variable jump height on early Space release
    const spaceHeld = keys.has('Space');
    let gravity = player.vel.y > 0 ? RISE_GRAVITY : FALL_GRAVITY;
    if (player.vel.y > 1.8 && !spaceHeld && !jumpPadAirborne) {
      gravity = RISE_GRAVITY * 1.65;
    }
    player.vel.y -= gravity * dt;
  }

  // Physics collision step
  player.justLandedSpeed = 0;
  player.hitJumpPad = null;
  physics.stepCharacter(player, dt);

  if (player.grounded) {
    player.isGliding = false;
  }

  if (player.justLandedSpeed > 0) {
    audio.playLand(player.justLandedSpeed);
    weapon.triggerLandDip(player.justLandedSpeed);
    // Damped spring impulse on landing for natural physical weight
    cameraLandVel -= Math.min(2.4, player.justLandedSpeed * 0.21);
  }

  if (player.hitJumpPad) {
    player.isGliding = false;
    jumpPadAirborne = true;
    audio.playJumpPad();
    arena.triggerJumpPadVisual(player.hitJumpPad);
  }

  // Spring-damper for landing crouch absorption
  const springK = 190;
  const springDamp = 22;
  cameraLandVel += (-springK * cameraLandOffset - springDamp * cameraLandVel) * dt;
  cameraLandOffset += cameraLandVel * dt;
  cameraLandOffset = THREE.MathUtils.clamp(cameraLandOffset, -0.22, 0.06);

  // Smooth step/ramp vertical tracking
  const eyeFollowRate = player.grounded ? 26.0 : 45.0;
  smoothPosY = THREE.MathUtils.lerp(smoothPosY, player.pos.y, 1 - Math.exp(-eyeFollowRate * dt));

  // Organic walk/sprint headbob
  const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
  const groundedMoveFactor = player.grounded ? Math.min(1.2, horizSpeed / WALK_SPEED) : 0;
  if (groundedMoveFactor > 0.05) {
    headBobPhase += dt * (isSprinting ? 13.5 : 9.8);
  }
  const bobAmp = (isAdsDown ? 0.005 : 0.017) * groundedMoveFactor;
  const headBobY = Math.abs(Math.sin(headBobPhase)) * bobAmp;

  // Subtle strafe camera tilt (stronger aerodynamic bank when gliding)
  const targetRoll = isPlaying ? -moveR * (player.isGliding ? 0.065 : 0.011) : 0;
  cameraRoll = THREE.MathUtils.lerp(cameraRoll, targetRoll, 1 - Math.exp(-10 * dt));

  // Update camera FOV (wider dynamic FOV while gliding; sniper zoom when ADS)
  const speedFovBoost = player.isGliding
    ? 8.5
    : horizSpeed > 7.2
      ? Math.min(5.5, (horizSpeed - 7.2) * 1.1)
      : 0;
  const targetFov = isAdsDown ? (weapon.def.adsFov || 56) : 75 + speedFovBoost;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-11 * dt));
    camera.updateProjectionMatrix();
  }

  const inSafeZone = isInSpawnSafeZone(player.pos);

  // Safe Zone / Glider HUD prompt
  if (isPlaying && inSafeZone) {
    glidePromptEl.classList.remove('hidden', 'active');
    glidePromptEl.classList.add('safe');
    glidePromptEl.textContent = 'SPAWN ISLAND SAFE ZONE — JUMP OFF TO FIGHT';
  } else if (isPlaying && !player.grounded && player.pos.y > 4.0) {
    glidePromptEl.classList.remove('hidden', 'safe');
    glidePromptEl.classList.toggle('active', player.isGliding);
    glidePromptEl.textContent = player.isGliding
      ? 'GLIDING — LOOK DOWN TO DIVE FAST • SPACE TO FOLD'
      : 'PRESS SPACE TO GLIDE';
  } else {
    glidePromptEl.classList.add('hidden');
    glidePromptEl.classList.remove('safe');
  }

  const handleWeaponHit = (res) => {
    if (res?.healAmount > 0) {
      healFromOrbit(res.healAmount);
      score += 1;
      streak += 1;
      scoreEl.textContent = String(score);
      streakEl.textContent = String(streak);
      renderScoreboards();
    }
    hitmarkerTimer = 0.14;
    hitmarker.classList.add('active');
  };

  // Weapon firing (blocked inside Spawn Island Safe Zone)
  if (isPlaying && playerAlive && (isMouseDown || fireBuffered)) {
    const fired = weapon.tryFire(
      handleWeaponHit,
      enemies,
      player,
      remotePlayers,
      network,
      isAdsDown
    );
    if (fired) {
      recoilCrosshairTimer = 0.09;
    }
    if (fireBuffered) {
      fireBuffered = false;
      if (!isMouseDown) weapon.releaseTrigger();
    }
  } else {
    fireBuffered = false;
  }

  // Player health regeneration out of combat
  timeSinceHurt += dt;
  if (playerAlive && playerHp < 100 && timeSinceHurt > 3.5) {
    playerHp = Math.min(100, playerHp + 12 * dt);
    hpEl.textContent = String(Math.round(playerHp));
    hpPill.classList.toggle('low', playerHp <= 35);
    if (Math.round(playerHp) !== lastSyncedHp) {
      lastSyncedHp = Math.round(playerHp);
      network.sendHpRegen(lastSyncedHp);
    }
  }
  if (damageFlashTimer > 0) {
    damageFlashTimer -= dt;
    if (damageFlashTimer <= 0) damageVignette.classList.remove('active');
  }
  if (unlockBannerTimer > 0) {
    unlockBannerTimer -= dt;
    if (unlockBannerTimer <= 0) unlockBanner.classList.add('hidden');
  }
  if (healToastTimer > 0) {
    healToastTimer -= dt;
    if (healToastTimer <= 0) healToastEl.classList.add('hidden');
  }

  weapon.update(dt, {
    horizSpeed,
    velY: player.vel.y,
    grounded: player.grounded,
    isAds: isAdsDown,
    isSprinting,
    player,
    enemies,
    remotePlayers,
    network,
    onTargetHit: handleWeaponHit,
  });

  // Apply first-person camera position & orientation with clean additive recoil offset
  const maxCamPitch = Math.PI / 2 - 0.06;
  const finalPitch = THREE.MathUtils.clamp(player.pitch + weapon.cameraRecoilPitch, -maxCamPitch, maxCamPitch);
  const finalYaw = player.yaw + weapon.cameraRecoilYaw;
  camera.position.set(
    player.pos.x,
    smoothPosY + player.eyeHeight + cameraLandOffset + headBobY,
    player.pos.z
  );
  euler.set(finalPitch, finalYaw, cameraRoll, 'YXZ');
  camera.quaternion.setFromEuler(euler);

  // HUD updates (Gun Game tier + individual bullet pips)
  speedEl.textContent = `${horizSpeed.toFixed(1)} m/s`;
  crosshair.classList.toggle('ads', isAdsDown);

  tierBadgeEl.textContent = `TIER ${weapon.tier}/${WEAPONS.length}`;
  weaponNameEl.textContent = weapon.def.name;
  const nextDef = WEAPONS[weapon.tier];
  nextWeaponHintEl.textContent = nextDef ? `NEXT: ${nextDef.name}` : 'MAX TIER';

  const colorHex = '#' + new THREE.Color(weapon.def.color).getHexString();
  bulletPipsEl.style.setProperty('--pip-color', colorHex);

  if (bulletPipsEl.dataset.tier !== String(weapon.tier)) {
    bulletPipsEl.dataset.tier = String(weapon.tier);
    bulletPipsEl.className = `bullet-pips${weapon.maxAmmo > 28 ? ' micro' : weapon.maxAmmo > 12 ? ' compact' : ''}`;
    bulletPipsEl.innerHTML = Array.from({ length: weapon.maxAmmo }, () => '<span class="bullet-pip"></span>').join('');
  }

  const pips = bulletPipsEl.children;
  if (weapon.reloading) {
    const progress = 1 - weapon.reloadTimer / weapon.reloadDuration;
    const filledCount = Math.floor(progress * weapon.maxAmmo);
    ammoDisplayEl.textContent = 'RELOAD';
    ammoDisplayEl.className = 'ammo-display reloading';
    ammoDisplayEl.style.color = '';
    for (let i = 0; i < pips.length; i++) {
      pips[i].className = `bullet-pip${i < filledCount ? ' reloading-pip' : ''}`;
    }
  } else {
    ammoDisplayEl.innerHTML = `${weapon.ammo}<span>/${weapon.maxAmmo}</span>`;
    ammoDisplayEl.className = 'ammo-display';
    ammoDisplayEl.style.color = colorHex;
    for (let i = 0; i < pips.length; i++) {
      pips[i].className = `bullet-pip${i < weapon.ammo ? ' filled' : ''}`;
    }
  }

  if (hitmarkerTimer > 0) {
    hitmarkerTimer -= dt;
    if (hitmarkerTimer <= 0) hitmarker.classList.remove('active');
  }
  if (recoilCrosshairTimer > 0) {
    recoilCrosshairTimer -= dt;
    crosshair.classList.add('recoil');
  } else {
    crosshair.classList.remove('recoil');
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += dt;

  if (playerAlive) {
    updatePlayer(dt);
  }
  network.sendState(now, player);
  remotePlayers.update(dt, camera);
  enemies.update(dt, player, camera, isPlaying && playerAlive);
  if (enemies.enabled && Math.floor(elapsed * 4) !== Math.floor((elapsed - dt) * 4)) {
    renderAiHud();
  }
  arena.updateArena(dt, elapsed);
  composer.render();
}

// Initial camera placement for bright preview behind overlay
camera.position.set(player.pos.x, player.pos.y + player.eyeHeight, player.pos.z);
euler.set(player.pitch, player.yaw, 0, 'YXZ');
camera.quaternion.setFromEuler(euler);

requestAnimationFrame(animate);
