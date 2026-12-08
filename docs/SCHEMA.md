# measureMe data and update format

Everything the app shows comes from one project object (`data/seed.json` is the starting copy; each device keeps its live copy in IndexedDB). All lengths are **inches** as numbers (75.625 = 6' 3 5/8"). Angles are degrees.

## Coordinates

```
        A ───────── back wall (A→B) ───────── B
        │  x →                                │
  left  │  y ↓                                │ right end
  end   │                                     │ (B→C)
 (A→D)  │                                     │
        D ───────── front wall (D→C) ──────── C
```

- `x` runs along the house from the left end wall (A–D), `y` from the back wall (A–B) toward the front, `z` is up from the finished floor.
- The plan box is 912 × 360 (76' × 30') to the **outside face** of the siding. The two halves meet at the marriage line, y = 180. They are one house in the model.
- Exterior walls are 6.5" thick in the plan (`house.dims.extWall`).
- Front entry is on the front wall (D–C), the dining slider on the back wall, the primary bedroom slider on the left end, the back door on the right end near B.

## Measurements ("dims")

Every measurable value is a dim:

```json
{ "plan": 401, "val": null, "at": null, "hist": [] }
```

- `plan` is the estimate from drawings. `val` is the field measurement (null = **unverified**). `at` is when it was measured. `hist` keeps earlier values.
- Views use `val` when present, else `plan`. So entering a measurement moves things at true scale everywhere.
- An item is **locked** (`locked: true`) when the owner chooses to protect its measurements. Updates never change a locked item.
- Worked out, not taped: `p0` keeps the original plan value while `plan` follows another measurement, and `from` names it (`"house"` for the house ceiling, or the id of a same-size window). Clearing that measurement puts `p0` back. `how: "base"` marks a room size taped on the floor between baseboards; `val` is still wall to wall (2 × `baseT` added) and `note` says what was typed.

## Key measurements

The app needs only a short list of tape measurements ("key" slots, `req: true`); everything else is worked out from them and the plan, and stays optional:
- the house ceiling height (`house.dims.ceilH`), once; rooms whose planned height matches follow it;
- each room's spans (below): its length and width, wall to wall, about 2 per room; closets and other small spaces get optional ones;
- one window of each size: its `width` and `sill` (low windows only), and the `width` of one sliding door of each size; the others of that size (`group`) follow it;
- key built-in positions (`objects[].key`, for example the kitchen island's `offB`).

**Spans** live on rooms: `room.spans = [{ key, axis: "x" | "y", a: [roomId, edge], b: [roomId, edge], at, req, label, hint }]` with the value in `room.dims[key]`. `a` and `b` are two parallel walls (any rooms: across an open plan the far wall can be another room's), `at` is where the tape runs on the other axis, in plan inches. The plan value is kept equal to the drawn distance. The starting list for this house is `js/keyplan.js`; rooms not listed there get theirs picked from their own walls.

**The warp.** Measured spans stretch the plan along each axis: `p.warp = { x: [[planX, x], ...], y: [...] }` is a piecewise-linear map whose knots are the walls measured spans touch (plus the outside faces). It is a least-squares fit: measured spans hold, each stretch between knots changes as little as it can in proportion to its length, the outside walls keep their thickness, and the house keeps its outside size unless the house walls are measured. Room outlines (and so walls, interior doors and everything drawn from them) go through it; objects and loose ruler points are moved through it whenever it changes, so items keep their place between walls. `refreshDerived(p)` recomputes it, the same-size groups, the ceilings and trim sizes; it runs on load and after every measurement.

## Refs

Items are addressed by ref strings: `house`, `op:<id>` (exterior opening), `st:<id>` (outdoor structure), `rm:<id>` (room), `ft:<id>` (interior door or opening on a room wall), `ob:<id>` (object), `ru:<id>` (ruler), `li:<id>` (list line), `ci:<id>` (circuit).

## Collections

### house
`dims`: `ceilH` (the ceiling height, a key measurement), `back`, `right`, `front`, `left` (outside lengths, optional), `sqA`…`sqD` (6-8-10 corner square checks: mark 8' along the back or front wall and 6' along the end wall from that corner, and the marks should be 10' apart), `diagAC`, `diagBD` (optional full diagonals, rarely possible over a set house), `floorH` (grade to floor), `wallH` (floor to eave), `extWall`.
Interior trim, used everywhere: `caseW` (flat casing at the sides of windows and doors, and under windows, 2"), `caseHead` (head casing, 3 1/2"), `caseT` (casing thickness, 1/2"), `baseH` (flat baseboard height, 3 1/2"), `baseT` (baseboard thickness, 1/2"). Room wall views and 3D draw the casings and baseboards from these, covering sizes follow them, and loose furniture snaps to the baseboard face.
`roof`: `{ pitch, eave, overhang }`. `entry`: front accent gable on door `F7`, centered on `center` (inches from corner D, the dormer centerline 415 1/4) when given. `finish`: `body`, `trim`, `accent`, `roof`, `skirting`, `lights`.

### openings (exterior windows and doors)
```json
{ "id": "F7", "kind": "opening", "type": "door|slider|window", "wall": "front", "tag": "Front", "name": "Front door",
  "dims": { "fromA": {...}, "width": {...}, "fromB": {...}, "height": {...}, "sill": {...}, "inW": {...}, "inH": {...} },
  "finish": { "door": "f:extdoor", "frame": "f:winframe", "glass": "f:glass", "trim": "f:trimint" } }
```
`fromA` = wall's first corner to the near edge, `fromB` = second corner to the far edge (corners per wall: back A→B, right B→C, front D→C, left A→D). Positions are optional; when all three are measured, fromA + width + fromB is checked against the wall.
`group`: the type and planned size (`"window:36x80:16"`); openings in one group are the same element. The first in a group carries its key measurements; measuring any member's `width`, `height` or `sill` sets the plan value of the rest.
Optional covering sizes on every opening: `opW`/`opH` the inside opening (drywall to drywall, inside mount) and `inW`/`inH` the outside of the casing (outside mount). Until measured, their plan values follow the opening and the house trim (`inW` = opening + 2 × `caseW`; `inH` = opening + `caseHead`, plus `caseW` under a window). An update does not need to set them.
Where the plan came from: back and front positions are the running dimensions on production plan 1-A4 (from the far corner's outside face); end-wall positions on 1-A4 are taken from the inside face of the back or front wall, 6 1/2" in.

### structures (outdoor: porch, steps, landing, pad, patio, awning, strip)
Same along-wall dims as openings plus `depth` (out from the house), `out` (gap from house wall to near edge), `height` (top above grade). `type: "awning"` draws as a roof outline. Steps may carry `steps: { count, tread }`.
These are **not in the starting data** at the owner's request. Add them with an update when ready.

### rooms
```json
{ "id": "liv", "kind": "room", "name": "Living room",
  "anchor": { "c": "D", "dx": 206, "dy": -6.5, "ext": [0, -1] },
  "edges": [ { "dir": -90, "type": "int|ext|open", "finish": null }, ... ],
  "dims": { "e0": {...}, "e1": {...}, "h": {...} },
  "finish": { "walls": "f:wall", "ceiling": "f:ceiling", "floor": "f:carpet", "trim": "f:trimint" },
  "features": [ ...interior doors... ] }
```
- The room outline is walked from the anchor: each edge goes `dims.eN` inches in direction `dir` (0 = +x, 90 = +y). Edges are the finished interior faces.
- The anchor hangs off a house corner (`c`) so rooms move when the house is measured. `ext` says which offset includes the exterior wall thickness.
- Edge `type`: `ext` exterior wall, `int` partition, `open` no wall (open plan).
- `spans`: the room's key measurements (see Key measurements). Each wall (`eN`) can still be measured; that is optional.

### features (interior doors on a room edge)
```json
{ "id": "D5", "kind": "feature", "type": "door|double|bifold|pocket|slider|opening", "name": "Hidden pantry door", "edge": 1,
  "dims": { "fromStart": {...}, "width": {...}, "fromEnd": {...}, "height": {...} }, "finish": { "door": "f:door", "trim": "f:trimint" } }
```
`fromStart` is measured from the edge's start corner (corner `edge+1` on the plan), `fromEnd` from the next corner.

### objects (furniture, cabinets, appliances, coverings, decor)
```json
{ "id": "sofa1", "kind": "object", "name": "Sofa", "cat": "furniture|cabinet|appliance|fixture|covering|decor|other",
  "room": "liv", "x": 300, "y": 300, "z": 0, "w": 84, "d": 38, "h": 34, "rot": 0,
  "color": "#7E95AD", "opacity": 1, "wire": false, "top": { "color": "f:counter", "t": 1.5 }, "label": true,
  "track": false, "locked": false, "pinned": true, "note": "" }
```
- `pinned: true` keeps it where it is: no dragging and no Move it pad, but it can still be measured, typed into place and resized. Items from the starting plan and from design updates start pinned (an update's `add` pins unless the item says `"pinned": false`); items made on the device do not. An update's `update` never changes `pinned`.
- `x, y` is the **center** in house coordinates. `w` runs along the object's own x axis, `d` along its y axis, `rot` turns it clockwise as seen on the plan.
- `track: true` makes it a built-in with lock-in dims `w, d, h, z, offL` (room's left-end side face to the item) and `offB` (room's back side face to the item). A built-in with a measured `offL` or `offB` keeps that distance when its room's walls change.
- `label: false` hides the name on drawings until the item is selected. Items with `z` of 40 or more (uppers, mirrors, mantel) draw as dashed outlines on the plan.
- The front faces +y at `rot: 0`. Against a left-hand wall of a room use `rot: 270`, a right-hand wall `rot: 90`, the far wall `rot: 180`.

### electrical devices and vents (objects with a `dev`)
Outlets, switches, lights, fans, alarms, the panel, appliance connections, the thermostat, floor registers and return air grilles are objects with three more fields:
```json
{ "id": "el-liv-recept-1", "kind": "object", "name": "Receptacle", "cat": "electrical", "dev": "recept", "circuit": "24",
  "mount": "wall", "room": "liv", "x": 206.25, "y": 188.25, "z": 16, "w": 2.75, "d": 0.5, "h": 4.5, "rot": 270,
  "va": 0, "verified": false, "pinned": true, "label": false, "note": "" }
```
- `dev`: `recept`, `gfi`, `usb`, `r240`, `heattape`, `switch`, `switch3`, `light`, `fanlight`, `vanity`, `exhaust`, `hood`, `whf`, `smoke`, `smokeco`, `extlight`, `jbox`, `thermostat`, `panel`, `register`, `return`. `cat` is `electrical`, or `hvac` for registers, return air and the thermostat. `js/elec.js` (`DEV`) has each type's default size, height, mount and load; `deviceInit(dev, fields)` makes one.
- `mount`: `wall` (the center sits `d/2` off the room's wall face, `rot` faces it into the room; `z` is the bottom of the plate), `ext` (on the outside of the siding, facing out), `ceiling` (`z` = ceiling height − `h`), `floor` (`z` 0), or `cabinet` (on the side of a cabinet or the island).
- `circuit`: a circuit id, or `""` when not known. `va`: the rated load in watts for lights and fixed equipment, or what is planned to plug into a receptacle.
- Switches carry `gang` (switches in the box) and `controls`: the ids of the lights and fans they run.
- `verified`: checked on site. Devices never block furniture and are not measured to as neighbors.

### circuits
```json
{ "id": "24", "kind": "circuit", "name": "Receptacles: primary bedroom, living room, den", "amps": 15, "volts": 120, "poles": 1,
  "gfci": false, "afci": true, "slot": "", "note": "", "confirmed": false }
```
- `id` is the number on the panel (a string). `confirmed: true` means the owner checked it at the panel; an update's `update` and `add` with `replace` leave a confirmed circuit alone unless `force`.
- `slot`: the breaker's position in the panel, `"7"`, or `"14/16"` for a 2-pole breaker (positions count odd down the left, even down the right; a 2-pole takes n and n + 2). Empty: the panel drawing puts it at its own number when that is free, else in the first free space. Moving a breaker in the app writes every breaker's slot.

Electrical settings in `settings`: `showDevices` (the Electrical layer in Plan, Elevation and 3D), `showLights` (default on; off hides lights, fans and ceiling devices and keeps receptacles, switches and vents), `serviceAmps` (default 200), `outletZ` (bottom of the cover plate of every ordinary wall receptacle, inches; until set, an inch under the window casing of the usual low sill), and `panel`: `{ spaces, names, load, legs, room, wiring }` (spaces in the panel, 0 for automatic; circuit names and load bars on the breakers; what a picked item lights up besides its own circuit: switch legs, everything in its room; and whether the wiring of those circuits is drawn on the plan).

### rulers (rulers and spans drawn on the plan, an elevation or in 3D)
```json
{ "id": "r1", "kind": "ruler", "name": "Sofa to TV wall", "view": "plan", "ctx": null,
  "pts": [ { "ob": "sofa1", "fu": 0, "fv": -0.5 }, { "rm": "liv", "e": 3, "f": 0.5, "perp": true } ], "hidden": false }
```
- `pts` is an ordered list of points. Two points make a ruler. Three or more make a **span**, whose legs are added up (a walking path, a run of trim, a curtain rod around a corner).
- Plan points (`view: "plan"`) can be:
  - `{ "hc": "A" }` a house corner (outside face),
  - `{ "hw": "front", "f": 0.25 }` a point on the outside face of a wall, `f` = fraction from its first corner,
  - `{ "op": "F7", "s": "s"|"e", "q": "out"|"in" }` the start or end edge of a window or exterior door, on the outside or inside face,
  - `{ "ft": "D5", "s": "s"|"e" }` a jamb of an interior door,
  - `{ "rm": "liv", "e": 3, "f": 0.5 }` a point on room wall `e` (fraction `f` along it),
  - `{ "ob": "sofa1", "fu": 0, "fv": -0.5 }` a point on an item (fractions of its width and depth from its center, so ±0.5 are its edges),
  - `{ "x": 120, "y": 40 }` a loose point.
  Add `"perp": true` to a wall or edge point to keep it square to that wall from the previous point.
- Elevation points (`view: "elev"`) are `{ "t", "z" }`: inches along the wall from its start corner and inches above the floor. `ctx` is `{ "wall": "front" }` (outside) or `{ "room": "liv", "edge": 3 }` (inside). Each axis can be tied to something real:
  - `ta` (along the wall): `{ "k": "start"|"end" }`, `{ "k": "hole", "ref": "op:F1", "side": "s"|"e" }`, `{ "k": "obj", "ob": "sofa1", "side": "min"|"max" }`
  - `za` (height): `{ "k": "floor"|"ceil"|"grade"|"eave" }`, `{ "k": "hole", "ref": "op:F1", "side": "b"|"t" }`, `{ "k": "obj", "ob": "sofa1", "side": "b"|"t" }`
- 3D points (`view: "3d"`, `ctx: null`) are a plan point (any of the plan forms above) plus a height: `z` in inches above the finished floor, and optionally `za`, what the height follows: `{ "k": "floor" }`, `{ "k": "ceil", "rm": "liv" }`, `{ "k": "grade"|"eave" }`, `{ "k": "hole", "ref": "op:F1"|"ft:D3", "side": "b"|"t" }` or `{ "k": "obj", "ob": "fx1", "side": "b"|"t" }`. Example, floor corner to the ceiling above the opposite corner:
  ```json
  { "id": "r9", "kind": "ruler", "view": "3d", "ctx": null, "pts": [ { "rm": "liv", "e": 0, "f": 0, "za": { "k": "floor" } }, { "rm": "liv", "e": 2, "f": 0, "za": { "k": "ceil", "rm": "liv" } } ] }
  ```
  A 3D leg counts as tied when its plan part is tied (corner, wall, opening, jamb, item) and, if it changes height, its height follows something (`za`).
- Older files with `a` and `b` ends still load. They become `pts`.
- `hidden` hides one ruler. `settings.showRulers` hides or shows them all.

**Calculations.** For every ruler or span the app works out which measurements its result depends on by nudging each related wall, window, door, room wall and built-in dimension and watching the result. It reports:
The figure is always worked out, from the tape measurement of each value where there is one and its plan value where there is not (an opening measured from either corner counts). Every ruler and span, on every view, then shows its status:
- **Verified**: every value it uses has been taped. Plain figure.
- **Unverified**: at least one value is still a plan value, or a point is loose (not tied to anything real, or an elevation leg runs along an axis that is not tied). Figures show ≈ in italics with a dashed edge, per leg and for the total. The unverified values are listed, outlined in amber on the drawing, and "Measure them" walks through them.
A design update should tie points to real things (corners, openings, room walls, items) so they can be verified.

### finishes (paint and material library)
```json
{ "id": "onyx", "name": "Onyx", "brand": "Factory exterior", "code": "1011-7", "sheen": "", "hex": "#2B2E33",
  "type": "paint|stain|flooring|cabinet|counter|tile|appliance|fixture|material|roofing|glass|fabric", "note": "", "confirmed": false }
```
Any color field takes either `"#RRGGBB"` or `"f:<finishId>"`. A library finish updates everywhere it is used.

### lists (check-off notes for the whole house and each room or space)

Lines are stored flat. A line with a `parent` is a step under that line, to any depth. `order` sorts lines under the same parent (or at the top of the same space).

```json
{ "id": "n1", "space": "kit", "parent": null, "order": 1, "text": "Pantry shelves", "done": false, "doneAt": null,
  "tag": "project", "qty": null, "cost": null, "images": ["m3k9..."],
  "links": [{ "url": "https://www.ikea.com/...", "title": "Shelf" }], "ref": "ob:fx3", "collapsed": false,
  "created": "2026-12-06T02:00:00Z", "updated": "2026-12-06T02:00:00Z" }
```
- `space`: `house` (whole house), a room id, `outside`, or `elec` (the Electrical list). A step always has its parent's space.
- `tag`: `todo`, `buy`, `furniture`, `project`, `addition`, `mod`, `custom`, `idea`, or null. `qty` × `cost` (dollars each) adds up the to-buy total for a space.
- `links`: web (`http`, `https`), `mailto:` and `tel:` only. A bare address such as `ikea.com/p/1` becomes `https://ikea.com/p/1`; anything else is dropped.
- `ref`: optional item the line is about (`ob:`, `op:`, `ft:`, `rm:`, `st:`, `ci:`). It shows as a chip that selects the item.
- `images`: ids in the device's photo store (see below). The project holds only the ids.
- Checking a line checks its steps. `updated` decides which copy wins when lists from two devices are merged.

### Imports

`imports`: receipts of merge imports, newest last (up to 20): `{ id, at, file, rc }`, where `rc` lists the ids added per collection (`rooms`, `features` as `[roomId, featureId]`, `openings`, `structures`, `objects`, `finishes`, `rulers`, `lists`), the measurements filled in (`dims` as `[ref, key, value]`), applied update ids and reference photo ids. Undoing an import removes those items if still there and clears those measurements unless they changed since.

`settings.noOverlap` (default on): items cannot be moved into walls, trim or other items.

### List photos and files that carry them

List photos are kept in IndexedDB (store `media`), downsized once to 2048 px on the long edge (JPEG), with a 240 px thumbnail. Every file that can carry lines also carries the photos they use, as data URLs keyed by id:
```json
"_media": { "m3k9...": { "type": "image/jpeg", "name": "shelf.jpg", "w": 2048, "h": 1536, "at": "...", "data": "data:image/jpeg;base64,...", "thumb": "data:image/jpeg;base64,..." } }
```
- **Data file** (menu, Export data file): the whole project plus `_media` and `_photos` (reference photos). Importing one offers **Add its lists to mine** (merge, the plan is untouched) or **Replace everything**.
- **Lists file** (Lists, ⋯, Export a lists file): `{ "schema": "measureme-lists/1", "project", "scope", "exported", "lists": [...], "_media": {...} }` for the whole house or one space. Importing one merges.
- **Web page** (Lists, ⋯, Save as a web page): one HTML file with the photos embedded and the links live. For reading and printing; it is not imported.
- Merging only adds. A line already here (same id, or the same text under the same parent in the same space) is not added again or changed; steps from the file attach under the line that is here. Lines whose space is unknown go in Whole house. Photos with ids already on the device are kept as they are.
- Photos nothing refers to (not the project, a snapshot or the undo history) are cleaned up a few seconds after the app starts.

## Design updates

An update is a JSON file in `updates/`, listed in `updates/index.json`. The app checks the list when it is online and offers each new update. The owner can also import an update file from the menu.

```json
{
  "schema": "measureme-update/1",
  "id": "2026-12-10-living-room",
  "title": "Living room furniture",
  "summary": "Sofa, rug and two chairs from the sketch",
  "date": "2026-12-10",
  "ops": [ ... ]
}
```

`updates/index.json`:
```json
{ "updates": [ { "id": "2026-12-10-living-room", "file": "2026-12-10-living-room.json", "title": "Living room furniture", "date": "2026-12-10", "summary": "Sofa, rug and two chairs" } ] }
```

### Ops

| op | fields | does |
|---|---|---|
| `add` | `collection`, `item`, `replace?` | Add to `objects`, `openings`, `structures`, `rooms`, `finishes`, `rulers`, `circuits` or `lists`. A list line needs `text`, a link or an image; `id` is optional, `space` defaults to `house`, `parent` nests it under a line (in the update or already on the device), `after` places it after a sibling. A line whose id already exists is skipped. Dims may be plain numbers (taken as plan values). Skips an existing id unless `replace`. `replace` is skipped for anything with measurements, and keeps the owner's colors when the item does not set them. |
| `addFeature` | `room`, `item` | Add an interior door or opening to a room edge. |
| `update` | `ref`, `set`, `when?` | Shallow-merge fields (not `id`, `kind`, `dims`, `locked`, `pinned`). List lines take `li:<id>` (for example `set: { "done": true }`). With `when`, a field in `set` changes only if it still holds the value in `when` (so names, colors and positions the owner changed are kept; `x` and `y` go together); an item that already has every value in `set` is passed over quietly. A room's `anchor`/`edges`, an opening's `wall` and an interior door's `edge` are kept on anything that has measurements. Room `edges` keep each wall's own color. |
| `setPlan` | `ref`, `key`, `plan` | Change a plan value. Measured values stay. |
| `measure` | `ref`, `key`, `val`, `note?`, `force?` | Record a field measurement. Skipped if already measured unless `force`. Use only for numbers the owner measured. |
| `remove` | `ref`, `force?` | Remove an item (`li:<id>` removes a line with its steps). Skipped if it has measurements or is locked unless `force`. |
| `assign` | `ref`, `surface`, `value`, `edge?` | Set a color: `"#RRGGBB"` or `"f:id"`. For a single room wall pass `edge`. |
| `setFinish` | `id`, `set` | Add or edit a library finish. |
| `note` | `text` | Add a note to the project. |

An update can carry photos for list lines in a top-level `"media"` object, in the same shape as `_media` above. They are stored before the ops run, so a line's `images` can name them.

Rules the app enforces: locked items are never changed, measured values are never overwritten (except `measure` with `force`), and a snapshot is saved before an update is applied. Items an update places, and rooms it reshapes, are not carried along by room anchors in the same update.

### Refining the starting plan

When the starting plan itself changes (better drawings), edit `tools/build-seed.mjs`, run it, and turn the change into an update for projects already in use:
```bash
git show HEAD:data/seed.json > /tmp/seed-old.json
node tools/build-seed.mjs
node tools/seed-diff.mjs /tmp/seed-old.json data/seed.json 2026-12-06-production-drawings "Title" "Summary" > updates/2026-12-06-production-drawings.json
node tools/validate-update.mjs updates/2026-12-06-production-drawings.json --base /tmp/seed-old.json
```
Add the update's id to `appliedUpdates` in the builder, so new installs that already have it are not offered it.

The electrical plan works the same way from its own source: `tools/electrical.mjs` holds the readings of the factory electrical sheet (each device's spot on the drawing, type and circuit number) and the circuit list, moves wall devices onto their wall faces, guesses switch legs, keeps wall devices out of doorways and clear of windows, puts the outdoor lights one each side of each outside door, sets ordinary receptacles to the one house height under the windows, and writes `updates/2026-12-06-electrical.json`. `updates/2026-12-06-electrical-fixes.json` brings projects that applied the first version of that sheet up to the same placements (with `when`, so anything the owner moved is kept). `tools/build-seed.mjs` applies that update to the starting plan, so new installs have it and projects in use are offered it as a design update.

### Examples

Sofa centered on the living room front windows, 18" off the wall:
```json
{ "op": "add", "collection": "objects", "item": { "id": "sofa1", "name": "Sofa", "cat": "furniture", "room": "liv", "x": 303, "y": 316.5, "w": 84, "d": 38, "h": 34, "rot": 180, "color": "#6F7F72" } }
```

Back patio pad, 12' x 24', flush to the back wall:
```json
{ "op": "add", "collection": "structures", "item": { "id": "DR-D", "type": "pad", "name": "Back patio pad", "wall": "back",
  "dims": { "fromA": 227, "width": 288, "fromB": 397, "depth": 144, "out": 0, "height": 4 }, "finish": { "surface": "f:concrete" } } }
```

Paint the primary bedroom:
```json
{ "op": "setFinish", "id": "sw7029", "set": { "name": "Agreeable Gray", "brand": "Sherwin-Williams", "code": "SW 7029", "sheen": "Eggshell", "hex": "#D1CBC1", "type": "paint" } },
{ "op": "assign", "ref": "rm:pbr", "surface": "walls", "value": "f:sw7029" }
```

A kitchen project with steps, a link and a photo carried in the update:
```json
{ "schema": "measureme-update/1", "id": "2026-12-12-pantry", "title": "Pantry shelves plan",
  "media": { "m-pantry-sketch": { "type": "image/jpeg", "name": "Sketch", "data": "data:image/jpeg;base64,..." } },
  "ops": [
    { "op": "add", "collection": "lists", "item": { "id": "n-pantry", "space": "kit", "text": "Pantry shelves", "tag": "project", "images": ["m-pantry-sketch"], "ref": "rm:hp" } },
    { "op": "add", "collection": "lists", "item": { "parent": "n-pantry", "text": "Measure the alcove", "tag": "todo" } },
    { "op": "add", "collection": "lists", "item": { "parent": "n-pantry", "text": "Shelf brackets", "tag": "buy", "qty": 8, "cost": 6.25,
      "links": [{ "url": "https://www.homedepot.com/", "title": "Brackets" }] } }
  ] }
```

Room ids: `pb` primary bath, `tr` toilet room, `wic` walk-in wardrobe, `hp` hidden pantry, `kit` kitchen, `din` dining, `b3` bedroom 3, `b3w` bed 3 wardrobe, `coat` coat closet, `fau` furnace and water heater, `b2a` bath 2, `ut` utility, `pbr` primary bedroom, `liv` living room, `ent` entry, `hall` hall, `den` den, `b2c` bed 2 closet, `b2` bedroom 2, `b2b` half bath, `fam` family room.

Built-ins and fixtures: `fx1` island cabinet, `fx2` sink run, `fx3` range, `fx4` refrigerator, `fx5` electric fireplace, `fx6` washer, `fx7` dryer, `fx8` primary tub, `fx9` primary vanity, `fx10` bath 2 tub, `fx11` bath 2 vanity, `kit-island-top`, `kit-base-c`, `kit-range-l`, `kit-range-r`, `kit-upper-l`, `kit-upper-hood`, `kit-upper-r`, `kit-upper-c`, `kit-upper-fridge`, `tr-cabinet`, `tr-toilet`, `b2a-toilet`, `hb-sink`, `hb-toilet`, `pb-mirror-1`, `pb-mirror-2`, `b2a-mirror`, `hb-mirror`, `ut-sink`, `ut-locker`, `fam-mantel`.
