# Sightline and the 2027 Presidential SI Challenge

**New name (December 15): the project is now called Sightline** ("see every voice in the room"). The web address, rubberly.github.io/echolens, and the GitHub repository keep the old name.

## December 15 update: the 2027 rules are out, and projects are due December 23

The 2027 Guidebook (dated October 2026) and the rules are posted on the ORISE Challenge site. **They change the plan below**, which was written from last year's rules.

| | 2027 rule | Source |
|---|---|---|
| Registration | Closes **Friday December 18, 2026, 5:00 pm ET**. The Team Leader registers and **uploads a signed parental consent and media release form for each student** | Guidebook p. 7; rules page |
| Submission | Due **Wednesday December 23, 2026, 5:00 pm ET**, uploaded by the Team Leader in the registration portal | Guidebook pp. 7, 15 |
| Team | 1 to 4 students in grades 9-12, plus a Team Leader | Guidebook p. 7 |
| Team Leader | 21 or older; a full-time teacher (public, private or homeschool, school email), a leader of an approved community group, or an NSF grant lead. A parent is not enough on their own | Guidebook p. 9 |
| Tracks | **Standard** (a school or community challenge) or **Trailblazer** (must have nationwide impact and be novel, with an eligibility check) | Requirements page; Guidebook p. 25 |
| PDF | One PDF: a title page plus at most 10 pages, at most **30 MB**, 12-point type or larger | Requirements page |
| PDF sections | Title page (title, team members with school and grade, Team Leader's school or group, video link), Summary (1 page max), The Objective, The Solution, Safety, Learning Achievements, Next Steps, References and Acknowledgements. Trailblazer adds Research Supporting the Novel Approach | Requirements page |
| Video | One video, at most 4 minutes (judges stop at 4:00), at most 300 MB, filmed horizontally, link opens with no password. It can be filmed and edited by someone else, but its subjects and content must be made by the team | Guidebook p. 23 |
| Originality | All content made for the Challenge after August 1, 2026 | Requirements page |
| Rounds | State champions announced February 11-15, 2027; regional online presentations March 4 to April 8; national event in Washington, DC, June 6-9 | Guidebook p. 15 |
| Help | Online office hours for registered teams on December 16 and 21 at 7 pm ET (students come with their Team Leader); questions to SI.Challenge@doe.gov | Guidebook pp. 7, 15 |

**Standard track scoring (100 points):** objective definition and relevance 10; SI solution 20 (second tie-break); research and accuracy 15; safety 10; process and learning 15; use and validation of SI concepts 10; originality and creativity 10 (first tie-break); video quality 10.

**Trailblazer scoring:** research supporting novelty 15 (first tie-break); challenge definition and national relevance 10; SI solution 20 (second tie-break); process and learning 15; use and validation 20; safety 10; video 10. It also has a pass/fail check that the project is original and national.

**Which track:** the team decides. Standard is the safer choice: Sightline fits "a challenge impacting students, their families, or their communities", and there is no pass/fail gate. Trailblazer gives more points for validation, but the team would have to prove the approach is new compared with apps like Live Transcribe and Ava, and fail the gate if judges disagree. The report template switches between the two.

**Gone since last year:** the "relevance to the Administration" criterion and the separate 500-word narrative. The whole PDF is now the team's proposal, so the team still writes it in their own words and cites every tool, including AI assistants.

Sources: orise.orau.gov/si-challenge (Guidebook PDF, Rules, Requirements and Deliverables), si.gov/initiatives/presidential-challenge.

### Day-by-day plan to December 23

| Day | What | Who |
|---|---|---|
| Tue Dec 15 | Confirm the Team Leader qualifies. Print parental consent and media release forms from the registration portal | Team Leader |
| Wed Dec 16 | Get the consent forms signed and **register at si.gov with them uploaded** (closes Friday 5 pm ET; registering early also opens the 7 pm ET office hours). Pick the track | Team Leader, parents |
| Thu Dec 17 | Run the field test with at least 5 testers (permission form in the kit) | Team |
| Fri Dec 18 | Registration closes at 5 pm ET: last chance. Film the video (shot list in the kit; screen clips are ready to drop in) | Team |
| Sat-Sun Dec 19-20 | Write every dashed box in report.html. Edit the video and upload it; check the link opens signed out | Team |
| Mon Dec 21 | Print the report to PDF. Run `python tools/check-pdf.py Sightline.pdf` and fix everything it lists. Optional: 7 pm ET office hours | Team |
| Tue Dec 22 | Team Leader reads the final PDF and opens the video link on another computer | Team Leader |
| Wed Dec 23 | **Upload by 5 pm ET**, ideally in the morning | Team Leader |

---

*Everything below was written on December 12-14 from last year's rules. Where it disagrees with the table above, the table above wins.*

This plan was written on December 12, 2026. Check it against the official rules when they come out.

## Dates and rules: what is known

- **Registration closes December 18, 2026** (si.gov: "Registration for the 2027 Presidential SI Challenge is open through December 18, 2026"). Sign up at si.gov.
- The 2027 rules, deadlines and scoring guide are not posted in a readable form yet. Last year's (2025-26 Presidential AI Challenge) guidebook is the best guide, and the plan below follows it:
  - **High school team:** 1 to 4 students in grades 9-12, plus a Supervising Adult (teacher, parent or community member). The adult collects the consent forms and registers the team.
  - **Track II (Technical/implementation):** build an AI solution to a community problem. Sightline is a Track II project.
  - **Submission:** one PDF, at most 10 pages and 50 MB, in 12-point type or larger. It must include a **team-authored narrative of at least 500 words** that "cites any tools and primary sources used" for the project and for writing the narrative. It must also link to **one video of at most 4 minutes** (filmed horizontally).
  - Last year's projects were due January 20, 2026. Expect a similar date and plan to be done by early January.

## How Track II was scored (100 points) and where Sightline stands

| Criterion | Points | What Sightline already has | What the team still has to do |
|---|---|---|---|
| Problem identification and impact | 10 | PROBLEM-STATEMENT.md: WHO figures, who it's for, needs mapped to features | Add **local** facts: deaf and hard-of-hearing people in your town or county, a local school's program for deaf and hard-of-hearing students, and a person or organization who told you about the problem |
| Relevance to the President and his Administration (first tie-break) | 10 | A K-12 team building and testing its own SI tools for a real community problem | Read the September 29, 2026 executive order ("Inaugurating the Era of Super Intelligence") and the Challenge announcement, then explain the connection **in your own words** |
| Technical implementation (second tie-break) | 20 | Whisper speech-to-text running privately on the phone, YAMNet sound AI (521 sound types) with transfer learning, linked phones (WebRTC), a conversation recap, MediaPipe face landmarks for speech practice, direction finding (GCC-PHAT) from the glasses' microphones, voice prints, a PWA that works offline, CAD for the glasses, sound training made from generated sounds, automatic home training, captions for files and calls, 74 unit tests and 299 browser checks | One clear diagram: microphones → phone → AI models → captions, alerts and arrows. Name each model and what it does. |
| Process and development | 15 | 41 commits from December 8 to 14, each one a feature or a fix | Write up 3 or 4 real setbacks and what you changed (see "Setbacks to write about" below). Include screenshots of early and late versions. |
| Use of AI and validation | 15 | **Field test page** (test.html): words right per room, sounds caught and how fast, false alerts, tester ratings. Automated tests. The training lab reports accuracy on recordings it didn't learn from. | **Run the field test with real people.** Aim for at least 5 testers and 4 rooms, and include deaf or hard-of-hearing testers if you can (through a local Deaf organization or school program, with consent). Report the real numbers, including the bad ones. |
| Originality and creativity | 10 | Linked phones (a phone near each speaker, lines arrive with names, typed replies go back), private on-phone captions, catch me up, direction arrows from glasses microphones, a night guard, camera speech practice | Say in one sentence what no other caption app does |
| Supporting narrative (at least 500 words) | 10 | README.md and PROBLEM-STATEMENT.md as source material | Write it **yourselves**: purpose, how you built it, the AI used, community impact, next steps. Cite every tool, including AI assistants. |
| Presentation and media quality | 10 | Judges can try the app and the 45-second demo in any browser with no hardware, and link two phones on the spot | Film the 4-minute video (shot list below). Put the live links in the PDF. |

Links for the PDF:
- App: https://rubberly.github.io/echolens/
- 45-second demo: https://rubberly.github.io/echolens/?demo=1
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
| 0:45-1:15 | The same class with Sightline: link the teacher's phone, lines arrive with her name, the deaf student types a reply that shows on the teacher's phone, then "Catch me up" after looking away |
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

## Before you submit: checklist (2027 rules)

- [ ] The Team Leader qualifies (21+, full-time teacher, approved community group leader, or NSF grant lead)
- [ ] Signed parental consent and media release for every student, uploaded at registration
- [ ] Team Leader registers the team at si.gov by **December 18, 5:00 pm ET**
- [ ] Track chosen: Standard or Trailblazer
- [ ] Field test with real testers (test.html), each with a signed permission form; CSV downloaded
- [ ] Local facts checked (data.census.gov table S1810 for your county) and a local contact named
- [ ] Every dashed box in report.html written by the team, in your own words
- [ ] Every tool and source cited, including AI assistants and what they were used for
- [ ] Video: 4 minutes at most, 300 MB at most, horizontal, link opens with no password, its link on the title page
- [ ] PDF: title page + 10 pages at most, 30 MB at most, 12-point type or larger; `python tools/check-pdf.py` says READY
- [ ] Uploaded by the Team Leader by **December 23, 5:00 pm ET**

## Presentation kit (built December 12, 2026)

- Project page for judges: https://rubberly.github.io/echolens/pitch.html
- Slides (N for speaker notes, F for full screen): https://rubberly.github.io/echolens/slides.html
- PDF template, with dashed boxes the team writes itself: report.html (taken down Dec 26; a copy is in the kit folder, taken-down-pages)
- Judge question practice: qa.html (taken down Dec 26; a copy is in the kit folder, taken-down-pages)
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
- **Training inside the app** (Dec 13): tap the Sightline logo 10 times, enter the lab password, and the training lab opens in the app, already unlocked. What you train is switched on in that app at once and still sent to every phone.

## Added December 14, 2026: for Deaf life

- **Train my home** (Settings → Alerts): anyone, no password. Press "Yes, listen and train my home" and it listens for 1, 3 or 5 minutes: the sound AI names every half second (talking, TV, fan, doorbell...) and that becomes the training, on the phone. Recording each sound by hand is still there. Urgent alerts are never held back by training. The training lab has the same "Train it for me".
- **Lab password without GitHub**: the lab password is stored only as a salted hash (lab-lock.json); each phone asks once. Training goes to linked phones directly, and they are asked before using it.
- **Sound training made without recording anyone** (`tools/gen-sounds.mjs`, `tools/train-generated.mjs`): recipes make thousands of varied sounds (smoke alarms, sirens and horns, doorbells and knocks, phone rings, music, fans, appliances, traffic, typing, footsteps, dishes) with random rooms and background noise; talking comes from generated voices. They go through the app's own YAMNet, and the classifier is trained and tested on sounds it never heard. Results: 56 of 60 held-out test sounds caught (built-in rules 31), talking heard 98% with 0% false talking; on the accuracy lab's separate test sounds, **8 of 12 caught (built-in rules alone: 3)**, false alerts unchanged. This is now the site's training (voice-model.json). **Dec 18:** a beeping-alarm check (one steady 1.7-4.6 kHz tone switching on and off, `BeepDetector` in core.js) raised alarms to 4 of 4 and the total to **11 of 12**, false alerts still 1 of 6. It also listens for low-tone 520 Hz square-wave smoke alarms (made for deep sleepers and hard-of-hearing people): with one added to the lab, **13 of 14**, alarms 6 of 6, false alerts 1 of 6. Tested on made-up beeps only. **To test a real one:** Settings > Night guard > Test with my smoke alarm, then press the alarm's test button; it says whether it caught it and after how many seconds. Do it with 2-3 real alarms (home, school with permission) at a few distances and put the results in your report.
- **Sign language help** (Settings → Sign language): English idioms and hard words explained under the captions ("take a rain check" means: do it another time); Interpreter and Emergency cards; links to ADA rights, FCC Video Relay Service, RID and free ASL lessons. **No signing avatar, on purpose**: computer signing isn't good enough, and Deaf organizations have warned against avatars. If a Deaf signer records short videos (alerts, cards, common signs), the app can show real signing.
- **Text 911** on urgent alerts and in night guard, with a message saying you're Deaf, what was heard, and room for your address.
- **Honest night guard**: the app says it isn't a smoke alarm (a web app can't listen when the phone locks), warns with a notification when it was paused, and points to strobe and bed-shaker alarms (Red Cross, USFA).
- **Captions for videos, calls and recordings** (Settings → Captions): a voicemail, a lecture or a video file, or a computer's shared sound (a video call, a tab), captioned privately with times; save or copy.

