// SPDX-License-Identifier: Apache-2.0
// An illustrated Dabao, laid out on a 1024 x 515 drawing with USB-C on the left.
// Part locations use drawing coordinates. Z measures height above the PCB.
import * as T from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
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
const ink = finish("Silk", 0xe2f3e9);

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
function laminate(root) {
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
    paint.map = artwork(back, pins, holes);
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
  for (const dx of [-41,41]) for (const dy of [-52,52]) block(g,steel,dx,dy,0,17,29,9,2);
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
  const g = group(root,"USB-C",10,260);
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
    block(g,steel,199,y,0,28,6,6,1);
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

function components(root) {
  const cpu = group(root,"Baochip",544,262);
  cpu.rotation.z = Math.PI/4;
  block(cpu,black,0,0,1,134,134,10,2);
  block(cpu,epoxy,0,0,11,132,132,22,3);
  round(cpu,nickel,-52,-52,33,5,1);
  // Laser lettering on the chip package.
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f0f3e7"; ctx.textAlign = "center";
  ctx.font = "bold 48px monospace"; ctx.fillText("BAOCHIP",128,58);
  ctx.font = "bold 32px monospace"; ctx.fillText("1x",128,103);
  const print = finish("Marking",0xffffff);
  print.map = new T.CanvasTexture(canvas);
  print.transparent = true;
  part(cpu,"Marking",new T.PlaneGeometry(124,62),print,0,0,33.2);

  const chip = (x,y,w,h,n) => {
    const g = group(root,"IC",x,y);
    for(let i=0;i<n;i++) {
      const px = (i-(n-1)/2)*(w-14)/(n-1);
      for(const sign of [-1,1]) block(g,steel,px,sign*h/2,1,7,24,9,1);
    }
    block(g,black,0,0,4,w,h,22,3);
    round(g,nickel,-w/2+9,-h/2+10,26,3,1);
  };
  chip(298,170,76,52,5);
  chip(690,276,66,74,3);
  block(root,steel,518,390,0,63,38,19,4,4);
  block(root,nickel,518,390,19,52,29,2,.5,3);
  block(root,ink,404,164,1,32,47,13,2);
  block(root,gold,404,164,14,24,25,4,1);

  const pieces = [
    [240,159,1],[259,129],[297,111],[340,119],[355,166,1],[377,166,1],[420,112],
    [276,238],[318,237],[237,310,1],[237,350,1],[387,247],[406,307,1],[434,303,1],
    [424,210,1],[456,167,1],[490,134],[533,147],[578,153],[611,196,1],
    [461,369],[463,401],[534,355],[574,382,1],[620,349,1],[630,261,1],
    [674,186],[714,185],[672,220],[714,220],[671,340],[713,340],[653,384,1],
  ];
  for (const [i,[x,y,vertical]] of pieces.entries()) {
    const g = group(root,"SMD",x,y);
    if (vertical) g.rotation.z = Math.PI/2;
    block(g, i%3 ? ceramic : epoxy,0,0,1,28,14,12,1);
    for(const dx of [-12,12]) block(g,steel,dx,0,0,7,16,14,1);
  }
}

export function dabao() {
  const model = new T.Group();
  model.name = "Dabao";
  const root = group(model,"Assembly",-512,-257.5);
  root.position.z = 16;
  laminate(root);
  button(root,"PROG",320,354);
  button(root,"RESET",911,260);
  usb(root);
  components(root);
  // glTF uses metres. The header pitch is 2.54 mm.
  model.scale.setScalar(.00254/58);
  return model;
}
