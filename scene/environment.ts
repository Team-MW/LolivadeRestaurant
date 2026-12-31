import * as THREE from "three";

/**
 * L’éclairage de la devanture, la nuit : une pièce noire, quelques panneaux chauds.
 * Tout l’or du site n’est « éclairé » que par ce que cette pièce lui renvoie.
 */
export function createEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(30, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        varying vec3 vP;
        void main(){
          float up = vP.y * .5 + .5;
          vec3 low = vec3(.0115, .0109, .0100), mid = vec3(.0290, .0270, .0248), high = vec3(.0645, .0610, .0560);
          vec3 c = mix(low, mid, smoothstep(.1, .5, up));
          c = mix(c, high, smoothstep(.5, 1., up));
          // derrière la caméra : une lueur chaude et douce, vue par les faces planes des lettres
          float back = max(dot(vP, normalize(vec3(-.18, .30, 1.))), 0.);
          c += vec3(1.0, .84, .60) * (pow(back, 3.2) * .62 + pow(back, 40.) * 1.0);
          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
  room.add(dome);

  const panel = (w: number, h: number, pos: [number, number, number], color: number, power: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };

  panel(12, 5, [-6, 14, 5], 0xffe2ad, 13); // grand panneau chaud, en haut à gauche
  panel(1.6, 16, [-15, 2, 4], 0xffc987, 9); // tube vertical gauche
  panel(1.1, 12, [14, 4, 7], 0xffe9c9, 11); // tube vertical droit
  panel(9, 1.2, [6, -9, 9], 0xff9d4d, 3.2); // rappel ambré, bas
  panel(5, 7, [13, 9, 8], 0xffd9a0, 3.4); // débouche le côté droit
  panel(7, 7, [12, 7, -10], 0x7e7b76, 1.6); // contre-jour discret
  panel(1.4, 1.4, [3, 10, 11], 0xffffff, 34); // éclat ponctuel, comme le reflet du spot sur l’enseigne
  panel(0.9, 0.9, [-9, 6, 11], 0xfff1d6, 30);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.012, 0.1, 100);
  pmrem.dispose();
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return target.texture;
}
