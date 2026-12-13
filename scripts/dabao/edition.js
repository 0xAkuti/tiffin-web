// SPDX-License-Identifier: Apache-2.0
// The production plot is the Crowd Supply variant. Lettering and insignia
// for the Devcon edition, drawn in local coordinates along the long axis.
export function devcon(c) {
  function mark(x,y,draw) {
    c.save();
    c.translate(x,y);
    c.rotate(-Math.PI/2);
    c.lineJoin = "round";
    c.lineCap = "round";
    c.strokeStyle = c.fillStyle = "#effff4";
    draw();
    c.restore();
  }
  const fill = d => c.fill(new Path2D(d));
  const line = (d,width) => { c.lineWidth = width; c.stroke(new Path2D(d)); };
  function oval(x,y,r,width) {
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.lineWidth = width; c.stroke();
  }
  mark(246,259,()=>{
    for (const x of [-55,-27,1,29,57]) oval(x,1,9,7);
    line("M-46 10V-17 M-18 10V-8 M-8 10V-17 M38 10V-8",7);
  });
  mark(358,259,()=>{
    // Three staggered bars and a rounded geometric wordmark.
    fill("M-105-2l5-6 39-9 7 6-2 14-10 5-28 6-9-5Z");
    fill("M-86-17l5-8 13-3 5 5-2 2-17 5Z M-95 20l5-5 11-2 6 5-6 7-11 3Z");
    c.translate(-46,0);
    c.scale(.81,1);
    const glyphs = {
      C:"M17-7C-2-18-3 18 17 7",
      R:"M2 9V-9H11C20-9 20 2 11 2H3 M10 2L17 9",
      O:"M10-9C-2-9-2 9 10 9C22 9 22-9 10-9",
      S:"M16-7C3-14-4-1 10 0C24 1 16 15 3 7",
      B:"M2 9V-9H11C19-9 19 0 11 0H2 M11 0C20 0 20 9 11 9H2",
      A:"M1 9L10-9L19 9M5 3H15",
    };
    for (const letter of "CROSSBAR") { line(glyphs[letter],5.4); c.translate(24,0); }
  });
  mark(500,259,()=>{
    line("M-147 0L-126-35L-105 0L-126 35Z M-147 0L-126-14L-105 0L-126 14Z M-126-35V35 M-147 0H-105 M-142 10L-126 22L-110 10",4);
    c.translate(-79,0);
    c.lineCap = "butt";
    for (const d of [
      "M-12 0V-12H-2C17-12 17 12-2 12H-12V0",
      "M12-12H-12V12H12M-12 0H10",
      "M-14-14L0 12L14-14",
      "M11-9A13 13 0 1 0 11 9",
      "M0-13A13 13 0 1 0 0 13A13 13 0 1 0 0-13",
      "M-12 15V-12L12 12V-15",
    ]) { line(d,8); c.translate(43,0); }
  });
  mark(680,259,()=>{
    c.lineCap = "butt";
    line("M-25-58A58 58 0 0 0-25 58 M91-58A58 58 0 0 0 91 58 M33 0H76",24);
  });
}
