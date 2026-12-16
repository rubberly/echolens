# Sightline: problem statement

## The problem

Deaf and hard-of-hearing people miss the sounds that hearing people rely on without thinking: what is being said around them, who is saying it, and the sounds that need action, like a smoke alarm, a doorbell, a baby crying or someone calling their name.

The World Health Organization estimates that over 430 million people (more than 5% of the world's population) need rehabilitation for disabling hearing loss, and that this could rise to over 700 million by 2050. Most of them do not have a sign-language interpreter or a captioner with them in daily life. Hearing aids and cochlear implants help many people, but not everyone can use them, and they still struggle in noise and in groups.

The tools that do exist solve one piece at a time:
- **Caption apps** show words, but not who said them, how they were said, or the sounds around them.
- **Alert devices** (flashing smoke alarms, doorbell lights) are each bought and installed separately, cover only the sounds they were built for, and only work at home.
- **Lip-reading** works face to face but misses rhythm, stress and word boundaries, and fails as soon as the speaker turns away.

So a deaf person in a group conversation can't tell who is talking. If they look away, they don't know what they missed. And when an alarm goes off while they are asleep, alone, or focused on something else, nothing makes sure they actually noticed.

## Who it is for

- People born deaf who rely on reading.
- People who lost their hearing later in life and lip-read, often older adults who are not fluent in sign language.
- People with hearing loss in specific situations: noisy places, groups, at night.

## The goal

One device and app that turns the sound around a person into information they can see and feel, in real time, privately, and without needing an interpreter.

## What Sightline does about it

| Need | Sightline |
|---|---|
| Know what is being said | Live captions, big and readable, with words it may have misheard marked |
| Know who is talking in a group | Lines labelled by voice (Voice A, Voice B), which the user can rename ("Mom") |
| Know how it was said | "said loudly" or "said quietly", and vibration that follows the speaker's voice for lip-readers |
| Notice important sounds | On-device AI sound alerts (alarm, siren, glass, door, baby, phone, dog, water, your name), each with its own vibration pattern and a screen or camera-light flash |
| Not miss urgent danger | Urgent alerts keep going until the user confirms they saw them, with one tap to text a chosen contact |
| Know where a sound or voice came from | The glasses' four microphones give a direction for every alert and caption line ("Alarm ← on your left", "behind you"). A phone can't do this. |
| Wake up for a fire at night | Night guard: alarm, siren, glass, baby and door only. It gets stronger until "I'm awake", then asks for help |
| Feel alerts away from the phone | Every alert also goes to a paired smartwatch as a notification |
| Catch up after looking away | "While you were away": a list of the alerts, name calls and talking that were missed |
| Fit each person's own home | A training lab that teaches the AI the person's own doorbell, alarm and everyday noises (transfer learning on YAMNet), sent to every phone automatically |
| Practise speaking without hearing yourself (for those who choose to) | Speech practice: the camera scores mouth shapes, the microphone shows loudness and pitch, and the phone shows which words were understood |
| Follow a teacher or a group from a distance | Link phones: a phone near each speaker captions them up close, and every line arrives with their name |
| Keep conversations private | Private captions: a speech AI on the phone turns speech into words, with nothing sent anywhere, even offline |
| Catch up after looking away or arriving late | Catch me up: what you were asked, plans and times, and the main points, in one tap |
| Answer back | Type or speak a reply, show it large, or use a face-to-face split screen |

## Measures of success

- Sound alerts: correct type, and how often it alerts for nothing. The training lab reports both on recordings it did not learn from.
- Captions: words right, and how often unclear lines are marked.
- Voices: lines given to the right speaker in two- and three-person conversations.
- People: whether deaf and hard-of-hearing users feel they missed less, in their own words.

The field test page (`test.html`) measures the first, second and fourth: words right per kind of room, sound alerts caught and how fast, false alerts in normal noise, and tester ratings and comments, exported as a CSV.

## Limits we are honest about

- Captions use the phone browser's speech service. In Chrome this sends audio to Google; Safari uses Apple's. Sound alerts run on the phone.
- Telling voices apart is a guess from voice pitch. It works best for voices that sound clearly different.
- Sightline is a helper, not a certified safety device. Smoke alarms and other safety equipment must stay in place.
