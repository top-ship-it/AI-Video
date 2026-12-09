"""Every cut in a video, with PySceneDetect. Prints a JSON list of cut times in seconds.

Usage: python -I scripts/scene_cuts.py <video>

The hash detector (perceptual hash of each frame) finds hard cuts, jump cuts and cuts hidden under a light leak or a
whip, also in very bright, low-contrast footage. Tuned on 2026-12-09 against cut times checked by eye in two Top
Grills reels: 20 of 21 cuts found, 1 extra; ffmpeg's scene threshold found 10. The threshold detector adds fades
to and from black.
"""
import json
import sys

from scenedetect import HashDetector, SceneManager, ThresholdDetector, open_video

video = open_video(sys.argv[1])
sm = SceneManager()
sm.add_detector(HashDetector(threshold=0.3, min_scene_len=4))
sm.add_detector(ThresholdDetector(threshold=10, min_scene_len=4))
sm.detect_scenes(video)
cuts = sorted({round(s[0].get_seconds(), 2) for s in sm.get_scene_list()[1:]})
merged = []
for t in cuts:  # two detectors firing on the same cut
    if not merged or t - merged[-1] > 0.25:
        merged.append(t)
print(json.dumps(merged))
