# How much the scope bends, and how it is modelled

Three parts, with very different stiffness:

- **The rigid tip** (7 mm on the standard preset, an estimate): lens, light guides and camera housing. It does
  not bend at all. In the model it is one straight block with an effectively infinite bending stiffness.
- **The bending section** (40 mm on the standard and ultrathin presets, 35 mm on the therapeutic; estimates): the
  only part the lever bends, and it bends on a smooth arc. No maker publishes its length. The turning envelope of
  large single-use scopes (64 to 94 mm, Deasy 2023) and a 10 mm minimum bend radius at 210 degrees both point to
  about 35 to 50 mm, and each preset's length gives about an 11 mm bend radius at full up. Up to 0.4.0-m2 it was
  25 mm (22 on the ultrathin), and the ultrathin could not turn from RB1 into RB1a or RB1b.
  Manufacturer specifications give 180 to 210 degrees up and 130 degrees down for adult scopes (Olympus 190
  series: 210/130 diagnostic, 180/130 therapeutic; Fujifilm EB-840S, EB-840T, EB-710P and EB-710XT are quoted
  the same way). 210 degrees over a 40 mm bending section is a minimum bend radius of about 11 mm, so a fully
  flexed tip does point back past the shaft. That part of what you saw is real. Measured angulation falls short
  of the quoted figures in practice: a bench study of used bronchoscopes found 6 to 23 degrees less anterograde
  and 15 to 19 degrees less retrograde than specification, and 121.9 to 190.1 degrees only once an instrument
  was in the working channel.
- **The insertion tube** behind it: a braided, coil-reinforced tube with a polymer jacket. It cannot take a
  sharp crook at all; it bows on a long, smooth curve and it is heavily damped, closer to a thick power cable
  than to a wire spring. Any zigzag in the shaft on the position view is a model artefact, not anatomy.

Nobody publishes a flexural rigidity (EI) or a minimum bend radius for a bronchoscope insertion tube, and the
510(k) summaries do not either, so the stiffness numbers in `data/scopes.json` are tuned by feel and marked
`estimate`. The bending section is modelled stiffer as the lever is pulled on (`bending_section_EI` 400 slack to
`bending_section_EI_taut` 900), because the angulation wires tension the section as they bend it. Sideways it is
10 times stiffer than that (`bending_section_lateral_EI_mul`, an estimate): a two-way bending section is a chain of
vertebrae hinged on pins, so it bends up and down but hardly sideways. With the same stiffness both ways, a wall
push with the lever at its stop bowed it 20 to 40 degrees sideways, which looked like a crooked tip; now about 4.

The shaft is 8 times stiffer in twist than in bending (`torsion_GJ_Nmm2` 12000), so turning the handle turns the
tip. An endoscope shaft is built to carry rotation (spiral metal band, braided mesh, outer jacket); the one published
measurement found, an Olympus colonoscope (Hellier et al. 2018), has a torsional rigidity 11 to 17 times its flexural
rigidity. Up to 0.5.2 the sim used 0.8 times, as for a plain plastic tube: with the lever at full in the left upper
lobe's upper division, 120 degrees of handle roll turned the view about 3 degrees and wound the rest into the
shaft, so the view would not come round to LB1+2 however far the handle went. Now the same roll turns it about 90
degrees. The value stays below the colonoscope ratio because the sim's airways do not give or move as real ones do,
so twisting a jammed, fully flexed tip presses the wall harder than it would in a patient (the force read-out and
rumble show it). Straighten the tip a little before a big turn, as you would with a real scope.

**How fast a bend lets go.** A bend that the wall has forced on the scope, or held back from the lever, is stored
like a spring. When the tip slides off a carina or comes out of a wedge, that bend lets go. Up to 0.1.3 it did so in
one or two frames. Two values now set the pace:

- `bending_damping_s` (0.02 s) damps every change of shape, including the ones the lever asks for, so it also
  gives the tip its slight lag behind the lever.
- `release_damping_s` (0.1 s, new in 0.1.4) damps only spring-back: a bend opening or closing away from where a
  free tip would be. A release now runs with a time constant of about 0.12 s instead of about 0.02 s.

It leaves alone what you drive yourself. It works on the bend's departure from where a free tip would be (the
lever's rest shape seen through the slight lag above), so a free tip follows the lever exactly as before and does not
creep the last few degrees. Roll reaches the tip as before, because it damps bending only, not twist, and only the
bend opening or closing, not the bend turning as the scope rolls (damping that as well made 90% of a roll take 250 ms
instead of 92 ms with the tip held in LB6; now 108 ms). With the tip pressed on a wall harder than about 0.3 N, the
lever only changes how hard the spring pulls, as before (passing the lever on there made the tip swing 3 to 6 degrees
past where it settles), and the damping gives way while the lever moves quickly (half of it at 300 degrees a second,
back over 0.15 s), so a pressed tip answers a quick thumb at once. Pressed on a wall, the last few percent of the
tip's settle after a lever move or a roll take up to about 60 to 80 ms longer than in 0.1.3.

Five recorded runs replayed with the same controls on 0.1.3 and 0.1.4 (the older runs were recorded on earlier
physics, so neither version follows their original path any more):

| Run | Fastest tip move (mm/s) | Fastest tip turn (deg/s) | Releases over 200 mm/s |
|---|---|---|---|
| Flick test run | 925 to 533 | 2457 to 1348 | 7 to 5 |
| Lingula and lower lobe run | 414 to 409 | 919 to 702 | 1 to 1 |
| Older run, standard scope | 1125 to 357 | 4299 to 1319 | 4 to 1 |
| Older run, standard scope | 522 to 163 | 2777 to 814 | 1 to 0 |
| Older run, ultrathin scope | 907 to 473 | 3877 to 1956 | 7 to 5 |

What was left at the top of the first two rows was the one-frame jump at the wall's backstop, not seen since the
40 mm bending section of 0.4.1 (your check, 16/12/2026). The
autopilot entered 16 of 18 segments then (all 18 on the 0.3 airway), the rigid-tip kink and shaft zigzag checks are unchanged, and the free lever
and free roll responses are the same. No published damping figure exists for a bronchoscope, so this is an estimate
set by measurement. The Spring-back damping slider in the debug panel changes it live; 0 turns it off.
