# Japun practice release audit

An upgrade in a fresh Chromium profile preserved a review earned on the previous version and kept Original goals selected. The backup importer also restored the review from a previous-format test export.

## Guided writing

Daily, Practice, mixed rounds, kanji writing, and targeted writing from Progress now share the live Writing screen. The combined practice screen shows daily and block counts and an exit button where the original queue showed the remaining count and its Unlimited shortcut. Writing includes tracing and repetition. The original queue remains available by direct link at `/write`.

I compared the original and preview in Chromium and drew the reference strokes through the app’s real canvas with simulated pen input. At a desktop width of 1,344 pixels, both used the same 450-pixel drawing surface. I also checked the phone layout at 320 and 375 pixels.

- The first repetition demonstrates the strokes. Play stroke, Trace, Clear, Auto-next, Pencil only, and the desktop side switch are available.
- At five repetitions, no review was recorded until the character was complete and I rated it. **Good** saved one review.
- With one repetition, **Again** recorded a miss and kept the same character. **Hard** and **Easy** advanced the session. Two completed items counted twice across three ratings.
- A custom Katakana set stayed in Katakana while alternating writing, reading, and listening. A focused writing round returned to Progress. A JLPT N2 item offered the full-word and hiragana controls.

## Follow-up decisions

| Earlier finding | Updated behavior and check |
| --- | --- |
| Block counters looked like lost progress | The daily total stays visible while the block counter restarts. A six-item writing session showed 5 of 6 as the second block began. |
| Misses required going back to Daily | After one missed reading and nine successes, **Retry missed items** opened the remaining item. One successful retry completed the day with 11 review events and 10 credits. Earlier days’ errors appear under **Past mistakes**. |
| Introductions repeated for each skill | Familiar characters move straight to listening with an optional **Review sounds** action. Writing opens its own stroke demonstration. |
| Listening errors led to reading | A listening error opened a listening drill from **Progress → Practice mix-ups**. I switched to reading and back. Older pairs default to reading. |
| Daily vocabulary and JLPT had different scopes | This distinction is intentional. The Daily vocabulary mission uses familiar kana words available at local midnight. JLPT activities stay in **Practice → Words & sentences**. |
| Goals and bookmarks differed across devices | Two browser profiles using an isolated authenticated server shared goals and mix-ups. A bookmark removal on one profile and an addition on the other both survived synchronization. Themes and device IDs stayed separate. |
| Practice reset after reload | Script, material, mixed skills, custom kana, section, and JLPT level survived reload. Opening a different script from a chart did not replace the saved selection. |
| Practice and Progress disagreed on weak items | Both use the same difficulty and accuracy rule. A single successful review created no weak item in either view. |

## Device and sync limits

- Shared goals, bookmarks, and mix-ups require a compatible authenticated sync server. Use **Settings → Test and sync** to check whether preferences were included. Device-specific controls and practice selections stay local.
- I tested web input with synthetic pen events. Check Apple Pencil pressure, audio quality, and resume after backgrounding on physical hardware before a native release.

## Verification

- The frontend passed 121 tests. The backend passed 20 tests, including the speech queue concurrency check. Both typechecks, Expo lint, the web export and iOS Hermes export succeeded.
- Reloading during listening after one missed reading restored the running total at 7 of 10. The two remaining listening items appeared before the missed reading. When Chromium blocked automatic playback on reload, a single tap on **Retry audio** started the prompt.
- Speaking has its own section. Browser tests used simulated transcripts to check a failed attempt followed by a match. Clearing a custom selection and closing the picker kept the selection empty after reload.
