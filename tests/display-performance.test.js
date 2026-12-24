import {test} from "node:test";
import assert from "node:assert/strict";
import {PNG} from "pngjs";
import {thumbnail} from "../build/brand-images.js";
import {makeSeabed, renderSeabed, tankCamera, zoomTank} from "../src/aquariumScene.js";

test("brand thumbnail preserves alpha without a fringe from transparent pixels", () => {
  const image = new PNG({width:2, height:2});
  image.data.set([255,0,0,0, 0,0,255,255, 255,0,0,0, 0,0,255,255]);
  const original = Buffer.from(image.data);
  const result = PNG.sync.read(thumbnail(image,1));
  assert.deepEqual([...result.data], [0,0,255,128]);
  assert.deepEqual(image.data,original);
});

for (const winter of [false, true]) {
  test("shared tank vertices preserve original pixels and depth after orbit and zoom, winter=" + winter, () => {
    const geometry = makeSeabed(winter);
    const references = geometry.faces.reduce((n,face) => n + face.vertices.length, 0);
    assert.ok(geometry.corners.length < references * .6);
    const width = 448, height = 182;
    const frame = {
      image:{width,height},
      pixels:new Uint32Array(width*height),
      depth:new Float32Array(width*height)
    };
    renderSeabed(frame,geometry,tankCamera());
    const pixels = frame.pixels.slice(), depth = frame.depth.slice();
    renderSeabed(frame,geometry,zoomTank(tankCamera(1.16,1.41),2.1,.4,.5));
    assert.ok(frame.pixels.some((pixel,i)=>pixel!==pixels[i]));
    renderSeabed(frame,geometry,tankCamera());
    assert.deepEqual(frame.pixels,pixels);
    assert.deepEqual(frame.depth,depth);
  });
}
