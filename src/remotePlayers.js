import * as THREE from 'three';
import { createHumanCharacter, animateHumanCharacter } from './characterModel.js';

function createNameplateTexture(name, colorHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.beginPath();
  ctx.roundRect(16, 10, 224, 42, 14);
  ctx.fill();

  const hexStr = '#' + new THREE.Color(colorHex).getHexString();
  ctx.fillStyle = hexStr;
  ctx.beginPath();
  ctx.arc(38, 31, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 12), 56, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class RemotePlayerManager {
  constructor(scene) {
    this.scene = scene;
    this.players = new Map();
    this.hitMeshes = [];
    this.tracers = [];
    this.particles = [];
  }

  syncRoster(roster, selfId) {
    const activeIds = new Set();

    for (const p of roster) {
      if (p.id === selfId) continue;
      activeIds.add(p.id);
      if (!this.players.has(p.id)) {
        this._addRemotePlayer(p);
      } else {
        const entry = this.players.get(p.id);
        entry.hp = p.hp ?? entry.hp;
        entry.alive = p.alive ?? entry.alive;
        entry.group.visible = entry.alive;
      }
    }

    for (const [id] of this.players) {
      if (!activeIds.has(id)) {
        this._removeRemotePlayer(id);
      }
    }
  }

  _addRemotePlayer(p) {
    const accentColor = p.color || 0x0284c7;
    const model = createHumanCharacter(accentColor);
    const group = model.root;
    const pos = p.pos || { x: 0, y: 32.05, z: 0 };
    group.position.set(pos.x, pos.y, pos.z);

    // Tag all hit meshes with this remote player's ID
    for (const mesh of model.hitMeshes) {
      mesh.userData.remotePlayerId = p.id;
    }

    // Nameplate & HP bar container
    const uiGroup = new THREE.Group();
    uiGroup.position.y = 2.08;
    group.add(uiGroup);

    const nameTex = createNameplateTexture(p.name || 'Friend', accentColor);
    const namePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.28),
      new THREE.MeshBasicMaterial({ map: nameTex, transparent: true, side: THREE.DoubleSide })
    );
    namePlane.position.y = 0.16;
    uiGroup.add(namePlane);

    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.09),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    uiGroup.add(hpBg);

    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.06),
      new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide })
    );
    hpFill.position.z = 0.01;
    uiGroup.add(hpFill);

    this.scene.add(group);
    this.hitMeshes.push(...model.hitMeshes);

    this.players.set(p.id, {
      id: p.id,
      name: p.name,
      color: accentColor,
      model,
      group,
      uiGroup,
      hpFill,
      nameTex,
      playerHitMeshes: model.hitMeshes,
      targetPos: new THREE.Vector3(pos.x, pos.y, pos.z),
      targetYaw: p.yaw || 0,
      targetPitch: p.pitch || 0,
      isGliding: false,
      horizSpeed: 0,
      velY: 0,
      hp: p.hp ?? 100,
      alive: p.alive ?? true,
      hitFlashTimer: 0,
    });
  }

  _removeRemotePlayer(id) {
    const entry = this.players.get(id);
    if (!entry) return;
    this.scene.remove(entry.group);
    entry.nameTex.dispose();
    this.hitMeshes = this.hitMeshes.filter((m) => !entry.playerHitMeshes.includes(m));
    this.players.delete(id);
  }

  clearAll() {
    for (const id of Array.from(this.players.keys())) {
      this._removeRemotePlayer(id);
    }
  }

  applyState(msg) {
    const entry = this.players.get(msg.id);
    if (!entry) return;
    if (msg.pos) {
      entry.targetPos.set(msg.pos.x, msg.pos.y, msg.pos.z);
    }
    if (msg.vel) {
      entry.horizSpeed = Math.hypot(msg.vel.x || 0, msg.vel.z || 0);
      entry.velY = msg.vel.y || 0;
    }
    if (typeof msg.yaw === 'number') {
      entry.targetYaw = msg.yaw;
    }
    if (typeof msg.pitch === 'number') {
      entry.targetPitch = msg.pitch;
    }
    entry.isGliding = Boolean(msg.isGliding);
  }

  applyDamageVisual(id, hp) {
    const entry = this.players.get(id);
    if (!entry) return;
    entry.hp = hp;
    entry.hitFlashTimer = 0.12;
    entry.model.suitLightMat.emissive.setHex(0xffffff);
    entry.model.suitLightMat.emissiveIntensity = 0.8;
  }

  applyElimination(id) {
    const entry = this.players.get(id);
    if (!entry) return;
    entry.alive = false;
    entry.hp = 0;
    entry.group.visible = false;

    const center = entry.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
    for (let i = 0; i < 18; i++) {
      this._spawnParticle(
        center,
        new THREE.Vector3(
          (Math.random() - 0.5) * 11,
          Math.random() * 7 + 1,
          (Math.random() - 0.5) * 11
        ),
        entry.color
      );
    }
  }

  applyRespawn(id, spawn, hp = 100) {
    const entry = this.players.get(id);
    if (!entry) return;
    entry.alive = true;
    entry.hp = hp;
    entry.isGliding = false;
    entry.hitFlashTimer = 0;
    entry.model.suitLightMat.emissive.setHex(0x000000);
    entry.model.suitLightMat.emissiveIntensity = 0;
    if (spawn) {
      entry.targetPos.set(spawn.x, spawn.y, spawn.z);
      entry.group.position.copy(entry.targetPos);
      entry.targetYaw = spawn.yaw || 0;
    }
    entry.group.visible = true;
  }

  spawnRemoteTracer(startArr, endArr, colorHex = 0x38bdf8) {
    const start = new THREE.Vector3(...startArr);
    const end = new THREE.Vector3(...endArr);
    const dir = end.clone().sub(start);
    const dist = dir.length();
    if (dist < 0.05) return;

    const beamGeo = new THREE.CylinderGeometry(0.02, 0.028, dist, 6);
    beamGeo.translate(0, dist / 2, 0);
    beamGeo.rotateX(Math.PI / 2);

    const beamMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(start);
    beam.lookAt(end);
    this.scene.add(beam);
    this.tracers.push({ mesh: beam, life: 0.09, maxLife: 0.09 });
  }

  _spawnParticle(pos, vel, colorHex) {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.1, 0),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.particles.push({ mesh, vel, life: 0.55, maxLife: 0.55 });
  }

  update(dt, camera) {
    const blend = 1 - Math.exp(-16 * dt);
    for (const entry of this.players.values()) {
      if (entry.hitFlashTimer > 0) {
        entry.hitFlashTimer -= dt;
        if (entry.hitFlashTimer <= 0) {
          entry.model.suitLightMat.emissive.setHex(0x000000);
          entry.model.suitLightMat.emissiveIntensity = 0;
        }
      }

      entry.group.position.lerp(entry.targetPos, blend);

      let diff = entry.targetYaw - entry.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.group.rotation.y += diff * blend;

      animateHumanCharacter(entry.model, dt, {
        speed: entry.horizSpeed,
        grounded: Math.abs(entry.velY) < 1.2 && !entry.isGliding,
        isGliding: entry.isGliding,
        pitch: entry.targetPitch,
      });

      const hpRatio = Math.max(0.01, entry.hp / 100);
      entry.hpFill.scale.x = hpRatio;
      entry.hpFill.position.x = -0.44 * (1 - hpRatio);
      entry.uiGroup.lookAt(camera.position);
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.mesh.material.dispose();
        this.tracers.splice(i, 1);
      } else {
        t.mesh.material.opacity = t.life / t.maxLife;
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
}
