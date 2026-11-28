# Chart data: an invented coin

Seven sets of candles for one fictional story. The coin, `$MATTRESS`, and every value here are invented: they come from
the story's own market model, not from any real coin, wallet or market. Every file is marked `illustrative`, so the
chart prints `Illustrative · fictional token` under it. Values are market value in US dollars; `v` is dollars traded.

| File | What it shows | Candles | First value | Last value |
| --- | --- | --- | --- | --- |
| `fifty-days.json` | Day 1 to Day 50 at 9:46 p.m.: the whole climb, slide, peak and drift (Day 1 opens at the launch value; the Day 50 candle stops at 9:46 p.m.) | 50 × 1 day | $10.8 thousand | $3.00 million |
| `rise.json` | Day 9, 8 p.m. to Day 15, 4 p.m.: the price triples | 35 × 4 hours | $1.98 million | $6.00 million |
| `slide.json` | Day 15, 4 p.m. to Day 21, 7 p.m.: flat for a day, then two thirds of it goes in five days | 49 × 3 hours | $6.00 million | $2.00 million |
| `peak.json` | Day 21, 7 p.m. to Day 31, 3 p.m.: up to the peak | 59 × 4 hours | $2.00 million | $8.00 million |
| `drift.json` | Day 31, 3 p.m. to Day 50, 9:46 p.m.: nineteen days down (the last candle stops at 9:46 p.m.) | 58 × 8 hours | $8.00 million | $3.00 million |
| `minute.json` | 9:47:00 to 9:48:00 p.m. on Day 50, second by second: five sales (seconds 5, 14, 18, 36 and 55) and the pause between them; the other 55 candles are flat | 60 × 1 second | $3.00 million | $34.4 thousand |
| `after.json` | 9:46 to 9:57 p.m. on Day 50: the minute as one candle (9:47), the first buying after it (9:48, green), then each later minute; five flat minutes before the 9:57 candle | 12 × 1 minute | $3.00 million | $240.0 thousand |

- `minute.json` carries `source.countdownFrom: 60`: its first candle opens when a 60-second countdown starts. A chart
  scene with a corner countdown shows exactly the candles that have opened by the time on that clock.
- `after.json` carries `source.pill: false`: it is drawn without the last-price pill, so the values it passes through
  on the way to 9:57 p.m. are not printed. A scene can show some of its candles with `chart.candles` (`{to: 3}` ends
  on the 9:48 candle; `{from: 3}` starts there).
- Where the model records no trade between two of its states, the candles between them are flat: no value is filled in.
- `t` is the story's own clock: seconds from 00:00 on Day 1. The files hold no calendar date.
- The files are generated. Change the model, not the files.
