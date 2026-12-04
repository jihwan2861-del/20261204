import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DrillCraft } from './drillModel';
import { ParticleSystem } from './particles';
import { PixelDitherPass } from './pixelPass';
import { SoundEngine } from './sound';
import {
  DigMode,
  GameConfig,
  getStratumName,
  HudTelemetry,
  MATERIALS,
  MaterialType,
  SoundCategory,
} from './types';
import { GRID_H, GRID_W, VOXEL_SIZE, VoxelBreakEvent, VoxelWorld } from './world';

const _tipPos = new THREE.Vector3();
const _bgColor = new THREE.Color();
const _surfaceSky = new THREE.Color(0x1b2436);
const _undergroundDark = new THREE.Color(0x090b12);
const _crystalDark = new THREE.Color(0x0b0b18);
const _magmaDark = new THREE.Color(0x160a09);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class DeepDrillEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private pixelPass: PixelDitherPass;
  private isSoftwareGl: boolean;

  private world: VoxelWorld;
  private craft: DrillCraft;
  private particles: ParticleSystem;
  private sound: SoundEngine;

  // Lighting references for smooth depth atmosphere transition
  private hemiLight: THREE.HemisphereLight;
  private surfaceDirLight: THREE.DirectionalLight;
  private cursorReticle: THREE.Group;

  // Game state
  private mode: DigMode;
  private config: GameConfig;
  private onTelemetry: (t: HudTelemetry) => void;

  private px = 0;
  private py = 2.6;
  private vx = 0;
  private vy = 0;
  private angle = -Math.PI * 0.5; // Facing down toward soil initially
  private camX = 0;
  private camY = -1.5;

  // Input state (mouse-only)
  private mouseNdcX = 0;
  private mouseNdcY = -0.35;
  private cursorWorldX = 0;
  private cursorWorldY = -3.0;
  private isMouseDown = false;
  private hasPointerMoved = false;

  // Tactile feedback timers
  private shakeTrauma = 0;
  private breakthroughBoost = 0;
  private prevResistance = 0;
  private isDrilling = false;
  private drillIntensity = 0;
  private activeSoundCategory: SoundCategory = 'rock';
  private activeHardness = 1.0;

  // Stats & HUD throttling
  private mineralsFound = 0;
  private voxelsDestroyed = 0;
  private lastDiscovery: { name: string; color: string; id: number } | null = null;
  private discoveryCounter = 0;
  private hudTimer = 0;
  private elapsed = 0;
  private frustumHeight = 16.5;

  // Loop lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();

  constructor(
    container: HTMLElement,
    initialMode: DigMode,
    initialConfig: GameConfig,
    onTelemetry: (t: HudTelemetry) => void
  ) {
    this.container = container;
    this.mode = initialMode;
    this.config = { ...initialConfig };
    this.onTelemetry = onTelemetry;
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // Crisp Nearest-Filtered pixel shader look
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'crosshair';
    this.renderer.domElement.style.imageRendering = 'pixelated';
    container.appendChild(this.renderer.domElement);

    // Scene & Studio Environment Map (RoomEnvironment for crisp metallic highlights on drill)
    this.scene = new THREE.Scene();
    this.scene.background = _surfaceSky.clone();
    this.scene.fog = new THREE.FogExp2(0x0b0e16, 0.015);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.28;
    pmrem.dispose();

    // 2.5D Orthographic Camera (slight elevated pitch to expose 3D voxel top & front bevel depth)
    const aspect = width / height;
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumHeight * aspect) / 2,
      (this.frustumHeight * aspect) / 2,
      this.frustumHeight / 2,
      -this.frustumHeight / 2,
      0.1,
      100
    );
    this.camera.position.set(0, -0.5, 28);
    this.camera.lookAt(0, -1.5, 0);

    // Low-res NearestFilter + Bayer 4x4 dithering pass
    this.pixelPass = new PixelDitherPass(width, height, this.config.pixelResolution);

    // Balanced lighting rig (fades smoothly as craft descends underground)
    this.hemiLight = new THREE.HemisphereLight(0x8fa9cc, 0x1b1614, 0.85);
    this.scene.add(this.hemiLight);

    this.surfaceDirLight = new THREE.DirectionalLight(0xffebd2, 1.35);
    this.surfaceDirLight.position.set(14, 24, 18);
    this.scene.add(this.surfaceDirLight);

    // World, Drill Craft, Particles, Sound
    const initialSeed = Math.floor(100000 + Math.random() * 899999);
    this.world = new VoxelWorld(initialSeed);
    this.scene.add(this.world.root);

    this.craft = new DrillCraft(this.scene);
    this.craft.setLightRange(this.config.lightRange);

    this.particles = new ParticleSystem(this.scene);
    this.sound = new SoundEngine();

    // Subtle 3D world-space cursor reticle
    this.cursorReticle = this.createCursorReticle();
    this.scene.add(this.cursorReticle);

    this.resetCraftToSurface();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitTelemetry();
    this.startLoop();
  }

  private createCursorReticle(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.72,
      depthTest: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.31, 16), mat);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.06, 8), mat);
    group.add(ring, dot);
    group.position.z = 1.4;
    group.renderOrder = 20;
    return group;
  }

  private resetCraftToSurface(): void {
    const surfY = this.world.getSurfaceWorldY(0);
    this.px = 0;
    this.py = surfY + 2.2;
    this.vx = 0;
    this.vy = 0;
    this.angle = -Math.PI * 0.5;
    this.camX = 0;
    this.camY = surfY - 1.5;
    this.shakeTrauma = 0;
    this.breakthroughBoost = 0;
    this.prevResistance = 0;
    this.craft.root.position.set(this.px, this.py, 0.12);
    this.craft.root.rotation.z = this.angle;
  }

  public setMode(mode: DigMode): void {
    this.mode = mode;
    if (mode !== 'A') {
      this.world.setMacroBlockOverlay(false, 0, 0, 0);
    }
  }

  public updateConfig(next: GameConfig): void {
    const prevPixel = this.config.pixelResolution;
    const prevLight = this.config.lightRange;
    this.config = { ...next };

    if (prevPixel !== next.pixelResolution) {
      this.pixelPass.setSize(
        this.container.clientWidth,
        this.container.clientHeight,
        next.pixelResolution
      );
    }
    if (prevLight !== next.lightRange) {
      this.craft.setLightRange(next.lightRange);
    }
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public resetTerrain(): void {
    this.world.generate(this.world.seed);
    this.particles.clear();
    this.mineralsFound = 0;
    this.voxelsDestroyed = 0;
    this.lastDiscovery = null;
    this.resetCraftToSurface();
    this.emitTelemetry();
  }

  public generateNewWorld(): void {
    const newSeed = Math.floor(100000 + Math.random() * 899999);
    this.world.generate(newSeed);
    this.particles.clear();
    this.mineralsFound = 0;
    this.voxelsDestroyed = 0;
    this.lastDiscovery = null;
    this.resetCraftToSurface();
    this.emitTelemetry();
  }

  private handlePointerMove = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.mouseNdcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNdcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    this.hasPointerMoved = true;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.handlePointerMove(e);
    this.isMouseDown = true;
    this.sound.unlock();
  };

  private handlePointerUp = (): void => {
    this.isMouseDown = false;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;

    this.camera.left = (-this.frustumHeight * aspect) / 2;
    this.camera.right = (this.frustumHeight * aspect) / 2;
    this.camera.top = this.frustumHeight / 2;
    this.camera.bottom = -this.frustumHeight / 2;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
    this.pixelPass.setSize(width, height, this.config.pixelResolution);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('blur', this.handlePointerUp);
    window.addEventListener('resize', this.handleResize);
  }

  private updateCursorWorld(): void {
    if (!this.hasPointerMoved) {
      this.cursorWorldX = this.px;
      this.cursorWorldY = this.py - 4.0;
    } else {
      const halfW = (this.camera.right - this.camera.left) * 0.5;
      const halfH = (this.camera.top - this.camera.bottom) * 0.5;
      this.cursorWorldX = this.camera.position.x + this.mouseNdcX * halfW;
      this.cursorWorldY = this.camera.position.y - 0.8 + this.mouseNdcY * halfH;
    }
    this.cursorReticle.position.set(this.cursorWorldX, this.cursorWorldY, 1.4);
    const pulse = this.isMouseDown ? 0.82 : 1.0;
    this.cursorReticle.scale.setScalar(pulse);
  }

  private normalizeAngle(a: number): number {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  private onVoxelBroken(ev: VoxelBreakEvent, dirX: number, dirY: number): void {
    const spec = MATERIALS[ev.material];
    this.voxelsDestroyed++;
    this.particles.emitVoxelBreak(
      ev.worldX,
      ev.worldY,
      spec.color,
      dirX,
      dirY,
      this.config.debrisAmount,
      spec.valuable
    );
    this.sound.playBreak(spec.sound, spec.valuable);
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + 0.08 * spec.hardness);

    if (spec.valuable) {
      this.mineralsFound++;
      this.discoveryCounter++;
      this.lastDiscovery = {
        name: spec.name,
        color: '#' + spec.color.toString(16).padStart(6, '0'),
        id: this.discoveryCounter,
      };
    }
  }

  /**
   * Resolve circle-vs-voxel-grid collisions so the craft never clips inside solid blocks.
   */
  private resolveCollisions(hullRadius: number): boolean {
    let collided = false;
    const minGx = this.world.worldToGridX(this.px - hullRadius - VOXEL_SIZE);
    const maxGx = this.world.worldToGridX(this.px + hullRadius + VOXEL_SIZE);
    const minGy = this.world.worldToGridY(this.py + hullRadius + VOXEL_SIZE);
    const maxGy = this.world.worldToGridY(this.py - hullRadius - VOXEL_SIZE);

    const half = VOXEL_SIZE * 0.5;
    for (let iter = 0; iter < 2; iter++) {
      for (let gy = minGy; gy <= maxGy; gy++) {
        for (let gx = minGx; gx <= maxGx; gx++) {
          if (!this.world.isSolid(gx, gy)) continue;
          const bx = this.world.gridToWorldX(gx);
          const by = this.world.gridToWorldY(gy);

          const closestX = Math.max(bx - half, Math.min(this.px, bx + half));
          const closestY = Math.max(by - half, Math.min(this.py, by + half));
          const dx = this.px - closestX;
          const dy = this.py - closestY;
          const distSq = dx * dx + dy * dy;

          if (distSq < hullRadius * hullRadius) {
            collided = true;
            const dist = Math.sqrt(distSq);
            if (dist > 0.0001) {
              const overlap = hullRadius - dist;
              const nx = dx / dist;
              const ny = dy / dist;
              this.px += nx * overlap;
              this.py += ny * overlap;

              // Cancel inward velocity component along wall normal
              const vn = this.vx * nx + this.vy * ny;
              if (vn < 0) {
                this.vx -= nx * vn * 0.85;
                this.vy -= ny * vn * 0.85;
              }
            } else {
              this.py += hullRadius * 0.5;
            }
          }
        }
      }
    }

    // Clamp inside world horizontal & sky ceiling bounds
    const maxWorldX = (GRID_W / 2 - 3.5) * VOXEL_SIZE;
    this.px = Math.max(-maxWorldX, Math.min(maxWorldX, this.px));
    this.py = Math.max(-(GRID_H - 4.5) * VOXEL_SIZE, Math.min(10.5, this.py));
    return collided;
  }

  private stepSimulation(dt: number): void {
    this.elapsed += dt;
    this.updateCursorWorld();

    const toX = this.cursorWorldX - this.px;
    const toY = this.cursorWorldY - this.py;
    const distToCursor = Math.hypot(toX, toY);
    const desiredAngle = distToCursor > 0.08 ? Math.atan2(toY, toX) : this.angle;

    // Smoothly turn craft toward cursor
    const turnScale = this.mode === 'C' && this.isDrilling ? 0.52 : 1.0;
    const angleDiff = this.normalizeAngle(desiredAngle - this.angle);
    const maxTurn = this.config.turnSpeed * turnScale * dt;
    if (Math.abs(angleDiff) <= maxTurn) {
      this.angle = desiredAngle;
    } else {
      this.angle += Math.sign(angleDiff) * maxTurn;
    }

    const dirX = Math.cos(this.angle);
    const dirY = Math.sin(this.angle);
    const wantsMove = this.isMouseDown && distToCursor > 0.28;

    this.isDrilling = false;
    this.drillIntensity = 0;

    // Decay breakthrough acceleration surge
    this.breakthroughBoost = THREE.MathUtils.damp(this.breakthroughBoost, 0, 8.5, dt);

    if (this.mode === 'A') {
      this.stepModeA(dt, dirX, dirY, wantsMove, distToCursor);
    } else if (this.mode === 'B') {
      this.stepModeB(dt, dirX, dirY, wantsMove, distToCursor);
    } else {
      this.stepModeC(dt, dirX, dirY, wantsMove, distToCursor);
    }

    // Rear thruster exhaust when moving
    if (wantsMove) {
      this.particles.emitExhaust(
        this.px - dirX * 1.05,
        this.py - dirY * 1.05,
        dirX,
        dirY
      );
    }

    // Update craft transform & mechanical animations
    this.craft.root.position.set(this.px, this.py, 0.14);
    this.craft.root.rotation.z = this.angle;
    const vibMultiplier = this.mode === 'C' ? 1.55 : this.mode === 'A' ? 1.15 : 0.78;
    this.craft.updateVisuals(
      dt,
      wantsMove,
      this.isDrilling,
      this.drillIntensity,
      vibMultiplier,
      this.elapsed
    );

    // Update sound engine
    this.sound.updateContinuous(
      wantsMove,
      this.isDrilling,
      this.activeHardness,
      this.activeSoundCategory
    );

    // Rebuild only chunks whose voxels changed this frame
    this.world.updateDirtyChunks();

    // Update object-pooled particles
    this.particles.update(dt);

    // Smooth camera tracking + damped trauma shake
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.6);
    const shakeMag =
      this.shakeTrauma * this.shakeTrauma * 0.42 * this.config.cameraShake;
    const shakeX = (Math.sin(this.elapsed * 71) + Math.cos(this.elapsed * 113)) * 0.5 * shakeMag;
    const shakeY = (Math.cos(this.elapsed * 83) + Math.sin(this.elapsed * 97)) * 0.5 * shakeMag;

    // Subtle look-ahead toward cursor for natural subterranean visibility
    const lookAheadX = dirX * 1.35;
    const lookAheadY = dirY * 1.15;
    this.camX = THREE.MathUtils.damp(this.camX, this.px + lookAheadX, 5.2, dt);
    this.camY = THREE.MathUtils.damp(this.camY, this.py + lookAheadY, 5.2, dt);

    this.camera.position.set(this.camX + shakeX, this.camY + 0.8 + shakeY, 28);
    this.camera.lookAt(this.camX + shakeX, this.camY + shakeY, 0);

    // Frustum-cull distant chunks
    const halfW = (this.camera.right - this.camera.left) * 0.5;
    const halfH = (this.camera.top - this.camera.bottom) * 0.5;
    this.world.updateChunkVisibility(this.camX, this.camY, halfW, halfH);

    // Smooth subterranean atmosphere lighting by depth
    this.updateDepthAtmosphere();

    // Throttled HUD update (~12 Hz)
    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitTelemetry();
    }
  }

  /**
   * MODE A — Block Digging (2x2 aligned square macro-blocks with progressive crack overlay)
   */
  private stepModeA(
    dt: number,
    dirX: number,
    dirY: number,
    wantsMove: boolean,
    distToCursor: number
  ): void {
    const hullRadius = 0.46;
    const speed = this.config.moveSpeed + this.breakthroughBoost;

    // Find macro block directly ahead of drill tip
    const probeDist = 0.82 + this.config.digRadius * 0.35;
    let targetMx = -1;
    let targetMy = -1;
    let foundSolid = false;

    for (let step = 0.45; step <= probeDist; step += 0.25) {
      const sx = this.px + dirX * step;
      const sy = this.py + dirY * step;
      const gx = this.world.worldToGridX(sx);
      const gy = this.world.worldToGridY(sy);
      if (this.world.isSolid(gx, gy)) {
        targetMx = Math.floor(gx / 2);
        targetMy = Math.floor(gy / 2);
        foundSolid = true;
        break;
      }
    }

    if (wantsMove) {
      const moveFactor = Math.min(1, distToCursor / 1.1);
      const targetVx = dirX * speed * moveFactor;
      const targetVy = dirY * speed * moveFactor;
      this.vx = THREE.MathUtils.damp(this.vx, targetVx, 16, dt);
      this.vy = THREE.MathUtils.damp(this.vy, targetVy, 16, dt);
    } else {
      this.vx = THREE.MathUtils.damp(this.vx, 0, 18, dt);
      this.vy = THREE.MathUtils.damp(this.vy, 0, 18, dt);
    }

    // Move & resolve against unbroken blocks
    this.px += this.vx * dt;
    this.py += this.vy * dt;
    this.resolveCollisions(hullRadius);

    // Apply block mining damage when pushing into a macro block
    if (foundSolid && targetMx >= 0 && targetMy >= 0) {
      if (wantsMove) {
        const dmg = this.config.digSpeed * 1.45 * dt;
        const result = this.world.damageMacroBlock(
          targetMx,
          targetMy,
          dmg,
          this.config.terrainHardness
        );

        const spec = MATERIALS[result.dominantMat];
        if (result.dominantMat !== MaterialType.EMPTY) {
          this.isDrilling = true;
          this.drillIntensity = Math.min(1.6, spec.hardness);
          this.activeSoundCategory = spec.sound;
          this.activeHardness = spec.hardness;

          this.craft.getTipWorldPosition(_tipPos);
          this.particles.emitGrindFeedback(
            _tipPos.x,
            _tipPos.y,
            dirX,
            dirY,
            spec.color,
            spec.sparkChance,
            this.config.debrisAmount
          );
          this.shakeTrauma = Math.max(this.shakeTrauma, 0.14 * spec.hardness);
        }

        if (result.broken.length > 0) {
          for (const ev of result.broken) {
            this.onVoxelBroken(ev, dirX, dirY);
          }
          // Breakthrough acceleration lunge right into the cleared square block!
          this.breakthroughBoost = Math.min(7.5, this.config.moveSpeed * 0.62);
          this.vx += dirX * this.breakthroughBoost * 0.55;
          this.vy += dirY * this.breakthroughBoost * 0.55;
          this.sound.playBreakthrough();
          this.world.setMacroBlockOverlay(false, 0, 0, 0);
        } else {
          this.world.setMacroBlockOverlay(true, targetMx, targetMy, result.progress);
        }
      } else {
        // Show subtle target highlight frame when aiming at block without clicking
        this.world.setMacroBlockOverlay(true, targetMx, targetMy, 0);
      }
    } else {
      this.world.setMacroBlockOverlay(false, 0, 0, 0);
    }
  }

  /**
   * MODE B — Free Carving (fluid circular fine-voxel tunnel carving with rich particle spray)
   */
  private stepModeB(
    dt: number,
    dirX: number,
    dirY: number,
    wantsMove: boolean,
    distToCursor: number
  ): void {
    this.world.setMacroBlockOverlay(false, 0, 0, 0);

    const hullRadius = 0.45;
    const carveRadius = Math.max(0.76, this.config.digRadius);
    const tipX = this.px + dirX * 0.72;
    const tipY = this.py + dirY * 0.72;

    let hitCount = 0;
    let avgHardness = 0;
    let dominantMat = MaterialType.EMPTY;

    if (wantsMove) {
      const minGx = this.world.worldToGridX(tipX - carveRadius - VOXEL_SIZE);
      const maxGx = this.world.worldToGridX(tipX + carveRadius + VOXEL_SIZE);
      const minGy = this.world.worldToGridY(tipY + carveRadius + VOXEL_SIZE);
      const maxGy = this.world.worldToGridY(tipY - carveRadius - VOXEL_SIZE);

      for (let gy = minGy; gy <= maxGy; gy++) {
        for (let gx = minGx; gx <= maxGx; gx++) {
          const mat = this.world.getCell(gx, gy);
          if (mat === MaterialType.EMPTY) continue;
          const wx = this.world.gridToWorldX(gx);
          const wy = this.world.gridToWorldY(gy);
          const d = Math.hypot(wx - tipX, wy - tipY);
          if (d > carveRadius) continue;

          hitCount++;
          const spec = MATERIALS[mat];
          avgHardness += spec.hardness;
          if (dominantMat === MaterialType.EMPTY || spec.valuable) dominantMat = mat;

          // Center of brush cuts fastest for organic smooth tunnel walls
          const falloff = 1.0 - (d / carveRadius) * 0.45;
          const dmg = this.config.digSpeed * 5.2 * falloff * dt;
          const broken = this.world.damageVoxel(gx, gy, dmg, this.config.terrainHardness);
          if (broken) {
            this.onVoxelBroken(broken, dirX, dirY);
          }
        }
      }
    }

    if (hitCount > 0 && dominantMat !== MaterialType.EMPTY) {
      const spec = MATERIALS[dominantMat];
      const h = avgHardness / hitCount;
      this.isDrilling = true;
      this.drillIntensity = Math.min(1.5, h);
      this.activeSoundCategory = spec.sound;
      this.activeHardness = h;

      this.particles.emitGrindFeedback(
        tipX,
        tipY,
        dirX,
        dirY,
        spec.color,
        spec.sparkChance,
        this.config.debrisAmount * 1.25
      );
      this.shakeTrauma = Math.max(this.shakeTrauma, 0.1 * Math.min(1.8, h));
    }

    // Fluid, uninterrupted movement with only gentle softening on dense stone
    if (wantsMove) {
      const softSlowdown =
        hitCount > 0
          ? 1.0 / (1.0 + (avgHardness / hitCount) * this.config.terrainHardness * 0.28)
          : 1.0;
      const moveFactor = Math.min(1, distToCursor / 0.9);
      const speed = this.config.moveSpeed * softSlowdown * moveFactor;
      this.vx = THREE.MathUtils.damp(this.vx, dirX * speed, 12, dt);
      this.vy = THREE.MathUtils.damp(this.vy, dirY * speed, 12, dt);
    } else {
      this.vx = THREE.MathUtils.damp(this.vx, 0, 14, dt);
      this.vy = THREE.MathUtils.damp(this.vy, 0, 14, dt);
    }

    this.px += this.vx * dt;
    this.py += this.vy * dt;
    this.resolveCollisions(hullRadius);
  }

  /**
   * MODE C — Physics Digging (acceleration, inertia, hardness resistance, recoil, breakthrough surge!)
   */
  private stepModeC(
    dt: number,
    dirX: number,
    dirY: number,
    wantsMove: boolean,
    distToCursor: number
  ): void {
    this.world.setMacroBlockOverlay(false, 0, 0, 0);

    const hullRadius = 0.47;
    const carveRadius = Math.max(0.78, this.config.digRadius * 0.95);
    const tipX = this.px + dirX * 0.85;
    const tipY = this.py + dirY * 0.85;

    // Inertia slider [0.1..0.95]: higher inertia = heavier drift & slower acceleration/deceleration
    const inertia = Math.max(0.1, Math.min(0.95, this.config.inertia));
    const accel = this.config.moveSpeed * (3.2 - inertia * 2.15);
    const airDrag = 6.2 - inertia * 4.9;

    // Apply thrust acceleration toward mouse when holding LMB
    if (wantsMove) {
      const thrustScale = Math.min(1, distToCursor / 1.2);
      this.vx += dirX * accel * thrustScale * dt;
      this.vy += dirY * accel * thrustScale * dt;
    }

    // Evaluate terrain contact in front of drill head
    let contactResistance = 0;
    let contactCount = 0;
    let brokenThisFrame = 0;
    let maxHardness = 0;
    let dominantMat = MaterialType.EMPTY;

    const minGx = this.world.worldToGridX(tipX - carveRadius - VOXEL_SIZE);
    const maxGx = this.world.worldToGridX(tipX + carveRadius + VOXEL_SIZE);
    const minGy = this.world.worldToGridY(tipY + carveRadius + VOXEL_SIZE);
    const maxGy = this.world.worldToGridY(tipY - carveRadius - VOXEL_SIZE);

    const speedMag = Math.hypot(this.vx, this.vy);
    const forwardSpeed = Math.max(0, this.vx * dirX + this.vy * dirY);

    for (let gy = minGy; gy <= maxGy; gy++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const mat = this.world.getCell(gx, gy);
        if (mat === MaterialType.EMPTY) continue;
        const wx = this.world.gridToWorldX(gx);
        const wy = this.world.gridToWorldY(gy);
        const d = Math.hypot(wx - tipX, wy - tipY);
        if (d > carveRadius) continue;

        const spec = MATERIALS[mat];
        contactCount++;
        contactResistance += spec.resistance;
        if (spec.hardness > maxHardness) {
          maxHardness = spec.hardness;
          dominantMat = mat;
        }

        // Grinding power scales with drill speed + impact momentum!
        if (wantsMove || forwardSpeed > 1.2) {
          const momentumBonus = 1.0 + Math.min(1.2, forwardSpeed / Math.max(4, this.config.moveSpeed));
          const falloff = 1.0 - (d / carveRadius) * 0.4;
          const dmg = this.config.digSpeed * 3.1 * momentumBonus * falloff * dt;
          const broken = this.world.damageVoxel(gx, gy, dmg, this.config.terrainHardness);
          if (broken) {
            brokenThisFrame++;
            this.onVoxelBroken(broken, dirX, dirY);
          }
        }
      }
    }

    const avgResistance =
      contactCount > 0
        ? Math.min(0.98, (contactResistance / contactCount) * this.config.terrainHardness)
        : 0;

    if (contactCount > 0 && (wantsMove || speedMag > 1.2) && dominantMat !== MaterialType.EMPTY) {
      const spec = MATERIALS[dominantMat];
      this.isDrilling = true;
      this.drillIntensity = Math.min(1.9, maxHardness * this.config.terrainHardness);
      this.activeSoundCategory = spec.sound;
      this.activeHardness = maxHardness;

      // Strong material-dependent drag/resistance while grinding rock
      const rockDrag = 2.5 + avgResistance * 11.5;
      const damp = Math.exp(-rockDrag * dt);
      this.vx *= damp;
      this.vy *= damp;

      // Hard rock mechanical recoil micro-kickback
      if (maxHardness >= 1.25 && wantsMove) {
        const recoilForce = (maxHardness - 0.8) * this.config.terrainHardness * 3.2;
        this.vx -= dirX * recoilForce * dt;
        this.vy -= dirY * recoilForce * dt;
      }

      this.particles.emitGrindFeedback(
        tipX,
        tipY,
        dirX,
        dirY,
        spec.color,
        Math.min(1, spec.sparkChance * 1.35),
        this.config.debrisAmount * 1.2
      );
      this.shakeTrauma = Math.max(
        this.shakeTrauma,
        0.16 * Math.min(2.0, maxHardness * this.config.terrainHardness)
      );
    } else {
      // Natural open-air inertia drag
      const damp = Math.exp(-airDrag * dt);
      this.vx *= damp;
      this.vy *= damp;
    }

    // Breakthrough acceleration surge when resistance snaps away upon shattering rock!
    if (
      wantsMove &&
      brokenThisFrame > 0 &&
      this.prevResistance > 0.28 &&
      avgResistance < this.prevResistance * 0.72
    ) {
      const surge = Math.min(8.5, this.config.moveSpeed * (0.42 + this.prevResistance * 0.5));
      this.vx += dirX * surge;
      this.vy += dirY * surge;
      this.shakeTrauma = Math.min(1.0, this.shakeTrauma + 0.25);
      this.sound.playBreakthrough();
    }
    this.prevResistance = avgResistance;

    // Cap peak speed (allowing momentary breakthrough bursts slightly above cruise speed)
    const maxSpeed = this.config.moveSpeed * 1.45;
    const curSp = Math.hypot(this.vx, this.vy);
    if (curSp > maxSpeed) {
      this.vx = (this.vx / curSp) * maxSpeed;
      this.vy = (this.vy / curSp) * maxSpeed;
    }

    this.px += this.vx * dt;
    this.py += this.vy * dt;
    this.resolveCollisions(hullRadius);
  }

  private updateDepthAtmosphere(): void {
    const gy = Math.max(0, this.world.worldToGridY(this.py));
    const surfaceFade = THREE.MathUtils.clamp(1.0 - (gy - 2) / 14, 0, 1);

    // Fade out surface sun/sky cleanly as craft enters underground darkness
    this.surfaceDirLight.intensity = 0.08 + surfaceFade * 1.28;
    this.hemiLight.intensity = 0.14 + surfaceFade * 0.72;
    this.scene.environmentIntensity = 0.12 + surfaceFade * 0.2;

    // Subtle biome background color shift
    if (gy < 18) {
      _bgColor.copy(_undergroundDark).lerp(_surfaceSky, surfaceFade);
    } else if (gy >= 74 && gy < 118) {
      _bgColor.copy(_crystalDark);
    } else if (gy >= 180) {
      _bgColor.copy(_magmaDark);
    } else {
      _bgColor.copy(_undergroundDark);
    }

    (this.scene.background as THREE.Color).lerp(_bgColor, 0.06);
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.scene.background as THREE.Color);
    }
  }

  private emitTelemetry(): void {
    const gx = Math.max(0, Math.min(GRID_W - 1, this.world.worldToGridX(this.px)));
    const gy = this.world.worldToGridY(this.py);
    const surf = this.world.surfaceRow[gx];
    const depthRows = gy - surf;
    const depthMeters = Math.round(depthRows * 0.5);
    const speedRatio = Math.min(
      1,
      Math.hypot(this.vx, this.vy) / Math.max(1, this.config.moveSpeed)
    );

    this.onTelemetry({
      depthMeters,
      stratumName: getStratumName(depthRows),
      mineralsFound: this.mineralsFound,
      lastDiscovery: this.lastDiscovery,
      voxelsDestroyed: this.voxelsDestroyed,
      isDrilling: this.isDrilling,
      speedRatio,
      seed: this.world.seed,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      this.stepSimulation(dt);
      this.pixelPass.render(this.renderer, this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.lastTime = performance.now();
    tick();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('blur', this.handlePointerUp);
    window.removeEventListener('resize', this.handleResize);

    this.world.dispose();
    this.craft.dispose();
    this.particles.dispose();
    this.pixelPass.dispose();
    this.sound.dispose();

    this.cursorReticle.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });

    if (this.scene.environment) {
      this.scene.environment.dispose();
    }

    this.renderer.dispose();
    if (dom.parentElement) {
      dom.parentElement.removeChild(dom);
    }
  }
}
