# The song library

The page can find about 14,900 songs without asking Claude. They are in two files.

## library.json

Simple chords for 14,875 songs.

**Where it comes from.** The chords were worked out by ear and shared by people on [HookTheory's TheoryTab](https://www.hooktheory.com/theorytab). They were released as the [HookTheory dataset](https://github.com/chrisdonahue/sheetsage-data) with *Melody transcription via generative pre-training* by Chris Donahue, John Thickstun and Percy Liang (2022), under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/).

**What was changed**

- Only the chords, the beats they change on, the tempo and the names are kept. The melodies were left out.
- Each song has at most three short parts: the chorus where there is one, then a verse and an intro if they differ.
- Loops are written once, with how often to play them. Long parts are cut to eight or twelve bars.
- Chords are reduced to what a beginner plays, and changes that come just before a beat are moved onto it.
- Songs with titles that aren't suitable for children were left out.

The page also moves each song into a key with easy shapes, and says which capo matches the record.

**What it doesn't have.** The dataset stops in June 2021.

**Building it again**

```bash
git clone --depth 1 https://github.com/chrisdonahue/sheetsage-data
python3 tools/build_library.py sheetsage-data/hooktheory library.json
```

## looked-up.json

72 songs that Claude looked up on the web in December 2026. 56 are hits the dataset doesn't have, most of them because they are newer. The other 16 are rock classics that beginners often start with, which the dataset lacked or had in another key, at the wrong speed or with bars missing.

- Published chord charts were compared for each song, and the key and tempo were checked against Wikipedia where it gives them. Songs where the charts didn't agree were left out.
- Some charts that were looked at are listed with each song, and the page shows them under the tab.
- Only chords, beats and tempo are written down, no melodies or lyrics. Famous riffs aren't there either.
- `"sure": "high"` means that other sources agreed on the chords. The rest are `"medium"`, and the page says so.
- Where both files have a song, this one is used.

To correct a song, edit its line. How a line is written is explained at the top of `library.js`.

## Terms

`library.json` is an adaptation of the HookTheory dataset, and some songs in `looked-up.json` also take their timing from it. Both are under the dataset's licence, [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/): free to share and change, with credit, on the same terms, and not for commercial use.
