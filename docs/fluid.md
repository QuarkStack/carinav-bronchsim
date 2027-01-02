# Saline, lignocaine, secretions, blood and suction

How fluid moves in the airways, what it does to the view, and where the numbers come from.

## Saline flush and suction (0.10.0)

**Saline flush** (F or R2, the first line of the Instill Solution menu): the slider under the list sets it, 1 to 5 mL, starting at 2 mL
(0.32.3; before that a tap gave 2 mL and holding the control up to 5). The jet turns the view one flat warm colour
for a tenth of a second, then it is cloudy and clears from the rim inward over about a second. Under water nothing on the
wall glints. A segment that points backward holds the water for a second or two; in the trachea it runs straight on down (next section).

The suction button goes down further the longer the key is held: a light touch at first, right down after 1.2 s (0 to 3 s in Controls; with Shift, four times as slow).
On the controller it follows L2. The panel shows how far down it is, beside the insertion length, in amber when the channel is blocked.

**Suction** (hold Q, or L2), with the channel in the water, draws it off in pale streaks, faster through a wider channel, and air comes back past
the lens: the last of the water is pulled toward the channel in a few quick passes, with the scope's light on its uneven
edge and on the bubbles in it, and the view bends through it. With suction during the flush or within a second of it the lens is left clean; without it,
drops stay behind.

**Lavage tools (0.29.0, 27/12/2026).** The Instill Solution control (Saline until 0.32.1) opens a small menu: the flush, or an aliquot of 20, 30 or 60 mL. The same control
gives the line that is lit, which is the one used last in the run, or the flush. The scope holds still while the menu is open.

- **Aliquots** go in at 5 mL/s, as a flush does, and to the end unless they are stopped.
- **Suction as a pressure.** The button right down is taken as 150 mmHg, the pressure the flows were worked out for. Once a lavage has begun, more than
  100 mmHg on a wedged segment shuts the small airways (all but 6% of the flow by 130 mmHg, over about 0.6 s; both estimates), so the wall comes in
  and little returns until it is eased. At 50 to 80 mmHg the return is what it was before. The suction on the wall can be turned down to 80 mmHg; that is a
  control of the page, as the frames of a replay keep the pressure at the tip.
- **Specimen pots** (`lavage.js`, drawn by `ui/pots.js`). The first aliquot puts one on the suction line. It keeps the mL of saline, mucus and blood drawn into
  it, how much of that came from a wedge late enough to be alveolar (which froths; an estimate), and how much was drawn without a wedge. Up to five are sealed
  one by one. The drawing is a few shapes of SVG that change only when their contents have, so it costs the graphics card nothing. Its colours are estimates:
  1% blood is pink, 5% red, 15% dark.
- **The fluid account** (0.29.1). The results add up every mL of the run, flushes and lignocaine too, in and out: before the first aliquot, in the pots, and
  after the last pot was sealed. The return in the heading is that of the whole run. Until then it set the pots against only what went in after the
  first aliquot, so saline from earlier flushes that came up with the lavage could make it over 100%. The lavage's own return is given only where no more
  than a tenth of its volume was left behind by what went in before; otherwise the two cannot be told apart, in life either.
- **What came up before the first aliquot** is counted by airway, as mL and as mucus and blood. It is the measure of contamination in the results.
- Aliquots and sealed pots are kept in the replay with their tick, like the other choices in a run (`drill-reach.js`, `act`).

Limits and ranges: [American Thoracic Society 2012](https://doi.org/10.1164/rccm.201202-0320ST) (under 100 mmHg; 30% or more back is best, under 10% can
mislead) and British Thoracic Society 2013 (60 to 180 mL in all).

What clears what:

| On the lens | Looks like | Clears with |
| --- | --- | --- |
| Drops | Out-of-focus discs | The wipe, or a flush |
| Fog | An even milky haze | The wipe, which warms the lens as well; or about 20 s of waiting. While the lens is cold a flush clears it only for a moment |
| Thin mucus | A whitish, streaked film over one side | The wipe, or a flush with brief suction |
| Fresh blood | A red film | A flush with brief suction. A wipe takes it off only slowly (a third is left after 8 mm) |
| Thick mucus, clot | The same, and part of it stays | Halves with each flush and suction |
| Anything, after two or three tries | | Gauze: take the scope right out and keep withdrawing for a moment. The clock runs on |

