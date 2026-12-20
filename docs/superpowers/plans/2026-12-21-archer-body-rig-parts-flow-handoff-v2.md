# Handoff v2: regenerate the Adventurer's puppet parts sheet with the premium look

For an agent doing **only the art**. The first parts sheet (`public/assets/rig_src/adventurer/parts_sheet.png`) works structurally but looks flatter and smaller-headed than the original still character, which the owner calls the "premium look" (richer painterly shading, fabric folds, rim light, bigger head and heroic proportions). Cause: the first run used the low-resolution game sprites (360x480) as references. This run uses the original 896x1200 Flow renders. Do not change game code; do not commit or merge. Account, tool and Flow-mechanics rules: same as `2026-12-21-archer-body-rig-parts-flow-handoff.md` (account mdsahal.info@gmail.com, project "Stick Archer" `beb19b30-7d9d-43ae-8348-79e8ad15d552`, `/u/N` slot varies; Image, Nano Banana 2.1, 3:4, x1; existing project only; no sign-in, no paid credits; stop and report if Chrome is not connected).

## Step 1 - references (high resolution, do not shrink)
Upload these two files as they are (896x1200 JPGs on magenta):
- `designs/generated_bowless/adventurer/charge_src.jpg` (arms out, the premium look to match)
- `designs/generated_bowless/adventurer/idle_src.jpg`
Optionally also the portrait `phaser-game/public/assets/portraits/adventurer.jpg` for the face. Rename in Flow if needed (`adventurer_charge_src`, `adventurer_idle_src`).
Also attach, as a LAYOUT guide only, the first parts sheet `phaser-game/public/assets/rig_src/adventurer/parts_sheet.png` (convert to a magenta JPG first: `magick -size 896x1200 xc:'#ff00ff' <png> -composite -quality 95 /tmp/rigrefs/sheet_layout.jpg`).

## Step 2 - generate (prompt, copy exactly)
Attach the two source renders and the layout sheet.

"Same character as the FIRST and SECOND images: copy their exact rendering quality and style, the rich painterly cel-shading, soft rim light, detailed fabric folds and highlights, thick dark outline, the heroic proportions with the relatively large head, the same face, hair, green tunic, gold trim, scarf, belt with blue gem, quiver and boots. Do NOT simplify, flatten or make it cuter; the pieces must look like they were cut out of the first two images. Make a game-ready CUT-OUT PUPPET PARTS SHEET for 2D skeletal animation, laid out exactly like the THIRD image (same seven pieces in the same positions): head with a short neck stub; torso with scarf, belt, quiver and rounded shoulder caps, no head and no arms; near upper arm; near forearm with a closed fist; far upper arm; far forearm with a fist; legs with boots. Each piece complete and separate with wide empty gaps, drawn large so the pieces fill the sheet, all at one consistent scale where the head is about one quarter of the height of the whole standing figure. All arm pieces perfectly straight and horizontal, sleeves with the same cuffs and bracers as in the first images. No bow, no string, no arrow, no weapons. Plain flat solid magenta (#ff00ff) background, no shadows, no text, no extra pieces. Polished mobile game cel-shaded style, premium quality, fantasy archer game."

Accept only if: exactly 7 whole separate pieces in the THIRD image's layout; the rendering clearly matches the first two images (same shading richness, outline, face, colours; compare side by side at full size); head about one quarter of figure height relative to the torso and legs; arm pieces straight; no weapons; plain magenta. Up to 3 tries, then stop and report with the best attempt.

If the sheet fails three times, generate the head, torso and legs as one image each and the four arm pieces as one image ("four straight arm pieces, same size and style"); keep the same references and style wording.

## Step 3 - save
Download (button `aria-label="Download"`; files land in `~/Downloads`, map by modification time). Key without trimming and save beside the first sheet, do not overwrite it:

```bash
cd /Users/bs01100/projects/my/stick-archer/phaser-game
python3 scripts/key-magenta.py ~/Downloads/<flow-file>.jpg public/assets/rig_src/adventurer/parts_sheet_v2.png
```

## Step 4 - report
Report: the file, the number of tries, how it compares with the premium originals (honestly: matches / close / still flatter), anything off (merged pieces, wrong proportions, missing cuffs), the Flow `/u/N` slot, and where the originals are. Close the tabs you opened. Nothing else in the repo should change except the new PNG.
