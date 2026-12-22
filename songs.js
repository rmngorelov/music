/* A few songs that work straight away, before anything has been looked up.
   Chords and short riffs only, no lyrics. How a bar is written: see music.js. */
const STARTERS = [
  {
    id: 'golden', title: 'Golden', artist: 'HUNTR/X, KPop Demon Hunters', bpm: 123, beats: 4, feel: 'straight',
    parts: [{ name: 'Chorus', times: 2, bars: ['1:C 2:C 3:C 4:C', '1:D 2:D 3:D 4:D', '1:G 2:G 3:D 4:D', '1:Em 2:Em 3:Em 4:Em'] }],
  },
  {
    id: 'seven-nation-army', title: 'Seven Nation Army', artist: 'The White Stripes', bpm: 124, beats: 4, feel: 'straight',
    parts: [{ name: 'Riff', times: 4, bars: ['1:5/7=E 2&:5/7=E 3:5/10=G 3a:5/7=E 4&:5/5=D', '1:5/3=C 3:5/2=B'] }],
  },
  {
    id: 'zombie', title: 'Zombie', artist: 'The Cranberries', bpm: 84, beats: 4, feel: 'straight',
    parts: [{ name: 'Chorus', times: 2, bars: ['1:Em 2:Em 3:Em 4:Em', '1:C 2:C 3:C 4:C', '1:G 2:G 3:G 4:G', '1:D 2:D 3:D 4:D'] }],
  },
  {
    id: 'smoke-on-the-water', title: 'Smoke on the Water', artist: 'Deep Purple', bpm: 114, beats: 4, feel: 'straight',
    parts: [{ name: 'Riff', times: 2, bars: ['1:3/0=G 2:3/3=Bb 3:3/5=C 4&:3/0=G', '1&:3/3=Bb 2&:3/6=C# 3:3/5=C', '1:3/0=G 2:3/3=Bb 3:3/5=C 4&:3/3=Bb', '1&:3/0=G'] }],
  },
  {
    id: 'happy-birthday', title: 'Happy Birthday', artist: 'Everybody', bpm: 96, beats: 3, feel: 'straight',
    parts: [{ name: 'Tune', times: 1, bars: [
      '3:4/0=D 3&:4/0=D', '1:4/2=E 2:4/0=D 3:3/0=G', '1:4/4=F# 3:4/0=D 3&:4/0=D', '1:4/2=E 2:4/0=D 3:3/2=A',
      '1:3/0=G 3:4/0=D 3&:4/0=D', '1:2/3=D 2:2/0=B 3:3/0=G', '1:4/4=F# 2:4/2=E 3:2/1=C 3&:2/1=C', '1:2/0=B 2:3/0=G 3:3/2=A', '1:3/0=G'] }],
  },
];
if (typeof module !== 'undefined') module.exports = STARTERS;