Talking points for the "Use of AI" section: the team used AI to make its own training data (generated sounds and voices), used a second AI (YAMNet) to label sounds automatically, and measured the result on sounds the model never saw, against the built-in rules. Say plainly that made-up sounds aren't real ones, and add real recordings in the accuracy lab ("Add real recordings") before the deadline if you can.

## The submission kit (December 14)

Everything the team needs is in the `Sightline-Challenge-Kit` folder (see its README): the report template, slides, project page and judge questions as PDFs, screenshots of the app's screens, the diagram, QR codes, the accuracy results, the video shot list, a sources-and-tools list to cite, and the checklist. The parts the rules say the team must write (the narrative, the problem in your community, the connection to the executive order, setbacks in your own words) are left as dashed boxes for you.

## December 15: the 2027 rules, and the rest of the kit

- The report template (report.html) now follows the 2027 sections: title page, Summary, Objective, Solution, Safety, Learning Achievements, Next Steps, References. It has a Standard / Trailblazer switch. It prints as 11 pages (title + 10).
- `tools/check-pdf.py` checks the final PDF: pages, size, 12-point text, required sections, unfilled boxes, video link, and every link.
- `tools/record-broll.mjs` records 1920x1080 screen clips of the live site for the video.
- `docs/tester-consent.html` is a permission form for field testers (and parents of testers under 18).
