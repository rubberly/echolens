# EchoLens and the 2027 Presidential SI Challenge

This plan was written on December 12, 2026. Check it against the official rules when they come out.

## Dates and rules: what is known

- **Registration closes December 18, 2026** (si.gov: "Registration for the 2027 Presidential SI Challenge is open through December 18, 2026"). Sign up at si.gov.
- The 2027 rules, deadlines and scoring guide are not posted in a readable form yet. Last year's (2025-26 Presidential AI Challenge) guidebook is the best guide, and the plan below follows it:
  - **High school team:** 1 to 4 students in grades 9-12, plus a Supervising Adult (teacher, parent or community member). The adult collects the consent forms and registers the team.
  - **Track II (Technical/implementation):** build an AI solution to a community problem. EchoLens is a Track II project.
  - **Submission:** one PDF, at most 10 pages and 50 MB, in 12-point type or larger. It must include a **team-authored narrative of at least 500 words** that "cites any tools and primary sources used" for the project and for writing the narrative. It must also link to **one video of at most 4 minutes** (filmed horizontally).
  - Last year's projects were due January 20, 2026. Expect a similar date and plan to be done by early January.

## How Track II was scored (100 points) and where EchoLens stands

| Criterion | Points | What EchoLens already has | What the team still has to do |
|---|---|---|---|
| Problem identification and impact | 10 | PROBLEM-STATEMENT.md: WHO figures, who it's for, needs mapped to features | Add **local** facts: deaf and hard-of-hearing people in your town or county, a local school's program for deaf and hard-of-hearing students, and a person or organization who told you about the problem |
| Relevance to the President and his Administration (first tie-break) | 10 | A K-12 team building and testing its own SI tools for a real community problem | Read the September 29, 2026 executive order ("Inaugurating the Era of Super Intelligence") and the Challenge announcement, then explain the connection **in your own words** |
| Technical implementation (second tie-break) | 20 | Whisper speech-to-text running privately on the phone, YAMNet sound AI (521 sound types) with transfer learning, linked phones (WebRTC), a conversation recap, MediaPipe face landmarks for speech practice, direction finding (GCC-PHAT) from the glasses' microphones, voice prints, a PWA that works offline, CAD for the glasses, sound training made from generated sounds, automatic home training, captions for files and calls, 74 unit tests and 299 browser checks | One clear diagram: microphones → phone → AI models → captions, alerts and arrows. Name each model and what it does. |
| Process and development | 15 | 41 commits from December 8 to 14, each one a feature or a fix | Write up 3 or 4 real setbacks and what you changed (see "Setbacks to write about" below). Include screenshots of early and late versions. |
| Use of AI and validation | 15 | **Field test page** (test.html): words right per room, sounds caught and how fast, false alerts, tester ratings. Automated tests. The training lab reports accuracy on recordings it didn't learn from. | **Run the field test with real people.** Aim for at least 5 testers and 4 rooms, and include deaf or hard-of-hearing testers if you can (through a local Deaf organization or school program, with consent). Report the real numbers, including the bad ones. |
| Originality and creativity | 10 | Linked phones (a phone near each speaker, lines arrive with names, typed replies go back), private on-phone captions, catch me up, direction arrows from glasses microphones, a night guard, camera speech practice | Say in one sentence what no other caption app does |
| Supporting narrative (at least 500 words) | 10 | README.md and PROBLEM-STATEMENT.md as source material | Write it **yourselves**: purpose, how you built it, the AI used, community impact, next steps. Cite every tool, including AI assistants. |
| Presentation and media quality | 10 | Judges can try the app and the 20-second demo in any browser with no hardware, and link two phones on the spot | Film the 4-minute video (shot list below). Put the live links in the PDF. |

Links for the PDF:
- App: https://rubberly.github.io/echolens/
- 20-second demo: https://rubberly.github.io/echolens/?demo=1
- Project page: https://rubberly.github.io/echolens/pitch.html
- Field test: https://rubberly.github.io/echolens/test.html
- Accuracy lab (words right, fairness across voices, alert catch rate): https://rubberly.github.io/echolens/accuracy.html
- Speech practice: https://rubberly.github.io/echolens/speak.html

## Three things no other caption app does together

