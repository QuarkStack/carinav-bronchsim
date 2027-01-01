# Sources for the tuned values

Where each tuned value in the oxygen and brisk-bleeding models comes from. These notes used to sit in the
`note` field of each entry in the source files; they were moved here on 29/12/2026 so the source files hold
only the values and their basis. The values, their basis and every parameter field are unchanged, and nothing
in the simulator reads this file.

Basis labels: `literature` a published figure, `guideline` a published recommendation, `derived` worked out
from published figures, `calculated` arithmetic from standard values, `technique` common practice,
`tuning` set to make the simulator behave, `estimate` a judgement with nothing published behind it.

This is an education prototype. Local protocols come first.

## OXYGEN: the patient’s oxygen

Source file: `src/scope/oxygen.js`.

### `usesMlS`

- Value: `4.2`
- Basis: `literature`

an adult at rest uses 200 to 250 mL a minute (Life in the Fast Lane, preoxygenation)

### `strugglesMlS`

- Value: `5.6`
- Basis: `estimate`

and pulling hard against shut cords about a third more; 400 mL a minute in place of 250 takes 40% off the time the oxygen lasts (Sirian 2009)

### `lungsMl`

- Value: `1800`
- Basis: `literature`

the gas left in the lungs at the end of a breath out: 30 mL/kg, 2100 mL at 70 kg (Biffen 2013), less the 300 to 500 mL that sedation and lying flat take (Laviola 2020)

### `bloodMl`

- Value: `1000`
- Basis: `calculated`

what 5 L of blood with 140 g/L of haemoglobin carries when full, about

### `airMlS`

- Value: `83`
- Basis: `estimate`

fresh gas reaching the lungs with the cords open: 5 L a minute

### `hard`

- Value: `2`
- Basis: `estimate`

and up to this many times more while the blood is short of oxygen (all of it by 80%): once the cords open, the patient breathes hard. Volunteers brought down to 74% were nine tenths of the way back within about half a minute of breathing air (Healthcare 2025;13(20):2648)

### `breathes`

- Value: `air 0.21, prongs2 0.24, prongs4 0.32, prongs6 0.4, mask 0.87`
- Basis: `literature`

the share of oxygen in what is breathed in: nasal prongs at 2 to 6 L/min give about 0.24 to 0.40, the more of it the less the patient draws in past the prongs (standard teaching; it varies with how hard the patient breathes). A tight mask with pressure is not quite 100% either

### `wasted`

- Value: `0.02`
- Basis: `estimate`

and the share of that which never reaches the air sacs, as the lungs are not perfect: it leaves a well patient at 97 to 98% on room air

### `curve`

- Value: `[[100,7],[140,15]]`
- Basis: `derived`

how far the saturation falls on room air (%) with this much fluid left in the lung (mL), once it has settled: two points, joined to 0 mL = 0% by straight lines and carried on past the second at the same slope. 100 mL took up to 7% off and 200 mL up to 15% (Pirozynski 1988); the second point was moved to 140 mL on 27/12/2026, so that a fall of that size comes with less fluid. Counted on what stays in the lung (gone past the reach of suction and not come back), these are the fall when nothing returns; a lavage with half of it returned falls about as far as published ones: 146 mL on 2 L/min, 4.6 to 4.9% down to a mean low of 91.9% (Agarwal 2013, Singh 2014); in 100 consecutive lavages the mean was 90.2% on air against 91.7% on 5 L/min by prongs, from a baseline of 96.4% (JPMA 2013;63:1363)

### `ceiling`

- Value: `35`
- Basis: `estimate`

however much fluid there is, it takes no more than this off on room air (%); never less than the second point, so that what is entered is reached. With the points at 100 mL and 140 mL it is reached by some 240 mL left in the lung, or 165 mL after a long lavage, well past the fall at which the anaesthetic team takes over (rescue.js)

### `dwell`

- Value: `extra 0.75, buildS 180, easeS 120, fromMl 1, fullMl 5`
- Basis: `estimate`

