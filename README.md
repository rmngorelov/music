# Guitar tab keeper

A practice page for a beginner guitarist whose teacher writes out short, simple tabs, and who sometimes loses the paper.

- **Photograph a sheet** after the lesson. The photo is kept first, then turned into a tab that can be played.
- **Find a song** when the sheet is already gone. Type its name and pick it from a library of about 14,900 songs. Or let Claude look it up, which also works for the newest songs: it writes a short version of the part everyone recognizes, and anything she remembers ("two fingers, started on fret 3") helps it get closer.
- **Class songs** are listed under the setlist, ready to tap and play. They are in the key of the record.
- **Play along.** The neck shows where the fingers go now and next, with a count-in, drums, adjustable speed, and a choice of one finger, power chords or open chords.
- **Fix it.** Tap a number, then tap the neck. Or type what should change.
- **Print it** as a one-page PDF.
- **Send it** to another device as a link. Opening the link adds the song there, and so does pasting it into the box where songs are added. Photos stay behind.

Removed songs go to a list at the bottom of the setlist and can be brought back.

## How it is put together

Plain HTML, CSS and JavaScript. No build step and no libraries.

| File | What it does |
| --- | --- |
| `music.js` | The music rules: reads a tab, turns chord names into finger positions, catches mistakes |
| `ask.js` | What Claude is asked, and how its answers are read |
| `songs.js` | The songs that are there from the start |
| `class-songs.js` | The class list. To add a song to it, write its title and artist just as they are in `library.json` or `looked-up.json` |
| `library.js` | Searching the song library, and moving songs into easy keys |
| `library.json`, `looked-up.json` | The library itself. Where the songs come from and the terms are in [LIBRARY.md](LIBRARY.md) |
| `tools/build_library.py` | Builds `library.json` |
| `send.js` | Packing a song into a link, and unpacking it safely. The address links lead to is at the top |
| `sound.js` | Guitar, drums and timing |
| `draw.js` | The neck, the guitar body and the tab |
| `sheet.js` | The printable PDF |
| `store.js` | The setlist and photos |
| `app.js`, `index.html`, `style.css` | The page |

Claude only supplies what can be looked up: which chords, on which beats, at what speed. Where the fingers go is worked out in `music.js`, so a fingering is never made up. Single notes come back with their note names, and if a fret and its name disagree the song is marked "Needs checking".

## Running it

The same files work in two places, with one big difference: only Claude can look up new songs and read photos.

| | Private Claude artifact | Plain web host, such as GitHub Pages |
| --- | --- | --- |
| Find a song | In the library, or by asking Claude | In the library |
| Photograph a sheet | Yes | No |
| Play along, fix, print | Yes | Yes |
| Songs are kept | With the page, on any device you sign in on | In that one browser |
| Who can open it | You, and anyone you share it with | Anyone with the address |

**As an artifact** it uses the capabilities `db`, `assets`, `sample` (with images and web search), `downloads` and `ui`. No server or API key is needed.

**On GitHub Pages** there is nothing to build. In the repository's Settings, under Pages, choose "Deploy from a branch", then `main` and `/ (root)`. On an iPad or iPhone, add the site to the Home Screen before making songs, because Safari can clear what a page has saved if it isn't opened for a week. The Home Screen app and Safari keep separate songs, so paste song links into the app instead of tapping them.

## Changing it

Run the tests after touching the music or the sound:

```bash
node --test
```

They check that every chord lands on the right frets, that every song in the library can be played, that sent songs arrive intact, and that every string is in tune.

To add a built-in song, copy an entry in `songs.js`. The top of `music.js` explains how a bar is written. Chords and short riffs only, please, no lyrics.
