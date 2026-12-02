import * as THREE from 'three';

/**
 * Builds an articulated, human-proportioned 3D character using pure PBR geometry (no textures).
 * Feet rest at y = 0, total height ~1.82m, facing -Z in local space.
 */
export function createHumanCharacter(accentColor = 0x0284c7) {
  const root = new THREE.Group();

  const suitLightMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.36,
    metalness: 0.12,
  });
  const suitMidMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.48,
    metalness: 0.28,
  });
  const suitDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.25,
    roughness: 0.2,
    metalness: 0.2,
  });

  const hitMeshes = [];

  // Body pivot at pelvis center (tilts forward during sprint or dive-gliding)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.94;
  root.add(bodyPivot);

  // Pelvis & Waist Belt
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.14, 0.16, 14), suitMidMat);
  pelvis.scale.set(1.08, 1, 0.76);
  pelvis.castShadow = true;
  pelvis.userData = { isHead: false };
  bodyPivot.add(pelvis);
  hitMeshes.push(pelvis);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.162, 0.045, 14), suitDarkMat);
  belt.scale.set(1.08, 1, 0.78);
  belt.position.y = 0.06;
  bodyPivot.add(belt);

  // Upper Torso Pivot (bends slightly with aim pitch)
  const upperBody = new THREE.Group();
  upperBody.position.y = 0.08;
  bodyPivot.add(upperBody);

  // Abdomen + Tapered Athletic Chest
  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.145, 0.18, 14), suitDarkMat);
  abdomen.scale.set(1.05, 1, 0.72);
  abdomen.position.y = 0.09;
  abdomen.castShadow = true;
  abdomen.userData = { isHead: false };
  upperBody.add(abdomen);
  hitMeshes.push(abdomen);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.162, 0.28, 16), suitLightMat);
  chest.scale.set(1.1, 1, 0.72);
  chest.position.y = 0.3;
  chest.castShadow = true;
  chest.userData = { isHead: false };
  upperBody.add(chest);
  hitMeshes.push(chest);

  // Sculpted chest armor plate & glowing sternum core
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.24), suitLightMat);
  chestPlate.position.set(0, 0.33, -0.02);
  chestPlate.castShadow = true;
  chestPlate.userData = { isHead: false };
  upperBody.add(chestPlate);
  hitMeshes.push(chestPlate);

  const chestCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), accentMat);
  chestCore.position.set(0, 0.34, -0.145);
  upperBody.add(chestCore);

  // Back spine pack
  const spinePack = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.08), suitDarkMat);
  spinePack.position.set(0, 0.32, 0.14);
  spinePack.castShadow = true;
  upperBody.add(spinePack);

  // Elytra Glider Wings attached to upper back
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: accentColor,
    emissiveIntensity: 0.75,
    transparent: true,
    opacity: 0.88,
    roughness: 0.2,
    side: THREE.DoubleSide,
  });
  const wingsGroup = new THREE.Group();
  wingsGroup.position.set(0, 0.36, 0.18);
  wingsGroup.visible = false;

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.lineTo(1.12, -0.22);
  wingShape.lineTo(0.88, -0.62);
  wingShape.lineTo(0.08, -0.34);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.02, bevelEnabled: false });

  const wingR = new THREE.Mesh(wingGeo, wingMat);
  wingR.rotation.set(-1.35, 0, -0.1);
  wingsGroup.add(wingR);

  const wingL = new THREE.Mesh(wingGeo, wingMat);
  wingL.scale.x = -1;
  wingL.rotation.set(-1.35, 0, 0.1);
  wingsGroup.add(wingL);
  upperBody.add(wingsGroup);

  // Neck + Sculpted Human Head & Curved Visor
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.45;
  upperBody.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.1, 12), suitDarkMat);
  neck.position.y = 0.04;
  headGroup.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 14), suitLightMat);
  cranium.scale.set(0.92, 1.06, 1.02);
  cranium.position.y = 0.19;
  cranium.castShadow = true;
  cranium.userData = { isHead: true };
  headGroup.add(cranium);
  hitMeshes.push(cranium);

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.068, 0.1, 12), suitMidMat);
  jaw.scale.set(0.9, 1, 1.04);
  jaw.position.set(0, 0.13, -0.02);
  jaw.userData = { isHead: true };
  headGroup.add(jaw);
  hitMeshes.push(jaw);

  // Sleek curved wraparound glowing visor facing -Z
  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.122, 0.118, 0.055, 18, 1, true, Math.PI - 0.95, 1.9),
    accentMat
  );
  visor.position.set(0, 0.195, -0.015);
  visor.userData = { isHead: true };
  headGroup.add(visor);
  hitMeshes.push(visor);

  // Ear communication pods
  const earL = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12), suitDarkMat);
  earL.rotation.z = Math.PI / 2;
  earL.position.set(-0.12, 0.19, 0);
  headGroup.add(earL);
  const earR = earL.clone();
  earR.position.x = 0.12;
  headGroup.add(earR);

  // Helper to build articulated limb segments
  function buildLeg(sideSign) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(sideSign * 0.105, -0.04, 0);
    bodyPivot.add(hipPivot);

    const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), suitDarkMat);
    hipPivot.add(hipJoint);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.064, 0.4, 12), suitMidMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    thigh.userData = { isHead: false };
    hipPivot.add(thigh);
    hitMeshes.push(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.y = -0.42;
    hipPivot.add(kneePivot);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), suitLightMat);
    kneePivot.add(knee);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.048, 0.38, 12), suitLightMat);
    shin.position.y = -0.2;
    shin.castShadow = true;
    shin.userData = { isHead: false };
    kneePivot.add(shin);
    hitMeshes.push(shin);

    // Boot / Foot
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.12, 6, 10), suitDarkMat);
    foot.rotation.x = Math.PI / 2;
    foot.position.set(0, -0.43, -0.04);
    foot.castShadow = true;
    kneePivot.add(foot);

    return { hipPivot, kneePivot };
  }

  function buildArm(sideSign) {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(sideSign * 0.245, 0.4, 0);
    upperBody.add(shoulderPivot);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), suitLightMat);
    shoulderPivot.add(shoulder);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.26, 12), suitMidMat);
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    upperArm.userData = { isHead: false };
    shoulderPivot.add(upperArm);
    hitMeshes.push(upperArm);

    const elbowPivot = new THREE.Group();
    elbowPivot.position.y = -0.27;
    shoulderPivot.add(elbowPivot);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), suitDarkMat);
    elbowPivot.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.25, 12), suitLightMat);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    forearm.userData = { isHead: false };
    elbowPivot.add(forearm);
    hitMeshes.push(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), suitDarkMat);
    hand.position.y = -0.27;
    elbowPivot.add(hand);

    return { shoulderPivot, elbowPivot, hand };
  }

  const legL = buildLeg(-1);
  const legR = buildLeg(1);
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // Weapon held by right arm
  const weaponGroup = new THREE.Group();
  const wBody = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.44), suitDarkMat);
  wBody.position.set(0, -0.02, -0.18);
  weaponGroup.add(wBody);
  const wBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.3, 10), suitLightMat);
  wBarrel.rotation.x = Math.PI / 2;
  wBarrel.position.set(0, 0.005, -0.45);
  weaponGroup.add(wBarrel);
  const wCore = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.02, 0.24), accentMat);
  wCore.position.set(0, 0.01, -0.2);
  weaponGroup.add(wCore);
  armR.hand.add(weaponGroup);

  return {
    root,
    bodyPivot,
    upperBody,
    headGroup,
    wingsGroup,
    legL,
    legR,
    armL,
    armR,
    weaponGroup,
    suitLightMat,
    accentMat,
    hitMeshes,
    stridePhase: 0,
  };
}