**Fog** (0.20.1) is water from the air of the airways, settling on a lens that is colder than that air. The air there is wet through and gets warmer
on the way down: 32 °C at the top of the trachea and 35.5 °C in the subsegmental bronchi in quiet breathing
([McFadden 1985](https://pubmed.ncbi.nlm.nih.gov/3980358)). So a lens at room temperature fogs in the mouth, and would at any depth; once it is warmer than
the air it does not, and nothing builds up, however long the run. Taken out for cleaning it cools and fogs again
([Nabeel 2021](https://link.springer.com/article/10.1007/s00464-021-08519-6), a review of keyhole surgery). Here the lens has a temperature. It starts at 21 °C at the
mouth, and warm in the trachea; it warms toward 37 °C in the patient (two thirds of the way in 18 s) and cools toward 21 °C out in the room (45 s).
That makes about 20 s of fog on the first way in, none after a quick wipe on the gauze, a light mist after half a minute out, and as much as the first time
after a few minutes. **The two times are estimates**: no published ones for a bronchoscope were found. A book on awake intubation waits about 10 s once through the
nose ([Huitink 2013](https://www.airwaymanagementacademy.com/wp-content/uploads/2017/11/A_problem_based_approach_to_awake_flexible_optical_intubation.pdf)); an unheated video laryngoscope
from a refrigerator stayed misted for over 30 s in a warm wet manikin ([Park 2019](https://www.ceemjournal.org/journal/view.php?number=256)).

**Suction on the wall** pulls the wall in. A segment shuts over the lens in under half a second and springs open in a
tenth when you let go. In a larger airway it happens when the channel's side of the tip (3 o'clock in the view) is
against the wall, and the wall covers more of the view the longer you hold on, all of it after about 4 s. A short pull
leaves the wall a little redder; from 1.5 s there are petechiae, from 3 s blood on the lens. The times for the airway
shutting and opening are read from a published clip. **The 1.5 s and 3 s are estimates**: animal studies show the damage
growing with the pressure and the time (Sackner 1973, Czarnik 1991), but no published time was found.

The flow through each scope's channel comes from a bench measurement (Lamb 2022, doi 10.1186/s12890-022-01982-4), scaled
from its 360 mmHg to about 150 mmHg. The panel shows the state of the lens, the saline given and the suction time;
the results add the time on the wall, the marks left, and what cleared the lens. None of these has a pass mark.

The lens, the water and the suction never move the scope and change no other measure, except that a wipe is a wall contact
like any other (see the known limits). A replay repeats all of it. The debug panel's View section puts drops, mucus, blood
or fog on the lens to practise on.

The view is from the head end (anterior at 12 o'clock, the patient's right on your right). Labels (L), the clock
ring (C), the outside view (O), the segment tracker (T) and the tip position (P) are training aids you can turn
off, with the keys or the buttons under Training aids on the panel.

The outside view has its own buttons: turn it, zoom out and in (also - and =), Fit, Auto and a size button
(S, M, L, XL; remembered). With Auto on, it frames the part of the tree ahead of the tip and closes in one level
each time the tip goes a level deeper: the whole tree from the trachea, one lung, a lobe, a segment, a
subsegment. Zoomed in past that framing, it centres on the tip. Fit goes back to the framing. The letters at its
left and right edges (R, L, A or P) turn with it and say which side of the patient is there, and the caption under
it says where you are looking from (the front, the left, behind, the right).

## Where the saline goes (0.11.0, moving fluid 0.12.0 and 0.12.1, the throat 0.20.0, its real speed 0.22.1)

The patient lies flat on their back, so fluid runs toward the back. The airway is cut into about 700 slices, each about
4 mm long. Each has a level, worked out from the airway's own shape, and passes fluid to a neighbour whose level is lower.

- Saline given in the trachea runs down the membranous wall, over the carina into both main bronchi, and ends mostly in
  the segments that point backward: the superior segments of both lower lobes (RB6, LB6), the posterior basal segments
  (RB10, LB10) and RB2. Saline given in the middle lobe or lingula runs back out of it unless the scope is wedged.
- **How fast (0.22.1).** On a patient lying flat the trachea slopes down toward the carina by about 24 degrees. Water 0.5 to 1 mm deep on that
  slope runs at 0.3 to 1.3 m/s (the thickness of the film against its viscosity), and gravity alone could not take it past about 0.9 m/s
  over 100 mm. The sim takes 0.5 m/s for a stream 2 mm deep, slower when shallower or on a gentler slope; up to 0.22.0 it was a fraction of that. 20 mL given at 5 mL/s now
  leaves the trachea within about a second of the last of it, the main bronchi within about 4 s, and the dependent segments over about 10 to 20 s.
  Given faster than it can run on into the segments (about 50 mL without a pause) it still floods the main bronchi, and 100 mL the trachea.
- So a flush in the trachea has to be sucked out while it goes in, or followed down to where it pools.
- A flooded segment backs up into the airway above it. The more goes in, the further it backs up and the more there is to
  suck out.
- **The lens** goes under when it is below the surface, and picks up drops when it only touches it.
- **Suction** draws fluid only while the channel (3 o'clock in the view) is in it or within about 2 mm. Above that it
  draws air. Dip the tip into the pool, and follow it down as it falls.
- **The return is partial.** Past the smallest airways drawn, part of the fluid is lost to the lung for the rest of the
  run. Suction can return the rest, quickly with the scope wedged and slowly without. When the flow stops, the
  airway shuts over the lens as it does when dry: let go.
- **An airway holds what it has room for.** Saline pushed into a full one goes on to the nearest that has room or, with
  the scope wedged, out into the small airways.

### In the mouth, the throat and the larynx (0.20.0)

With a mouth start the fluid goes on above the trachea: 36 more slices, from the teeth to the cords. What is instilled there runs, pools, is stirred up and is sucked
out by the same rules.

- **Where it gathers.** On their back, everything given behind the tongue runs to the back wall and on down to the floor of the throat: behind the larynx, and in the
  piriform fossae on either side of it, up to the backs of the arytenoids. The valleculae lie in front in this position, so they drain.
- **Where it runs over.** The pool holds about 2 mL. More than that spills between the arytenoids (the interarytenoid notch, the lowest place in the rim of the
  larynx) and runs through the cords into the trachea. Saline or lignocaine put into the larynx itself goes straight down.
- **Checked against people.** In 25 healthy volunteers sitting at 45 degrees, with the throat numbed so that they did not swallow, water run slowly into the throat reached
  the larynx after 0.70 mL, give or take 0.06 ([Dua 2011](https://pmc.ncbi.nlm.nih.gov/articles/PMC3154610)). The throat here, tilted to 45 degrees, holds 0.6 to 0.8 mL up to the notch.
  No figure was found for lying flat: the 2 mL follow from the shape alone.
- **Nothing is taken up** above the trachea. What lies there stays until it runs over, is sucked out or is coughed about. The oesophagus is shut, and the patient does not swallow.
- **A cough** throws some of what lies in the larynx and at the top of the trachea up into the throat, from where it runs back.
- **The walls get wet.** A flush or a squirt of lignocaine wets what lies within about 4 cm ahead of the lens all round, the cords included: a smooth film with soft, moving
  highlights, which dries again over about half a minute. Fluid that runs down one side leaves its trail there, as in the bronchi.

### What it looks like

- **A stream** runs down the lower wall as a clear, glossy coat, turns over the edge of the carina into the
  bronchus that lies lower, and leaves the wall wetter behind it for about half a minute.
- **The last film** (under about 1.5 mL, and what clings to the wall) is that same coat. Since 0.13.6 it is seen only by
  what it mirrors: small sharp reflections of the scope's light on swells whose slopes are worked out in the shader. Up
  to 0.13.5 lines were painted on, which looked chalky, and slopes were taken from one point of the picture to the
  next, which broke the highlights into dots on a real graphics card. Right beside the lens it is only a faint sheen.
- **A pool** has a level surface that mirrors the airway, with a bright, broken line where it meets the wall, which is a
  deeper red under it. Where airways meet, their pools meet at one height, and each slopes from there into its own
  bronchus. Seen from inside, the surface is a dark mirror overhead.
- **Waves.** A pool rocks and sloshes in a few smooth waves about as long as the airway is wide. They are highest where the
  fluid has just been stirred by a flush, by suction, by the scope or by its level falling. Its edge on the wall moves with them,
  the wall under it wavers, and they throw moving bands of light on it.
- **It settles.** The movement is fast for the first seconds of a flush or of suction, slower while the level is still
  falling, and slow once the fluid lies still. Everything stands still while the run is paused.
- **A plug**: fluid that fills a small or a steep airway ends in a face across it (a meniscus), level where the airway is
  wide and drawn up round the wall where it is narrow, as water stands in a straw. A full bronchus holds it at the lip of
  its own opening.
- **Bubbles** come with a flush, where a stream falls into a pool, and where suction takes air along with the fluid. They
  ride the stream, gather at the edge of a pool and burst after a few seconds. Suction churns the pool up: a hollow
  and rings form round the channel, and larger bubbles swell up, jostle and run in to it. Waves and bubbles are for the
  look only and move neither the fluid nor the scope.
- **Drawn up out of the small airways** (0.13.4). An airway that looks empty can still give fluid back from further down.
  With suction on and the scope in a segment, it comes up through the openings ahead: a white froth that fills an opening and is combed along the
  wall to the channel at 3 o'clock, a dark hole that opens through it where air breaks past, clear water that wells up and sweeps over the
  carina and the lens as a sheet with rings of light, bubbles, and drops that fly at the lens. From 0.13.5 the froth seethes with
  bubbles, up to about 150 new ones a second, and a pool under suction does the same, the more so the more comes up. With less than about 1 mL
  left beyond the tip air breaks through: the openings stand empty, and only specks of spray come, a few at a time. About 0.25 mL stays on
  the walls of each segment as a film (an estimate: some 100 cm2 of wall with 25 micrometres on it). The wall takes fluid up as well,
  but at about 5 microlitres an hour for each cm2 ([review](https://pmc.ncbi.nlm.nih.gov/articles/PMC1570918/)), too slowly to matter in a run. Let go, and the froth clears and the level sinks back down the opening. When nothing is left
  the openings are empty, and the wall comes in over the lens. What fills the airways ahead is the fluid itself, on its way; the
  froth, sheets and drops are for the look only, apart from the drops they leave on the lens.

### How much the airways hold, and how much comes back

| | In the sim | Published |
| --- | --- | --- |
| All airways drawn, trachea to two generations past the subsegments | 54 mL | 51 to 57 mL, worked out from the dimensions of Weibel's classic model (1963) to generation 4 to 6 |
| One segment with its branches | 0.6 to 1.5 mL | worked out from the diameters in [Montaudon 2007](https://doi.org/10.1111/j.1469-7580.2007.00811.x): the same order |
| Wedged, first 50 mL | 17 mL on average | median 15.5 mL, middle half 13 to 18 ([Levy 2018](https://doi.org/10.1186/s12931-018-0786-z)) |
| Wedged, second 50 mL | 27 mL | median 25 mL, 21 to 30 (the same) |
| Wedged, 150 mL in all | 51% | mean 52%, 9 to 86% ([Shikano 2021](https://doi.org/10.1111/crj.13462)); median 51%, 39 to 60% ([Shimoda 2022](https://doi.org/10.1371/journal.pone.0275377)) |

The first saline to reach a segment mostly stays there, and of what follows more and more comes back; each segment keeps its own
tally. How much comes back also differs from run to run and between segments, and is a little higher in the middle lobe and lingula. The
small airways take up what stays in them slowly, 53% in an hour, the rate measured after
[whole lung lavage](https://doi.org/10.1378/chest.120.1.271). **No published figure was found for a flush without wedging**, nor for how
fast a pool drains out of sight: what the sim gives there follows from its estimates of how fast fluid runs and is taken up.

The panel shows the volume instilled, saline and lignocaine together, and the volume returned by suction, each to 0.1 mL. What is returned is all the fluid that came up,
whether saline, mucus or blood, since a suction trap cannot tell them apart; with secretions there from the start it can be more
than was instilled. The results give the saline and the lignocaine apart, and what was returned as a percentage of the volume instilled, with the balance of the two. Neither has a pass mark. What still lies in the airways could not be known in a real procedure, so it is only
in the debug panel (backtick, Fluid), with sliders for the suction rate, how fast fluid runs, how much is lost to the small airways
and how much is returned. They can be changed during a run, are kept between visits, and are written into the replay with
the moment of each change, so the replay repeats them. The speed was renumbered in 0.12.0 (75 gives the pace that 220 gave
before) and the starting value raised in 0.22.1, so a speed or a loss to the small airways set in an earlier version goes back to the starting value.

## Mucus (0.13.3)

Start screen, **Secretions**: none (the default), dilute, mucoid, thick, or mixed. Where they lie differs from run to run, mostly in the
segments that point backward, and a replay puts them back in the same places. The debug panel (Fluid) can also put some
ahead of the lens. The page address takes `secretions=dilute`, `secretions=thin` (mucoid), `secretions=thick` or
`secretions=mixed`.

- **Dilute and mucoid secretions** are fluid with mucus in it, as much as 3.5 and 32 mL of thick mucus in each litre. About 10 mL lie in the airways drawn: they
  fill four to six segments, so that the lens goes under, and stand in pools in the wider airways. They run and pool like saline, only slower: with 20 mL of thick mucus a litre at half
  the speed, with 32 at about a quarter. They come up the channel more slowly as well.
- **How cloudy fluid is** is worked out for every 4 mm of airway as the run goes: the mucus in the fluid there over the volume it has at that
  moment, in mL of thick mucus a litre, without steps. So saline clears it and thick mucus washed into it clouds it. The lung takes up
  saline but no mucus, so fluid that waits gets cloudier: 1 mL of mucus in 50 mL is 20 mL/L, and 33 once 20 mL of the saline is gone.
  Suction takes both and leaves it as cloudy as it was. Stirring mixes it with what lies next to it, breathing mixes it slowly, and
  what suction brings up from beyond the tip passes the lens and clouds what is in front of it. Each mm takes a share of the light on the way out and back
  and sends some straight back as a pale veil. At 32 mL/L the lens under the surface sees 2 to 3 cm ahead, at 10 about 8 cm; at 3.5 it is almost clear.
  From above, a mucoid pool is cream-coloured and hides what is under it. The debug panel shows the cloudiness and the sight at the lens, and
  how much mucus is stuck, in the fluid and returned; it has a slider for how cloudy mucus makes the fluid.
- **Debris**: specks of 0.1 to 0.5 mm and see-through fluff of 1 to 4 mm float in any fluid with some mucus in it. They hang and
  drift while it is still, whirl round the airway for a few seconds after a flush, and are drawn in to the channel by suction. They are
  for the look only and change nothing in the run; there are fewer of them at lower wall detail (Graphics).
- **Thick mucus** stays where it lies, as patches on the back wall and as heaps or plugs in three to five segments. It
  gives way only when enough of it lies on a steep enough slope, and it holds up any fluid that runs down to it.
- **Mixed** has a heap of about 0.5 to 1 mL in the bronchus intermedius and in the left main bronchus, two plugs and one or two segments of dilute
  fluid on each side, and dilute pools between them.
- **Saline** loosens it: what rushes over it takes some up, so a flush with suction clears about half of a small plug, and
  it takes two or three. What is taken up swells with the saline to 10 times its volume of cloudy mucus. Saline lying still on it does next to nothing.
- **Suction** draws thick mucus only where the channel touches it, or from up to about 1 cm on in a bronchus the scope fills, at
  about 3% of the speed of saline and in slugs. Thick mucus drawn up without saline collects in the channel. After about 0.5 mL
  (standard scope; 1.1 mL therapeutic, 0.2 mL ultrathin) the channel is **blocked**, and nothing comes up until it is flushed.
- **The lens** is smeared where it meets mucus, or where mucus is drawn past it; a flush with suction clears it.
- The results say how many of the segments that held mucus were cleared (less than 15% of it left), and how often the
  channel was blocked. How much is left in mL is only in the debug panel.

How thick it is (its yield stress, 25 Pa, on a slider in the debug panel) lies within the published range for sputum: 1 to 40 Pa
in COPD, 0.1 to 100 Pa in cystic fibrosis and under about 3 Pa in health
([Abrami 2024](https://doi.org/10.3390/ijms25031933), [a 2025 review](https://arxiv.org/abs/2510.15562)). At 25 Pa a layer 2.5 mm thick
stays on an upright wall. **No published figure was found for how fast saline loosens mucus, how fast it comes up a scope's
channel or how cloudy it makes the fluid**: those, the amounts and when the channel blocks are estimates.

It is drawn as one lumpy surface over the lower wall of each airway that holds some, with fibres, pinhole bubbles and
threads on the wall round it, after published clips of mucus being suctioned (looked at, not copied).

## Blood (0.14.0)

Start screen, **Secretions**: blood-stained, blood, or bleeding (page address `secretions=stained`, `blood` or `bleeding`). Like the others,
where it lies differs from run to run and a replay repeats it.

- **Blood-stained** is about 10 mL of fluid with 1% of blood in it. It reddens what is under it, and the lens in it still sees 1 to 2 cm.
- **Blood** is undiluted: about 10 mL in pools and in a few segments, part of it clotted. With the lens in it there is nothing to see.
- **Bleeding** has one segment that bleeds, a different one each time. About 12 mL has run down before the start and more follows, 5 mL a minute
  at first. It slows by half about every 4 minutes and stops by itself after about 20 minutes; with the tip wedged in that segment, after 2 to 3. Nothing on screen
  says which segment it is until the results: suck out what lies in the way and look for the one it keeps coming from.
- **Colour** is worked out from what blood does to light: haemoglobin takes out green and blue over 30 times as fast as red
  ([tabulated absorption](https://omlc.org/spectra/hemoglobin/summary.html)), so a thin or diluted layer is red and clear, and a thick one is dark and hides the wall. Blood leaves a
  stain on the wall where it ran, which saline washes off.
- **Clotting**: blood that stands still, less than about three times diluted, clots after 5 minutes (whole blood in a glass tube takes 2 to 15, by method). Stirring puts it off.
  Clot sticks to the wall harder than thick mucus, washes away more slowly and gives its blood back to the saline as it goes. It
  comes up in lumps, half as easily as mucus, and blocks the channel in the same way: flush.
- **The lens** gets a film of blood where it dips in blood. A flush with brief suction clears it; a wipe takes it off only slowly (a third is left after 8 mm on a clean wall). From 0.37.3 the picture also draws a thin red film over the whole lens (`render/lens-blood.js`) when the lens is under blood or a jet strikes it; it is drawn from the lens care and the jet and changes neither. The drawn film goes as slowly as the measure (`LensCare.blood`) does (0.37.4), and stays longer on a wall that is bloody itself. One gap is left: a jet that strikes the lens draws a film that stays until it is cleaned while the measure stays at zero, so the panel can say clear. See `docs/limits.md`.
- Suction held on the wall until it bleeds now also leaves a trace of blood in the airway, at most 0.1 mL.

**How fast the segment bleeds, how soon it stops, how long wedging takes to stop it, and how clot washes and comes up are estimates**, and there
is no cold saline or adrenaline for it: those are in the bleeding drill (`drills.md`), which bleeds eight times as fast. This is a way to practise clearing blood and finding where it comes from, not a haemoptysis protocol. The debug panel has sliders for how fast it bleeds and when it clots.
