import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  drag: number;
  r: number;
  g: number;
  b: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

class InstancedParticlePool {
  public readonly mesh: THREE.InstancedMesh;
  private slots: ParticleSlot[] = [];
  private cursor = 0;
  private readonly capacity: number;
  private readonly stretchVelocity: boolean;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    stretchVelocity = false
  ) {
    this.capacity = capacity;
    this.stretchVelocity = stretchVelocity;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = capacity;

    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < capacity; i++) {
      this.slots.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        life: 0,
        maxLife: 1,
        size: 0.1,
        gravity: 0,
        drag: 0,
        r: 1,
        g: 1,
        b: 1,
      });
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color.setRGB(1, 1, 1));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    maxLife: number,
    gravity: number,
    drag: number,
    hexColor: number
  ): void {
    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % this.capacity;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.rx = Math.random() * Math.PI * 2;
    slot.ry = Math.random() * Math.PI * 2;
    slot.rz = Math.random() * Math.PI * 2;
    slot.vrx = (Math.random() - 0.5) * 14;
    slot.vry = (Math.random() - 0.5) * 14;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.size = size;
    slot.gravity = gravity;
    slot.drag = drag;

    _color.setHex(hexColor);
    slot.r = _color.r;
    slot.g = _color.g;
    slot.b = _color.b;
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      dirty = true;

      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        _dummy.position.set(0, 0, -50);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      const damping = Math.exp(-s.drag * dt);
      s.vx *= damping;
      s.vy = s.vy * damping - s.gravity * dt;
      s.vz *= damping;

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      s.rx += s.vrx * dt;
      s.ry += s.vry * dt;

      const t = s.life / s.maxLife;
      const sc = s.size * Math.min(1, t * 1.45);

      _dummy.position.set(s.x, s.y, s.z);
      if (this.stretchVelocity) {
        const angle = Math.atan2(s.vy, s.vx);
        _dummy.rotation.set(0, 0, angle);
        _dummy.scale.set(sc * 2.6, sc * 0.55, sc * 0.55);
      } else {
        _dummy.rotation.set(s.rx, s.ry, s.rz);
        _dummy.scale.set(sc, sc, sc);
      }
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);

      _color.setRGB(s.r, s.g, s.b);
      this.mesh.setColorAt(i, _color);
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public clear(): void {
    _dummy.position.set(0, 0, -50);
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    for (let i = 0; i < this.capacity; i++) {
      this.slots[i].active = false;
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }
}

export class ParticleSystem {
  public readonly root = new THREE.Group();

  private debrisPool: InstancedParticlePool;
  private dustPool: InstancedParticlePool;
  private sparkPool: InstancedParticlePool;
  private glintPool: InstancedParticlePool;

