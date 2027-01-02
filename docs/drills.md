# The drills

Choose the drill on the start screen (remembered; `?drill=name` in the address picks the naming drill).

## Segment reach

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

## Name as you go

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
the base of the tongue, the epiglottis, and on each side the vallecula, aryepiglottic fold, arytenoid, piriform fossa, false cord
(since 0.15.0) and vocal cord, with the oesophageal inlet and the anterior commissure. They are surfaces, so the mark is a ring laid on
the mucosa with no arrow; the valleculae, the fossae and the inlet are spaces, with a ring across them. The card offers the landmarks
that lie together. The results list them on their own, and they do not change the checklist. The Labels aid (L)
shows the same names in the other drills. The model has no uvula or tonsils, so there is no mark for those.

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

## Target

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

## Lavage (BAL) (0.30.0, 27/12/2026)

One bronchoalveolar lavage in one of three made-up cases, chosen on the start screen: diffuse interstitial lung disease (middle lobe or
lingula, 100 to 200 mL), diffuse alveolar haemorrhage (the same place and volume, at least three pots to compare), and infiltrates in an
immunocompromised host (the segment that is worst on CT, drawn afresh for each run among the lateral and posterior basal ones, 60 to
100 mL). The start screen tells the story. During the run the panel gives the plan in practice, and only what the CT shows in training; in
practice the notes beside the view also say what comes next. The run ends with Esc, then Finish. `?drill=lavage&case=ild`, `dah` or
`host` in the address opens a case.

Seven steps are scored (`src/drills/bal.js`, where each limit has its basis). A step needs every item, and there is no overall score:

1. **The right segment, wedged**: nine tenths of the saline goes into the planned segment, with the scope wedged.
2. **A clean channel on the way**: no more than 0.3 mL of secretions drawn up from anywhere else before the first aliquot (an estimate:
   guidance says to avoid it, not how much), and no more than a tenth of the lavage's volume left behind by earlier flushes.
3. **The wedge held, with the lumen in view**: no more than 1 mL drawn up with the wedge lost, and 2 mm or more free ahead of the lens for
   70% of the time that saline goes in or suction is on (estimates).
4. **Aliquots and volume**: each 20 mL or more, the total in the range for the case, and three pots for alveolar haemorrhage.
5. **Gentle suction**: 50 to 80 mmHg on average with the scope wedged, and never over 100.
6. **Enough back**: 30% or more. Where earlier saline, blood or secretions came up with it the return cannot be told, and it is not scored.
   Going on after less than 5% of an aliquot came back counts against it (not after the first, most of which may stay on the walls). The
   immunocompromised case also needs about 20 mL to share between its tests.
7. **Watching the patient**: oxygen on within 30 s of the saturation going under 90%, and the run not ended for it.

Then come the pots, what they should look like in such a case, learning points with their sources, and where the scope went.

**What the lungs hold** (`src/scope/alveoli.js`, `src/drills/bal-cases.js`; all estimates set by eye). Thin pools and thick patches lie in the
trachea and the main bronchi, there to be left alone. Saline that reaches the small airways takes up what lies there: in interstitial
disease a little mucus at first, so the first pot is hazy and the next ones clear and froth; in alveolar haemorrhage more blood with each
aliquot, about 3% of the first pot and 15 to 20% of the third or fourth; in the immunocompromised case cloudy exudate from the worst segment, and next to none from
the others. These lungs start 1 to 4% lower on the oxygen monitor. How much of a lavage comes back differs from one patient to the next in
the sim, as published; in this drill it is never under the average, so that technique decides and not luck.

## Bleeding after a biopsy (0.32.0, 27/12/2026)

One case, `src/drills/bleed-case.js`: biopsies are planned from a basal segment (RB8, RB9, RB10, LB9 or LB10, another one in each run), which the
panel names. Once the tip has stayed in it for 3 s the biopsies are taken and it bleeds briskly. The run ends with Esc, then Finish, or when the
saturation ends it. `?drill=bleed` opens it. In practice the notes beside the view say what comes next and when it has stopped; training says
only what the team would, that the biopsies were taken.

