# EchoLens app

Live captions and sound alerts for deaf and hard-of-hearing people, as an installable web app (PWA).
It is the software half of the EchoLens glasses: the same captions and alerts, on a phone.

## What it does

- **Live captions** of the speech around you, big and easy to read, with lines it may have misheard marked "may be wrong". A long pause starts a new block, which usually means a new speaker.
- **Feel how people talk** (opt-in): a tap as each word starts, soft for quiet voices and strong for loud ones, plus a dot that blinks along. Lines are marked "said loudly" or "said quietly".
- **Lip-reading mode** (lips button at the top): for people who lip-read, often people who lost hearing later. Eyes stay on the speaker; the phone in your hand buzzes while their voice is sounding (voiced sounds found by pitch detection), stronger when loud, so you feel syllables, stress and word breaks that lips don't show. Captions stay hidden until "What did they say?", with "I got it / I missed it" to track practice.
- **Training lab** (`lab.html`, for building the product, linked at the bottom of Settings): record 8-second examples of people talking and of other noise, train a small model on the phone, see how often it would buzz with nobody talking, fine-tune it, try it live, and switch lip-reading mode on that phone over to it. Export the recordings and model as a file to build them into the app for everyone. Only measurements of the sound are stored, never the audio itself.
- **Sounds in the captions**, the way TV captions do it: [laughter], [applause], [music], [door], [alarm].
- **"Move closer" hint** when someone is clearly talking but no words are coming through.
- **Sound alerts** (alarm, siren or horn, glass breaking, door, baby crying, phone, dog, water) with vibration, a screen flash and, on Android Chrome, an optional camera-light blink. Every sound has its own vibration, and Settings has a "Feel" button for each one so you can learn them.
- **Name alerts** when someone says your name (allows one misheard letter in longer names).
- **Face to face**: a split screen for a table. Their half is upside down so they can read what you type; your half shows their words live.
- **Type**: say a message out loud or show it big, quick phrases, and ready-made cards (I'm Deaf, hard of hearing, I lip-read, I sign, type it).
- **Demo mode** with a scripted conversation, so people can try it before allowing the microphone.
- Text size, bold text, Ink, Paper and high-contrast colors, 17 languages, keeping the screen on, and history that stays on the phone (off by default).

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
