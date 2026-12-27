import * as THREE from 'three';
import { ARENA_RADIUS, THEMES } from '../data/stages.js';
import { getGlowTexture, rand } from './utils.js';

/**
 * Environment — builds the floating neon arena, sky, lighting and all
 * set-dressing. Theme swaps repaint the floor / lights / crystals.
 */
export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.arenaTextures = new Map();
    this.envTextures = new Map();
    this.rockData = [];
    this.ringMeshes = [];
    this.crystalMats = [];
    this.rimMat = null;
    this.rimGlowMat = null;
    this.rimLowerMat = null;
    this.wallMat = null;
    this.keyLight = null;
    this.hemiLight = null;
    this.fillLight = null;
    this.floorMat = null;
    this.skyMat = null;
    this.stars = null;
    this.ambientParticles = null;
    this.themeKey = null;

    this._buildSky();
    this._buildArena();
    this._buildRocks();
    this._buildRings();
    this._buildLights();
    this.applyTheme('ocean', true);
  }

  _buildSky() {
    const skyGeo = new THREE.SphereGeometry(340, 40, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#020817') },
        midColor: { value: new THREE.Color('#072445') },
        bottomColor: { value: new THREE.Color('#0b5773') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 bottomColor;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(midColor, topColor, smoothstep(0.02, 0.72, h));
          col = mix(col, bottomColor, smoothstep(0.0, -0.6, h));
          // faint horizon haze
          float haze = exp(-abs(h + 0.02) * 7.0);
          col += midColor * 0.45 * haze;
          // subtle banding / nebula shimmer
          float band = sin(d.x * 5.0 + d.z * 3.0 + h * 9.0) * 0.5 + 0.5;
          col += vec3(0.02, 0.025, 0.05) * band * (0.4 + haze);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    this.scene.add(sky);
    this.skyMat = skyMat;

    // Stars
    const starCount = 900;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const starTints = [new THREE.Color('#ffffff'), new THREE.Color('#a8dcff'), new THREE.Color('#ffe9b0'), new THREE.Color('#d6b6ff')];
    for (let i = 0; i < starCount; i++) {
      const theta = rand(0, Math.PI * 2);
      const phi = Math.acos(rand(-1, 1));
      const r = rand(250, 320);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.9 + 20;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const c = starTints[Math.floor(Math.random() * starTints.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 2.6,
      map: getGlowTexture(),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);

    // Drifting ambient motes
    const moteCount = 180;
    const mp = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(46, 95);
      mp[i * 3] = Math.cos(a) * r;
      mp[i * 3 + 1] = rand(1, 28);
      mp[i * 3 + 2] = Math.sin(a) * r;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    const moteMat = new THREE.PointsMaterial({
      size: 0.9,
      map: getGlowTexture(),
      color: '#8fe8ff',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
      toneMapped: false,
    });
    this.ambientParticles = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.ambientParticles);
  }

  _buildArena() {
    const R = ARENA_RADIUS;

    // Main substructure (floating platform)
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x0a1120,
      roughness: 0.48,
      metalness: 0.55,
      envMapIntensity: 0.8,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.84, 5.4, 96, 1, false), baseMat);
    base.position.y = -2.72;
    base.receiveShadow = false;
    this.scene.add(base);

    // Decorative lower rings around the platform
    const lowerRingMat = new THREE.MeshBasicMaterial({ color: 0x78ffd9, toneMapped: false });
    const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(R * 0.845, 0.2, 8, 160), lowerRingMat);
    lowerRing.rotation.x = Math.PI / 2;
    lowerRing.position.y = -5.25;
    this.scene.add(lowerRing);
    this.rimLowerMat = lowerRingMat;

    // Top floor with generated neon texture
    const floorGeo = new THREE.CircleGeometry(R, 128);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.25,
      emissive: 0xffffff,
      emissiveIntensity: 0.72,
      envMapIntensity: 0.55,
    });
    const top = new THREE.Mesh(floorGeo, floorMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.02;
    top.receiveShadow = true;
    this.scene.add(top);
    this.floorMat = floorMat;

    // Neon rim
    const rimMat = new THREE.MeshBasicMaterial({ color: 0x2fe4ff, toneMapped: false });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.3, 12, 200), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.08;
    this.scene.add(rim);
    this.rimMat = rimMat;

    const rimGlowMat = new THREE.MeshBasicMaterial({
      color: 0x2fe4ff,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(R + 0.5, 1.0, 10, 160), rimGlowMat);
    rimGlow.rotation.x = Math.PI / 2;
    rimGlow.position.y = 0.02;
    this.scene.add(rimGlow);
    this.rimGlowMat = rimGlowMat;

    // Energy wall (soft additive gradient, adds a readable boundary)
    const wallTex = this._makeWallTexture();
    const wallMat = new THREE.MeshBasicMaterial({
      map: wallTex,
      color: 0x2fe4ff,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 3.0, 128, 1, true), wallMat);
    wall.position.y = 1.52;
    wall.renderOrder = 2;
    this.scene.add(wall);
    this.wallMat = wallMat;

    // Floating abyss plane far below so there is never empty space under the arena
    const abyssMat = new THREE.MeshBasicMaterial({ color: 0x02040c, fog: true });
    const abyss = new THREE.Mesh(new THREE.CircleGeometry(420, 48), abyssMat);
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -22;
    this.scene.add(abyss);
  }

  _makeWallTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    // Transparent at the top, bright near the floor
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.06)');
    grad.addColorStop(0.86, 'rgba(255,255,255,0.32)');
    grad.addColorStop(1, 'rgba(255,255,255,0.62)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    // thin vertical streaks
    for (let x = 0; x < 128; x += 16) {
      const sg = g.createLinearGradient(0, 10, 0, 128);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(1, 'rgba(255,255,255,0.3)');
      g.fillStyle = sg;
      g.fillRect(x + 6, 0, 2, 128);
    }
    // horizontal scan lines near floor
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.fillRect(0, 112, 128, 1.2);
    g.fillRect(0, 98, 128, 0.8);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.x = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildRocks() {
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x111a2e,
      roughness: 0.82,
      metalness: 0.18,
      flatShading: true,
      envMapIntensity: 0.4,
    });
    const rockMat2 = new THREE.MeshStandardMaterial({
      color: 0x0a1222,
      roughness: 0.9,
      metalness: 0.12,
      flatShading: true,
    });
    const rockCount = 13;
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2 + rand(-0.16, 0.16);
      const radius = rand(55, 76);
      const size = rand(2.0, 4.4);
      const y = rand(-8, 1.5);
      const group = new THREE.Group();
      group.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      group.rotation.y = rand(0, Math.PI * 2);

      const topSlab = new THREE.Mesh(new THREE.CylinderGeometry(size, size * 0.72, size * 0.42, 7), rockMat);
      group.add(topSlab);
      const under = new THREE.Mesh(new THREE.ConeGeometry(size * 0.72, size * 2.1, 7), rockMat2);
      under.rotation.x = Math.PI;
      under.position.y = -size * 1.24;
      group.add(under);

      // crystals
      const crystalCount = 2 + Math.floor(Math.random() * 2);
      const crystals = [];
      for (let k = 0; k < crystalCount; k++) {
        const h = rand(size * 0.7, size * 1.7);
        const mat = new THREE.MeshStandardMaterial({
          color: 0x5ffbf1,
          emissive: 0x5ffbf1,
          emissiveIntensity: 0.65,
          roughness: 0.14,
          metalness: 0.25,
          flatShading: true,
          envMapIntensity: 1.2,
        });
        const geo = k === 0 ? new THREE.OctahedronGeometry(size * 0.42, 0) : new THREE.ConeGeometry(size * 0.3, h, 5);
        const mesh = new THREE.Mesh(geo, mat);
        if (k === 0) {
          mesh.scale.y = 1.9;
          mesh.position.set(rand(-size * 0.18, size * 0.18), size * 0.21 + h * 0.42, rand(-size * 0.18, size * 0.18));
        } else {
          mesh.position.set(rand(-size * 0.6, size * 0.6), size * 0.21 + h * 0.5, rand(-size * 0.6, size * 0.6));
          mesh.rotation.z = rand(-0.35, 0.35);
          mesh.rotation.x = rand(-0.25, 0.25);
        }
        group.add(mesh);
        crystals.push({ mesh, mat, kind: k % 3, baseY: mesh.position.y });
        this.crystalMats.push({ mat, kind: k % 3 });
      }

      // glowing ring around some rocks
      let ringMat = null;
      if (i % 2 === 0) {
        ringMat = new THREE.MeshBasicMaterial({
          color: 0x2fe4ff,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 1.55, 0.07, 6, 40), ringMat);
        ring.rotation.x = Math.PI / 2 + rand(-0.3, 0.3);
        ring.position.y = size * 0.1;
        group.add(ring);
        this.ringMeshes.push({ mesh: ring, mat: ringMat, kind: 'rock' });
      }

      this.scene.add(group);
      this.rockData.push({
        group,
        baseY: y,
        phase: rand(0, Math.PI * 2),
        speed: rand(0.25, 0.6),
        drift: rand(0.5, 1.3),
        crystals,
        rings: ringMat ? [{ mesh: group.children[group.children.length - 1], mat: ringMat }] : [],
      });
    }
  }

  _buildRings() {
    const ringDefs = [
      { radius: 62, tube: 0.12, y: 9.5, tiltX: 0.22, tiltZ: 0.1, opacity: 0.36, speed: 0.045 },
      { radius: 80, tube: 0.16, y: -4.0, tiltX: -0.3, tiltZ: 0.16, opacity: 0.24, speed: -0.03 },
      { radius: 51, tube: 0.07, y: 17.0, tiltX: 0.42, tiltZ: -0.18, opacity: 0.28, speed: 0.06 },
    ];
    for (const d of ringDefs) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x2fe4ff,
        transparent: true,
        opacity: d.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(d.radius, d.tube, 8, 180), mat);
      mesh.position.y = d.y;
      mesh.rotation.x = Math.PI / 2 + d.tiltX;
      mesh.rotation.z = d.tiltZ;
      this.scene.add(mesh);
      this.ringMeshes.push({ mesh, mat, kind: 'big', speed: d.speed, baseY: d.y, phase: d.radius });
    }
  }

  _buildLights() {
    this.hemiLight = new THREE.HemisphereLight(0x9fdcff, 0x0d2a3f, 1.35);
    this.scene.add(this.hemiLight);

    const key = new THREE.DirectionalLight(0xd5f2ff, 2.35);
    key.position.set(30, 58, 22);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -52;
    key.shadow.camera.right = 52;
    key.shadow.camera.top = 52;
    key.shadow.camera.bottom = -52;
    key.shadow.camera.near = 8;
    key.shadow.camera.far = 140;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.045;
    key.shadow.radius = 3.5;
    this.scene.add(key);
    this.scene.add(key.target);
    this.keyLight = key;

    this.fillLight = new THREE.PointLight(0x1b8ba8, 900, 120, 2);
    this.fillLight.position.set(-18, 22, -22);
    this.scene.add(this.fillLight);
  }

  _createArenaTexture(themeKey) {
    const t = THEMES[themeKey] || THEMES.ocean;
    const size = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;
    const R = 500;

    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();

    // Base radial gradient
    const bg = g.createRadialGradient(cx, cy, 20, cx, cy, R + 20);
    bg.addColorStop(0, t.floor[2]);
    bg.addColorStop(0.42, t.floor[1]);
    bg.addColorStop(1, t.floor[0]);
    g.fillStyle = bg;
    g.fillRect(0, 0, size, size);

    // Subtle large diagonal facets
    g.globalAlpha = 0.1;
    g.strokeStyle = t.floor[2];
    g.lineWidth = 1;
    for (let i = -size; i < size * 2; i += 86) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + size, size);
      g.stroke();
    }
    g.globalAlpha = 1;

    // Square grid, clipped to circle
    const cell = 64;
    for (let i = 0; i <= size; i += cell) {
      const major = i % 256 === 0;
      g.strokeStyle = major ? t.gridMajor : t.grid;
      g.lineWidth = major ? 1.6 : 1;
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, size);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i);
      g.lineTo(size, i);
      g.stroke();
    }

    // Soft center glow
    const cg = g.createRadialGradient(cx, cy, 0, cx, cy, 250);
    cg.addColorStop(0, this._hexToRgba(t.ringA, 0.2));
    cg.addColorStop(0.5, this._hexToRgba(t.ringA, 0.05));
    cg.addColorStop(1, this._hexToRgba(t.ringA, 0));
    g.fillStyle = cg;
    g.fillRect(0, 0, size, size);

    // Concentric rings
    const rings = [
      { r: 118, w: 3, color: t.ringA, a: 0.9, blur: 16 },
      { r: 162, w: 1.5, color: t.ringB, a: 0.5, blur: 8, dash: [10, 14] },
      { r: 238, w: 2, color: t.ringA, a: 0.55, blur: 10 },
      { r: 322, w: 1.5, color: t.ringB, a: 0.45, blur: 6, dash: [24, 18] },
      { r: 398, w: 2.5, color: t.ringA, a: 0.75, blur: 12 },
      { r: 430, w: 1.2, color: t.ringB, a: 0.45, blur: 6 },
      { r: 470, w: 5, color: t.ringA, a: 0.3, blur: 18 },
      { r: 490, w: 2.2, color: t.ringB, a: 0.9, blur: 12 },
    ];
    for (const r of rings) {
      g.save();
      g.strokeStyle = r.color;
      g.globalAlpha = r.a;
      g.lineWidth = r.w;
      g.shadowColor = r.color;
      g.shadowBlur = r.blur;
      if (r.dash) g.setLineDash(r.dash);
      g.beginPath();
      g.arc(cx, cy, r.r, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }

    // Tick marks around the outer band
    g.save();
    g.strokeStyle = t.ringB;
    g.shadowColor = t.ringB;
    g.shadowBlur = 6;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const major = i % 6 === 0;
      const r1 = 440;
      const r2 = major ? 462 : 451;
      g.globalAlpha = major ? 0.8 : 0.42;
      g.lineWidth = major ? 2.2 : 1.2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      g.stroke();
    }
    g.restore();

    // Center emblem: hexagon + compass notches
    const hex = (radius, rotation, lineWidth, alpha, color, blur = 16) => {
      g.save();
      g.strokeStyle = color;
      g.lineWidth = lineWidth;
      g.globalAlpha = alpha;
      g.shadowColor = color;
      g.shadowBlur = blur;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = rotation + (i / 6) * Math.PI * 2;
        const x = cx + Math.cos(a) * radius;
        const y = cy + Math.sin(a) * radius;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.stroke();
      g.restore();
    };
    hex(118, -Math.PI / 2, 3, 0.95, t.ringB, 18);
    hex(86, -Math.PI / 6, 1.8, 0.5, t.ringA, 10);
    hex(52, -Math.PI / 2, 2.2, 0.8, t.ringB, 12);

    // Radial spokes at hexagon vertices
    g.save();
    g.strokeStyle = t.ringA;
    g.globalAlpha = 0.55;
    g.lineWidth = 2;
    g.shadowColor = t.ringA;
    g.shadowBlur = 10;
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 118, cy + Math.sin(a) * 118);
      g.lineTo(cx + Math.cos(a) * 162, cy + Math.sin(a) * 162);
      g.stroke();
      // diamond nodes
      const dx = cx + Math.cos(a) * 162;
      const dy = cy + Math.sin(a) * 162;
      g.save();
      g.translate(dx, dy);
      g.rotate(a + Math.PI / 4);
      g.fillStyle = t.ringB;
      g.fillRect(-5, -5, 10, 10);
      g.restore();
    }
    g.restore();

    // Center core
    g.save();
    g.fillStyle = t.core;
    g.globalAlpha = 0.95;
    g.shadowColor = t.ringA;
    g.shadowBlur = 26;
    g.beginPath();
    g.arc(cx, cy, 11, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.save();
    g.strokeStyle = t.core;
    g.globalAlpha = 0.55;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, 26, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    // Cardinal arrow chevrons on the outer ring
    g.save();
    g.fillStyle = t.ringB;
    g.globalAlpha = 0.55;
    g.shadowColor = t.ringB;
    g.shadowBlur = 10;
    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI / 2);
      g.save();
      g.translate(cx + Math.cos(a) * 385, cy + Math.sin(a) * 385);
      g.rotate(a + Math.PI / 2);
      for (let k = 0; k < 2; k++) {
        g.beginPath();
        g.moveTo(-18, -10 + k * 20);
        g.lineTo(0, 2 + k * 20);
        g.lineTo(18, -10 + k * 20);
        g.lineTo(18, -1 + k * 20);
        g.lineTo(0, 11 + k * 20);
        g.lineTo(-18, -1 + k * 20);
        g.closePath();
        g.fill();
      }
      g.restore();
    }
    g.restore();

    // Soft dark vignette near outer edge
    const vg = g.createRadialGradient(cx, cy, 360, cx, cy, 500);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.48)');
    g.fillStyle = vg;
    g.fillRect(0, 0, size, size);

    g.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    return tex;
  }

  _createEnvTexture(themeKey) {
    const t = THEMES[themeKey] || THEMES.ocean;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, t.skyTop);
    grad.addColorStop(0.45, t.skyMid);
    grad.addColorStop(0.68, t.skyBottom);
    grad.addColorStop(1, '#03050d');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);

    // Soft light blobs for juicy glossy reflections
    const blob = (x, y, r, color, alpha) => {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, this._hexToRgba(color, alpha));
      rg.addColorStop(1, this._hexToRgba(color, 0));
      g.fillStyle = rg;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    blob(110, 70, 85, '#ffffff', 0.85);
    blob(330, 90, 110, t.rim, 0.55);
    blob(450, 58, 70, t.rim2, 0.5);
    blob(235, 180, 120, t.fill, 0.35);

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  _hexToRgba(hex, alpha) {
    const h = String(hex).replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((ch) => ch + ch).join('') : h, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  applyTheme(themeKey, force = false) {
    const key = THEMES[themeKey] ? themeKey : 'ocean';
    if (!force && this.themeKey === key) return;
    this.themeKey = key;
    const t = THEMES[key];

    if (!this.arenaTextures.has(key)) this.arenaTextures.set(key, this._createArenaTexture(key));
    if (!this.envTextures.has(key)) this.envTextures.set(key, this._createEnvTexture(key));

    this.skyMat.uniforms.topColor.value.set(t.skyTop);
    this.skyMat.uniforms.midColor.value.set(t.skyMid);
    this.skyMat.uniforms.bottomColor.value.set(t.skyBottom);

    if (!this.scene.fog) this.scene.fog = new THREE.Fog(t.fog, 80, 190);
    else {
      this.scene.fog.color.set(t.fog);
      this.scene.fog.near = 80;
      this.scene.fog.far = 190;
    }

    const tex = this.arenaTextures.get(key);
    this.floorMat.map = tex;
    this.floorMat.emissiveMap = tex;
    this.floorMat.needsUpdate = true;

    this.rimMat.color.set(t.rim);
    this.rimGlowMat.color.set(t.rim);
    this.rimLowerMat.color.set(t.rim2);
    this.wallMat.color.set(t.rim);

    this.hemiLight.color.set(t.hemiSky);
    this.hemiLight.groundColor.set(t.hemiGround);
    this.keyLight.color.set(t.keyLight);
    this.fillLight.color.set(t.fill);

    this.ambientParticles.material.color.set(t.ambientParticles);

    const crystalColors = [t.crystalA, t.crystalB, t.crystalC];
    for (const { mat, kind } of this.crystalMats) {
      const col = crystalColors[kind % 3];
      mat.color.set(col);
      mat.emissive.set(col);
    }
    for (const r of this.ringMeshes) {
      if (r.kind === 'rock') r.mat.color.set(t.rim);
      else r.mat.color.set(t.rim);
    }

    this.scene.environment = this.envTextures.get(key);
    this.renderer.setClearColor(new THREE.Color(t.fog), 1);
  }

  update(dt, time) {
    if (this.stars) this.stars.rotation.y += dt * 0.006;
    if (this.ambientParticles) {
      this.ambientParticles.rotation.y += dt * 0.018;
      this.ambientParticles.position.y = Math.sin(time * 0.25) * 0.6;
    }
    for (const rock of this.rockData) {
      rock.group.position.y = rock.baseY + Math.sin(time * rock.speed + rock.phase) * rock.drift;
      rock.group.rotation.y += dt * 0.025 * (rock.phase % 2 > 1 ? 1 : -1);
      for (const c of rock.crystals) {
        c.mesh.rotation.y += dt * 0.25;
      }
    }
    for (const r of this.ringMeshes) {
      if (r.kind !== 'big') continue;
      r.mesh.rotation.z += dt * r.speed;
      r.mesh.position.y = r.baseY + Math.sin(time * 0.3 + r.phase) * 0.8;
    }
    if (this.floorMat) {
      this.floorMat.emissiveIntensity = 0.72 + Math.sin(time * 1.4) * 0.05;
    }
  }
}