- **Stay in and wedge.** Once the first 5 mL has filled the segment, a wedged scope holds back 85% of it, and in 3 minutes the clot seals the place. Let go
  before that, with no drug working, and the clot is gone again within half a minute. Suction held on in the segment halves the speed of the sealing.
- **Down the channel** (the Instill Solution menu, F or R2, has other lines in this drill, each with a dose set by Left and Right or the slider): cold saline 1 to 20 mL, as often as needed; tranexamic acid 100 to 1000 mg and
  adrenaline 20 to 200 mcg of 1:10,000, three doses of each at the most. Cold saline slows it at once, for about a minute; adrenaline within half a minute, for some six
  minutes, and the heart goes faster; tranexamic acid mainly helps the clot. All of a dose gets there with the scope wedged in that segment, 60% with it loose
  in it, little from further up and none from anywhere else. Suction within half a minute draws it off again.
- **Once it has stopped**, the clot has to be left alone: 3 s of suction in that segment pulls it off and it bleeds again at about half the rate. What has run into the other
  airways is there to be cleared.
- **The saturation**: in this drill all the fluid below the cords counts, wherever it lies, so blood sucked back lessens the fall. Nothing done at all ends the run after about 4 minutes.

- **A bleed that will not settle** (0.33.0, 30/12/2026; four modes since 0.34.0, 31/12/2026). Some seeds are drawn as stubborn ones: the clot never sets fully, so the
  wedge and the drugs slow the bleeding to a seep and hold it there, but nothing seals it, however long it is held and however much is given. Let the wedge go and it
  runs several times faster at once. Nothing on screen says which seed it is; what gives it away is that it does not stop. After two and a half minutes of wedge with
  three doses given, practice mode says so and names tamponade as the next step. The results say it slowed but never settled.
- **Four bleeding modes** (0.34.0), the Bleeding line on the start screen for this drill, or `&bleed=easy|average|higher|always` in the address (an address wins over the
  kept choice, an unknown name is Easy): Easy has no stubborn seed, as before; Average about 1 in 6; Higher risk about half; Always every seed. One value is drawn for each
  seed from a generator of its own and compared with the share, so a seed that never settles in Average never settles in Higher risk or in Always, and the segment and the
  rate are the same in every mode. Average is the default from 0.38.0 (the balloon is built); until then it was Easy, and a choice kept in this browser before stays as it was. The choice is kept in this browser like Mode. 0.33.0's `&bleed=usual` and
  `&bleed=stubborn` read as Easy and Higher risk, and a replay carries its own `bleedMode` (its 0.33.0 names too) and plays back the same.
- **Controls of the bleeding run** (0.35.0). The lit line of the Instill Solution menu carries the cap of the control that gives it (the key or button set for Instill
  Solution, as the bottom legend draws it, none on touch). A click or tap on a line that is not lit only lights it; a second click or tap, on the lit line, gives the dose.
  The number keys, the arrows and the D-pad still only move the light, and the control that opened the menu gives. Finish (from the pause menu, or Finish and save it when leaving)
  asks "The scenario has not finished. The bleeding is still going. Finish now?" while the bleeding has started and has not stopped (Keep going resumes, and so does Esc); there is no
  card before the biopsies, once it has stopped, or when the team has ended the run. The results then say the run was finished early. The pulse is shown as a number beside the
  saturation (HR), from the same delayed reading and with the speed-up of adrenaline and the slowing of cold saline now.
