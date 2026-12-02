import * as THREE from 'three';
import { createHumanCharacter, animateHumanCharacter } from './characterModel.js';

const BOT_NAMES = ['ALPHA', 'VECTOR', 'NOVA'];
const BOT_COLORS = [0xff3b30, 0xf97316, 0xe11d48];
const BOT_SPAWNS = [
  new THREE.Vector3(0, 0.05, -34),
  new THREE.Vector3(32, 0.05, -8),
  new THREE.Vector3(-32, 0.05, -20),
];

export const DIFFICULTY_PRESETS = {
  easy: {
    label: 'EASY',
    speed: 4.8,
    evasiveStrafe: 0.16,
    jumpDodge: 0.08,
    highGroundPref: 0.18,
    flankPref: 0.18,
    coverSeek: 0.16,
    leadSkill: 0.12,
    aimPrecision: 0.115,
    fireCooldown: 1.05,
    damage: 8,
  },
  medium: {
    label: 'MEDIUM',
    speed: 6.0,
    evasiveStrafe: 0.44,
    jumpDodge: 0.28,
    highGroundPref: 0.5,
    flankPref: 0.48,
    coverSeek: 0.46,
    leadSkill: 0.48,
    aimPrecision: 0.062,
    fireCooldown: 0.68,
    damage: 11,
  },
  hard: {
    label: 'HARD',
    speed: 7.3,
    evasiveStrafe: 0.8,
    jumpDodge: 0.56,
    highGroundPref: 0.86,
    flankPref: 0.82,
    coverSeek: 0.78,
    leadSkill: 0.85,
    aimPrecision: 0.032,
    fireCooldown: 0.42,
    damage: 14,
  },
};

export class EnemyManager {
  constructor(scene, physics, arena, audio) {
    this.scene = scene;
    this.physics = physics;
    this.arena = arena;
    this.audio = audio;

    this.bots = [];
    this.hitMeshes = [];
    this.projectiles = [];
    this.particles = [];
    this.enabled = false;
    this.difficulty = 'medium';

    this.raycaster = new THREE.Raycaster();
    this.onPlayerHitCallback = null;
    this.onBotEliminatedCallback = null;

    this._initBots();
    this.setEnabled(false);
  }

