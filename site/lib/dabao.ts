// SPDX-License-Identifier: Apache-2.0
import { heroView } from "../../src/lib/ui/boardView";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// The same camera and light rig render the live viewer and the offline stills.
export function studio(canvas: HTMLCanvasElement, model: T.Object3D) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1,1,1,-1,1,5000);
  camera.position.z = 2000;
  model.scale.multiplyScalar(58/.00254);
  scene.add(model, new T.HemisphereLight(0xe0f3ff, 0x789296, 1.1));
  const key = new T.DirectionalLight(0xfffdf3, 2.55);
  key.position.set(-500,860,1080);
  const fill = new T.DirectionalLight(0xc8eeff, .76);
  fill.position.set(860,-540,340);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  model.traverse(o => {
    if (o instanceof T.Mesh) {
      o.receiveShadow = true;
      o.castShadow = !o.material.map;
    }
  });
  key.castShadow = true;
  Object.assign(key.shadow.camera, {left:-600, right:600, top:600, bottom:-600, far:2400});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1024,1024);
  key.shadow.normalBias = 1.4;
  key.shadow.bias = -.0005;
  key.shadow.radius = 3;
  scene.add(key,fill);

  // Rectangular studio highlights make the metalwork read at icon sizes.
  const env = document.createElement("canvas");
  env.width = 512; env.height = 256;
  const ctx = env.getContext("2d")!;
  ctx.fillStyle = "#172226"; ctx.fillRect(0,0,512,256);
  ctx.fillStyle = "white";
  for(const x of [0,205,344,477]) ctx.fillRect(x,20,56,116);
  ctx.fillRect(0,166,512,25);
  const map = new T.CanvasTexture(env);
  map.mapping = T.EquirectangularReflectionMapping;
  map.colorSpace = T.SRGBColorSpace;
  scene.environment = map;
  scene.environmentIntensity = .77;

  function resize(w: number, h: number, width: number) {
    renderer.setSize(w,h,false);
    camera.left = -width/2;
    camera.right = width/2;
    camera.top = width*h/(2*w);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
  }
  function draw(flip: number, pitch = heroView.pitch, yaw = 0, roll = heroView.roll, zoom = 1) {
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    // Roll in the board plane before tilting, flip about the local long axis.
    model.rotation.set(pitch,yaw,roll);
    model.rotateX(flip);
    renderer.render(scene,camera);
  }
  function dispose() {
    model.traverse(o => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose();
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
    key.shadow.dispose();
    map.dispose();
    renderer.dispose();
  }
  return {resize, draw, dispose};
}

export async function loadBoard(canvas: HTMLCanvasElement, url: string) {
  const {scene} = await new GLTFLoader().loadAsync(url);
  return studio(canvas,scene);
}