/**
 * Animates the articulated human model based on speed, airborne/gliding state, and aim pitch.
 */
export function animateHumanCharacter(model, dt, { speed = 0, grounded = true, isGliding = false, pitch = 0 }) {
  const { bodyPivot, upperBody, headGroup, wingsGroup, legL, legR, armL, armR, weaponGroup } = model;

  wingsGroup.visible = Boolean(isGliding);

  if (isGliding && !grounded) {
    // Skydiving / Elytra streamlined pose
    bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, -1.05, 1 - Math.exp(-10 * dt));
    bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, 0.98, 1 - Math.exp(-10 * dt));
    upperBody.rotation.x = THREE.MathUtils.lerp(upperBody.rotation.x, 0.15, 1 - Math.exp(-10 * dt));
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, 0.65, 1 - Math.exp(-10 * dt));

    legL.hipPivot.rotation.x = THREE.MathUtils.lerp(legL.hipPivot.rotation.x, -0.18, 1 - Math.exp(-8 * dt));
    legR.hipPivot.rotation.x = THREE.MathUtils.lerp(legR.hipPivot.rotation.x, -0.12, 1 - Math.exp(-8 * dt));
    legL.kneePivot.rotation.x = THREE.MathUtils.lerp(legL.kneePivot.rotation.x, 0.28, 1 - Math.exp(-8 * dt));
    legR.kneePivot.rotation.x = THREE.MathUtils.lerp(legR.kneePivot.rotation.x, 0.22, 1 - Math.exp(-8 * dt));

    armL.shoulderPivot.rotation.set(-0.35, 0, -0.45);
    armR.shoulderPivot.rotation.set(-0.35, 0, 0.45);
    armL.elbowPivot.rotation.x = 0.2;
    armR.elbowPivot.rotation.x = 0.2;
    weaponGroup.rotation.x = -0.3;
    return;
  }

  // Upright / sprinting lean
  const moveFactor = Math.min(1, speed / 8.5);
  const targetLean = grounded ? -moveFactor * 0.13 : -0.06;
  bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, targetLean, 1 - Math.exp(-12 * dt));

  if (!grounded) {
    // Athletic jump pose
    bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, 0.96, 1 - Math.exp(-12 * dt));
    legL.hipPivot.rotation.x = THREE.MathUtils.lerp(legL.hipPivot.rotation.x, 0.45, 1 - Math.exp(-10 * dt));
    legL.kneePivot.rotation.x = THREE.MathUtils.lerp(legL.kneePivot.rotation.x, -0.75, 1 - Math.exp(-10 * dt));
    legR.hipPivot.rotation.x = THREE.MathUtils.lerp(legR.hipPivot.rotation.x, -0.32, 1 - Math.exp(-10 * dt));
    legR.kneePivot.rotation.x = THREE.MathUtils.lerp(legR.kneePivot.rotation.x, -0.25, 1 - Math.exp(-10 * dt));
  } else if (speed > 0.35) {
    // Natural walk / sprint stride
    model.stridePhase += dt * (3.2 + speed * 1.15);
    const s = Math.sin(model.stridePhase);
    const c = Math.cos(model.stridePhase);
    const amp = 0.28 + moveFactor * 0.44;

    bodyPivot.position.y = 0.94 + Math.abs(c) * 0.032 * moveFactor;

    legL.hipPivot.rotation.x = s * amp;
    legR.hipPivot.rotation.x = -s * amp;
    // Knee bends backward (negative X in -Z facing frame) when leg swings back/lifts
    legL.kneePivot.rotation.x = -Math.max(0, -c) * (0.45 + moveFactor * 0.55);
    legR.kneePivot.rotation.x = -Math.max(0, c) * (0.45 + moveFactor * 0.55);
  } else {
    // Relaxed idle stance
    bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, 0.94, 1 - Math.exp(-12 * dt));
    legL.hipPivot.rotation.x = THREE.MathUtils.lerp(legL.hipPivot.rotation.x, 0.04, 1 - Math.exp(-10 * dt));
    legR.hipPivot.rotation.x = THREE.MathUtils.lerp(legR.hipPivot.rotation.x, -0.04, 1 - Math.exp(-10 * dt));
    legL.kneePivot.rotation.x = THREE.MathUtils.lerp(legL.kneePivot.rotation.x, -0.06, 1 - Math.exp(-10 * dt));
    legR.kneePivot.rotation.x = THREE.MathUtils.lerp(legR.kneePivot.rotation.x, -0.04, 1 - Math.exp(-10 * dt));
  }

  // Head & Aim Pitch tracking
  const clampedPitch = THREE.MathUtils.clamp(pitch, -0.9, 0.9);
  upperBody.rotation.x = clampedPitch * 0.25;
  headGroup.rotation.x = clampedPitch * 0.65;

  // Arms aiming weapon cleanly forward
  armR.shoulderPivot.rotation.set(0.95 + clampedPitch * 0.7, 0.14, 0.06);
  armR.elbowPivot.rotation.set(0.45, 0, 0);
  weaponGroup.rotation.set(-1.35, -0.1, 0);

  // Left support arm reaching toward weapon grip + subtle stride swing
  const armBob = grounded && speed > 0.35 ? Math.sin(model.stridePhase) * 0.08 * moveFactor : 0;
  armL.shoulderPivot.rotation.set(0.85 + clampedPitch * 0.65 + armBob, -0.45, -0.15);
  armL.elbowPivot.rotation.set(0.62, 0.2, 0);
}
