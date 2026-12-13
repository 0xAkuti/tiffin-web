// SPDX-License-Identifier: Apache-2.0
// Vector artwork for the solder mask and silkscreen, embedded in the model.
// Traces are illustrative, not an electrical routing diagram.
import { CanvasTexture, SRGBColorSpace } from "three";

export function artwork(back, pins, holes) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048; canvas.height = 1024;
  const c = canvas.getContext("2d");
  c.scale(2,1024/515);
  if (back) { c.translate(0,517); c.scale(1,-1); }
  const green = c.createLinearGradient(130,20,840,580);
  green.addColorStop(0,"#0c7f70");
  green.addColorStop(.52,"#045a50");
  green.addColorStop(1,"#043f3d");
  c.fillStyle = green;
  c.fillRect(0,0,1024,515);

  function text(label, x, y, size, angle = 0) {
    c.save();
    c.translate(x,y);
    c.rotate(angle);
    c.fillStyle = "#e3f6e8";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `bold ${size}px monospace`;
    c.fillText(label,0,0);
    c.restore();
  }
  function disk(x,y,r,fill) {
    c.beginPath();
    c.arc(x,y,r,0,Math.PI*2);
    c.fillStyle = fill;
    c.fill();
  }
  function trace(x,y,tx,ty) {
    const d = Math.min(Math.abs(tx-x),Math.abs(ty-y));
    c.beginPath();
    c.moveTo(x,y);
    c.lineTo(x,y+(Math.abs(ty-y)-d)*Math.sign(ty-y));
    c.lineTo(x+d*Math.sign(tx-x),ty);
    c.lineTo(tx,ty);
    c.lineWidth = 2.4;
    c.strokeStyle = "#90e5c54d";
    c.stroke();
  }
  for(const [x,y] of holes) {
    disk(x,y,32,"#002622");
    disk(x,y,30,"#ffdf89");
  }
  if (back) {
    for(let i=0;i<4;i++) {
      trace(106+i*12,232,256,106+9*i);
      trace(106+i*12,284,256,408-9*i);
      trace(600+i*15,62,534,110+i*9);
    }
    for (const [x,y] of [[151,237],[174,284]]) {
      disk(x,y,18,"#e7f1e7"); disk(x,y,14,"#062a22"); disk(x,y,11,"#ffbd42");
    }
    for (const x of [81,177]) for (const y of [162,358]) {
      c.beginPath(); c.roundRect(x-23,y-12,46,24,12);
      c.fillStyle = "#ffda88"; c.fill();
      c.beginPath(); c.roundRect(x-18,y-7,36,14,7);
      c.fillStyle = "#16413b"; c.fill();
    }
    const turn = -Math.PI/2;
    text("U+",116,237,19,turn); text("U−",132,284,19,turn);
    text("dabao",250,260,55,turn);
    text("CROSSBAR",364,260,34,turn);
    text("DEVCON",505,260,56,turn);
    text("CE",680,260,138,turn);
    text("bunnie",832,260,29,turn);
    text("v3e 02/26",876,260,29,turn);
    text("CERN OHL-W-2.0",936,260,23,turn);
  } else {
    for(let i=0;i<12;i++) trace(183,200+i*11,543,198+i*10);
    for(let i=0;i<pins.length;i++) {
      const x = pins[i];
      trace(x,58,540,196+Math.abs(i-8)*6);
      trace(x,467,540,340-Math.abs(i-8)*6);
    }
    for(let i=0;i<7;i++) trace(860+i*8,325,570,290+i*9);
    for(const [x,y] of [[250,217],[222,248],[457,109],[501,187],[569,110],[821,121],[631,365],[389,328],[752,221],[812,363],[263,391]]) {
      disk(x,y,6,"#85b9a2"); disk(x,y,3.8,"#042d26");
    }
    // Local contact shading under components remains visible in unlit previews.
    for(const [x,y,w,h,angle] of [[105,260,190,196,0],[320,354,115,113,0],[911,260,116,111,0],
      [298,170,76,53,0],[690,276,66,74,0],[544,262,134,134,Math.PI/4],[518,390,62,36,0]]) {
      c.save(); c.translate(x,y); c.rotate(angle);
      c.shadowColor="#001c19"; c.shadowBlur=22;
      c.shadowOffsetX=6; c.shadowOffsetY=12;
      c.fillStyle="#072f2b"; c.fillRect(-w/2,-h/2,w,h);
      c.restore();
    }
    text("PROG",405,362,22,-Math.PI/2);
    text("RESET",903,344,22);
    text("dabao",786,253,45,-Math.PI/2);
    text("BAOCHIP",821,258,20,-Math.PI/2);
    text("U1",439,253,16); text("U2",689,139,17);
    text("PB1",718,103,24); text("PC1",718,416,24);
    for (const [i,label] of ["","VBUS","GND","","","","PB4","GND","PB3","PB2","RUN","","GND","PB11","PB12",""].entries()) {
      if(label) text(label,pins[i],93,17);
    }
    for (const [i,label] of ["","PC13","PC12","GND","","","PC9","PC8","","PC7","PC6","","GND","PC0","PB14",""].entries()) {
      if(label) text(label,pins[i],425,15);
    }
  }
  const map = new CanvasTexture(canvas);
  map.userData.mimeType = "image/jpeg";
  map.colorSpace = SRGBColorSpace;
  return map;
}
