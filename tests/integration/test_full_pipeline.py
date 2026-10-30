"""
Integration tests for the end-to-end AI Clipper pipeline.
Generates synthetic media, probes metadata, extracts audio, tests export with 9:16 reframing and subtitles.
"""

import os
import sys
import subprocess
import pytest

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from media_probe import probe_media_file, find_binary
from audio_extractor import extract_audio
from transcription import transcribe_audio_file
from video_processor import export_clip, generate_preview_proxy
from timeline_engine import build_edit_plan, EditPlan
from models import (
    MediaMetadata,
    NormalizedClip,
    TranscriptData,
    TranscriptSegment,
    WordItem,
    ProjectSettings
)

@pytest.fixture(scope="session")
def sample_video_fixture(tmp_path_factory):
    fixtures_dir = tmp_path_factory.mktemp("fixtures")
    video_path = str(fixtures_dir / "sample_interview.mp4")

    ffmpeg_bin = find_binary("ffmpeg")
    # Generate 4-second synthetic test video with beep audio
    cmd = [
        ffmpeg_bin,
        "-y",
        "-f", "lavfi", "-i", "testsrc=duration=4:size=1920x1080:rate=30",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=4",
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-c:a", "aac",
        "-pix_fmt", "yuv420p",
        video_path
    ]

    startupinfo = None
    if os.name == 'nt':
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW

    subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, startupinfo=startupinfo, check=True)
    return video_path

def test_media_probe_real_video(sample_video_fixture):
    meta = probe_media_file(sample_video_fixture)
    assert meta.width == 1920
    assert meta.height == 1080
    assert meta.has_video is True
    assert meta.has_audio is True
    assert meta.duration_ms >= 3800  # ~4 seconds
    assert "h264" in meta.video_codec.lower()

def test_audio_extraction_real_video(sample_video_fixture, tmp_path):
    out_wav = str(tmp_path / "extracted_audio.wav")
    extracted_path = extract_audio(sample_video_fixture, output_wav_path=out_wav)
    assert os.path.exists(extracted_path)
    assert os.path.getsize(extracted_path) > 1000

def test_export_clip_9x16_with_subtitles(sample_video_fixture, tmp_path):
    meta = probe_media_file(sample_video_fixture)

    transcript = TranscriptData(
        duration_ms=4000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=500,
                end_ms=3000,
                speaker="speaker_0",
                text="The secret to success is momentum.",
                words=[
                    WordItem(word="The", start_ms=500, end_ms=800),
                    WordItem(word="secret", start_ms=800, end_ms=1300),
                    WordItem(word="to", start_ms=1300, end_ms=1500),
                    WordItem(word="success", start_ms=1500, end_ms=2100),
                    WordItem(word="is", start_ms=2100, end_ms=2300),
                    WordItem(word="momentum.", start_ms=2300, end_ms=3000)
                ]
            )
        ]
    )

    clip = NormalizedClip(
        id="clip_integration_01",
        original_start_ms=0,
        original_end_ms=3500,
        start_ms=0,
        end_ms=3500,
        title="Momentum Secret",
        rationale="High hook and value",
        score=0.98,
        crop_x_percent=0.5
    )

    settings = ProjectSettings(
        aspect_ratio="9:16",
        resolution="720p",
        gpu_acceleration="auto"
    )

    out_dir = str(tmp_path / "exports")
    exported_file = export_clip(
        source_media=meta,
        clip=clip,
        transcript=transcript,
        settings=settings,
        output_dir=out_dir
    )

    assert os.path.exists(exported_file)
    assert os.path.getsize(exported_file) > 5000

    # Probe the exported clip to verify 9:16 dimensions (720x1280) and duration
    exported_meta = probe_media_file(exported_file)
    assert exported_meta.width == 720
    assert exported_meta.height == 1280
    assert exported_meta.duration_ms >= 3000

def test_transcribe_with_model_selection_and_progress(sample_video_fixture, tmp_path):
    out_wav = str(tmp_path / "audio_for_transcribe.wav")
    wav_path = extract_audio(sample_video_fixture, output_wav_path=out_wav)
    assert os.path.exists(wav_path)

    progress_events = []
    def on_progress(pct: float, msg: str):
        progress_events.append((pct, msg))

    # Test with base.en model and progress tracking
    transcript = transcribe_audio_file(
        audio_path=wav_path,
        model_size="base.en",
        progress_callback=on_progress
    )

    assert transcript is not None
    assert transcript.duration_ms > 0
    assert "base.en" in transcript.model_used
    # Verify progress callback was called
    assert len(progress_events) >= 2
    assert progress_events[0][0] == 5.0
    assert progress_events[-1][0] == 100.0