1. **Link phones.** Caption apps fail at a distance and can't tell who is talking. A phone near each speaker fixes both: every line arrives with a name, and the deaf student's typed answer shows on the teacher's phone. Try it with two phones and one room code.
2. **Private captions.** A speech AI (Whisper) runs on the phone: nothing is sent to anyone, and it works with no internet.
3. **Catch me up.** A deaf student who looks down to take notes can't read lips or captions at the same moment, so they miss what comes next. One tap shows what they were asked, the dates and things to bring, and the main points.

## Video shot list (4 minutes, filmed horizontally)

| Time | Shot |
|---|---|
| 0:00-0:20 | A classroom with the sound off: the teacher talking across the room, a classmate asking a question. Text on screen: "This is class, if you're deaf." |
| 0:20-0:45 | The problem: the WHO numbers, your local angle, why your team cares |
| 0:45-1:15 | The same class with EchoLens: link the teacher's phone, lines arrive with her name, the deaf student types a reply that shows on the teacher's phone, then "Catch me up" after looking away |
| 1:15-2:10 | The real app on a phone in a real room: captions, a real doorbell alert, someone saying the user's name, night guard, a watch buzzing |
| 2:10-2:40 | How the AI works: the sound model, training a home's own doorbell in the lab, the face model in speech practice. Use your diagram. |
| 2:40-3:15 | Validation: your field-test numbers and one or two quotes from testers |
| 3:15-3:40 | The glasses: the CAD model, the 3D print, where the four microphones go |
| 3:40-4:00 | What's next, and the honest limits: private captions are a second or two slower, recaps pick lines rather than understand them, not a safety device |

## Setbacks to write about (they really happened)

- **The training file broke the app.** Pasting the trained model onto line 2 of a file made it invalid. The fix was a reader that accepts a messy file, and then automatic sending so nobody has to paste anything.
- **Keeping the training lab safe on a public website.** Anyone can see the page, so the GitHub key is encrypted with a password (AES-GCM, 600,000 rounds of PBKDF2) and only unlocked in the browser.
- **Testing direction finding.** The first tests fed the same sound to every microphone, and the code rightly rejected it as impossible. Realistic tests give each microphone its own noise, as real microphones have.
- **Small screens.** A new button pushed the top bar off a 390-pixel phone, so the name hides on narrow screens.
- **A voice scored 0%.** In the accuracy lab one computer voice got almost nothing right. The cause was Whisper repeating a phrase in a loop ("we know that we know that..."), 445 wrong words from one clip. Repeated loops are now cut back to one, and the score came out at 93% overall.
- **The smoke alarm got no training.** Training kept only the loudest moments of short sounds, but a smoke alarm or siren is loud the whole time, so it kept none of them. Steady sounds are now kept, and the catch rate went from 46 to 56 of 60 test sounds.
- **The website served empty files.** After one update GitHub Pages sent 8 files back empty, so the app broke for everyone. Now every file is checked on the live site after each update.
- **No GitHub key for the lab.** Sending training through GitHub needed a secret key. The team chose a password lock stored only as a salted hash, with training shared phone to phone instead.

## Before you submit: checklist

- [ ] Supervising Adult registers the team at si.gov by **December 18**
- [ ] Field test with real testers (test.html), with the CSV downloaded
- [ ] Ask testers if you may quote them (adults, or a parent for under-18s)
- [ ] Local facts and a local contact for the problem section
- [ ] Narrative of at least 500 words, written by the team, citing every tool and source, including any AI assistants used
- [ ] Architecture diagram
- [ ] Video of at most 4 minutes, filmed horizontally, linked in the PDF
- [ ] PDF of at most 10 pages and 50 MB, 12-point type or larger, with all links working
- [ ] Recheck everything here against the official 2027 rules when they are published

## Presentation kit (built December 12, 2026)

- Project page for judges: https://rubberly.github.io/echolens/pitch.html
- Slides (N for speaker notes, F for full screen): https://rubberly.github.io/echolens/slides.html
- PDF template, with dashed boxes the team writes itself: https://rubberly.github.io/echolens/report.html
- Judge question practice: https://rubberly.github.io/echolens/qa.html
- App screenshots for the PDF and slides: `media/screen-link.jpg`, `media/screen-recap.jpg`, `media/screen-private.jpg`.
- Field-test results reach the pitch page and the report through "Send results to the site" on the field test page.

## Added December 13, 2026: going past the requirements