the longer a lavage goes on, the further it falls: while saline lies in the airways within reach of suction below the cords (none of this under 1 mL, all of it from 5 mL), the fall grows by up to this share (three quarters since 27/12/2026), two thirds of the way in 3 minutes, and eases two thirds of the way back in 2 minutes once it is drawn out or has soaked away. No study measures it: after 100 mL of lavage over 5 to 6 minutes PaO2 was lowest an hour later and back by three hours, as airway resistance rose (Klein 1998, Intensive Care Med 24:1289), while hypoxic vasoconstriction works the other way within minutes

### `answers`

- Value: `0.6`
- Basis: `estimate`

the share of that which is lung still getting some air, so that oxygen helps with it; the rest is flooded and oxygen does nothing for it

### `clearsS`

- Value: `900`
- Basis: `literature`

and how long it takes for fluid in the lung to stop counting: 100 mL was over in 10 minutes and 200 mL in 10 to 30 (Pirozynski 1988); the mean time back to the starting saturation was 4.9 minutes on air and 2.4 on prongs, up to half an hour at the longest (JPMA 2013;63:1363); the lung takes the fluid itself up over hours

### `fillsS`

- Value: `8`
- Basis: `estimate`

fluid that has just gone down takes this long to tell on the saturation

### `sheds`

- Value: `25`
- Basis: `estimate`

s: in a run with brisk bleeding, blood sucked back out of the airways stops counting over this long, and all of it below the cords counts for as long as it lies there (brisk-bleed.js)

### `suctionShunt`

- Value: `0.1`
- Basis: `estimate`

suction empties the lung beyond the tip as well: this much of the blood misses the air while it is held on, easing over a few seconds afterwards (hence the usual 2 to 3 second bursts)

### `veinLess`

- Value: `0.25`
- Basis: `literature`

blood coming back from the body is about this much less saturated than the blood leaving the lungs, and it follows that down: so where a share Q of the blood misses the air, the saturation falls by 0.25 Q / (1 - Q). A fall of 7% then needs 22% of the blood to miss the air, 15% needs 38%

### `probeS`

- Value: `17`
- Basis: `literature`

how late the number on the monitor is: 17 s (9 to 28) at the finger after holding the breath (Davies 2020); in 90 bronchoscopies it showed a fall 36 s after a probe on the ear (Pertzov 2019), so it can be later still

### `warnsS`

- Value: `60`
- Basis: `literature`

and how long the saturation has to stay more than 4% below where it started, or under 90%, before oxygen is called for (British Thoracic Society 2013, grade D)

### `warnsBy`

- Value: `4`
- Basis: `literature`

that 4%

### `warnsAt`

- Value: `90`
- Basis: `literature`

and that 90%

## BRISK: brisk bleeding after a biopsy

Source file: `src/scope/brisk-bleed.js`.

### `mlS`

- Value: `0.67`
- Basis: `estimate`

about 40 mL a minute at first, a fifth more or less from one run to the next. Nothing published was found that measured it

### `slowsS`

- Value: `900`
- Basis: `estimate`

left alone, it falls to a third over this long: too slow to wait for. A stubborn site with `bleedRev` 2 (0.36.1) does not fall at
all, so that what it loses is steady and does not fade while the team waits

### `held`

- Value: `0.85`
- Basis: `estimate`

the share a wedged scope holds back, once the segment behind it is full

### `fillsMl`

- Value: `5`
- Basis: `estimate`

mL that wells up first, as the segment fills: only then does the wedge hold back anything

### `sealsS`

- Value: `180`
- Basis: `literature`

of holding the wedge with nothing else given: the lowest of the published figures. A review of massive haemoptysis says to keep the bronchoscope wedged for at least 3 to 5 minutes (Radchenko et al, Journal of Thoracic Disease 2017, PMC5696556), another applies suction only 2 to 3 minutes after the biopsy to let the clot form (Bernasconi et al, ERJ Open Research 2017, PMC5478796), and the British Thoracic Society guideline of 2013 says 10 to 15 minutes, ungraded. The basis was `estimate` up to 0.36.1. How long a clot takes to hold in this simulator is still a tuned figure, and the time to seal also depends on the drugs given