def test_v2_editing_pipeline_hook_silence_censor_export(sample_video_fixture, tmp_path):
    """
    End-to-End integration test for Clipxton V2 Editing Engine:
    Combines:
    - Feature A: Silence Removal (simulated detected pause)
    - Feature B: Hook to Context (plays 2000-3500ms hook first, then context)
    - Feature C: Auto-Censor (replaces target word audio with beep, styles caption as F**k)
    """
    meta = probe_media_file(sample_video_fixture)

    transcript = TranscriptData(
        duration_ms=4000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=0,
                end_ms=3800,
                speaker="speaker_0",
                text="Wait what just happened? That was insane damn record!",
                words=[
                    WordItem(word="Wait", start_ms=0, end_ms=400),
                    WordItem(word="what", start_ms=400, end_ms=700),
                    WordItem(word="just", start_ms=700, end_ms=1000),
                    WordItem(word="happened?", start_ms=1000, end_ms=1600),
                    WordItem(word="That", start_ms=2000, end_ms=2300),
                    WordItem(word="was", start_ms=2300, end_ms=2500),
                    WordItem(word="insane", start_ms=2500, end_ms=2900),
                    WordItem(word="damn", start_ms=2900, end_ms=3300),
                    WordItem(word="record!", start_ms=3300, end_ms=3800)
                ]
            )
        ]
    )

    clip = NormalizedClip(
        id="clip_v2_editing_e2e",
        original_start_ms=0,
        original_end_ms=3800,
        start_ms=0,
        end_ms=3800,
        title="V2 Editing E2E Masterpiece",
        rationale="Hook first with silence cut and auto-censored profanity",
        score=0.99,
        crop_x_percent=0.5,
        hook_start_ms=2000,
        hook_end_ms=3500,
        hook_reason="High adrenaline climactic moment",
        replay_hook_in_context=True,
        detected_silences=[
            {"start_ms": 1600, "end_ms": 2000, "duration_ms": 400, "removable": True}
        ]
    )

    settings = ProjectSettings(
        aspect_ratio="9:16",
        resolution="720p",
        gpu_acceleration="auto",
        hook_to_context_enabled=True,
        remove_silences_enabled=True,
        auto_censor_enabled=True,
        censor_words=["damn"],
        censor_caption_style="f_star_k",
        censor_sound_effect="beep"
    )

    out_dir = str(tmp_path / "v2_exports")
    exported_file = export_clip(
        source_media=meta,
        clip=clip,
        transcript=transcript,
        settings=settings,
        output_dir=out_dir
    )

    assert os.path.exists(exported_file)
    assert os.path.getsize(exported_file) > 10000

    # Probe the exported video to verify 9:16 vertical resolution and audio
    probe = probe_media_file(exported_file)
    assert probe.width == 720
    assert probe.height == 1280
    assert probe.has_video is True
    assert probe.has_audio is True
    # Output duration combines hook (1500ms) + context with silence removed (~3400ms) = ~4.9s
    assert probe.duration_ms >= 4000

def test_v2_editing_preview_proxy_generation(sample_video_fixture, tmp_path):
    """
    Integration test for fast preview proxy rendering with EditPlan.
    """
    meta = probe_media_file(sample_video_fixture)

    transcript = TranscriptData(
        duration_ms=4000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=500,
                end_ms=3500,
                speaker="speaker_0",
                text="Quick preview test clip.",
                words=[
                    WordItem(word="Quick", start_ms=500, end_ms=1000),
                    WordItem(word="preview", start_ms=1000, end_ms=1800),
                    WordItem(word="test", start_ms=1800, end_ms=2500),
                    WordItem(word="clip.", start_ms=2500, end_ms=3500)
                ]
            )
        ]
    )

    clip = NormalizedClip(
        id="clip_preview_proxy_test",
        original_start_ms=500,
        original_end_ms=3500,
        start_ms=500,
        end_ms=3500,
        title="Proxy Test",
        rationale="Testing preview proxy",
        score=0.9,
        crop_x_percent=0.5
    )

    settings = ProjectSettings(
        aspect_ratio="9:16",
        resolution="720p"
    )

    edit_plan = build_edit_plan(
        clip_id="clip_preview_proxy_test",
        start_ms=500,
        end_ms=3500,
        settings=settings,
        hook_start_ms=2000,
        hook_end_ms=3500,
        detected_silences=None,
        censored_words_matches=None,
        custom_replay_hook=True
    )

    proxy_path = str(tmp_path / "preview_proxy.mp4")
    result_path = generate_preview_proxy(
        source_media=meta,
        clip=clip,
        edit_plan=edit_plan,
        transcript=transcript,
        settings=settings,
        preview_output_path=proxy_path
    )

    assert os.path.exists(result_path)
    assert os.path.getsize(result_path) > 5000
    probe = probe_media_file(result_path)
    assert probe.has_video is True
    assert probe.has_audio is True

