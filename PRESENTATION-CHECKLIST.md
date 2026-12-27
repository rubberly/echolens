# Sightline presentation checklist

Goal: make the Presidential SI Challenge entry (PDF, 4-minute video, live judge questions) feel unforgettable.
**[Claude]** = Claude can build or do it. **[Team]** = only the team can do it: judges score the team's own work, voice and testing.
Written December 12, 2026 after a walkthrough of the live site in Chrome. Claude's items were built the same day:

| What | Where |
|---|---|
| 45-second demo (no microphone needed) | https://rubberly.github.io/echolens/?demo=1 |
| Pitch page for judges | https://rubberly.github.io/echolens/pitch.html |
| Slides with speaker notes (N for notes, F for full screen) | https://rubberly.github.io/echolens/slides.html |
| PDF template (print, then "Save as PDF") | report.html (taken down Dec 26; a copy is in the kit folder, taken-down-pages) |
| Judge question practice (28 questions) | qa.html (taken down Dec 26; a copy is in the kit folder, taken-down-pages) |
| Diagram, QR codes, app screenshots | `media/` |
| Sending field-test results to the pitch page | Field test page, under Results (needs the lab password) |

## A. The mall simulation was removed (December 12)

The team asked to take the 3D mall out and put the effort into the app itself. Its fixes, tour mode, split screen and recordings went with it. Instead, Claude added three features aimed at the judges' hardest questions (privacy, distance, "who said that?"):

- [x] **[Claude]** **Private captions**: Whisper runs on the phone, nothing is sent anywhere, works offline. Tested with real recorded speech through a fake microphone.
- [x] **[Claude]** **Link phones**: a phone near each speaker; lines arrive with names; typed replies go back; the same words heard twice show once. Tested between two real browsers over the internet.
- [x] **[Claude]** **Catch me up**: questions to you, plans and times, main points, from the captions; also on the "While you were away" card.
- [x] **[Claude]** New app screenshots for the pitch page, slides and report (`media/screen-*.jpg`).
- [ ] **[Team]** Try linking two real phones in a real classroom, and put what happened in the write-up.

## B. Wow moments for the video and the live demo

- [x] **[Claude]** An animated architecture diagram (SVG): microphones → phone → YAMNet, speech-to-text and direction → captions, alerts and arrows. Usable in the PDF, the video and the slides.
- [ ] **[Team]** Live demo for the judges: hand one judge a phone, start a room, read the code out, and talk. Their phone shows your words with your name.
- [ ] **[Team]** Film the real app in a real room: a teacher's phone linked to a student's, a doorbell ringing, someone calling the user's name, the phone buzzing, a watch lighting up.
- [ ] **[Team]** A 3D-printed glasses frame in hand on camera, even if unfinished.

## C. A pitch page to link in the PDF

- [x] **[Claude]** `pitch.html`: one scrolling page for judges. The problem in one sentence, a "try it" button for the demo, the field-test numbers as charts, how the AI works, honest limits, and links. This is the one link to put at the top of the PDF.
- [x] **[Claude]** Results charts that read the field-test CSV, so real numbers turn into clean charts for the PDF and slides.
- [x] **[Claude]** QR codes to the app, the demo and the project page for slides and posters.

## D. Proof: the 15 points for AI and testing

- [ ] **[Team]** Run the field test with at least 5 people, in 4 kinds of room. Try to include deaf or hard-of-hearing testers, through a local Deaf organization or school program, with consent.
- [ ] **[Team]** Keep the bad numbers too. "It caught 9 of 10 doorbells but only 3 of 10 knocks, so we…" scores better than a perfect claim.
- [ ] **[Claude]** After the first results come in, fix what they reveal (for example, tune alert levels for a sound it missed) and re-test. Then the write-up can show a before-and-after cycle, which the process criterion rewards.
- [x] **[Claude]** A "model card" section: what each AI model is, what it was trained on, where it fails, and what data leaves the phone.

## E. The live judge questions (regionals)

- [x] **[Claude]** A practice sheet of the 25 hardest likely questions, each with a short, true answer and where in the code to look. Examples: "How does it know direction?", "What if two people talk at once?", "Why not just use Live Transcribe?", "What did the AI write versus you?"
- [x] **[Claude]** Quiz the team on it: the practice page asks each question, shows the answer on request and keeps score.
- [ ] **[Team]** Every team member can explain the sound AI, the direction arrows and the privacy design in their own words, without notes.
- [ ] **[Team]** Be open about using an AI coding assistant, and cite it, as the rules require. Show what the team decided, tested and changed.

## F. Slides and PDF

- [x] **[Claude]** A 6-minute slide deck for live rounds: hook, problem, demo, how it works, proof, impact, next steps. Include speaker notes the team rewrites in its own voice.
- [x] **[Claude]** A PDF layout template in the 2027 sections (title page + 10 pages, 30 MB, 12-point type or larger) with the diagram, tables and links, and a dashed box for everything the team must write; plus tools/check-pdf.py to check the final PDF.
- [ ] **[Team]** Every dashed box in the report (summary, motivation, roles, what you learned, testing, next steps, AI tools used), in your own words.

## G. Stage safety

- [x] **[Claude]** Make sure the app and the slides work with no Wi-Fi after one visit (the service worker caches them), and test that in Chrome offline mode.
- [x] **[Claude]** A backup video of the full demo, in case anything fails live.
- [ ] **[Team]** Bring a charged phone, a cable, and the backup video on a USB stick.

## H. Deadlines

- [ ] **[Team]** **The Team Leader registers the team at si.gov, with signed parental consent forms uploaded, by December 18, 2026, 5:00 pm ET.**
- [ ] **[Team]** Field-test data by December 18.
- [ ] **[Team]** **PDF and video link uploaded by December 23, 2026, 5:00 pm ET** (2027 Guidebook). See the day-by-day plan in CHALLENGE.md.
