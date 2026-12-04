import * as THREE from 'three';

/**
 * Low-resolution Nearest-Filtered WebGLRenderTarget + Ordered 4x4 Bayer Dithering
 * & Limited-Palette Color Quantization fullscreen post-processing pass.
 */
export class PixelDitherPass {
  private target: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene();
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material: THREE.ShaderMaterial;
  private quadMesh: THREE.Mesh;

  private viewportW = 1;
  private viewportH = 1;
  private pixelScale = 3;

  constructor(width: number, height: number, pixelScale: number) {
    this.viewportW = Math.max(1, width);
    this.viewportH = Math.max(1, height);
    this.pixelScale = Math.max(1, pixelScale);

    const rw = Math.max(64, Math.floor(this.viewportW / this.pixelScale));
    const rh = Math.max(64, Math.floor(this.viewportH / this.pixelScale));

    this.target = new THREE.WebGLRenderTarget(rw, rh, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.target.texture.generateMipmaps = false;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uResolution: { value: new THREE.Vector2(rw, rh) },
        uColorSteps: { value: 14.0 },
        uDitherStrength: { value: 0.72 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec2 uResolution;
        uniform float uColorSteps;
        uniform float uDitherStrength;
        varying vec2 vUv;

        // 4x4 Ordered Bayer matrix (0..15 normalized to -0.5..+0.5)
        float bayer4(vec2 p) {
          vec2 c = mod(floor(p), 4.0);
          int x = int(c.x);
          int y = int(c.y);
          int idx = y * 4 + x;
          float m = 0.0;
          if (idx == 0) m = 0.0;
          else if (idx == 1) m = 8.0;
          else if (idx == 2) m = 2.0;
          else if (idx == 3) m = 10.0;
          else if (idx == 4) m = 12.0;
          else if (idx == 5) m = 4.0;
          else if (idx == 6) m = 14.0;
          else if (idx == 7) m = 6.0;
          else if (idx == 8) m = 3.0;
          else if (idx == 9) m = 11.0;
          else if (idx == 10) m = 1.0;
          else if (idx == 11) m = 9.0;
          else if (idx == 12) m = 15.0;
          else if (idx == 13) m = 7.0;
          else if (idx == 14) m = 13.0;
          else m = 5.0;
          return (m / 16.0) - 0.5;
        }

        void main() {
          // Snap UV to exact low-res texel center for crisp Nearest-Filtered pixel grid
          vec2 pixelCoord = floor(vUv * uResolution);
          vec2 snappedUv = (pixelCoord + 0.5) / uResolution;
          vec3 col = texture2D(tDiffuse, snappedUv).rgb;

          // Subtle moody subterranean vignette (never washes out center)
          vec2 centered = vUv * 2.0 - 1.0;
          float vig = 1.0 - dot(centered, centered) * 0.22;
          col *= clamp(vig, 0.58, 1.0);

          // Apply Bayer ordered dithering before limited-palette quantization
          float dither = bayer4(pixelCoord) * (uDitherStrength / uColorSteps);
          vec3 quant = floor((col + dither) * uColorSteps + 0.5) / uColorSteps;

          // Slight warm-highlight / cool-shadow limited palette grading
          float lum = dot(quant, vec3(0.299, 0.587, 0.114));
          vec3 shadowTint = vec3(0.92, 0.95, 1.08);
          vec3 highlightTint = vec3(1.04, 1.01, 0.94);
          quant *= mix(shadowTint, highlightTint, smoothstep(0.12, 0.72, lum));

          gl_FragColor = vec4(clamp(quant, 0.0, 1.0), 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quadScene.add(this.quadMesh);
  }

  public setSize(width: number, height: number, pixelScale = this.pixelScale): void {
    this.viewportW = Math.max(1, width);
    this.viewportH = Math.max(1, height);
    this.pixelScale = Math.max(1, pixelScale);

    const rw = Math.max(64, Math.floor(this.viewportW / this.pixelScale));
    const rh = Math.max(64, Math.floor(this.viewportH / this.pixelScale));

    if (this.target.width !== rw || this.target.height !== rh) {
      this.target.setSize(rw, rh);
      this.material.uniforms.uResolution.value.set(rw, rh);
    }
    // Slightly tighter palette at chunkier pixel scales
    const steps = this.pixelScale >= 4 ? 11.0 : this.pixelScale >= 2.5 ? 14.0 : 18.0;
    this.material.uniforms.uColorSteps.value = steps;
  }

  public render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
  }

  public dispose(): void {
    this.target.dispose();
    this.quadMesh.geometry.dispose();
    this.material.dispose();
  }
}
