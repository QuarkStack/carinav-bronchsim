# Anatomy

The upper airway (mouth start only) is a separate, low-detail model built from published adult sizes
(`data/anatomy/upper-airway.v0.1.json`, sources in NOTICE.md): 120 mm from the incisors to the cords (PubMed
18713918), oral and pharyngeal widths from awake MRI and CT (Kuna 2008, Daniel 2007), epiglottis and piriform fossa
sizes (Ozeren Keskek 2024, Vadgaonkar 2024), the vocal folds and subglottis (El-Anwar 2025, Alqaryan 2024) and the
glottic gap during quiet breathing (Brancatisano 1983). It is drawn from analytic shapes (smooth tubes, a bent leaf with a round edge for the
epiglottis, folds that sweep from its sides back to the arytenoids, two pairs of folds for the cords, which move: see [patient.md](patient.md)), not from a scan or a mesh, and joins the trachea below the cricoid. Values no source gives
(the bend over the tongue, the valleculae, the curl of the epiglottis, the folds, the arytenoids, the interarytenoid notch, the false cords) are marked as estimates in the file. Without the
mouth start the airway begins at the top of the trachea as before. In a relaxed throat (a choice on the start screen) the tongue and the
epiglottis fall back: see [patient.md](patient.md).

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

## Private airway file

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
