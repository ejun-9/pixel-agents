/**
 * Helpers (sub-agents) work at desks of their own.
 *
 * A chief of staff can run several helpers at once. Standing around their
 * lead's seat they piled up at one computer, so each now takes the free seat
 * closest to its lead (one with a PC first), sits and works there, and gives
 * the seat back when it leaves. Only with every seat taken does a helper stand
 * beside its lead as before (helperFollow.test.ts).
 *
 * Run with: npm test
 */

import assert from 'node:assert/strict';

import { test } from 'vitest';

import { OfficeState } from '../src/office/engine/officeState.js';
import type { SeatLike } from '../src/office/engine/seatPlacement.js';
import { helperDeskSeat } from '../src/office/engine/seatPlacement.js';
import type { OfficeLayout, Seat } from '../src/office/types.js';
import { CharacterState, Direction, TileType } from '../src/office/types.js';

function seat(seatCol: number, seatRow: number, assigned = false): SeatLike {
  return { seatCol, seatRow, assigned };
}

test('a helper desk is the closest free seat with a PC, before a closer one without', () => {
  const seats = new Map<string, SeatLike>([
    ['lead', seat(5, 5, true)],
    ['bare-near', seat(6, 5)],
    ['pc-far', seat(9, 5)],
    ['pc-farther', seat(12, 5)],
  ]);
  const hasPc = (uid: string) => uid.startsWith('pc');
  assert.equal(helperDeskSeat(seats, 5, 5, hasPc), 'pc-far');
  seats.get('pc-far')!.assigned = true;
  seats.get('pc-farther')!.assigned = true;
  assert.equal(
    helperDeskSeat(seats, 5, 5, hasPc),
    'bare-near',
    'falls back to a seat without a PC',
  );
  seats.get('bare-near')!.assigned = true;
  assert.equal(helperDeskSeat(seats, 5, 5, hasPc), null, 'no free seat: no desk');
});

function officeWithSeats(n: number): OfficeState {
  const cols = 20;
  const rows = 12;
  const layout: OfficeLayout = {
    version: 1,
    cols,
    rows,
    tiles: new Array<TileType>(cols * rows).fill(TileType.FLOOR_1),
    furniture: [],
  };
  const os = new OfficeState(layout);
  os.seats = new Map<string, Seat>();
  for (let i = 0; i < n; i++) {
    const uid = `chair-${i}`;
    os.seats.set(uid, {
      uid,
      seatCol: 2 + i * 2,
      seatRow: 4,
      facingDir: Direction.UP,
      assigned: false,
    });
  }
  return os;
}

function run(os: OfficeState, seconds: number): void {
  for (let t = 0; t < seconds; t += 1 / 30) os.update(1 / 30);
}

test('each helper sits at its own desk, not around its lead', () => {
  const os = officeWithSeats(4);
  os.addAgent(1, undefined, undefined, 'chair-0', true);
  const a = os.characters.get(os.addSubagent(1, 'tool-a'))!;
  const b = os.characters.get(os.addSubagent(1, 'tool-b'))!;
  run(os, 3);
  assert.ok(a.seatId && b.seatId, 'both helpers have a seat');
  assert.notEqual(a.seatId, b.seatId, 'different desks');
  assert.notEqual(a.seatId, 'chair-0', "not the lead's desk");
  for (const h of [a, b]) {
    const s = os.seats.get(h.seatId!)!;
    assert.deepEqual([h.tileCol, h.tileRow], [s.seatCol, s.seatRow], 'sitting in its chair');
    assert.equal(h.state, CharacterState.TYPE);
    assert.equal(h.dir, s.facingDir, 'facing its desk');
  }
  assert.equal(a.seatId, 'chair-1', 'the first helper takes the desk closest to its lead');
});

test('a leaving helper gives its desk back', () => {
  const os = officeWithSeats(2);
  os.addAgent(1, undefined, undefined, 'chair-0', true);
  os.addSubagent(1, 'tool-a');
  assert.equal(os.seats.get('chair-1')!.assigned, true);
  os.removeSubagent(1, 'tool-a');
  assert.equal(os.seats.get('chair-1')!.assigned, false);
});

test('with every seat taken, a helper stands beside its lead as before', () => {
  const os = officeWithSeats(1);
  os.addAgent(1, undefined, undefined, 'chair-0', true);
  const h = os.characters.get(os.addSubagent(1, 'tool-a'))!;
  run(os, 3);
  assert.equal(h.seatId, null);
  const lead = os.seats.get('chair-0')!;
  const d = Math.max(Math.abs(h.tileCol - lead.seatCol), Math.abs(h.tileRow - lead.seatRow));
  assert.ok(d >= 1 && d <= 2, `stands near its lead (distance ${d})`);
});
