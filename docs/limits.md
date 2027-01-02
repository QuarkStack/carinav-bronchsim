# Known limits of this version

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
- The airway walls are firm to the scope. They move with the breath and the heartbeat, but not when the scope pushes on them. In a patient the bronchi give and the lobes move with the scope,
  so a fully flexed tip in a narrow upper-lobe bronchus turns and slides more easily than it does here.
- The lungs move by half of the averages of published scans (three quarters before 0.36.1), the same in every run and with the same strength on every breath. How the movement grows from the neck
  to the diaphragm, how far each part next to the heart moves, and how much the airways narrow with a quiet breath out are estimates between
  those figures. Because the walls do not give, a flexed tip held against one while the lung slides past is pressed harder than it would be in a
  patient (up to about 5 N held still in RB4), and can slip out of a side branch at once instead of slowly. Fluid does not feel the movement.
- Breaking free from a full wedge in an airway no wider than the scope still moves the tip 2 to 3 mm quickly, and
  the force read-out spikes while it is wedged. Driving in an airway the scope fits in is smooth.
- Because the walls do not give, the tip force jumps to about 2 N as soon as the lever bends the tip into one, so a
  gentle wipe of the lens still counts as wall contact, and as tip force, in the results.
- Fluid is worked out slice by slice, not drop by drop: it has a level in each slice and a speed between slices. The
  threads, waves and bubbles are drawn from those, and there is no splashing yet. The scope takes up no room in it apart
  from partly closing the airway at its tip. In the throat the cords do not hold it back, even when they are shut, the patient does not
  swallow, no saliva lies there at the start, and fluid that runs over into the larynx does not set off a cough (instilling it does). How fast it runs, how fast the small airways take it up and how fast suction
  returns it are estimates. The speed was chosen by eye: plain water on a smooth slope would run faster.
- Thick mucus and clot are not pushed along or dented by the scope, do not stretch across the airway in strands, and cannot be
  drawn out whole on the end of the scope. A cough moves fluid up the airway, but does not shift thick mucus that has stuck.
- How readily the patient coughs, how long a cough lasts and how much a dose of lignocaine numbs are estimates, apart from the few
  timings read from a reference clip and how far the larger airways narrow. A cough moves the scope only as far as the lungs empty with it, and the scope does not feel the airways narrow round it: that is
  drawn only, so one that fills a small bronchus does not hold it open in the picture. The patient does not gag, move or hold their breath, and
  lignocaine has no toxic effects here: the results only compare the dose with its limit.
- When a laryngospasm comes, how much each treatment shortens it and how soon help comes are estimates; so are how far each breath in draws a
  relaxed throat back and how hard it rests on the scope. Only a laryngospasm lowers the oxygen level: a relaxed throat, sedation and long
  suction do not yet. SpO₂ comes from a simple model of one well adult's lungs and blood; there is no heart rate, blood pressure or carbon dioxide,
  and no drug is given. Pulmonary oedema after a spasm is only in the learning points.
- The face at the bedside is one still picture with depth, made to be seen from where the camera goes. The hands, the mask and the gauze are laid over it.
- Only coughs and the stridor of a laryngospasm are heard: no suction, no fluid, no monitor. The stridor is a few recordings, made louder and quieter
  as the cords let more or less air past, not worked out from the flow of air.
- The time suction can be held on the wall before it marks (1.5 s) or bleeds (3 s), the push of the saline, how fast it
  runs off by itself and how fast a lens warms up in the patient and cools in the room are estimates; the debug panel lists them.
  Saline and the gauze do not cool the lens here, and the light does not warm it before it goes in. The wall that folds
  over the lens is drawn only: the scope does not feel it, and suction does not hold the tip.
- The drawn back wall of the trachea and main bronchi is smoothed by up to about 1 mm near the ends of a branch; the
  wall the scope feels is unchanged.
- The graphics presets were set by the work they ask for and checked by eye, not timed on many computers: the speed test
  in Graphics is the measure that counts. It times the view on screen, and a close look into a wet junction can take a
  little longer than the open trachea.
