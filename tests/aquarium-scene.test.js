import assert from "node:assert/strict";
import test from "node:test";
import { fishCatalog } from "../shared/fish-catalog.js";
import {
  evolutionFocus,
  fishPose,
  feedingPoses,
  feedDuration,
  makeSchool,
  paintFishPortrait,
  project,
  reconcileSchool,
  tankCamera,
  tankHalfLength,
  tankHeight,
  tankWidth,
  zoomTank,
} from "../src/aquariumScene.js";

const day = "2026-11-25";
const update = (prior, count, t, playing = true, date = day) =>
  reconcileSchool(prior, count, date, 24, t, playing);

test("every fish can be rendered in both the guide tile and animated specimen view", () => {
  for (const [width, height] of [[76, 38], [152, 74]]) {
    const frame = {
      image: { width, height },
      pixels: new Uint32Array(width * height),
      depth: new Float32Array(width * height),
    };
    for (const species of fishCatalog) {
      for (const time of [0, 1.75]) {
        paintFishPortrait(frame, species, time);
        assert.ok(frame.depth.some(Number.isFinite), `Missing fish model: ${species.id}`);
      }
    }
  }
});

test("orbit keeps the glass and incoming fish in frame and reverses depth from behind", () => {
  const front = [30, 42, 35],
    back = [30, 42, -35];
  const camera = tankCamera(0);
  assert.ok(project(camera, front)[2] > project(camera, back)[2]);
  assert.ok(
    project(tankCamera(Math.PI), front)[2] <
      project(tankCamera(Math.PI), back)[2],
  );
  assert.deepEqual(
    project(tankCamera(2 * Math.PI), front),
    project(camera, front),
  );
  for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
    for (const pitch of [-1, 0.2, 0.7, 2]) {
      for (const x of [-tankHalfLength, tankHalfLength])
        for (const z of [-42, 42])
          for (const y of [-4, 135]) {
            const [sx, sy] = project(tankCamera(angle, pitch), [x, y, z]);
            assert.ok(sx >= 0 && sx < tankWidth && sy >= 0 && sy < tankHeight);
          }
    }
  }
});

test("default perspective shows the near end larger and the long side receding", () => {
  const camera = tankCamera();
  const heightAt = (x) =>
    project(camera, [x, 0, 42])[1] - project(camera, [x, 99, 42])[1];
  assert.ok(heightAt(-tankHalfLength) > 1.2 * heightAt(tankHalfLength));
  const near = project(camera, [-tankHalfLength, 1, 42]);
  const far = project(camera, [tankHalfLength, 1, 42]);
  assert.ok(far[0] > near[0] && far[1] < near[1]);
});

test("changing the raster size preserves the orbit, framing and relative rim width", () => {
  for (const yaw of [-0.53, 1.6, Math.PI]) {
    const camera = tankCamera(yaw, 0.42);
    const larger = tankCamera(yaw, 0.42, tankWidth * 3, tankHeight * 3);
    for (const corner of [[-tankHalfLength, 0, 42], [tankHalfLength, 99, -42], [60, 135, -20]]) {
      const [x, y, z] = project(camera, corner);
      const [sx, sy, sz] = project(larger, corner);
      assert.ok(Math.abs(sx - 3 * x) < 1e-9 && Math.abs(sy - 3 * y) < 1e-9);
      assert.equal(z, sz);
    }
    const doubled = tankCamera(yaw, 0.42, tankWidth * 2, tankHeight * 2);
    assert.ok(Math.abs(doubled.strokeWidth / 2 - larger.strokeWidth / 3) < 1e-9);
  }
});

test("wheel zoom holds the fish under the pointer and bounds the overview and close-up", () => {
  const camera = tankCamera(), point = [80, 34, 15];
  const [x, y] = project(camera, point);
  const near = zoomTank(camera, 1.8, x / tankWidth, y / tankHeight);
  const [anchoredX, anchoredY] = project(near, point);
  assert.ok(Math.abs(anchoredX - x) < 1e-9 && Math.abs(anchoredY - y) < 1e-9);
  const orbit = tankCamera(1.2, 0.3, 2 * tankWidth, 2 * tankHeight, near);
  assert.equal(orbit.zoom, near.zoom);
  assert.equal(orbit.offsetX, near.offsetX);
  const far = zoomTank(near, 0.01);
  assert.equal(far.zoom, 0.7);
  assert.equal(Math.abs(far.offsetX) + Math.abs(far.offsetY), 0);
  assert.equal(zoomTank(far, 0.5), far);
  const closest = zoomTank(far, 100);
  assert.equal(closest.zoom, 3);
  assert.equal(zoomTank(closest, 2), closest);
});

