# EchoLens app

Live captions and sound alerts for deaf and hard-of-hearing people, as an installable web app (PWA).
It is the software half of the EchoLens glasses: the same captions and alerts, on a phone.

## What it does

- **Live captions** of the speech around you, big and easy to read, with lines it may have misheard marked "may be wrong".
- **Sound alerts** (alarm, siren or horn, glass breaking, door, baby crying, phone, dog, water) with vibration and a screen flash. Each alert level has its own vibration pattern.
- **Name alerts** when someone says your name (allows one misheard letter in longer names).
- **Reply**: type a message, then say it out loud or show it big. Includes quick phrases.
- **Show card**: a full-screen note for the other person ("I'm deaf, please face me"), which flips to face them.
- **Demo mode** with a scripted conversation, so people can try it before allowing the microphone.
- Text size, dark, light and high-contrast looks, 17 languages, keeping the screen on, and history that stays on the phone (off by default).

## Privacy

- Nothing is recorded or saved unless the user turns on history. History stays in the browser's storage on the phone.
- Sound alerts run on the phone (YAMNet through MediaPipe). Audio is never uploaded for them.
- Captions use the browser's speech service. In Chrome the audio goes to Google to become words; on iPhone, Safari uses Apple's. The welcome screens say this.

## Run it

```
npm run serve        # then open http://localhost:8765
```

The microphone needs `https://` or `localhost`.

## Test it

```
npm install
npm test             # 18 unit tests for the core logic
npm run e2e          # 62 checks in real Chrome (phone-sized, fake microphone); screenshots in test-output/
```

The end-to-end run checks:
- welcome and permission flow
- microphone level and the sound model loading
- alerts, captions, name highlighting and "may be wrong"
- pause releasing the microphone, and error messages
- the demo, settings surviving a reload, history, reply, show card, erase
- layout at 320, 390 and 768 px wide
- axe-core WCAG AA in all three looks
- opening offline

## Limits (honest)

- Captions need Chrome (Android, computer) or Safari (iPhone). Firefox has no speech recognition, so it shows a message and runs sound alerts only.
- Some Android phones can't give the microphone to captions and sound alerts at the same time. The app detects this, keeps captions on, and explains how to switch.
- iPhones don't allow websites to vibrate, so the screen flashes instead.
- The sound model downloads once (about 27 MB) the first time sound alerts start, then works offline.
- It is a helper, not a safety device: keep smoke alarms, doorbell lights and other alerts working.
