import test from "node:test";
import assert from "node:assert/strict";
import { makeSeabed, renderSeabed, tankCamera, paintTank } from "../src/aquariumScene.js";
import {
  resolveSeason,
  seasonThemes,
  validSeasonSettings,
  normalizeSeasonSettings,
} from "../shared/season-themes.js";

test("switching, disabling or softening one theme preserves all its saved preferences", () => {
  const settings = {
    active: "lunar",
    profiles: {
      spring: { motion: "off", hub: "star", animateCenter: true },
      lunar: { motion: "soft", hub: "fu", centerMotion: "float", ambient: "leaf" },
    },
  };
  assert.equal(validSeasonSettings(settings), true);
  assert.equal(resolveSeason(settings).centerMotion, "float");
  assert.equal(resolveSeason(settings).ambient, "leaf");
  assert.equal(resolveSeason(settings, false).id, "none");
  assert.equal(resolveSeason(settings).animateCenter, true);
  const spring = resolveSeason({ ...settings, active: "spring" });
  assert.equal(spring.animateCenter, false);
  assert.equal(spring.particles, false);
  assert.deepEqual(normalizeSeasonSettings(settings).profiles.spring, { motion: "off", hub: "star" });
  assert.equal(settings.profiles.spring.animateCenter, true);
  assert.deepEqual(normalizeSeasonSettings({ active: "none", profiles: { none: { motion: "full" } } }), {
    active: "none",
    profiles: {},
  });
});

test("all seasonal reefs render in the aquarium and animate independently of the fish", () => {
  const width = 256,
    height = 104;
  const buffer = () => ({
    image: { width, height },
    pixels: new Uint32Array(width * height),
    depth: new Float32Array(width * height),
  });
  const camera = tankCamera(-0.53, 0.23, width, height);
  const ids = new Set();
  for (const { id } of seasonThemes) {
    const theme = resolveSeason({ active: id });
    assert.equal(ids.has(id), false);
    ids.add(id);
    const bed = buffer(),
      frame = buffer();
    const geometry = makeSeabed(theme);
    renderSeabed(bed, geometry, camera);
    assert.ok(bed.pixels.some(Boolean), id);
    if (id === "none") {
      assert.ok(!bed.season);
      continue;
    }
    assert.equal(bed.season.id, id);
    const draw = (t, opts) => {
      paintTank(bed, frame, [], t, new Map(), null, opts);
      return frame.pixels.slice();
    };
    const still = { ...theme, motion: "off" };
    // Compare at the same timestamps to ignore ordinary aquarium bubbles.
    const diff = (t) => {
      const motion = draw(t, theme),
        base = draw(t, still);
      return motion.map((v, i) => (v === base[i] ? 0 : v));
    };
    const a = diff(0.3),
      b = diff(2.1);
    assert.ok(
      a.some((v, i) => v !== b[i]),
      id,
    );
  }
});