- **Accuracy lab** (accuracy.html): Whisper scored on 50 recordings with known words (10 sentences × 5 voices) in three rooms (quiet, fan noise at 10 dB, other people talking at 5 dB), as word accuracy (100% minus word error rate). Also time to caption, a sound-alert test (catch rate, false alerts) and an out-loud test of the browser speech service. Results download as CSV/JSON; the last full run (media/eval/results.json) shows on the project page. Use it in the "Use of AI and validation" section, next to the field test with real people.
- **Fairness check**: the same test by voice, with the gap between the best and worst voice. The test voices are computer voices (two Chinese voices reading English stand in for an accent); record real testers in "Add a voice" and report their numbers too.
- **Translate captions** (Settings → Translate captions into): Chrome's built-in translator, on the device. The translation is the caption; the original is shown small under it. Needs Chrome or Edge 138+ on a computer.
- **Class notes** (Catch me up → Save class notes): the recap and every line as a page to keep or print.
- **Spanish screens** (Settings → App language, or "Español" on the home page). Captions are never changed.
- **Every language** (Dec 13): 90 speech languages and 77 translation languages; each caption line's language is detected (Chrome's on-device language detector), so a linked phone in another language is translated too.
- **Better speech recognition** (Dec 13): private captions use Whisper base when the device has a graphics card (WebGPU): 93% of words right (was 90%), 83% with other people talking (was 75%), 1.8 s per sentence (was 3.6 s), voice gap 12 points (was 15). Whisper's repeat loops ("we know that we know that...") are cut back to one. The speech service gets your names as hints in newer Chrome.
- **Training inside the app** (Dec 13): tap the EchoLens logo 10 times, enter the lab password, and the training lab opens in the app, already unlocked. What you train is switched on in that app at once and still sent to every phone.

## Added December 14, 2026: for Deaf life

- **Train my home** (Settings → Alerts): anyone, no password. Press "Yes, listen and train my home" and it listens for 1, 3 or 5 minutes: the sound AI names every half second (talking, TV, fan, doorbell...) and that becomes the training, on the phone. Recording each sound by hand is still there. Urgent alerts are never held back by training. The training lab has the same "Train it for me".
- **Lab password without GitHub**: the lab password is stored only as a salted hash (lab-lock.json); each phone asks once. Training goes to linked phones directly, and they are asked before using it.
- **Sound training made without recording anyone** (`tools/gen-sounds.mjs`, `tools/train-generated.mjs`): recipes make thousands of varied sounds (smoke alarms, sirens and horns, doorbells and knocks, phone rings, music, fans, appliances, traffic, typing, footsteps, dishes) with random rooms and background noise; talking comes from generated voices. They go through the app's own YAMNet, and the classifier is trained and tested on sounds it never heard. Results: 56 of 60 held-out test sounds caught (built-in rules 31), talking heard 98% with 0% false talking; on the accuracy lab's separate test sounds, **8 of 12 caught (built-in rules alone: 3)**, false alerts unchanged. This is now the site's training (voice-model.json).
- **Sign language help** (Settings → Sign language): English idioms and hard words explained under the captions ("take a rain check" means: do it another time); Interpreter and Emergency cards; links to ADA rights, FCC Video Relay Service, RID and free ASL lessons. **No signing avatar, on purpose**: computer signing isn't good enough, and Deaf organizations have warned against avatars. If a Deaf signer records short videos (alerts, cards, common signs), the app can show real signing.
- **Text 911** on urgent alerts and in night guard, with a message saying you're Deaf, what was heard, and room for your address.
- **Honest night guard**: the app says it isn't a smoke alarm (a web app can't listen when the phone locks), warns with a notification when it was paused, and points to strobe and bed-shaker alarms (Red Cross, USFA).
- **Captions for videos, calls and recordings** (Settings → Captions): a voicemail, a lecture or a video file, or a computer's shared sound (a video call, a tab), captioned privately with times; save or copy.

Talking points for the "Use of AI" section: the team used AI to make its own training data (generated sounds and voices), used a second AI (YAMNet) to label sounds automatically, and measured the result on sounds the model never saw, against the built-in rules. Say plainly that made-up sounds aren't real ones, and add real recordings in the accuracy lab ("Add real recordings") before the deadline if you can.

## The submission kit (December 14)

Everything the team needs is in the `EchoLens-Challenge-Kit` folder (see its README): the report template, slides, project page and judge questions as PDFs, screenshots of the app's screens, the diagram, QR codes, the accuracy results, the video shot list, a sources-and-tools list to cite, and the checklist. The parts the rules say the team must write (the narrative, the problem in your community, the connection to the executive order, setbacks in your own words) are left as dashed boxes for you.