- **Cues** (0.36.0, 31/12/2026). A run started from the page watches for three signs that the wedge has failed or that the patient is paying for it, and writes `cues` in its replay
  header (a run without it, such as every earlier replay, plays exactly as it did). In practice a note names a cue when it comes and the panel keeps it; training says nothing. The results
  list each cue with its time, counted from the biopsies. The first, **the blood comes straight back**, is judged on the blood the site delivers, not on the lens: after the wedge has been
  held 3 minutes (one wedge, a slip of up to 1 s counted as held) and eased, with suction on and then off, the site has to deliver 0.05 mL within 3 s with the tip on the way to it
  and the scope not wedged, and it must never have stopped. A look before 3 minutes is recorded as early and fires nothing. At the tuned rates a bleed held down by drugs does not flood the lens
  within 3 s (the blood runs on down the airway), so a test on the lens would never fire. **Blood outside the bleeding lobe** comes at 0.5 mL in the airways and the distal
  stores outside the lobe the site lies in (the trachea and main bronchi count, the other lung is told apart, and the results say whether 0.1 mL or more reached it). **The patient getting
  worse** comes at an SpO₂ 3 points or more under its start, or when a fit of coughing that blood set off begins (blood in the airways outside the lobe irritates the trachea's zone as
  saline does, so lignocaine there helps; with the cough reflex off only the saturation counts). The heart rate alone never fires it. In 0.36.0 a stubborn site also bled with the heartbeat, by
  half again at the top of the beat and 30% less between, the mean rate unchanged; runs of 0.36.1 (`bleedRev` 2, below) show the beat as a jet instead. Recorded for the scoring of the next parts: the first look (wedge eased, then suction on, how long it
  had been held, whether blood came back), the seconds of suction while wedged, and the most blood outside the lobe and in the other lung. There is no sign for suction that cannot clear
  the view in 60 s: suction draws 6 mL/s against under 1 mL/s of bleeding, so it could never fire, and the first sign covers a bleed that comes straight back.
- **Where the blood comes from** (0.36.1, 01/01/2027; replay header `bleedRev` 2, written with the cues; a run without it plays as 0.36.0 did). The biopsy is taken at one point of
  the wall, 5 to 14 mm ahead of the scope (two rings of rays tilted off its axis find it: the roof or the side of the bleeding segment, about 8 mm off, not far from the middle of the
  picture, chosen from the seed), and the blood seeps into the slice of the fluid that point lies in. In 0.36.0 it came from the end of the segment, 25 to 35 mm away, where nothing
  could be shown. The wound is drawn there, dark red on the wall, and with each heartbeat a jet leaves it (`render/spurt-view.js`): a stream near the wound that thins and breaks into
  drops as it falls, then a splash where it meets the wall (as drawn in 0.36.1; 0.37.1 and 0.37.2 redrew it, see the paragraphs on the look of the wound and the jet below: it is now a solid stream with no crown). The jet is as strong as the beat (only the first, larger thump makes one) and as the bleed is, so it is thin while the
  wedge holds the blood back, has nothing behind it when the bleeding has stopped (the wound then shows set), and is hidden once the fluid in the slice stands over the wound. Six
  paths per spot are worked out at the biopsy (`drills/bleed-spot.js`: 320 mm/s off the wall, falling under gravity until they meet the wall) and the beats take them in turn. It is
  drawing only: the blood that the site delivers does not depend on it. That blood is now steady, with no swing with the beat (the pool of a stubborn bleed no longer changes colour
  with each beat), and for a stubborn site the drugs together hold back at most 60% of the flow (`calmsAtMost`) and the site does not fade by itself, so doses stacked to the
  limit leave a bleed of about 0.1 mL/s when the wedge is eased (0.36.0: 0.01 mL/s, and it looked as if medicine alone had stopped it). While the wedge holds, the flow behind it is
  about 0.015 mL/s, as before. Ordinary bleeds are unchanged apart from where they come from.

