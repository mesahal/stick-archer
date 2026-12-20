# Handoff: generate the Adventurer's body PARTS in Google Flow (replaces the sprite cut-up)

For an agent doing **only the art**. The first rig (parts cut out of the flat sprite, commit `2e8f387`) was judged not good enough by the owner: parts have holes, mismatched edges and the back arm looks wrong. Instead, Flow draws every part separately, as a cut-out "puppet" set, so each part is whole with clean ends. Do not change game code; do not commit or merge.

Context: `docs/superpowers/specs/2026-12-21-archer-body-rig-design.md`. Account/tool rules, Flow mechanics (JS picker, upload, download), and the accept/reject habit are the same as in `2026-12-21-aim-body-swing-flow-handoff.md` (account mdsahal.info@gmail.com, project "Stick Archer" id `beb19b30-7d9d-43ae-8348-79e8ad15d552`, the `/u/N` slot varies; Image mode, Nano Banana 2.1, 3:4, x1; existing project only; no sign-in, no paid credits; stop and report if Chrome is not connected).

## Step 1 - references
Upload from `phaser-game/public/assets/chars/`, put on magenta first (as in the aim-pose handoff):
- `adventurer_idle.png` (the character, arms down) and `adventurer_charge.png` (arms out). Make `/tmp/rigrefs/adventurer_idle_ref.jpg` and `/tmp/rigrefs/adventurer_charge_ref.jpg` with
  `magick -size 360x480 xc:'#ff00ff' <png> -composite -quality 95 <jpg>`.

## Step 2 - generate the parts sheet (preferred: one image, so style and scale match)
Attach BOTH references. Prompt (copy exactly):

"Same character as the attached images (same costume, face, hair, colours, proportions, line weight and cel-shaded art style). Make a game-ready CUT-OUT PUPPET PARTS SHEET for 2D skeletal animation: the character taken apart into separate pieces, each piece drawn complete and whole on its own, laid out with wide empty gaps between pieces so nothing touches or overlaps, all at the same scale as the character in the attached images (the whole standing figure would be about as tall as the sheet). Pieces, all in the same 3/4 side view facing right: (1) HEAD with a short neck stub, hair and face looking right; (2) TORSO: green tunic, gold-trimmed scarf, belt with blue gem, quiver with arrows on the back, rounded shoulder caps, and the tunic skirt down to the knees, with NO head, NO arms; (3) NEAR UPPER ARM: a straight sleeve piece, rounded shoulder end and rounded elbow end; (4) NEAR FOREARM: a straight bracered forearm ending in a closed fist, drawn pointing right; (5) FAR UPPER ARM, straight sleeve; (6) FAR FOREARM with a hand, drawn pointing right; (7) LEGS: both trousered legs with the boots standing side by side, from the hips down. Every arm piece is perfectly straight and horizontal. No bow, no bowstring, no arrow in the hands, no weapons. Plain flat solid magenta (#ff00ff) background, no shadows, no labels or text, no extra pieces. Polished mobile game cel-shaded style with dark outline, fantasy archer game."

Accept only if: exactly 7 separate pieces; every piece whole (no cropped or merged pieces, no ghost arms on the torso or head); the same character and colours as the references; arm pieces straight; plain magenta; pieces about the right size relative to each other (upper arm about 45% of the forearm+fist length is fine; the near arm clearly shorter than the whole figure). Up to 3 tries.

## Step 3 - fallback if the sheet fails 3 times
Generate each piece as its own image (one per prompt, attach both references), same wording but only that piece: "...a single piece: the HEAD only..." etc., 7 images, then each is keyed and trimmed on its own. Keep the same references and pay attention to scale: the head about 90 px tall, torso about 200 px tall at the 360x480 frame scale; if a piece comes out at a very different scale, regenerate it.

## Step 4 - save
Download the accepted image(s) (button `aria-label="Download"`; files land in `~/Downloads`, map by modification time). Key the magenta without trimming anything:

```bash
cd /Users/bs01100/projects/my/stick-archer/phaser-game
mkdir -p public/assets/rig_src/adventurer
python3 scripts/key-magenta.py ~/Downloads/<flow-file>.jpg public/assets/rig_src/adventurer/parts_sheet.png
```
(for the fallback: `.../head.png`, `torso.png`, `upperNear.png`, `foreNear.png`, `upperFar.png`, `foreFar.png`, `legs.png`). Do not cut, fit or rename further; the main agent extracts the pieces and sets the joints.

## Step 5 - report
Report: the files, the number of tries, which approach (sheet or per-piece), anything off (merged pieces, extra limbs, wrong scale), the Flow `/u/N` slot, and where the originals are. Close the tabs you opened. Nothing else in the repo should change except the new PNG(s) and, optionally, a short log appended to `Documentation/ART_ASSET_PROMPTS.md`.