- The upper airway (mouth start) is a low-detail model. Only the cords move, and the tongue and epiglottis if the throat is relaxed (as one piece:
  the soft palate and side walls stay). The other walls are as firm as the bronchi. Incisors to carina is 239 mm here (120 mm to the cords plus
  this table's trachea and subglottis), shorter than the 251 mm (women) and 271 mm (men) measured with a
  bronchoscope by Pak 2010, because the table's trachea is on the short side.
- Bluetooth DualSense is not supported yet; use a USB cable.
- Rigid tip, bending-section length, every stiffness, and the contact and excess-force thresholds are estimates
  waiting to be tuned by feel. Nothing in the physics has a published bronchoscope source; the twist-to-bending
  stiffness ratio is taken (conservatively) from a colonoscope measurement.
- The bleeding drill has one case, always from a basal segment, and nothing in it is scored yet. Its rate, the time to seal and the effect of each
  drug are estimates. So is everything about the bleeds that will not settle (the Bleeding line on the start screen, or `&bleed=` in the address): nothing published says how far
  they settle, so the furthest such a site seals (`holdsAtMost`, 0.78) is set to give a bleed that needs tamponade, and the share of seeds in Higher risk (half) is a practice setting.
  The share in Average (about 1 in 6) comes from one trial of bleeds that were not catastrophic, and from its abstract only. Such a run is finished with the balloon (0.38.0): a balloon that seals the way out of the bleeding segment stops it, and one let down before 3 minutes of seal lets it open again. The patient cannot be turned onto the bleeding side, the drugs have no side effects but a faster or a slower
  heart, and there is no blood pressure, no ECG and no arrhythmia, so adrenaline cannot do the harm the learning points describe. The 6 mm therapeutic scope may not reach LB9.
  The cues (0.36.0) are estimates too: the blood coming straight back is judged on what the site delivers within 3 s (0.05 mL, about 1 mL a minute), not on whether the lens floods, because at these
  rates it does not; the 0.5 mL outside the lobe, the 0.1 mL in the other lung and the 3 points of SpO₂ are set by estimate (no validated trigger list was found); the cough that blood sets off needs the
  cough reflex on, so with it off only the saturation can fire the third cue; blood loss does not change the heart rate (no published figure), and the swing of the bleed with the heartbeat has no source.
  The jet (0.36.1, drawn differently from 0.37.1) is drawn, not simulated as a fluid: six paths are worked out for the spot and the beats take them in turn, so the jet does not bend with the lung's movement beyond what the wall does,
  and the blood that lands on the wall is a patch that spreads and runs down it, not fluid that wets it. The look of the jet (0.37.1) rests on numbers set by eye, with no source: `HIDES` 20 (how fast undiluted blood hides what is under it, per mm; the
  optical numbers alone let half of the red light through 0.25 mm of it) and `BARE` (the colour of a film too thin to be dark) in `render/cloud.js`; in `render/spurt-view.js` `JET_MM` 0.22 (the radius at `FLOW` 0.09 mL/s, the flow of a steady stubborn site, which it follows a little), `WAVE` 9 (Rayleigh's ratio for a thin fluid), `PARTS` 0.88, `SLOWER` 7 (the blood crosses a small bronchus in about 12 ms, less than a frame, so it is drawn that many times slower), `RUNS` 5 mm/s, `FAR` 3.4 mm and `DRAINS` 3.2 s. The jet has no crown where it lands (0.37.2): at about 0.4 mm across (`JET_MM` is the radius) and 320 mm/s its Weber number is about 1, too low to splash, so it runs into what it meets. Its speed, its width and the 60% most that the drugs hold back are estimates (`docs/sources.md`), and no source says how
  often a biopsy bleed spurts: all bleeding runs spurt with each beat while the site bleeds.
  The film of blood on the lens (0.37.3, `render/lens-blood.js`) rests on numbers set by eye, with no source: `NEAR_MM` 1.5 (from this far off, blood close by begins to show), `NEAR` 0.40 (and how much of it at the most), `STRUCK_MM` 0.9 (a jet whose middle passes this close strikes the lens), `COMES_S` 0.10, `WIPES_MM` 8 (slid over a clean wall for this far, a third is left; set in 0.37.4 to the rate of `LensCare.blood`, `exp(-mm / 8)` in `scope/lens-care.js`), `RINSES_S` 0.5 (held in clear moving fluid for this long, the same) and `FILM` 0.45 (as much of `LensCare.blood` as a dip in undiluted blood leaves). The drawn film and the lens's own measure (`LensCare.blood`, which the side panel and the time counted as a dirty lens use) still disagree in one place, which is not settled: a jet that strikes the lens draws a film that stays until it is cleaned while the measure stays at zero, so the panel says clear and the time is not counted.
  The drawn balloon and catheter (0.38.4, `render/balloon-view.js`, drawing only, no replay header field) rest on numbers set by eye, with no source, all at the top of the file: the empty balloon is 1.6 mm across and 6.8 mm long with 0.2 mm of loose folds (`SKIN`, `LOOSE`, `SLEEVE`), a filled one at most 16 mm long (`HALF` 8 mm each side of its centre; the estimate in the prompt was 18 mm) and never wider than the airway less 0.04 mm (`OFF`), 0.72 of the airway when it does not seal at all (`GAPS`), its near end 1.8 to 3.2 mm in front of the lens (`AHEAD`, nearer for a lens that is nearer), the catheter 0.07 mm off a wall (`SPARE`) with rings 0.38 mm apart, running out over 0.4 s and back in over 0.3 s (`RUNS_S`, `BACK_S`), blood coming onto it with a time constant of 0.35 s and going over 20 s (`COMES_S`, `GOES_S`), and a balloon further than 70 mm from the lens not drawn (`SEEN`). The colours are estimates (catheter cream, skin milky; in blood the published stills). Known limits: a balloon in a bend can stay short where the next carina is near (seeds a, c and f stop at about 8 mm), the first 0.4 mm of the catheter can cut into the wall by up to 0.15 mm where the mouth of the channel lies against it, the catheter fills up to half the view when the tip is against the wall, a balloon under a pool of opaque blood is not seen (seed b), and white froth from `draw-up-view.js` flashes as a balloon empties under suction. It costs about 1 ms a picture on an integrated card when it is near the lens.
  The balloon (0.38.0, `src/scope/balloon.js`) is one 4 Fr Fogarty catheter with a balloon of 0 to 0.5 mL (in steps of 0.1): its sizes are published (`docs/sources.md`, BALLOON), and nothing else about it is. How well a volume seals an airway
  (the seal, grip and overstretch ratios of 1.0 to 1.3, 0.9 to 1.1 and 1.5 to 1.8 times the airway), how fast it fills (0.4 s) and lets go (0.3 s), how far in front of the lens it lies (15 mm), how far the scope can be drawn
  back over it (80 mm in a straight line, the plan's 8 cm; the catheter's length is not modelled) and how far past it the lens pushes it (2 mm) are estimates, as is the 3 minutes of seal (`setsS`) after which a stubborn site stays stopped. From 0.38.3 the balloon is placed along the airway on the wound's own cell (a cell is 3.5 to 4.4 mm) or 15 mm along if that is nearer, and is refused when the wound is in the scope's cell or behind it or the balloon would lie less than 4 mm from the lens (`minAheadMm`, an estimate); the branch at a fork follows the lens within 60 degrees of the way to the wound (`aimCos`, an estimate). Where the wound lies inside the cell is not modelled (the balloon is level with the cell's middle, within about 2 mm of the wound), and the balloon's length is not (a 0.3 mL balloon in a 4.5 mm airway is about 12 mm long, longer than the 3.5 to 4.4 mm cell). From 0.38.1 the share of the suction that gets past the catheter (8% in the standard channel, 29% in the therapeutic one) is calculated from laminar flow through the ring left round it, with an estimated offset of the catheter from the middle of the channel (`eccentric`), and no measurement with a catheter in a channel was found; thick fluids are throttled by the same share and are not given a rate of their own per scope (a flat 3% of the speed of saline for thick mucus; the paper the open-channel rates come from also drew a thick guar gum medium, which came up at about 3%, 6 to 10% and 10 to 12% of the water rate in its slim, regular and large scopes; those masses were read from a summary of the paper's text on 02/01/2027 and not checked against its table). The balloon is compared
  with the airway the scope was wedged in (about 4.9 mm across in the standard scope), not with the narrower airway it lies in (about 3.7 mm), so that 0.2 to 0.3 mL seals a segment about 5 mm across, as the plan says; in another scope or
  airway the same volumes give other ratios. The seal is judged on the size of the balloon only: the shape of the airway, a bend or a spur and the wall's give are not modelled, and nor is a balloon that slips along the airway once it is inflated. The suction with
  the catheter in the channel is 0.3 of the open channel's (an estimate; laminar flow in so narrow a ring would leave far less). What blocking the healthy segments beyond a balloon costs the patient is not modelled (no source: the plan leaves it
  to later parts), so a balloon in a trunk costs nothing but the list of segments it blocked in the results. The balloon and its catheter are drawn in the view (0.38.4, `render/balloon-view.js`, see above); the stillness it gives the view comes later. There is one catheter, no Arndt
  or Cohen blocker, no second balloon, and no tube through which one is passed.
- The lavage drill has one step order and three cases. The lungs of the cases, the limits for contamination and for time without oxygen, and
  the look of the pots are estimates. The patient does not worsen by themselves, the pots are not sent anywhere, and consent, the coagulation
  screen and the care afterwards are not played.
