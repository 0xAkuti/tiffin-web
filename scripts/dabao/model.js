// SPDX-License-Identifier: Apache-2.0
// An illustrated Dabao, laid out on a 1024 x 515 drawing with USB-C on the left.
// Part locations use drawing coordinates. Z measures height above the PCB.
import * as T from "three";
import { OBB } from "three/addons/math/OBB.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { placements, mm } from "./layers.js";
import { artwork } from "./silk.js";

function finish(name, color, metalness = 0, roughness = .62) {
  return new T.MeshStandardMaterial({ name, color, metalness, roughness });
}

const mask = finish("Board edge", 0x065447);
const gold = finish("Plated contacts", 0xffc258, .42, .34);
const brass = finish("Gold switch", 0xffab29, .26, .38);
const steel = finish("Brushed steel", 0xd3e3ed, .61, .26);
const nickel = finish("Shield", 0x83989d, .46, .33);
const black = finish("Moulded plastic", 0x142127);
const epoxy = finish("Package", 0x293238, .2, .44);
const ceramic = finish("Ceramic", 0xb9885a);
const solder = finish("Solder pad",0xf3e7c7,.38,.35);

// Reuse identical geometries in the GLB for all the repeated components.
const cache = new Map();
function part(parent, name, geometry, material, x, y, z) {
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(x, -y, z);
  parent.add(mesh);
  return mesh;
}
function solid(shape, depth, bevel = 0) {
  const geo = new T.ExtrudeGeometry(shape, {
    depth: depth - 2*bevel, bevelEnabled: !!bevel, bevelSegments: 1,
    bevelThickness: bevel, bevelSize: bevel, curveSegments: 8,
  });
  geo.translate(0, 0, bevel);
  geo.deleteAttribute("uv");
  return mergeVertices(geo);
}
function profile(w, h, cut) {
  const x = w/2, y = h/2;
  const s = new T.Shape();
  if (!cut) {
    s.moveTo(-x,y); s.lineTo(x,y); s.lineTo(x,-y); s.lineTo(-x,-y);
    s.closePath();
    return s;
  }
  s.moveTo(-x+cut, y);
  s.lineTo(x-cut, y); s.lineTo(x, y-cut); s.lineTo(x, -y+cut);
  s.lineTo(x-cut, -y); s.lineTo(-x+cut, -y); s.lineTo(-x, -y+cut);
  s.lineTo(-x, y-cut); s.closePath();
  return s;
}
function block(parent, material, x, y, z, w, h, depth, bevel = 0, cut = 0) {
  const key = [w,h,depth,bevel,cut].join();
  if (!cache.has(key)) {
    const shape = profile(w-2*bevel, h-2*bevel, cut);
    cache.set(key, solid(shape, depth, bevel));
  }
  return part(parent, material.name, cache.get(key), material, x,y,z);
}
function round(parent, material, x, y, z, radius, depth, bevel = 0) {
  const key = [radius,depth,bevel].join();
  if (!cache.has(key)) {
    const shape = new T.Shape();
    shape.absarc(0, 0, radius-bevel, 0, Math.PI*2);
    cache.set(key, solid(shape, depth, bevel));
  }
  return part(parent, material.name, cache.get(key), material, x,y,z);
}
function group(parent, name, x, y) {
  const g = new T.Group();
  g.name = name;
  g.position.set(x,-y,0);
  parent.add(g);
  return g;
}

const pins = Array.from({length:16}, (_,i) => 80 + i * 58);
const holes = [[94,118],[941,118],[94,402],[941,402]];
function laminate(root,layers,pads) {
  const board = new T.Shape();
  board.moveTo(50,-17);
  for (const x of pins) {
    board.lineTo(x-16,-17);
    board.absarc(x,-17,16,Math.PI,2*Math.PI);
  }
  board.lineTo(980,-17); board.lineTo(980,-500);
  for (const x of pins.toReversed()) {
    board.lineTo(x+16,-500);
    board.absarc(x,-500,16,0,Math.PI);
  }
  board.lineTo(50,-500); board.closePath();
  for (const [x,y,r] of [...holes.map(([x,y])=>[x,y,24]), ...pins.flatMap(x=>[[x,57,12],[x,460,12]])]) {
    const hole = new T.Path();
    hole.absarc(x,-y,r,0,Math.PI*2);
    board.holes.push(hole);
  }
  part(root,"PCB",solid(board,32),mask,0,0,-32);

  // The two faces have independent silkscreens, clipped to the actual holes.
  for (const back of [false,true]) {
    const surface = new T.ShapeGeometry(board, 8);
    const uv = surface.attributes.uv;
    for (let i=0; i<uv.count; i++) uv.setXY(i, uv.getX(i)/1024, 1 + uv.getY(i)/515);
    const paint = finish(back ? "Back" : "Front", 0xffffff);
    paint.map = artwork(layers,back,pads);
    if (back) {
      // Reverse the triangles so the back also faces out in other GLB viewers.
      const indices = surface.index.array;
      for (let i=0; i<indices.length; i+=3) [indices[i],indices[i+1]]=[indices[i+1],indices[i]];
      surface.computeVertexNormals();
    }
    part(root,paint.name,surface,paint,0,0,back ? -32.1 : .1);
  }

  // Castellations and plated through holes. One pad wraps both faces.
  // Slightly proud of the laminate to keep coincident faces out of the notches.
  const pad = new T.Shape();
  pad.moveTo(-21,0); pad.lineTo(-15,0); pad.absarc(0,0,15,Math.PI,Math.PI*2);
  pad.lineTo(21,0); pad.lineTo(21,-60); pad.lineTo(-21,-60); pad.closePath();
  const hole = new T.Path();
  hole.absarc(0,-40,11.8,0,Math.PI*2);
  pad.holes.push(hole);
  const contact = solid(pad,34);
  for (const x of pins) {
    part(root, "Pad",contact,gold,x,16.5,-33);
    part(root, "Pad",contact,gold,x,500.5,-33).rotation.z = Math.PI;
  }
  const ring = new T.Shape();
  ring.absarc(0,0,29,0,Math.PI*2);
  const bore = new T.Path();
  bore.absarc(0,0,23,0,Math.PI*2);
  ring.holes.push(bore);
  const plated = solid(ring,34);
  for (const [x,y] of holes) part(root,"Mount",plated,gold,x,y,-33);
}