### `loosensS`

- Value: `25`
- Basis: `estimate`

and with the wedge let go before that, and no drug working, the clot is gone again after about this long

### `drugsSeal`

- Value: `0.8`
- Basis: `estimate`

drugs working at their best seal it, without a wedge, at this share of the speed of a wedge; with one, on top of it

### `suckSlows`

- Value: `0.5`
- Basis: `estimate`

suction held on in the segment takes this much off the sealing: it draws the new clot away

### `loose`

- Value: `0.6`
- Basis: `estimate`

the share of a dose that gets there with the scope in the segment but not wedged

### `staysS`

- Value: `30`
- Basis: `estimate`

a dose has to lie there this long; suction before that draws it off again

### `pullsS`

- Value: `3`
- Basis: `estimate`

suction held on the fresh clot this long pulls it off, and it bleeds again

### `againShare`

- Value: `0.5`
- Basis: `estimate`

at this share of the first rate

### `clotS`

- Value: `150`
- Basis: `estimate`

fresh blood in this drill clots where it stands still after this long (2 to 8 minutes in a capillary tube)

### `holdsAtMost`

- Value: `0.78`
- Basis: `estimate`

the furthest a stubborn site seals, 0 to 1: the clot keeps washing off the raw vessel, so the wedge and the drugs slow it to a
seep and hold it there, and it starts again as soon as the wedge is let go. Nothing published says how many bleeds behave this
way or how far they settle; the shares (`BLEED_SHARES`, at the end of this file) and this ceiling are set to give a bleed that
needs tamponade, which is why the British guideline and the 2017 review have a balloon as the next step

### `pulses`

- Value: `0.5`
- Basis: `estimate`

how far the rate of a stubborn site follows the heartbeat (runs with the cues on only): at the top of the beat, just after the
first thump, it runs up to this share faster, and between beats it runs slower, to 0.7 of its mean at the least. The mean over a
beat is unchanged, so the blood lost is the same as without it. Blood welling with the pulse is taken as the sign of a bleed
from an artery, and is one of the signs this drill uses for a bleed that will not settle (no validated list of such signs was
found). No source gives how big the swing is: the size only has to show against the steady rate. Only runs with the replay header
`bleedRev` 1 (0.36.0) use it: from 0.36.1 (`bleedRev` 2) the rate is steady and the heartbeat shows as a jet from one point of the
wall instead, so that the pool does not flicker with each beat

### `calmsAtMost`

- Value: `0.6`
- Basis: `estimate`

the most that the drugs together take off the flow of a stubborn site, 0 to 1 (runs with `bleedRev` 2 only). The seal of such a
site is capped (`holdsAtMost`) because the clot keeps washing off the raw vessel; the effect of the drugs on the flow has to be
capped for the same reason, or stacked doses (cold saline up to 9, tranexamic acid 3, adrenaline 3) took the flow down by 93 to
97% and the bleed looked as if it had stopped with medicine alone. With this cap a bleed that needs a balloon still runs at about
0.1 mL/s when the wedge is let go after a full trial (the flush and suction that clear the view do not change that). Nothing
published says how far drugs slow a bleed that keeps restarting; the figure only has to leave a bleed that medicine does not stop

### `racesBpm`

- Value: `11`
- Basis: `estimate`

each 100 mcg of adrenaline makes the heart this much faster for some minutes, wherever in the airways it went

### `chillsBpm`

- Value: `25`
- Basis: `estimate`

and 50 mL of cold saline in one dose slows it this much: transient sinus bradycardia, and complete heart block, are described after large volumes

### `slowestBpm`

- Value: `-35`
- Basis: `estimate`

as far as the heart is let slow for cold saline, however much is given

## TREATMENTS: what can be given down the scope

Source file: `src/scope/brisk-bleed.js`.

### `cold`

- Name: Cold saline
- Parameters: `unit mL, min 1, max 20, step 1, works 5, was 10, most 9, calms 0.3, clots 0.25, fromS 3, lastsS 75`
- Basis: `guideline`

