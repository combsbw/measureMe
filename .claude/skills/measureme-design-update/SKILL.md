---
name: measureme-design-update
description: Turn a photo, sketch, drawing, measurement sheet or written description into a measureMe design update for the Giant Sequoia house (combsbw/measureMe) and push it, so the offline app can apply it.
---

# measureMe design update

measureMe is an offline PWA (GitHub Pages, repo `combsbw/measureMe`) that tracks the house's measurements, rooms, doors, windows, finishes and furniture. The owner's live data sits in IndexedDB on their phone, so you never edit it directly. You write a **design update**: a small JSON change set in `updates/` that the app offers to apply. Updates add or adjust plan data and never overwrite field measurements or locked items.

## 1. Get the repo

- Attach `combsbw/measureMe` with push access, clone it, and work on `main` unless the owner asks for a branch.
- Read `docs/SCHEMA.md` first. It has the coordinate system, collections, refs, ops and examples.
- Skim `data/seed.json` for the ids you will reference (rooms, openings `B1…L4`, interior doors `D1…D17`, finishes, built-in fixtures `fx1…`) and `updates/index.json` for what earlier updates already did, so you do not repeat them.

## 2. Read the input

From the image or description, list each change and sort it:

- **New things**: furniture, cabinets, appliances, window coverings, rugs → `add` to `objects`. Patios, porches, steps, landings, pads, awnings → `add` to `structures`. A new interior door → `addFeature`.
- **Changed plan values**: a corrected window position or room size from a drawing → `setPlan` on the right ref and key.
- **A new or better set of drawings for the whole house** → change `tools/build-seed.mjs` and let `tools/seed-diff.mjs` write the update (see "Refining the starting plan" in `docs/SCHEMA.md`). It keeps the owner's names, colors and item positions with `when`, and you add the update id to the seed's `appliedUpdates`.
- **Moving or renaming something the owner may have changed** → `update` with `when` holding the value you expect, so their change wins.
- **Dimension callouts** the owner wants kept on the drawing ("keep 36 in between the sofa and the coffee table") → `add` to `rulers` with a `pts` list of two points. Runs with several legs (a walking path, a trim run, a rod around a corner) are spans: three or more `pts`. Tie every point to something real (house corner `hc`, opening edge `op`, door jamb `ft`, room wall `rm`, item `ob`) so the app can tell the owner what to measure for a verified number. Loose `{x, y}` points make it a sketch. A callout that needs height as well (a floor corner to the ceiling, a countertop to a window sill) is a 3D ruler: `"view": "3d"` with each point a plan point plus `za` (`floor`, `ceil` with `rm`, `hole` with `ref` and `side`, `obj` with `ob` and `side`); see `docs/SCHEMA.md`.
- **Colors and finishes**: paint chips, brand and code, cabinet or floor colors → `setFinish` (library entry), then `assign` to surfaces.
- **Plans, to-dos, shopping and furniture lists, project steps** ("we want pantry shelves: measure, buy brackets, install") → `add` to `lists`. Give each line a `space` (`house`, a room id, `outside`, or `elec` for electrical) and `text`; nest steps with `parent` (the parent line's `id`, so give parents a readable id like `n-pantry`). Use `tag` (`todo`, `buy`, `furniture`, `project`, `addition`, `mod`, `custom`, `idea`), `qty` and `cost` for things to buy, `links` for product pages, and `ref` to point a line at the item it is about (`ob:fx1`, `op:F7`, `rm:kit`).
- **Field measurements**: numbers the owner says were taped on site → `measure`. A room's length or width taped wall to wall goes on its span key (`kx`, `ky`; see `js/keyplan.js` and Key measurements in `docs/SCHEMA.md`), not on a wall: the plan then stretches to match. Use `measure` only when the owner says the numbers were measured. Drawings and estimates are `setPlan`.

- **Electrical and HVAC**: receptacles, switches, lights, fans, alarms, appliance connections, the panel, registers and returns → `add` to `objects` with `dev`, `circuit` and `mount` (start from `deviceInit` in `js/elec.js` for the sizes and heights). A new or changed breaker → `add` to `circuits` (`id` is the panel number as a string), or `update` with `ref: "ci:<id>"`. Put wall devices on the wall face (center `d/2` in from it, `rot` facing into the room, the same way the generator in `tools/electrical.mjs` does) and ceiling devices at ceiling height minus their own height. For a switch, list the lights it runs in `controls`. Ordinary wall receptacles sit at the house receptacle height (`outletHeight(p)` in `js/elec.js`, just under the window casing unless the owner set `settings.outletZ`); keep wall devices out of doorways and window openings (`clearOpenings`), and put outdoor lights one each side of the door they light. A breaker's panel position goes in the circuit's `slot` (`"7"`, or `"14/16"` for 2-pole). Electrical notes and checklists go in the `elec` list space. Never mark circuits `confirmed` or devices `verified`; those are the owner's checks on site.
- **Locking things in place**: items an update adds start pinned (`pinned: true`) unless the item says `"pinned": false`. Updates cannot pin or unpin existing items; that is the owner's choice.

Ignore construction-site clutter in photos (dirt piles, blocks, equipment, workers). Photos taken while the house is being set may show the two halves apart. The model is always one joined house.

## 3. Convert to the model

- Units are inches (6' 3 5/8" = 75.625). Round to 1/16.
- Corners: A back-left, B back-right, C front-right, D front-left. x grows from the left end, y grows from the back wall toward the front. The box is 912 × 360 to the outside of the siding. The interior faces are 6.5" in from that.
- Object `x, y` is the item's **center**. `w` runs along its own x axis, `d` along its own y axis, and `rot` turns it clockwise on the plan. An item against the front wall of a room facing into the room usually has `rot: 180`.
- To place an item "N inches from a wall", use the room's interior faces. Compute them by walking the room's edges from its anchor (see `docs/SCHEMA.md`), or run the helper below.
- Colors are `"#RRGGBB"` or `"f:<finishId>"`. Prefer library finishes for real paint and materials so one change updates every place.
- Interior trim is a house setting (`caseW`, `caseHead`, `caseT`, `baseH`, `baseT`). Window and door covering sizes (`opW`, `opH`, `inW`, `inH`) follow it on their own, so do not set them in an update.
- Wall-hung items (uppers, mirrors, mantel) get `z` for their bottom height. Minor items get `label: false` so drawings stay readable.
- On the production plan 1-A4, back and front positions run from the far corner's outside face; end-wall positions run from the inside face of the back or front wall (6 1/2" in).
- Give every new item a stable, readable id (`sofa-liv`, `rug-liv`, `pad-back`).

Helper to print room faces (run from the repo root):
```bash
node -e "import('./js/model.js').then(m=>{const p=JSON.parse(require('fs').readFileSync('data/seed.json'));for(const r of p.rooms){const g=m.roomGeom(p,r);console.log(r.id.padEnd(5),r.name.padEnd(26),'x',g.bbox[0].toFixed(1),'to',g.bbox[2].toFixed(1),' y',g.bbox[1].toFixed(1),'to',g.bbox[3].toFixed(1))}})"
```

## 4. Write the update

Create `updates/YYYY-MM-DD-short-slug.json`:
```json
{
  "schema": "measureme-update/1",
  "id": "YYYY-MM-DD-short-slug",
  "title": "Short title the owner will see",
  "summary": "One line on what changes",
  "date": "YYYY-MM-DD",
  "ops": []
}
```
Add a matching entry to `updates/index.json` (`id`, `file`, `title`, `date`, `summary`).

## 5. Check it

```bash
node tools/validate-update.mjs updates/<file>.json        # add --base <old-seed.json> for a seed-diff update
node tests/run.mjs
```
The validator must report no errors. Read its "Skipped" lines: a skip usually means a wrong ref or an id that already exists. Fix and run it again.

If you changed app code (anything outside `updates/` and `docs/`), also run `node tools/bump-sw.mjs` so installed copies pick up the new files. Updates alone do not need a bump, because the app fetches `updates/` from the network first.

## 6. Push and tell the owner

Commit with a plain message ("Design update: living room furniture") and push to `main`. GitHub Pages redeploys in a minute or two.

Tell the owner in a few lines:
- what the update adds or changes,
- any assumption you made (for example "sofa centered on the windows, 18 in off the wall"),
- how to apply it: open measureMe while online. It offers the update, or use Menu → Design updates → Apply. A snapshot is saved first and measured values are kept.

## Rules

- Never overwrite a measured value or touch a locked item. The app enforces this, so do not use `force` unless the owner explicitly asks to replace a measurement.
- Do not commit the owner's photos to the repo. Pages makes the repo public. The app keeps reference photos on the device. For the same reason, do not put the owner's photos in an update's `media`: give list lines links instead, and the owner adds photos to lines in the app.
- Keep the two house halves joined. Do not change house dims to model the gap seen during setting.
- When an input is ambiguous (which wall, which side is "left"), choose the most reasonable reading, say which one you used, and keep it easy to adjust.
