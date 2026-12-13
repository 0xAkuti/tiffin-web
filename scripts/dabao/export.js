// SPDX-License-Identifier: Apache-2.0
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { dabao } from "./model.js";
import { loadBoard } from "../../site/lib/dabao.ts";

export async function buildModel(layers) {
  const model = dabao(layers);
  const glb = await new GLTFExporter().parseAsync(model, { binary: true });
  const blob = new Blob([glb]);
  const data = await new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
  const canvas = document.createElement("canvas");
  const url = URL.createObjectURL(blob);
  const { resize, draw, dispose } = await loadBoard(canvas,url);
  URL.revokeObjectURL(url);
  const image = () => canvas.toDataURL("image/webp",.97);
  resize(1680,1200,1120);
  draw(0);
  const front = image();
  draw(Math.PI);
  const back = image();
  resize(1536,773,1024);
  draw(0,0,0,0);
  const pins = image();
  dispose();
  return {"dabao.glb":data,"dabao-hero.webp":front,"dabao-reverse.webp":back,"dabao-pins.webp":pins};
}