- **The balloon** (0.38.0, 02/01/2027; replay header `balloon`: `true` in 0.38.0, `2` in 0.38.1, `3` from 0.38.2 (placed as described below from 0.38.3), which the page writes for every new bleeding run; a run without it, such as every earlier replay, has no balloon and plays as it did, and one with `true` keeps the behaviour of 0.38.0: a flat 0.3 of the suction and fluid that can still be instilled).
  One 4 Fr Fogarty catheter (1.33 mm; 9 mm across at 0.5 mL, its most) passed down the working channel, which has to be 2 mm or more: the standard (2.0 mm) and therapeutic (2.8 mm) scopes
  pass it, the ultrathin (1.2 mm) refuses it, and says why. It can be passed only once the bleeding has begun and while the scope is wedged (the site's wedge at 0.5 or more), and it
  then lies about 15 mm ahead of the lens along the airway. B, or Square on the controller (Name, which has nothing to name here; a button of its own can be set in Controls), or the Balloon button on touch
  opens a card built as the Instill Solution card is (`ui/balloon-menu.js`): Up and Down (or the number keys, 1 to 4) light Pass the balloon, Inflate, Deflate or Remove, Left and Right set the volume
  of Inflate (0.1 to 0.5 mL in steps of 0.1 mL, kept while the page is open), and only the control that opened the card gives the lit line; a click or tap on a line that is not lit only lights it.
  The scope holds still while the card is open, with the suction on. The acts are `balloon:pass`, `balloon:0.3` (the volume, 0 to 0.5), `balloon:0` and `balloon:out`.
  *What it does.* The balloon's diameter is 9 mm times the cube root of (mL / 0.5). Divided by the diameter of the airway the scope was wedged in when the balloon was passed (about 4.9 mm in the
  standard scope; the airway the balloon itself lies in is narrower, about 3.7 mm across), it gives a seal (from 1.0 to 1.3 times), a grip (0.9 to 1.1 times) and an overstretch (1.5 to 1.8 times); the plug is
  seal times grip. So 0.1 mL leaks (plug about 0.15), 0.2 and 0.3 mL seal, and 0.4 and 0.5 mL seal and are flagged as overstretched (0.74 and 1.0). The site reads the plug as it reads the
  wedge (the larger of the two), and a stubborn site, which the wedge and the drugs hold at 0.78 at most, is lifted toward 1 by the plug: a sealed balloon stops one about 30 s after it is
  inflated, where nothing else does. A stubborn site stopped by a balloon that lets go before 180 s of seal (`setsS`, an estimate, the plan's 3 minutes) opens again at once, and the results count it;
  from 180 s on, cumulatively, it stays stopped when the balloon is let down. In the fluid the balloon is a plug in the link into its slice (`AirwayFluid.plugAt`): what is behind it stays there, what
  is on the near side pools against it, and a balloon too small leaves a gap that seeps. *The channel with the catheter in* (`balloon: 2`, 0.38.1). The catheter fills the working channel, so nothing can be instilled or sprayed: the flush, cold saline, tranexamic acid, adrenaline and the lignocaine squirt are refused until the balloon is out (the Instill Solution control says why and does not open the menu, the legend dims the flush and the lignocaine, and the balloon line on the view and on the card says "nothing can be instilled"), and the catheter cannot be passed while fluid is still going in. The suction is cut to the ring of channel left round the catheter: 8% of the open flow in the standard scope (2.0 mm channel) and 29% in the therapeutic scope (2.8 mm), worked out from the two diameters (`annulusShare`, `channelLeft`; docs/sources.md, `eccentric`); in practice the line on the view gives the share. It applies to blood and mucus as well as saline, which already come up the channel more slowly. *Where it lies* (`balloon: 3`, 0.38.2 and 0.38.3). Up to 0.38.1 the catheter went 15 mm down the airway the lens points along, which put it 6 to 11 mm past the wound (the wound lay between the lens and the balloon, and blood reached the lens side of a "sealed" balloon). From 0.38.3 it goes along the airway from the cell the scope is wedged in, taking at a fork the branch that leads to the wound when the lens points within 60 degrees of it (`aimCos`), otherwise the branch it points at, and stops on the wound's own cell (level with it) or 15 mm along, whichever is nearer. So the wound lies in the balloon's cell or beyond it, and a sealed balloon holds its blood back in the fluid as well as in the site. It covers the wound (and stops the bleed) only then: a scope pointed into another branch puts the balloon where it does not cover it, and the line says "the bleeding site is not beyond it". The catheter is refused (reason `level`, with the words "draw the scope back a little, then pass the catheter again") when the wound is in the scope's own cell or behind it, or when the balloon would lie less than 4 mm from the lens (`minAheadMm`). A catheter that the scope pushes on past the wound is put in front of the lens again and does not cover it. Its centre is the middle of the airway (a cell centre), not a point on the wall. `readout()` gives `path` (the cell centres from the wedge to the balloon, the way the catheter runs) and `dir` (the unit vector along the airway at the balloon). The open-channel rates per scope are those of 0.22.1 (6, 10 and 2 mL/s for the standard, therapeutic and ultrathin scopes, docs/sources.md). The balloon
  also blocks the other segments that lie beyond it (the results name them); a balloon in a trunk blocks the healthy segments with the bleeding one. The scope can be drawn back about 8 cm
  (80 mm in a straight line) from the balloon, but no further: past that the catheter comes with it, emptied, and lies at the lens again (`dragged`); a lens that runs on 2 mm past
  it pushes it out of place the same way (`pushed`).
  *On screen*, from 0.38.4 the catheter and the balloon are drawn in the view itself (`render/balloon-view.js`, drawing only, no replay header field; the catheter leaves the channel at 3 o'clock and follows `readout().path`, the balloon lies on `readout().at` along `readout().dir`, fills and empties with `readout().ml`, and is coated in blood after it has been under it; walls and opaque blood hide it). The ring that was all there was before (teal sealed, amber leaking, red overstretched in practice; white in training) is now drawn only in practice and only while a wall hides the balloon, dashed,
  and a status line in the panel and on the card ("Balloon: 0.3 mL, sealed, also blocks RB9"). Training says what it is doing and the volume, and leaves whether it holds to the bleeding. The practice
  notes follow it (pass it, inflate it, keep it up for about 3 minutes then deflate and look, take it out), and the results have a Balloon row with each step and its time, and remarks on what it did.
  *Not built*: what blocking healthy segments costs the patient's saturation (nothing published was found; parts 4 and 5), how the balloon holds the view still (part 3), the wait and the look
  scored (part 5), and a Remove that has to bring the catheter back through the hub (a remove is one act). The seal, grip, overstretch and timing figures are estimates: `docs/sources.md`, BALLOON.

With an early wedge it is over in some 2 to 3 minutes. The results give when and for how long the scope was wedged, each treatment with the share of it that got there
and whether it stayed, the blood lost and sucked back, the saturation, and what helped and what did not. Nothing is scored yet. The doses are published ones
(`NOTICE.md`). How fast it bleeds (about 40 mL a minute, a fifth more or less from run to run), how long it takes to seal and how much each drug helps are
estimates (`src/scope/brisk-bleed.js`, each with its basis; what each one means and where it comes from: `docs/sources.md`). The patient stays on their back;
position and calling for help in this drill are still to come.

**Dosing (0.32.2, 27/12/2026; the flush 0.32.3, 28/12/2026).** Each drug line carries a dose, set on one slider under the list (Left and Right, the
D-pad, or dragging it) and kept as it was left for as long as the page is open. It opens at the bottom of its range: cold saline 1 to 20 mL in 1 mL
steps, tranexamic acid 100 to 1000 mg in 100 mg steps, adrenaline 20 to 200 mcg in 20 mcg steps. The flush has a slider of its own in every drill,
1 to 5 mL in 1 mL steps, opening at 2 mL, which is why holding the control no longer gives a longer flush. The volume that goes down the channel follows the dose: saline as it is,
tranexamic acid at 100 mg/mL made up to at least 2 mL, adrenaline as 1:10,000 (100 mcg/mL). Each works in full from the dose it is meant to be
given at and no better above it (cold saline 5 mL, tranexamic acid 100 mg, adrenaline 100 mcg), and less below it, in proportion. Adrenaline drives
the heart 11 beats a minute faster for each 100 mcg; cold saline slows it, 25 beats a minute for 50 mL in one dose, as far down as 35 (all
estimates). The results judge the doses against what is published, whatever the sim made of them: doses under 5 mL of cold saline, over 50 mL of it
in all, tranexamic acid over 100 mg, adrenaline over 600 mcg in all or 200 mcg at once, adrenaline before tranexamic acid, and adrenaline with no
cold saline first.

**Learning points (0.37.0, 02/01/2027; text only).** The results end with twelve points. The first is the doses, a line for each drug (cold saline, tranexamic acid, adrenaline), the 90 seconds
between doses (one trial of 50 patients that gave much larger doses, so it is named and not scored) and a line that a flush behind a dose carries it on, because the channel holds about 1.9 mL
(2.0 mm) or 3.7 mL (2.8 mm) over 600 mm and a dose is 1 to 2 mL; that line is worked out from the channel and the drill does not model it. The others say: hold the wedge with the suction off for at
least 3 minutes; then ease off and look, where suction for over a minute or a second wedge already makes it Nashville grade 2, and the wedge has failed if the blood comes straight back, leaves the lobe or
the patient gets worse; the order of treatment; the tube of 8.5 mm or larger (it said 8.0); intravenous tranexamic acid is weak; minimise sedatives in a patient who is not intubated; the blood lost cannot be
judged in life; and the Nashville grades as the paper words them (grade 1 is under a minute of suction or one wedge with the bleeding stopping by itself). What stands behind each claim, and what was read,
is in `docs/sources.md`. A point with lines in it shows its first line in bold. `sealsS` is now marked `literature`: the 3 minutes is the lowest published figure.

**Look of the wound and the jet (0.37.1, 02/01/2027; drawing only).** No physics, flow, scoring or replay header changed: a run plays as it did, and test 52c, 52d and the golden runs are as before. The wound is now part of the wall's own shader (`render/wound.js`, called from `airway-material.js`): a small torn site with a raw base and a bead of blood welling from one point, lit and curved like the wall, so that it lies under whatever fluid covers it and needs no depth bias. The blood that lands on the wall (one patch for each jet of the spot and one under the wound, `SPILLS`) spreads, runs down the wall and thins out in a few seconds. The jet (`render/spurt-view.js`) is solid, with true normals, and leaves the wound as fast as the pressure of the beat drives it: the front travels along the path of the jet, the tail lets go when the beat fades and keeps falling, the stream necks and parts into drops that start long and end round, and a crown rises where it lands. The paths are those of `bleed-spot.js`; what is uneven comes from a hash of the beat's number, not from the run's random numbers. Blood is now opaque in every scene, not only in this drill: `cloud.js` adds `HIDES`, `BARE` and `buried()`, and the wall, the fluid's surface and the exposure take what lies under blood out of the picture before its colour is worked out (98% of it by 0.2 mm of undiluted blood), so a deep pool and a view from inside blood no longer show the wall or the wound through them, and a thin stain is as before. A pool that is already there when a run starts is drawn as it lies, without the lag. Test 52f holds the numbers.

**The jet, a second pass (0.37.2, 02/01/2027; drawing only).** From a look at 0.37.1, again drawn by another AI model and reviewed here. The stream is thicker (about 0.44 mm across, `JET_MM` 0.22 mm being its radius, at the flow of a steady stubborn site, a little more or less as the site's flow is) and stays whole for most of its length, parting into drops only near its end, each joined to the one behind it by a thin thread (blood is thick enough not to let go at once). It no longer throws up a crown where it lands: a stream this slow and thin (Weber number about 1) runs into what it meets, so the blood there is a patch that spreads and runs down the wall, which follows the place the stream comes down as the beat moves it. The front is the furthest point any of the beat has reached (the first of a beat leaves slowly and what follows can pass it). The stream is a deeper, slightly bluer red with less light on it, and blood in the air and in films is lit by falling off with distance and out of the beam as the wall is (`lamped()` in `cloud.js`), held back only close by, while a pool keeps `evened()`. The trails of blood that run down the wall from the wound are a little thicker (the wound itself is as it was). No physics, flow, scoring or replay header changed.

**Blood on the lens (0.37.3, 02/01/2027; drawing only).** From a look at 0.37.2, again drawn by another AI model and reviewed here. A lens that goes under blood, or that a jet strikes, now gets a thin red film over the whole of the picture in place of the pale drops that water leaves: what is paler than the blood is brought down to its red, what is darker stays as it was, and the picture is blurred a little. It comes at once, a little of it shows while the lens is only close to blood or to a jet (at most 0.4 of the full film, gone again as the lens draws back), and it stays until the lens is slid over a wall (a third is left after 2 mm on a clean wall in 0.37.3 and after 8 mm from 0.37.4, most of it stays on a wall that is bloody itself), held in clear moving fluid (a third is left after 0.5 s), or wiped on the gauze outside the patient. Blood that has set holds on longest. A drop of water that lands on blood is drawn as a drop of blood. The film is drawn only: it reads the lens care and the jet and writes to neither, so the lens's own measure of blood, the time counted as a dirty lens and the replay are as they were. Two side effects of the same pass: the noise in the shader of the lens picture (`n2` and `h2i` in the post pass of `endoscope-view.js`) is now worked out in whole numbers, which removed hard vertical edges that a blood-filled view could show, and a view filled with blood is a redder orange than it was. The picture and the lens's measure did not agree in two places; 0.37.4 closed one (the speed of a wipe) and one is left (`docs/limits.md`).

**A slower wipe for the film on the lens (0.37.4, 02/01/2027; drawing only).** The film of blood on the lens (0.37.3) came off after a slide of 2 mm over a clean wall, while the lens's own measure of blood (`LensCare.blood`, which the side panel and the time counted as a dirty lens use) takes about 8 mm, and the lens notes say a wipe only spreads blood. The picture now takes the same 8 mm (`WIPES_MM` 8: a third of the film is left after 8 mm on a clean wall, most of it on a wall that is bloody itself), so it agrees with the panel and a flush with brief suction stays the better way to clear blood. No physics, flow, scoring or replay header changed.

## Lost-scope start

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

## Mouth start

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

The cords open and close with each breath, and touching them can set off a cough: see [patient.md](patient.md). There is no gag yet, and
no secretions in the throat.

The upper airway has its own look (0.9.1), tuned by eye against published laryngoscopy and bronchoscopy photos
(nothing taken from them; every texture is computed in the shader): cream-pink mucosa, pinker in the pharynx and
creamier in the larynx, with blotchy redness and fine branching capillaries, ivory cords with a smooth, pearly
highlight, a smooth salmon pink epiglottis with yellow patches and fine vessels, and a wet film whose beads and ripples break the light into small sharp glints, with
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

## Learning points

An aid (I, or the Learning points button), on by default in practice, hidden in training like the others and
counted when used. On the dark background beside the picture stand two or three lines on the airway the tip is in: how to
recognise it, what branches next and how to get there, and common variants with their rates from the anatomy
table. In a subsegment or deeper it explains the a, b and c letters (the Japanese system: each letter names the
part of the segment supplied) and repeats the segment's line. The text is our own wording, in
`data/learning-points.json`, with its sources listed there and in NOTICE.md. It gives names away, so name as you
go asks for it to be hidden, like the labels.

From the mouth to just below the cords (rewritten in 0.16.0) the lines are written for a general or respiratory physician: how to steer through, where
and how to give lignocaine, what to look for, and when to refer to ENT or call for help. They follow the Australian care pathway for head and neck cancer and state
referral criteria where there are any. They are for teaching and do not replace local policy. From a laryngospasm until a minute after it, and while a
relaxed throat has fallen back, what to do about that takes their place. With the scope right out of the patient, and in practice during a spasm, the card
with what can be done for the patient stands there instead ([patient.md](patient.md)).

## The window

The scope's picture comes first: it fills the height of the window, and nothing stands on it. What is needed at every
moment stays in view on the panel: the time, where the tip is, and the lever, roll and insertion. Segments, training
aids, procedure data (contacts, red-out, forces, saline, suction) and controls fold away under it. A click on a fold's
line opens or closes it, and a closed one still shows its main figure. Folds you have not touched open as far as the
window has room; the ones you have stay as you left them (kept in this browser). The outside view and the learning
points share the dark background at the left, and the picture steps aside for them where there is room. In a window
about as high as it is wide, or higher, the panel lies below the picture instead, with the two aids in a strip between.
The keys along the bottom keep to one line in a small window; All keys shows the rest. `src/ui/layout.js` holds the
sums, and test 29 checks them from a phone to an ultrawide screen.
