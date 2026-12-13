# EchoLens presentation checklist

Goal: make the Presidential SI Challenge entry (PDF, 4-minute video, live judge questions) feel unforgettable.
**[Claude]** = Claude can build or do it. **[Team]** = only the team can do it: judges score the team's own work, voice and testing.
Written December 12, 2026 after a walkthrough of the live site in Chrome.

## A. Fixes found in the Chrome walkthrough (do first)

- [ ] **[Claude]** In the mall, the caption panel sits over the speaker's face and mouth, which is the one thing a lip-reader needs. Move captions to the bottom edge, the way the glasses show them, and nudge them aside when a talking face is behind them.
- [ ] **[Claude]** The reply hint ("Your answer…") is pale text on a pale floor and hard to read. Put it on a dark pill.
- [ ] **[Claude]** People are tiny in the wide view. With the glasses on, show a small glowing ring under whoever is talking, so viewers see who the caption belongs to.
- [ ] **[Claude]** Add a faint glasses-lens frame around the view when the glasses are on, so "glasses on" reads instantly on video.
- [ ] **[Claude]** Check the mall on a real phone (touch walking, speed). It runs at 60 fps on desktop Chrome.

## B. Wow moments for the video and the live demo

- [ ] **[Claude]** **Tour mode** (`sim.html?tour`): a hands-free 90-second walk with a scripted camera, which the team can screen-record. No fumbling with the controls on stage.
- [ ] **[Claude]** **Split screen**: the same moment side by side, with glasses off on the left (silent lips) and glasses on on the right (captions and arrows). This is the strongest single image for the video's first 20 seconds.
- [ ] **[Claude]** Freeze-frame callouts in tour mode ("Voice A → Maya", "arrow: behind you", "fire alarm → exit"), so judges see each feature named as it happens.
- [ ] **[Claude]** Automatic footage: record tour mode and the app demo to MP4 with Puppeteer at 1080p, ready for the editor. The team's narration goes on top.
- [ ] **[Claude]** An animated architecture diagram (SVG): microphones → phone → YAMNet, speech-to-text and direction → captions, alerts and arrows. Usable in the PDF, the video and the slides.
- [ ] **[Team]** Film the real app in a real room: a doorbell ringing, someone calling the user's name, the phone buzzing, a watch lighting up. Real footage beats any simulation.
- [ ] **[Team]** A 3D-printed glasses frame in hand on camera, even if unfinished.

## C. A pitch page to link in the PDF

- [ ] **[Claude]** `pitch.html`: one scrolling page for judges. The problem in one sentence, a "try it" button for the mall, the field-test numbers as charts, how the AI works, honest limits, and links. This is the one link to put at the top of the PDF.
- [ ] **[Claude]** Results charts that read the field-test CSV, so real numbers turn into clean charts for the PDF and slides.
- [ ] **[Claude]** A QR code to the mall simulation for slides and posters.

## D. Proof: the 15 points for AI and testing

- [ ] **[Team]** Run the field test with at least 5 people, in 4 kinds of room. Try to include deaf or hard-of-hearing testers, through a local Deaf organization or school program, with consent.
- [ ] **[Team]** Keep the bad numbers too. "It caught 9 of 10 doorbells but only 3 of 10 knocks, so we…" scores better than a perfect claim.
- [ ] **[Claude]** After the first results come in, fix what they reveal (for example, tune alert levels for a sound it missed) and re-test. Then the write-up can show a before-and-after cycle, which the process criterion rewards.
- [ ] **[Claude]** A "model card" section: what each AI model is, what it was trained on, where it fails, and what data leaves the phone.

## E. The live judge questions (regionals)

- [ ] **[Claude]** A practice sheet of the 25 hardest likely questions, each with a short, true answer and where in the code to look. Examples: "How does it know direction?", "What if two people talk at once?", "Why not just use Live Transcribe?", "What did the AI write versus you?"
- [ ] **[Claude]** Quiz the team on it: ask the questions and check the answers.
- [ ] **[Team]** Every team member can explain the sound AI, the direction arrows and the privacy design in their own words, without notes.
- [ ] **[Team]** Be open about using an AI coding assistant, and cite it, as the rules require. Show what the team decided, tested and changed.

## F. Slides and PDF

- [ ] **[Claude]** A 6-minute slide deck for live rounds: hook, problem, demo, how it works, proof, impact, next steps. Include speaker notes the team rewrites in its own voice.
- [ ] **[Claude]** A PDF layout template (at most 10 pages, 12-point type or larger) with a space for each criterion, the diagram, the charts and the links. The team writes the narrative itself.
- [ ] **[Team]** The narrative of at least 500 words, the local facts, and the connection to the executive order, in your own words.

## G. Stage safety

- [ ] **[Claude]** Make sure the mall and the app work with no Wi-Fi after one visit (the service worker caches them), and test that in Chrome offline mode.
- [ ] **[Claude]** A backup video of the full demo, in case anything fails live.
- [ ] **[Team]** Bring a charged phone, a cable, and the backup video on a USB stick.

## H. Deadlines

- [ ] **[Team]** **The Supervising Adult registers the team at si.gov by December 18, 2026.**
- [ ] **[Team]** Have the field-test data by early January.
- [ ] **[Claude + Team]** Have the video, PDF and pitch page done about a week before the submission deadline. Check that date in the official 2027 rules.
