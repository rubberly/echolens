"""Neural stand-in narration (Microsoft Edge voices via edge-tts; only the script text is sent).
Writes vo/<id>.wav for each line of narration.json. Replace them with your own recordings later."""
import asyncio, json, os, subprocess, sys
try:
    import truststore; truststore.inject_into_ssl()  # use the Windows certificate store
except ImportError:
    pass
import edge_tts
HERE = os.path.dirname(os.path.abspath(__file__))
VOICE = {"Presenter": ("en-US-AndrewNeural", "+5%")}  # one presenter; swap the voice name if you like
lines = json.load(open(os.path.join(os.path.dirname(HERE), "narration.json"), encoding="utf-8"))
only = set(sys.argv[1:])
async def main():
    for l in lines:
        if only and l["id"] not in only: continue
        v, rate = VOICE[l["speaker"]]
        mp3 = os.path.join(HERE, l["id"] + ".mp3")
        for attempt in range(5):  # the connection drops sometimes
            try:
                await edge_tts.Communicate(l["text"], v, rate=rate).save(mp3); break
            except Exception as e:
                print(l["id"], "retry", type(e).__name__); await asyncio.sleep(3)
        else:
            raise SystemExit(l["id"] + ": no audio after 5 tries")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mp3, "-ar", "48000", "-ac", "1", os.path.join(HERE, l["id"] + ".wav")], check=True)
        os.remove(mp3)
        print(l["id"], v)
asyncio.run(main())
