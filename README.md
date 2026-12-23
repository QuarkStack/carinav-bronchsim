# Carinav

Carinav (a working name) is a browser simulator of flexible bronchoscopy for practising airway navigation. This version (0.14.0-m4) has the
scope mechanics, the controls (with adjustable key speeds), an airway built entirely from published data (segment
sizes, and the directions of six healthy adults' bronchi) with two more model generations past the subsegments for
the ultrathin scope, a stiffness for each scope that follows its diameter, a random anatomy option drawn from published variant
frequencies, a private airway file option read on your own computer, and three drills: enter all 18 bronchopulmonary
segments and come back to the trachea, name each opening on the way down (scored on the steps of a published
inspection checklist), or drive to a target segment, in practice mode or training mode (every aid hidden until the
results). A run can start in the trachea or at the mouth. Water, mucus, blood and fog collect on the lens and can be
cleared with a wipe on the wall, a saline flush, suction or gauze. Saline runs down the airways with gravity, pools and has to be sucked out. A run can start with dilute or mucoid secretions, thick mucus, a mix of them, blood, or a segment that bleeds. There is no
physiology yet (no breathing or cough).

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

## The drills

Choose the drill on the start screen (remembered; `?drill=name` in the address picks the naming drill).

### Segment reach

Press Start (or Enter). The clock starts with your first input. A segment counts as entered once the tip is 1 mm
past the plane of its mouth for 0.3 s.

Choose the mode on the start screen (remembered; `?mode=training` in the address does the same):

- **Practice**: every training aid on. The run finishes when all 18 are entered and the tip is back in the trachea,
  or when you choose Finish from the pause menu.
- **Training**: labels, the clock ring, the outside view, the segment tracker (with the Entered and Structured
  progress counts) and the tip position all start hidden, for every run. Each one has its own button on the side
  panel and its own key (L, C, O, T, P), so you can turn one on if you are lost. The run does not finish by itself,
  since that would tell you that you had all 18: press Esc, then Finish and see the results. If you did enter all 18
  and came back to the trachea, the results give the time you did it.

When a run finishes, the results show each segment as a tile (entered, with its place in the order; seen but not
entered; or missed) and a map of the whole tree with each segment's airways in the same colours and the path of the
tip drawn over it, blue at the start and yellow at the end. The map turns in 30 degree steps, with R, L, A and P at
its edges. After a training run, the results also list each aid you showed, for how long and how many times you
switched it on. Watching a replay turns every aid on, for review.

The summary shows raw numbers only, each with its source: diagnostic completeness and structured progress
(Cold 2020), procedure time, segments seen, red-out time and wall contacts (Ost 2001), plus this simulator's own
centring and stability measures, and the deepest airway the tip reached (its generation counts the divisions from
the trachea: main bronchi 1, segments usually 3 or 4). There is no composite score and no pass mark. Thresholds marked as estimates are
listed in the debug panel and in `data/scoring.json`.

### Name as you go

Work down from the main carina and name each opening as it comes into view. Aim the view at it and press Name: N,
Square on the controller (the panel shows the key, or the controller symbol, that Controls gives Name, for whichever you used last), or the button on the
panel. Up to four openings (the most centred first) whose marks are within 50 degrees of the view's axis and 2 to 50 mm away, not hidden behind
a spur and no more than two generations below the airway the tip is in, gets a ring in its mouth: the most centred
one is less see-through, has a faint arrow and is the one Name asks about (the Name button lights up while there is
one); the others are mostly see-through. The tip may have gone up to 3 mm into a bronchus past its mark and still
name it, which helps where the tip cannot bend far enough to centre the opening (RB1, LB1+2: at the lever's stop the
tip still meets RB1 about 30 degrees off its axis). Once you press Name, the ring turns bright and pulses, a flat arrow
shaped like '>' runs from its centre down the bronchus to show which way it goes (it turns about the bronchus's axis to
keep its flat face to the camera, and the airway walls hide the part behind them), and a card offers the names of the openings that
leave the same carina (two at the main carina, three in a trifurcating upper lobe). In a variant airway with no
single segment bronchus, the subsegments that stand in for it get their own marks and codes (an upper division that
trifurcates offers LB1+2a+b, LB1+2c and LB3; since v0.7.3), and a displaced segment bronchus leaving a subsegmental
carina (BX1a off RB2) has that carina's subsegments beside it on the card. Choose with up and down (arrow
keys, the advance stick, the D-pad or the left stick), then N, Enter, Square or Cross; a number key or a click also
picks. Left and right (arrow keys, D-pad or left stick) switch the card to another ring in view; Esc or Circle
closes. The card shows a small legend of these buttons, for the controller or the keyboard, whichever you used last.
Circle only closes the card: it no longer also eases the lever back to neutral. An opening you have already named on
this run turns from amber to blue, and comes last: Name asks about an unnamed one first, and left and right reach
the named ones last (since v0.7.4). The scope holds
still while the card is open, and the clock runs on. Labels, the segment tracker and the tip position must be off
while you name, since they show the names. Pick the lung you will do first on the start screen. Practice says at
once whether each answer was right; training keeps the answers for the results. The run goes on until you press
Esc, then Finish.

**Upper airway landmarks (0.14.0).** With the start set to From the mouth, the landmarks on the way in are named as well:
the base of the tongue, the epiglottis, and on each side the vallecula, aryepiglottic fold, arytenoid, piriform fossa and
vocal cord, with the oesophageal inlet and the anterior commissure. They are surfaces, so the mark is a ring laid on
the mucosa with no arrow; the valleculae, the fossae and the inlet are spaces, with a ring across them. The card offers the landmarks
that lie together. The results list them on their own, and they do not change the checklist. The Labels aid (L)
shows the same names in the other drills. The model has no uvula, false cords or tonsils, so there is no mark for those.

The debug panel's "Name-as-you-go markers" section sets how far (20 to 100 mm, default 50) and how far off the
centre (default 50 degrees) a ring appears, how many rings show at once (default 4), how far past a mark the tip may go, when only the arrow shows, and how
see-through each kind of ring and arrow is. The values are saved with the controls and written into every
name-as-you-go replay (header.markers), so a replay shows what the marks looked like; Reset markers restores the
defaults.

The results score the steps of a published step-by-step inspection checklist (Colt, Bronchoscopy International,
2010), in this simulator's own words. Steps 1 to 3 (nose, larynx, down the trachea) come before the start pose, so
it scores steps 4 to 10:

4. Main carina: name both main bronchi with the handle within 30 degrees of neutral.
5. Pass into both main bronchi (the tip 1 mm past each mouth).
6. Name the lobar bronchi: right upper lobe, bronchus intermedius and right lower lobe; left upper and lower lobes.
7. and 9. Each lung's upper lobe segments, the middle lobe or lingula, the superior segment of the lower lobe and the
   basal trunk (RB1, RB2, RB3, middle lobe, RB6 and the right basal trunk; LB1+2, LB3, lingula, LB6 and the left basal
   trunk), the side you chose first as step 7.
