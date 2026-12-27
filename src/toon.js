// 셀 셰이딩 도구: 툰 그라디언트, 머티리얼 캐시, 역헐(inverted hull) 외곽선, 버텍스컬러 파츠 병합
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const grads = {};
export function gradientMap(steps = 3) {
  if (grads[steps]) return grads[steps];
  const data = steps === 3 ? [95, 185, 255] : steps === 2 ? [130, 255] : [70, 140, 205, 255];
  const t = new THREE.DataTexture(new Uint8Array(data), data.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return (grads[steps] = t);
}

const cache = new Map();
export function toon(color = 0xffffff, o = {}) {
  const key = JSON.stringify([color, o.vc, o.emissive, o.ei, o.steps, o.transparent, o.opacity, o.side]);
  if (!o.map && cache.has(key)) return cache.get(key);
  const m = new THREE.MeshToonMaterial({
    color, gradientMap: gradientMap(o.steps || 3), vertexColors: !!o.vc,
    emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1,
    transparent: !!o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide, map: o.map || null,
  });
  if (!o.map) cache.set(key, m);
  return m;
}

// 역헐 외곽선 (인스턴싱 지원)
const outlineCache = new Map();
export function outlineMat(thickness = 0.03, color = 0x1b1631) {
  const key = thickness + '_' + color;
  if (outlineCache.has(key)) return outlineCache.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { thickness: { value: thickness }, color: { value: new THREE.Color(color) } }]),
    vertexShader: /* glsl */`
      uniform float thickness;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vec3 p = position + normal * thickness;
        vec4 mvPosition = vec4(p, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 color;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }`,
    side: THREE.BackSide, fog: true,
  });
  outlineCache.set(key, m);
  return m;
}

// 지오메트리에 단색 버텍스 컬러 입히고 변환
const _c = new THREE.Color();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  if (!geo.index) geo = geo; // 내장 지오메트리는 모두 index 보유
  _c.set(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  _q.setFromEuler(_e.set(rx, ry, rz));
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  geo.applyMatrix4(_m);
  return geo;
}

// 두 점을 잇는 원기둥(팔/다리용)
export function limb(a, b, r0, r1, color, seg = 7) {
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
  const len = A.distanceTo(Bv);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  const mid = A.clone().add(Bv).multiplyScalar(0.5);
  const dir = Bv.clone().sub(A).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  _c.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  return g;
}

export function merge(parts) {
  if (parts.some((p) => !p.index)) parts = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return g;
}

// 툰 메쉬 + 외곽선 자식
export function toonMesh(geo, mat, outline = 0.03, shadow = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = shadow;
  mesh.receiveShadow = false;
  if (outline > 0) {
    const o = new THREE.Mesh(geo, outlineMat(outline));
    o.raycast = () => {};
    mesh.add(o);
  }
  return mesh;
}

// PBR 금속 (헬멧, 검, 방패 보스, 황금 장식) — 환경맵 반사 + 버텍스 컬러
const metalCache = new Map();
export function metal(o = {}) {
  const key = JSON.stringify(o);
  if (metalCache.has(key)) return metalCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true,
    metalness: o.metalness ?? 0.85, roughness: o.roughness ?? 0.32,
    emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1,
    envMapIntensity: o.env ?? 1.2,
  });
  metalCache.set(key, m);
  return m;
}
