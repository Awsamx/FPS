import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export function setupLightingAndRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xdcf0ff, 0.0028);

  // Studio-bright IBL environment for glossy/metallic reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;

  // Sun direction shared between sky shader and directional light
  const sunDir = new THREE.Vector3(44, 68, 34).normalize();

  // Procedural bright sky dome with glowing sun & warm horizon
  const skyGeo = new THREE.SphereGeometry(260, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir },
      uZenithColor: { value: new THREE.Color('#1d8cf8') },
      uMidColor: { value: new THREE.Color('#7dd3fc') },
      uHorizonColor: { value: new THREE.Color('#fef9e7') },
      uGroundColor: { value: new THREE.Color('#dbeafe') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = dir.y;

        vec3 sky;
        if (y >= 0.0) {
          float t1 = smoothstep(0.0, 0.25, y);
          float t2 = smoothstep(0.2, 0.85, y);
          sky = mix(uHorizonColor, uMidColor, t1);
          sky = mix(sky, uZenithColor, t2);
        } else {
          sky = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.35, y));
        }

        // Crisp sun disc + soft golden halo
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunHalo = pow(sunDot, 16.0) * 0.35 + pow(sunDot, 128.0) * 0.65;
        float sunDisc = smoothstep(0.9985, 0.9996, sunDot) * 2.2;
        sky += vec3(1.0, 0.96, 0.85) * (sunHalo + sunDisc);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);

  // 1. Bright sky/ground bounce hemisphere light (keeps shadows luminous without washing out key faces)
  const hemiLight = new THREE.HemisphereLight(0x9cd8ff, 0xe8d9c5, 0.78);
  hemiLight.position.set(0, 50, 0);
  scene.add(hemiLight);

  // 2. Primary crisp warm sunlight with high-resolution soft shadows
  const sunLight = new THREE.DirectionalLight(0xfff4de, 1.85);
  sunLight.position.copy(sunDir).multiplyScalar(85);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 190;
  const shadowExtent = 58;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);

  // 3. Cool cerulean rim/fill light from opposite side for sleek architectural contrast
  const fillLight = new THREE.DirectionalLight(0x9bd4ff, 0.38);
  fillLight.position.set(-45, 32, -38);
  scene.add(fillLight);

  // Subtle post-processing bloom so only HDR emissives (trims, plasma bolts, jump pads) glow
  const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 400);

  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.24, // crisp subtle glow
    0.3,  // radius
    1.05  // >1.0 threshold so sunlit white blocks stay sharp and never blow out
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  function handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.setSize(w, h);
  }
  window.addEventListener('resize', handleResize);

  return {
    renderer,
    scene,
    camera,
    composer,
    skyMesh,
    sunDir,
    dispose() {
      window.removeEventListener('resize', handleResize);
      pmrem.dispose();
      envTex.dispose();
    },
  };
}
