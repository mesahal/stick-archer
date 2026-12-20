# Handoff: generate the Adventurer aim poses in Google Flow (pilot, plan Task 4)

For an agent doing **only the art**. Read the context in `2026-12-21-aim-body-swing.md` if needed; you do not need to change game code. Branch: `wind-lean` (the code for Tasks 1-3 is already committed there). Work from the repo root `/Users/bs01100/projects/my/stick-archer`.

## Goal
Four new sprites for the Adventurer, installed in `phaser-game/public/assets/chars/`:

| File | Pose |
|---|---|
| `adventurer_idle_up.png` | standing, front fist raised to head height, aiming high; head and shoulders tilt back a little |
| `adventurer_idle_down.png` | standing, front arm pointing forward and down, fist at hip height; head tilts down a little |
| `adventurer_charge_up.png` | drawing a bow that is not there, aimed steeply up: front arm stretched forward and raised, back hand at the cheek |
| `adventurer_charge_down.png` | same, aimed downward: front arm forward and down, back hand at the cheek |

All are **bow-less** (no bow, no string, nothing in the hands), facing right, same costume, face, size and framing as the existing `adventurer_idle.png` / `adventurer_charge.png`. Final files are 360x480 RGBA PNGs with the boots' bottom at y=452 and boots centred at x=187, exactly like the existing poses.

## Account and tool rules
- Chrome with the Claude in Chrome extension (tools `mcp__claude-in-chrome__*`; load them in one ToolSearch call). Google account **mdsahal.info@gmail.com**, Flow project **"Stick Archer"**: `https://flow.google.com/u/<N>/project/beb19b30-7d9d-43ae-8348-79e8ad15d552`. The slot `<N>` changes between sessions (0 or 1 so far; other slots say "Project not found"). Find it with `find` "Google account avatar button" and check the email. Use the previous project, do not create a new one.
- Mode (settings chip in the prompt bar): **Image, Nano Banana 2.1, 3:4, x1** (0 credits). New projects default to Video; this one should keep its last settings, check anyway.
- Do not use Flow's edit tool. One new image per generation. Do not spend paid credits; if Flow asks for any, stop and ask the owner.
- Do not sign in, change accounts or enter passwords. If Flow shows a sign-in page, stop and tell the owner.
- Flow driving notes (from earlier sessions): screen coordinates drift, so use JS for the asset picker: click `button[aria-label="Add ingredients to the prompt box"]`, set `input[placeholder="Search assets"]` with the native value setter plus an `input` event, click the result `span` by text (a single match attaches on click; otherwise click "Add to prompt"). Put the prompt in with `document.execCommand('insertText', false, text)` in the `[role=textbox][contenteditable]`, then press Return with the computer tool. To upload files: patch `HTMLInputElement.prototype.click` so the file input stays in the DOM, click "Upload media", then use `file_upload` on the `button type=file` ref. Download with each tile's `button[aria-label="Download"]` (saves the 1K original, 896x1200, to `~/Downloads`, named from Flow's title); clicking many in one JS call can time out but the downloads still land, so map files by modification time. Never trigger JS alert/confirm dialogs.

## Step 1 - make the two reference images
Flow rejects transparent PNGs more often than flat JPGs. Put the existing bow-less poses on a magenta background, in a new folder outside the repo:

```bash
mkdir -p /tmp/aimrefs
cd /Users/bs01100/projects/my/stick-archer/phaser-game/public/assets/chars
for p in idle charge; do
  magick -size 360x480 xc:'#ff00ff' adventurer_$p.png -composite -quality 95 /tmp/aimrefs/adventurer_${p}_ref.jpg
done
```
Upload both to the Flow project (they become assets named `adventurer_idle_ref`, `adventurer_charge_ref`; rename in Flow if the picker needs it).

