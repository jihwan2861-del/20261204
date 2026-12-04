import * as THREE from 'three';
import { Noise2D, SeededRandom } from './noise';
import { MATERIALS, MaterialType } from './types';

export const VOXEL_SIZE = 0.5;
export const GRID_W = 160; // 80 world units wide (-40 to +40)
export const GRID_H = 220; // 110 world units deep (0 down to -110)
export const CHUNK_SIZE = 16;
export const CHUNKS_X = Math.ceil(GRID_W / CHUNK_SIZE);
export const CHUNKS_Y = Math.ceil(GRID_H / CHUNK_SIZE);

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export interface VoxelBreakEvent {
  gx: number;
  gy: number;
  worldX: number;
  worldY: number;
  material: MaterialType;
}

interface Chunk {
  cx: number;
  cy: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  group: THREE.Group;
  solidMesh: THREE.InstancedMesh;
  emissiveMesh: THREE.InstancedMesh;
  backMesh: THREE.InstancedMesh;
  dirty: boolean;
}

function createVoxelNoiseTexture(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, size, size);

  const rng = new SeededRandom(90125);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const v = Math.floor(210 + rng.next() * 44);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  // Subtle crisp pixel bevel border around each voxel face
  ctx.strokeStyle = 'rgba(20, 22, 28, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function createCrackTextures(): THREE.CanvasTexture[] {
  const textures: THREE.CanvasTexture[] = [];
  for (let stage = 1; stage <= 4; stage++) {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);

    // Draw jagged dark pixel-art crack lines growing outward from center
    const branches = 2 + stage * 2;
    const maxLen = 4 + stage * 3.5;

    ctx.fillStyle = 'rgba(8, 10, 14, 0.92)';
    const rng = new SeededRandom(stage * 7331 + 19);
    for (let b = 0; b < branches; b++) {
      let cx = 15 + Math.floor((rng.next() - 0.5) * 4);
      let cy = 15 + Math.floor((rng.next() - 0.5) * 4);
      const angle = (b / branches) * Math.PI * 2 + (rng.next() - 0.5) * 0.45;
      for (let step = 0; step < maxLen; step++) {
        const px = Math.round(cx);
        const py = Math.round(cy);
        ctx.fillRect(px, py, stage >= 3 ? 2 : 1, stage >= 3 ? 2 : 1);
        cx += Math.cos(angle + (rng.next() - 0.5) * 0.7) * 1.15;
        cy += Math.sin(angle + (rng.next() - 0.5) * 0.7) * 1.15;
      }
    }

    if (stage >= 3) {
      ctx.fillStyle = 'rgba(10, 12, 16, 0.25)';
      ctx.fillRect(0, 0, size, size);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    textures.push(tex);
  }
  return textures;
}

export class VoxelWorld {
  public readonly root = new THREE.Group();
  public seed: number;

  // Flat 2D grids (index = gy * GRID_W + gx)
  public cells = new Uint8Array(GRID_W * GRID_H);
  public backCells = new Uint8Array(GRID_W * GRID_H);
  public damage = new Float32Array(GRID_W * GRID_H); // 0..1 damage progress
  public shadeVar = new Float32Array(GRID_W * GRID_H);
  public surfaceRow = new Int16Array(GRID_W);

  private chunks: Chunk[] = [];
  private surfacePropsGroup = new THREE.Group();

  // Shared geometries & materials
  private voxelGeo: THREE.BoxGeometry;
  private backGeo: THREE.BoxGeometry;
  private voxelTex: THREE.CanvasTexture;
  private solidMat: THREE.MeshStandardMaterial;
  private emissiveMat: THREE.MeshStandardMaterial;
  private backMat: THREE.MeshStandardMaterial;

  // Mode A crack overlay + target frame
  private crackTextures: THREE.CanvasTexture[];
  private crackMesh: THREE.Mesh;
  private crackMat: THREE.MeshBasicMaterial;
  private targetFrame: THREE.LineSegments;

