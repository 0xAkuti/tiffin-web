// SPDX-License-Identifier: Apache-2.0
import { CanvasTexture, SRGBColorSpace } from "three";
import { devcon } from "./edition.js";
import { plot } from "./layers.js";

export function artwork(layers, back, pads) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048; canvas.height = 1024;
  const c = canvas.getContext("2d");
  c.scale(canvas.width/1024, canvas.height/515);
  const green = c.createLinearGradient(130,20,840,580);
  green.addColorStop(0,"#0c7f70");
  green.addColorStop(.52,"#045a50");
  green.addColorStop(1,"#043f3d");
  c.fillStyle = green;
  c.fillRect(0,0,1024,515);

  // The negative flashes in a silkscreen plot knock out ink, not copper.
  function layer(file, color, opacity, contacts) {
    const sheet = document.createElement("canvas");
    sheet.width = canvas.width; sheet.height = canvas.height;
    const ctx = sheet.getContext("2d");
    ctx.setTransform(c.getTransform());
    const vias = plot(layers[file],ctx,color,contacts);
    if (file === "gbo") {
      // Only replace the edition-specific artwork, leaving the revision,
      // license and test point legends in their original positions.
      ctx.clearRect(210,98,596,309);
      ctx.translate(0,517);
      ctx.scale(1,-1);
      devcon(ctx);
    }
    c.save();
    c.resetTransform();
    c.globalAlpha = opacity;
    c.drawImage(sheet,0,0);
    c.restore();
    // Drills stay visible through the copper pours and solder mask.
    c.fillStyle = "#033733";
    c.strokeStyle = "#7ec7a87a";
    c.lineWidth = 1;
    for (const {x,y,w} of vias) {
      c.beginPath();
      c.arc(x,y,w/4,0,2*Math.PI);
      c.fill();
      c.stroke();
    }
  }
  layer(back ? "gbl":"gtl","#9be0bf",back ? .1 : .22,back ? undefined : pads);
  layer(back ? "gbs":"gts","#e8bb67",1);
  layer(back ? "gbo":"gto","#effff4",1);
  const map = new CanvasTexture(canvas);
  map.userData.mimeType = "image/jpeg";
  map.colorSpace = SRGBColorSpace;
  return map;
}
