import * as THREE from 'three';

/**
 * Composite low-poly industrial yellow drill explorer craft.
 * Local +X is forward (drill tip), +Y is dorsal/up, +Z faces the viewer.
 */
export class DrillCraft {
  public readonly root = new THREE.Group();
  public readonly bodyGroup = new THREE.Group();
  public readonly augerGroup = new THREE.Group();

  public readonly headLight: THREE.SpotLight;
  public readonly headLightTarget = new THREE.Object3D();
  public readonly auraLight: THREE.PointLight;
  public readonly contactLight: THREE.PointLight;

  private beamMesh: THREE.Mesh;
  private thrusterGlow: THREE.MeshStandardMaterial;
  private chuckMesh: THREE.Mesh;
  private augerAngle = 0;

  constructor(scene: THREE.Scene) {
    this.root.add(this.bodyGroup);

    // Materials with deliberate roughness/metalness contrast
    const yellowHullMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.44,
      metalness: 0.22,
    });
    const darkYellowMat = new THREE.MeshStandardMaterial({
      color: 0xca8a04,
      roughness: 0.56,
      metalness: 0.2,
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: 0x2c303a,
      roughness: 0.52,
      metalness: 0.72,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x8f98a6,
      roughness: 0.24,
      metalness: 0.88,
    });
    const tungstenMat = new THREE.MeshStandardMaterial({
      color: 0xd99b26,
      roughness: 0.22,
      metalness: 0.92,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a52,
      emissive: 0x0e2a3d,
      emissiveIntensity: 0.55,
      roughness: 0.14,
      metalness: 0.6,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      emissive: 0xfde047,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    this.thrusterGlow = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xea580c,
      emissiveIntensity: 0.4,
      roughness: 0.3,
    });

    // 1. Primary beveled yellow chassis hull (ExtrudeGeometry for crisp industrial silhouette)
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-0.68, -0.34);
    hullShape.lineTo(0.28, -0.4);
    hullShape.lineTo(0.42, -0.22);
    hullShape.lineTo(0.42, 0.24);
    hullShape.lineTo(0.24, 0.42);
    hullShape.lineTo(-0.56, 0.38);
    hullShape.lineTo(-0.74, 0.16);
    hullShape.lineTo(-0.74, -0.18);
    hullShape.closePath();

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.68,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    hullGeo.center();
    const hullMesh = new THREE.Mesh(hullGeo, yellowHullMat);
    hullMesh.position.set(-0.18, 0, 0);
    this.bodyGroup.add(hullMesh);

    // 2. Dark steel roll-cage frame & side armor ribs
    const bumperTop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.86), gunmetalMat);
    bumperTop.position.set(-0.22, 0.42, 0);
    const bumperBot = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.88), gunmetalMat);
    bumperBot.position.set(-0.2, -0.42, 0);
    const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.22, 0.92), darkYellowMat);
    sidePlate.position.set(-0.24, -0.1, 0);
    this.bodyGroup.add(bumperTop, bumperBot, sidePlate);

    // 3. Armored glass cockpit canopy (visible clearly from +Z side view)
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.3, 0.86), glassMat);
    canopy.position.set(-0.08, 0.16, 0.05);
    const visorBar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.9), gunmetalMat);
    visorBar.position.set(-0.08, 0.31, 0.05);
    this.bodyGroup.add(canopy, visorBar);

    // 4. Twin rear thruster pods + nozzles
    const podGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.36, 6);
    podGeo.rotateZ(Math.PI / 2);
    const podTop = new THREE.Mesh(podGeo, gunmetalMat);
    podTop.position.set(-0.82, 0.22, 0);
    const podBot = new THREE.Mesh(podGeo, gunmetalMat);
    podBot.position.set(-0.82, -0.22, 0);

    const glowGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.08, 6);
    glowGeo.rotateZ(Math.PI / 2);
    const glowTop = new THREE.Mesh(glowGeo, this.thrusterGlow);
    glowTop.position.set(-1.01, 0.22, 0);
    const glowBot = new THREE.Mesh(glowGeo, this.thrusterGlow);
    glowBot.position.set(-1.01, -0.22, 0);
    this.bodyGroup.add(podTop, podBot, glowTop, glowBot);

    // 5. Industrial twin headlamps on front-top & front-bottom brow
    const lampHousingGeo = new THREE.BoxGeometry(0.22, 0.14, 0.56);
    const lampHousing = new THREE.Mesh(lampHousingGeo, gunmetalMat);
    lampHousing.position.set(0.28, 0.34, 0.04);
    const lampLens = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.48), lampMat);
    lampLens.position.set(0.39, 0.34, 0.04);
    this.bodyGroup.add(lampHousing, lampLens);

    // 6. Heavy hydraulic rotary chuck collar
    const chuckGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.24, 8);
    chuckGeo.rotateZ(-Math.PI / 2);
    this.chuckMesh = new THREE.Mesh(chuckGeo, gunmetalMat);
    this.chuckMesh.position.set(0.46, 0, 0);
    this.bodyGroup.add(this.chuckMesh);

    // 7. Rotating multi-part helical tungsten drill auger
    this.augerGroup.position.set(0.56, 0, 0);
    const coneGeo = new THREE.ConeGeometry(0.34, 0.78, 7);
    coneGeo.rotateZ(-Math.PI / 2);
    const coneMesh = new THREE.Mesh(coneGeo, steelMat);
    coneMesh.position.set(0.39, 0, 0);
    this.augerGroup.add(coneMesh);

    // Stepped spiral cutting flutes along the auger cone
    for (let i = 0; i < 4; i++) {
      const t = i / 4;
      const r = 0.33 * (1 - t * 0.65);
      const flute = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.045, 5, 7),
        i % 2 === 0 ? tungstenMat : gunmetalMat
      );
      flute.rotation.y = Math.PI / 2;
      flute.rotation.x = i * 0.45;
      flute.position.set(0.14 + i * 0.16, 0, 0);
      this.augerGroup.add(flute);
    }

    // Hardened tip spike
    const tipGeo = new THREE.ConeGeometry(0.1, 0.24, 5);
    tipGeo.rotateZ(-Math.PI / 2);
    const tipMesh = new THREE.Mesh(tipGeo, tungstenMat);
    tipMesh.position.set(0.84, 0, 0);
    this.augerGroup.add(tipMesh);

    this.bodyGroup.add(this.augerGroup);

    // 8. Subtle low-opacity volumetric headlight cone mesh
    const beamGeo = new THREE.ConeGeometry(2.6, 8.5, 10, 1, true);
    beamGeo.rotateZ(Math.PI / 2);
    beamGeo.translate(4.6, 0, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.beamMesh = new THREE.Mesh(beamGeo, beamMat);
    this.beamMesh.position.set(0.35, 0.1, 0.25);
    this.bodyGroup.add(this.beamMesh);

    // 9. Headlight SpotLight + local craft aura PointLight + drill contact spark PointLight
    this.headLight = new THREE.SpotLight(0xfff1c9, 34, 18, Math.PI * 0.34, 0.68, 1.35);
    this.headLight.position.set(0.4, 0.15, 2.2);
    this.headLightTarget.position.set(7.5, 0, 0);
    this.root.add(this.headLight);
    this.root.add(this.headLightTarget);
    this.headLight.target = this.headLightTarget;

    this.auraLight = new THREE.PointLight(0xdbeafe, 6.5, 12, 1.5);
    this.auraLight.position.set(-0.1, 0.2, 2.6);
    this.root.add(this.auraLight);

    // Dynamic warm spark/friction light right at the drill contact tip
    this.contactLight = new THREE.PointLight(0xff9d3b, 0, 6.5, 1.8);
    this.contactLight.position.set(1.25, 0, 1.1);
    this.root.add(this.contactLight);

    scene.add(this.root);
  }

  public setLightRange(range: number): void {
    this.headLight.distance = range * 1.35;
    this.headLight.intensity = 18 + range * 1.35;
    this.auraLight.distance = range * 0.82;
    this.auraLight.intensity = 4.2 + range * 0.24;

    const beamScale = Math.max(0.5, range / 15.5);
    this.beamMesh.scale.set(beamScale, beamScale * 0.85, 1);
  }

  /**
   * Update visual animations: auger spin, chassis vibration, chuck recoil, thruster glow, contact light.
   */
  public updateVisuals(
    dt: number,
    isMoving: boolean,
    isDrilling: boolean,
    drillIntensity: number,
    vibrationStrength: number,
    time: number
  ): void {
    // Flip hull subtly along Y if pointing left so cockpit stays upright
    const rotZ = this.root.rotation.z;
    const facingLeft = Math.cos(rotZ) < -0.05;
    const targetScaleY = facingLeft ? -1 : 1;
    this.bodyGroup.scale.y = THREE.MathUtils.damp(this.bodyGroup.scale.y, targetScaleY, 18, dt);

    // Auger spin accelerates dramatically on terrain contact
    const spinSpeed = isDrilling ? 22 + drillIntensity * 24 : isMoving ? 9.5 : 2.8;
    this.augerAngle += spinSpeed * dt;
    this.augerGroup.rotation.x = this.augerAngle;

    // Chuck recoil & high-frequency mechanical micro-vibration during grinding
    if (isDrilling) {
      const vib = vibrationStrength * (0.045 + drillIntensity * 0.055);
      this.bodyGroup.position.set(
        Math.sin(time * 92) * vib,
        Math.cos(time * 114) * vib * 0.85,
        0
      );
      const recoil = Math.sin(time * 65) * 0.045 - 0.05;
      this.augerGroup.position.x = 0.56 + recoil;
      this.chuckMesh.position.x = 0.46 + recoil * 0.5;

      // Flickering warm contact glow at drill tip
      const flicker = 0.72 + Math.sin(time * 73) * 0.2 + Math.cos(time * 131) * 0.14;
      this.contactLight.intensity = (6.5 + drillIntensity * 12) * flicker;
    } else {
      this.bodyGroup.position.x = THREE.MathUtils.damp(this.bodyGroup.position.x, 0, 18, dt);
      this.bodyGroup.position.y = THREE.MathUtils.damp(this.bodyGroup.position.y, 0, 18, dt);
      this.augerGroup.position.x = THREE.MathUtils.damp(this.augerGroup.position.x, 0.56, 18, dt);
      this.chuckMesh.position.x = THREE.MathUtils.damp(this.chuckMesh.position.x, 0.46, 18, dt);
      this.contactLight.intensity = THREE.MathUtils.damp(this.contactLight.intensity, 0, 22, dt);
    }

    // Thruster nozzle emissive feedback
    const targetGlow = isMoving ? 2.1 : 0.3;
    this.thrusterGlow.emissiveIntensity = THREE.MathUtils.damp(
      this.thrusterGlow.emissiveIntensity,
      targetGlow,
      14,
      dt
    );
  }

  public getTipWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    const angle = this.root.rotation.z;
    out.set(
      this.root.position.x + Math.cos(angle) * 1.15,
      this.root.position.y + Math.sin(angle) * 1.15,
      0
    );
    return out;
  }

  public dispose(): void {
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });
  }
}
