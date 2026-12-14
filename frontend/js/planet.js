import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { GammaCorrectionShader } from "three/examples/jsm/shaders/GammaCorrectionShader.js";
import { CopyShader } from "three/examples/jsm/shaders/CopyShader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import Lenis from "https://unpkg.com/lenis@1.3.23/dist/lenis.mjs";

const ASSET_BASE_URL = "https://api.getlayers.ai/storage/v1/object/public/public/assets/ascend-d9857ad1f2";
const PLANET_GLB = `${ASSET_BASE_URL}/planet.glb`;
const PLANET_LIGHTS_GLB = `${ASSET_BASE_URL}/planet-lights.glb`;
const PLANET_CLOUDS_PNG = `${ASSET_BASE_URL}/planet-clouds.png`;

const CONFIG = {
  rimColor: "#c1faff",
  rimPower: 2.4,
  nightLights: 10,
  terrainDepth: 0.33,
  terrainShade: 1.3,
  oceanGlint: 0.45,
  oceanDeep: 0.12,
  oceanFlow: 3,
  oceanFlowSpeed: 0.8,
  oceanFlowScale: 2.1,
  glowColor: "#3a6cff",
  glowIntensity: 3.35,
  planetRadius: 1.95,
  spin: 0.03,
  initRotation: 2.07,
  tilt: 0.37,
  autoRotate: 0,
  cloud1Height: 1.005,
  cloud1Opacity: 0.6,
  cloud1Spin: 0.06,
  cloud2Height: 1.03,
  cloud2Opacity: 0.5,
  cloud2Spin: 0.14,
  cloud3Height: 1.075,
  cloud3Opacity: 0.5,
  cloud3Spin: 0.1,
  bgColor: "#040a1e",
  flameColor: "#3a6cff",
  flameColor2: "#c1faff",
  flameAmt: 0.15,
  atmoColor: "#9fc4ff",
  atmoCount: 320,
  atmoSize: 22,
  atmoSpeed: 0.8,
  starColor: "#cfe0ff",
  starCount: 1400,
  starSize: 1.6,
  starFlicker: 1,
  markerColor: "#ffd27a",
  markerCount: 60,
  markerSize: 16,
  markerSpeed: 0.5
};

const LAYERS = { NONE: 0, TORUS_SCENE: 1, BLOOM_SCENE: 2, ENTIRE_SCENE: 3 };

const STOPS_X = [{ p: 0, v: 0 }, { p: 0.32, v: -3.1 }, { p: 0.64, v: 3.2 }, { p: 1, v: 0 }];
const STOPS_Y = [{ p: 0, v: -4.5 }, { p: 0.32, v: 0.55 }, { p: 0.64, v: 0.45 }, { p: 1, v: 0.15 }];
const STOPS_S = [{ p: 0, v: 2.15 }, { p: 0.32, v: 1.0 }, { p: 0.64, v: 0.92 }, { p: 1, v: 1.12 }];

const SNOISE = `
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + 1.0 * C.xxx; vec3 x2 = x0 - i2 + 2.0 * C.xxx; vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0/7.0; vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z *ns.z);
  vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ *ns.x + ns.yyyy; vec4 y = y_ *ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0; vec4 s1 = floor(b1)*2.0 + 1.0; vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy,h.x); vec3 p1 = vec3(a0.zw,h.y); vec3 p2 = vec3(a1.xy,h.z); vec3 p3 = vec3(a1.zw,h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0); m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
`;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function hexToVec3(hex) {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
}

