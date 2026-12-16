#!/runtime/venv/bin/python
"""Mounted over the four inference commands in the E2E container only."""
import json
import shutil
import sys
import time
from pathlib import Path


def option(flag):
    return Path(sys.argv[sys.argv.index(flag) + 1])


def beats():
    import soundfile
    # The test WAVs play middle C. Return one note per beat at 120 BPM.
    return range(round(soundfile.info(sys.argv[1]).duration * 2))


tool = Path(sys.argv[0]).name
control = Path('/e2e') / tool
deadline = time.monotonic() + 90
while True:
    try:
        action = control.read_text()
    except FileNotFoundError:
        break
    if action == 'fail':
        sys.exit('Simulated inference failure')
    if time.monotonic() > deadline:
        sys.exit('Timed out waiting for test to release inference')
    time.sleep(0.05)

if tool == 'bs-roformer-infer':
    for stem in ('piano', 'vocals'):
        shutil.copyfile(option('--input_folder') / 'normalized.wav',
                        option('--store_dir') / f'normalized_{stem}.wav')
elif tool == 'transkun':
    import mido
    midi = mido.MidiFile(ticks_per_beat=480)
    track = midi.add_track()
    for _ in beats():
        track.append(mido.Message('note_on', note=60, velocity=80))
        track.append(mido.Message('note_off', note=60, time=480))
    midi.save(sys.argv[2])
elif tool == 'all-in-one-infer':
    times = [i / 2 for i in beats()]
    (option('--out-dir') / 'normalized.json').write_text(json.dumps({
        'bpm': 120, 'beats': times, 'downbeats': times[::4],
    }))
elif tool == 'transcribe-lyrics.py':
    option('--output').write_text(json.dumps({'language': 'en', 'languageProbability': 1, 'segments': []}))
else:
    sys.exit(f'Unknown inference tool: {tool}')