function button(root, name, x, y) {
  const g = group(root,name,x,y);
  if (name === "PROG") g.rotation.z = Math.PI/2;
  block(g,black,0,0,2,114,106,21,3,17);
  block(g,steel,0,0,20,110,101,21,4,19);
  block(g,nickel,0,0,40,90,83,4,1,16);
  round(g,steel,0,0,43,35,7,2);
  round(g,black,0,0,49,31,3);
  round(g,brass,0,0,51,26,17,4);
  const cap = new T.SphereGeometry(22,24,10,0,Math.PI*2,0,Math.PI/2);
  cap.deleteAttribute("uv");
  cap.rotateX(Math.PI/2);
  cap.scale(1,1,.28);
  part(g,"Cap",cap,gold,0,0,68);
}

function usb(root) {
  const g = group(root,"USB-C",9,258);
  g.scale.x = .95;
  // A hollow capsule extruded along X. The raised tongue sits inside the mouth.
  function capsule(radius) {
    const path = new T.Shape();
    path.absarc(-62,0,radius,Math.PI/2,3*Math.PI/2);
    path.absarc(62,0,radius,-Math.PI/2,Math.PI/2);
    path.closePath();
    return path;
  }
  const shell = capsule(40);
  shell.holes.push(capsule(32));
  const port = part(g,"Socket",solid(shell,186,1.8),steel,0,0,41);
  port.rotation.set(Math.PI/2,Math.PI/2,0,"ZXY");
  const liner = capsule(32);
  liner.holes.push(capsule(28));
  const plastic = part(g,"Insulator",solid(liner,115),black,4,0,41);
  plastic.rotation.copy(port.rotation);
  block(g,black,150,0,10,78,174,61,6);
  block(g,black,70,0,32,122,144,16,3);
  for (let i=0;i<12;i++) {
    const y = i*11-60.5;
    block(g,gold,68,y,48,68,6,2);

  }
  // Brushed finish across the flat crown of the folded steel shell.
  const crown = new T.PlaneGeometry(179,122,1,16);
  crown.deleteAttribute("uv");
  const colors = [];
  for (let i=0;i<crown.attributes.position.count;i++) {
    const t = crown.attributes.position.getY(i)/61;
    const value = .46 + .54*Math.cos((t-.18)*3.1)**2;
    colors.push(value,value,value);
  }
  crown.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  const brushed = finish("USB shield",0xecf7f6,.32,.38);
  brushed.vertexColors = true;
  part(g,"Shell crown",crown,brushed,93,0,83);
  for(const sign of [-1,1]) {
    for(const x of [72,165]) block(g,nickel,x,sign*96,1,30,30,12,2);
    block(g,nickel,90,sign*58,83,148,5,1);
    block(g,black,76,sign*39,83,28,19,1);
    block(g,nickel,79,sign*39,84,20,15,1);
  }
  block(g,nickel,137,0,83,3,78,1);
  block(g,nickel,21,0,83,3,105,1);
}