5 to 10 mL at 4 °C, repeated (British Thoracic Society 2013). No agreed ceiling: published series run from 5 mL to over 500 mL

### `txa`

- Name: Tranexamic acid
- Parameters: `unit mg, min 100, max 1000, step 100, works 100, was 100, most 3, calms 0.1, clots 0.75, fromS 25, lastsS 900`
- Basis: `literature`

100 mg, up to 3 times (randomised trial, PMID 36273651). Published doses run from 100 to 1500 mg, and nothing found shows more than 100 mg works better

### `adr`

- Name: Adrenaline
- Parameters: `unit mcg, min 20, max 200, step 20, works 100, was 200, most 3, calms 0.5, clots 0.35, fromS 20, lastsS 360`
- Basis: `literature`

100 to 200 mcg of 1:10,000 an aliquot, never more than 200 mcg at once, and about 600 mcg in all (Society for Advanced Bronchoscopy bleeding tool kit 2024; 0.2 mg three times in the trial)

## BLEED_SHARES: how many bleeds will not settle

Source file: `src/drills/bleed-case.js`. The Bleeding line on the start screen (or `&bleed=` in the address) sets how many seeds are stubborn ones, the kind that the wedge and the drugs slow but never seal (`holdsAtMost`, above). Easy is none of them and Always is all of them; the two between are these. One value is drawn for each seed and compared with the share, so a seed that is stubborn in Average is stubborn in Higher risk and in Always too.

### `unsettledAverage`

- Value: `0.169`
- Basis: `literature`

about 1 in 6. In a randomised trial (PMID 36273651, 130 patients) cold saline was given first, up to three times, and a topical drug after it (tranexamic acid 100 mg or adrenaline 0.2 mg, up to three doses) stopped the bleeding in 83.1% in both arms, so 16.9% were not settled by topical treatment. An approximation for this drill: the trial took bleeds that were not catastrophic only, counted whether it stopped and not what was done next, and only its abstract was read

### `unsettledHigher`

- Value: `0.5`
- Basis: `estimate`

half the seeds. A practice setting and not a published rate: it gives runs in which a balloon is needed about as often as not

## Learning points of the bleeding drill

