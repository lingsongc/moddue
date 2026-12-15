import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayCapacity, fitWeek } from '../../src/shared/features/calendar/dayCapacity';

const quiet = { lanes: 0, tasks: 0 };

test('a day that fits shows everything', () => {
  assert.deepEqual(fitWeek([{ lanes: 1, tasks: 2 }, quiet], 3), { laneLimit: 3, shownTasks: [2, 0] });
  assert.deepEqual(fitWeek([{ lanes: 3, tasks: 0 }], 3), { laneLimit: 3, shownTasks: [0] });
});

test('a crowded day keeps its last line for the number hidden', () => {
  assert.deepEqual(fitWeek([{ lanes: 1, tasks: 5 }], 3), { laneLimit: 2, shownTasks: [1] });
  assert.deepEqual(fitWeek([{ lanes: 0, tasks: 2 }], 1), { laneLimit: 0, shownTasks: [0] });
});

test('one crowded day limits the events of its whole week, so a bar never appears on only some of its days', () => {
  assert.deepEqual(fitWeek([{ lanes: 3, tasks: 1 }, { lanes: 3, tasks: 0 }, { lanes: 0, tasks: 3 }], 3), { laneLimit: 2, shownTasks: [0, 0, 3] });
});

test('a taller calendar shows at least as many entries a day, and even a tiny one shows some or their number', () => {
  for (const size of ['wide', 'narrow'] as const) {
    const shown = [0, 100, 300, 600, 1200, 2400].map(height => dayCapacity({ height, line: 20, space: 34 }, 5, size));
    assert.equal(dayCapacity(null, 5, size), shown[0]);
    assert.ok(shown[0] >= 1);
    assert.ok(shown.at(-1)! > shown[0]);
    assert.deepEqual(shown, [...shown].sort((a, b) => a - b));
  }
});
