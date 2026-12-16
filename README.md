# Sightline app

Why it exists: see [PROBLEM-STATEMENT.md](PROBLEM-STATEMENT.md).

Live captions and sound alerts for deaf and hard-of-hearing people, as an installable web app (PWA).
It is the software half of the Sightline glasses: the same captions and alerts, on a phone.

## What it does

- **Private captions** (Settings → Where speech becomes words → "Private, on this phone"): Whisper tiny, a speech AI, runs on the phone (transformers.js and ONNX Runtime Web in a worker, 8-bit, about 40 MB downloaded once and cached). The microphone's sound is cut into utterances at pauses (a voice-level detector with a lead-in, 12 s at most), so silence is never sent to the model; made-up phrases ("Thank you.", [BLANK_AUDIO], loops) are dropped. Nothing leaves the phone, and captions work offline. Used automatically in browsers with no speech service (Firefox). Words arrive a second or two after they are said.
- **Link phones** (Link, under the captions): captions are best close to the talker, so a phone near each person (a teacher, a friend) captions them, and every line arrives on the others with that person's name. What the deaf person types shows on the others' phones as "Sam (typed)". Start a room to get a 6-character code (no look-alike letters), or share a `?room=CODE` link. When two phones catch the same words, they show once: the phone that heard them louder wins. Phones connect directly (WebRTC, encrypted) through Trystero; public Nostr relays only help them find each other, with the room code as the password. Nothing is stored on a server.
- **Catch me up** (under the captions, and on the "While you were away" card): one tap for what you were asked (questions, or your name), plans, times and things to bring, and the main points (lines ranked by how often their words come up; filler left out), with who talked and how long. It shows the real lines, not a rewrite. Where Chrome has its built-in AI (Gemini Nano), a button also writes a summary on the device. Copy puts the recap on the clipboard.
- **Live captions** of the speech around you, big and easy to read, with lines it may have misheard marked "may be wrong". A long pause starts a new block, which usually means a new speaker.
- **Feel how people talk** (opt-in): a tap as each word starts, soft for quiet voices and strong for loud ones, plus a dot that blinks along. Lines are marked "said loudly" or "said quietly".
- **Lip-reading mode** (lips button at the top): for people who lip-read, often people who lost hearing later. Eyes stay on the speaker; the phone in your hand buzzes while their voice is sounding (voiced sounds found by pitch detection), stronger when loud, so you feel syllables, stress and word breaks that lips don't show. Captions stay hidden until "What did they say?", with "I got it / I missed it" to track practice.
- **Training lab** (`lab.html`, for building the product, linked at the bottom of Settings): machine learning for the lip-reading buzz. YAMNet (a neural network trained on AudioSet) turns each half second of sound into 521 scores; you record 8-second examples of each type of sound (talking, TV or music, dishes, traffic, fan...), and a softmax classifier is trained on those scores on the phone (transfer learning). It reports accuracy per type, what it mixes up and how often it would buzz with nobody talking, on recordings it did not learn from. Live view shows the type it hears. Switched on, lip-reading mode buzzes only while the type is Talking (the voice still sets the rhythm). Export/import the recordings and model. Only the sound model's scores are stored, never audio.
  The lab trains every part: Talking (lip-reading buzz), your own alert sounds, caption tags, everyday noise to leave alone, and (on this phone) how captions spell your name.
  The lab is behind a password. On first use the owner pastes a fine-grained GitHub token (Contents: read and write on this repository only) and picks a password; the token is encrypted with the password (AES-GCM, PBKDF2-SHA256 600k rounds) and stored on the site as `lab-key.json`. After that, every training (and slider change) is written to `voice-model.json` on the `pages` branch by itself, replacing the old one; Remove puts the "no training" placeholder back. The page is public, so the password is the real lock: without it the token can't be decrypted. Phones load the training when Sightline opens; training switched on in the lab on a phone takes its place there. Because the lab commits to `pages`, merge `origin/pages` before pushing code there.