  constructor(seed: number) {
    this.seed = seed;
    this.voxelTex = createVoxelNoiseTexture();
    this.crackTextures = createCrackTextures();

    this.voxelGeo = new THREE.BoxGeometry(VOXEL_SIZE * 1.015, VOXEL_SIZE * 1.015, 1.95);
    this.backGeo = new THREE.BoxGeometry(VOXEL_SIZE * 1.04, VOXEL_SIZE * 1.04, 0.45);

    this.solidMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.voxelTex,
      roughness: 0.88,
      metalness: 0.08,
    });

    this.emissiveMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.voxelTex,
      roughness: 0.42,
      metalness: 0.35,
      emissive: new THREE.Color(0x22201d),
      emissiveIntensity: 0.55,
    });

    this.backMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.voxelTex,
      roughness: 0.96,
      metalness: 0.02,
    });

    // Crack overlay for Mode A 2x2 macro block
    const crackGeo = new THREE.BoxGeometry(VOXEL_SIZE * 2.05, VOXEL_SIZE * 2.05, 2.06);
    this.crackMat = new THREE.MeshBasicMaterial({
      map: this.crackTextures[0],
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.crackMesh = new THREE.Mesh(crackGeo, this.crackMat);
    this.crackMesh.visible = false;
    this.crackMesh.renderOrder = 5;
    this.root.add(this.crackMesh);

    // Subtle Mode A block cursor frame
    const frameGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(VOXEL_SIZE * 2.06, VOXEL_SIZE * 2.06, 2.08)
    );
    const frameMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.55,
    });
    this.targetFrame = new THREE.LineSegments(frameGeo, frameMat);
    this.targetFrame.visible = false;
    this.targetFrame.renderOrder = 6;
    this.root.add(this.targetFrame);

    this.root.add(this.surfacePropsGroup);
    this.initChunks();
    this.generate(seed);
  }

  public gridToWorldX(gx: number): number {
    return (gx - GRID_W / 2 + 0.5) * VOXEL_SIZE;
  }

  public gridToWorldY(gy: number): number {
    return -gy * VOXEL_SIZE;
  }

  public worldToGridX(wx: number): number {
    return Math.floor(wx / VOXEL_SIZE + GRID_W / 2);
  }

  public worldToGridY(wy: number): number {
    return Math.floor(-wy / VOXEL_SIZE + 0.5);
  }

  public inBounds(gx: number, gy: number): boolean {
    return gx >= 0 && gx < GRID_W && gy >= 0 && gy < GRID_H;
  }

  public getCell(gx: number, gy: number): MaterialType {
    if (!this.inBounds(gx, gy)) {
      return gy < 0 ? MaterialType.EMPTY : MaterialType.BEDROCK;
    }
    return this.cells[gy * GRID_W + gx] as MaterialType;
  }

  public isSolid(gx: number, gy: number): boolean {
    return this.getCell(gx, gy) !== MaterialType.EMPTY;
  }

  public getSurfaceWorldY(wx: number): number {
    const gx = Math.max(0, Math.min(GRID_W - 1, this.worldToGridX(wx)));
    return this.gridToWorldY(this.surfaceRow[gx]);
  }

  private initChunks(): void {
    const maxPerChunk = CHUNK_SIZE * CHUNK_SIZE;
    for (let cy = 0; cy < CHUNKS_Y; cy++) {
      for (let cx = 0; cx < CHUNKS_X; cx++) {
        const group = new THREE.Group();
        const solidMesh = new THREE.InstancedMesh(this.voxelGeo, this.solidMat, maxPerChunk);
        const emissiveMesh = new THREE.InstancedMesh(
          this.voxelGeo,
          this.emissiveMat,
          maxPerChunk
        );
        const backMesh = new THREE.InstancedMesh(this.backGeo, this.backMat, maxPerChunk);

        solidMesh.count = 0;
        emissiveMesh.count = 0;
        backMesh.count = 0;
        solidMesh.frustumCulled = false;
        emissiveMesh.frustumCulled = false;
        backMesh.frustumCulled = false;

        group.add(backMesh, solidMesh, emissiveMesh);
        this.root.add(group);

        const gx0 = cx * CHUNK_SIZE;
        const gy0 = cy * CHUNK_SIZE;
        const gx1 = Math.min(GRID_W - 1, gx0 + CHUNK_SIZE - 1);
        const gy1 = Math.min(GRID_H - 1, gy0 + CHUNK_SIZE - 1);

        this.chunks.push({
          cx,
          cy,
          minX: this.gridToWorldX(gx0) - VOXEL_SIZE,
          maxX: this.gridToWorldX(gx1) + VOXEL_SIZE,
          minY: this.gridToWorldY(gy1) - VOXEL_SIZE,
          maxY: this.gridToWorldY(gy0) + VOXEL_SIZE,
          group,
          solidMesh,
          emissiveMesh,
          backMesh,
          dirty: true,
        });
      }
    }
  }

  public generate(seed: number): void {
    this.seed = seed;
    const rng = new SeededRandom(seed);
    const strataNoise = new Noise2D(seed + 11);
    const caveNoise = new Noise2D(seed + 107);
    const caveNoise2 = new Noise2D(seed + 251);
    const oreNoise = new Noise2D(seed + 419);
    const detailNoise = new Noise2D(seed + 733);

    this.cells.fill(MaterialType.EMPTY);
    this.backCells.fill(MaterialType.EMPTY);
    this.damage.fill(0);

    // 1. Compute rolling surface height (even-aligned near center for clean Mode A starts)
    for (let gx = 0; gx < GRID_W; gx++) {
      const distCenter = Math.abs(gx - GRID_W / 2);
      const flatBlend = Math.min(1, Math.max(0, (distCenter - 10) / 16));
      const h = strataNoise.fbm(gx * 0.045, 0.5, 3) * 5.5 * flatBlend;
      let row = Math.round(3 + h);
      // Natural rising cliffs near world edges
      if (gx < 14) row -= Math.round((14 - gx) * 0.35);
      if (gx > GRID_W - 15) row -= Math.round((gx - (GRID_W - 15)) * 0.35);
      this.surfaceRow[gx] = Math.max(0, Math.min(8, row));
    }

    // 2. Fill 7 geological strata
    for (let gy = 0; gy < GRID_H; gy++) {
      for (let gx = 0; gx < GRID_W; gx++) {
        const idx = gy * GRID_W + gx;
        this.shadeVar[idx] = (detailNoise.noise(gx * 0.37, gy * 0.37) + 1) * 0.5;

        const surf = this.surfaceRow[gx];
        if (gy < surf) {
          this.cells[idx] = MaterialType.EMPTY;
          this.backCells[idx] = MaterialType.EMPTY;
          continue;
        }

        // Indestructible perimeter & deep floor bedrock
        if (gx < 3 || gx >= GRID_W - 3 || gy >= GRID_H - 4) {
          this.cells[idx] = MaterialType.BEDROCK;
          this.backCells[idx] = MaterialType.BEDROCK;
          continue;
        }

        const depth = gy - surf;
        const warp = strataNoise.fbm(gx * 0.05, gy * 0.05, 2) * 7.5;
        const d = depth + warp;

        let mat: MaterialType;
        if (depth <= 1) {
          mat = MaterialType.GRASS;
        } else if (d < 11) {
          mat = detailNoise.noise(gx * 0.14, gy * 0.14) > 0.25 ? MaterialType.CLAY : MaterialType.SOIL;
        } else if (d < 44) {
          // Regular rock layer with slate bands
          const band = Math.sin(gy * 0.24 + warp * 0.4);
          mat = band > 0.45 ? MaterialType.SLATE : MaterialType.ROCK;
        } else if (d < 76) {
          // Rich mineral stratum
          const band = strataNoise.noise(gx * 0.08, gy * 0.14);
          mat = band > 0.1 ? MaterialType.SLATE : MaterialType.ROCK;
        } else if (d < 114) {
          // Crystal caverns
          mat = MaterialType.CRYSTAL_SHALE;
        } else if (d < 148) {
          // Fossil sandstone stratum
          mat = MaterialType.FOSSIL_SANDSTONE;
        } else if (d < 182) {
          // Ancient ruins stratum
          mat = detailNoise.noise(gx * 0.12, gy * 0.12) > 0.2 ? MaterialType.SLATE : MaterialType.RUIN_BRICK;
        } else {
          // Deep volcanic obsidian & magma core
          mat = MaterialType.OBSIDIAN;
        }

        this.cells[idx] = mat;
        this.backCells[idx] = mat;
      }
    }

    // 3. Carve natural underground caverns (avoiding top 10 rows so surface stays solid)
    for (let gy = 12; gy < GRID_H - 6; gy++) {
      for (let gx = 5; gx < GRID_W - 5; gx++) {
        const idx = gy * GRID_W + gx;
        const n1 = caveNoise.fbm(gx * 0.055, gy * 0.065, 3);
        const n2 = Math.abs(caveNoise2.noise(gx * 0.042, gy * 0.058));

        // Crystal cavern layer gets wider dramatic caves
        const isCrystalLayer = gy >= 78 && gy < 116;
        const caveThreshold = isCrystalLayer ? 0.24 : 0.34;
        const tunnelWidth = isCrystalLayer ? 0.065 : 0.042;

        if (n1 > caveThreshold || (n2 < tunnelWidth && gy > 24 && gy < 185)) {
          this.cells[idx] = MaterialType.EMPTY;
        }
      }
    }

    // 4. Stamp Ancient Ruins chambers (gy 150..178) — vaulted masonry with sealed treasure alcoves
    const numRuins = 4;
    for (let r = 0; r < numRuins; r++) {
      const rx = 20 + Math.floor(((GRID_W - 40) / numRuins) * (r + 0.5) + rng.range(-8, 8));
      const ry = rng.int(152, 172);
      const rw = rng.int(12, 16);
      const rh = rng.int(8, 10);

      for (let dy = -rh; dy <= rh; dy++) {
        for (let dx = -rw; dx <= rw; dx++) {
          const gx = rx + dx;
          const gy = ry + dy;
          if (!this.inBounds(gx, gy) || gx < 5 || gx >= GRID_W - 5) continue;
          const idx = gy * GRID_W + gx;

          const onOuterShell = Math.abs(dx) >= rw - 1 || Math.abs(dy) >= rh - 1;
          if (onOuterShell) {
            this.cells[idx] = MaterialType.RUIN_BRICK;
            this.backCells[idx] = MaterialType.RUIN_BRICK;
          } else if (Math.abs(dx) <= rw - 3 && Math.abs(dy) <= rh - 3) {
            // Hollow interior chamber with periodic carved columns
            if (Math.abs(dx) % 4 === 0 && Math.abs(dx) > 1) {
              this.cells[idx] = MaterialType.RUIN_PILLAR;
            } else {
              this.cells[idx] = MaterialType.EMPTY;
            }
            this.backCells[idx] = MaterialType.RUIN_BRICK;
          } else {
            // Thick inner wall concealing sealed relics!
            this.cells[idx] = MaterialType.RUIN_BRICK;
            this.backCells[idx] = MaterialType.RUIN_BRICK;
          }
        }
      }

      // Bury Ancient Gold Relics inside the thick temple floor & side walls (must break bricks to uncover!)
      for (let k = 0; k < 5; k++) {
        const tx = rx + rng.int(-rw + 2, rw - 2);
        const ty = ry + rh - 2;
        this.stampPocket(tx, ty, 1.4, MaterialType.ANCIENT_RELIC, true);
      }
    }

    // 5. Place embedded Ore Veins, Crystal Clusters, Fossils, & Magma Veins
    // Helper: check if cell is deeply embedded in solid rock (not touching open air)
    const isSurroundedBySolid = (gx: number, gy: number): boolean => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (this.getCell(gx + dx, gy + dy) === MaterialType.EMPTY) return false;
        }
      }
      return true;
    };

    for (let gy = 14; gy < GRID_H - 6; gy++) {
      for (let gx = 5; gx < GRID_W - 5; gx++) {
        const idx = gy * GRID_W + gx;
        const cur = this.cells[idx];
        if (cur === MaterialType.EMPTY || cur === MaterialType.BEDROCK) continue;

        const v1 = oreNoise.noise(gx * 0.17, gy * 0.17);
        const v2 = oreNoise.noise(gx * 0.23 + 37, gy * 0.23 - 19);

        // Regular Rock + Mineral Layer: Copper, Gold, Cobalt veins (buried inside solid rock!)
        if (gy >= 16 && gy < 80) {
          if (isSurroundedBySolid(gx, gy)) {
            if (v1 > 0.33 && gy < 62) {
              this.cells[idx] = MaterialType.COPPER_ORE;
            } else if (v2 > 0.36 && gy >= 36) {
              this.cells[idx] = MaterialType.GOLD_ORE;
            } else if (v1 < -0.37 && gy >= 48) {
              this.cells[idx] = MaterialType.COBALT_ORE;
            }
          }
        }

        // Crystal Caverns: Cyan & Amethyst geodes embedded in shale walls
        if (gy >= 76 && gy < 118 && cur === MaterialType.CRYSTAL_SHALE) {
          if (isSurroundedBySolid(gx, gy)) {
            if (v1 > 0.31) {
              this.cells[idx] = MaterialType.CRYSTAL_CYAN;
            } else if (v2 > 0.33) {
              this.cells[idx] = MaterialType.CRYSTAL_AMETHYST;
            }
          }
        }

        // Fossil Strata: Buried Fossil Bones & Amber nuggets
        if (gy >= 116 && gy < 150 && cur === MaterialType.FOSSIL_SANDSTONE) {
          if (isSurroundedBySolid(gx, gy)) {
            if (v1 > 0.34) {
              this.cells[idx] = MaterialType.FOSSIL_BONE;
            } else if (v2 > 0.39) {
              this.cells[idx] = MaterialType.FOSSIL_AMBER;
            }
          }
        }

        // Magma Core: Molten Magma Veins & Core Diamonds buried in Obsidian
        if (gy >= 182 && gy < GRID_H - 5 && cur === MaterialType.OBSIDIAN) {
          if (v1 > 0.28) {
            this.cells[idx] = MaterialType.MAGMA_VEIN;
          } else if (v2 > 0.41 && isSurroundedBySolid(gx, gy)) {
            this.cells[idx] = MaterialType.CORE_DIAMOND;
          }
        }
      }
    }

    // Add distinct curved buried fossil skeletons in Fossil Strata
    for (let f = 0; f < 10; f++) {
      const fx = rng.int(12, GRID_W - 12);
      const fy = rng.int(120, 144);
      const radius = rng.range(2.2, 4.2);
      for (let a = 0; a < Math.PI * 1.4; a += 0.32) {
        const gx = Math.round(fx + Math.cos(a) * radius);
        const gy = Math.round(fy + Math.sin(a) * radius * 0.7);
        if (this.inBounds(gx, gy) && this.cells[gy * GRID_W + gx] === MaterialType.FOSSIL_SANDSTONE) {
          this.cells[gy * GRID_W + gx] = MaterialType.FOSSIL_BONE;
        }
      }
    }

    // Rebuild all chunks and surface props
    this.buildSurfaceProps(rng);
    for (const chunk of this.chunks) {
      chunk.dirty = true;
      this.rebuildChunkBackwall(chunk);
      this.rebuildChunkForeground(chunk);
    }
  }

  private stampPocket(
    cx: number,
    cy: number,
    radius: number,
    mat: MaterialType,
    onlyReplaceSolid: boolean
  ): void {
    const r = Math.ceil(radius);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const gx = cx + dx;
        const gy = cy + dy;
        if (!this.inBounds(gx, gy)) continue;
        const idx = gy * GRID_W + gx;
        if (onlyReplaceSolid && this.cells[idx] === MaterialType.EMPTY) continue;
        if (this.cells[idx] === MaterialType.BEDROCK) continue;
        this.cells[idx] = mat;
      }
    }
  }

  private buildSurfaceProps(rng: SeededRandom): void {
    while (this.surfacePropsGroup.children.length > 0) {
      const child = this.surfacePropsGroup.children[0];
      this.surfacePropsGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    }

    // Small industrial surface survey beacon & landing pad beside spawn
    const padX = -4.2;
    const padY = this.getSurfaceWorldY(padX) + VOXEL_SIZE * 0.5;

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x3b404c,
      roughness: 0.55,
      metalness: 0.65,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xd9a11e,
      roughness: 0.5,
      metalness: 0.2,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });

    const rig = new THREE.Group();
    rig.position.set(padX, padY, -0.5);

    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 1.5), steelMat);
    basePlate.position.y = 0.125;
    rig.add(basePlate);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 3.2, 6), steelMat);
    mast.position.set(-0.7, 1.7, 0);
    rig.add(mast);

    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 0.22), hazardMat);
    crossBar.position.set(-0.2, 2.8, 0);
    rig.add(crossBar);

    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), lampMat);
    beacon.position.set(0.35, 2.75, 0);
    rig.add(beacon);

    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 0.8), hazardMat);
    crate.position.set(0.55, 0.52, 0.1);
    rig.add(crate);

    this.surfacePropsGroup.add(rig);

    // Scattered low-poly surface boulders and pine silhouettes in background (-Z)
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x4b515c,
      roughness: 0.92,
      metalness: 0.05,
    });
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x4f3928,
      roughness: 0.95,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x2d4d32,
      roughness: 0.88,
    });

    for (let i = 0; i < 18; i++) {
      const wx = rng.range(-34, 34);
      if (Math.abs(wx) < 6.5) continue; // Keep landing zone clear
      const wy = this.getSurfaceWorldY(wx) + VOXEL_SIZE * 0.45;
      const wz = -1.2 - rng.range(0.1, 1.1);

      if (rng.next() > 0.45) {
        const tree = new THREE.Group();
        tree.position.set(wx, wy, wz);
        const h = rng.range(1.6, 3.2);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, h * 0.45, 5), trunkMat);
        trunk.position.y = h * 0.22;
        const foliage1 = new THREE.Mesh(new THREE.ConeGeometry(h * 0.36, h * 0.65, 5), leafMat);
        foliage1.position.y = h * 0.62;
        const foliage2 = new THREE.Mesh(new THREE.ConeGeometry(h * 0.28, h * 0.5, 5), leafMat);
        foliage2.position.y = h * 0.96;
        tree.add(trunk, foliage1, foliage2);
        this.surfacePropsGroup.add(tree);
      } else {
        const s = rng.range(0.4, 0.95);
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
        rock.position.set(wx, wy + s * 0.4, wz);
        rock.scale.set(1.2, 0.75, 0.9);
        rock.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
        this.surfacePropsGroup.add(rock);
      }
    }
  }

  private markChunkDirty(gx: number, gy: number): void {
    const cx = Math.floor(gx / CHUNK_SIZE);
    const cy = Math.floor(gy / CHUNK_SIZE);
    if (cx < 0 || cx >= CHUNKS_X || cy < 0 || cy >= CHUNKS_Y) return;
    this.chunks[cy * CHUNKS_X + cx].dirty = true;
  }

  /**
   * Apply damage to a single fine voxel. Returns a VoxelBreakEvent if destroyed.
   */
  public damageVoxel(
    gx: number,
    gy: number,
    amount: number,
    hardnessScale: number
  ): VoxelBreakEvent | null {
    if (!this.inBounds(gx, gy)) return null;
    const idx = gy * GRID_W + gx;
    const mat = this.cells[idx] as MaterialType;
    if (mat === MaterialType.EMPTY || mat === MaterialType.BEDROCK) return null;

    const spec = MATERIALS[mat];
    const effectiveHardness = Math.max(0.12, spec.hardness * hardnessScale);
    const prevBucket = Math.floor(this.damage[idx] * 4);
    this.damage[idx] += amount / effectiveHardness;

    if (this.damage[idx] >= 1.0) {
      this.cells[idx] = MaterialType.EMPTY;
      this.damage[idx] = 0;
      this.markChunkDirty(gx, gy);
      return {
        gx,
        gy,
        worldX: this.gridToWorldX(gx),
        worldY: this.gridToWorldY(gy),
        material: mat,
      };
    }

    const nextBucket = Math.floor(this.damage[idx] * 4);
    if (nextBucket !== prevBucket) {
      this.markChunkDirty(gx, gy);
    }
    return null;
  }

  /**
   * Mode A helper: damage an entire 2x2 macro block uniformly and break all solid sub-cells at once.
   */
  public damageMacroBlock(
    mx: number,
    my: number,
    amount: number,
    hardnessScale: number
  ): { progress: number; broken: VoxelBreakEvent[]; dominantMat: MaterialType } {
    const baseX = mx * 2;
    const baseY = my * 2;
    let maxHardness = 0;
    let dominantMat = MaterialType.EMPTY;
    let maxProgress = 0;
    let solidCount = 0;
    let hasBedrock = false;

    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const gx = baseX + dx;
        const gy = baseY + dy;
        const m = this.getCell(gx, gy);
        if (m === MaterialType.BEDROCK) {
          hasBedrock = true;
          dominantMat = MaterialType.BEDROCK;
        } else if (m !== MaterialType.EMPTY) {
          solidCount++;
          const spec = MATERIALS[m];
          if (spec.hardness > maxHardness || spec.valuable) {
            maxHardness = Math.max(maxHardness, spec.hardness);
            dominantMat = m;
          }
          const idx = gy * GRID_W + gx;
          if (this.damage[idx] > maxProgress) maxProgress = this.damage[idx];
        }
      }
    }

    if (solidCount === 0 || hasBedrock) {
      return { progress: 0, broken: [], dominantMat };
    }

    const effectiveHardness = Math.max(0.15, maxHardness * hardnessScale);
    const nextProgress = maxProgress + amount / effectiveHardness;
    const broken: VoxelBreakEvent[] = [];

    if (nextProgress >= 1.0) {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const gx = baseX + dx;
          const gy = baseY + dy;
          if (!this.inBounds(gx, gy)) continue;
          const idx = gy * GRID_W + gx;
          const m = this.cells[idx] as MaterialType;
          if (m !== MaterialType.EMPTY && m !== MaterialType.BEDROCK) {
            this.cells[idx] = MaterialType.EMPTY;
            this.damage[idx] = 0;
            this.markChunkDirty(gx, gy);
            broken.push({
              gx,
              gy,
              worldX: this.gridToWorldX(gx),
              worldY: this.gridToWorldY(gy),
              material: m,
            });
          }
        }
      }
      return { progress: 1, broken, dominantMat };
    }

    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const gx = baseX + dx;
        const gy = baseY + dy;
        if (!this.inBounds(gx, gy)) continue;
        const idx = gy * GRID_W + gx;
        if (this.cells[idx] !== MaterialType.EMPTY) {
          this.damage[idx] = nextProgress;
        }
      }
    }

    return { progress: nextProgress, broken, dominantMat };
  }

  public setMacroBlockOverlay(
    visible: boolean,
    mx: number,
    my: number,
    crackProgress: number
  ): void {
    if (!visible) {
      this.crackMesh.visible = false;
      this.targetFrame.visible = false;
      return;
    }

    const wx = (mx * 2 + 1 - GRID_W / 2) * VOXEL_SIZE;
    const wy = -(my * 2 + 0.5) * VOXEL_SIZE;

    this.targetFrame.position.set(wx, wy, 0.04);
    this.targetFrame.visible = true;

    if (crackProgress > 0.04) {
      const stage = Math.min(3, Math.floor(crackProgress * 4));
      this.crackMat.map = this.crackTextures[stage];
      this.crackMesh.position.set(wx, wy, 0.03);
      this.crackMesh.visible = true;
    } else {
      this.crackMesh.visible = false;
    }
  }

  private rebuildChunkBackwall(chunk: Chunk): void {
    const startX = chunk.cx * CHUNK_SIZE;
    const startY = chunk.cy * CHUNK_SIZE;
    const endX = Math.min(GRID_W, startX + CHUNK_SIZE);
    const endY = Math.min(GRID_H, startY + CHUNK_SIZE);

    let count = 0;
    for (let gy = startY; gy < endY; gy++) {
      for (let gx = startX; gx < endX; gx++) {
        const idx = gy * GRID_W + gx;
        const mat = this.backCells[idx] as MaterialType;
        if (mat === MaterialType.EMPTY) continue;

        const spec = MATERIALS[mat];
        const wx = this.gridToWorldX(gx);
        const wy = this.gridToWorldY(gy);
        const v = this.shadeVar[idx];

        _dummy.position.set(wx, wy, -1.24 - v * 0.14);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        chunk.backMesh.setMatrixAt(count, _dummy.matrix);

        _color.setHex(spec.backColor);
        _color.multiplyScalar(0.82 + v * 0.32);
        chunk.backMesh.setColorAt(count, _color);
        count++;
      }
    }

    chunk.backMesh.count = count;
    chunk.backMesh.instanceMatrix.needsUpdate = true;
    if (chunk.backMesh.instanceColor) chunk.backMesh.instanceColor.needsUpdate = true;
  }

  private rebuildChunkForeground(chunk: Chunk): void {
    const startX = chunk.cx * CHUNK_SIZE;
    const startY = chunk.cy * CHUNK_SIZE;
    const endX = Math.min(GRID_W, startX + CHUNK_SIZE);
    const endY = Math.min(GRID_H, startY + CHUNK_SIZE);

    let solidCount = 0;
    let emissiveCount = 0;

    for (let gy = startY; gy < endY; gy++) {
      for (let gx = startX; gx < endX; gx++) {
        const idx = gy * GRID_W + gx;
        const mat = this.cells[idx] as MaterialType;
        if (mat === MaterialType.EMPTY) continue;

        const spec = MATERIALS[mat];
        const wx = this.gridToWorldX(gx);
        const wy = this.gridToWorldY(gy);
        const v = this.shadeVar[idx];
        const dmg = this.damage[idx];

        // Subtle sculpted 2.5D Z-relief + crumbling shrink when damaged
        const shrink = 1.0 - dmg * 0.26;
        const zOffset = (v - 0.5) * 0.14 - dmg * 0.12;

        _dummy.position.set(wx, wy, zOffset);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(shrink, shrink, 1.0);
        _dummy.updateMatrix();

        // Subtle ambient occlusion: slightly brighter on exposed edges, darker deep inside solid rock
        const exposed =
          this.getCell(gx - 1, gy) === MaterialType.EMPTY ||
          this.getCell(gx + 1, gy) === MaterialType.EMPTY ||
          this.getCell(gx, gy - 1) === MaterialType.EMPTY ||
          this.getCell(gx, gy + 1) === MaterialType.EMPTY;

        _color.setHex(spec.color);
        const shade = (exposed ? 1.04 : 0.84) * (0.88 + v * 0.24) * (1.0 - dmg * 0.38);
        _color.multiplyScalar(shade);

        if (spec.emissive) {
          chunk.emissiveMesh.setMatrixAt(emissiveCount, _dummy.matrix);
          chunk.emissiveMesh.setColorAt(emissiveCount, _color);
          emissiveCount++;
        } else {
          chunk.solidMesh.setMatrixAt(solidCount, _dummy.matrix);
          chunk.solidMesh.setColorAt(solidCount, _color);
          solidCount++;
        }
      }
    }

    chunk.solidMesh.count = solidCount;
    chunk.solidMesh.instanceMatrix.needsUpdate = true;
    if (chunk.solidMesh.instanceColor) chunk.solidMesh.instanceColor.needsUpdate = true;

    chunk.emissiveMesh.count = emissiveCount;
    chunk.emissiveMesh.instanceMatrix.needsUpdate = true;
    if (chunk.emissiveMesh.instanceColor) chunk.emissiveMesh.instanceColor.needsUpdate = true;

    chunk.dirty = false;
  }

  public updateDirtyChunks(): void {
    for (const chunk of this.chunks) {
      if (chunk.dirty) {
        this.rebuildChunkForeground(chunk);
      }
    }
  }

  public updateChunkVisibility(camX: number, camY: number, halfW: number, halfH: number): void {
    const padX = halfW + 4;
    const padY = halfH + 4;
    for (const chunk of this.chunks) {
      const visible =
        chunk.maxX >= camX - padX &&
        chunk.minX <= camX + padX &&
        chunk.maxY >= camY - padY &&
        chunk.minY <= camY + padY;
      chunk.group.visible = visible;
    }
  }

  public dispose(): void {
    this.voxelGeo.dispose();
    this.backGeo.dispose();
    this.voxelTex.dispose();
    this.solidMat.dispose();
    this.emissiveMat.dispose();
    this.backMat.dispose();
    this.crackTextures.forEach((t) => t.dispose());
    this.crackMesh.geometry.dispose();
    this.crackMat.dispose();
    this.targetFrame.geometry.dispose();
    (this.targetFrame.material as THREE.Material).dispose();
  }
}
