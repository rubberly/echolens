# Sightline against the market

Used by the hourly check: each run tests the live site, then builds and tests the top unchecked item below. Nothing goes live until the user says "publish".

## Who else is out there (checked December 15-18, 2026)

| App | What it does well | Where Sightline is ahead | Where Sightline is behind |
|---|---|---|---|
| Google Live Transcribe | Accurate captions on Android, sound notifications, custom words | Works on iPhone and computers too, linked phones, catch me up, direction from glasses, fix a line by tapping it | |
| iPhone Live Captions | Built into iOS, captions over any app | Sound alerts, who is talking, saving, search and recaps, Android | Always there, no app to open (floating captions now cover computers) |
| Ava | Group captions with each person's phone, floating captions over other apps, type-to-speak, human captioners for a fee | Free, private captions on the phone, sound alerts, learns from your fixes | Human-corrected captions (paid people, not code) |
| Earshot | Free, on-device captions and ambient sounds, 99 languages | Linked phones, catch me up, night guard, direction | |
| EverHeard | Captions plus doorbell, alarm and name alerts, Apple Watch | Works on Android and computers, linked phones, private captions in the browser, Train my home | Native watch app |
| XRAI Glass, Captify Glass, Hearview | Captions on smart glasses | Sound alerts, direction, works with no glasses | Shipping glasses hardware |

## Backlog, most useful first

- [ ] **Real smoke-alarm recordings:** the beeping-alarm check catches 6 of 6 made-up alarms (high-tone, alarm clock, low-tone 520 Hz); press the test button on a real smoke alarm and a CO alarm with **Settings > Test with my smoke alarm** (built Dec 19) and note the results.
- [ ] **Signed videos** for the help screens, recorded by a Deaf signer (needs a person, not code).
- [ ] **Not doable from code here:** shipping glasses hardware, and a native Apple Watch / Wear OS app (needs a Mac with Xcode, an Apple developer account, store review). Alerts already reach a paired watch through phone notifications.

## Done
- [x] December 19: **Test with my smoke alarm** (Settings > Night guard): press your alarm's test button; it says whether it caught it and after how many seconds, and keeps the last results (no sound). No other caption app has this check.
- [x] December 18: **Low-tone (520 Hz) smoke alarms**, the kind made for deep sleepers and hard-of-hearing people: a square-wave check (odd harmonics, no even ones), 3 of 4 windows at one pitch. Lab: 13 of 14, alarms 6 of 6, false alerts unchanged; 0 new false alerts on 490 talking, music and household sounds. A phone the sound AI is sure of no longer counts as an alarm.
- [x] December 18: **Sounds it heard** (Live Transcribe's Sound Notifications keeps a sound timeline): the history sheet lists the last 24 hours of alerts with times and direction, repeats counted, Clear button. Kinds and times only, never sound.
- [x] December 18: **Learns from your fixes:** fixing a caption lines up old and new words and remembers the change ("wensday" → "Wednesday"); next time it's written your way. Everyday words need the same fix twice. Listed in Settings with Remove.
- [x] December 18: **Floating captions** (Ava has them): a small always-on-top captions window over other apps, Chrome and Edge on computers (Document Picture-in-Picture).
- [x] December 18: **Search saved conversations**, with the matching words marked.
- [x] December 18: **Words to know** (Settings > Captions): near-misses like "Jaden" or "photo synthesis" are written the way you spell them; everyday words are left alone.
- [x] December 18: **Fix a line:** tap a caption to correct it; the fix is kept in the saved conversation and new words become words to know. Saved conversations have a "Fix words" button.
- [x] December 18: **Beeping-alarm check** (`BeepDetector`): accuracy lab alarms 1 of 4 → 4 of 4, all sounds 8 → 11 of 12, false alerts unchanged (1 of 6). Works even if the sound AI can't load.
- [x] December 18: live tests ignore Chrome's new "Blocked call to navigator.vibrate" console message (the app already flashes when it can't buzz).
