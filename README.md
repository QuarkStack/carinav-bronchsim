# Carinav

Carinav (a working name) is a browser simulator of flexible bronchoscopy for practising airway navigation. This version (0.38.4-m5) has the
scope mechanics, the controls (with adjustable key speeds), an airway built entirely from published data (segment
sizes, and the directions of six healthy adults' bronchi) with two more model generations past the subsegments for
the ultrathin scope, a stiffness for each scope that follows its diameter, a random anatomy option drawn from published variant
frequencies, a private airway file option read on your own computer, and five drills: enter all 18 bronchopulmonary
segments and come back to the trachea, name each opening on the way down (scored on the steps of a published
inspection checklist), drive to a target segment, do a bronchoalveolar lavage in one of three cases (scored on seven steps), or stop the bleeding after a biopsy (choosing the dose of each drug, and passing a balloon blocker if it will not settle), in practice mode or training mode (every aid hidden until the
results). A run can start in the trachea or at the mouth. Water, mucus, blood and fog collect on the lens and can be
cleared with a wipe on the wall, a saline flush, suction or gauze. Saline and lignocaine run down the airways with gravity, pool and have to be sucked out, in the throat and the larynx too. A run can start with dilute or mucoid secretions, thick mucus, a mix of them, blood, or a segment that bleeds. For a lavage, saline goes in as aliquots of 20, 30 or 60 mL, suction reads in mmHg, and what comes back collects in up to five specimen pots. From the
mouth, the vocal cords open and close with each breath; the patient coughs when the airway is touched, which is heard and narrows the airways, and lignocaine down the scope
settles it. Laryngospasm, heard as stridor until the cords have shut, which has to be treated before the oxygen runs out, and a relaxed throat that needs a jaw thrust can be switched on. Drawn right out, the scope looks down on the patient, with gauze to wipe the lens. Every run has a saturation on the monitor: fluid left in the lungs brings it down by as much as two points say (100 mL takes 7% off and 140 mL 15% with none of it returned, moved in the debug panel's SpO2 window), the longer a lavage goes on the further it falls, suction held on takes a little more, and oxygen can be given by nasal prongs at 2, 4 or 6 L/min (X, R3 or the Oxygen button), which practice mode asks for once it is called for and training mode leaves to you. At 71%, or 85% where fluid in the lung is pulling it down, the anaesthetic team takes over and the run ends (both set in that window). With each breath the airways slide past the scope and narrow a little, and near the heart they pulse with each beat (small or off on the start screen, a slider for each in the debug panel). There is no sedation to give yet.

## Run it

Online: <https://quarkstack.github.io/carinav-bronchsim/> (Chrome or Edge for the DualSense).

On Windows: **double-click `start-windows.bat`** (or a `Start simulator.bat` beside this folder, if you have one).
It starts the server in the right folder and opens the page in your default browser. Closing the small console window stops the server. `start-windows.bat`
in this folder is the same thing, if you would rather have one file. Either one can be right-clicked and sent to
the desktop as a shortcut.

Both need Python on the PATH (`py` or `python`). There is no build step and nothing to install.

By hand, if you prefer: **the server has to run in the `sim` folder itself**, the one that holds `index.html`,
not in its parent and not in `sim\src`. The page is at the server's root, so a server started one level up gives
a directory listing, and one started in `src` gives 404s for everything.

```
cd <the sim folder, the one with index.html in it>
py serve.py
```

`serve.py` serves the folder it sits in whatever the current directory is, sends no-cache headers so an edited
file always reloads, and opens the browser for you. `py serve.py 8080` uses another port if 8000 is taken, and
`py serve.py --no-open` leaves the browser alone. Plain `py -m http.server 8000` still works, but only if the
current directory is `sim`.

Then open <http://localhost:8000> in Chrome or Edge. A DualSense controller over USB needs Chrome or Edge
(WebHID works on `localhost` and on https). Firefox and Safari work with the keyboard, mouse, touch and the
standard Gamepad API fallback (no gyro there).

Opening `index.html` straight from the file system does not work, because browsers block ES modules on `file://`.

## What it does, in detail

One file per subject, in `docs/`:

- [drills.md](docs/drills.md): the four drills, where a run can start, the scoring, learning points, and how the window is laid out
- [fluid.md](docs/fluid.md): saline, suction, mucus, blood and the lens, with the published figures they were checked against
- [patient.md](docs/patient.md): breathing, the cords, how the airways move with the breath and the heartbeat, cough, lignocaine, laryngospasm and the oxygen level, the bedside, a relaxed throat and the jaw thrust
- [controls.md](docs/controls.md): keyboard, mouse, touch and DualSense, graphics settings, the debug panel, replays
- [scope.md](docs/scope.md): how the scope bends and how it is modelled
- [anatomy.md](docs/anatomy.md): where the airway comes from, and the private airway file
- [tests.md](docs/tests.md): how to run the tests and what each one covers
- [limits.md](docs/limits.md): what this version does not do, and which numbers are estimates
- [sources.md](docs/sources.md): where each tuned value in the oxygen and brisk-bleeding models comes from

## Folder layout

- `index.html`, `style.css`: the page (strict content security policy, no third-party requests)
- `src/anatomy`: airway tree from the sourced table, signed distance field, surface mesh; `upper.js` is the upper airway and
  `folds.js` the cords that move in it, `squeeze.js` how the walls move in a cough
- `src/scope`: the scope and what goes through it. `rod.js` is the scope as an XPBD Cosserat rod with wall contact (set-up,
  stepping, readouts; `rod-solve.js` solves the whole chain at once, block tridiagonal, so the shaft has the stiffness
  that is set; `rod-contact.js` holds clearance, contact, friction anchors and the hard limit; both are mixed into
  `ScopeRod.prototype`; `rod-units.js` has the force unit). `lens-care.js` is the lens, the flush and the suction, `lavage.js` the aliquots' limits and the specimen pots, `fluid.js`
  the fluid in the airways, `alveoli.js` what a lavage washes out of the lung, `secretions.js` and `bleeding.js` what else is in it, `brisk-bleed.js` the bleeding after a biopsy and what stops it, `balloon.js` the balloon blocker passed down the channel, `draw-up.js` and `bubbles.js` what
  suction brings up, `patient.js` the breathing, the cough and what lignocaine numbs, `spasm.js` laryngospasm, `oxygen.js`
  the oxygen level, `alarm.js` the monitor's alarms, `rescue.js` what can be done at the bedside and `throat.js` a relaxed throat
- `src/audio`, `audio`: the sounds of a run: the recordings of the patient, and the monitor, suction and room, which are made as they go
- `pictures`: the patient's face from outside, with its depth, and the gauze, hands and mask laid over it (`src/render/bedside.js`); the drawing and the logo's mark on the loading screen (`src/ui/loading.js`)
- `serve.py`, `start-windows.bat`: the local server and the double-click launcher
- `src/input`: keyboard and mouse, touch, DualSense over WebHID, Gamepad API, the control composer and the saved
  control settings
- `src/main.js`: puts the page together: the frame loop, starting runs and replays, the menus. `src/ui` holds the pages it
  opens (start screen, results, Controls, Graphics, Sound, loading), the window's layout, the legend and the learning points
- `src/render`: endoscope view, outside view, HUD and overlays, the graphics settings and speed test (`graphics.js`),
  the results map (`results-map.js`, a 2D drawing of the tree with the tip's path, shown when a run finishes), and the wound and the jet of blood drawn with each heartbeat (`spurt-view.js` the jet and the bead on the wound, `wound.js` the wound and the blood on the wall, drawn by the wall's own shader, `lens-blood.js` the film of blood on the lens, `balloon-view.js` the balloon and its catheter)
- `src/drills`: the drills and their scoring (`bal-cases.js` and `bal.js` the lavage, `bleed-case.js` and `bleed.js` the bleeding, `bleed-spot.js` the wall point of the biopsy and the paths of its jets), and the static reach check
- `src/debug`: debug panel and replay format
- `data`: anatomy table, scope presets and scoring thresholds, each value with its basis (published, model or estimate)
- `vendor`: three.js r187, unmodified, and the letters of the logo from two fonts (`vendor/fonts`)
- `tests`: headless tests

`data/anatomy/airway-tree.v0.3.json` is generated by the project's table builder. Change the builder, not this file.

## Licence and credits

Carinav is for non-commercial use. The code is under the PolyForm Noncommercial License 1.0.0 (`LICENSE`); the data
in `data/` and this documentation are under CC BY-NC 4.0 (`LICENSE-DATA.md`); three.js in `vendor/` keeps its MIT
licence and the fonts in `vendor/fonts/` their SIL Open Font License; the recordings in `audio/` are under neither, and are here only as part of the simulator. Airway data adapted from Montesantos et al. 2016 (PLoS ONE, CC BY 4.0) stays under CC BY 4.0 for the
original authors' material. Every published source, and what was taken from it, is listed in `NOTICE.md`. This is an
education prototype, not a medical device or a validated assessment.