  constructor(scene: THREE.Scene) {
    // 1. Chunky low-poly rock debris
    this.debrisPool = new InstancedParticlePool(
      new THREE.DodecahedronGeometry(0.18, 0),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.1,
      }),
      420,
      false
    );

    // 2. Pixel dust clouds
    this.dustPool = new InstancedParticlePool(
      new THREE.BoxGeometry(0.24, 0.24, 0.24),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.98,
        metalness: 0.0,
      }),
      280,
      false
    );

    // 3. Hot drilling sparks (unlit bright amber/white)
    this.sparkPool = new InstancedParticlePool(
      new THREE.BoxGeometry(0.14, 0.14, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      240,
      true
    );

    // 4. Mineral harvest glints (bright rising diamonds)
    this.glintPool = new InstancedParticlePool(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      120,
      false
    );

    this.root.add(
      this.debrisPool.mesh,
      this.dustPool.mesh,
      this.sparkPool.mesh,
      this.glintPool.mesh
    );
    scene.add(this.root);
  }

  /** Burst chunky rock fragments & dust when a voxel shatters */
  public emitVoxelBreak(
    wx: number,
    wy: number,
    colorHex: number,
    dirX: number,
    dirY: number,
    amountScale: number,
    isValuable: boolean
  ): void {
    const chunkCount = Math.max(1, Math.round((3 + Math.random() * 2) * amountScale));
    for (let i = 0; i < chunkCount; i++) {
      const spread = (Math.random() - 0.5) * 2.2;
      const speed = 2.4 + Math.random() * 4.5;
      const vx = -dirX * speed * 0.45 + Math.cos(spread * Math.PI) * speed;
      const vy = -dirY * speed * 0.35 + Math.sin(spread * Math.PI) * speed + 1.8;
      const vz = 0.5 + Math.random() * 1.4;
      this.debrisPool.spawn(
        wx + (Math.random() - 0.5) * 0.35,
        wy + (Math.random() - 0.5) * 0.35,
        0.55 + Math.random() * 0.3,
        vx,
        vy,
        vz,
        0.65 + Math.random() * 0.75,
        0.48 + Math.random() * 0.42,
        15.5,
        0.7,
        colorHex
      );
    }

    const dustCount = Math.max(1, Math.round(2 * amountScale));
    for (let i = 0; i < dustCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.7 + Math.random() * 1.8;
      this.dustPool.spawn(
        wx + (Math.random() - 0.5) * 0.4,
        wy + (Math.random() - 0.5) * 0.4,
        0.65,
        Math.cos(a) * sp,
        Math.sin(a) * sp + 0.4,
        0.3,
        0.95 + Math.random() * 0.9,
        0.42 + Math.random() * 0.35,
        -0.8,
        2.8,
        colorHex
      );
    }

    if (isValuable) {
      this.emitMineralPickup(wx, wy, colorHex, amountScale);
    }
  }

  /** Continuous grinding sparks and fine dust while drill touches rock */
  public emitGrindFeedback(
    tipX: number,
    tipY: number,
    dirX: number,
    dirY: number,
    materialColor: number,
    sparkChance: number,
    amountScale: number
  ): void {
    // Sparks spraying backwards tangentially off the bit
    if (Math.random() < sparkChance * Math.min(1.6, amountScale)) {
      const count = Math.max(1, Math.round(2 * amountScale));
      for (let i = 0; i < count; i++) {
        const backAngle = Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 1.65;
        const speed = 5.5 + Math.random() * 7.5;
        const sparkHex = Math.random() > 0.35 ? 0xfde047 : 0xfb923c;
        this.sparkPool.spawn(
          tipX + (Math.random() - 0.5) * 0.18,
          tipY + (Math.random() - 0.5) * 0.18,
          0.95,
          Math.cos(backAngle) * speed,
          Math.sin(backAngle) * speed + 1.0,
          (Math.random() - 0.5) * 1.2,
          0.7 + Math.random() * 0.65,
          0.16 + Math.random() * 0.18,
          12.0,
          1.4,
          sparkHex
        );
      }
    }

    // Fine pixel dust kicked back
    if (Math.random() < 0.55 * amountScale) {
      const backAngle = Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 1.2;
      const sp = 1.4 + Math.random() * 2.4;
      this.dustPool.spawn(
        tipX,
        tipY,
        0.75,
        Math.cos(backAngle) * sp,
        Math.sin(backAngle) * sp,
        0.2,
        0.65 + Math.random() * 0.65,
        0.3 + Math.random() * 0.28,
        -0.6,
        3.2,
        materialColor
      );
    }
  }

  /** Shimmering pickup burst when discovering & harvesting an ore/crystal/fossil/relic */
  public emitMineralPickup(wx: number, wy: number, colorHex: number, amountScale: number): void {
    const count = Math.max(4, Math.round(7 * amountScale));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 2.2 + Math.random() * 3.4;
      const c = i % 2 === 0 ? 0xfef08a : colorHex;
      this.glintPool.spawn(
        wx,
        wy,
        1.15,
        Math.cos(a) * sp,
        Math.sin(a) * sp + 2.4,
        0.35,
        0.85 + Math.random() * 0.75,
        0.55 + Math.random() * 0.4,
        -1.5,
        2.6,
        c
      );
    }
  }

  /** Subtle exhaust puffs from rear nozzles while thrusting */
  public emitExhaust(x: number, y: number, dirX: number, dirY: number): void {
    if (Math.random() > 0.45) return;
    this.dustPool.spawn(
      x + (Math.random() - 0.5) * 0.14,
      y + (Math.random() - 0.5) * 0.14,
      0.2,
      -dirX * (2.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.6,
      -dirY * (2.2 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.6,
      0,
      0.5 + Math.random() * 0.35,
      0.24 + Math.random() * 0.16,
      -0.4,
      3.5,
      0x525866
    );
  }

  public update(dt: number): void {
    this.debrisPool.update(dt);
    this.dustPool.update(dt);
    this.sparkPool.update(dt);
    this.glintPool.update(dt);
  }

  public clear(): void {
    this.debrisPool.clear();
    this.dustPool.clear();
    this.sparkPool.clear();
    this.glintPool.clear();
  }

  public dispose(): void {
    this.debrisPool.dispose();
    this.dustPool.dispose();
    this.sparkPool.dispose();
    this.glintPool.dispose();
  }
}
