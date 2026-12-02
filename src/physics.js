export class PhysicsWorld {
  constructor() {
    this.boxes = [];
    this.ramps = [];
    this.jumpPads = [];
  }

  addBox(minX, minY, minZ, maxX, maxY, maxZ) {
    this.boxes.push({ minX, minY, minZ, maxX, maxY, maxZ });
  }

  /**
   * dir: 'x+' (rises toward +X), 'x-' (rises toward -X), 'z+' (rises toward +Z), 'z-' (rises toward -Z)
   */
  addRamp(minX, minZ, maxX, maxZ, y0, y1, dir) {
    this.ramps.push({ minX, minZ, maxX, maxZ, y0, y1, dir });
  }

  addJumpPad(x, y, z, radius = 1.4, boostY = 17.5) {
    this.jumpPads.push({ x, y, z, radius, boostY });
  }

  getRampHeightAt(ramp, x, z) {
    let t = 0;
    if (ramp.dir === 'x+') {
      t = (x - ramp.minX) / (ramp.maxX - ramp.minX);
    } else if (ramp.dir === 'x-') {
      t = (ramp.maxX - x) / (ramp.maxX - ramp.minX);
    } else if (ramp.dir === 'z+') {
      t = (z - ramp.minZ) / (ramp.maxZ - ramp.minZ);
    } else if (ramp.dir === 'z-') {
      t = (ramp.maxZ - z) / (ramp.maxZ - ramp.minZ);
    }
    t = Math.max(0, Math.min(1, t));
    return ramp.y0 + (ramp.y1 - ramp.y0) * t;
  }

  /**
   * Resolves circle vs AABB in XZ plane. Returns push vector if overlapping.
   */
  resolveCircleXZ(x, z, radius, minX, minZ, maxX, maxZ) {
    const cx = Math.max(minX, Math.min(x, maxX));
    const cz = Math.max(minZ, Math.min(z, maxZ));
    const dx = x - cx;
    const dz = z - cz;
    const distSq = dx * dx + dz * dz;

    if (distSq >= radius * radius) return null;

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const push = radius - dist;
      return { x: (dx / dist) * push, z: (dz / dist) * push };
    }

    // Center is inside box; push out via nearest edge
    const left = x - minX;
    const right = maxX - x;
    const top = z - minZ;
    const bottom = maxZ - z;
    const minPen = Math.min(left, right, top, bottom);
    if (minPen === left) return { x: -(left + radius), z: 0 };
    if (minPen === right) return { x: right + radius, z: 0 };
    if (minPen === top) return { x: 0, z: -(top + radius) };
    return { x: 0, z: bottom + radius };
  }

  /**
   * Moves a cylinder character with smooth ramp climbing, step-up, wall sliding, and gravity.
   */
  stepCharacter(state, dt) {
    const { radius, height } = state;
    const STEP_HEIGHT = 0.45;
    const prevY = state.pos.y;
    const wasGrounded = state.grounded;

    // 1. Apply horizontal movement
    state.pos.x += state.vel.x * dt;
    state.pos.z += state.vel.z * dt;

    // 2. Horizontal collision passes (3 iterations for clean corner sliding at high speeds)
    for (let iter = 0; iter < 3; iter++) {
      const pBottom = state.pos.y;
      const pTop = pBottom + height;

      for (const box of this.boxes) {
        if (pBottom + STEP_HEIGHT < box.maxY && pTop > box.minY + 0.02) {
          const push = this.resolveCircleXZ(
            state.pos.x,
            state.pos.z,
            radius,
            box.minX,
            box.minZ,
            box.maxX,
            box.maxZ
          );
          if (push) {
            state.pos.x += push.x;
            state.pos.z += push.z;
          }
        }
      }

      for (const ramp of this.ramps) {
        if (pTop <= ramp.y0 + 0.02 || pBottom >= ramp.y1) continue;

        const cx = Math.max(ramp.minX, Math.min(state.pos.x, ramp.maxX));
        const cz = Math.max(ramp.minZ, Math.min(state.pos.z, ramp.maxZ));
        const dx = state.pos.x - cx;
        const dz = state.pos.z - cz;
        if (dx * dx + dz * dz >= radius * radius) continue;

        // Determine ramp surface height at the closest point of the player's body
        const rampH = this.getRampHeightAt(ramp, cx, cz);
        // Only treat as a horizontal wall if the slope at contact is too tall to step/walk onto
        if (rampH > pBottom + STEP_HEIGHT) {
          const push = this.resolveCircleXZ(
            state.pos.x,
            state.pos.z,
            radius,
            ramp.minX,
            ramp.minZ,
            ramp.maxX,
            ramp.maxZ
          );
          if (push) {
            state.pos.x += push.x;
            state.pos.z += push.z;
          }
        }
      }
    }

    // 3. Vertical movement & support detection
    state.pos.y += state.vel.y * dt;

    // Sample points across player's footprint to find highest valid floor/ramp support
    const sampleR = radius * 0.72;
    const sampleOffsets = [
      [0, 0],
      [sampleR, 0],
      [-sampleR, 0],
      [0, sampleR],
      [0, -sampleR],
      [sampleR * 0.7, sampleR * 0.7],
      [-sampleR * 0.7, sampleR * 0.7],
      [sampleR * 0.7, -sampleR * 0.7],
      [-sampleR * 0.7, -sampleR * 0.7],
    ];

    let bestSupportY = 0; // Main floor is at y = 0

    for (const [ox, oz] of sampleOffsets) {
      const sx = state.pos.x + ox;
      const sz = state.pos.z + oz;

      for (const box of this.boxes) {
        if (sx >= box.minX && sx <= box.maxX && sz >= box.minZ && sz <= box.maxZ) {
          if (box.maxY <= prevY + STEP_HEIGHT && box.maxY > bestSupportY) {
            bestSupportY = box.maxY;
          }
        }
      }

      for (const ramp of this.ramps) {
        if (sx >= ramp.minX && sx <= ramp.maxX && sz >= ramp.minZ && sz <= ramp.maxZ) {
          const rh = this.getRampHeightAt(ramp, sx, sz);
          if (rh <= prevY + STEP_HEIGHT + 0.15 && rh > bestSupportY) {
            bestSupportY = rh;
          }
        }
      }
    }

    // Ceiling check when moving upward
    if (state.vel.y > 0) {
      const newTop = state.pos.y + height;
      const oldTop = prevY + height;
      for (const box of this.boxes) {
        if (
          state.pos.x + radius * 0.7 > box.minX &&
          state.pos.x - radius * 0.7 < box.maxX &&
          state.pos.z + radius * 0.7 > box.minZ &&
          state.pos.z - radius * 0.7 < box.maxZ
        ) {
          if (oldTop <= box.minY + 0.08 && newTop > box.minY) {
            state.pos.y = box.minY - height;
            state.vel.y = 0;
          }
        }
      }
    }

    // Snap onto ground / ramp only for continuous gentle slopes (never teleport down off ledges)
    const snapDownDist = wasGrounded && state.vel.y <= 0 ? 0.24 : 0.04;
    if (
      state.vel.y <= 0 &&
      state.pos.y <= bestSupportY + snapDownDist &&
      state.pos.y >= bestSupportY - 0.6 &&
      prevY - bestSupportY <= 0.26
    ) {
      if (!wasGrounded && state.vel.y < -3.0) {
        state.justLandedSpeed = Math.abs(state.vel.y);
      }
      state.pos.y = bestSupportY;
      state.vel.y = 0;
      state.grounded = true;
    } else if (state.pos.y < bestSupportY) {
      // Prevent sinking below floor/ramp while still allowing upward jump velocity to clear steep ramps
      state.pos.y = bestSupportY;
      if (state.vel.y <= 0) {
        if (!wasGrounded && state.vel.y < -3.0) {
          state.justLandedSpeed = Math.abs(state.vel.y);
        }
        state.vel.y = 0;
        state.grounded = true;
      } else {
        state.grounded = false;
      }
    } else {
      state.grounded = false;
    }

    // Check jump pads
    for (const pad of this.jumpPads) {
      const dx = state.pos.x - pad.x;
      const dz = state.pos.z - pad.z;
      const dy = Math.abs(state.pos.y - pad.y);
      if (dx * dx + dz * dz <= (pad.radius + radius * 0.4) ** 2 && dy < 0.75) {
        state.vel.y = pad.boostY;
        state.grounded = false;
        state.hitJumpPad = pad;
        break;
      }
    }
  }
}
