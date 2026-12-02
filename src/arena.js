import * as THREE from 'three';

function createFloorTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Bright alabaster concrete base
  ctx.fillStyle = '#f3f7fc';
  ctx.fillRect(0, 0, size, size);

  // Subtle alternating tile shade
  ctx.fillStyle = '#eaf1f8';
  ctx.fillRect(0, 0, size / 2, size / 2);
  ctx.fillRect(size / 2, size / 2, size / 2, size / 2);

  // Clean architectural grid lines
  ctx.strokeStyle = '#b4c6db';
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  // Subtle corner ticks
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(size / 2 - 5, size / 2 - 1, 10, 2);
  ctx.fillRect(size / 2 - 1, size / 2 - 5, 2, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPanelTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f3f6fa';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, size - 6, size - 6);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRampTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#eef4fa';
  ctx.fillRect(0, 0, size, size);

  // Crisp anti-slip ribs
  ctx.fillStyle = '#93c5fd';
  for (let y = 16; y < size; y += 32) {
    ctx.fillRect(14, y, size - 28, 9);
  }

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an exact non-indexed prism wedge matching physics bounds (minX..maxX, minZ..maxZ, y0..y1).
 */
function createRampGeometry(minX, minZ, maxX, maxZ, y0, y1, dir) {
  let ax, az, bx, bz, cx, cz, dx, dz;
  // Define low edge (A, B) at y0 and high edge (C, D) at y1
  if (dir === 'x+') {
    ax = minX; az = minZ;
    bx = minX; bz = maxZ;
    cx = maxX; cz = maxZ;
    dx = maxX; dz = minZ;
  } else if (dir === 'x-') {
    ax = maxX; az = maxZ;
    bx = maxX; bz = minZ;
    cx = minX; cz = minZ;
    dx = minX; dz = maxZ;
  } else if (dir === 'z+') {
    ax = maxX; az = minZ;
    bx = minX; bz = minZ;
    cx = minX; cz = maxZ;
    dx = maxX; dz = maxZ;
  } else {
    // z-
    ax = minX; az = maxZ;
    bx = maxX; bz = maxZ;
    cx = maxX; cz = minZ;
    dx = minX; dz = minZ;
  }

  const positions = [];
  const uvs = [];

  const pushTri = (p1, p2, p3, uv1, uv2, uv3) => {
    positions.push(...p1, ...p2, ...p3);
    uvs.push(...uv1, ...uv2, ...uv3);
  };

  // Top sloped face (A, B, C, D)
  const A = [ax, y0, az];
  const B = [bx, y0, bz];
  const C = [cx, y1, cz];
  const D = [dx, y1, dz];

  // Bottom corners under high edge
  const C0 = [cx, y0, cz];
  const D0 = [dx, y0, dz];

  // Slope quad (two triangles, outward normal pointing up-slope)
  pushTri(A, B, C, [0, 0], [1, 0], [1, 1]);
  pushTri(A, C, D, [0, 0], [1, 1], [0, 1]);

  // High vertical back face (D, C, C0, D0)
  pushTri(D, C, C0, [0, 1], [1, 1], [1, 0]);
  pushTri(D, C0, D0, [0, 1], [1, 0], [0, 0]);

  // Left side triangle (A, D, D0)
  pushTri(A, D, D0, [0, 0], [1, 1], [1, 0]);

  // Right side triangle (B, C0, C)
  pushTri(B, C0, C, [0, 0], [1, 0], [1, 1]);

  // Bottom quad (A, D0, C0, B)
  pushTri(A, D0, C0, [0, 0], [0, 1], [1, 1]);
  pushTri(A, C0, B, [0, 0], [1, 1], [1, 0]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export function buildArena(scene, physics) {
  const shootableMeshes = [];
  const worldMeshes = [];
  const jumpPadVisuals = [];
  const targets = [];

  const floorTex = createFloorTexture();
  const panelTex = createPanelTexture();
  const rampTex = createRampTexture();

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    color: 0xeaf1f8,
    roughness: 0.42,
    metalness: 0.04,
  });

  const whiteBlockMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    color: 0xf4f7fb,
    roughness: 0.4,
    metalness: 0.05,
  });

  const slateBlockMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    color: 0xcbd5e1,
    roughness: 0.44,
    metalness: 0.1,
  });

  const accentCyanMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x00d8ff,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });

  const accentCoralMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xff6b35,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });

  const accentGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xffc83d,
    emissiveIntensity: 1.1,
    roughness: 0.25,
  });

  const rampMat = new THREE.MeshStandardMaterial({
    map: rampTex,
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.06,
  });

  // Main Ground Floor (96 x 96)
  const floorGeo = new THREE.PlaneGeometry(96, 96);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);
  shootableMeshes.push(floorMesh);
  worldMeshes.push(floorMesh);

  // Helper to add a box block with optional glowing trim band
  function addBlock(minX, minY, minZ, maxX, maxY, maxZ, options = {}) {
    const w = maxX - minX;
    const h = maxY - minY;
    const d = maxZ - minZ;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;

    const mat = options.mat || whiteBlockMat;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = options.castShadow !== false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    shootableMeshes.push(mesh);
    worldMeshes.push(mesh);

    if (options.accent) {
      const stripH = Math.min(0.14, h * 0.22);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.04, stripH, d + 0.04),
        options.accent
      );
      strip.position.set(cx, maxY - stripH * 0.9, cz);
      scene.add(strip);
    }

    physics.addBox(minX, minY, minZ, maxX, maxY, maxZ);
    return mesh;
  }

  // Helper to add a ramp wedge + optional side trim rails
  function addRamp(minX, minZ, maxX, maxZ, y0, y1, dir, accentMat = accentCyanMat) {
    const geo = createRampGeometry(minX, minZ, maxX, maxZ, y0, y1, dir);
    const mesh = new THREE.Mesh(geo, rampMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    shootableMeshes.push(mesh);
    worldMeshes.push(mesh);

    // Glowing side edge strip along top edge for clear readability
    const isX = dir === 'x+' || dir === 'x-';
    const highX = dir === 'x+' ? maxX : dir === 'x-' ? minX : (minX + maxX) / 2;
    const highZ = dir === 'z+' ? maxZ : dir === 'z-' ? minZ : (minZ + maxZ) / 2;
    const stripGeo = isX
      ? new THREE.BoxGeometry(0.12, 0.12, maxZ - minZ + 0.02)
      : new THREE.BoxGeometry(maxX - minX + 0.02, 0.12, 0.12);
    const strip = new THREE.Mesh(stripGeo, accentMat);
    strip.position.set(highX, y1 - 0.04, highZ);
    scene.add(strip);

    physics.addRamp(minX, minZ, maxX, maxZ, y0, y1, dir);
    return mesh;
  }

  // Helper to add a glowing jump pad
  function addJumpPad(x, y, z, boostY = 17.5) {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.6, 0.16, 28),
      slateBlockMat
    );
    base.position.set(x, y + 0.08, z);
    base.receiveShadow = true;
    scene.add(base);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.1, 12, 32),
      accentCyanMat
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y + 0.18, z);
    scene.add(ring);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 0.08, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    core.position.set(x, y + 0.15, z);
    scene.add(core);

    physics.addJumpPad(x, y, z, 1.4, boostY);
    jumpPadVisuals.push({ ring, core, baseY: y + 0.18, pulse: 0 });
  }

  // ==========================================
  // PERIMETER ARENA WALLS (Bright & Open Sky)
  // ==========================================
  const B = 48;
  const wallH = 10;
  addBlock(-B, 0, -B - 1.5, B, wallH, -B, { mat: slateBlockMat, accent: accentCyanMat });
  addBlock(-B, 0, B, B, wallH, B + 1.5, { mat: slateBlockMat, accent: accentCyanMat });
  addBlock(-B - 1.5, 0, -B, -B, wallH, B, { mat: slateBlockMat, accent: accentCoralMat });
  addBlock(B, 0, -B, B + 1.5, wallH, B, { mat: slateBlockMat, accent: accentCoralMat });

  // ==========================================
  // CENTRAL CITADEL (Multi-tier Blocks & Ramps)
  // ==========================================
  // Tier 1 Main Central Deck (12 x 12, height 3.2)
  addBlock(-6, 0, -6, 6, 3.2, 6, { accent: accentCyanMat });
  // East & West wide ramps leading up to Central Deck
  addRamp(-14, -3.5, -6, 3.5, 0, 3.2, 'x+', accentCyanMat);
  addRamp(6, -3.5, 14, 3.5, 0, 3.2, 'x-', accentCyanMat);

  // Tier 2 Overlook Crown (6 x 6, height 6.4)
  addBlock(-3, 3.2, -3, 3, 6.4, 3, { mat: slateBlockMat, accent: accentGoldMat });
  // North & South ramps from Tier 1 to Tier 2
  addRamp(-2, 3, 2, 10, 3.2, 6.4, 'z-', accentGoldMat);
  addRamp(-2, -10, 2, -3, 3.2, 6.4, 'z+', accentGoldMat);
  // North & South extended bridges supporting those upper ramps
  addBlock(-3.5, 0, 6, 3.5, 3.2, 11, { accent: accentCyanMat });
  addBlock(-3.5, 0, -11, 3.5, 3.2, -6, { accent: accentCyanMat });

  // ==========================================
  // NORTH & SOUTH SKYWALK GALLERIES
  // ==========================================
  // North Gallery
  addBlock(-16, 0, -26, 16, 4.0, -20, { accent: accentCoralMat });
  addRamp(-25, -25, -16, -21, 0, 4.0, 'x+', accentCoralMat);
  addRamp(16, -25, 25, -21, 0, 4.0, 'x-', accentCoralMat);
  // North upper sniper perch
  addBlock(-5, 4.0, -25.5, 5, 6.8, -20.5, { mat: slateBlockMat, accent: accentGoldMat });
  addRamp(-11, -24.5, -5, -21.5, 4.0, 6.8, 'x+', accentGoldMat);

  // South Gallery
  addBlock(-16, 0, 20, 16, 4.0, 26, { accent: accentCoralMat });
  addRamp(-25, 21, -16, 25, 0, 4.0, 'x+', accentCoralMat);
  addRamp(16, 21, 25, 25, 0, 4.0, 'x-', accentCoralMat);
  // South upper perch
  addBlock(-5, 4.0, 20.5, 5, 6.8, 25.5, { mat: slateBlockMat, accent: accentGoldMat });
  addRamp(5, 21.5, 11, 24.5, 4.0, 6.8, 'x-', accentGoldMat);

  // ==========================================
  // EAST & WEST PARKOUR STEP BLOCKS & RAMPS
  // ==========================================
  // West Wing
  addBlock(-28, 0, -8, -22, 2.4, 8, { accent: accentCyanMat });
  addRamp(-35, -3, -28, 3, 0, 2.4, 'x+', accentCyanMat);
  addBlock(-26, 2.4, -7, -23, 5.2, -2, { mat: slateBlockMat, accent: accentGoldMat });
  addBlock(-26, 2.4, 2, -23, 5.2, 7, { mat: slateBlockMat, accent: accentGoldMat });

  // East Wing
  addBlock(22, 0, -8, 28, 2.4, 8, { accent: accentCyanMat });
  addRamp(28, -3, 35, 3, 0, 2.4, 'x-', accentCyanMat);
  addBlock(23, 2.4, -7, 26, 5.2, -2, { mat: slateBlockMat, accent: accentGoldMat });
  addBlock(23, 2.4, 2, 26, 5.2, 7, { mat: slateBlockMat, accent: accentGoldMat });

  // ==========================================
  // CORNER PARKOUR STAIRS / STEPPING BLOCKS & JUMP PADS
  // ==========================================
  // NW Stepping Stones -> Tower
  addBlock(-34, 0, -34, -29, 1.4, -29, { accent: accentCyanMat });
  addBlock(-28, 0, -36, -23, 2.8, -31, { accent: accentCyanMat });
  addBlock(-36, 0, -28, -31, 4.2, -23, { accent: accentCoralMat });
  addBlock(-36, 0, -38, -29, 5.6, -34.5, { mat: slateBlockMat, accent: accentGoldMat });

  // NE Ramp Run + High Block
  addRamp(24, -37, 36, -31, 0, 4.8, 'x+', accentCoralMat);
  addBlock(36, 0, -38, 42, 4.8, -30, { accent: accentCoralMat });
  addBlock(37, 4.8, -37, 41, 7.6, -31, { mat: slateBlockMat, accent: accentGoldMat });

  // SW Low Cover Arena + Ramp
  addBlock(-38, 0, 28, -32, 1.5, 33, { accent: accentCyanMat });
  addBlock(-30, 0, 32, -25, 2.6, 37, { accent: accentCyanMat });
  addRamp(-40, 20, -34, 28, 0, 3.6, 'z+', accentCoralMat);
  addBlock(-40, 0, 28, -34, 3.6, 36, { mat: slateBlockMat, accent: accentCoralMat });

  // SE Twin Monoliths & Bridge
  addBlock(28, 0, 28, 34, 3.4, 34, { accent: accentCyanMat });
  addBlock(36, 0, 28, 42, 3.4, 34, { accent: accentCyanMat });
  addBlock(34, 2.6, 29, 36, 3.4, 33, { mat: slateBlockMat }); // connecting bridge
  addRamp(28, 19, 34, 28, 0, 3.4, 'z+', accentCyanMat);

  // Mid-field cover blocks for dynamic movement & shooting
  addBlock(-17, 0, -14, -14, 1.8, -10, { accent: accentCoralMat });
  addBlock(14, 0, -14, 17, 1.8, -10, { accent: accentCoralMat });
  addBlock(-17, 0, 10, -14, 1.8, 14, { accent: accentCoralMat });
  addBlock(14, 0, 10, 17, 1.8, 14, { accent: accentCoralMat });

  // Tall architectural sunlit pillars (landmarks)
  const pillarPositions = [
    [-19, -19],
    [19, -19],
    [-19, 19],
    [19, 19],
  ];
  for (const [px, pz] of pillarPositions) {
    addBlock(px - 1.2, 0, pz - 1.2, px + 1.2, 11.5, pz + 1.2, {
      mat: slateBlockMat,
      accent: accentCyanMat,
    });
  }

  // Jump Pads placed strategically around the arena
  addJumpPad(-17, 0, 0, 18.0);
  addJumpPad(17, 0, 0, 18.0);
  addJumpPad(-31, 0, -31, 19.5);
  addJumpPad(31, 0, 39, 18.5);
  addJumpPad(0, 6.4, 0, 16.5); // Center crown super-launch!

  // ==========================================
  // SKYWARS SKY-LOBBY PLATFORM (y = 32.0)
  // ==========================================
  const SKY_Y = 32.0;
  // Main floating deck (16m x 16m, castShadow=false so sunlit arena stays bright)
  addBlock(-8, SKY_Y - 0.8, -8, 8, SKY_Y, 8, {
    mat: whiteBlockMat,
    accent: accentCyanMat,
    castShadow: false,
  });
  // Glowing glass-like sky rim ring beneath platform
  const skyHalo = new THREE.Mesh(
    new THREE.RingGeometry(8.5, 9.2, 32),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    })
  );
  skyHalo.rotation.x = Math.PI / 2;
  skyHalo.position.set(0, SKY_Y - 0.82, 0);
  scene.add(skyHalo);

  // 4 Corner Sky-Beacon Pillars with glowing gold caps (open drop gates on all 4 sides)
  const skyCorners = [
    [-7.4, -7.4],
    [7.4, -7.4],
    [-7.4, 7.4],
    [7.4, 7.4],
  ];
  for (const [cx, cz] of skyCorners) {
    addBlock(cx - 0.55, SKY_Y, cz - 0.55, cx + 0.55, SKY_Y + 2.8, cz + 0.55, {
      mat: slateBlockMat,
      accent: accentGoldMat,
      castShadow: false,
    });
  }

  // Central Sky-Spawn Beacon Disc + 4 Outward Drop-Gate Strips
  const centerBeacon = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.5, 0.1, 24),
    accentCyanMat
  );
  centerBeacon.position.set(0, SKY_Y + 0.05, 0);
  scene.add(centerBeacon);

  const dropGatePositions = [
    [0, SKY_Y + 0.03, -7.75, 5.2, 0.35],
    [0, SKY_Y + 0.03, 7.75, 5.2, 0.35],
    [-7.75, SKY_Y + 0.03, 0, 0.35, 5.2],
    [7.75, SKY_Y + 0.03, 0, 0.35, 5.2],
  ];
  for (const [gx, gy, gz, gw, gd] of dropGatePositions) {
    const gateStrip = new THREE.Mesh(
      new THREE.BoxGeometry(gw, 0.08, gd),
      accentCoralMat
    );
    gateStrip.position.set(gx, gy, gz);
    scene.add(gateStrip);
  }

  // ==========================================
  // INTERACTIVE FLOATING TARGET DRONES
  // ==========================================
  const targetCoords = [
    { x: 0, y: 8.6, z: -14, r: 0.72, color: 0xff5722, patrol: [6, 0, 0] },
    { x: 0, y: 8.6, z: 14, r: 0.72, color: 0xff5722, patrol: [-6, 0, 0] },
    { x: -16, y: 4.5, z: -12, r: 0.65, color: 0x06b6d4, patrol: [0, 1.2, 4] },
    { x: 16, y: 4.5, z: 12, r: 0.65, color: 0x06b6d4, patrol: [0, 1.2, -4] },
    { x: -24.5, y: 7.2, z: 0, r: 0.75, color: 0xfacc15, patrol: [0, 1.0, 5] },
    { x: 24.5, y: 7.2, z: 0, r: 0.75, color: 0xfacc15, patrol: [0, 1.0, -5] },
    { x: 0, y: 9.2, z: -23, r: 0.78, color: 0xff5722, patrol: [7, 0.8, 0] },
    { x: 0, y: 9.2, z: 23, r: 0.78, color: 0xff5722, patrol: [-7, 0.8, 0] },
    { x: -33, y: 8.0, z: -36, r: 0.8, color: 0x06b6d4, patrol: [3, 1.2, 0] },
    { x: 39, y: 9.8, z: -34, r: 0.8, color: 0x06b6d4, patrol: [0, 1.2, 3] },
  ];

  targetCoords.forEach((cfg, idx) => {
    const group = new THREE.Group();
    group.position.set(cfg.x, cfg.y, cfg.z);

    const coreMat = new THREE.MeshStandardMaterial({
      color: cfg.color,
      emissive: cfg.color,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.3,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(cfg.r, 1), coreMat);
    core.castShadow = true;
    core.userData.targetIndex = idx;
    group.add(core);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(cfg.r * 1.32, 0.06, 10, 28),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.4,
        roughness: 0.2,
      })
    );
    ring.userData.targetIndex = idx;
    group.add(ring);

    scene.add(group);
    shootableMeshes.push(core, ring);

    targets.push({
      id: idx,
      group,
      core,
      ring,
      basePos: new THREE.Vector3(cfg.x, cfg.y, cfg.z),
      patrol: new THREE.Vector3(...cfg.patrol),
      phase: idx * 0.9,
      alive: true,
      respawnTimer: 0,
      color: cfg.color,
    });
  });

  function updateArena(dt, elapsed) {
    // Animate jump pads
    for (const pad of jumpPadVisuals) {
      if (pad.pulse > 0) {
        pad.pulse = Math.max(0, pad.pulse - dt * 3.5);
      }
      const s = 1 + Math.sin(elapsed * 4) * 0.03 + pad.pulse * 0.25;
      pad.ring.scale.set(s, s, 1);
      pad.ring.position.y = pad.baseY + Math.sin(elapsed * 4) * 0.04 + pad.pulse * 0.25;
    }

    // Animate targets
    for (const t of targets) {
      if (!t.alive) {
        t.respawnTimer -= dt;
        if (t.respawnTimer <= 0) {
          t.alive = true;
          t.group.visible = true;
          t.group.scale.setScalar(0.1);
        }
        continue;
      }

      if (t.group.scale.x < 1) {
        const nextScale = Math.min(1, t.group.scale.x + dt * 5);
        t.group.scale.setScalar(nextScale);
      }

      const wave = Math.sin(elapsed * 1.4 + t.phase);
      t.group.position.copy(t.basePos).addScaledVector(t.patrol, wave);
      t.core.rotation.y += dt * 1.8;
      t.core.rotation.x += dt * 0.9;
      t.ring.rotation.x = elapsed * 2.2 + t.phase;
      t.ring.rotation.y = elapsed * 1.5;
    }
  }

  function triggerJumpPadVisual(pad) {
    for (const v of jumpPadVisuals) {
      if (Math.hypot(v.ring.position.x - pad.x, v.ring.position.z - pad.z) < 0.5) {
        v.pulse = 1;
        break;
      }
    }
  }

  // Tactical waypoints for AI navigation (ramps, high ground, cover pockets, jump pads)
  const tacticalNodes = [
    // Ground cover & flanks
    { x: -16, y: 0, z: -17, type: 'cover' },
    { x: 16, y: 0, z: -17, type: 'cover' },
    { x: -16, y: 0, z: 17, type: 'cover' },
    { x: 16, y: 0, z: 17, type: 'cover' },
    { x: -21, y: 0, z: -11, type: 'flank' },
    { x: 21, y: 0, z: -11, type: 'flank' },
    { x: -21, y: 0, z: 11, type: 'flank' },
    { x: 21, y: 0, z: 11, type: 'flank' },
    // Central ramp approaches & top decks (high ground)
    { x: -15.5, y: 0, z: 0, type: 'ramp_base' },
    { x: 15.5, y: 0, z: 0, type: 'ramp_base' },
    { x: -4.5, y: 3.2, z: 0, type: 'high' },
    { x: 4.5, y: 3.2, z: 0, type: 'high' },
    { x: 0, y: 3.2, z: -8, type: 'high' },
    { x: 0, y: 3.2, z: 8, type: 'high' },
    { x: 0, y: 6.4, z: 0, type: 'crown' },
    // North & South gallery ramps & perches
    { x: -26, y: 0, z: -23, type: 'ramp_base' },
    { x: 26, y: 0, z: -23, type: 'ramp_base' },
    { x: 0, y: 4.0, z: -23, type: 'high' },
    { x: -26, y: 0, z: 23, type: 'ramp_base' },
    { x: 26, y: 0, z: 23, type: 'ramp_base' },
    { x: 0, y: 4.0, z: 23, type: 'high' },
    // East & West wings
    { x: -36, y: 0, z: 0, type: 'ramp_base' },
    { x: -25, y: 2.4, z: 0, type: 'high' },
    { x: 36, y: 0, z: 0, type: 'ramp_base' },
    { x: 25, y: 2.4, z: 0, type: 'high' },
    // Jump pads
    { x: -17, y: 0, z: 0, type: 'jumppad' },
    { x: 17, y: 0, z: 0, type: 'jumppad' },
  ];

  return {
    shootableMeshes,
    worldMeshes,
    targets,
    tacticalNodes,
    updateArena,
    triggerJumpPadVisual,
  };
}
