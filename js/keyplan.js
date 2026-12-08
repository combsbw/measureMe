// The key measurements for the Giant Sequoia plan: the fewest tape measurements that set every
// room's size for planning furniture. Each one is wall to wall between two parallel walls, taken
// along a line that is clear of the built-ins. Where a room opens into the next (kitchen, dining,
// living, entry), the tape runs across the open space to the next wall.
//   key: the measurement's id on the room (room.dims[key])
//   axis: 'x' runs along the house (left end to right end), 'y' back wall to front wall
//   a, b: [room id, edge index] of the two walls (either order)
//   at: where along the other axis the tape runs, in plan inches
//   req: false for closets and other small spaces (optional)
//   label: when the walls belong to other rooms
// Rooms not listed here get their spans picked automatically (model.autoSpans).
export const KEY_PLAN = {
  model: /762G|Giant Sequoia/i,
  rooms: {
    pb: [{ key: 'kx', axis: 'x', a: ['pb', 5], b: ['pb', 3], at: 138 }, { key: 'ky', axis: 'y', a: ['pb', 0], b: ['pb', 4], at: 47 }],
    tr: [{ key: 'kx', axis: 'x', a: ['tr', 3], b: ['tr', 1], at: 139, req: false }, { key: 'ky', axis: 'y', a: ['tr', 0], b: ['tr', 2], at: 135, req: false }],
    wic: [{ key: 'kx', axis: 'x', a: ['wic', 5], b: ['wic', 1], at: 37 }, { key: 'ky', axis: 'y', a: ['wic', 0], b: ['wic', 2], at: 154 }],
    hp: [{ key: 'kx', axis: 'x', a: ['hp', 3], b: ['hp', 1], at: 140, req: false }],
    kit: [{ key: 'kx', axis: 'x', a: ['kit', 4], b: ['din', 1], at: 138, label: 'Kitchen left wall to dining room right wall', hint: 'Along the floor just in front of the island, past the end of the refrigerator' }],
    din: [{ key: 'ky', axis: 'y', a: ['din', 0], b: ['din', 2], at: 473, label: 'Back wall to the wall by the hall' }],
    b3: [{ key: 'kx', axis: 'x', a: ['b3', 4], b: ['b3', 0], at: 62 }, { key: 'ky', axis: 'y', a: ['b3', 5], b: ['b3', 3], at: 560 }],
    b3w: [{ key: 'ky', axis: 'y', a: ['b3w', 3], b: ['b3w', 1], at: 558, req: false }],
    coat: [{ key: 'ky', axis: 'y', a: ['coat', 3], b: ['coat', 1], at: 459, req: false }],
    fau: [{ key: 'kx', axis: 'x', a: ['fau', 2], b: ['fau', 0], at: 162, req: false }, { key: 'ky', axis: 'y', a: ['fau', 3], b: ['fau', 1], at: 511, req: false }],
    b2a: [{ key: 'kx', axis: 'x', a: ['b2a', 2], b: ['b2a', 0], at: 62 }, { key: 'ky', axis: 'y', a: ['b2a', 3], b: ['b2a', 1], at: 683 }],
    ut: [{ key: 'kx', axis: 'x', a: ['ut', 2], b: ['ut', 0], at: 62 }, { key: 'ky', axis: 'y', a: ['ut', 3], b: ['ut', 1], at: 820 }],
    pbr: [{ key: 'kx', axis: 'x', a: ['pbr', 0], b: ['pbr', 2], at: 268 }, { key: 'ky', axis: 'y', a: ['pbr', 1], b: ['pbr', 3], at: 104 }],
    liv: [
      { key: 'kx', axis: 'x', a: ['liv', 0], b: ['ent', 2], at: 312, label: 'Living room left wall to entry right wall' },
      { key: 'ky', axis: 'y', a: ['din', 0], b: ['liv', 5], at: 380, label: 'Dining room back wall to living room front wall', hint: 'Straight across the open space, just past the end of the kitchen counter' },
    ],
    ent: [],
    hall: [{ key: 'ky', axis: 'y', a: ['hall', 8], b: ['hall', 5], at: 520, label: 'Hall width' }],
    den: [{ key: 'kx', axis: 'x', a: ['den', 1], b: ['den', 4], at: 307 }, { key: 'ky', axis: 'y', a: ['den', 3], b: ['den', 0], at: 519 }],
    b2c: [{ key: 'kx', axis: 'x', a: ['b2c', 1], b: ['b2c', 3], at: 293, req: false }, { key: 'ky', axis: 'y', a: ['b2c', 2], b: ['b2c', 0], at: 584, req: false }],
    b2: [{ key: 'kx', axis: 'x', a: ['b2', 1], b: ['b2', 3], at: 293 }, { key: 'ky', axis: 'y', a: ['b2', 2], b: ['b2', 0], at: 665 }],
    b2b: [{ key: 'kx', axis: 'x', a: ['b2b', 1], b: ['b2b', 4], at: 210, req: false }, { key: 'ky', axis: 'y', a: ['b2b', 3], b: ['b2b', 0], at: 690, req: false }],
    fam: [{ key: 'kx', axis: 'x', a: ['fam', 1], b: ['fam', 3], at: 238 }, { key: 'ky', axis: 'y', a: ['fam', 2], b: ['fam', 0], at: 820 }],
  },
  // built-ins whose position is a key measurement
  objects: { fx1: ['offB'] },
};