## Step 2 - generate (4 images)
For each pose, attach ONE reference (the idle ref for the two idle poses, the charge ref for the two charge poses) and submit the prompt below. Submissions queue; you can submit all four. Prompts (copy exactly):

**idle_up**: "Same character as the attached image (same costume, face, hair, colours, proportions, line weight and cel-shaded art style), full-body game sprite in 3/4 side view facing right, SAME size, framing and stance as the attached image, NEW POSE: the front arm is raised so the fist is at head height, reaching up and forward as if holding a bow that is not there and aiming high at the sky; the shoulders and head tilt back a little, back arm relaxed at the side. No bow, no bowstring, nothing in the hands, exactly two arms and two legs. Plain flat solid magenta (#ff00ff) background, no shadow, no text, one character only. Polished mobile game cel-shaded style with dark outline, fantasy archer game."

**idle_down**: same text, but the NEW POSE sentence is: "the front arm points forward and down so the fist is at hip height, as if holding a bow that is not there and aiming at the ground ahead; the head tilts down a little, back arm relaxed at the side."

**charge_up** (charge ref attached): "Same character as the attached image (same costume, face, hair, colours, proportions, line weight and cel-shaded art style), full-body game sprite in 3/4 side view facing right, SAME size, framing and stance as the attached image, NEW POSE: drawing a bow that is not there, aimed steeply upward: the front arm stretched forward and raised high, the back hand pulled back to the cheek, head and shoulders tilted back. No bow, no bowstring, no arrow, nothing in the hands, exactly two arms and two legs. Plain flat solid magenta (#ff00ff) background, no shadow, no text, one character only. Polished mobile game cel-shaded style with dark outline, fantasy archer game."

**charge_down** (charge ref attached): same as charge_up, with "aimed downward: the front arm stretched forward and down, the back hand pulled back to the cheek, head tilted down a little".

## Step 3 - accept or reject each image
Compare on a contact sheet next to the level pose (`magick montage` or open the files). **Accept** only if: same character (hair, face, green scarf, quiver on the back, colours); facing right; exactly two arms, two legs; no bow, string or arrow; magenta background; the figure is about the same size as the level pose; the arm clearly raised (up) or lowered (down) compared with the level pose. **Reject and regenerate** (up to 3 tries each, then stop and report) when any of these fail. A "failed to generate" result is not charged; retry it.

## Step 4 - key, fit, install
`phaser-game/scripts/fit-sprite.sh <in> <out> [figureHeightPx=416] [feetBottomY=452] [feetCenterX=187]` keys the magenta and fits the figure into the 360x480 frame (needs ImageMagick `magick`). The default figure height 416 fits a standing archer; a raised fist or tilted-back head can make the trimmed height larger than the level pose's, which shrinks the figure. So: fit once with the default, compare the **boots and torso size** against the level pose (the character must not look smaller or larger), and re-run with an adjusted third argument until they match (usually 400-430). Example:

```bash
cd /Users/bs01100/projects/my/stick-archer/phaser-game
scripts/fit-sprite.sh ~/Downloads/<flow-file>.jpg public/assets/chars/adventurer_idle_up.png 416
```
Do the same for the other three files. Check the result by compositing each new sprite over a grey background next to its level pose.

## Step 5 - report (do not commit or edit code)
Do not edit `geometry.ts` or other code and do not merge anything. Leave the four PNGs in `phaser-game/public/assets/chars/`, and report: the four file names, how many tries each took, the `figureHeightPx` used per file, any pose you are unsure about, and the Flow `/u/N` slot. Then the main agent measures anchors (`AIM_ANCHORS`), checks them in the game and decides go / tweak / stop.

## Done means
Four PNGs exist, are 360x480 RGBA, boots at y=452 / x=187 like `adventurer_idle.png`, pass the Step 3 checks, and nothing else in the repo changed (`git status` shows only the four new files and, if you wish, a short log appended to `Documentation/ART_ASSET_PROMPTS.md` under "Aim poses (2026-12-21)").
