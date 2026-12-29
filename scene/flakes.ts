import * as THREE from "three";
import type { Kit } from "./types";

interface Flake {
  mode: "off" | "gather" | "burst";
  start: number;
  end: number;
  from: THREE.Vector3;
  via: THREE.Vector3;
  to: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  size: number;
}

/** Un lambeau de feuille d’or : contour déchiré, légèrement gondolé. */
function flakeGeometry(random: () => number) {
  const geometry = new THREE.CircleGeometry(1, 9);
  const p = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 1; i < p.count - 1; i++) {
    const r = 0.62 + random() * 0.5;
    p.setXYZ(i, p.getX(i) * r, p.getY(i) * r * 0.82, (random() - 0.5) * 0.42);
  }
  p.setXYZ(p.count - 1, p.getX(1), p.getY(1), p.getZ(1));
  geometry.computeVertexNormals();
  return geometry;
}

/** Feuilles d’or volantes : elles viennent dorer l’enseigne, ou jaillissent à un impact. */
export class Flakes {
  readonly mesh: THREE.InstancedMesh;
  private readonly items: Flake[];
  private cursor = 0;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly flat = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();

  constructor(kit: Kit, count: number, private readonly random: () => number) {
    const material = kit.gold.make({ side: THREE.DoubleSide, roughness: 0.24, relief: 0.5, repeat: 0.4 });
    this.mesh = new THREE.InstancedMesh(flakeGeometry(random), material, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.items = Array.from({ length: count }, () => ({
      mode: "off" as const,
      start: 0,
      end: 0,
      from: new THREE.Vector3(),
      via: new THREE.Vector3(),
      to: new THREE.Vector3(),
      axis: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
      spin: 2 + random() * 7,
      size: 0.03 + 0.075 * random() ** 2,
    }));
  }

  /** La nuée : chaque feuille se pose sur l’enseigne à l’instant où la dorure y passe. */
  gather(points: THREE.Vector3[], arrival: (x: number) => number, now: number) {
    const r = this.random;
    points.slice(0, this.items.length).forEach((point, i) => {
      const f = this.items[i];
      f.mode = "gather";
      f.to.copy(point);
      f.from.set(point.x - 3 - r() * 6, point.y + (r() - 0.35) * 5, point.z + 1 + r() * 7);
      f.via.set(point.x - 1.5 - r() * 2, point.y + (r() - 0.3) * 3, point.z + 1.5 + r() * 2);
      f.end = now + arrival(point.x) + (r() - 0.5) * 0.12;
      f.start = f.end - 0.9 - r() * 0.9;
    });
  }

  burst(origin: THREE.Vector3, now: number, count = 24, force = 1) {
    const r = this.random;
    for (let n = 0; n < count; n++) {
      const f = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % this.items.length;
      const a = r() * Math.PI * 2;
      const v = (0.8 + r() * 2.2) * force;
      f.mode = "burst";
      f.from.copy(origin);
      f.via.set(Math.cos(a) * v, (0.9 + r() * 2.4) * force, Math.sin(a) * v * 0.7 + 0.5);
      f.start = now;
      f.end = now + 0.9 + r() * 0.9;
    }
  }

  clear() {
    this.items.forEach((f) => (f.mode = "off"));
    this.cursor = 0;
  }

  update(now: number) {
    let active = 0;
    this.items.forEach((f, i) => {
      const u = (now - f.start) / (f.end - f.start);
      if (f.mode !== "off" && u >= 1) f.mode = "off";
      if (f.mode === "off" || u < 0) {
        if (f.mode !== "off") active++;
        this.scale.setScalar(0);
      } else if (f.mode === "gather") {
        active++;
        const e = u * u * (3 - 2 * u);
        const m = 1 - e;
        this.position.set(0, 0, 0).addScaledVector(f.from, m * m).addScaledVector(f.via, 2 * m * e).addScaledVector(f.to, e * e);
        this.position.y += Math.sin(u * 9 + f.spin) * 0.18 * m;
        this.rotation.setFromAxisAngle(f.axis, f.spin * (1 - u) * 1.6).slerp(this.flat, Math.max(0, (u - 0.7) / 0.3));
        this.scale.setScalar(f.size * Math.min(1, u * 5) * (1 + 0.6 * Math.max(0, (u - 0.8) / 0.2)));
      } else {
        active++;
        const t = now - f.start;
        const drag = (1 - Math.exp(-t * 2.2)) / 2.2;
        this.position.copy(f.from).addScaledVector(f.via, drag);
        this.position.y -= 0.55 * t * t;
        this.position.x += Math.sin(t * 5 + f.spin) * 0.05 * t;
        this.rotation.setFromAxisAngle(f.axis, f.spin * t);
        this.scale.setScalar(f.size * 0.75 * Math.min(1, u * 8) * (1 - u * u * u));
      }
      this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.rotation, this.scale));
    });
    this.mesh.visible = active > 0;
    if (active) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

/** Points au hasard sur la surface d’un maillage, répartis selon l’aire. */
export function scatter(meshes: THREE.Mesh[], count: number, random: () => number): THREE.Vector3[] {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const triangles: { mesh: THREE.Mesh; i: number }[] = [];
  const sums: number[] = [];
  let total = 0;
  const read = (mesh: THREE.Mesh, i: number) => {
    const { index, attributes } = mesh.geometry;
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(attributes.position as THREE.BufferAttribute, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld));
  };
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const n = (mesh.geometry.index ?? mesh.geometry.attributes.position).count;
    for (let i = 0; i < n; i += 3) {
      read(mesh, i);
      total += b.clone().sub(a).cross(c.clone().sub(a)).length();
      triangles.push({ mesh, i });
      sums.push(total);
    }
  }
  return Array.from({ length: count }, () => {
    const target = random() * total;
    let lo = 0, hi = sums.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sums[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const { mesh, i } = triangles[lo];
    read(mesh, i);
    let u = random(), v = random();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    return a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v);
  });
}
