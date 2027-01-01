# The patient: breathing and heartbeat, cough, lignocaine, laryngospasm, the bedside and a relaxed throat (0.23.1)

The first signs of life. The numbers are in `src/scope/patient.js` (`PATIENT`, each marked as read from a reference clip or
an estimate) and `src/scope/lens-care.js` (`CARE`); the debug panel shows them, with the live values, under Patient.

## Breathing and the cords

With a mouth start the vocal cords move. One quiet breath takes 3.8 seconds: the cords open over the first 0.7 s to 10 mm at
the back of the glottis, stay wide for about half a second, and come back to 6 mm for the rest of it (both widths measured in
quiet breathing by Brancatisano 1983; the timing was read from a reference clip). The false cords above them stay still, except
in a cough. So hold the tip centred just above the cords, and pass as they open.

- The cords seen and the cords felt are the same: one number a side says where the edge is, and the wall the scope presses
  on, the picture and the scoring all follow it (`src/anatomy/folds.js`). The opening has the published area at both widths.
- With the scope between them they close round it, to within 0.15 mm, and never push it.
- Landmark rings and labels on the cords move with them.

## How the breath and the heartbeat move the airways

Since 0.23.0 (`src/anatomy/heave.js`). A choice on the start screen: usual, small (half as much) or off. With each breath in the
lungs slide down past the scope, which your hand holds still, and with the breath out they come back up. Next to the heart and the
great vessels the airways also pulse with each beat, about 78 a minute, and the pulse trace on the monitor follows the same heart.

Breathing has half of the published strength since 0.36.1 (three quarters from 0.23.1 to 0.36.0), chosen by how it felt to use, and each beat is double (lub-dub). The debug panel (backtick, Patient)
has a slider for each, from nothing to twice as much: 1 is the published average for breathing, and what the table says for the heart. A replay keeps the strengths of its run.

