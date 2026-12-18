# Sightline against the market

Used by the hourly check: each run tests the live site, then builds and tests the top unchecked item below. Nothing goes live until the user says "publish".

## Who else is out there (checked December 15-18, 2026)

| App | What it does well | Where Sightline is ahead | Where Sightline is behind |
|---|---|---|---|
| Google Live Transcribe | Accurate captions on Android, sound notifications, custom words | Works on iPhone and computers too, linked phones, catch me up, direction from glasses | Custom words |
| iPhone Live Captions | Built into iOS | Sound alerts, who is talking, saving and recaps, Android | Always there, no app to open |
| Ava | Group captions with each person's phone, human captioners for a fee | Free, private captions on the phone, sound alerts | Human-corrected captions |
| Earshot | Free, on-device captions and ambient sounds, 99 languages | Linked phones, catch me up, night guard, direction | |
| EverHeard | Captions plus doorbell, alarm and name alerts, Apple Watch | Works on Android and computers, linked phones, private captions in the browser, Train my home | Native watch app |
| XRAI Glass, Captify Glass, Hearview | Captions on smart glasses | Sound alerts, direction, works with no glasses | Shipping glasses hardware |

## Backlog, most useful first

- [ ] **Words to know:** names and class words (a teacher's name, "photosynthesis") that the captions should get right, as Live Transcribe's custom words do.
- [ ] **Bigger smoke-alarm catch rate:** 1 of 4 in the accuracy lab. Train on more alarm patterns (T3 temporal beep, T4 carbon monoxide).
- [ ] **Caption corrections:** tap a wrong word to fix it, so a saved transcript is right.
- [ ] **Signed videos** for the help screens, recorded by a Deaf signer (needs a person, not code).

## Done
- [x] December 18: live tests ignore Chrome's new "Blocked call to navigator.vibrate" console message (the app already flashes when it can't buzz).
