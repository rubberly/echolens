# Sightline against the market

Used by the hourly check: each run tests the live site, then builds and tests the top unchecked item below. Nothing goes live until the user says "publish".

## Who else is out there (checked December 15-18, 2026)

| App | What it does well | Where Sightline is ahead | Where Sightline is behind |
|---|---|---|---|
| Google Live Transcribe | Accurate captions on Android, sound notifications, custom words | Works on iPhone and computers too, linked phones, catch me up, direction from glasses, fix a line by tapping it | |
| iPhone Live Captions | Built into iOS | Sound alerts, who is talking, saving and recaps, Android | Always there, no app to open |
| Ava | Group captions with each person's phone, human captioners for a fee | Free, private captions on the phone, sound alerts | Human-corrected captions |
| Earshot | Free, on-device captions and ambient sounds, 99 languages | Linked phones, catch me up, night guard, direction | |
| EverHeard | Captions plus doorbell, alarm and name alerts, Apple Watch | Works on Android and computers, linked phones, private captions in the browser, Train my home | Native watch app |
| XRAI Glass, Captify Glass, Hearview | Captions on smart glasses | Sound alerts, direction, works with no glasses | Shipping glasses hardware |

## Backlog, most useful first

- [ ] **Real smoke-alarm recordings:** the beeping-alarm check catches 4 of 4 made-up alarms; press the test button on a real smoke alarm and a CO alarm and add the recordings to the lab.
- [ ] **Signed videos** for the help screens, recorded by a Deaf signer (needs a person, not code).
- [ ] **Not doable from code here:** shipping glasses hardware, and a native Apple Watch / Wear OS app (needs a Mac with Xcode, an Apple developer account, store review). Alerts already reach a paired watch through phone notifications.

## Done
- [x] December 18: **Words to know** (Settings > Captions): near-misses like "Jaden" or "photo synthesis" are written the way you spell them; everyday words are left alone.
- [x] December 18: **Fix a line:** tap a caption to correct it; the fix is kept in the saved conversation and new words become words to know. Saved conversations have a "Fix words" button.
- [x] December 18: **Beeping-alarm check** (`BeepDetector`): accuracy lab alarms 1 of 4 → 4 of 4, all sounds 8 → 11 of 12, false alerts unchanged (1 of 6). Works even if the sound AI can't load.
- [x] December 18: live tests ignore Chrome's new "Blocked call to navigator.vibrate" console message (the app already flashes when it can't buzz).
