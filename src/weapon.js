import * as THREE from 'three';
import { WEAPONS } from './weaponsCatalog.js';

export function isInSpawnSafeZone(pos) {
  return Boolean(pos && Math.abs(pos.x) <= 8.8 && Math.abs(pos.z) <= 8.8 && pos.y >= 30.8);
}

export class PulseWeapon {
  constructor(scene, camera, audio, arena) {
    this.scene = scene;
    this.camera = camera;
    this.audio = audio;
    this.arena = arena;

    this.root = new THREE.Group();
    this.camera.add(this.root);

    this.hipPos = new THREE.Vector3(0.26, -0.22, -0.46);
    this.adsPos = new THREE.Vector3(0.0, -0.148, -0.35);
    this.heavyHipPos = new THREE.Vector3(0.29, -0.23, -0.42);
    this.heavyAdsPos = new THREE.Vector3(0.04, -0.16, -0.34);
    this.currentBasePos = this.hipPos.clone();

    this.swayOffset = new THREE.Vector2(0, 0);
    this.recoilZ = 0;
    this.recoilPitch = 0;
    this.bobPhase = 0;
    this.landDip = 0;
    this.airOffsetY = 0;

    // Camera recoil additive offset state (never fights raw mouse input)
    this.camRecoilKickPitch = 0;
    this.camRecoilKickYaw = 0;
    this.cameraRecoilPitch = 0;
    this.cameraRecoilYaw = 0;
    this.spreadBloom = 0;

    // Gun Game Tier state (1..10)
    this.tier = 1;
    this.def = WEAPONS[0];
    this.ammo = this.def.magSize;
    this.maxAmmo = this.def.magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.reloadDuration = this.def.reloadTime;

    this.fireCooldown = 0;
    this.burstRemaining = 0;
    this.burstTimer = 0;
    this.triggerConsumed = false;
    this.adsAmount = 0;
    this.viewmodelVisible = true;

    this.projectiles = [];
    this.flyingObjects = []; // rockets, bouncing discs, singularity orbs
    this.particles = [];
    this.impactRings = [];
    this.explosionLights = [];

    this.raycaster = new THREE.Raycaster();
    this.muzzleWorldPos = new THREE.Vector3();

    this._buildModels();
    this.setTier(1);
  }

