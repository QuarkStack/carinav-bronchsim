# Controls and settings

The keys, the mouse, touch and the DualSense, the graphics settings, the debug panel and replays.

## Controls

The default layout is below. Everything can be changed in Controls (start menu, pause menu or the bottom bar),
and the changes save themselves in the browser; Reset to defaults puts them back.

| Action | Keyboard and mouse | DualSense (USB) | Touch |
| --- | --- | --- | --- |
| Advance, withdraw | Up and Down arrows (speed in Controls, see below), or the wheel (2 mm a notch, played out smoothly) | Right stick up and down | Right slider (springs back) |
| Rotate the scope | Left and Right arrows, or drag with the left button | Tilt the controller like a steering wheel; hold L1 to re-grip (clutch) | Dial, or a two-finger twist |
| Lever (tip up, down) | S or dragging down with the right button flexes the tip up, like the thumb lever; W or dragging up flexes it down; it stays where you leave it; Space eases it to neutral | Left stick, down = tip up; the lever stays where the stick leaves it (hold mode, the default; L3 switches to spring-back and the choice is remembered); or D-pad down and up, which stays; Circle to neutral | Left slider (stays) |
| Fine control | Hold Shift | Hold R1 | Fine button |
| Suction (the panel gives it in mmHg) | Hold Q (stronger the longer it is held) | Hold L2 (the further it is pressed, the stronger) | Suction button, held |
| Instill Solution (called Saline until 0.32.1): opens a menu of the flush, 20, 30 and 60 mL (since 0.29.0); in the bleeding drill the flush, cold saline, tranexamic acid and adrenaline (0.32.0), none of them while the balloon catheter is in the channel (0.38.1) | F; then Up and Down or 1 to 4 to choose, which gives nothing yet (since 0.32.1), Left and Right for the dose of the flush or a drug (0.32.2, the flush since 0.32.3), and F again to give it; Esc closes. The flush is 1 to 5 mL, 2 mL to start. F stops an aliquot | R2; then D-pad or stick up and down, left and right for the dose, and R2 again to give it; Circle closes | Instill Solution button, then tap a line |
| Seal the specimen pot (lavage) | E | Square, outside the naming drill | Seal pot button |
| Balloon blocker (bleeding drill, 0.38.0): opens a card of Pass the balloon, Inflate, Deflate and Remove; Left and Right set the volume, 0.1 to 0.5 mL | B (or N); then Up and Down or 1 to 4 to choose, which gives nothing, and B again to give the lit line; Esc closes | Square (the Name button, outside the naming drill; a button of its own can be set in Controls), the same again to give; D-pad or left stick to choose, Circle closes | Balloon button, then tap a line, and the lit line again to give it |
| Suction on the wall: 150 or 80 mmHg | V, or the Wall button on the panel | The Wall button, or half a press of L2 | The Wall button |
| Lignocaine, one 2 mL dose | G, a press for each dose | Create, the same | Lignocaine button, the same |
| Jaw thrust (with laryngospasm or a relaxed throat switched on) | J: a tap for on and off, or hold it | D-pad left, the same | Jaw thrust button, a tap for on and off |
| Call for help (with laryngospasm switched on) | H | D-pad right | Help button |
| Oxygen by nasal prongs: a press steps 2, 4, 6 L/min, then off | X | R3 (press the right stick) | Oxygen button |
| At the bedside (scope all the way back, then hold withdraw) | The number on the line, or Up and Down and Enter | D-pad or right stick, then Cross | Tap a line of the card |
| Sound on and off | M, or Sound in the start and pause menus | Sound in the menus | Sound in the menus |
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
example L1 to recentre) and swapped sticks; key reassignment (C, M, [, ], backtick and Enter stay with the page);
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
computer and choose for me**. The scope then drives itself through the same 20 seconds at each preset, about a minute and a
half in all (Esc or Stop ends it): from the trachea to the right basal trunk, through mucus and dilute secretions, with saline
pushed in and sucked out over and over. The frames are counted from the fifth second of each run, once the rate has settled, and
the menu then lists the average and the slowest second for each preset and picks the best-looking one that holds 60 (or 30): an
average of at least 92% of that, with no second under 80%. A run under way has to be finished or left first. Until 0.26.0 the
test drew one still view for a third of a second at each preset, before the graphics card had come up to speed, and read low. The menu stands at the right edge, so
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

