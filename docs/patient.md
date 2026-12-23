# The patient: breathing, cough and lignocaine (0.16.0)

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

The lungs do not move yet, and the trachea does not narrow with each breath out.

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
carina, a third as much further down, half as much in the throat, from where it runs onto the larynx), and a squirt of lignocaine itself, which stings. In the mouth neither does anything. The start screen's Cough reflex sets how brisk the
patient is: usual, brisk or off.

Coughs come in fits: now and then one alone, mostly three to five, six at the most, 0.45 to 1.5 s apart at uneven intervals. Then a rest of 2 to 4
seconds in which little sets it off. In each cough:

- a quick breath in, the cords shut and the false cords squeeze together over them, for about 0.2 s; then the burst;
- in the trachea and main bronchi the back wall bulges forward and the picture is lost for about a third of a second, in
  streaks and flashes, and comes back dark. Each next cough of a fit takes about a quarter less of the view. Above the cords it blurs;
- every cough shakes the picture;
- the air carries fluid back up the airway, and up to 14 drops land on the lens, from the last cough of a fit as from the first.

The scope itself is not moved by a cough, and the bulging wall is drawn only. In practice mode a line says what set off a cough, once for
each cause and place in a run. The panel counts the coughs, and the results say what set them off.

## Lignocaine

**G** (Create on the controller, or the Lignocaine button) gives one dose down the scope: 2 mL of 1%, 20 mg, the British Thoracic
Society's spray-as-you-go dose. One press is one dose, a second apart at least.

- It shows as a quick spray from 3 o'clock, wets the walls over the next 5 cm and joins the fluid in the airway, so it runs down and
  can be sucked out like saline.
- It stings first: in the reference clip two of three squirts set off a cough.
- It then numbs the part it lands in (larynx, trachea, right lung or left lung), and less the parts next to it. Each dose takes away
  about half of what that part still feels, over about half a minute. In a patient it takes 3 to 5 minutes (British Thoracic Society
  2013, appendix 8); here it is quicker so that a run need not wait.
- The results give the total against a limit of 9 mg for each kg of lean body weight, by whatever route (Difficult Airway Society
  2020): about 500 mg for the 70 kg, 175 cm patient here (56 kg lean). Symptoms of toxicity are common above 9.6 mg/kg (British Thoracic
  Society 2013), and much less is usually enough. Throat spray given before the scope goes in counts too in practice, and is left out here.

## Replays

A replay keeps the doses and how brisk the patient was, and breathes and coughs just as the run did. Older replays play back
without a cough. In them, and with the cough reflex off, a run that starts in the trachea goes exactly as before, to the last bit.
