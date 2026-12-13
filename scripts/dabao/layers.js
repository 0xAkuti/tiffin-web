// SPDX-License-Identifier: Apache-2.0
// Read the subset of KiCad's metric 4.6 plots used by Dabao's production files.
// Keep component pad centres and artwork in one coordinate system. The board in
// the plots has USB at the top. Rotate it left for the web model (both faces).
export const mm = 58 / 2.54;
export const point = (x,y) => [50 + (-y-59.5)*mm, 258.5 - (x-132)*mm];

function aperture(type, values) {
  const [a,b,...rest] = values.split("X").map(n => Number(n)*mm);
  if (type === "C") return {w:a,h:a,r:a};
  if (type === "O") return {w:b,h:a,r:Math.min(a,b)/2};
  if (type === "R") return {w:b,h:a,r:0};
  if (type === "RotRect") return {w:b,h:a,r:0,angle:-rest[0]/mm*Math.PI/180};
  if (type === "RoundRect") {
    const [y1,x2,y2,x3,y3] = rest;
    return {
      w: Math.hypot(x2-b,y2-y1)+2*a, h: Math.hypot(x3-x2,y3-y2)+2*a, r:a,
      angle: Math.atan2(b-x2,y1-y2),
    };
  }
  throw Error("Unexpected aperture " + type);
}

// Draw the actual routed strokes, polygons and pad flashes. Only the copper
// plots have component and pin metadata, so collect their footprints here too.
export function plot(source, ctx, color, pads = {}) {
  const tools = new Map();
  const vias = [];
  let pen, ref, via = false, region = false, last;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.fillStyle = ctx.strokeStyle = color;
  for (const line of source.split(/\r?\n/)) {
    if (line.startsWith("G04 #@! TA.AperFunction")) via = line.includes("ViaPad");
    const def = /^%ADD(\d+)(\w+),([^*]+)/.exec(line);
    if (def) tools.set(def[1], {...aperture(def[2],def[3]),via});
    if (line.startsWith("G04 #@! TO.P,")) ref = line.split(",")[1];
    if (line.startsWith("G04 #@! TD")) ref = undefined;
    if (line.startsWith("%LPC")) ctx.globalCompositeOperation = "destination-out";
    if (line.startsWith("%LPD")) ctx.globalCompositeOperation = "source-over";
    if (line.startsWith("D")) pen = tools.get(line.slice(1,-1));
    if (line === "G36*") { ctx.beginPath(); region = true; }
    if (line === "G37*") { ctx.fill("evenodd"); region = false; }
    if (!line.startsWith("X")) continue;
    const cmd = /^X(-?\d+)Y(-?\d+)(?:I(-?\d+)J(-?\d+))?D0([123])\*/.exec(line);
    if (!cmd) throw Error("Unexpected plot coordinate " + line);
    const [x,y] = point(+cmd[1]/1e6,+cmd[2]/1e6);
    if (cmd[5] === "3") {
      const {w,h,r,angle=0} = pen;
      if (ref) (pads[ref] ??= []).push({x,y,w,h,r,angle});
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.roundRect(-w/2,-h/2,w,h,r);
      ctx.fill();
      if (pen.via) vias.push({x,y,w});
      ctx.restore();
    } else if (cmd[5] === "2") {
      if (region) ctx.moveTo(x,y);
    } else {
      if (!region) { ctx.beginPath(); ctx.moveTo(...last); }
      if (cmd[3]) {
        // The circular outlines are pairs of clockwise semicircles.
        const dx = +cmd[4]*mm/1e6, dy = +cmd[3]*mm/1e6;
        const start = Math.atan2(dy,dx);
        ctx.arc(last[0]-dx,last[1]-dy,Math.hypot(dx,dy),start,start+Math.PI);
      } else ctx.lineTo(x,y);
      if (!region && pen.w) { ctx.lineWidth = pen.w; ctx.stroke(); }
    }
    last = [x,y];
  }
  return vias;
}

export function placements(csv) {
  return Object.fromEntries(csv.trim().split(/\r?\n/).slice(1).map(row => {
    const [name,x,y,rotation] = row.split(",");
    return [name, {center:point(+x,+y),angle:(+rotation+90)*Math.PI/180}];
  }));
}
