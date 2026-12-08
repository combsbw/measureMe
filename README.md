# measureMe

An offline web app for measuring, verifying and planning the Giant Sequoia house (Clayton Inspiration ING762G, 76' × 30').

**Open it:** https://combsbw.github.io/measureMe/

**Put it on an iPhone home screen:** open the link in Safari, tap Share, then **Add to Home Screen**. After the first load it works with no signal.

## What it does

- **Plan, elevation, 3D and Electric views** drawn from one shared project. Enter a measurement and every view redraws at true scale.
- **Every dimension starts unverified.** Plan values show with ≈ and a dashed outline until you measure them.
- **Only a few measurements.** For planning furniture the plan only needs checking, so the list is short (32 for this house): each room's length and width, wall to wall along a line shown on the plan (across the open kitchen, dining and living area the tape runs to the next wall); the ceiling height once for the whole house; one window of each size (the rest of that size follow it); and where the kitchen island sits. Closets, doors and window positions come from the plan; every other measurement is still there if you want to check something.
- **Wall to wall or baseboard to baseboard.** Room sizes are wall to wall, drywall face to drywall face, taped just above the baseboard. If you tape on the floor between the baseboards instead, say so in the keypad and 1" (two 1/2" baseboards) is added. A room's details show both sizes; furniture stops at the baseboard.
- **The plan stretches to fit.** A measured room moves its walls and the room beside it gives up or takes the difference; the outside of the house stays put; furniture and fixtures between the walls move with them. Each room shows how far the plan was off.
- **Lock-in.** Lock any item to protect its measurements.
- **Rulers.** Measure anything on the plan in any direction, heights and diagonals on an elevation, or straight lines in 3D (floor to ceiling, corner to window, across a room). Tap the start and the end, or press and hold, drag and let go; a quick drag still moves the view. Ends snap to walls, corners, door jambs, windows and items, and stay attached as things move. Tap an end to pick it, then drag it or tap its new spot. Show or hide them all, hide or delete one.
- **3D sizes.** The Sizes chip in 3D shows a room's wall lengths and ceiling height (or the house's outside walls, wall height and every room's size). Tap a size to measure it.
- **Trim and coverings.** Flat casings (2" sides, 3 1/2" head, 1/2" thick) and 3 1/2" flat baseboards are drawn on every room wall and in 3D. Each window and door shows its inside-mount size (the drywall opening) and outside-mount size (over the casing) for blinds and curtains, and those sizes follow the measurements. Loose furniture snaps to the face of the baseboard.
- **Span calculator.** Tap a start, any number of turning points and a finish, on the plan or an elevation. measureMe always works the figure out, using your tape measurements where you have them and plan values for the rest. Figures that rest on any plan value (or a loose point) show ≈ in italics with a dashed edge on every view; once every value is taped they show plain and **verified**. The panel lists the unverified values it used, outlines them in amber on the drawing and walks you through them with Measure them. Where either end of a wall works, it says so.
- **Squaring without a diagonal.** The house locks in with its four walls. A 6-8-10 check at each corner (8' and 6' marks, 10' apart) tells you if the corners are square, since a full diagonal over a set house is impractical.
- **Fast entry.** No units or quote marks. `75 5/8` and `6 3 5/8` are the same length, with a one-tap 1/16 fraction strip and "Save + next" to walk through an item.
- **Where to measure.** While you type a measurement, the drawing highlights the exact line to tape in orange, and the keypad shows a small picture of it (the plan, the wall seen from inside or outside, or a side view). Tap the picture or the ⌄ button to shrink the keypad to a slim bar: the drawing zooms to the orange line (switching to the wall view if that is where it is) and goes back when you save or close. On a wide screen the keypad sits at the side and the drawing stays in view.
- **Same element, same size.** The keypad offers the value already measured on matching items (the same window, interior door, cabinet, or another room's ceiling) as one-tap "Same as" chips, and "Copy sizes from a matching window" fills in all of an item's sizes at once. Positions are never copied.
- **Finishes and colors.** A library of paints and materials (siding, trim, doors, walls, floors, cabinets, counters, appliances) with an advanced picker: HSV square, hex and RGB entry, sampling from a photo, and the eyedropper where the browser supports it.
- **Items.** Add furniture, cabinets, appliances and window coverings by length, width and height. Drag on the plan or in 3D with snapping to walls and other items, or type exact distances from each wall. Each item can be solid or wireframe, with its own color and opacity.
- **Placing items.** A selected item shows the gap from each side to the nearest wall or item (items at other heights, like uppers over a counter, and rugs are ignored), updating live as you drag on the plan or in 3D. Tap a gap to type it and the item moves to suit. The Move it pad pushes an item against whatever is that way, into a corner, or centers it between its neighbors; Center on wall and Center on window line it up on the wall it is nearest.
- **Lists and notes.** A slide-out drawer (the tab at the right edge, or press L) holds check-off lists for the whole house, split by room and space, or for the room you are in. Lines nest to any depth for projects with steps. Tag lines as to do, to buy, furniture, project, addition, modification, customization or idea; add a quantity and price for a running to-buy total; attach photos (thumbnails open full size with pinch zoom) and web links; point a line at a door, window or item. Every room and item shows its notes in the details panel. Copy a list as text, save it as a web page with the photos, or export a lists file that another device merges in. Data files carry list photos too.
- **Importing.** Importing a measureMe data or lists file adds to what you have: new rooms, items, rulers, list lines and photos come in, measurements you haven't taken are filled in, nothing you have is changed or removed, and nothing is added twice (same id, or the same item, ruler or list line under another id). Undo it from the message, or later from Menu, Past imports, even after other changes. Replace all my data is a separate choice that deletes everything on the device first; it asks you to confirm and cannot be undone.
- **No overlap.** Items stop at walls, baseboards, window and door casings and other items at the same height instead of passing into them, and slide along them as you drag. Rugs, window coverings and wireframes are exempt. Turn it off in Settings.
- **Electric view.** The factory electrical sheet as a working plan: every receptacle, GFCI, USB and 240 V receptacle, switch, light, fan, smoke and CO alarm, outdoor light, appliance connection, the thermostat, the main panel, and the floor registers and return air grilles, colored by circuit with the circuit number beside each. Dashed lines show which switch runs which lights. The chips across the top trace one circuit at a time: its devices stand out and an estimated cable route runs from the panel. With nothing selected the details panel is the panel schedule (breaker size, GFCI and AFCI, planned load against the breaker with a mark at 80%, receptacle count), a whole-house load estimate against the service size, calculators (voltage drop, wire size for a breaker, watts and amps) and troubleshooting checklists (dead receptacle, tripping breaker, GFCI that will not reset, flickering lights, adding a fixture) that drop into an Electrical list. A circuit shows its run length, voltage drop at full and planned load, its devices by room, notes and checklists. A device shows its type, circuit, height, planned load, what it switches or what switches it, notes, and whether you have checked it on site. Add devices with +; they ride along the nearest wall as you drag. Everything starts as read from the drawing, so mark circuits checked at the panel and devices checked on site as you go.
- **Main panel.** The panel drawn as breakers, odd positions down the left and even down the right, each with its circuit number, size, name and load. Pick any device, appliance, room or circuit and the breakers it is tied to light up (on the panel and in its details, under At the panel) and their wiring is drawn on the plan; tap a breaker to trace it. Panel options set the number of spaces, what each breaker shows, and what else lights up with a pick (the circuits of the lights a switch runs, everything in the same room, the wiring). Move breakers to match your panel door, and from a circuit add or remove items by tapping them on the plan.
- **Receptacle height.** Ordinary wall receptacles all sit at one height, just under the window casing until you measure one; set it once in the Electric view and they all move.
- **Electrical layer.** The Electrical chip shows outlets, switches, lights and vents on the plan, as cover plates and grilles on the walls (inside and outside), and as plates, lights and grilles in 3D. The Lights chip beside it hides the lights, fans and ceiling alarms and leaves the receptacles, switches and registers.
- **Grid.** The Grid chip in every view lays graph paper over the drawing: major lines every 1' and minor lines every 6" to start, counted from the back-left corner (A) on the plan, from the corner and the floor on a wall, and on the floor in 3D. The size chip next to it opens sliders and boxes to type both sizes, a few presets, and a switch for the minor lines.
- **Center on wall.** In an item's details, Center on wall centers it in the wall space it stands in: between a doorway (and its casing) and the corner, or the whole wall when there is no door. Windows don't break up the wall space.
- **Shelving and storage.** Add an item has bookcases, low under-window shelves (12" tall, under the 16" sills), cube shelves, wire and pantry shelving, wall and closet shelves, and under-bed and under-sink storage.
- **Pinned in place.** Cabinets, the kitchen island, built-ins and every outlet, switch, light and vent start pinned, so a drag or a tap on the Move it pad does not shift them by accident. You can still measure them. Unpin one from its details (or from the message when you try to drag it). Items you add start unpinned; a device you add pins itself once you move on.
- **Guide.** Menu → Guide walks through measureMe in five short illustrated parts (getting around, measuring, planning, electrical, saving and sharing). Each picture is the screen in miniature with numbered callouts that match the text; swipe or use the arrow keys to turn pages, open any part on its own, and pick up where you left off. It never opens by itself.
- **Offline and private.** Data lives in IndexedDB on the device, with automatic snapshots. Export and import a JSON backup. Export a PNG of any view. Reference photos stay on the device.
- **Design updates.** Change sets pushed to `updates/` show up in the app's menu and never overwrite measured or locked values.

## Repo layout

| Path | What |
|---|---|
| `index.html`, `css/`, `js/` | The app (plain ES modules, no build step) |
| `js/model.js` | Data model, lock-in slots, geometry, checks (also runs in Node) |
| `js/measure.js` | Length parser and formatter |
| `js/grid.js` | The graph-paper grid and its sizes panel |
| `js/keyplan.js` | The key measurements for this house: each room's wall-to-wall spans |
| `js/listmodel.js`, `js/lists.js`, `js/media.js` | Lists: data and merging (also runs in Node), the drawer, and the on-device photo store |
| `js/tour.js` | The guide (Menu → Guide): illustrated steps drawn as small screens |
| `js/elec.js`, `js/elecdraw.js`, `js/elecui.js` | Electrical: device types, circuits, loads, voltage drop, wall snapping and checklists (also runs in Node); symbols and plates; the Electric view's details panel |
| `tools/electrical.mjs` | Builds the electrical update from the readings of the factory electrical sheet |
| `data/seed.json` | Starting project, generated by `tools/build-seed.mjs` |
| `updates/` | Design updates and `index.json` |
| `docs/SCHEMA.md` | Data model and update format |
| `.claude/skills/measureme-design-update/` | Skill for turning photos and sketches into updates |
| `vendor/three/` | three.js r170 (MIT), served locally for offline use |
| `fonts/` | Barlow and Barlow Condensed (OFL) |

## Develop

```bash
npm test                 # parser, model and update tests
npm run seed             # rebuild data/seed.json from the plan readings
npm run validate -- updates/<file>.json
npm run bump             # bump the service worker cache after app changes
npm run serve            # http://localhost:8080
```

Bump the service worker version whenever app files change, so installed copies update. The app then shows "A new version is ready".
