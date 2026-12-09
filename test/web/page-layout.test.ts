import { setDevicePixelRatio } from '../support/browser-global';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canShowSpread, clampPage, fitInto, nextPage, previousPage } from '../../src/feature/page-turn/view-position';
import { layoutSlot } from '../../src/page/viewer/stage-layout';
import { seededRandom, testSeeds } from '../support/seeded-random';

const PAPER_SIZES = [
  { width: 595, height: 842 },
  { width: 842, height: 595 },
  { width: 612, height: 1008 },
  { width: 300, height: 2000 },
  { width: 2400, height: 300 },
];
// Phones, tablets in both orientations, split screen, and a window squeezed to almost nothing.
const STAGES = [
  { width: 375, height: 667 },
  { width: 667, height: 375 },
  { width: 820, height: 1180 },
  { width: 1180, height: 820 },
  { width: 507, height: 1180 },
  { width: 1920, height: 1080 },
  { width: 40, height: 30 },
  { width: 1, height: 1 },
];
const DEVICE_PIXEL_RATIOS = [1, 1.25, 1.5, 2, 2.625, 3];

test('page turns stay inside the score in single and spread view', () => {
  assert.equal(nextPage(1, 'single', 1), 'past-end');
  assert.equal(nextPage(3, 'spread', 4), 'past-end');
  assert.equal(nextPage(3, 'spread', 5), 5);
  assert.equal(previousPage(1, 'spread'), 'before-start');
  assert.equal(previousPage(2, 'spread'), 1);
  assert.equal(clampPage(0, 10), 1);
  assert.equal(clampPage(99, 10), 10);
  assert.equal(clampPage(2.6, 10), 3);
});

test('a page fitted into a box never exceeds it', () => {
  for (const page of PAPER_SIZES) {
    for (const box of STAGES) {
      const fitted = fitInto(page, box);
      assert.ok(fitted.width <= box.width + 1e-9 && fitted.height <= box.height + 1e-9);
    }
  }
  assert.equal(canShowSpread({ width: 1000, height: 800 }), true);
});

// The "UI out of bounds" check for the reader: every page of every slot must sit inside the stage.
test('laid-out pages stay inside the stage, do not overlap, and are boxed by the slot bounds', () => {
  for (const ratio of DEVICE_PIXEL_RATIOS) {
    setDevicePixelRatio(ratio);
    for (const stage of STAGES) {
      for (const layout of ['single', 'spread'] as const) {
        for (const pageCount of [1, 2, 3]) {
          const pageSizes = Array.from({ length: pageCount }, (_, index) => PAPER_SIZES[index % PAPER_SIZES.length]!);
          for (let firstPage = 1; firstPage <= pageCount; firstPage += 1) {
            const slot = layoutSlot(pageSizes, layout, firstPage, stage);
            const label = `dpr ${ratio}, stage ${stage.width}x${stage.height}, ${layout}, page ${firstPage}/${pageCount}`;
            for (const page of slot.pages) {
              assert.ok(page.width >= 0 && page.height >= 0, `${label}: negative size`);
              assert.ok(page.x >= -0.5 && page.y >= -0.5, `${label}: page starts outside the stage`);
              assert.ok(page.x + page.width <= stage.width + 0.5, `${label}: page overflows right (${page.x + page.width} > ${stage.width})`);
              assert.ok(page.y + page.height <= stage.height + 0.5, `${label}: page overflows bottom`);
              assert.ok(page.x >= slot.bounds.x - 1e-9 && page.x + page.width <= slot.bounds.x + slot.bounds.width + 1e-9, `${label}: page outside bounds`);
            }
            const [left, right] = slot.pages;
            if (right) assert.ok(left!.x + left!.width <= right.x + 1e-9, `${label}: spread pages overlap`);
          }
        }
      }
    }
  }
  setDevicePixelRatio(1);
});

test('random stages and pages never produce NaN or out-of-stage placements', () => {
  for (const seed of testSeeds(2000)) {
    const random = seededRandom(seed);
    setDevicePixelRatio(random.pick(DEVICE_PIXEL_RATIOS));
    const stage = { width: random.between(0, 3000), height: random.between(0, 3000) };
    const pageSizes = [{ width: random.between(1, 5000), height: random.between(1, 5000) }, { width: random.between(1, 5000), height: random.between(1, 5000) }];
    const slot = layoutSlot(pageSizes, random.pick(['single', 'spread'] as const), 1, stage);
    for (const page of slot.pages) {
      for (const value of [page.x, page.y, page.width, page.height]) assert.ok(Number.isFinite(value), `seed ${seed}: ${value}`);
      assert.ok(page.x + page.width <= stage.width + 0.5 && page.y + page.height <= stage.height + 0.5, `seed ${seed}: overflow`);
    }
  }
  setDevicePixelRatio(1);
});