  _buildModels() {
    const whiteMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.28,
      metalness: 0.25,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.6,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.22,
      metalness: 0.82,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.7,
      roughness: 0.15,
    });

    // 1. Pistol archetype
    this.pistolModel = new THREE.Group();
    const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.06, 0.26), whiteMat);
    this.pistolModel.add(pSlide);
    const pCore = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.014, 0.18), this.accentMat);
    pCore.position.set(0, 0.01, -0.02);
    this.pistolModel.add(pCore);
    const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.055), darkMat);
    pGrip.position.set(0, -0.08, 0.08);
    pGrip.rotation.x = 0.26;
    this.pistolModel.add(pGrip);
    this.root.add(this.pistolModel);

    // 2. Rifle / SMG / Shotgun / Sniper modular chassis
    this.rifleModel = new THREE.Group();
    const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.095, 0.42), whiteMat);
    this.rifleModel.add(rBody);
    const rLower = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.055, 0.34), darkMat);
    rLower.position.set(0, -0.052, 0.02);
    this.rifleModel.add(rLower);
    const rGrip = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.14, 0.065), darkMat);
    rGrip.position.set(0, -0.11, 0.12);
    rGrip.rotation.x = 0.28;
    this.rifleModel.add(rGrip);

    this.rifleBarrel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.032, 0.36), metalMat);
    this.rifleBarrel.position.set(0, 0.024, -0.32);
    this.rifleModel.add(this.rifleBarrel);

    const rCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.36, 12),
      this.accentMat
    );
    rCore.rotation.x = Math.PI / 2;
    rCore.position.set(0, 0.002, -0.22);
    this.rifleModel.add(rCore);

    const rSideL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.016, 0.22), this.accentMat);
    rSideL.position.set(-0.039, 0.015, -0.04);
    this.rifleModel.add(rSideL);
    const rSideR = rSideL.clone();
    rSideR.position.x = 0.039;
    this.rifleModel.add(rSideR);

    // Scope / Holo sight
    const sightBase = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.018, 0.09), darkMat);
    sightBase.position.set(0, 0.055, 0.04);
    this.rifleModel.add(sightBase);
    this.sniperScope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.22, 12), darkMat);
    this.sniperScope.rotation.x = Math.PI / 2;
    this.sniperScope.position.set(0, 0.082, 0.02);
    this.rifleModel.add(this.sniperScope);

    this.holoArch = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.036, 0.05), darkMat);
    this.holoArch.position.set(0, 0.078, 0.04);
    this.rifleModel.add(this.holoArch);

    this.root.add(this.rifleModel);

    // 3. Heavy Launcher / Disc / Singularity chassis
    this.heavyModel = new THREE.Group();
    const hTube = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.72, 16), whiteMat);
    hTube.rotation.x = Math.PI / 2;
    hTube.position.set(0, 0.01, -0.1);
    this.heavyModel.add(hTube);

    const hCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.086, 0.11, 16), darkMat);
    hCollar.rotation.x = Math.PI / 2;
    hCollar.position.set(0, 0.01, -0.43);
    this.heavyModel.add(hCollar);

    const hBand = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.09, 16), this.accentMat);
    hBand.rotation.x = Math.PI / 2;
    hBand.position.set(0, 0.01, -0.24);
    this.heavyModel.add(hBand);

    this.heavyCoreOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 1), this.accentMat);
    this.heavyCoreOrb.position.set(0, 0.01, -0.47);
    this.heavyModel.add(this.heavyCoreOrb);

    const hGrip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.15, 0.07), darkMat);
    hGrip.position.set(0, -0.13, 0.06);
    hGrip.rotation.x = 0.22;
    this.heavyModel.add(hGrip);

    this.root.add(this.heavyModel);

    // First-person procedural forearms & gloved hands gripping weapon (textureless PBR)
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.38,
      metalness: 0.12,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.55,
      metalness: 0.25,
    });
    this.fpArmsGroup = new THREE.Group();

    // Right trigger hand + forearm extending back-right
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), gloveMat);
    rHand.scale.set(0.85, 1.0, 1.25);
    rHand.position.set(0.01, -0.095, 0.1);
    this.fpArmsGroup.add(rHand);

    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.34, 12), sleeveMat);
    rForearm.position.set(0.065, -0.155, 0.27);
    rForearm.rotation.set(1.22, 0, -0.32);
    this.fpArmsGroup.add(rForearm);

    // Left support hand + forearm reaching under barrel
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), gloveMat);
    lHand.scale.set(0.95, 0.85, 1.2);
    lHand.position.set(-0.025, -0.055, -0.14);
    this.fpArmsGroup.add(lHand);

    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.38, 12), sleeveMat);
    lForearm.position.set(-0.15, -0.14, 0.02);
    lForearm.rotation.set(1.18, 0, 0.58);
    this.fpArmsGroup.add(lForearm);

    this.root.add(this.fpArmsGroup);

    // Shared Muzzle Node & Flash
    this.muzzleNode = new THREE.Object3D();
    this.muzzleNode.position.set(0, 0.005, -0.5);
    this.root.add(this.muzzleNode);

    this.muzzleFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.05, 0),
      new THREE.MeshBasicMaterial({
        color: 0x99f6ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.muzzleFlash.position.copy(this.muzzleNode.position);
    this.root.add(this.muzzleFlash);

    this.muzzleLight = new THREE.PointLight(0x38bdf8, 0, 6);
    this.muzzleLight.position.copy(this.muzzleNode.position);
    this.root.add(this.muzzleLight);
  }

  setViewmodelVisible(visible) {
    this.viewmodelVisible = Boolean(visible);
    this.pistolModel.visible = this.viewmodelVisible && this.def.archetype === 'pistol';
    this.heavyModel.visible =
      this.viewmodelVisible &&
      (this.def.archetype === 'launcher' || this.def.archetype === 'singularity');
    this.rifleModel.visible =
      this.viewmodelVisible && !this.pistolModel.visible && !this.heavyModel.visible;
    this.fpArmsGroup.visible = this.viewmodelVisible;
  }

  setTier(tierNumber) {
    const clamped = Math.max(1, Math.min(WEAPONS.length, tierNumber));
    this.tier = clamped;
    this.def = WEAPONS[clamped - 1];
    this.maxAmmo = this.def.magSize;
    this.ammo = this.def.magSize;
    this.reloadDuration = this.def.reloadTime;
    this.reloading = false;
    this.reloadTimer = 0;
    this.burstRemaining = 0;
    this.fireCooldown = 0.15;
    this.spreadBloom = 0;

    // Style active archetype & glow color
    this.accentMat.color.setHex(this.def.color);
    this.accentMat.emissive.setHex(this.def.color);
    this.muzzleFlash.material.color.setHex(this.def.color);
    this.muzzleLight.color.setHex(this.def.color);

    this.setViewmodelVisible(this.viewmodelVisible);
    const arch = this.def.archetype;

    if (this.rifleModel.visible) {
      this.sniperScope.visible = arch === 'sniper';
      this.holoArch.visible = arch !== 'sniper';
      const barrelLen = arch === 'sniper' ? 1.55 : arch === 'smg' ? 0.65 : arch === 'shotgun' ? 0.9 : 1.0;
      this.rifleBarrel.scale.z = barrelLen;
      this.rifleBarrel.position.z = -0.18 - 0.14 * barrelLen;
    }

    this.muzzleNode.position.z = arch === 'pistol' ? -0.22 : arch === 'sniper' ? -0.64 : -0.52;
    this.muzzleFlash.position.copy(this.muzzleNode.position);
    this.muzzleLight.position.copy(this.muzzleNode.position);
  }

  advanceTier() {
    const next = Math.min(WEAPONS.length, this.tier + 1);
    const upgraded = next > this.tier;
    this.setTier(next);
    return { tier: this.tier, def: this.def, upgraded, maxed: this.tier === WEAPONS.length };
  }

  resetTier() {
    this.setTier(1);
  }

  startReload() {
    if (this.reloading || this.ammo >= this.maxAmmo) return false;
    this.reloading = true;
    this.burstRemaining = 0;
    this.reloadTimer = this.reloadDuration;
    this.audio.playReload();
    return true;
  }

  releaseTrigger() {
    this.triggerConsumed = false;
  }

  addLookDelta(dx, dy) {
    this.swayOffset.x = THREE.MathUtils.clamp(this.swayOffset.x - dx * 0.00018, -0.03, 0.03);
    this.swayOffset.y = THREE.MathUtils.clamp(this.swayOffset.y + dy * 0.00018, -0.025, 0.025);
  }

  triggerLandDip(speed) {
    this.landDip = Math.min(0.06, speed * 0.0035);
  }

  tryFire(onTargetHit, enemies, player, remotePlayers, network, isAds = false) {
    // Safe Zone check: cannot attack from Spawn Island
    if (player && isInSpawnSafeZone(player.pos)) {
      if (!this.triggerConsumed) {
        this.triggerConsumed = true;
        this.audio.playDryFire();
      }
      return false;
    }

    if (this.reloading || this.fireCooldown > 0 || this.burstRemaining > 0) return false;

    if (this.def.fireMode !== 'auto' && this.triggerConsumed) {
      return false;
    }

    if (this.ammo <= 0) {
      this.fireCooldown = 0.22;
      this.audio.playDryFire();
      this.startReload();
      return false;
    }

    this.triggerConsumed = true;

    if (this.def.fireMode === 'burst') {
      this.burstRemaining = this.def.burstCount || 3;
      this.burstTimer = 0;
      this.fireCooldown = this.def.fireRate;
      return this._executeSingleShot(onTargetHit, enemies, player, remotePlayers, network, isAds);
    }

    this.fireCooldown = this.def.fireRate;
    return this._executeSingleShot(onTargetHit, enemies, player, remotePlayers, network, isAds);
  }

  _executeSingleShot(onTargetHit, enemies, player, remotePlayers, network, isAds) {
    if (this.ammo <= 0) {
      this.burstRemaining = 0;
      this.startReload();
      return false;
    }

    this.ammo -= 1;
    if (this.burstRemaining > 0) {
      this.burstRemaining -= 1;
      this.burstTimer = this.def.burstInterval || 0.055;
    }

    // Viewmodel + Camera Recoil Kick
    const d = this.def;
    const isHeavy = d.fireMode === 'rocket' || d.fireMode === 'singularity' || d.fireMode === 'disc';
    this.recoilZ = isHeavy ? 0.13 : 0.075;
    this.recoilPitch = isHeavy ? 0.11 : 0.065;

    const adsScale = isAds ? 0.55 : 1.0;
    this.camRecoilKickPitch += (d.recoilPitch + this.spreadBloom * 0.18) * adsScale;
    this.camRecoilKickYaw += (Math.random() - 0.5) * d.recoilYaw * 2 * adsScale;
    this.spreadBloom = Math.min(0.04, this.spreadBloom + 0.005 * adsScale);

    this.muzzleFlash.material.opacity = 0.95;
    this.muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleFlash.scale.setScalar(0.9 + Math.random() * 0.4);
    this.muzzleLight.intensity = 3.5;

    if (d.fireMode === 'rocket' || d.fireMode === 'singularity') {
      this.audio.playRocketFire();
    } else {
      this.audio.playShot();
    }

    this.muzzleNode.getWorldPosition(this.muzzleWorldPos);

    // Projectile weapons (Disc, Rocket, Singularity)
    if (d.fireMode === 'disc' || d.fireMode === 'rocket' || d.fireMode === 'singularity') {
      this._launchProjectile(d, enemies, remotePlayers, network);
      if (this.ammo === 0) this.startReload();
      return true;
    }

    // Hitscan / Pellets / Railgun / Arc-Beam
    const pellets = d.pellets || 1;
    const activeMeshes = this._gatherShootableMeshes(enemies, remotePlayers);
    let anyHit = false;
    let totalHeal = 0;

    for (let p = 0; p < pellets; p++) {
      const spreadAmount = (d.spread + this.spreadBloom) * (isAds ? 0.35 : 0.9);
      const aimNdc = new THREE.Vector2(
        (Math.random() - 0.5) * spreadAmount * 2,
        (Math.random() - 0.5) * spreadAmount * 2
      );
      this.raycaster.setFromCamera(aimNdc, this.camera);
      const hits = this.raycaster.intersectObjects(activeMeshes, false);

      let endPoint;
      let hitNormal = null;
      let hitTarget = null;
      let hitEnemy = null;
      let hitRemote = null;

      if (hits.length > 0) {
        const hit = hits[0];
        endPoint = hit.point.clone();
        if (hit.face) {
          hitNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        }
        if (hit.object.userData.remotePlayerId !== undefined) {
          hitRemote = {
            id: hit.object.userData.remotePlayerId,
            isHead: Boolean(hit.object.userData.isHead),
          };
        } else if (hit.object.userData.targetIndex !== undefined) {
          hitTarget = this.arena.targets[hit.object.userData.targetIndex];
        } else if (hit.object.userData.enemyIndex !== undefined) {
          hitEnemy = {
            index: hit.object.userData.enemyIndex,
            isHead: Boolean(hit.object.userData.isHead),
          };
        }
      } else {
        endPoint = this.raycaster.ray.origin
          .clone()
          .addScaledVector(this.raycaster.ray.direction, 130);
      }

      const tracerColor = hitRemote || hitEnemy
        ? (hitRemote?.isHead || hitEnemy?.isHead) ? 0xfacc15 : 0xff3b30
        : hitTarget
          ? hitTarget.color
          : d.color;
      this._spawnTracer(this.muzzleWorldPos, endPoint, tracerColor, d.thickBeam ? 0.045 : 0.02);

      if (network && p === 0) {
        network.sendFire(this.muzzleWorldPos, endPoint, tracerColor);
      }

      const dmg = (hitRemote?.isHead || hitEnemy?.isHead) ? d.headDamage : d.damage;

      if (hitRemote && remotePlayers && network) {
        const rp = remotePlayers.players.get(hitRemote.id);
        if (rp && !isInSpawnSafeZone(rp.group.position)) {
          network.sendHitPlayer(hitRemote.id, hitRemote.isHead, d.id, dmg);
          anyHit = true;
        }
      } else if (hitEnemy && enemies && enemies.enabled) {
        enemies.damageBot(hitEnemy.index, hitEnemy.isHead, endPoint, player, dmg);
        anyHit = true;
      } else if (hitTarget && hitTarget.alive) {
        this._shatterTarget(hitTarget, endPoint);
        if (network) network.sendTargetHit(hitTarget.id);
        totalHeal += 20;
        anyHit = true;
      } else if (hits.length > 0 && hitNormal && p < 3) {
        this._spawnImpact(endPoint, hitNormal, d.color);
      }

      // Tempest Arc-Beam: chain lightning to nearby enemy/target!
      if (d.chainRadius && (hitEnemy || hitRemote || hitTarget)) {
        totalHeal += this._triggerArcChain(endPoint, d.chainRadius, hitEnemy?.index, hitRemote?.id, enemies, player, remotePlayers, network);
      }
    }

    if (anyHit) {
      this.audio.playHitTarget();
      if (onTargetHit) {
        onTargetHit({ healAmount: totalHeal });
      }
    }

    if (this.ammo === 0) {
      this.startReload();
    }

    return true;
  }

  _triggerArcChain(origin, radius, skipBotIdx, skipRemoteId, enemies, player, remotePlayers, network) {
    let heal = 0;
    if (enemies && enemies.enabled) {
      for (const bot of enemies.bots) {
        if (!bot.alive || bot.index === skipBotIdx) continue;
        const c = bot.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
        if (c.distanceTo(origin) <= radius) {
          this._spawnTracer(origin, c, 0x38bdf8, 0.025);
          enemies.damageBot(bot.index, false, c, player, 8);
          break;
        }
      }
    }
    if (remotePlayers && network) {
      for (const rp of remotePlayers.players.values()) {
        if (!rp.alive || rp.id === skipRemoteId || isInSpawnSafeZone(rp.group.position)) continue;
        const c = rp.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
        if (c.distanceTo(origin) <= radius) {
          this._spawnTracer(origin, c, 0x38bdf8, 0.025);
          network.sendHitPlayer(rp.id, false, 'tempest_arc', 8);
          break;
        }
      }
    }
    for (const t of this.arena.targets) {
      if (!t.alive) continue;
      if (t.group.position.distanceTo(origin) <= radius) {
        this._spawnTracer(origin, t.group.position, t.color, 0.025);
        this._shatterTarget(t, t.group.position.clone());
        if (network) network.sendTargetHit(t.id);
        heal += 20;
        break;
      }
    }
    return heal;
  }

  _launchProjectile(def, enemies, remotePlayers, network) {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const activeMeshes = this._gatherShootableMeshes(enemies, remotePlayers);
    const hits = this.raycaster.intersectObjects(activeMeshes, false);
    const aimPoint = hits.length > 0
      ? hits[0].point.clone()
      : this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, 90);

    const dir = aimPoint.clone().sub(this.muzzleWorldPos).normalize();
    const meshGroup = new THREE.Group();

    if (def.fireMode === 'disc') {
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16),
        new THREE.MeshBasicMaterial({ color: 0x10b981 })
      );
      meshGroup.add(disc);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.2, 0.025, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0xa7f3d0 })
      );
      ring.rotation.x = Math.PI / 2;
      meshGroup.add(ring);
    } else if (def.fireMode === 'singularity') {
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      meshGroup.add(core);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.03, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xa855f7 })
      );
      meshGroup.add(halo);
    } else {
      // Rocket
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.07, 0.42, 10),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.5 })
      );
      body.rotation.x = Math.PI / 2;
      meshGroup.add(body);
      const tip = new THREE.Mesh(
        new THREE.ConeGeometry(0.065, 0.16, 10),
        new THREE.MeshBasicMaterial({ color: 0xff5722 })
      );
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.28;
      meshGroup.add(tip);
    }

    meshGroup.position.copy(this.muzzleWorldPos);
    meshGroup.lookAt(this.muzzleWorldPos.clone().add(dir));
    this.scene.add(meshGroup);

    this.flyingObjects.push({
      kind: def.fireMode,
      def,
      mesh: meshGroup,
      pos: this.muzzleWorldPos.clone(),
      vel: dir.multiplyScalar(def.speed || 34),
      bouncesLeft: def.maxBounces || 0,
      bounceCount: 0,
      life: 4.5,
    });

    if (network) {
      network.sendFire(this.muzzleWorldPos, aimPoint, def.color);
    }
  }

  _gatherShootableMeshes(enemies, remotePlayers) {
    const activeMeshes = this.arena.shootableMeshes.filter((m) => {
      if (m.userData.targetIndex !== undefined) {
        return this.arena.targets[m.userData.targetIndex].alive;
      }
      return true;
    });
    if (enemies && enemies.enabled) {
      for (const em of enemies.hitMeshes) {
        const bot = enemies.bots[em.userData.enemyIndex];
        if (bot && bot.alive) activeMeshes.push(em);
      }
    }
    if (remotePlayers) {
      for (const rm of remotePlayers.hitMeshes) {
        const rp = remotePlayers.players.get(rm.userData.remotePlayerId);
        if (rp && rp.alive) activeMeshes.push(rm);
      }
    }
    return activeMeshes;
  }

  spawnExplosionVisual(pos, colorHex = 0xff6b35) {
    this.audio.playExplosion();

    const ringGeo = new THREE.RingGeometry(0.35, 0.9, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(pos).add(new THREE.Vector3(0, 0.15, 0));
    ring.lookAt(this.camera.position);
    this.scene.add(ring);
    this.impactRings.push({ mesh: ring, life: 0.42, maxLife: 0.42, expand: 8.5 });

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 16, 12),
      new THREE.MeshBasicMaterial({
        color: colorHex === 0xa855f7 ? 0xfacc15 : 0xfacc15,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ball.position.copy(pos);
    this.scene.add(ball);
    this.impactRings.push({ mesh: ball, life: 0.28, maxLife: 0.28, expand: 4.5 });

    const light = new THREE.PointLight(colorHex, 8.0, 18);
    light.position.copy(pos).add(new THREE.Vector3(0, 0.5, 0));
    this.scene.add(light);
    this.explosionLights.push({ light, life: 0.25, maxLife: 0.25 });

    for (let i = 0; i < 24; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 16,
        Math.random() * 10 + 2,
        (Math.random() - 0.5) * 16
      );
      this._spawnParticle(
        pos,
        vel,
        i % 2 === 0 ? colorHex : 0xfacc15,
        0.13,
        0.55 + Math.random() * 0.35
      );
    }
  }

  _detonateSplash(pos, def, { enemies, player, remotePlayers, network, onTargetHit }) {
    const colorHex = def.fireMode === 'singularity' ? 0xa855f7 : 0xff6b35;
    this.spawnExplosionVisual(pos, colorHex);
    if (network) network.sendRocketExplode(pos);

    const blastRadius = def.blastRadius || 6.0;
    const maxDamage = def.damage || 110;
    let hitAny = false;
    let totalHeal = 0;

    for (const t of this.arena.targets) {
      if (t.alive && t.group.position.distanceTo(pos) <= blastRadius) {
        this._shatterTarget(t, t.group.position.clone());
        if (network) network.sendTargetHit(t.id);
        totalHeal += 20;
        hitAny = true;
      }
    }

    if (enemies && enemies.enabled) {
      for (const bot of enemies.bots) {
        if (!bot.alive) continue;
        const botCenter = bot.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
        const dist = botCenter.distanceTo(pos);
        if (dist <= blastRadius) {
          const dmg = Math.round(maxDamage * (1 - (dist / blastRadius) * 0.68));
          bot.vel.add(botCenter.sub(pos).normalize().multiplyScalar(11 * (1 - dist / blastRadius)));
          enemies.damageBot(bot.index, false, bot.pos.clone(), player, dmg);
          hitAny = true;
        }
      }
    }

    if (remotePlayers && network) {
      for (const rp of remotePlayers.players.values()) {
        if (!rp.alive || isInSpawnSafeZone(rp.group.position)) continue;
        const rpCenter = rp.group.position.clone().add(new THREE.Vector3(0, 1.0, 0));
        const dist = rpCenter.distanceTo(pos);
        if (dist <= blastRadius) {
          const dmg = Math.round(maxDamage * (1 - (dist / blastRadius) * 0.68));
          network.sendHitPlayer(rp.id, false, def.id, dmg);
          hitAny = true;
        }
      }
    }

    if (player && !isInSpawnSafeZone(player.pos)) {
      const pCenter = player.pos.clone().add(new THREE.Vector3(0, 0.9, 0));
      const dist = pCenter.distanceTo(pos);
      if (dist <= 5.5) {
        const pushDir = pCenter.sub(pos);
        if (pushDir.lengthSq() < 0.01) pushDir.set(0, 1, 0);
        pushDir.normalize();
        const strength = (1 - dist / 5.5) * 14.5;
        player.vel.addScaledVector(pushDir, strength);
        player.vel.y = Math.max(player.vel.y, 4.5 + strength * 0.55);
        player.grounded = false;
      }
    }

    if (hitAny && onTargetHit) {
      onTargetHit({ healAmount: totalHeal });
    }
  }

  shatterTargetById(targetId) {
    const t = this.arena.targets[targetId];
    if (t && t.alive) {
      this._shatterTarget(t, t.group.position.clone());
    }
  }

  _spawnTracer(start, end, colorHex, thickness = 0.02) {
    const dir = end.clone().sub(start);
    const dist = dir.length();
    if (dist < 0.05) return;

    const beamGeo = new THREE.CylinderGeometry(thickness * 0.85, thickness * 1.15, dist, 6);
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

    this.projectiles.push({ mesh: beam, life: 0.095, maxLife: 0.095 });
  }

  _spawnImpact(pos, normal, colorHex = 0x38bdf8) {
    const ringGeo = new THREE.RingGeometry(0.04, 0.14, 18);
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(pos).addScaledVector(normal, 0.025);
    ring.lookAt(pos.clone().add(normal));
    this.scene.add(ring);
    this.impactRings.push({ mesh: ring, life: 0.24, maxLife: 0.24 });

    for (let i = 0; i < 7; i++) {
      const vel = normal
        .clone()
        .multiplyScalar(2.5 + Math.random() * 4)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 5,
            Math.random() * 4,
            (Math.random() - 0.5) * 5
          )
        );
      this._spawnParticle(pos, vel, colorHex, 0.045, 0.28 + Math.random() * 0.18);
    }
  }

  _shatterTarget(target, hitPos) {
    target.alive = false;
    target.group.visible = false;
    target.respawnTimer = 2.6;

    const center = target.group.position.clone();
    for (let i = 0; i < 18; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 12,
        Math.random() * 8 + 1,
        (Math.random() - 0.5) * 12
      );
      this._spawnParticle(center, vel, target.color, 0.11, 0.5 + Math.random() * 0.35);
    }

    const ringGeo = new THREE.RingGeometry(0.2, 0.45, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: target.color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(hitPos);
    ring.lookAt(this.camera.position);
    this.scene.add(ring);
    this.impactRings.push({ mesh: ring, life: 0.32, maxLife: 0.32, expand: 5.5 });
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

  update(dt, { horizSpeed, velY = 0, grounded, isAds, isSprinting, player, enemies, remotePlayers, network, onTargetHit }) {
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.spreadBloom = Math.max(0, this.spreadBloom - dt * 0.09);

    // Burst fire queue
    if (this.burstRemaining > 0 && !this.reloading) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this._executeSingleShot(onTargetHit, enemies, player, remotePlayers, network, isAds);
      }
    }

    // Reload timer
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        this.ammo = this.maxAmmo;
      }
    }

    // Smooth additive camera recoil kick & spring recovery
    if (this.camRecoilKickPitch > 0.0001 || Math.abs(this.camRecoilKickYaw) > 0.0001) {
      const applyBlend = 1 - Math.exp(-34 * dt);
      const dp = this.camRecoilKickPitch * applyBlend;
      const dy = this.camRecoilKickYaw * applyBlend;
      this.cameraRecoilPitch = Math.min(0.28, this.cameraRecoilPitch + dp);
      this.cameraRecoilYaw = THREE.MathUtils.clamp(this.cameraRecoilYaw + dy, -0.14, 0.14);
      this.camRecoilKickPitch -= dp;
      this.camRecoilKickYaw -= dy;
    }
    const recBlend = 1 - Math.exp(-10 * dt);
    this.cameraRecoilPitch *= 1 - recBlend;
    this.cameraRecoilYaw *= 1 - recBlend;

    // Update flying projectiles (Disc, Rocket, Singularity)
    const activeMeshes = this._gatherShootableMeshes(enemies, remotePlayers);
    for (let i = this.flyingObjects.length - 1; i >= 0; i--) {
      const f = this.flyingObjects[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        this.flyingObjects.splice(i, 1);
        continue;
      }

      // Singularity orb pulls nearby bots inward while flying!
      if (f.kind === 'singularity' && enemies && enemies.enabled) {
        const pullR = f.def.pullRadius || 9.0;
        for (const bot of enemies.bots) {
          if (!bot.alive) continue;
          const bPos = bot.pos.clone().add(new THREE.Vector3(0, 1.0, 0));
          const toOrb = f.pos.clone().sub(bPos);
          const d = toOrb.length();
          if (d > 0.5 && d < pullR) {
            bot.vel.addScaledVector(toOrb.normalize(), 24 * dt);
          }
        }
      }

      const stepDist = f.vel.length() * dt;
      const stepDir = f.vel.clone().normalize();
      this.raycaster.set(f.pos, stepDir);
      this.raycaster.far = stepDist + 0.22;
      const hits = this.raycaster.intersectObjects(activeMeshes, false);
      this.raycaster.far = Infinity;

      if (hits.length > 0) {
        const hit = hits[0];
        const hitPos = hit.point.clone();

        if (f.kind === 'disc') {
          const hitEnemyIdx = hit.object.userData.enemyIndex;
          const hitRemoteId = hit.object.userData.remotePlayerId;
          const hitTargetIdx = hit.object.userData.targetIndex;

          if (hitEnemyIdx !== undefined && enemies && enemies.enabled) {
            const dmg = f.def.damage + f.bounceCount * (f.def.bounceBonus || 12);
            enemies.damageBot(hitEnemyIdx, Boolean(hit.object.userData.isHead), hitPos, player, dmg);
            this.audio.playHitTarget();
            if (onTargetHit) onTargetHit({});
            this.scene.remove(f.mesh);
            this.flyingObjects.splice(i, 1);
            continue;
          } else if (hitRemoteId !== undefined && remotePlayers && network) {
            const rp = remotePlayers.players.get(hitRemoteId);
            if (rp && !isInSpawnSafeZone(rp.group.position)) {
              const dmg = f.def.damage + f.bounceCount * (f.def.bounceBonus || 12);
              network.sendHitPlayer(hitRemoteId, Boolean(hit.object.userData.isHead), f.def.id, dmg);
              this.audio.playHitTarget();
              if (onTargetHit) onTargetHit({});
            }
            this.scene.remove(f.mesh);
            this.flyingObjects.splice(i, 1);
            continue;
          } else if (hitTargetIdx !== undefined) {
            const t = this.arena.targets[hitTargetIdx];
            if (t && t.alive) {
              this._shatterTarget(t, hitPos);
              if (network) network.sendTargetHit(t.id);
              this.audio.playHitTarget();
              if (onTargetHit) onTargetHit({ healAmount: 20 });
            }
            this.scene.remove(f.mesh);
            this.flyingObjects.splice(i, 1);
            continue;
          } else if (f.bouncesLeft > 0 && hit.face) {
            // Bounce off block/ramp!
            const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
            f.vel.reflect(n);
            f.pos.copy(hitPos).addScaledVector(n, 0.2);
            f.bouncesLeft -= 1;
            f.bounceCount += 1;
            this._spawnImpact(hitPos, n, 0x10b981);
            continue;
          } else {
            this._spawnImpact(hitPos, new THREE.Vector3(0, 1, 0), 0x10b981);
            this.scene.remove(f.mesh);
            this.flyingObjects.splice(i, 1);
            continue;
          }
        }

        // Rocket / Singularity detonation
        this.scene.remove(f.mesh);
        this.flyingObjects.splice(i, 1);
        this._detonateSplash(hitPos, f.def, { enemies, player, remotePlayers, network, onTargetHit });
        continue;
      }

      f.pos.addScaledVector(f.vel, dt);
      f.mesh.position.copy(f.pos);
      if (f.kind === 'disc') {
        f.mesh.rotation.y += dt * 16;
      } else if (f.kind === 'singularity') {
        f.mesh.rotation.x += dt * 5;
        f.mesh.rotation.y += dt * 7;
        this._spawnParticle(
          f.pos.clone(),
          new THREE.Vector3((Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5),
          Math.random() > 0.5 ? 0xfacc15 : 0xa855f7,
          0.08,
          0.24
        );
      } else {
        this._spawnParticle(
          f.pos.clone(),
          new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 1.2, (Math.random() - 0.5) * 1.2),
          Math.random() > 0.4 ? 0xf97316 : 0xe2e8f0,
          0.07,
          0.25
        );
      }
    }

    // Blend hip-fire vs ADS position per archetype
    const targetAds = isAds && !this.reloading ? 1 : 0;
    this.adsAmount = THREE.MathUtils.lerp(this.adsAmount, targetAds, 1 - Math.exp(-14 * dt));
    const isHeavy = this.heavyModel.visible;
    const hip = isHeavy ? this.heavyHipPos : this.hipPos;
    const ads = isHeavy ? this.heavyAdsPos : this.adsPos;
    this.currentBasePos.lerpVectors(hip, ads, this.adsAmount);

    // Recover look sway & recoil
    this.swayOffset.multiplyScalar(Math.exp(-12 * dt));
    this.recoilZ = THREE.MathUtils.lerp(this.recoilZ, 0, 1 - Math.exp(-16 * dt));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, 1 - Math.exp(-14 * dt));
    this.landDip = THREE.MathUtils.lerp(this.landDip, 0, 1 - Math.exp(-12 * dt));

    const targetAirY = grounded ? 0 : THREE.MathUtils.clamp(-velY * 0.0028, -0.028, 0.028);
    this.airOffsetY = THREE.MathUtils.lerp(this.airOffsetY, targetAirY, 1 - Math.exp(-10 * dt));

    if (this.muzzleFlash.material.opacity > 0) {
      this.muzzleFlash.material.opacity = Math.max(0, this.muzzleFlash.material.opacity - dt * 18);
    }
    this.muzzleLight.intensity = THREE.MathUtils.lerp(this.muzzleLight.intensity, 0, 1 - Math.exp(-24 * dt));

    const moveFactor = grounded ? Math.min(1, horizSpeed / 8.5) : 0;
    if (moveFactor > 0.02) {
      this.bobPhase += dt * (isSprinting ? 14.5 : 9.5);
    }
    const bobScale = (1 - this.adsAmount * 0.72) * moveFactor;
    const bobX = Math.cos(this.bobPhase) * 0.011 * bobScale;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.013 * bobScale;

    // Reload tilt animation
    const reloadProgress = this.reloading ? 1 - this.reloadTimer / this.reloadDuration : 0;
    const reloadDip = this.reloading ? Math.sin(reloadProgress * Math.PI) * 0.14 : 0;
    const reloadRoll = this.reloading ? Math.sin(reloadProgress * Math.PI) * 0.55 : 0;
    const reloadPitch = this.reloading ? -Math.sin(reloadProgress * Math.PI) * 0.45 : 0;

    this.root.position.set(
      this.currentBasePos.x + this.swayOffset.x * (1 - this.adsAmount * 0.6) + bobX,
      this.currentBasePos.y + this.swayOffset.y * (1 - this.adsAmount * 0.6) - bobY - this.landDip + this.airOffsetY * (1 - this.adsAmount * 0.65) - reloadDip,
      this.currentBasePos.z + this.recoilZ
    );

    this.root.rotation.set(
      this.recoilPitch + this.swayOffset.y * 0.8 + this.airOffsetY * 1.4 + reloadPitch,
      -this.swayOffset.x * 0.9,
      -this.swayOffset.x * 1.1 + reloadRoll
    );

    // Spin heavy core orb
    if (this.heavyModel.visible) {
      this.heavyCoreOrb.rotation.y += dt * 3.5;
    }

    // Update tracers
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      } else {
        p.mesh.material.opacity = p.life / p.maxLife;
      }
    }

    // Update impact rings
    for (let i = this.impactRings.length - 1; i >= 0; i--) {
      const r = this.impactRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        this.impactRings.splice(i, 1);
      } else {
        const t = 1 - r.life / r.maxLife;
        const scale = 1 + t * (r.expand || 2.2);
        r.mesh.scale.setScalar(scale);
        r.mesh.material.opacity = 1 - t;
      }
    }

    // Update explosion lights
    for (let i = this.explosionLights.length - 1; i >= 0; i--) {
      const el = this.explosionLights[i];
      el.life -= dt;
      if (el.life <= 0) {
        this.scene.remove(el.light);
        this.explosionLights.splice(i, 1);
      } else {
        el.light.intensity = 8.0 * (el.life / el.maxLife);
      }
    }

    // Update particles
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
        pt.mesh.rotation.x += dt * 8;
        pt.mesh.rotation.y += dt * 6;
        pt.mesh.scale.setScalar(pt.life / pt.maxLife);
      }
    }
  }
}