8. and 10. Each lung's basal segments (RB7 to RB10; LB7+8, LB9 and LB10), the side you chose first as step 8.

As in the published checklist, a step needs every item, and a step done in part does not count. The first answer
for each opening is the one that counts. A segment split by a variant passes on any of its mouths, and an airway the
anatomy does not have drops out of its step. The results list every item with what you answered, how many openings
you named and how many you had right first time, and whether the first segment you entered was on the side you
planned. The usual measures follow: completeness, structured progress and the mean time between segments (Cold
2020), red-out and contacts, and two force measures added in this version for both drills: the peak frontal tip
force and the time with it over 0.8 N, the force reported for mucosal trauma (perforation at 0.9 to 1.1 N, with
bougies of about a scope's diameter). The sim's airway walls are rigid, so its forces run higher than in a patient.
Replays carry the answers, and watching one gives the same results.

Standard order (both drills above): the results say whether the segments were first entered in a standard
inspection order, one lung at a time and, in each, the upper lobe (left upper division), the middle lobe (lingula),
the superior segment, then the basal segments, as in checklist steps 7 and 8. Either lung may go first in the
segment reach drill; in name as you go it must be the side you chose. Any order within a group counts, and a segment
never entered is not an order fault. A run off the standard order lists why (for example "RB4 after the superior
segment (RB6)" or "went back to the right lung for RB3").

### Target

Reach each segment named at the top of the view, one after another. Choose 1, 3 or 5 random segments, all 18 in a
random order, or one segment, on the start screen. A target counts when the tip has been 1 mm past its mouth for
0.3 s (the rule for entering a segment), and any other segment the tip goes 3 mm or more past the mouth of while
looking for it is a wrong turn (1 mm until v0.7.1, which flagged a tip brushing past an opening); the results give
the deepest it went in brackets, for example "RB7 (4.2 mm)". Backing out of the target just reached is not a
wrong turn for the next one (until v0.7.2 it was, if the tip carried on 3 mm in after the target counted); going
back into it later is. A note says when each target is reached and names the
next. The run ends when the last target is reached (in
practice and in training) or with Esc, then Finish. Practice keeps every aid on; training hides them and lists the
ones you used. The results give each target's time (from the previous target, the first from your first move),
its wrong turns and its peak frontal tip force, then the usual measures. The replay keeps the list of targets.

A link can open the start screen with the target drill set: `?drill=target&targets=RB2` (write LB1+2 as `LB1%2B2`;
`LB8` means LB7+8). Bubblesheet's CT route questions link here after you answer, with `&from=bubblesheet`, which
adds a note on the start screen. Every finished target drill also adds to a per-segment tally in this browser
(localStorage `carinav.segments`: tries, reached, best and last time, last wrong turns and peak force, per segment
code; nothing else), which Bubblesheet, on the same site, shows as a "sim" line in its CT segment tiles.

### The window

The scope's picture comes first: it fills the height of the window, and nothing stands on it. What is needed at every
moment stays in view on the panel: the time, where the tip is, and the lever, roll and insertion. Segments, training
aids, procedure data (contacts, red-out, forces, saline, suction) and controls fold away under it. A click on a fold's
line opens or closes it, and a closed one still shows its main figure. Folds you have not touched open as far as the
window has room; the ones you have stay as you left them (kept in this browser). The outside view and the learning
points share the dark background at the left, and the picture steps aside for them where there is room. In a window
about as high as it is wide, or higher, the panel lies below the picture instead, with the two aids in a strip between.
The keys along the bottom keep to one line in a small window; All keys shows the rest. `src/ui/layout.js` holds the
sums, and test 29 checks them from a phone to an ultrawide screen.

### Learning points

An aid (I, or the Learning points button), on by default in practice, hidden in training like the others and
counted when used. On the dark background beside the picture stand two or three lines on the airway the tip is in: how to
recognise it, what branches next and how to get there, and common variants with their rates from the anatomy
table. In a subsegment or deeper it explains the a, b and c letters (the Japanese system: each letter names the
part of the segment supplied) and repeats the segment's line. The text is our own wording, in
`data/learning-points.json`, with its sources listed there and in NOTICE.md. It gives names away, so name as you
go asks for it to be hidden, like the labels.

### Lost-scope start

Any drill can start lost (start screen, Start: Lost). The scope begins a few mm short of the far carina of a random
airway past the main carina: a main bronchus, the right upper lobe, the bronchus intermedius, the middle lobe, the
right basal trunk, the left upper lobe, its upper division, the lingula, the left lower lobe or the left basal trunk.
Every aid starts hidden, and the job is to work out where the scope is from what the carina in view looks like (in
name as you go, by naming its openings). Carinas look alike, which is why this is an option and not the usual start.
The autopilot drives the scope there before the run (a second or so on a desktop); none of it is recorded or scored,
and the clock starts with your first move. The lever is eased to neutral where the airway runs on straight; in a side
branch it is let off only as far as the tip stays in, so the controls take over with the lever where it was left. In
a curved airway the tip can start against a wall (up to about 2 N frontal force at the lingula). The 6 mm
therapeutic scope does not make the turn into the left upper lobe in the time allowed, so it never starts there;
if any placement fails, another airway is drawn. The results say where the run started, and a replay places the
scope the same way.

### Mouth start

Any drill can start at the mouth (start screen, Start: From the mouth). The scope begins 5 mm outside the incisors,
and the first job is the upper airway: over the tongue, round the bend into the pharynx, past
the epiglottis and down to the cords, which are seen from above with the anterior commissure at 12 o'clock. The
valleculae, both piriform fossae and the oesophageal inlet are there to go wrong in: going down a piriform fossa to
within 18 mm of the cords' level, or into the oesophageal inlet, counts as a wrong turn. The scope then goes through the
cords and down to the carina, and the drill carries on as usual.

The results add checklist steps 1 to 3 in this sim's own words (after Colt 2010, whose list starts at the nose):
mouth to the larynx (no wrong turn and no frontal tip force over the 0.8 N trauma threshold on the way), through
the cords without touching them, and down to the carina under the same force. A cord touch is any press of the tip on a vocal
fold. With name as you go they come before steps 4 to 10; in the other drills they have their own section. The
results also give the time to the larynx, through the cords and to the carina. Replays record the start.

In this version the cords stay open (10 mm at the back of the glottis), and there is no cough, no gag, no
secretions and no local anaesthetic yet: those come in the next steps.

The upper airway has its own look (0.9.1), tuned by eye against published laryngoscopy and bronchoscopy photos
(nothing taken from them; every texture is computed in the shader): cream-pink mucosa, pinker in the pharynx and
creamier in the larynx, with blotchy redness and fine branching capillaries, ivory cords with a smooth, pearly
highlight, a pale epiglottis, and a wet film whose beads and ripples break the light into small sharp glints, with
a soft glare round blown highlights.

The trachea and bronchi have theirs since 0.9.2, tuned the same way (by eye, with the colours matched at each
brightness to a published figure of normal airways): rose to beige mucosa, cartilage rings that wander and differ in
strength and break up into faint plates toward the segments, lengthwise folds on the back wall and in the smaller
bronchi, fine capillaries, and a thin clear film that stands in threads and beads and only shows where it catches the
light. Every carina is a web: a thin, pale, taut edge between the two openings that spreads in strands onto the walls
at both ends. The rings and folds are drawn along each branch and fade out where it meets the next, so nothing runs
across a boundary (up to 0.9.1 a triangle that spanned two bronchi drew the pattern many times over, which showed as
jagged black lines).

Water and mucus on the lens: when the tip presses the wall and lifts off, it carries some of the film away as a few
out-of-focus drops (blurred, flipped discs with a milky rim lit by the scope's own light), more and larger in the
upper airway, and after a long, deep press there a milky smear over part of the view. Left alone, drops stay for 30 to
65 s and a smear for up to 18 s.

To clear them, use the **gentle mucosal wipe**: in the trachea or a main bronchus, bend the tip onto a smooth stretch of
wall until the view turns pink to red, slide it across the mucosa for a second or two (turn the handle, or advance a
little), then go back to neutral and withdraw a few millimetres. About 3 mm of sliding is enough, and the red-out
streams past while you slide. Too much pressure does not wipe: the mucosa blanches (the view pales from the middle), and
held there it smears the lens. How hard you press is read from the gap between the lens and the wall, not from the tip
force. In the trachea about half lever is right and full lever is too much.

### Where the saline goes (0.11.0, moving fluid 0.12.0 and 0.12.1)

The patient lies flat on their back, so fluid runs toward the back. The airway is cut into about 700 slices, each about
4 mm long. Each has a level, worked out from the airway's own shape, and passes fluid to a neighbour whose level is lower.

- Saline given in the trachea runs down the membranous wall, over the carina into both main bronchi, and ends mostly in
  the segments that point backward: the superior segments of both lower lobes (RB6, LB6), the posterior basal segments
  (RB10, LB10) and RB2. Saline given in the middle lobe or lingula runs back out of it unless the scope is wedged.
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

What it looks like:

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

#### How much the airways hold, and how much comes back

| | In the sim | Published |
| --- | --- | --- |
| All airways drawn, trachea to two generations past the subsegments | 54 mL | 51 to 57 mL, worked out from the dimensions of Weibel's classic model (1963) to generation 4 to 6 |
| One segment with its branches | 0.6 to 1.5 mL | worked out from the diameters in [Montaudon 2007](https://doi.org/10.1111/j.1469-7580.2007.00811.x): the same order |
| Wedged, first 50 mL | 17 mL on average | median 15.5 mL, middle half 13 to 18 ([Levy 2018](https://doi.org/10.1186/s12931-018-0786-z)) |
| Wedged, second 50 mL | 26 mL | median 25 mL, 21 to 30 (the same) |
| Wedged, 150 mL in all | 50% | mean 52%, 9 to 86% ([Shikano 2021](https://doi.org/10.1111/crj.13462)); median 51%, 39 to 60% ([Shimoda 2022](https://doi.org/10.1371/journal.pone.0275377)) |

The first saline to reach a segment mostly stays there, and of what follows more and more comes back; each segment keeps its own
tally. How much comes back also differs from run to run and between segments, and is a little higher in the middle lobe and lingula. The
small airways take up what stays in them slowly, 53% in an hour, the rate measured after
[whole lung lavage](https://doi.org/10.1378/chest.120.1.271). **No published figure was found for a flush without wedging**, nor for how
fast a pool drains out of sight: what the sim gives there follows from its estimates of how fast fluid runs and is taken up.

The panel shows the saline instilled and the volume returned by suction, each to 0.1 mL. What is returned is all the fluid that came up,
whether saline, mucus or blood, since a suction trap cannot tell them apart; with secretions there from the start it can be more
than was instilled. The results add it as a percentage of the saline volume, and the balance of the two. Neither has a pass mark. What still lies in the airways could not be known in a real procedure, so it is only
in the debug panel (backtick, Fluid), with sliders for the suction rate, how fast fluid runs, how much is lost to the small airways
and how much is returned. They can be changed during a run, are kept between visits, and are written into the replay with
the moment of each change, so the replay repeats them. The speed was renumbered in 0.12.0 (75 gives the pace that 220 gave
before), so a speed set in an earlier version goes back to the starting value.

### Mucus (0.13.3)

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

### Blood (0.14.0)

Start screen, **Secretions**: blood-stained, blood, or bleeding (page address `secretions=stained`, `blood` or `bleeding`). Like the others,
where it lies differs from run to run and a replay repeats it.

- **Blood-stained** is about 10 mL of fluid with 1% of blood in it. It reddens what is under it, and the lens in it still sees 1 to 2 cm.
- **Blood** is undiluted: about 10 mL in pools and in a few segments, part of it clotted. With the lens in it there is nothing to see.
- **Bleeding** has one segment that bleeds, a different one each time. About 12 mL has run down before the start and more follows, 5 mL a minute
  at first. It slows by half about every 4 minutes and stops by itself after 10 minutes or more; with the tip wedged in that segment, after 2 to 3. Nothing on screen
  says which segment it is until the results: suck out what lies in the way and look for the one it keeps coming from.
- **Colour** is worked out from what blood does to light: haemoglobin takes out green and blue some 20 times as fast as red
  ([tabulated absorption](https://omlc.org/spectra/hemoglobin/summary.html)), so a thin or diluted layer is red and clear, and a thick one is dark and hides the wall. Blood leaves a
  stain on the wall where it ran, which saline washes off.
- **Clotting**: blood that stands still, less than about three times diluted, clots after 5 minutes (whole blood in a glass tube takes 2 to 15, by method). Stirring puts it off.
  Clot sticks to the wall harder than thick mucus, washes away more slowly and gives its blood back to the saline as it goes. It
  comes up in lumps, half as easily as mucus, and blocks the channel in the same way: flush.
- **The lens** gets a film of blood where it dips in blood. A flush with brief suction clears it; a wipe only spreads it.
- Suction held on the wall until it bleeds now also leaves a trace of blood in the airway, at most 0.1 mL.

**How fast the segment bleeds, how soon it stops, how long wedging takes to stop it, and how clot washes and comes up are estimates**, and there
is no cold saline, adrenaline or blocker yet. This is a way to practise clearing blood and finding where it comes from, not a haemoptysis protocol. The debug panel has sliders for how fast it bleeds and when it clots.

### Saline flush and suction (0.10.0)

**Saline flush** (F, or R2): a tap gives 2 mL, holding it gives up to 5 mL. The jet turns the view one flat warm colour
for a tenth of a second, then it is cloudy and clears from the rim inward over about a second. Under water nothing on the
wall glints. A segment holds the water for several seconds; in the trachea it runs on down (next section).

The suction button goes down further the longer the key is held: a light touch at first, right down after 1.2 s (0 to 3 s in Controls; with Shift, four times as slow).
On the controller it follows L2. The panel shows how far down it is, beside the insertion length, in amber when the channel is blocked.

**Suction** (hold Q, or L2), with the channel in the water, draws it off in pale streaks, faster through a wider channel, and air comes back past
the lens: the last of the water is pulled toward the channel in a few quick passes, with the scope's light on its uneven
edge and on the bubbles in it, and the view bends through it. With suction during the flush or within a second of it the lens is left clean; without it,
drops stay behind.

What clears what:

| On the lens | Looks like | Clears with |
| --- | --- | --- |
| Drops, fog | Out-of-focus discs; an even milky haze | The wipe, or a flush. Fog comes at a mouth start and goes by itself as the lens warms |
| Thin mucus | A whitish, streaked film over one side | The wipe, or a flush with brief suction |
| Fresh blood | A red film | A flush with brief suction. The wipe only spreads it |
| Thick mucus, clot | The same, and part of it stays | Halves with each flush and suction |
| Anything, after two or three tries | | Gauze: take the scope right out and keep withdrawing for a moment. The clock runs on |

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

## Controls

The default layout is below. Everything can be changed in Controls (start menu, pause menu or the bottom bar),
and the changes save themselves in the browser; Reset to defaults puts them back.

| Action | Keyboard and mouse | DualSense (USB) | Touch |
| --- | --- | --- | --- |
| Advance, withdraw | Up and Down arrows (speed in Controls, see below), or the wheel (2 mm a notch, played out smoothly) | Right stick up and down | Right slider (springs back) |
| Rotate the scope | Left and Right arrows, or drag with the left button | Tilt the controller like a steering wheel; hold L1 to re-grip (clutch) | Dial, or a two-finger twist |
| Lever (tip up, down) | S or dragging down with the right button flexes the tip up, like the thumb lever; W or dragging up flexes it down; it stays where you leave it; Space eases it to neutral | Left stick, down = tip up; the lever stays where the stick leaves it (hold mode, the default; L3 switches to spring-back and the choice is remembered); or D-pad down and up, which stays; Circle to neutral | Left slider (stays) |
| Fine control | Hold Shift | Hold R1 | Fine button |
| Suction | Hold Q (stronger the longer it is held) | Hold L2 (the further it is pressed, the stronger) | Suction button, held |
| Saline flush | F: a tap for 2 mL, hold for up to 5 mL | R2, the same | Flush button, the same |
| Recentre the roll | R | Cross | Recentre button |
| Labels, clock, outside view | L, C, O ([ and ] turn the outside view, - and = zoom it) | Triangle labels, touchpad click outside view | Buttons |
| Segment tracker, tip position | T, P (or the Training aids buttons on the panel) | Any free button, set in Controls (as can the clock ring) | Training aids buttons |
| Pause, debug panel | Esc (also before the first move), backtick | Options | Pause button |
| Name the opening (name-as-you-go) | N; then arrow keys and N, or 1 to 4; Esc cancels | Square; then the right stick and Square | Name button on the panel, then tap a name |

The legend along the bottom of the page follows the device you used last (keys, or the controller's own symbols) and is
built from your settings, so a control you move in Controls shows where you put it. The Menu button carries its own key.

Every input follows the real thumb lever by default: the direction that goes down (stick down, S, dragging the
mouse down) flexes the tip up. Each input can be inverted on its own in Controls.

Menus by controller (since v0.7.4): on the start screen, the pause menu, the results, the leave-the-run question,
Help and Controls, the D-pad or left stick moves the selection (held, it repeats), left and right change a
drop-down or slider, Cross presses the selected button, Circle closes where there is something to close (Resume,
Keep the run, Help, Controls), and the right stick scrolls. Start, Resume and New run are selected first. After
controller use, a [✕] sits beside the selected control and a [○] beside the one Circle presses; after the keyboard or
mouse they go. The results keep New run, Watch the replay, Download and Main menu in a banner at the top of the card
while it scrolls.

Controls also has: stick sensitivity and dead zone (sensitivity 1 is the raw stick; below 1 the first part of
the push does less, which is the one to use for fine work; above 1 it does more); lever inversion for each input
on its own (keys, mouse drag, touch slider, controller stick, controller D-pad and buttons); the clutch mode
(held = roll stops, or held = roll follows); a button table for the controller (any action on any button, for
example L1 to recentre) and swapped sticks; key reassignment (C, [, ], backtick and Enter stay with the page);
key speeds; wheel distance and direction; and rumble.

Key speeds: held keys advance, rotate and move the lever at a percentage of the fastest speeds (20 mm/s, 120 deg/s,
and the lever from neutral to full in 0.75 s). The default is 40% for all three (8 mm/s, 48 deg/s, about 1.9 s),
asked for on 14/12/2026. A held key also accelerates: it starts at 30% of its speed and reaches it after 0.5 s, so a
quick tap nudges the scope and a long press travels. The ramp time and starting speed are in the debug panel (Feel);
a ramp time of 0 turns the acceleration off. Shift still gives a quarter of the speed, and the mouse wheel is not
affected. The dialog closes with the × at its top right, which stays in view
while the dialog scrolls, with Done at the bottom, or with Escape.

The gyro roll measures the controller's tilt against gravity, so levelling the controller always brings the
scope back to the same roll, whatever the controller did in between. It learns which way each motion sensor
turns from the first movement and remembers it (Controls can make it learn again). While the controller's end
points at the floor or ceiling the tilt is undefined: the roll holds and picks up again without a jump.

For a controller held upright, choose the **upright grip** in Controls (Gyro roll, Grip). Held upright, turning
the controller is a turn about the vertical, which gravity cannot show, so the steering-wheel grip holds the roll
there. The upright grip takes the roll from the gyro alone, at any angle: the same hand movement turns the scope
the same way, but nothing pulls it back to centre, so a slow drift is possible. Cross recentres. The gyro's zero
offset is learnt whenever the controller is still, which keeps that drift small. Changing grip never makes the
scope jump.

Connecting: press Connect DualSense once and choose the controller. After that the browser remembers it, so it
reconnects by itself when you plug it back in, and at start. The button then reads DualSense connected. If no
reports arrive for 2 seconds while it counts as connected (the browser missed an unplug, or another program such
as Steam is holding the controller), the page tries one reopen, then shows Reconnect DualSense with the reason.

The controller rumbles as the force at the tip rises (from 0.25 N, full at 0.5 N, where the summary starts
counting excess force; both adjustable up to 10 N, for scale normal driving reads under 4 N and a hard wedge 8 N
or more), with a full pulse at the hard limit. The curve setting (1 to 5, default 3) shapes the rise between the two
forces: strength x t to the power of the curve, where t is how far along the force is. At 3 it stays barely felt
over the first quarter (2% of full strength) and rises steeply near the full force; 1 is a straight line. Controls
shows the strength a quarter, half and three quarters of the way for the curve you choose, and draws the curve as a
small graph (strength against tip force, with a dashed straight line for comparison). Push resistance (on by
default) adds a rumble as your push at the entry nears the force at which the hand slips (the Push bar on the side
panel), up to half the strength, and a pulse while the hand slips: the scope will not go further that way. Only
while moving (on by default) keeps the controller quiet while your hands are still, however hard the tip presses: all
of the rumble plays only while you advance, withdraw or rotate the scope, or move the lever while the tip force is
rising (the lever going the way that presses harder), and fades within 0.15 s of stopping. Bumps (on by default)
adds a 60 ms knock when the tip force jumps faster than the bump threshold (default 20 N/s, 5 to 150); Push bumps (on by
default) adds the same knock when the push felt at the entry rises faster than its own threshold (default 1.5 N/s, 0.5
to 20), so driving full speed into the carina or a main bronchus knocks about once or twice a second and half speed does not; both are for the
small catches felt as the scope moves: half strength at the threshold, full at twice it, then quiet for 150 ms and
until the rate falls back below 70% of the threshold. In six recorded runs the default gives about 37 bumps a minute
of driving (10 N/s gave about 53, 40 N/s, the first default, about 23, 60 N/s about 17); saves still at 40 move to
20. On the
DualSense the firmware version decides which of the two rumble methods is used; Controls can force either one and
has a test button.

Any other pad in the standard mapping works through the Gamepad API with the same button table: right stick
advances and rotates (no gyro), left stick is the lever.

Leaving a run that has started (Main menu, Restart, or closing the tab) asks first, because runs are saved only
when they finish.

## Graphics

If the picture is not smooth, open **Graphics** (start menu, or pause menu above Main menu) and press **Test this
computer and choose for me**. It draws the present view over and over at each preset for a few seconds, says how many
frames a second each gives, and picks the best-looking one that holds 60 (or 30). The menu stands at the right edge, so
every change shows in the picture at once. The settings are kept in the browser, so a laptop and a desktop each have
their own.

| Setting | Low | Medium | High (default) | Ultra | What it costs |
| --- | --- | --- | --- | --- | --- |
| Sharpness: points drawn per screen point, along a line | 60% | 80% | 100% | 140% | Most. The work goes with the square: 70% is half of 100% |
| Airway wall | Plain | Simple | Full | Full | Much. Simple leaves out vessels, creases, the threads and beads of the film and the finest lines on running fluid; Plain also has no relief |
| Edge smoothing | Some | Best | Best | Best | A little to a fair amount on a laptop |
| Glare round bright highlights | Off | On | On | On | A little |

Not part of a preset: drops, mucus, blood and fog on the lens (on or off), a frame limit (60 or 30 a second, for a cooler laptop or
a steadier picture), and the frame rate in the corner of the picture. If a run stays under 40 frames a second for ten
seconds, a note points here, once. None of this touches the physics, the scoring or a replay.

How the picture is drawn (0.9.3): the wide-angle image is projected as such at each corner of the airway surface, so
every point worked out is a point seen. Before, a flat image twice the size was drawn and bent afterwards. The wall's
patterns read their random numbers from a small table instead of computing them, and nothing in the drawing code makes
Windows work out both halves of a choice for every point.

## How much the scope bends, and how it is modelled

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

## Debug panel (backtick)

While the panel is open along the left edge, the outside view moves to its right so it stays in sight. Live values,
the scope's rigid tip and bending-section length (both estimates, adjustable here for tuning), the
controller (gyro on or off, lever hold, rumble, and a 1 s capture of raw DualSense reports for the tests), Feel
(mouse wheel smoothing, view smoothing, gyro gain and dead zone; saved with the controls), Physics (shaft and
bending-section stiffness, torsion, wall stiffness and its firm stage, friction and stick distance, mucus drag,
damping, hard limits and the push at which the hand slips: live, kept between visits, recorded in the replay
header, and marked when changed part-way through a run), view options (wireframe, what sticks to the lens on or off, and
buttons that put each kind there), anatomy variants, and replays: download
the last run, watch a replay file, or re-run one headlessly and compare the result.

**Hover any label or slider** for what it is in plain words and which way to move it for what you are feeling
(for example, a release that snaps faster than you can follow: raise the spring-back damping). Each physics tooltip ends with
the value this version ships with, so you can always get back.

View smoothing low-passes the camera direction only (default 25 ms). The tip, the scoring and the replays always
use the real tip.

## Anatomy

The upper airway (mouth start only) is a separate, low-detail model built from published adult sizes
(`data/anatomy/upper-airway.v0.1.json`, sources in NOTICE.md): 120 mm from the incisors to the cords (PubMed
18713918), oral and pharyngeal widths from awake MRI and CT (Kuna 2008, Daniel 2007), epiglottis and piriform fossa
sizes (Ozeren Keskek 2024, Vadgaonkar 2024), the vocal folds and subglottis (El-Anwar 2025, Alqaryan 2024) and the
glottic gap during quiet breathing (Brancatisano 1983). It is drawn from analytic shapes (smooth tubes, an epiglottis
plate, two cord wedges), not from a scan or a mesh, and joins the trachea below the cricoid. Values no source gives
(the bend over the tongue, the valleculae, the interarytenoid notch) are marked as estimates in the file. Without the
mouth start the airway begins at the top of the trachea as before.

The airway comes from a sourced table, `data/anatomy/airway-tree.v0.3.json`: trachea to the first subsegmental
division, commonest pattern in each lobe. Every value in it is published or follows a published rule. Segment and
lingular diameters are published CT values (Sheel 2009: 50 adults, mean lumen area at mid-branch, men and women
pooled), from about 4.3 mm (RB4, LB4, LB5) to 6.1 mm (RB6, LB6), with a 6.5 mm lingular bronchus. Subsegments are
0.75 times their segment (Diaz 2015).

Directions (since 0.3): the trachea, lobar bronchi, trunks and segments point the way they do on average in six
healthy men aged 20 to 31, from the airway data published with Montesantos 2016 (supine HRCT, measured airways
only; the tool that reads it is in the project's `tools` folder). People differ by 4 to 20 degrees (RMS) from that
mean, depending on the branch. The main bronchi keep their published angles from 2107 adults (Mi 2015), tilted
front to back as in the same six. Segment lengths, and the calibre of trunks no larger study gives, come from the
same data where at least three of the six end the branch at a measured division. Subsegments turn about 40 degrees
toward the direction in their name (RB1a apical goes up, RB2a posterior goes back), since no source gives them
branch by branch. With this airway the autopilot enters all 18 segments, LB9 and LB10 included.

Deeper airways (since 0.4): past the table's last division the sim grows two more generations by a model rule
(`src/anatomy/deep.js`), so the ultrathin scope has somewhere to go: 74 sub-subsegmental bronchi (RB1ai, RB1aii)
and 148 below them (RB1aiα, RB1aiβ). Each division gives a larger and a smaller daughter, 0.84 and 0.74 of the
parent's calibre (mean 0.79, Weibel's per-generation ratio), each 3 diameters long, turning 25 and 40 degrees, with
the branching plane turned about 90 degrees from the one before and placed where it has the most room; in the
reference airway no new branch comes within 4 mm of another. In the static check the ultrathin reaches all 74 sub-subsegmental mouths and
122 of the 148 below them, the standard scope 4 and none, which matches the clinical finding that a 3.0 mm
ultrathin scope reaches about one generation further than a 4.0 mm thin scope (median fifth against fourth
generation, Oki 2015). These airways are a model, not measured anatomy; building the mesh takes about twice as long
(roughly 4 s here instead of 2).

The start screen's **Anatomy** choice is either the commonest pattern in every lobe, or a random airway drawn from
published variant frequencies: one pattern from each group (right upper lobe, right and left basal, left upper
division, lingula and so on) at its published rate, and the rarer features (subsuperior bronchus, two RB6 stems,
absent RB7, tracheal bronchus, accessory cardiac bronchus) at theirs. Each start from the menu draws a new airway;
New run after a run keeps it. The summary names any variant you had, and `?anatomy=random&seed=abc123` in the
address repeats a draw. Where a variant splits or replaces a segment bronchus (two RB6 stems, a defective RB1,
separate LB7 and LB8), entering any bronchus of that segment counts for it, so every airway still has 18 segments.

### Private airway file

The third Anatomy choice, **Private airway file**, builds the airway from a preset file on your own computer, such
as one measured from a CT you are allowed to use. Choose it, press **Load file** and pick the `.json` file. The
browser reads it on this computer: nothing is uploaded, and the page makes no outside requests. It is then kept in
this browser only, so it comes back next time; **Forget it** removes it. The summary names the file by a short
fingerprint, and a replay made on it records only that fingerprint, so it plays back only where the same file is
loaded. Keep such files out of this folder (for example in a `private` folder beside it, which the sync tool never
moves), because this folder may be published.

The file uses the table's schema (`bronch-sim.airway-tree/1`): branches with `id`, `parent`, `length_mm`,
`diameter_mm`, `direction_lps` and, where measured, `start_mm` (LPS millimetres, main carina at the origin). With
start points, each branch runs from its parent's division to its own (the mean start of its daughters), so the
carinae sit where they were measured. Names and levels come from the public table where the ids match.

## Replays

Every finished run is kept in the browser (the last 50), and can be downloaded as a `.bsrp` file: one 8-byte
control frame per 120 Hz tick, run-length encoded, with the mode, scope, variants, seed and versions in a JSON
header (and, for a private airway file, its fingerprint only). A training run's header also keeps the aids it showed.
The control frame keeps the low eight button bits only; the aid buttons above them never reach the physics.
The physics uses only correctly rounded arithmetic (`src/dmath.js`), so a replay re-runs to the identical state
in any browser and in Node.

## Folder layout

- `index.html`, `style.css`: the page (strict content security policy, no third-party requests)
- `src/anatomy`: airway tree from the sourced table, signed distance field, surface mesh
- `src/scope/rod.js`: the scope as an XPBD Cosserat rod with wall contact, solved directly (the whole chain at
  once, block tridiagonal) so the shaft has the stiffness that is set. Wall contact, friction and mucus drag are
  all inside that solve, which is what stops the shaft zigzagging and the tip flicking across a carina. rod.js
  keeps the set-up, stepping and readouts; `rod-solve.js` (the direct solve), `rod-constraints.js` (single
  constraint projections) and `rod-contact.js` (clearance, contact, friction anchors, hard limit) hold the rest as
  methods mixed into `ScopeRod.prototype`; `rod-units.js` has the force unit
- `serve.py`, `start-windows.bat`: the local server and the double-click launcher
- `src/input`: keyboard and mouse, touch, DualSense over WebHID, Gamepad API, the control composer and the saved
  control settings
- `src/ui`: the Controls and Graphics dialogs, controller navigation of the menus, learning points
- `src/render`: endoscope view, outside view, HUD and overlays, the graphics settings and speed test (`graphics.js`),
  and the results map (`results-map.js`, a 2D drawing of the tree with the tip's path, shown when a run finishes)
- `src/drills`: the segment-reach drill, scoring and the static reach check
- `src/debug`: debug panel and replay format
- `data`: anatomy table, scope presets and scoring thresholds, each value with its basis (published, model or estimate)
- `vendor`: three.js r187, unmodified
- `tests`: headless tests

`data/anatomy/airway-tree.v0.3.json` is generated by the project's table builder. Change the builder, not this file.

## Tests

Node.js 22 or later (on Windows: `winget install OpenJS.NodeJS.LTS`). From this folder:

```
node --test "tests/*.test.mjs"
```

The full run takes a few minutes (most of it the containment test). The files cover:

1. Data: the anatomy table, scope presets and scoring thresholds are complete, sourced and plausible.
2. Geometry: the tree is connected, centrelines and segment mouths sit in the lumen, and the mesh is closed and consistently wound.
3. Variants: every variant builds a connected airway in which all 18 segments can be entered (through the bronchi that supply a segment when a variant splits its bronchus), and the scorer counts a segment through any of them.
4. Reach: the standard scope can reach all 18 segments, the ultrathin passes freely, and the real rod enters RB1, LB1+2 and RB6 with fixed control scripts.
5. Containment: ten simulated minutes of random driving per scope never push the scope through the wall. Set `BRONCHSIM_CONTAINMENT_MIN=1` for a quick run.
6. Determinism: identical inputs give identical states, replays re-run exactly, and fixed runs match the golden hashes.
7. Input: DualSense parsing, calibration, firmware and rumble reports, the gravity-referenced gyro roll (sign learning, off-axis moves, bias, held angle), both clutch modes, reassigned buttons, the D-pad lever, lever inversion, saved settings, the smoothed wheel, the composer, keyboard, gamepad, touch and the replay format.
8. Privacy: no email addresses, images, scans, private CT-derived files, local paths or third-party requests, no value in the public table from a private CT, and three.js unmodified.
9. Random anatomy: the seeded draw repeats exactly, matches the published frequencies over 20,000 draws, and every drawn airway builds with all 18 segments.
10. Private airway file: a preset is checked and built with its carinae at the measured division points, bad files are refused with a reason, and a replay names the file by fingerprint only. With a private airway file beside this folder (`../private/`), it must build with all 18 segments; nothing from it is printed.
11. Deep airways and stiffness: the model generations follow their rule, keep clear of every other airway and keep their segment; the ultrathin reaches most of their mouths and the standard scope few; each preset's stiffness scales with its diameter; a scripted run records its deepest airway.
12. Training mode: a training run never finishes by itself but notes when the drill was complete, practice still finishes, the tip trace is thinned evenly and re-runs exactly, the mode and the aids shown travel with the summary and the replay, the segment status for the results is right, the outside view letters name the right sides, and the new aid keys and controller actions work without changing recorded frames.
13. Controls round: the rumble curve, saved curve and grip settings, the upright grip (rolls with the controller upright, same direction as the wheel grip, learns its offset so the drift stops, no jump when the grip changes), and the DualSense connection (opened by itself on plug-in, other devices ignored, unplug handled, stale after 2 s without reports with one reopen and a single report listener).
14. Reach round: with the tip flexed in the left upper lobe's upper division, 120 degrees of handle roll turns the view at least 60 degrees (3 at the old twist stiffness), Esc before the first move pauses and resumes to ready without starting the clock, and the push-resistance rumble (none well below the slip force, half strength at it, pulsing while the hand slips, on in older saves).
15. Name as you go and the rumble: the opening on the view axis is the one named, with its sisters at the same carina as the choices; nothing is aimed at from too far or when looking away; a perfect set of answers passes all seven steps, while a wrong first answer, a turned handle at the main carina or a main bronchus not entered fails its step; variant airways score without gaps; an answer before the first move starts the run, answers re-run at their ticks with the same checklist and state; the reach drill takes no answers; the rumble gate fades in 0.15 s with still hands and opens for advancing, turning, or a lever that presses harder; older control settings get Only while moving and a free Square button gets Name; in every variant airway each segment opening has a mark and every card where the airway divides offers at least two choices.
16. Target drill and standard order: the order rule, a target reached and replayed, wrong turns only from 3 mm (with the depth), backing out of the target just reached is not one, and the order flag in the results.
17. Lost-scope start: every start airway exists and is named, the scope is placed with nothing recorded or scored, and a replay re-places it exactly.
18. Controller menus: the menu state carries the right stick, the selection wraps, a held direction repeats after a delay, the right stick's scroll rate, and named openings go last.
19. Segment stats: a finished target run adds tries, reaches, best and last time per segment under the key Bubblesheet reads; runs that never started or are not target drills change nothing, and junk reads as empty.
20. Learning points: every airway down to the segments has its points, and a subsegment or deeper airway shows its segment's points with the letters explained.
21. Upper airway and mouth start: 120 mm from the incisors to the cords, all of it open and joined to the trachea; the glottis is a gap widest at the back and the pockets are blind; regions come in order; without it the tree is unchanged; a steady drive passes steps 1 to 3 with every scope, pushing straight on goes down the oesophageal inlet (a wrong turn), and a replay re-runs to the same state.
22. Lens drops and the wipe: drops only once the lens lifts off the wall, more and larger where the wall is wetter; left alone they stay for at least 30 s; sliding gently over the wall takes them off and the lens comes away clean; lying still or lifting straight off does not; pressed flat it blanches the wall, does not wipe and smears; at most 12 drops, and the same seed leaves the same ones.
23. Outside view: the drawn shaft ends at the tip marker, whatever the number of nodes in the scope.
24. Wall look: no triangle of the drawn mesh is stretched between two branches, the thin edge of a carina is drawn on the edge and faces the parent, and its web runs on up the parent's wall and is gone in mid-trachea.
25. Graphics: High by default, settings kept and junk ignored, the frame limit on 60 and 120 Hz screens, the speed test's timing and its choice, the menu's buttons where they belong, no gradient taken inside a branch of the wall shader, and the noise table the same every time.
26. Lens care: what a flush, suction, a wipe and the gauze each clear, by kind; the airway shutting and opening on the clip's timing; marks and blood when suction is held on the wall and none for short bursts; the same scope state with and without saline and suction, and the same lens in a replay; older replay files and settings; the legend for keys and controller.
27. Fluid: nothing is lost or made as it runs; two places exactly level with each other stay finite; settings changed during a run are repeated by its replay; saline from the trachea ends in the segments that point backward; a flush floods a segment and backs up out of it; a wedged tip keeps it in; suction works only with the channel in the fluid; how much is returned, wedged and not, and that it differs between runs; more put in leaves more to suck out; a mix keeps its shares.
28. Moving fluid: a surface never rocks from tick to tick, even in a flood; the trachea drains, and what lies still is not drawn as running; a film down a steep airway does not reach a lens in the middle of it; bubbles stay inside the airways, repeat with the seed and change nothing else; the picture of the fluid is finite and within its room; the wall shows the same fluid on both sides of every seam; the movement is fast while the fluid is stirred, slower as it drains, slow once still and stopped in a pause; a full steep airway holds it no higher than its own opening; suction brings large bubbles; no shader of the airway can put out a point that is not a number.
29. The window: nothing covers the picture at any window size, with any of the aids; on a laptop the aids do not make it smaller; folds and the legend are kept as they were left.
30. Mucus: thick mucus stays where it sticks unless it is thin enough or steep enough to creep; a plug holds fluid up; nothing is lost or made; the more mucus in the fluid, the slower it runs, and saline alone runs exactly as before; a flush with suction clears about half of a small plug; suction draws it only where it touches it; the channel blocks without saline and clears with a flush; secretions repeat with the seed and in a replay; it is drawn inside the airway.
31. Cloudy fluid and debris: more mucus makes the fluid cloudier and saline clears it, without steps; the sight through mucoid fluid is 2 to 3 cm; stirring mixes neighbouring fluid and loses nothing; the runny secretions fill segments deep enough to cover the lens and stay there; debris stays in the fluid, whirls when it is flushed or suctioned, calms down, stands still in a pause, is absent from clean saline and changes nothing in the run.
32. Cloudiness as the run goes: the lung takes up saline and no mucus, so what is left gets cloudier and mucus is never made or lost; suction by itself leaves the fluid as cloudy as it was and saline clears it; what comes up from beyond the tip clouds what is in front of the lens; a flush on a heap of thick mucus shortens the view to a few cm, and more saline clears it again.
33. Volumes and drawing up: the airways hold what they do in life; none is filled far beyond that, however fast saline goes in; the first saline in a segment mostly stays there, segment by segment; the small airways take up saline slowly and no mucus; what comes up out of them is seen all the while it comes, sinks back when suction stops and is gone when they are empty; plenty seethes with bubbles, and the last of it comes as a few specks and leaves a film on the wall; what is returned counts saline, mucus and blood alike; and the look of it changes nothing in the fluid.
34. Blood: it runs a little slower than saline and none is lost to the lung; it clots where it stands still, not where it is stirred or diluted; clot holds harder than mucus, washes more slowly and gives its blood back; suction counts it and clot blocks the channel; the lens is hidden in blood and reddened in stained fluid; a bleeding segment slows by itself and stops sooner with the scope wedged in it; a replay repeats all of it.
35. Upper airway landmarks: every mark lies on the wall it names, on the right side; each can be aimed at from the way in; the card offers its neighbours; the results count the first answer and leave the checklist as it was; none from the trachea.

Test 8 also checks every file against a private list of words and phrases that must never be published. The list
holds only salted hashes and lives outside this folder, in `../private/privacy-hashes.json`; without it that check
is skipped. Run the tests from the private copy before publishing, and add entries with
`node tests/tools/privacy-list.mjs add "word or phrase"`.

Fixtures that change on purpose when the physics changes: `node tests/tools/find-reach-scripts.mjs` (reach scripts)
and `node tests/tools/make-golden.mjs` (golden hashes). DualSense captures from the debug panel go in
`tests/fixtures/dualsense/`.

To watch the autopilot try a segment, record its attempt as a replay and open it with Watch a replay file in the
debug panel: `node tests/tools/autopilot-replay.mjs LB9 autopilot-LB9.bsrp` (options `--seconds`, `--preset`,
`--variants`). It prints where the tip was every 5 s and checks that the file plays back exactly.

## Known limits of this version

- Each scope's stiffness (shaft, bending section, twist) and weight are scaled from the standard scope's by its
  diameter (stiffness with the cube, as for a thin-walled tube whose layers are about as thick in every scope), so
  the ultrathin is about a fifth as stiff and the therapeutic nearly twice. No published bronchoscope stiffness
  was found, so these are estimates to judge by feel. The ultrathin now bows more in the trachea and the main
  bronchi when its tip meets resistance (a tracheal tube is used in practice partly to reduce this, Oki and Saka
  2020), and the autopilot, tuned on the standard scope, reaches fewer deep targets with it.
- RB4, LB4 and LB5 (about 4.3 mm) are a little narrower than the standard 4.8 mm scope, so entering them is a light
  wedge; the autopilot gets in at about 4.3 N at most at the tip. The 6.2 mm therapeutic scope cannot pass eight of
  the 18 segments.
- The autopilot still rolls the handle a long way (up to its limit of 229 degrees) rather than flexing down as a
  bronchoscopist would. On the 0.2 airway that stopped it in the left basal trunk; on the 0.3 airway it enters all
  18, and since the twist stiffness change in 0.5.3 it enters LB9 and LB10 with its default settings and both LB1+2
  subsegments as well. A preference for flexing down was tried in 0.4 and left out: the largest rolls were no smaller
  overall and LB1+2 took four times as long. On the way into the left upper lobe the shaft presses the left main
  bronchus wall at up to about 11 N while the tip stays under 8 N.
- The airway walls are firm and stay where they are. In a patient the bronchi give and the lobes move with the scope,
  so a fully flexed tip in a narrow upper-lobe bronchus turns and slides more easily than it does here.
- Breaking free from a full wedge in an airway no wider than the scope still moves the tip 2 to 3 mm quickly, and
  the force read-out spikes while it is wedged. Driving in an airway the scope fits in is smooth.
- Because the walls do not give, the tip force jumps to about 2 N as soon as the lever bends the tip into one, so a
  gentle wipe of the lens still counts as wall contact, and as tip force, in the results.
- Fluid is worked out slice by slice, not drop by drop: it has a level in each slice and a speed between slices. The
  threads, waves and bubbles are drawn from those, and there is no splashing yet. The scope takes up no room in it apart
  from partly closing the airway at its tip. How fast it runs, how fast the small airways take it up and how fast suction
  returns it are estimates. The speed was chosen by eye: plain water on a smooth slope would run faster.
- Thick mucus and clot are not pushed along or dented by the scope, do not stretch across the airway in strands, and cannot be
  drawn out whole on the end of the scope. There is no cough to bring it up yet.
- The time suction can be held on the wall before it marks (1.5 s) or bleeds (3 s), the push of the saline, how fast it
  runs off by itself and how long a cold lens stays fogged are estimates; the debug panel lists them. The wall that folds
  over the lens is drawn only: the scope does not feel it, and suction does not hold the tip.
- The drawn back wall of the trachea and main bronchi is smoothed by up to about 1 mm near the ends of a branch; the
  wall the scope feels is unchanged.
- The graphics presets were set by the work they ask for and checked by eye, not timed on many computers: the speed test
  in Graphics is the measure that counts. It times the view on screen, and a close look into a wet junction can take a
  little longer than the open trachea.
- The upper airway (mouth start) is a fixed, low-detail model: the tongue, jaw and epiglottis do not move, the cords
  stay open, and the walls are as firm as the bronchi. Incisors to carina is 239 mm here (120 mm to the cords plus
  this table's trachea and subglottis), shorter than the 251 mm (women) and 271 mm (men) measured with a
  bronchoscope by Pak 2010, because the table's trachea is on the short side.
- Bluetooth DualSense is not supported yet; use a USB cable.
- Rigid tip, bending-section length, every stiffness, and the contact and excess-force thresholds are estimates
  waiting to be tuned by feel. Nothing in the physics has a published bronchoscope source; the twist-to-bending
  stiffness ratio is taken (conservatively) from a colonoscope measurement.

## Licence and credits

Carinav is for non-commercial use. The code is under the PolyForm Noncommercial License 1.0.0 (`LICENSE`); the data
in `data/` and this documentation are under CC BY-NC 4.0 (`LICENSE-DATA.md`); three.js in `vendor/` keeps its MIT
licence. Airway data adapted from Montesantos et al. 2016 (PLoS ONE, CC BY 4.0) stays under CC BY 4.0 for the
original authors' material. Every published source, and what was taken from it, is listed in `NOTICE.md`. This is an
education prototype, not a medical device or a validated assessment.

