# Storm Center: review and redesign

> Superseded later on December 21, 2026. The Storm Center now covers only your place: the answer, one timeline, when it's fine to go out and a map by town. The "Across the US" chapter described below was removed; Explore covers other places. The look described below was replaced the same day too: it now uses the app's own cards and type over a live wind farm whose weather is the hour picked on the graph (the glossy version it wore first is in `frutiger-theme/`), and it leaves out anything Home already shows (radar, next hour, daily forecast, alert text).

Reviewed December 21, 2026, against release 2.9 Beta (commit `2fc5c19`).

## Verdict

The old Storm Center was a very good local storm page. It was not yet a storm center. It explained the storm overhead well, but it disappeared when there wasn't one, never looked past your own town, and gave the phone less than the web.

## What already worked, and stays

- **Plain language.** "Quiet for now; heavy rain is likely around 6 PM" beats a table of numbers.
- **Local judgment.** Snow is rated by what the place is used to, so 2 inches in Atlanta and Bozeman score differently.
- **Real urgency.** Countdown, threat dial, radar and advice are all there when a warning is out.
- **Free data.** Every source works without a key.

## Findings

| # | Priority | Problem | Why it matters | Now |
|---|---|---|---|---|
| 1 | Critical | The tab and phone button only existed while a storm was at your place | On most days nobody could open it, so it could never become a habit | Always there. It still glows or pulses for a local storm |
| 2 | High | Nothing beyond your town. National alerts existed, but in Explore, hidden behind the studio name in Settings | "What's coming, and where?" is the main reason to visit a storm center | New "Across the US" chapter |
| 3 | High | The phone had no humidity, visibility, air quality or UV, sunrise, high and low, feels-like or 7-day forecast, and 6 hours instead of 12 | Same feature, two different answers | Same cards, same data on both |
| 4 | High | No official outlooks. The only forecast rating was the app's own score | Enthusiasts look for these first, and they show risk days ahead | Severe and snow outlooks for the country and for your spot |
| 5 | Medium | The phone version was the web page in one long column, with a wide table | Radar, alerts and advice were far down the scroll | Two tabs, swipeable tiles and hours |
| 6 | Medium | Read-only: nothing to explore or act on | No reason to return on a calm day | A map you can tap, a record board and a storm kit you can check off |
| 7 | Low | The phone repeated the now, peak and calm times in two places | Clutter in the busiest moment | One strip of key times |

## The redesign

Two chapters. The page opens with whichever one has the storm: **Near you** if there is one, **Across the US** if not.

**Near you** is the original page, reordered: alert, threat, key times, conditions, storm progress, radar, hazards, storm kit, official outlook for your spot, hours and week.

**Across the US** is new:

- **Top story:** the most urgent storm in the country in one headline, over animated weather
- **Storm tracker:** a map of alerts, severe risk, heavy snow or the tropics. Tap it to check a spot
- **Storms on the board:** every storm alert grouped by type. Open one and jump to that area's forecast
- **Coming up:** three days of severe and snow risk, with the cities in the way
- **Tropics:** named storms, areas to watch and a hurricane season countdown
- **Record board:** strongest gust, most snow, largest hail and most rain from the last 12 hours

| | Web | Phone |
|---|---|---|
| Chapters | All on one page, with jump links | One at a time, under tabs that stay put |
| Hours | Table | Columns you swipe |
| Conditions | Grid | Tiles you swipe |
| Tracker and board | Side by side | Stacked. One finger scrolls the page, two move the map |
| Cards | Tight, square, dense | Rounder, roomier, larger tap targets |

## Still open

1. **Two scales share a word.** "Moderate" is level 3 of 5 on the app's dial but level 4 of 5 at the Storm Prediction Center. The national cards say "Level 4 of 5" to help, but renaming the app's level (to "Elevated", for example) would settle it.
2. **The national chapter only covers the US.** Readers elsewhere get the full Near you, plus a US map.
3. **Storm reports depend on Iowa State's server**, which was up and down during testing. When it is down, the Record board says so and retries.
4. **Days 4 to 8** of the severe outlook are left out. The file on offer had expired on December 6.