| | Here (breathing at 0.5) | Published |
| --- | --- | --- |
| Carina, a quiet breath | 2.0 mm down, 0.6 mm forward | 4 (standard deviation 3) mm along the body, 2 (2) front to back, 2 (2) sideways: 12 patients, 65 scans ([Jan 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4476088)) |
| Main bronchi and the hilum | 2.3 to 3.3 mm | Lymph nodes beside the trachea 4, under the carina 6, at the hilum 7 mm along the body, 1 to 4 mm the other ways: 24 patients ([4D-CT, Boston](https://www.osti.gov/biblio/21039660)). 3.5 mm above the carina and 6.3 below it in 20 others ([Donnelly 2007](https://pmc.ncbi.nlm.nih.gov/articles/PMC2149909)) |
| Lower lobe segments | 3.7 to 4.7 mm, 5.3 at the furthest | Tumours free in the lower lobes 12 (2) mm along the body, 2 (1) the other ways: 20 patients ([Seppenwoolde 2002](https://pure.eur.nl/en/publications/precise-and-real-time-measurement-of-3d-tumor-motion-in-lung-due-/)); a median of 9.2 mm in the lower lobes against 3.3 in the upper and middle ([Yoganathan 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5618455), a review) |
| A heartbeat, left main bronchus, left upper lobe and lingula | 1.1 to 1.8 mm | 1 to 4 mm in 7 of 21 tumours, those near the heart or the aortic arch, most of it sideways (Seppenwoolde 2002); vessels beside the heart 2 to 3 mm, most on the left, in one healthy adult ([Solberg](https://arxiv.org/html/1405.6747), by MRI) |
| A heartbeat, left lower lobe; right side | 0.3 to 0.9 mm; 0 to 0.5 mm | Under 1 mm in 85% of the lung in 10 volunteers ([White 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC3987767), by MRI); about 1.2 mm in tumours on the left and 0.65 on the right ([Chen 2014](https://www.sciencedirect.com/science/article/abs/pii/S0167814014003284)) |
| The two thumps of a beat | 0.33 s apart at 78 a minute | The left ventricle squeezes for 330 ms (42) of a cycle of 799 in 200 healthy adults ([Bachani 2025](https://imsear.searo.who.int/handle/123456789/253347)). Resting rate 50 to 80 a minute in 95% of men, 53 to 82 in women ([Quer 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7001906)) |
| Area lost at the end of a quiet breath out | Trachea 5%, main bronchi 6%, segments 3% | An estimate. The trachea lost 27% (9) in shallow breathing in 20 patients looked at for a floppy airway who turned out to have a firmer one ([Bischoff 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11540292)), and a median of 5% at the peak of exercise in healthy adults ([Williams 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11649306), by bronchoscopy) |

- **The scope feels it.** The rod is solved where your hand holds it, and meets the wall where the lung has got to. So the tip slides along the airway
  by itself, a tip pressed on the wall is dragged by it, and one that is only just in a segment can come out of it with the breath in. Go in a
  few mm further, or time it.
- **How it grows.** Nothing at the top of the chest, more the lower an airway lies, a little of it forward and outward. The heart moves six
  places: the aortic arch, the left pulmonary artery, the left atrium, the left ventricle (two) and the right atrium, each less with the distance. Those shapes are estimates, set by eye
  so that the left main bronchus, the left upper lobe and the lingula move most, the left lower lobe less and the right side least. The first thump is as
  the heart squeezes, the second, smaller, as it lets go; how big the second is, and that the lung follows it, are estimates too.
- **In a cough** there is a quick breath in, and then the lungs empty with the fit, by up to half of a breath more than a quiet breath out does. In a laryngospasm no air passes and the lungs hardly move.
- **Scoring.** A touch that begins while your hands are still was brought by the patient, not by you, and does not count, until you move the scope while it lasts.
  The time the tip lies on the wall and the peak force are still what they were.
- **Fluid, mucus, marks and rings** go with the airway they lie in. Fluid does not slosh with it.


## Cough

What the tip touches adds up, and settles again within a couple of seconds. Past a level that changes each time, the patient
coughs.

| Part | How readily |
| --- | --- |
| Vocal cords, and just below them | Most readily: often at the first firm touch |
| Carina | Within a second or two, at once when pressed hard |
| The rest of the larynx | After a few touches, or a long one |
| Above the cords: the arytenoids and the folds that join them to the epiglottis | As the rest of the larynx |
| Piriform fossae | A firm or long touch |
| Epiglottis | Little |
| Trachea, main bronchi | Only a hard, long or sliding touch |
| Lobar bronchi and segments | Seldom |

The parts above the cords share the larynx's nerve (the internal branch of the superior laryngeal nerve,
[review](https://www.mdpi.com/2075-4418/15/13/1711)); how much less each answers is an estimate. The base of the tongue, the valleculae and the
throat are felt by the glossopharyngeal nerve, whose reflex is a gag, not a cough ([review](https://pmc.ncbi.nlm.nih.gov/articles/PMC2900072/)):
that is not simulated.

Pressing harder, staying longer and sliding along the wall add to it. So does saline (each mL in the larynx, the trachea or at the
carina, a third as much further down, half as much in the throat, from where it runs onto the larynx), and a squirt of lignocaine itself, which stings. In the mouth neither does anything.
In a bleeding run with the cues on (0.36.0) blood lying in the airways outside the bleeding lobe does the same, a second at a time (`bloodCough`, 2 for each mL, felt in the trachea's zone,
so numbing it helps); it never sets off a laryngospasm. The start screen's Cough reflex sets how brisk the
patient is: usual, brisk or off.

Coughs come in fits: now and then one alone, mostly three to five, six at the most, 0.45 to 1.5 s apart at uneven intervals. Then a rest of 2 to 4
seconds in which little sets it off. In each cough:

- a quick breath in, the cords shut and the false cords squeeze together over them, for about 0.2 s; then the burst;
- the airways narrow (see the next part), and the picture is lost for about a third of a second, in
  streaks and flashes, and comes back dark. Each next cough of a fit takes about a quarter less of the view. Above the cords it blurs;
- every cough shakes the picture;
- it is heard: a recording picked at random, one of two for the first cough of a fit and one of four for the later ones, a little
  quieter when the cough is weaker (M or the Sound window turns it off; the choice of recording changes nothing in the run);
- the air carries fluid back up the airway, with a mouth start up into the throat, and up to 14 drops land on the lens, from the last cough of a fit as from the first.

The scope itself is not moved by a cough. In practice mode a line says what set off a cough, once for
each cause and place in a run. The panel counts the coughs, and the results say what set them off.

## How a cough narrows the airways

Since 0.21.0 (`src/anatomy/squeeze.js`; the numbers are `GIVES` there). Two things do it:

- **The pressure round the airways** while the air rushes out. It squeezes the trachea in the chest, the main bronchi, the bronchus
  intermedius and the lobar bronchi, and the segments little, because the pressure inside those is still about as high as outside.
- **The lungs emptying.** Each cough of a fit blows out half of the air that can still be coughed out, with no breath in between: in 20 healthy
  adults the first cough brought 40 to 70% of all that a fit did and the second 20 to 30% ([Hegland 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3701804)).
  The bronchi further out lose the pull that holds them open, so later in a fit the narrowing reaches the segments and the first branches after them.
  Some of it stays between the coughs, until the deep breath in at the end opens everything again in just under a second.

How much of its area an airway loses here, against what has been measured:

| | Lungs still full (first cough) | Nearly empty (late in a long fit) | Published |
| --- | --- | --- | --- |
| Trachea, in the chest | 51% | 54% | 48% (standard deviation 15) in coughing, 10 healthy volunteers ([Suto 1996](https://www.lib.tottori-u.ac.jp/yam/yam/bef_41/yam39-3/suto7/suto7.html)); 52% (18) breathing out hard, 14 ([Boiselle 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC2918729)) |
| Right main, left main, intermedius | 67%, 68%, 60% | 73%, 74%, 70% | 67% (19), 61% (17), 62% (23) breathing out hard, 51 healthy volunteers (37 for the intermedius; [Litmanovich 2010](https://pubs.rsna.org/doi/full/10.1148/radiol.10100219)) |
| Lobar bronchi | 43% | 55% | A calibre 49% less (Fraser 1961, quoted by [Macklem 1965](https://www.jci.org/articles/view/105206/version/1/pdf/render.pdf), who found that the air is held up mostly in the main and lobar bronchi) |
| Segments | 14% | 50% | 26% after a relaxed breath out, 67 people with chronic obstructive pulmonary disease or at risk of it ([Kambara 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC3938549)) |
| The next three | None | 42%, 36%, 32% | 34%, 39%, 37% in the same people. In three patients on a ventilator the place that holds up the air came no further out than the first subsegments, down to nearly empty lungs ([Smaldone 1985](https://researchconnect.stonybrook.edu/en/publications/location-of-flow-limiting-segments-via-airway-catheters-near-resi/)) |

People differ widely, as the standard deviations show; this patient always narrows by the average. The shares of the lobar bronchi and of everything beyond them are
estimates between those figures.

- **The shape.** In the trachea, the main bronchi and the bronchus intermedius the membrane at the back comes forward as a dome between the ends of
  the cartilage, and leaves a crescent. Bronchi with cartilage all round go oval or three-cornered, each its own way, and their folds deepen.
- **The neck** is left out: the top 2 to 4 cm of the trachea lie above the chest ([Shepard 2018](https://www.annalscts.com/article/view/16460/html)), where nothing presses on them.
- **What lies on the wall goes with it** (0.21.1): its pattern and vessels, the fluid that wets it, and thick mucus. A pool keeps its level, so the back wall comes up through it.
- **For the picture only.** The scope does not feel the narrowing and is not moved by it, and the wall beside the lens stops 2 mm short of the scope's own line, in a rounded crest that falls away to either side, so the lens never ends up behind it.
- A trachea or bronchi that collapse by disease (malacia) are not simulated.

## Lignocaine

**G** (Create on the controller, or the Lignocaine button) gives one dose down the scope: 2 mL, the British Thoracic Society's
spray-as-you-go volume. One press is one dose, a second apart at least. The start screen sets the strength:

| Strength | A dose is | Where it is used |
| --- | --- | --- |
| 1% (the default) | 20 mg | What the British Thoracic Society recommends (2013, grade A): the volume, not the strength, decides how well it works. In a randomised trial 1% settled the cough as well as 2%, for about half the dose ([2025](https://doi.org/10.1186/s43168-025-00370-w)) |
| 2% | 40 mg | The most common: 61% of 105 respiratory physicians asked in the UK used it, 21% used 1% ([2013](https://publications.ersnet.org/content/erj/42/suppl57/p3775)) |
| 4% | 80 mg | The topical solution, for the throat and larynx: 1 to 5 mL (Australian product information) |

No Australian hospital's protocol with its strengths was found in public. Here all three numb alike, as the trials suggest; what
changes is the milligrams, and so how soon the limit comes.

- It looks like a small, quick flush with a lot of air in it (reworked in 0.21.2): a burst of foam goes over the lens and is gone within about 0.4 s, and the
  last of it bends the view as it runs off. A fifth of the dose gathers in a shallow pool ahead under a froth of fine bubbles, most of which burst within a second or two;
  the rest wets the walls over the next 8 cm and on into the airways beyond, the cords included. It joins the fluid
  in the airway, so it runs down and can be sucked out like saline. It counts as fluid: the panel's Fluid line and the results add it to the saline as volume instilled,
  and what comes back is measured against both.
- It stings first: in the reference clip two of three squirts set off a cough.
- It then numbs the part it lands in (larynx, trachea, right lung or left lung), and less the parts next to it. Each dose takes away
  about half of what that part still feels, over about half a minute. In a patient it takes 3 to 5 minutes (British Thoracic Society
  2013, appendix 8); here it is quicker so that a run need not wait.
- The results give the total against a limit of 9 mg for each kg of lean body weight, by whatever route (Difficult Airway Society
  2020): about 500 mg for the 70 kg, 175 cm patient here (56 kg lean). Symptoms of toxicity are common above 9.6 mg/kg (British Thoracic
  Society 2013), and much less is usually enough. Throat spray given before the scope goes in counts too in practice, and is left out here.

## Oxygen and nasal prongs

Every run has a saturation now (0.22.0), not only one with laryngospasm. It sits beside the clock with the probe's pulse trace, and the
same line gives the flow of oxygen if any is running. The model is `src/scope/oxygen.js`; the numbers are in `OXYGEN` there, and where each comes from is in [sources.md](sources.md).

- **Where it starts**: 97 to 98% on room air, for the sedated 70 kg patient here.
- **Giving oxygen**: X, R3 or the Oxygen button steps the prongs through 2, 4 and 6 L/min and then off, at the bedside or with the scope
  in, in any mode (before the first move it also starts the run). What is breathed in goes 0.21 (air), 0.24, 0.32, 0.40; a tight mask at the bedside gives 0.87. The shares for the prongs are
  standard teaching, and vary with how hard the patient breathes. High flow nasal oxygen is not modelled.
- **Fluid in the lung**: saline, lignocaine or blood that goes past the reach of suction floods part of the lung, and blood passing it comes
  back as it went. How far that takes the saturation down is set by **two points** (0.27.0): with nothing returned, 100 mL takes 7% off on room
  air and 140 mL takes 15% ([Pirozynski 1988](https://www.pubmed.gov/2212912/): up to 7% at 100 mL and up to 15% at 200 mL; the
  second point was moved to 140 mL on 27/12/2026, so a fall that size comes with less fluid). Between 0 mL and the first point, and
  between the two, it runs in a straight line, and past the second it carries on at the same slope to a ceiling of 35%; 0 mL is always 0%. The
  debug panel's **SpO₂ and lung fluid** window moves both points, the ceiling and the lavage numbers below, with a graph of the curve and a live
  readout; the run is paused while it is open, changes are kept between visits and written into the replay, and Reset puts everything back.
  It is counted about 8 s after the fluid goes down and wears off over 15 minutes (100 mL was over in 10 minutes, 200 mL in 10 to 30).
- **How that becomes a shunt**: the blood coming back from the body falls with the arterial saturation, so a fall of d needs Qs/Qt = d / (0.25 + d):
  22% of the blood for a 7% fall, 38% for 15%. Oxygen answers for 0.6 of it, the part still getting some air, and does nothing for the rest, which
  is why a big lavage falls even on 6 L/min. Before 0.27.0 the shunt itself was the setting, capped at 0.45, which held the fall under about 11%.
- **Lavage duration** (0.27.0): the longer saline lies in the airways within reach of suction below the cords (none of it under 1 mL, all of it
  from 5 mL), the further the saturation falls: the fall from the curve grows by up to 75% (30% up to 0.27.0; raised on 27/12/2026), two thirds of the way there in 3 minutes, and eases
  two thirds of the way back in 2 minutes once the fluid is drawn out or soaks away. It only multiplies a fall, so with nothing in the lung it does
  nothing. No study measures it: after 100 mL of lavage over 5 to 6 minutes PaO₂ was lowest an hour later and back by three hours, as airway
  resistance rose ([Klein 1998](https://doi.org/10.1007/s001340050764)), while hypoxic vasoconstriction works the other way over minutes. An ESTIMATE.
- **What counts is what has gone down into the lung**, out of reach of suction and not come back, not what is seen in the airways. A flood in the main
  bronchi that has run on within seconds does not lower the saturation by itself: the oxygen in the lungs and the blood bridges it. Lavages wedged in
  one segment leave about half of the fluid behind, so a 150 mL lavage falls about half as far as the points say; saline given in the trachea and not
  sucked out nearly all goes down. Fluid drawn back up and run down again counts once (fixed in 0.27.0; before it, it counted each time), what a cough
  throws out at the top does not count, and secretions lying there at the start are the patient's own and count neither for the fall nor for the dwell.
- **Against published lavages**: with half of it returned, 150 mL on 2 L/min falls about 4 to 5%; in 100 consecutive lavages done to the American
  Thoracic Society's 2012 guideline the mean saturation during the lavage was 90.2% on air and 91.7% on 5 L/min by prongs, from a baseline of 96.4%,
  and the mean time back to the starting figure was 4.9 minutes on air against 2.4 on prongs
  ([JPMA 2013;63:1363](https://archive.jpma.org.pk/article-details/5156)). The points are fitted to those falls, so they are DERIVED, not measured.
- **Suction** empties the lung beyond the tip as well, so holding it on takes 1 to 2% off within a few seconds and it comes back as soon as it is
  let go: an estimate, and the reason for the usual bursts of 2 to 3 seconds.
- **The monitor is late**: 17 s behind the blood, as after holding the breath ([Davies 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7506719)).
  So the fall shows after the lavage is finished and keeps going for a while once oxygen is on.
- **When oxygen is called for**: the saturation more than 4% below where it started, or under 90%, for over a minute (British Thoracic Society
  2013, grade D). In practice the bedside card marks the prongs as due and says why, and a line comes up in the airway once per episode. Training
  shows no more than the room would: the number on the monitor, and nothing else. Neither mode puts the prongs on for you.
- **A low saturation ends the run** (0.27.0; two levels since 0.28.0): the anaesthetic team takes over and the run stops, whatever brought the fall
  about, not only a laryngospasm. **71%** for a laryngospasm and for any other cause (75% in 0.28.0 to 0.31.0; hypoxia from a laryngospasm was
  asked to run further), and **85%** where most of the fall comes from fluid left in the
  lung, because a flooded lung does not come back with a jaw thrust or a mask (both set on 27/12/2026; up to 0.27.0 it was 70% for
  everything). Which level applies is settled by the fall from fluid against the whole fall from where the saturation started: more than half of it
  from fluid gives the fluid level, and the cords being shut always gives the other one. It takes a fall: a patient whose own lung disease
  starts them at or under a level is not ended at the first tick, as they were up to 0.31.0. The results say why the run ended, with the reading at that moment (0.31.1). Both levels are in the
  SpO₂ window, which holds each of them to 71 to 95%. Every run ends this way, laryngospasm or not: the tick that switched the ending
  off for a run without one went on 29/12/2026, and an old replay or saved setting that carries it is ignored.
- **In the bleeding drill** (0.32.0) all the fluid below the cords counts, wherever it lies, and stops counting over about 25 s once it has been
  sucked out. Everywhere else it is as above: what has drained down counts, and sucking it back does not lessen the fall. Adrenaline down the scope adds up to 22 beats a minute for each dose, for a few minutes (estimates).
- **The results** give the starting saturation, the lowest it reached, where it ended, the highest flow used and how long after the start the
  prongs first went on.
- Drawn at the bedside as prongs across the nose with their tubing (`pictures/prongs.webp`, cut from the two pictures supplied for it). None of
  it touches the scope or the physics: it is the picture, the monitor and the results only.

## Laryngospasm

A choice on the start screen for a mouth start, off unless you switch it on. In flexible bronchoscopy it is uncommon: with bronchospasm
it is reported in 0.26 to 2% ([Stahl 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4613418/)). Switched on, it comes far more often than that, so that it can be practised.
It is an emergency, and since 0.18.0 it is one here: it has to be treated, the oxygen falls while it lasts, and the run ends if it is not dealt with in time.

- **What sets it off**: touching, squirting or flushing a larynx that has not been numbed. A brush against the cords is borne; a second or two
  of pressing on them is not, nor is one flush after another. It settles again within about six seconds of being left alone. Lignocaine
  on the larynx first takes most of the risk away. Most of 189 Australian reports had the same cause, direct irritation of the airway
  ([Visvanathan 2005](https://pmc.ncbi.nlm.nih.gov/articles/PMC1744026)).
- **What happens**: a cough under way ends, then the cords and the false cords above them close over about 3 s, while the patient breathes fast.
  One or two breaths in crow past them (stridor), until no more air gets by. Then they are shut tight and stay shut, and there is silence. Nothing
  gets through, air or scope: do not push. With the scope between them they close round it. The stridor comes back as they come apart, and is gone once they
  are open. That course, noisy breathing and then none, is the usual one ([LITFL](https://litfl.com/laryngospasm/)); a spasm can also come with no warning,
  which is not simulated. The 3 s are an estimate. The recordings follow the cords: a little higher the narrower they are, fainter as they come wide apart,
  and nothing below a twentieth of the air.
- **What ends it**: treatment. A spasm has a grip that starts near 1 and has to be worked down to nothing. With the larynx only left alone it loses
  0.005 a second, so it would outlast the oxygen. A jaw thrust with Larson's manoeuvre (firm pressure in the notch behind each earlobe) adds
  0.030, 100% oxygen under pressure by a tight mask 0.020, and deeper sedation, once it has come on over 8 to 30 s, 0.050. In a numbed larynx it goes up to half as
  fast again. With the scope still in the larynx only 15% of all this counts, and none while the scope touches it. Everything at once
  opens the cords in about 12 to 30 s; over the last of it they come apart bit by bit. These rates are estimates. Positive pressure
  is the weakest of the three, as it should not be the main treatment ([Bohringer 2023](https://psnet.ahrq.gov/web-mm/distraction-anesthesiologist-and-lack-resuscitation-drugs-resulting-delayed-treatment)).
- **Oxygen** (`src/scope/oxygen.js`): one number, the pressure of oxygen in the lungs, used up at 250 mL a minute, a third more while the patient
  pulls against shut cords, and made good only as far as the cords let air past. The lungs hold 1.8 L: 2.1 L at rest ([Biffen 2013](https://resources.wfsahq.org/wp-content/uploads/uia29-Apnoea-and-pre-oxygenation.pdf))
  less the 300 to 500 mL that sedation and lying flat take ([Laviola 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7339872)). The finger probe is 17 s late, as after holding the breath
  ([Davies 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7506719)); in bronchoscopy it can be later still ([Pertzov 2019](https://link.springer.com/article/10.1007/s00408-018-0180-0)).
  With nothing done:

  | | 95% | 90% | 85% | 80% | 70% |
  |---|---|---|---|---|---|
  | In the blood | 16 s | 33 s | 46 s | 57 s | 78 s |
  | On the monitor | 28 s | 47 s | 60 s | 72 s | 94 s |

  Published figures: 85.5% a minute after the start of anaesthesia without extra oxygen, then about 30% a minute ([Sirian 2009](https://anaesthetics.ukzn.ac.za/Libraries/ab2/Physiology_of_apnoea_preoxygenation_CEACCP_2009.pdf)). They vary: in 33 healthy adults lying still
  under anaesthesia the finger took 94 s to reach 95% and 100 s to reach 90% ([Choi 2010](https://www.pubmed.gov/19719816/)). Here the patient is sedated, has just coughed and is pulling for air, so it goes faster. Extra oxygen beforehand
  would slow it, and is not modelled.
- **Getting it back**: once the cords are open the patient breathes hard, up to three times as much while the oxygen is low. From 90% on the
  monitor, 100% oxygen by the mask brings it to 98% in 28 s (measured: 29 s to 100%, Choi 2010); breathing by themselves it goes on down for a few
  seconds, then takes about 40 s to 95% and 65 s to 97%. From 80%: 25 s to 95% with the mask, 50 s without. Volunteers brought down to 74% and back on
  plain air took 32 s (standard deviation 22) for most of the way ([Healthcare 2025](https://www.mdpi.com/2227-9032/13/20/2648)).
- **On the screen**: SpO₂ beside the clock with the probe's pulse trace (`src/render/pleth.js`), which quickens and gets smaller as the oxygen falls and swings with each
  pull for air (estimates). With the scope still in the patient the picture tugs a little and unevenly for as long as the cords are shut.
- **Help** comes 60 s after it is called for (an estimate). Drugs and doses are left to the anaesthetic team, on the learning points: this is
  not a simulator of anaesthesia.
- **When the run ends**: the team takes over if it is there and the cords have been shut for at least 30 s, counted both from the start of the
  spasm and from the moment the team got there (0.31.1: before it only the first counted, so a team called part-way through took over as it arrived,
  above the level that ends a run), if SpO₂ comes down to the level that ends a run (71% by default, in the SpO₂ window)
  whether anyone has called or not, and at a second spasm. If the cords open after SpO₂ has been below 85%, the procedure stops once it is back
  to 92%. After a brief spasm with a quick return to normal you may numb the larynx and go back in.
- **Practice and training**: practice shows a card with what the patient needs (scope out of the larynx, help, oxygen, jaw thrust), why, and a
  tick for each once it is done. Training shows no more than the room would: the cords, the monitor and, with the scope out, the same choices as
  always. The results of both say when each step was done, when the cords opened and the lowest SpO₂.

## At the bedside

With the scope all the way back, holding withdraw for 0.7 s takes it out of the patient (`src/scope/rescue.js`). The camera draws back from between the
teeth to look down on the face, from the head end or from the front as chosen under Approach, with gauze at one side. A card gives the
choices, always the same ones in the same order: call for help, 100% oxygen by a tight mask with CPAP, a jaw thrust with Larson's
manoeuvre, ask anaesthetics to deepen the sedation (these four with laryngospasm on), wipe the lens on the gauze, and go back in. Help,
the jaw thrust and deeper sedation can be had with the scope in as well; the mask cannot, as it would not seal round it. It comes off
when the scope goes back in. The clock and the patient go on meanwhile, and the lens cools, so after more than a few seconds out it fogs again on the way
back in (docs/fluid.md). A run that starts in the trachea has the gauze too.

The face is one picture with depth, stood up in front of the modelled mouth, tongue and teeth (`src/render/bedside.js`); the gauze, the hands and the mask are
pictures laid over it. The mouth is in focus and the rest of the face, the drapes and the gauze are not, so that they do not distract; the gauze sharpens once
the tip is close up to it. The lips turn blue as SpO₂ falls below 90%. None of it touches the scope or the run.

## A relaxed throat and the jaw thrust

The other choice for a mouth start, also off by default. In a sedated patient on their back the base of the tongue and the epiglottis fall
back towards the back wall of the throat, further with each breath in, and close the view.

- **How far**: magnetic resonance pictures of nine healthy adults ([Kuna 2008](https://pmc.ncbi.nlm.nih.gov/articles/PMC2614140)) give the depth behind the tip of the epiglottis as
  11.6 mm awake, 5.4 with propofol and 9.3 with the jaw then moved fully forward. The throat here is deeper (18 mm), so it keeps the shares: 47% and
  80%. A breath in narrows it to 2 to 3 mm; in two of the nine it shut altogether.
- **Jaw thrust**: J (D-pad left, or the Jaw thrust button), which an assistant holds for you. A tap keeps it on until the next tap; a press of longer than
  0.4 s holds it only while it lasts. The panel says when it is on, and the results how often and for how long.
- The throat is soft: it slows as it comes down on the scope, rests on it with at most about 0.3 N and gives way when the scope presses harder. So the
  scope still goes through without a jaw thrust, but you see little on the way.
- What is drawn, what the scope feels and the landmarks all follow one number, how far the throat has fallen back (`src/scope/throat.js`,
  `src/anatomy/upper.js`). The larynx, the mouth and the back wall stay where they are.
- Snoring is not simulated, and a relaxed throat does not lower the oxygen level yet.

## Replays

A replay keeps the doses, how brisk the patient was, the choices above, the jaw thrust and what was done at the bedside, and breathes, coughs and goes into spasm just as the
run did. Older replays play back without a cough. In them, and with the cough reflex off, a run that starts in the trachea goes exactly as
before, to the last bit.