test("resident fish keep their 3D routes and newcomers enter above the surface", () => {
  const initial = update(null, 3, 0);
  assert.equal(initial.arrivals.size, 0);
  assert.notDeepEqual(
    fishPose(initial.fish[0], 0),
    fishPose(initial.fish[0], 1),
  );
  const joined = update(initial, 4, 2);
  assert.deepEqual(joined.fish.slice(0, 3), initial.fish);
  assert.deepEqual([...joined.arrivals], [[3, 2]]);
  const newcomer = joined.fish[3],
    pose = (t) => fishPose(newcomer, t, 2);
  assert.ok(pose(2).y > 94);
  assert.ok(Math.abs(pose(2.58).y - 94) < 1e-9);
  assert.ok(pose(3).y < 94);
  assert.deepEqual(pose(4), fishPose(newcomer, 4));
  assert.deepEqual([...update(joined, 4, 2.5).arrivals], [[3, 2]]);
  assert.equal(update(joined, 3, 2.5).arrivals.size, 0);
});

test("batch joins, full tank, pause, reload and Taipei day change", () => {
  const batch = update(update(null, 0, 0), 3, 1);
  assert.ok(batch.arrivals.get(2) > batch.arrivals.get(0));
  const residents = update(null, 24, 0);
  const full = update(residents, 25, 3);
  assert.equal(full.fish.length, 24);
  assert.deepEqual([...full.arrivals], [[0, 3]]);
  const next = update(full, 27, 3.2);
  assert.deepEqual([...next.arrivals.keys()], [0, 1, 2]);
  assert.deepEqual(next.fish.slice(3), residents.fish.slice(3));
  const rollback = update(full, 24, 3.2);
  assert.equal(rollback.arrivals.size, 0);
  assert.deepEqual(rollback.fish, residents.fish);
  assert.equal(update(batch, 4, 2, false).arrivals.size, 0);
  assert.equal(update(null, 8, 0).arrivals.size, 0);
  const reset = update(full, 0, 4, true, "2026-11-26");
  assert.deepEqual(reset.fish, []);
  assert.equal(reset.arrivals.size, 0);
  assert.notDeepEqual(makeSchool(1, day), makeSchool(1, "2026-11-26"));
});

test("feeding fish swim through their bite and follow the separated path; only an evolving fish waits",()=>{
  const school=makeSchool(2,day,24,["mint","honey"]);
  const start=10, arrivals=new Map();
  const feed={start,result:{totalCheckIns:2,before:["mint","mint"],species:["mint","honey"]}};
  let previous, frozen;
  for(let step=0;step<=feedDuration*30;step++){
    const age=step/30, t=start+age;
    const poses=feedingPoses(school,t,arrivals,feed);
    if(age>3.4 && age<4.85){
      const dx=poses[0].x-previous[0].x,dz=poses[0].z-previous[0].z;
      assert.ok(Math.hypot(dx,dz)>.001);
      if (Math.hypot(dx,dz)*30>6) assert.ok(Math.cos(poses[0].heading-Math.atan2(dz,dx))>.85);
      frozen ??= poses[1];
      assert.deepEqual(poses[1],frozen);
    }
    previous=poses;
  }
  previous.forEach((pose,i)=>{
    const orbit=fishPose(school[i],start+feedDuration);
    assert.ok(Math.hypot(pose.x-orbit.x,pose.y-orbit.y,pose.z-orbit.z)<.001);
    assert.ok(Math.cos(pose.heading-orbit.heading)>.98);
  });
});

test("crowded feeding paths bound each frame step and turn, including return to orbit",()=>{
  for(const size of [8,24]){
    const school=makeSchool(size,"2026-12-01",24);
    const species=school.map(f=>f.species.id),before=species.slice();
    before[0]=species[0]==="mint" ? "tiger":"mint";
    for(const start of [0,1.5,4]){
      const arrivals=new Map(), feed={start,result:{totalCheckIns:size,before,species}};
      let previous;
      for(let k=0;k<=feedDuration*30+1;k++){
        const t=start+k/30;
        const poses=k<=feedDuration*30 ? feedingPoses(school,t,arrivals,feed) : school.map(f=>fishPose(f,t));
        if(previous) poses.forEach((p,i)=>{
          const q=previous[i],turn=p.heading-q.heading;
          assert.ok(Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))<.24);
          assert.ok(Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)<5);
        });
        previous=poses;
      }
    }
  }
});

test("camera shakes before the close-up, holds through evolution and returns to the user view",()=>{
  const camera=tankCamera(), feed={plans:new Map([[1,{evolves:true,seat:{x:42,y:60,z:12}}]])};
  assert.equal(evolutionFocus(camera,feed,3),null);
  assert.equal(evolutionFocus(camera,feed,3.35).scale,1);
  assert.ok(evolutionFocus(camera,feed,3.35).x!==0);
  assert.ok(evolutionFocus(camera,feed,4).scale>1);
  assert.equal(evolutionFocus(camera,feed,4.5).scale,1.85);
  assert.equal(evolutionFocus(camera,feed,5.2).scale,1.85);
  assert.ok(evolutionFocus(camera,feed,6.6).scale<1.5);
  assert.equal(evolutionFocus(camera,feed,7),null);
  assert.equal(evolutionFocus(camera,{plans:new Map()},4),null);
});
