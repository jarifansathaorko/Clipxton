import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CORE_PATH = ROOT / "src" / "App.Core"
WORKER_PATH = ROOT / "src" / "App.Worker"
for search_path in (CORE_PATH, WORKER_PATH):
    if str(search_path) not in sys.path:
        sys.path.insert(0, str(search_path))

from media_probe import find_binary, probe_media_file
from models import (
    NormalizedClip,
    ProjectSettings,
    SubtitleConfig,
    TranscriptData,
    TranscriptSegment,
    WordItem,
)
from timeline_engine import build_edit_plan
from video_processor import export_clip


def test_json_edit_plan_renders_blur_canvas_censor_and_karaoke(tmp_path):
    ffmpeg = find_binary("ffmpeg")
    ffprobe = find_binary("ffprobe")
    source_path = tmp_path / "source.mp4"
    export_dir = tmp_path / "exports"
    export_dir.mkdir()

    create_source = [
        ffmpeg,
        "-y",
        "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=10",
        "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=10",
        "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-shortest", str(source_path),
    ]
    generated = subprocess.run(create_source, capture_output=True, text=True)
    assert generated.returncode == 0, generated.stderr

    media = probe_media_file(str(source_path))
    words = [
        WordItem(word="The", start_ms=0, end_ms=500),
        WordItem(word="setup", start_ms=500, end_ms=1400),
        WordItem(word="damn", start_ms=2500, end_ms=3200),
        WordItem(word="climax", start_ms=7300, end_ms=8500),
    ]
    transcript = TranscriptData(
        duration_ms=10_000,
        segments=[TranscriptSegment(
            id=1,
            start_ms=0,
            end_ms=10_000,
            speaker="speaker_0",
            text="The setup damn climax",
            words=words,
        )],
    )
    settings = ProjectSettings(
        aspect_ratio="9:16",
        resolution="720p",
        crop_mode="fit_blur",
        blur_strength=12,
        canvas_bg_color="#19324A",
        gpu_acceleration="cpu",
        hook_to_context_enabled=True,
        auto_censor_enabled=True,
        censor_words=["damn"],
        censor_sound_effect="beep",
        censor_boundary_pad_ms=0,
        loudness_normalization_enabled=True,
        subtitle_style=SubtitleConfig(
            burn_in=True,
            export_srt=False,
            karaoke_effect=True,
            font_size=22,
            stroke_width=2,
        ),
    )
    segments = [
        {"start_ms": 5000, "end_ms": 6500, "role": "hook"},
        {"start_ms": 0, "end_ms": 4000, "role": "context"},
        {"start_ms": 7000, "end_ms": 9500, "role": "climax"},
    ]
    plan = build_edit_plan(
        clip_id="verification_mix",
        start_ms=0,
        end_ms=9500,
        settings=settings,
        segments=segments,
        censored_words_matches=[(2500, 3200, "damn")],
    )
    clip = NormalizedClip(
        id="verification_mix",
        original_start_ms=0,
        original_end_ms=10_000,
        start_ms=0,
        end_ms=9500,
        title="Verification Mix",
        rationale="Multi-segment render integration coverage",
        hook_start_ms=5000,
        hook_end_ms=6500,
        segments=segments,
        crop_mode="fit_blur",
        blur_strength=12,
        canvas_bg_color="#19324A",
        subtitle_burn_in=True,
        on_screen_text="MOMENTS MIXED",
        on_screen_text_enabled=True,
        edit_plan=plan.model_dump(by_alias=True),
    )

    output_path = export_clip(
        source_media=media,
        clip=clip,
        transcript=transcript,
        settings=settings,
        output_dir=str(export_dir),
    )
    assert os.path.isfile(output_path)
    assert os.path.getsize(output_path) > 1024

    probe = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,channels", "-of", "json", output_path],
        capture_output=True,
        text=True,
    )
    assert probe.returncode == 0, probe.stderr
    info = json.loads(probe.stdout)
    streams = info["streams"]
    video = next(stream for stream in streams if stream["codec_type"] == "video")
    audio = next(stream for stream in streams if stream["codec_type"] == "audio")
    duration = float(info["format"]["duration"])
    assert (video["width"], video["height"]) == (720, 1280)
    assert audio["channels"] == 2
    assert duration == pytest.approx(8.0, abs=0.35)