function sampleStops(stops, p) {
  if (p <= stops[0].p) return stops[0].v;
  for (let i = 1; i < stops.length; i++) {
    if (p <= stops[i].p) {
      const a = stops[i - 1];
      const b = stops[i];
      const t = clamp((p - a.p) / (b.p - a.p), 0, 1);
      const s = t * t * (3 - 2 * t);
      return lerp(a.v, b.v, s);
    }
  }
  return stops[stops.length - 1].v;
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Staggered scroll reveal
function initReveals() {
  const nodes = Array.from(document.querySelectorAll("[data-reveal]"));
  if (reducedMotion || !("IntersectionObserver" in window)) {
    nodes.forEach(el => el.classList.add("in"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.14, rootMargin: "0px 0px -6% 0px" }
  );

  nodes.forEach(el => observer.observe(el));
}

initReveals();

// Lenis smooth scroll (active only while landing portal is visible and reduced motion is off)
let lenis = null;
const authScreen = document.getElementById("authScreen");
function isLandingActive() {
  return !authScreen || !authScreen.classList.contains("hidden");
}
function syncLenis() {
  if (reducedMotion) return;
  const active = isLandingActive();
  if (active && !lenis) {
    lenis = new Lenis({ duration: 1.15, smoothWheel: true, touchMultiplier: 1.5 });
  } else if (!active && lenis) {
    lenis.destroy();
    lenis = null;
  }
}
syncLenis();
if (authScreen && typeof MutationObserver === "function") {
  new MutationObserver(syncLenis).observe(authScreen, { attributes: true, attributeFilter: ["class"] });
}

// WebGL Planet Scene
const canvas = document.querySelector(".planet-canvas");
if (canvas) {
  initPlanetScene(canvas);
}

function initPlanetScene(targetCanvas) {
  let renderer;
  try {
    renderer = new THREE.WebGL1Renderer({ canvas: targetCanvas, antialias: true });
  } catch {
    return;
  }

  const dpr = window.devicePixelRatio || 1;
  let width = window.innerWidth;
  let height = window.innerHeight;

  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 200);
  camera.position.set(0, 0, 8);
  camera.layers.enable(LAYERS.TORUS_SCENE);
  camera.layers.enable(LAYERS.BLOOM_SCENE);
  camera.layers.enable(LAYERS.ENTIRE_SCENE);
  scene.add(camera);

  const ambientLight = new THREE.AmbientLight(0xffffff, 1.8);
  ambientLight.layers.enableAll();
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(0, 10, 2);
  dirLight.layers.enableAll();
  scene.add(dirLight);

  // Composers
  const torusComposer = new EffectComposer(renderer);
  torusComposer.renderToScreen = false;
  torusComposer.setPixelRatio(dpr);
  torusComposer.setSize(width, height);
  torusComposer.addPass(new RenderPass(scene, camera));
  torusComposer.addPass(new ShaderPass(GammaCorrectionShader));
  torusComposer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), 0.22, 0.2, 0));
  torusComposer.addPass(new ShaderPass(CopyShader));

  const bloomComposer = new EffectComposer(renderer);
  bloomComposer.renderToScreen = false;
  bloomComposer.setPixelRatio(dpr);
  bloomComposer.setSize(width, height);
  bloomComposer.addPass(new RenderPass(scene, camera));
  bloomComposer.addPass(new UnrealBloomPass(new THREE.Vector2(width, height), 0.5, 0.6, 0));
  bloomComposer.addPass(new ShaderPass(GammaCorrectionShader));

  const emptyHaloTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  emptyHaloTex.needsUpdate = true;

  const FinalPass = {
    uniforms: {
      iTime: { value: 0 },
      tDiffuse: { value: null },
      torusTexture: { value: torusComposer.renderTarget1.texture },
      bloomTexture: { value: bloomComposer.renderTarget1.texture },
      haloTexture: { value: emptyHaloTex },
      uBg: { value: hexToVec3(CONFIG.bgColor) },
      uFlameA: { value: hexToVec3(CONFIG.flameColor) },
      uFlameB: { value: hexToVec3(CONFIG.flameColor2) },
      uFlameAmt: { value: CONFIG.flameAmt }
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float iTime; uniform sampler2D tDiffuse; uniform sampler2D bloomTexture; uniform sampler2D torusTexture; uniform sampler2D haloTexture;
      uniform vec3 uBg; uniform vec3 uFlameA; uniform vec3 uFlameB; uniform float uFlameAmt;
      varying vec2 vUv;
      vec3 warp3d(vec3 pos, float t){ float curv=.8,a=1.9,b=0.7; pos*=2.;
        pos.x+=curv*sin(t+a*pos.y)+t*b; pos.y+=curv*cos(t+a*pos.x);
        pos.y+=curv*sin(t+a*pos.z)+t*b; pos.z+=curv*cos(t+a*pos.y);
        pos.z+=curv*sin(t+a*pos.x)+t*b; pos.x+=curv*cos(t+a*pos.z);
        return 0.5+0.5*cos(pos.xyz+vec3(1,2,4)); }
      void main(){
        vec2 uv = 2.*vUv - 1.;
        vec3 w = pow(warp3d(vec3(uv.x, sin(uv.y), uv.y), iTime*1.5), vec3(1.5));
        vec3 flame = 1.5*uFlameA*w.x; flame*=w.y; flame += uFlameB*w.z;
        flame *= smoothstep(0.25, 1., abs(uv.y));
        float md = smoothstep(-0.7, 1., -uv.y*uv.x); flame *= md*md;
        vec3 bg = uBg * (1.0 - 0.4 * length(uv));
        vec3 halo = texture2D(haloTexture, vUv).xyz;
        gl_FragColor = vec4(bg + flame*uFlameAmt + texture2D(bloomTexture, vUv).xyz + texture2D(torusTexture, vUv).xyz + texture2D(tDiffuse, vUv).xyz + halo, 1.);
      }`
  };

  const finalPass = new ShaderPass(FinalPass);
  const finalComposer = new EffectComposer(renderer);
  finalComposer.setPixelRatio(dpr);
  finalComposer.setSize(width, height);
  finalComposer.addPass(new RenderPass(scene, camera));
  finalComposer.addPass(finalPass);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.enabled = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = CONFIG.autoRotate;
  controls.minDistance = 3.5;
  controls.maxDistance = 16;
  controls.target.set(0, 0, 0);

  // Scene hierarchy
  const worldGroup = new THREE.Group();
  worldGroup.position.set(STOPS_X[0].v, STOPS_Y[0].v, 0);
  worldGroup.scale.setScalar(STOPS_S[0].v);
  scene.add(worldGroup);

  const planetGroup = new THREE.Group();
  planetGroup.rotation.z = CONFIG.tilt;
  planetGroup.rotation.y = CONFIG.initRotation;
  worldGroup.add(planetGroup);

  const cloudGroup = new THREE.Group();
  cloudGroup.rotation.z = CONFIG.tilt;
  cloudGroup.visible = false;
  worldGroup.add(cloudGroup);

  // Atmosphere billboard halo
  const glowMat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uGlow: { value: hexToVec3(CONFIG.glowColor) },
      uIntensity: { value: CONFIG.glowIntensity }
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 uGlow; uniform float uIntensity; varying vec2 vUv;
      void main(){
        float d = length(vUv - 0.5) * 2.0;
        float a = pow(clamp(1.0 - d, 0.0, 1.0), 2.2);
        gl_FragColor = vec4(uGlow * a * uIntensity, a);
      }`
  });
  const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glowMat);
  glowMesh.scale.setScalar(CONFIG.planetRadius * 2.3);
  glowMesh.layers.set(LAYERS.ENTIRE_SCENE);
  glowMesh.layers.enable(LAYERS.BLOOM_SCENE);
  worldGroup.add(glowMesh);

  // Shared animation timers
  const planetTime = { value: 0 };
  const cloudTime = { value: 0 };
  const starTime = { value: 0 };
  const markerTime = { value: 0 };
  const resolutionVec = new THREE.Vector2(width * dpr, height * dpr);

  // Ambient atmosphere motes
  const atmoGeo = new THREE.BufferGeometry();
  const atmoPos = new Float32Array(CONFIG.atmoCount * 3);
  const atmoSizeAttr = new Float32Array(CONFIG.atmoCount);
  const atmoSeedAttr = new Float32Array(CONFIG.atmoCount);
  for (let i = 0; i < CONFIG.atmoCount; i++) {
    atmoPos[i * 3] = Math.random() * 2 - 1;
    atmoPos[i * 3 + 1] = Math.random() * 2 - 1;
    atmoPos[i * 3 + 2] = Math.random() * 2 - 1;
    atmoSizeAttr[i] = CONFIG.atmoSize * (0.4 + Math.random());
    atmoSeedAttr[i] = Math.random() * 100;
  }
  atmoGeo.setAttribute("position", new THREE.BufferAttribute(atmoPos, 3));
  atmoGeo.setAttribute("size", new THREE.BufferAttribute(atmoSizeAttr, 1));
  atmoGeo.setAttribute("seed", new THREE.BufferAttribute(atmoSeedAttr, 1));

  const atmoMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uRes: { value: resolutionVec },
      uColor: { value: hexToVec3(CONFIG.atmoColor) }
    },
    vertexShader: `
      attribute float size; attribute float seed; uniform float uTime; uniform vec2 uRes;
      varying float vA;
      vec3 warp(vec3 p, float t){ float c=0.9,a=1.9,b=0.02,s=0.05; p*=2.;
        p.x+=c*sin(s*t+a*p.y)+t*b; p.y+=c*cos(s*t+a*p.x); p.y+=c*sin(s*t+a*p.z)+t*b;
        p.z+=c*cos(s*t+a*p.y); p.z+=c*sin(s*t+a*p.x)+t*b; p.x+=c*cos(s*t+a*p.z);
        return cos(p+vec3(1,2,4)); }
      void main(){
        vec3 v = position*4.0 + warp(position, uTime)*1.2;
        vec4 mv = modelViewMatrix * vec4(v, 1.0);
        float r = length(v); float farF = 1.0 - smoothstep(5.0, 6.5, r); float nearF = smoothstep(0.0, 0.5, -mv.z);
        vA = farF * nearF;
        gl_PointSize = size * uRes.y / 900.0 / -mv.z; gl_PointSize = max(gl_PointSize, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; varying float vA;
      void main(){ vec2 p = gl_PointCoord - 0.5; float l = length(p); if (l > 0.5) discard;
        float tex = smoothstep(0.5, 0.0, l); gl_FragColor = vec4(uColor * tex, tex * vA * 0.55); }`
  });

  const atmoPoints = new THREE.Points(atmoGeo, atmoMat);
  atmoPoints.frustumCulled = false;
  atmoPoints.layers.set(LAYERS.ENTIRE_SCENE);
  atmoPoints.layers.enable(LAYERS.BLOOM_SCENE);
  atmoPoints.onBeforeRender = () => {
    const nowSec = performance.now() * 0.001;
    atmoMat.uniforms.uTime.value = nowSec * CONFIG.atmoSpeed * 8;
    atmoPoints.position.copy(camera.position);
    finalPass.uniforms.iTime.value = nowSec;
  };
  scene.add(atmoPoints);

  // Starfield (sphere r = 90)
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(CONFIG.starCount * 3);
  const starSeed = new Float32Array(CONFIG.starCount);
  const starBright = new Float32Array(CONFIG.starCount);
  for (let i = 0; i < CONFIG.starCount; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const r = 90;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    starPos[i * 3 + 2] = r * Math.cos(phi);
    starSeed[i] = Math.random() * Math.PI * 2;
    starBright[i] = 0.35 + Math.random() * 0.65;
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("seed", new THREE.BufferAttribute(starSeed, 1));
  starGeo.setAttribute("bright", new THREE.BufferAttribute(starBright, 1));

  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: starTime,
      uSize: { value: CONFIG.starSize },
      uFlicker: { value: CONFIG.starFlicker },
      uColor: { value: hexToVec3(CONFIG.starColor) },
      uRes: { value: resolutionVec }
    },
    vertexShader: `
      attribute float seed; attribute float bright;
      uniform float uTime; uniform float uSize; uniform float uFlicker; uniform vec2 uRes;
      varying float vTw;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float tw = 0.6 + 0.4 * sin(uTime * uFlicker + seed);
        vTw = bright * tw;
        gl_PointSize = max(uSize * uRes.y / 900.0 * (90.0 / max(-mv.z, 1.0)), 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; varying float vTw;
      void main(){
        vec2 p = gl_PointCoord - 0.5; float l = length(p); if (l > 0.5) discard;
        float core = smoothstep(0.5, 0.0, l);
        gl_FragColor = vec4(uColor, core * vTw);
      }`
  });

  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.frustumCulled = false;
  starPoints.layers.set(LAYERS.ENTIRE_SCENE);
  scene.add(starPoints);

  // Cloud shells
  const texLoader = new THREE.TextureLoader();
  const cloudMeshes = [];
  const cloudConfigs = [
    { h: CONFIG.cloud1Height, o: CONFIG.cloud1Opacity, s: CONFIG.cloud1Spin, ry: 0.0, phase: 0.0 },
    { h: CONFIG.cloud2Height, o: CONFIG.cloud2Opacity, s: CONFIG.cloud2Spin, ry: 2.2, phase: 13.0 },
    { h: CONFIG.cloud3Height, o: CONFIG.cloud3Opacity, s: CONFIG.cloud3Spin, ry: 4.3, phase: 27.0 }
  ];

  texLoader.load(PLANET_CLOUDS_PNG, (cloudTex) => {
    cloudTex.wrapS = THREE.RepeatWrapping;
    cloudTex.wrapT = THREE.RepeatWrapping;
    cloudTex.repeat.set(5, 5);

    cloudConfigs.forEach((layer) => {
      const mat = new THREE.MeshStandardMaterial({
        map: cloudTex,
        transparent: true,
        depthWrite: false
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = cloudTime;
        shader.uniforms.noiseScale = { value: 20.0 };
        shader.uniforms.uSpeedX = { value: 1.0 };
        shader.uniforms.uSpeedY = { value: 2.0 };
        shader.uniforms.uSpeedZ = { value: 2.0 };
        shader.uniforms.uOpacity = { value: layer.o };
        shader.uniforms.uPhase = { value: layer.phase };

        shader.vertexShader = "varying vec2 vCloudUv;\n" + shader.vertexShader.replace(
          "void main() {",
          "void main() {\nvCloudUv = uv;"
        );

        const cloudHeader = `
          uniform float uTime;
          uniform float noiseScale;
          uniform float uSpeedX;
          uniform float uSpeedY;
          uniform float uSpeedZ;
          uniform float uOpacity;
          uniform float uPhase;
          varying vec2 vCloudUv;
          ${SNOISE}
        `;
        shader.fragmentShader = cloudHeader + shader.fragmentShader.replace(
          "#include <dithering_fragment>",
          `
          #include <dithering_fragment>
          gl_FragColor.rgb = vec3(1.0);
          float cloudNoise = snoise(vec3(vCloudUv.x * noiseScale + uTime * uSpeedX + uPhase, vCloudUv.y * noiseScale - uTime * uSpeedY + uPhase, uTime * uSpeedZ + uPhase));
          float cloudNdv = max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0);
          float cloudEdge = pow(1.0 - cloudNdv, 3.0);
          float cloudMod = mix(cloudNoise, 1.0, cloudEdge);
          float cloudNdl = dot(normalize(vNormal), normalize(vec3(-0.9, 0.18, 0.4)));
          float cloudDay = 1.0 - smoothstep(0.30, -0.30, cloudNdl) * 0.9;
          gl_FragColor.a *= cloudMod * uOpacity * cloudDay;
          `
        );
      };

      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(CONFIG.planetRadius * layer.h, 64, 64),
        mat
      );
      mesh.rotation.y = layer.ry;
      mesh.renderOrder = 2;
      mesh.layers.set(LAYERS.ENTIRE_SCENE);
      cloudGroup.add(mesh);
      cloudMeshes.push({ mesh, spin: layer.s });
    });
  });

  // Load Planet Lights + Planet GLB
  const gltfLoader = new GLTFLoader();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.5/");
  gltfLoader.setDRACOLoader(dracoLoader);

  let planetLoaded = false;
  let entryElapsed = reducedMotion ? 1.9 : 0;
  const ENTRY_DUR = 1.9;
  const ENTRY_START_Y = -6.5;

  gltfLoader.load(PLANET_LIGHTS_GLB, (lightsGltf) => {
    let nightTex = null;
    lightsGltf.scene.traverse((obj) => {
      if (!nightTex && obj.isMesh && obj.material && obj.material.map) {
        nightTex = obj.material.map;
      }
    });

    gltfLoader.load(PLANET_GLB, (planetGltf) => {
      let planetMesh = null;
      planetGltf.scene.traverse((obj) => {
        if (!planetMesh && obj.isMesh) planetMesh = obj;
      });
      if (!planetMesh) return;

      planetMesh.geometry.computeBoundingSphere();
      const rawRadius = planetMesh.geometry.boundingSphere.radius || 1;
      const scaleFactor = CONFIG.planetRadius / rawRadius;
      planetMesh.scale.setScalar(scaleFactor);

      const mat = planetMesh.material.clone();
      mat.metalness = 0;
      mat.roughness = 1;
      mat.envMapIntensity = 0;

      mat.onBeforeCompile = (shader) => {
        shader.uniforms.time = planetTime;
        shader.uniforms.noiseScale = { value: 30 };
        shader.uniforms.speedX = { value: 1.5 };
        shader.uniforms.speedY = { value: 2.0 };
        shader.uniforms.speedZ = { value: 2.5 };
        shader.uniforms.rimColor = { value: hexToVec3(CONFIG.rimColor) };
        shader.uniforms.rimPower = { value: CONFIG.rimPower };
        shader.uniforms.nightBlendTexture = { value: nightTex || emptyHaloTex };
        shader.uniforms.nightLights = { value: CONFIG.nightLights };
        shader.uniforms.terrainDepth = { value: CONFIG.terrainDepth };
        shader.uniforms.terrainShade = { value: CONFIG.terrainShade };
        shader.uniforms.oceanGlint = { value: CONFIG.oceanGlint };
        shader.uniforms.oceanDeep = { value: CONFIG.oceanDeep };
        shader.uniforms.oceanFlow = { value: CONFIG.oceanFlow };
        shader.uniforms.oceanFlowSpeed = { value: CONFIG.oceanFlowSpeed };
        shader.uniforms.oceanFlowScale = { value: CONFIG.oceanFlowScale };

        shader.vertexShader = "varying vec2 vCustomUv;\n" + shader.vertexShader.replace(
          "void main() {",
          "void main() {\nvCustomUv = uv;"
        );

        const fragHeader = `
          uniform float time;
          uniform float noiseScale;
          uniform float speedX;
          uniform float speedY;
          uniform float speedZ;
          uniform vec3 rimColor;
          uniform float rimPower;
          uniform sampler2D nightBlendTexture;
          uniform float nightLights;
          uniform float terrainDepth;
          uniform float terrainShade;
          uniform float oceanGlint;
          uniform float oceanDeep;
          uniform float oceanFlow;
          uniform float oceanFlowSpeed;
          uniform float oceanFlowScale;
          varying vec2 vCustomUv;
          ${SNOISE}
        `;

        shader.fragmentShader = fragHeader + shader.fragmentShader.replace(
          "#include <dithering_fragment>",
          `
          #include <dithering_fragment>
          vec3 normalizedNormal = normalize(vNormal);
          vec3 viewDir = normalize(vViewPosition);
          float rim = 1.0 - max(dot(viewDir, normalizedNormal), 0.0);
          rim = pow(rim, rimPower); rim = pow(rim, 1.5); rim *= 0.7;
          vec3 currentColor = gl_FragColor.rgb;
          float blueDom = currentColor.b - max(currentColor.r, currentColor.g);
          float waterMask = clamp(smoothstep(-0.005, 0.03, blueDom), 0.0, 1.0);
          float shimmer = snoise(vec3(vCustomUv.x * noiseScale + time * speedX, vCustomUv.y * noiseScale - time * speedY, time * speedZ));
          gl_FragColor.rgb += waterMask * shimmer * 0.025;
          float fT = time * oceanFlowSpeed * 4.0;
          float fS = 4.0 * oceanFlowScale;
          float warp = snoise(vec3(vCustomUv.x * fS - fT * 0.5, vCustomUv.y * fS + fT * 0.4, fT * 0.5));
          float flow = snoise(vec3(vCustomUv.x * fS * 2.0 + fT * 0.6 + warp, vCustomUv.y * fS * 2.0 - fT * 0.5, fT * 0.7));
          flow = warp * 0.6 + flow * 0.4;
          gl_FragColor.rgb += waterMask * flow * 0.12 * oceanFlow;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.01, 0.06, 0.16), waterMask * oceanDeep);
          vec3 finalColor = mix(gl_FragColor.rgb, rimColor, rim);
          gl_FragColor = vec4(finalColor, 1.0);
          vec3 surfPos = -vViewPosition;
          float terrH = dot(texture2D(map, vCustomUv).rgb, vec3(0.299, 0.587, 0.114));
          vec3 sigX = dFdx(surfPos), sigY = dFdy(surfPos);
          vec3 vR1 = cross(sigY, normalizedNormal), vR2 = cross(normalizedNormal, sigX);
          float fDet = dot(sigX, vR1);
          vec3 vGrad = sign(fDet) * (dFdx(terrH) * vR1 + dFdy(terrH) * vR2);
          vec3 bumpedNormal = normalize(abs(fDet) * normalizedNormal - terrainDepth * vGrad);
          vec3 shadeNormal = mix(bumpedNormal, normalizedNormal, waterMask);
          vec3 cityLights = texture2D(nightBlendTexture, vCustomUv).rgb * gl_FragColor.rgb * nightLights;
          vec3 viewSunDir = normalize(vec3(-0.9, 0.18, 0.4));
          float ndl = dot(normalizedNormal, viewSunDir);
          float dayAmt = smoothstep(-0.05, 0.35, ndl);
          float relief = dot(shadeNormal, viewSunDir) - ndl;
          gl_FragColor.rgb *= clamp(1.0 + relief * terrainShade * dayAmt, 0.55, 1.6);
          float nightFactor  = smoothstep(0.18, -0.30, ndl);
          float lightsFactor = smoothstep(0.30, -0.35, ndl);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.08, nightFactor);
          gl_FragColor.rgb += cityLights * lightsFactor;
          vec3 halfDir = normalize(viewSunDir + viewDir);
          float ripple = snoise(vec3(vCustomUv * 240.0, time * 4.0));
          float ndh = max(dot(normalizedNormal, halfDir) + ripple * 0.02, 0.0);
          float glint = pow(ndh, 140.0);
          gl_FragColor.rgb += glint * waterMask * dayAmt * oceanGlint * vec3(1.0, 0.97, 0.88);
          `
        );
      };

      planetMesh.material = mat;
      planetMesh.layers.set(LAYERS.ENTIRE_SCENE);
      planetGroup.add(planetMesh);

      addLandMarkers(planetMesh, mat.map);
      cloudGroup.visible = true;
      planetLoaded = true;
    });
  });

  function addLandMarkers(planetMesh, baseMap) {
    const geom = planetMesh.geometry;
    const posAttr = geom.attributes.position;
    const uvAttr = geom.attributes.uv;
    if (!posAttr) return;

    let imgData = null;
    let imgW = 0;
    let imgH = 0;
    if (baseMap && baseMap.image) {
      try {
        const img = baseMap.image;
        const off = document.createElement("canvas");
        off.width = img.width || img.videoWidth || 512;
        off.height = img.height || img.videoHeight || 256;
        const ctx = off.getContext("2d");
        ctx.drawImage(img, 0, 0, off.width, off.height);
        imgData = ctx.getImageData(0, 0, off.width, off.height).data;
        imgW = off.width;
        imgH = off.height;
      } catch {
        imgData = null;
      }
    }

    const index = geom.index;
    const triCount = index ? index.count / 3 : posAttr.count / 3;
    const cumArea = new Float32Array(triCount);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    let totalArea = 0;

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(posAttr, i0);
      b.fromBufferAttribute(posAttr, i1);
      c.fromBufferAttribute(posAttr, i2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      totalArea += ab.cross(ac).length() * 0.5;
      cumArea[t] = totalArea;
    }

    const points = [];
    const seeds = [];
    const uvA = new THREE.Vector2();
    const uvB = new THREE.Vector2();
    const uvC = new THREE.Vector2();
    const pt = new THREE.Vector3();

    let attempts = 0;
    while (points.length < CONFIG.markerCount * 3 && attempts < CONFIG.markerCount * 40) {
      attempts++;
      const target = Math.random() * totalArea;
      let lo = 0;
      let hi = triCount - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumArea[mid] < target) lo = mid + 1;
        else hi = mid;
      }

      const i0 = index ? index.getX(lo * 3) : lo * 3;
      const i1 = index ? index.getX(lo * 3 + 1) : lo * 3 + 1;
      const i2 = index ? index.getX(lo * 3 + 2) : lo * 3 + 2;

      let r1 = Math.random();
      let r2 = Math.random();
      if (r1 + r2 > 1) {
        r1 = 1 - r1;
        r2 = 1 - r2;
      }
      const r0 = 1 - r1 - r2;

      if (imgData && uvAttr) {
        uvA.fromBufferAttribute(uvAttr, i0);
        uvB.fromBufferAttribute(uvAttr, i1);
        uvC.fromBufferAttribute(uvAttr, i2);
        const u = (((uvA.x * r0 + uvB.x * r1 + uvC.x * r2) % 1) + 1) % 1;
        const v = (((uvA.y * r0 + uvB.y * r1 + uvC.y * r2) % 1) + 1) % 1;
        const px = Math.min(imgW - 1, Math.floor(u * imgW));
        const py = Math.min(imgH - 1, Math.floor((1 - v) * imgH));
        const idx = (py * imgW + px) * 4;
        const cr = imgData[idx];
        const cg = imgData[idx + 1];
        const cb = imgData[idx + 2];
        if (cb > cr + 6 && cb > cg + 6) continue;
      }

      a.fromBufferAttribute(posAttr, i0);
      b.fromBufferAttribute(posAttr, i1);
      c.fromBufferAttribute(posAttr, i2);
      pt.set(
        a.x * r0 + b.x * r1 + c.x * r2,
        a.y * r0 + b.y * r1 + c.y * r2,
        a.z * r0 + b.z * r1 + c.z * r2
      ).multiplyScalar(1.012);

      points.push(pt.x, pt.y, pt.z);
      seeds.push(Math.random());
    }

    const markerGeo = new THREE.BufferGeometry();
    markerGeo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    markerGeo.setAttribute("seed", new THREE.Float32BufferAttribute(seeds, 1));

    const markerMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: markerTime,
        uColor: { value: hexToVec3(CONFIG.markerColor) },
        uSize: { value: CONFIG.markerSize },
        uSpeed: { value: CONFIG.markerSpeed },
        uRes: { value: resolutionVec }
      },
      vertexShader: `
        attribute float seed; uniform float uSize; uniform vec2 uRes;
        varying float vSeed; varying float vFade;
        void main(){
          vSeed = seed;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 vn = normalize(normalMatrix * normalize(position));
          vec3 vd = normalize(-mv.xyz);
          vFade = smoothstep(0.15, 0.5, dot(vn, vd));
          gl_PointSize = max(uSize * uRes.y / 900.0 * (7.0 / max(-mv.z, 1.0)), 2.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uTime; uniform float uSpeed;
        varying float vSeed; varying float vFade;
        void main(){
          if (vFade <= 0.001) discard;
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p) * 2.0;
          if (d > 1.0) discard;
          float core = smoothstep(0.30, 0.0, d) * 1.2;
          float ph = fract(uTime * uSpeed + vSeed);
          float ring = smoothstep(0.07, 0.0, abs(d - ph)) * (1.0 - ph);
          gl_FragColor = vec4(uColor, clamp(core + ring, 0.0, 1.0) * vFade);
        }`
    });

    const markerPoints = new THREE.Points(markerGeo, markerMat);
    markerPoints.layers.set(LAYERS.ENTIRE_SCENE);
    markerPoints.layers.enable(LAYERS.BLOOM_SCENE);
    planetMesh.add(markerPoints);
  }

  // Resize handler
  window.addEventListener("resize", () => {
    width = window.innerWidth;
    height = window.innerHeight;
    const curDpr = window.devicePixelRatio || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(curDpr);
    renderer.setSize(width, height, false);
    torusComposer.setPixelRatio(curDpr);
    torusComposer.setSize(width, height);
    bloomComposer.setPixelRatio(curDpr);
    bloomComposer.setSize(width, height);
    finalComposer.setPixelRatio(curDpr);
    finalComposer.setSize(width, height);
    resolutionVec.set(width * curDpr, height * curDpr);
  });

  // Scroll choreography state
  let curP = 0;
  let curX = STOPS_X[0].v;
  let curY = STOPS_Y[0].v;
  let curS = STOPS_S[0].v;
  let spinPhase = 0;
  let prevTime = performance.now();

  function animate(now) {
    requestAnimationFrame(animate);

    const isLandingVisible = isLandingActive();
    targetCanvas.style.display = isLandingVisible ? "block" : "none";
    syncLenis();
    if (lenis && isLandingVisible) {
      lenis.raf(now);
    }
    if (!isLandingVisible) {
      prevTime = now;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) * 0.001));
    prevTime = now;

    planetTime.value += dt / 12;
    cloudTime.value += dt / 20;
    starTime.value += dt;
    markerTime.value += dt;

    if (!reducedMotion) {
      spinPhase += dt * CONFIG.spin;
      for (const c of cloudMeshes) {
        c.mesh.rotation.y += dt * c.spin;
      }
    }

    const scrollRange = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pTarget = clamp(window.scrollY / scrollRange, 0, 1);
    curP += (pTarget - curP) * Math.min(1, dt * 4.5);

    const sideScale = clamp(window.innerWidth / 1200, 0.5, 1);
    const targetX = sampleStops(STOPS_X, curP) * sideScale;
    const targetY = sampleStops(STOPS_Y, curP);
    const targetS = sampleStops(STOPS_S, curP);

    const k = Math.min(1, dt * 3.2);
    curX += (targetX - curX) * k;
    curY += (targetY - curY) * k;
    curS += (targetS - curS) * k;

    let entryY = 0;
    if (planetLoaded && entryElapsed < ENTRY_DUR && !reducedMotion) {
      entryElapsed = Math.min(ENTRY_DUR, entryElapsed + dt);
      const t = entryElapsed / ENTRY_DUR;
      const eased = 1 - Math.pow(1 - t, 3);
      entryY = ENTRY_START_Y * (1 - eased);
    }

    worldGroup.position.set(curX, curY + entryY, 0);
    worldGroup.scale.setScalar(curS);
    planetGroup.rotation.y = CONFIG.initRotation + spinPhase + curP * Math.PI * 1.6;
    cloudGroup.rotation.y = curP * Math.PI * 0.4;

    glowMesh.quaternion.copy(camera.quaternion);
    controls.update();

    camera.layers.set(LAYERS.TORUS_SCENE);
    torusComposer.render();
    camera.layers.set(LAYERS.BLOOM_SCENE);
    bloomComposer.render();
    camera.layers.set(LAYERS.ENTIRE_SCENE);
    finalComposer.render();
  }

  requestAnimationFrame(animate);
}