- **Who is talking**: in a group, each line is labelled Voice A, Voice B... from the pitch and brightness of the voice while it was spoken (on the phone), and a new voice starts a new block. Labels appear once two voices are heard; tap one to name it ("Mom").
- **While you were away**: if the screen goes off or you switch apps while listening, coming back shows the alerts, name calls and talking you missed, with a button to jump to the captions from then.
- **Urgent alerts wait for you**: alarm, siren and glass keep buzzing and flashing every 8 seconds until "I've seen it". With a help contact in Settings, they also offer "Text Mom": the messages app opens with the alarm written in; you tap send.
- **Where sounds come from** (with Sightline glasses or any 2- or 4-channel microphone): alerts show a big arrow and "on your left / behind you", caption lines get an arrow, and voices on different sides count as different people. GCC-PHAT on the delay between the arms' microphones; 4 microphones also tell front from behind. A phone with one microphone shows no direction and Settings says so.
  Glasses-to-phone spec: four MEMS microphones (left front, left back, right front, right back; arms 14 cm apart, front and back 3 cm apart) into a 4-channel USB-C audio interface, in that channel order. "Swap left and right" fixes a reversed plug.
- **Night guard** (moon button): for sleeping. Black screen with a dim clock; listens only for alarm, siren, glass, baby and door, with captions off. An alert fills the screen with "I'm awake"; unanswered, it strobes (2 flashes a second, under the seizure limit) and buzzes nonstop after 30 s, and after 60 s offers to text the help contact and sends a "still not answered" notification.
- **Alerts on my watch**: every alert is also a notification (sent through the service worker; tapping it opens Sightline), so a watch paired with the phone buzzes. Urgent ones stay until dismissed.
- **Speech practice** (`speak.html`, linked in Settings → How people talk): for deaf and hard-of-hearing people who want to practise speaking, since they can't hear themselves. *Mouth shapes*: the front camera and MediaPipe Face Landmarker (blendshapes, on the phone) score your mouth against ah, ee, oo, oh, m/b/p and f/v with one plain tip ("push your lips forward more") and a lip outline; hold it a second and the phone buzzes. *Voice*: a loudness band (too quiet / easy to hear / too loud, measured above the room's quiet level), a live pitch line, a buzz while your voice is on, and whether each phrase went up (question) or down (statement). *Say it*: phrases, look-alike word pairs (bat/pat, fan/van) and questions; speech recognition shows which words a listener would understand, in green or marked. Progress stays on the phone. It says plainly that it's a helper, not a speech therapist, and that speaking is a choice.
- **Field test** (`test.html`, Settings → About): measures the app with real people. Caption accuracy: a helper reads ten everyday sentences in a chosen room (quiet, TV on, 2+ m away, other people talking) and it counts the words right. Sound alerts: 10-second trials where a tester plays a real sound; it uses the app's sound model and alert rules, and records hits, delay and wrong alerts, plus "nothing" trials for false alerts. Tester ratings and comments. Results stay on the phone; download a CSV or copy a summary for the write-up. Tester codes, not names.
- **For judges and the stage**: `pitch.html` (one page: the problem, app screens, how the AI works with a model card, field-test results as charts, QR codes), `slides.html` (10 slides, arrow keys, N for speaker notes, F for full screen), `report.html` (letter-size template for the submission PDF, with dashed boxes the team writes itself), `qa.html` (28 likely judge questions to practise). Field-test results reach the pitch page through "Send results to the site" on the field test page (lab password; scores only, comments only if ticked). Diagram, QR codes, screenshots: `media/`.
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
- Captions use the browser's speech service by default. In Chrome the audio goes to Google to become words; on iPhone, Safari uses Apple's. The welcome screens say this. With private captions on, speech becomes words on the phone and nothing is sent.
- Linked phones send caption lines (text only, never audio) straight to each other, encrypted. A public relay only helps phones in the same room code find each other.

## Run it

```
npm run serve        # then open http://localhost:8765
```

The microphone needs `https://` or `localhost`.

## Test it

```
npm install
npm test             # 59 unit tests for the core logic
npm run e2e          # 174 checks in real Chrome (phone-sized, fake microphone); screenshots in test-output/
npm run e2e:demo     # 59 more: private captions on real recorded speech (tests/audio/speech.wav through a fake
                     # microphone, downloads the 40 MB model), linked phones, catch me up, field test, judge pages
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
