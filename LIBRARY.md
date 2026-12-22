# The song library

`library.json` holds simple chords for 14,875 songs, so the page can find a song without asking Claude.

**Where it comes from.** The chords were worked out by ear and shared by people on [HookTheory's TheoryTab](https://www.hooktheory.com/theorytab). They were released as the [HookTheory dataset](https://github.com/chrisdonahue/sheetsage-data) with *Melody transcription via generative pre-training* by Chris Donahue, John Thickstun and Percy Liang (2022), under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/).

**Terms.** `library.json` is an adaptation of that dataset and is under the same licence, [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/): free to share and change, with credit, on the same terms, and not for commercial use.

**What was changed**

- Only the chords, the beats they change on, the tempo and the names are kept. The melodies were left out.
- Each song has at most three short parts: the chorus where there is one, then a verse and an intro if they differ.
- Loops are written once, with how often to play them. Long parts are cut to eight or twelve bars.
- Chords are reduced to what a beginner plays, and changes that come just before a beat are moved onto it.
- Songs with titles that aren't suitable for children were left out.

The page also moves each song into a key with easy shapes, and says which capo matches the record.

**What it doesn't have.** The dataset stops in June 2021, so newer songs aren't in it.

**Building it again**

```bash
git clone --depth 1 https://github.com/chrisdonahue/sheetsage-data
python3 tools/build_library.py sheetsage-data/hooktheory library.json
```
