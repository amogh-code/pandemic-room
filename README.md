# Pandemic Room

Take the chair in an outbreak command room. A new virus lands at one of nine airports in India
and spreads through 723 districts, day by day. You decide what to close, how hard to test, who
gets the first doses — and you decide all of it from reports that are about a week behind the
infections they describe.

**Live:** https://amogh-code.github.io/pandemic-room/
**Built by Amogh Sai Krishnan** · [All my cool projects](https://amogh-code.github.io/)

Nothing in here is an AI model. It is an epidemic model of the kind health agencies use, written
in plain JavaScript with no dependencies, running in your browser.

---

## What you do

1. **Learn the instruments.** Eight short shifts, each one thing you can move with your hand:
   doubling, R, the reporting delay, superspreading, finding cases, hospital beds, who gets the
   first doses, and where it ends on its own.
2. **Take the chair.** A virus arrives. You do not know which one. Eight switches, three dials,
   a map of 286,005 dots and a paper recorder whose pen sits twelve days to the left of today.
3. **Face the inquiry.** Two years later you see what was actually happening while you decided:
   the true curve against the one you were shown, the virus unmasked, your outbreak re-run under
   five other doctrines with *exactly the same luck*, and where you landed on lives against
   livelihoods.

Same seed, same outbreak — so two people can govern the identical virus and compare.

## Check it yourself

Press **Check the model against published results** on the first screen. It runs 28 checks in
your browser, live, against numbers other people published first, and shows where each one lands
inside the range the published result allows.

| What is checked | Against |
|---|---|
| Share infected in the end, at R₀ 1.5 / 2.5 / 3.5 | Kermack and McKendrick's final-size equation, 1927 |
| R read back from the growth rate; doubling time | Wallinga and Lipsitch, *Proc. R. Soc. B*, 2007 |
| How often one imported case comes to nothing | Lloyd-Smith et al., *Nature*, 2005 |
| Whether isolation alone controls SARS but not a 2019-like coronavirus | Fraser et al., *PNAS*, 2004 |
| How much schools, gatherings, shops and everything-at-once cut R | Brauner et al., *Science*, 2021 |
| Britain with nothing done: 81% infected, ~510,000 deaths | Ferguson et al., Imperial College Report 9, 2020 |
| India by January 2021: 24.1% with antibodies, ~27 infections per case found | ICMR national serosurveys (Murhekar et al.) |
| The R estimator, digit for digit on the 2009 school flu data | Cori et al., *Am. J. Epidemiol.*, 2013 (EpiEstim) |
| Distributions and the largest eigenvalue | standard results |

Same thing on the command line:

```bash
node test/engine.test.mjs     # 28 checks, about 3 seconds
node test/browser.mjs         # walks the whole product in a real browser (needs playwright)
```

`test/browser.mjs` expects the folder served at `http://localhost:8731`:
`python3 -m http.server 8731`.

## How it works inside

**The model.** Each district carries eight age groups. Every day, the people infected on earlier
days pass it on according to how long ago they were infected (a renewal equation — the same
structure as Kermack and McKendrick 1927), weighted by who meets whom at home, at work, at school
and everywhere else. Contacts come from measured and projected contact surveys, not from guesses.
R₀ is set by scaling the next-generation matrix until its largest eigenvalue is the number the
virus is supposed to have.

**Luck.** While the numbers are small, new infections are drawn from a negative binomial, so a few
people do most of the spreading and most arrivals fizzle. Once a district is well past a thousand
cases a day, the draw is replaced by its mean, because it no longer matters.

**The same luck twice.** Every random number is a pure function of (seed, day, district, age,
purpose). Two runs that differ in one decision share every other draw, so the inquiry can honestly
say "this is what your one change did" rather than "this is what a different roll of the dice did."
That trick is taken from Klein, Abeysuriya, Stuart and Kerr (2024).

**Travel.** Short trips follow a gravity law with the distance range Balcan et al. (2009) measured;
long trips pull towards big dense cities, as rail and air do.

**Why measures bite.** Household contacts count for half their number, because the same few people
are infected again and again (household models since Ball, 1986). People also change behaviour on
their own: Goolsbee and Syverson (2020) found that of a 60-point drop in foot traffic, only about
seven points came from legal orders. So fear is modelled, and so is fatigue — measures lose up to a
third of their bite over months (Petherick et al., 2021).

**Hospitals.** When beds run out, the chance of dying rises, up to roughly double at the worst
surges (Kadri et al., 2021). Bed counts are real, by state.

**People differ.** The people who meet the most people catch it first, which pulls the final share
infected well below the textbook number. That is one parameter, and the India serosurvey check is
what pins it down.

**What you are shown.** Cases are only a share of infections, days late. Testing raises the share
and shortens the delay. The pen on the recorder sits to the left of "now" for exactly that reason,
and the blind spot shrinks as you test harder.

## The data

| Data | Source | Licence |
|---|---|---|
| 1,430,218,341 people in 2,086,471 hexagons of 400 m | [Kontur Population](https://data.humdata.org/dataset/kontur-population-india), Nov 2023 | CC BY 4.0 |
| 723 district and 36 state outlines | [covid19india map files](https://github.com/covid19india/covid19india-react/blob/master/public/maps/india.json) | MIT |
| Who meets whom, by age, at home / work / school / elsewhere | [Prem, van Zandvoort, Klepac et al., *PLOS Comput. Biol.*, 2021](https://doi.org/10.1371/journal.pcbi.1009098) | CC BY |
| Population by age | UN World Population Prospects 2019 | CC BY 3.0 IGO |
| 1,899,228 hospital beds, 94,961 ICU beds, by state | [Kapoor et al., CDDEP, 2020](https://cddep.org/publications/covid-19-in-india-state-wise-estimates-of-current-hospital-beds-icu-beds-and-ventilators/) | public figures |

`tools/build_data.py` turns those into `data/india.json` (163 KB) and `data/dots.bin` (1.1 MB).
One dot is 5,000 people, and the dots inside a district are ordered so the wave grows outward from
where people are most tightly packed, rather than filling the district at random.

## The science it leans on

- Kermack and McKendrick, *Proc. R. Soc. A*, 1927 — the renewal structure and the final-size equation.
- Fraser, Riley, Anderson and Ferguson, *PNAS*, 2004 — when isolating cases can stop an outbreak.
- Lloyd-Smith, Schreiber, Kopp and Getz, *Nature*, 2005 — superspreading and extinction.
- Wallinga and Lipsitch, *Proc. R. Soc. B*, 2007 — growth rate against R.
- Balcan et al., *PNAS*, 2009 — how far and how often people travel.
- Cori, Ferguson, Fraser and Cauchemez, *Am. J. Epidemiol.*, 2013 — reading R off a case curve.
- Ferguson et al., Imperial College Report 9, 2020 — the unmitigated benchmark.
- Levin et al., *Eur. J. Epidemiol.*, 2020 — how sharply the risk of dying rises with age.
- Goolsbee and Syverson, *J. Public Econ.*, 2021 — how much of the drop in activity was voluntary.
- Kaplan, Moll and Violante, BFI WP 2020-119 — lives against livelihoods, the frontier in the inquiry.
- Brauner et al., *Science*, 2021 — what each measure was worth.
- Bubar et al., *Science*, 2021 — who to vaccinate first.
- Kadri et al., *Ann. Intern. Med.*, 2021 — dying because the hospital was full.
- Petherick et al., *Nat. Hum. Behav.*, 2021 — pandemic fatigue.
- Murhekar et al. — India's national serosurveys.
- Klein, Abeysuriya, Stuart and Kerr, 2024 — common random numbers, so comparisons are fair.

## What it gets wrong

- **It is not a forecast.** No live data goes in, and none of the viruses is a real one. It is a
  place to learn how outbreaks behave, not a prediction of any outbreak.
- **A district is well mixed inside.** There are no households, schools or workplaces as separate
  objects — only how much contact happens in each of those settings, on average.
- **The measure strengths are European averages from 2020**, applied to India. Brauner et al.'s own
  ranges are wide, and that width is why the checks allow ±0.16.
- **Contact patterns are projected, not measured in India.** Prem et al. build them from surveys
  elsewhere plus household and school data.
- **Beds are 2020 estimates**, and the share of them usable for one outbreak is a judgement (32%
  at the lowest hospital dial, rising with it), not a measured number.
- **Immunity does not wane and nobody is infected twice.** One variant can arrive and raise R, and
  that is the only change the virus makes.
- **The cost is an index**, roughly "months of income lost", not an economic model. It is there to
  make the trade-off visible, not to price it.
- **The India check lands at 16% infected against the measured 24.1%** — inside the ±8 tolerance,
  but on the low side. The engine is a little too optimistic about India's first year.
- Tested in Chromium on desktop and on a phone-sized viewport. Not tested on real Safari or on a
  real phone.

## Running it

It is a static folder. No build, no dependencies.

```bash
python3 -m http.server 8731     # then open http://localhost:8731
```

Rebuilding the data needs Python with `geopandas`, `shapely`, `topojson` and `rdata`, plus the
source files listed in `tools/build_data.py`.

## Files

```
play.html        one page
js/maths.js       distributions, the R estimator, the eigenvalue
js/world.js       the data file turned into arrays the engine runs on
js/viruses.js     five kinds of virus, drawn fresh each game
js/engine.js      one day of an outbreak
js/checks.js      the 28 checks, used by the screen and by the test
js/render.js      the dot map and the paper recorder
js/lessons.js     memos that fire on real events
js/shifts.js      the eight training shifts
js/checkscreen.js the "check the model" screen
js/app.js         the room, the inquiry, the comparison
test/             the checks and a browser walkthrough
tools/            the data pipeline
```

## Licence

Code: MIT. The data keeps the licences above.

## The start page

`index.html` is the start page: what this is, how to use it, then Start. The project itself is `play.html` beside it. The start page is written by [`start/make.mjs`](https://github.com/amogh-code/amogh-code.github.io/tree/main/start) in the home page repo, so change it there. Links with a `?` or `#` skip straight to `play.html`.