  setDifficulty(level) {
    if (!DIFFICULTY_PRESETS[level]) return;
    this.difficulty = level;
    const preset = DIFFICULTY_PRESETS[level];
    for (const bot of this.bots) {
      bot.stats = { ...preset };
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!this.enabled) {
        bot.group.visible = false;
      } else {
        bot.pos.copy(BOT_SPAWNS[i]);
        bot.vel.set(0, 0, 0);
        bot.hp = bot.maxHp;
        bot.alive = true;
        bot.group.visible = true;
        bot.group.position.copy(bot.pos);
      }
    }
    if (!this.enabled) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        this._removeProjectile(i);
      }
    }
  }

  _initBots() {
    for (let i = 0; i < 3; i++) {
      const bot = this._createBot(i, BOT_NAMES[i], BOT_SPAWNS[i]);
      this.bots.push(bot);
    }
  }

  _createBot(index, name, spawnPos) {
    const accentColor = BOT_COLORS[index % BOT_COLORS.length];
    const model = createHumanCharacter(accentColor);
    const group = model.root;
    group.position.copy(spawnPos);

    for (const mesh of model.hitMeshes) {
      mesh.userData.enemyIndex = index;
    }

    const hpBarGroup = new THREE.Group();
    hpBarGroup.position.y = 2.08;
    group.add(hpBarGroup);

    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.11),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    hpBarGroup.add(hpBg);

    const hpFillMat = new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide });
    const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.07), hpFillMat);
    hpFill.position.set(0, 0, 0.01);
    hpBarGroup.add(hpFill);

    this.scene.add(group);
    this.hitMeshes.push(...model.hitMeshes);

    return {
      index,
      name,
      model,
      group,
      hpBarGroup,
      hpFill,
      hpFillMat,
      shellMat: model.suitLightMat,
      coreMat: model.accentMat,
      pos: spawnPos.clone(),
      vel: new THREE.Vector3(),
      radius: 0.45,
      height: 1.85,
      grounded: false,
      justLandedSpeed: 0,
      hitJumpPad: null,
      alive: true,
      hp: 100,
      maxHp: 100,
      kills: 0,
      deaths: 0,
      respawnTimer: 0,
      hitFlashTimer: 0,
      yaw: 0,
      targetNode: null,
      repathTimer: 0,
      stuckTimer: 0,
      fireTimer: 1.0 + index * 0.4,
      strafeDir: index % 2 === 0 ? 1 : -1,
      strafeSwapTimer: 0.8,
      stats: { ...DIFFICULTY_PRESETS[this.difficulty] },
    };
  }

  _hasLineOfSight(fromPos, toPos) {
    const dir = toPos.clone().sub(fromPos);
    const dist = dir.length();
    if (dist < 0.1) return true;
    dir.divideScalar(dist);

    this.raycaster.set(fromPos, dir);
    this.raycaster.far = dist - 0.15;
    const hits = this.raycaster.intersectObjects(this.arena.worldMeshes, false);
    this.raycaster.far = Infinity;
    return hits.length === 0;
  }

  damageBot(botIndex, isHead, hitPos, player, customDamage = null) {
    const bot = this.bots[botIndex];
    if (!bot || !bot.alive) return false;

    const dmg = customDamage !== null ? customDamage : isHead ? 50 : 34;
    bot.hp = Math.max(0, bot.hp - dmg);
    bot.hitFlashTimer = 0.12;
    bot.shellMat.emissive.setHex(0xffffff);
    bot.shellMat.emissiveIntensity = 0.85;

    // Reactive counter-strafe / jump according to selected difficulty
    bot.strafeDir *= -1;
    if (bot.grounded && Math.random() < bot.stats.jumpDodge * 0.8) {
      bot.vel.y = 7.9;
      bot.grounded = false;
    }
    if (bot.hp <= 45 && bot.stats.coverSeek > 0.35) {
      bot.repathTimer = 0;
    }

    for (let i = 0; i < 8; i++) {
      this._spawnParticle(
        hitPos,
        new THREE.Vector3(
          (Math.random() - 0.5) * 7,
          Math.random() * 5 + 1,
          (Math.random() - 0.5) * 7
        ),
        isHead ? 0xfacc15 : 0xff3b30,
        0.07,
        0.32
      );
    }

    if (bot.hp <= 0) {
      this._eliminateBot(bot);
    }
    return true;
  }

  _eliminateBot(bot) {
    bot.alive = false;
    bot.group.visible = false;
    bot.respawnTimer = 3.2;
    bot.deaths += 1;

    const center = bot.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
    for (let i = 0; i < 22; i++) {
      this._spawnParticle(
        center,
        new THREE.Vector3(
          (Math.random() - 0.5) * 13,
          Math.random() * 8 + 2,
          (Math.random() - 0.5) * 13
        ),
        i % 2 === 0 ? 0xff3b30 : 0x38bdf8,
        0.12,
        0.55 + Math.random() * 0.35
      );
    }

    this.audio.playEnemyEliminated();
    if (this.onBotEliminatedCallback) {
      this.onBotEliminatedCallback(bot);
    }
  }

  _chooseTacticalTarget(bot, player) {
    const s = bot.stats;
    const playerEye = new THREE.Vector3(player.pos.x, player.pos.y + 1.4, player.pos.z);
    const playerForward = new THREE.Vector3(
      -Math.sin(player.yaw),
      0,
      -Math.cos(player.yaw)
    ).normalize();

    let bestNode = null;
    let bestScore = -Infinity;
    const needCover = bot.hp < 50 && s.coverSeek > 0.3;

    for (const node of this.arena.tacticalNodes) {
      const nPos = new THREE.Vector3(node.x, node.y + 1.4, node.z);
      const distToPlayer = Math.hypot(node.x - player.pos.x, node.z - player.pos.z);
      const distToBot = Math.hypot(node.x - bot.pos.x, node.z - bot.pos.z);

      if (distToBot < 2.2) continue;

      let score = 0;
      if (distToPlayer >= 11 && distToPlayer <= 28) score += 2.2;
      else if (distToPlayer < 8) score -= 2.5 * (1 + s.flankPref);

      score += node.y * 0.85 * s.highGroundPref;

      const fromPlayer = new THREE.Vector3(
        node.x - player.pos.x,
        0,
        node.z - player.pos.z
      ).normalize();
      const inPlayerCrosshair = fromPlayer.dot(playerForward);
      score += (1 - inPlayerCrosshair) * 2.4 * s.flankPref;

      if (needCover) {
        const exposed = this._hasLineOfSight(nPos, playerEye);
        score += exposed ? -4.0 * s.coverSeek : 5.5 * s.coverSeek;
      }

      score -= distToBot * 0.06;
      score += Math.random() * 0.9;

      if (score > bestScore) {
        bestScore = score;
        bestNode = node;
      }
    }

    return bestNode;
  }

  _respawnBot(bot) {
    let bestSpawn = BOT_SPAWNS[0];
    let bestDist = -Infinity;
    for (const sp of BOT_SPAWNS) {
      const dist = sp.distanceTo(this.lastPlayerPos || new THREE.Vector3());
      if (dist > bestDist) {
        bestDist = dist;
        bestSpawn = sp;
      }
    }

    bot.pos.copy(bestSpawn);
    bot.vel.set(0, 0, 0);
    bot.hp = bot.maxHp;
    bot.alive = true;
    bot.hitFlashTimer = 0;
    bot.shellMat.emissive.setHex(0x000000);
    bot.shellMat.emissiveIntensity = 0;
    bot.group.visible = true;
    bot.group.position.copy(bot.pos);
    bot.targetNode = null;
    bot.repathTimer = 0;
    bot.fireTimer = 0.8;
  }

  _spawnParticle(pos, vel, colorHex, size, life) {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(size, 0),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.particles.push({ mesh, vel, life, maxLife: life });
  }

  _fireEnemyBolt(bot, player) {
    const s = bot.stats;
    const muzzle = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.28, bot.pos.z);
    const playerAim = new THREE.Vector3(player.pos.x, player.pos.y + 1.22, player.pos.z);
    const dist = muzzle.distanceTo(playerAim);
    const boltSpeed = 36.0;
    const flightTime = dist / boltSpeed;

    const predictedTarget = playerAim.clone().addScaledVector(player.vel, flightTime * s.leadSkill);
    const dir = predictedTarget.sub(muzzle).normalize();

    dir.x += (Math.random() - 0.5) * s.aimPrecision;
    dir.y += (Math.random() - 0.5) * s.aimPrecision * 0.7;
    dir.z += (Math.random() - 0.5) * s.aimPrecision;
    dir.normalize();

    const boltGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.7, 6);
    boltGeo.rotateX(Math.PI / 2);
    const boltMat = new THREE.MeshBasicMaterial({
      color: this.difficulty === 'hard' ? 0xff2d55 : 0xff6b35,
    });
    const bolt = new THREE.Mesh(boltGeo, boltMat);
    bolt.position.copy(muzzle);
    bolt.lookAt(muzzle.clone().add(dir));
    this.scene.add(bolt);

    this.projectiles.push({
      mesh: bolt,
      pos: muzzle.clone(),
      vel: dir.multiplyScalar(boltSpeed),
      life: 2.5,
      ownerBot: bot,
      damage: s.damage,
    });

    this.audio.playEnemyShot();
  }

  update(dt, player, camera, isPlaying) {
    if (!this.enabled) return;
    this.lastPlayerPos = player.pos;

    const playerEye = new THREE.Vector3(player.pos.x, player.pos.y + 1.35, player.pos.z);
    const playerLookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();

    const playerInSafeZone =
      Math.abs(player.pos.x) <= 8.8 &&
      Math.abs(player.pos.z) <= 8.8 &&
      player.pos.y >= 30.8;

    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          this._respawnBot(bot);
        }
        continue;
      }

      if (bot.hitFlashTimer > 0) {
        bot.hitFlashTimer -= dt;
        if (bot.hitFlashTimer <= 0) {
          bot.shellMat.emissive.setHex(0x000000);
          bot.shellMat.emissiveIntensity = 0;
        }
      }

      const s = bot.stats;
      const toPlayer = new THREE.Vector3(player.pos.x - bot.pos.x, 0, player.pos.z - bot.pos.z);
      const horizDist = toPlayer.length();
      const dirToPlayer = horizDist > 0.01 ? toPlayer.clone().divideScalar(horizDist) : new THREE.Vector3(0, 0, 1);
      const rightOfPlayerDir = new THREE.Vector3(-dirToPlayer.z, 0, dirToPlayer.x);

      const botEye = new THREE.Vector3(bot.pos.x, bot.pos.y + 1.45, bot.pos.z);
      const hasLOS = isPlaying && this._hasLineOfSight(botEye, playerEye);

      const playerToBot = botEye.clone().sub(playerEye).normalize();
      const playerAimingAtBot = isPlaying && playerLookDir.dot(playerToBot) > 0.965;

      if (playerAimingAtBot && hasLOS && bot.grounded && Math.random() < s.jumpDodge * dt * 2.2) {
        bot.vel.y = 8.1;
        bot.grounded = false;
        bot.strafeDir *= -1;
      }

      bot.repathTimer -= dt;
      if (bot.repathTimer <= 0 || !bot.targetNode) {
        bot.targetNode = this._chooseTacticalTarget(bot, player);
        bot.repathTimer = 1.6 + Math.random() * 1.0;
      }

      bot.strafeSwapTimer -= dt;
      if (bot.strafeSwapTimer <= 0) {
        bot.strafeDir *= -1;
        bot.strafeSwapTimer = THREE.MathUtils.lerp(1.4, 0.45, s.evasiveStrafe) + Math.random() * 0.35;
      }

      const wishMove = new THREE.Vector3();
      if (bot.targetNode) {
        const toNode = new THREE.Vector3(
          bot.targetNode.x - bot.pos.x,
          0,
          bot.targetNode.z - bot.pos.z
        );
        const nodeDist = toNode.length();
        if (nodeDist > 1.5) {
          wishMove.add(toNode.divideScalar(nodeDist));
        } else if (hasLOS) {
          wishMove.addScaledVector(rightOfPlayerDir, bot.strafeDir);
        }
      } else {
        wishMove.copy(dirToPlayer);
      }

      if (hasLOS && horizDist < 34) {
        const strafeWeight = 0.25 + s.evasiveStrafe * 1.25;
        wishMove.addScaledVector(rightOfPlayerDir, bot.strafeDir * strafeWeight);
      }

      if (wishMove.lengthSq() > 0.001) wishMove.normalize();

      const botSpeed = s.speed;
      const targetVx = isPlaying ? wishMove.x * botSpeed : 0;
      const targetVz = isPlaying ? wishMove.z * botSpeed : 0;

      const accelBlend = 1 - Math.exp((bot.grounded ? -10 : -4) * dt);
      bot.vel.x = THREE.MathUtils.lerp(bot.vel.x, targetVx, accelBlend);
      bot.vel.z = THREE.MathUtils.lerp(bot.vel.z, targetVz, accelBlend);

      const actualSpeed = Math.hypot(bot.vel.x, bot.vel.z);
      if (isPlaying && wishMove.lengthSq() > 0.5 && actualSpeed < botSpeed * 0.35 && bot.grounded) {
        bot.stuckTimer += dt;
        if (bot.stuckTimer > 0.22) {
          bot.vel.y = 8.4;
          bot.grounded = false;
          bot.stuckTimer = 0;
          bot.repathTimer = 0.25;
        }
      } else {
        bot.stuckTimer = 0;
      }

      bot.vel.y -= 23.0 * dt;
      bot.justLandedSpeed = 0;
      bot.hitJumpPad = null;
      this.physics.stepCharacter(bot, dt);

      bot.group.position.copy(bot.pos);
      const targetYaw = hasLOS
        ? Math.atan2(-dirToPlayer.x, -dirToPlayer.z)
        : wishMove.lengthSq() > 0.1
          ? Math.atan2(-wishMove.x, -wishMove.z)
          : bot.yaw;
      let diff = targetYaw - bot.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      bot.yaw += diff * (1 - Math.exp(-10 * dt));
      bot.group.rotation.y = bot.yaw;

      const aimPitch = hasLOS
        ? Math.atan2((player.pos.y + 1.2) - (bot.pos.y + 1.4), Math.max(0.5, horizDist))
        : 0;
      animateHumanCharacter(bot.model, dt, {
        speed: actualSpeed,
        grounded: bot.grounded,
        isGliding: false,
        pitch: aimPitch,
      });

      const hpRatio = Math.max(0.01, bot.hp / bot.maxHp);
      bot.hpFill.scale.x = hpRatio;
      bot.hpFill.position.x = -0.44 * (1 - hpRatio);
      bot.hpBarGroup.lookAt(camera.position);

      if (isPlaying && !playerInSafeZone && hasLOS && horizDist < 46) {
        bot.fireTimer -= dt;
        if (bot.fireTimer <= 0) {
          this._fireEnemyBolt(bot, player);
          bot.fireTimer = s.fireCooldown + Math.random() * 0.25;
        }
      }
    }

    const playerCenter = new THREE.Vector3(player.pos.x, player.pos.y + 1.05, player.pos.z);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this._removeProjectile(i);
        continue;
      }

      const stepDist = p.vel.length() * dt;
      const stepDir = p.vel.clone().normalize();

      this.raycaster.set(p.pos, stepDir);
      this.raycaster.far = stepDist;
      const worldHits = this.raycaster.intersectObjects(this.arena.worldMeshes, false);
      this.raycaster.far = Infinity;

      if (worldHits.length > 0) {
        this._spawnParticle(worldHits[0].point, new THREE.Vector3(0, 2, 0), 0xff6b35, 0.06, 0.2);
        this._removeProjectile(i);
        continue;
      }

      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      const dx = p.pos.x - playerCenter.x;
      const dz = p.pos.z - playerCenter.z;
      const dy = Math.abs(p.pos.y - playerCenter.y);
      if (isPlaying && !playerInSafeZone && dx * dx + dz * dz < 0.56 * 0.56 && dy < 0.95) {
        this._removeProjectile(i);
        if (this.onPlayerHitCallback) {
          this.onPlayerHitCallback(p.damage, p.ownerBot);
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        pt.mesh.geometry.dispose();
        pt.mesh.material.dispose();
        this.particles.splice(i, 1);
      } else {
        pt.vel.y -= 18 * dt;
        pt.mesh.position.addScaledVector(pt.vel, dt);
        pt.mesh.scale.setScalar(pt.life / pt.maxLife);
      }
    }
  }

  _removeProjectile(index) {
    const p = this.projectiles[index];
    this.scene.remove(p.mesh);
    p.mesh.geometry.dispose();
    p.mesh.material.dispose();
    this.projectiles.splice(index, 1);
  }
}