## Sound

The patient is heard: a recording for each cough of a fit, and with laryngospasm on, a crowing stridor with each breath in as the cords close and
again as they come apart. While they are shut there is nothing to hear, and the first two breaths after it are laboured.

The room is made by the program as it goes, with no recordings (0.24.0, suction reworked in 0.24.1, `src/audio/machines.js`):

- **Monitor:** a tone with each wave of the pulse trace, 880 Hz at 100% and lower by the same step for each 1% less (about 660 Hz at 90%, 490 at 80%). Pulse oximeters on sale
  start at 479 to 921 Hz, and half of them use equal steps to the ear like this ([Loeb 2016](https://experts.arizona.edu/en/publications/the-sounds-of-desaturation-a-survey-of-commercial-pulse-oximeter-/)). It follows the number on the monitor, so it is as late as that is.
- **Alarms** (0.31.0, below): the yellow one is a bell of 480 Hz every 2 s, the red one a bell an octave higher every second. Both are built from measurements of a
  bedside monitor's chimes: pitch, overtones, beat and the way each dies away. How loud they are against the beeps is an estimate. They go with the Monitor slider.
- **Suction:** a hiss that never stops, as the suction runs all the time. It is loudest with the button up, when the air goes in at the valve, and drops the further
  the button is pressed, as more is drawn up from the tip instead: to about a third in air, a fifth in fluid, and least when the wall or a clot shuts the channel. Fluid
  comes up as froth, thousands of tiny bubbles bursting over a rush of fluid, with a choice of three (**Fluid in the suction**, in the Sound window: frothy, fine foam,
  wet slurp). Saline and lignocaine make a short rush as they go in.
- **Room:** air conditioning, faint. How loud all of these are is an estimate.

**Sound** (start menu, or pause menu) has a switch, the volume, a slider for each
part (patient, suction and fluid, monitor, room) and a button to try each; M turns it on and off during a run. The setting is kept in the browser. A browser keeps a page silent until
the first click or key press on it, so a page opened straight into a run is silent until then. Sound changes nothing in a run or a replay.

## SpO₂ alarms (0.31.0)

| | Yellow, medium priority | Red, high priority |
| --- | --- | --- |
| Starts | SpO₂ under 90% for 10 s without a break | under 80% for 5 s without a break |
| Stops | at 90% or more for 3 s | at 80% or more for 3 s, back to yellow if still under 90% |
| Banner, above the SpO₂ | `DESAT 86 < 90` | `*** DESAT 77 < 80`, in place of the yellow one |

The banner gives the lowest reading of this fall and the limit it went under, and stays, also after the alarm has stopped, until you click or tap it. That
clears the banner only: an alarm that is still on goes on sounding. The button beside it (a bell and a tick) silences the chimes for 2 minutes, with the time left on it,
or until the red alarm starts; press it again to hear them sooner. All of it goes by the number on the monitor and the clock of the run, in both
modes and in replays, and changes nothing in the run (`src/scope/alarm.js`).

A run ends at 71% SpO₂, or 85% where fluid in the lung is the cause (71% since 0.31.1; it was 75%), so the red alarm has
little time: with the cords left shut the reading goes from under 80% to 71% in about 14 s. That is why its delay is 5 s and not the 10 s of
the yellow one, which would leave it only about 4 s. Where fluid is the cause the run ends before red is reached. Both delays and limits are single values at the top of `src/scope/alarm.js`.

## Debug panel (backtick)

While the panel is open along the left edge, the outside view moves to its right so it stays in sight. Live values,
the scope's rigid tip and bending-section length (both estimates, adjustable here for tuning), the
controller (gyro on or off, lever hold, rumble, and a 1 s capture of raw DualSense reports for the tests), Feel
(mouse wheel smoothing, view smoothing, gyro gain and dead zone; saved with the controls), Physics (shaft and
bending-section stiffness, torsion, wall stiffness and its firm stage, friction and stick distance, mucus drag,
damping, hard limits and the push at which the hand slips: live, kept between visits, recorded in the replay
header, and marked when changed part-way through a run), Fluid (how fast it runs, how much a lavage returns, suction,
mucus and bleeding), Patient (the **SpO₂ and lung fluid** window and a reset at the top of it, then the breathing and
heartbeat strengths), view
options (wireframe, what sticks to the lens on or off, and buttons that put each kind there), anatomy variants, and
replays: download the last run, watch a replay file, or re-run one headlessly and compare the result.

**Controller readings (DualSense)** (0.30.0) lists everything the sim gets from the controller's motion sensors and makes of it, ten
times a second while the section is open: the raw and scaled values of the gyroscope and the accelerometer on each axis, how the controller is held (pitch, tilt, which way
gravity points), the drift taken off each axis, the direction learnt for each axis, how sure it is, and how often one has been turned
round, whether the roll is being held, and the roll that comes out. **Save the last 12 minutes (.csv)** keeps ten rows a second for a
fault that comes and goes: press it as soon as the roll misbehaves. Nothing is sent anywhere.

With several sections open the panel is longer than the window, so (0.28.0) it scrolls past the bottom bar to its last
line, each section's heading sticks under the panel's own head while you scroll through it, so it can be folded from
anywhere, **Fold all** in the head closes the lot, and starting a new run leaves the sections you had open open and the
panel where it was.

### SpO₂ and lung fluid (button under Patient)

A small window beside the panel, clear of the monitor, for tuning how far the saturation falls with fluid left in the
lung (0.27.0). Two points, each a volume in mL and the fall in % on room air, start at 100 mL → 7% and 140 mL → 15%;
0 mL is always no fall, the curve runs straight between the points and on past the second at the same slope, up to the
ceiling. A graph shows the curve, both points, the ceiling and where the run stands on it, with a dashed line for what
the lavage going on adds. Under it are the extra fall at full dwell (75% more to start with) and how long that takes to
build and to ease, then **Ending the run**: the saturation that ends a laryngospasm or any other run (71%) and the one
for a fall that comes mostly from fluid left in the lung (85%), each held to 71 to 95% (0.28.0; the tick for whether a
run without a laryngospasm ends that way at all went on 29/12/2026, and every run now ends this way). The readout
gives the fluid counting now, the dwell, the fall with and without it, and the monitor. The run is paused while the window is open, so the picture holds still; the monitor catches up about
25 s after it closes (8 s for the fluid to tell, 17 s for the probe). Changes are kept between visits and written into
the replay with the moment they were made; Reset puts every value back. Esc or the × closes it. What the numbers mean
is in [patient.md](patient.md).

**Hover any label or slider** for what it is in plain words and which way to move it for what you are feeling
(for example, a release that snaps faster than you can follow: raise the spring-back damping). Each physics tooltip ends with
the value this version ships with, so you can always get back.

View smoothing low-passes the camera direction only (default 25 ms). The tip, the scoring and the replays always
use the real tip.

## Replays

Every finished run is kept in the browser (the last 50), and can be downloaded as a `.bsrp` file: one 8-byte
control frame per 120 Hz tick, run-length encoded, with the mode, scope, variants, seed and versions in a JSON
header (and, for a private airway file, its fingerprint only). A training run's header also keeps the aids it showed. The names
given to openings and what was done at the bedside are kept there too, each with its moment.
The control frame keeps the low eight button bits only; the aid buttons above them never reach the physics.
The physics uses only correctly rounded arithmetic (`src/dmath.js`), so a replay re-runs to the identical state
in any browser and in Node.