Source file: `src/drills/bleed-case.js` (`BLEED_CASE.points`, `BLEED_REFS`), shown in the results. They are teaching text and nothing in a run reads them. Each claim is marked by what stands behind it: `guideline`, `trial`, `review`, `consensus` (an expert panel), `calculated`, or `none` (nothing published: the drill's own teaching). The pages named were read unless it says otherwise. Local protocols come first.

### Doses

- **Cold saline** 5 to 10 mL at 4 °C, repeated, with no agreed ceiling (series run from 5 mL to over 500 mL) and bradycardia or heart block with large volumes: `guideline` (British Thoracic Society 2013, appendix 6) and case series. The wording is unchanged from 0.32.0 and was not read again in 0.37.0.
- **Tranexamic acid** 100 mg, up to 3 doses, after cold saline has failed: `trial` (PMID 36273651, 130 patients; after cold saline failed, topical tranexamic acid and topical adrenaline each stopped the bleeding in 83.1%; only its abstract was read) and the Society for Advanced Bronchoscopy tool kit of 2024 (quoted from a physician's summary; the document itself was not read). Doses in the literature run from 100 to 1500 mg and none was found to do better than 100 mg.
- **Adrenaline** 100 to 200 mcg a dose, never over 200 mcg at once, about 600 mcg in all: the same tool kit and the trial (0.2 mg up to three times). Ventricular fibrillation after adrenaline down the scope: `case report` (PMC11390090).
- **90 seconds between doses:** `trial`, Fekri et al, Iranian Journal of Medical Sciences 2017 (PMC5366360): 50 patients, tranexamic acid 500 mg or adrenaline 1 mg, each in 20 mL of saline, repeated up to 3 times at 90 second intervals, with no difference in the time to control (about 134 and 137 seconds). Its doses are far above the ones taught here, it is one small trial and not a guideline, so the text says so and the drill does not mark it.
- **A flush behind a dose carries it on:** `calculated`. The channel is a cylinder, area times length: a 2.0 mm channel over 600 mm holds π × 1.0² × 600 = 1885 mm³ (1.9 mL) and a 2.8 mm channel π × 1.4² × 600 = 3695 mm³ (3.7 mL), against a dose of 1 to 2 mL (100 mcg of adrenaline is 1 mL of 1:10,000). No bleeding study was found on it, so it is a teaching point only and the drill does not model it.

### The wait, the look and the grades

- **Wedge with the suction off for at least 3 minutes:** `review`. Radchenko et al, Journal of Thoracic Disease 2017 (PMC5696556): wedge for at least 3 to 5 minutes. Bernasconi et al, ERJ Open Research 2017 (PMC5478796): suction only 2 to 3 minutes after the biopsy. The British guideline says 10 to 15 minutes, ungraded. `sealsS` (above) uses the lowest.
- **Suction for more than a minute, or a second wedge, is grade 2:** `consensus`. Folch et al, Chest 2020 (PMC7403751), the Nashville scale, as worded there: grade 1 "less than 1 min of suctioning or wedging of the bronchoscope resulting in spontaneous cessation of bleeding"; grade 2 "suctioning more than 1 min or need for rewedging" or instillation of cold saline, vasoactive or thrombogenic agents; grade 3 selective intubation or a balloon or bronchial blocker for less than 20 minutes, or premature interruption of the procedure; grade 4 selective intubation for more than 20 minutes, a new ICU admission, red cell transfusion, bronchial artery embolisation or resuscitation. The 20 minutes only divides grades 3 and 4 and is not used as a deadline anywhere. Before 0.37.0 the text gave grade 2 as "more than that, cold saline or a drug", and grade 1 is now stated as the paper words it.
- **When the wedge has failed** (the blood comes straight back once suction stops, blood outside the bleeding lobe, the patient getting worse): `none`. Standard practice, and no validated list of triggers was found. The drill's thresholds for them are estimates (`CUES` in `src/drills/bleed-cues.js`).
- **Order** (wedge with the suction off, cold saline, a topical drug, a balloon): `guideline` (British Thoracic Society 2013, appendix 6, ungraded) and reviews. Before 0.37.0 the text said tranexamic acid moved ahead of adrenaline and had fewer side effects; the trial's abstract shows the same 83.1% for each, and the side effect claim was not found again, so it was taken out.

### Airway, drugs and sedation

- **Tracheal tube of 8.5 mm or larger:** `review`. Radchenko et al: an internal diameter of 8.5 mm and above is "ideal and necessary", larger lumens let a blocker sit beside the scope, and lumens under 8 mm make clot extraction difficult. Before 0.37.0 the text said 8.0.
- **Intravenous tranexamic acid:** `review`. Cochrane Database of Systematic Reviews 2016 (CD008711), antifibrinolytic therapy for haemoptysis from any cause: two trials, 70 participants (one oral, one intravenous), "insufficient evidence to judge whether antifibrinolytics should be used", with limited evidence that they may shorten the bleeding. Only the abstract was read.
- **Minimise sedatives in a patient who is not intubated:** `review`. Radchenko et al list "minimization of sedatives to ensure preservation of the cough reflex" as a management principle. The drill has no sedation. Only the first 100,000 of the page's 120,000 characters were read.
- **Blood lost cannot be judged at the bedside:** `consensus`. Folch et al: only 22% of the panel said they could accurately quantify the blood suctioned, so volume was left out of the scale. The British guideline of 2013 calls subjective estimates unreliable (as that paper cites it), and Bernasconi et al say a volume graded this way is affected by measurement variability and by dilution of the blood. The results still list the mL that the drill measured, for the debrief.

### Not stated as rules

Nothing published was found for 3 to 5 minutes between adrenaline doses, a 10 minute cap, or balloon times of 5 to 10 and then 10 to 15 minutes, so no text here gives them. Reports on balloon times run from 1 minute and 3 to 5 minutes (cryobiopsy) to 12 to 48 hours with periodic deflation (haemoptysis).
