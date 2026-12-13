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
| Technical implementation (second tie-break) | 20 | YAMNet sound AI (521 sound types) with transfer learning, speech-to-text, MediaPipe face landmarks for speech practice, direction finding (GCC-PHAT) from the glasses' microphones, voice prints, a PWA that works offline, CAD for the glasses, 57 unit tests and over 200 browser checks | One clear diagram: microphones → phone → AI models → captions, alerts and arrows. Name each model and what it does. |
| Process and development | 15 | 19 commits from December 8 to 12, each one a feature or a fix | Write up 3 or 4 real setbacks and what you changed (see "Setbacks to write about" below). Include screenshots of early and late versions. |
| Use of AI and validation | 15 | **Field test page** (test.html): words right per room, sounds caught and how fast, false alerts, tester ratings. Automated tests. The training lab reports accuracy on recordings it didn't learn from. | **Run the field test with real people.** Aim for at least 5 testers and 4 rooms, and include deaf or hard-of-hearing testers if you can (through a local Deaf organization or school program, with consent). Report the real numbers, including the bad ones. |
| Originality and creativity | 10 | Direction arrows from glasses microphones, a night guard, camera speech practice, and a mall walk that teaches hearing people what lip-reading is like | Say in one sentence what no other caption app does |
| Supporting narrative (at least 500 words) | 10 | README.md and PROBLEM-STATEMENT.md as source material | Write it **yourselves**: purpose, how you built it, the AI used, community impact, next steps. Cite every tool, including AI assistants. |
| Presentation and media quality | 10 | The mall simulation makes strong video footage, and judges can try it in a browser with no hardware | Film the 4-minute video (shot list below). Put the live links in the PDF. |

Links for the PDF:
- App: https://rubberly.github.io/echolens/
- Mall simulation: https://rubberly.github.io/echolens/sim.html
- Field test: https://rubberly.github.io/echolens/test.html
- Speech practice: https://rubberly.github.io/echolens/speak.html

## Why the mall simulation is worth it

Judges score media quality, originality and how clearly you show the problem. Most judges can hear, so they have never experienced the problem themselves. The simulation lets a judge feel it in two minutes:
1. With the glasses off, there is no sound. Their friend calls from behind and they never know. The "What did they say?" check shows how little lip-reading catches. The loudspeaker and the breaking glass simply never happened for them.
2. With the glasses on, the same walk has captions, a name for each voice, an arrow for every voice and sound, and an arrow to the exit when the fire alarm goes.

The summary at the end puts the two walks side by side. It is also your best video opening.

## Video shot list (4 minutes, filmed horizontally)

| Time | Shot |
|---|---|
| 0:00-0:20 | Mall simulation with the glasses off: mouths moving, total silence. Text on screen: "This is a mall if you're deaf." |
| 0:20-0:45 | The problem: the WHO numbers, your local angle, why your team cares |
| 0:45-1:15 | Turn the glasses on in the simulation: captions, "Voice A" becoming "Maya", the "behind you" arrow, the fire alarm with its arrow to the exit |
| 1:15-2:10 | The real app on a phone in a real room: captions, a real doorbell alert, someone saying the user's name, night guard, a watch buzzing |
| 2:10-2:40 | How the AI works: the sound model, training a home's own doorbell in the lab, the face model in speech practice. Use your diagram. |
| 2:40-3:15 | Validation: your field-test numbers and one or two quotes from testers |
| 3:15-3:40 | The glasses: the CAD model, the 3D print, where the four microphones go |
| 3:40-4:00 | What's next, and the honest limits: on-phone sound AI, captions use the browser's speech service, not a safety device |

## Setbacks to write about (they really happened)

- **The training file broke the app.** Pasting the trained model onto line 2 of a file made it invalid. The fix was a reader that accepts a messy file, and then automatic sending so nobody has to paste anything.
- **Keeping the training lab safe on a public website.** Anyone can see the page, so the GitHub key is encrypted with a password (AES-GCM, 600,000 rounds of PBKDF2) and only unlocked in the browser.
- **Testing direction finding.** The first tests fed the same sound to every microphone, and the code rightly rejected it as impossible. Realistic tests give each microphone its own noise, as real microphones have.
- **Small screens.** A new button pushed the top bar off a 390-pixel phone, so the name hides on narrow screens.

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
- Video footage: `sim.html?split` (without and with, side by side) and `sim.html?tour` (hands-free walk with callouts). Recordings are in `C:\Users\lucas\echolens-footage`.
- Field-test results reach the pitch page and the report through "Send results to the site" on the field test page.