function components(root, layout, pads) {
  const cpu = group(root,"Baochip",...layout.U1.center);
  cpu.rotation.z = layout.U1.angle;
  const w = 4.062*mm, h = 3.762*mm;
  block(cpu,black,0,0,1,w,h,7,1);
  block(cpu,epoxy,0,0,8,w-1,h-1,15,2);
  round(cpu,nickel,-w/2+9,-h/2+9,23,3,1);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.scale(1,4/3);
  ctx.fillStyle = "#e7f0eb"; ctx.textAlign = "center";
  ctx.font = "bold 46px monospace"; ctx.fillText("BAOCHIP",128,78);
  ctx.font = "bold 37px monospace"; ctx.fillText("1x",128,138);
  const print = finish("Marking",0xffffff);
  print.map = new T.CanvasTexture(canvas);
  print.transparent = true;
  part(cpu,"Marking",new T.PlaneGeometry(85,64),print,0,0,23.2);

  for (const [name,contacts] of Object.entries(pads)) {
    if (name === "U3" || name === "U1") continue; // Header and BGA.
    const [x,y] = layout[name].center;
    const g = group(root,name,x,y);
    // Keep the entire footprint visible beyond the component's end caps.
    for (const pad of contacts) {
      const {w,h,angle} = pad;
      const land = block(g,solder,pad.x-x,pad.y-y,.2,w,h,1.8,.4,Math.min(w,h)*.12);
      land.rotation.z = -angle;
    }
    if (name === "J1") {
      for (const pad of contacts.filter(p=>p.w<30))
        block(g,steel,pad.x-x+3,pad.y-y,2,18,5,5,.8);
    } else if (name.startsWith("SW")) {
      for (const pad of contacts) {
        const dx = pad.x-x, dy = pad.y-y;
        const horizontal = Math.abs(dx)>Math.abs(dy);
        block(g,steel,.85*dx,.85*dy,2,horizontal?32:13,horizontal?13:32,8,1);
      }
    } else if (name === "Y2") {
      block(g,black,0,0,2,74,57,6,1);
      block(g,steel,0,0,8,71,55,14,3,4);
      block(g,nickel,0,0,22,61,44,2,.5,3);
    } else if (name === "U4" || name === "U6" || name === "U5") {
      const qfn = name === "U5";
      const wide = name === "U4";
      const width = qfn ? 31 : wide ? 66 : 36;
      const height = qfn ? 39 : wide ? 36 : 66;
      for (const pad of contacts) {
        const dx = pad.x-x, dy = pad.y-y;
        const horizontal = pad.w>pad.h;
        const length = qfn ? 13 : 25;
        const thickness = qfn ? 4 : 8;
        block(g,steel,dx*.85,dy*.85,2,horizontal?length:thickness,horizontal?thickness:length,8,.6);
      }
      block(g,epoxy,0,0,6,width,height,18,2);
      round(g,nickel,-width/2+6,-height/2+7,24,2.4,1);
    } else {
      const [a,b] = contacts;
      const distance = Math.hypot(b.x-a.x,b.y-a.y);
      const body = group(g,name+" body",0,0);
      body.rotation.z = Math.atan2(a.y-b.y,b.x-a.x);
      const type = name[0];
      // Body length, width, height and terminal length in mm.
      const dims = type === "L" ? [2,1.25,1, .26]
        : type === "D" ? [1.65,1.18,.88,.25]
        : distance>26 ? [1.6,.8,.78,.28]
        : distance>17 ? [1,.5,.4,.19] : [.6,.3,.28,.13];
      const [length,width,height,end] = dims.map(n => n*mm);
      // Bury each end of the core halfway into the cap. A full-length core
      // shares the cap's outer face and flickers as the board tilts.
      const capCenter = (length-end)/2;
      block(body,type === "C" ? ceramic : epoxy,0,0,2.3,2*capCenter,width,height-.3,.8);
      const toe = (distance+end)/2;
      for (const dx of [-1,1]) {
        block(body,steel,dx*capCenter,0,2,end,width+.6,height+.6,.5);
        // Start the low solder fillet inside the cap, clear of the core's sides.
        block(body,steel,dx*(capCenter+toe)/2,0,1.7,toe-capCenter,width,3,.6);
      }
    }
  }

  // Check pads, terminals and packages in the rotated chip's coordinate
  // frame. Stop export if another footprint intrudes into the Baochip.
  root.updateMatrixWorld(true);
  const inverse = cpu.matrixWorld.clone().invert();
  const bounds = new T.Box3(new T.Vector3(-w/2,-h/2,1), new T.Vector3(w/2,h/2,23));
  for (const component of root.children) {
    if (!component.isGroup || component === cpu) continue;
    component.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.geometry.computeBoundingBox();
      const local = new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
      const box = new OBB().fromBox3(mesh.geometry.boundingBox).applyMatrix4(local);
      mesh.geometry.boundingBox.getCenter(box.center).applyMatrix4(local);
      if (box.intersectsBox3(bounds)) throw Error(component.name+" intersects the Baochip");
    });
  }
}

export function dabao(layers) {
  const model = new T.Group();
  model.name = "Dabao";
  model.userData = {
    source: "https://github.com/baochip/dabao/tree/f1957a9f21be79f1a6c26d6807d0411eed38d357/production",
    hardwareLicense: "CERN-OHL-W-2.0",
    description: "Stylized illustration with custom Devcon back artwork, not for fabrication.",
  };
  const root = group(model,"Assembly",-512,-257.5);
  root.position.z = 16;
  const pads = {};
  const layout = placements(layers.positions);
  laminate(root,layers,pads);
  button(root,"PROG",...layout.SW2.center);
  button(root,"RESET",...layout.SW1.center);
  usb(root);
  components(root,layout,pads);
  model.scale.setScalar(.001/mm);
  return model;
}
