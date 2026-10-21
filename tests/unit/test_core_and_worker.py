"""
Unit tests for AI Clipper Core and Worker modules.
"""

import os
import sys
import json
import pytest

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from models import (
    MediaMetadata,
    TranscriptData,
    TranscriptSegment,
    WordItem,
    ProjectSettings,
    NormalizedClip,
    ProjectManifest
)
from ai_service import (
    create_manual_handoff_packet,
    validate_and_normalize_ai_response,
    clean_json_string
)
from project_manager import (
    init_database,
    save_project,
    load_project,
    list_projects,
    relink_media
)
from video_processor import (
    detect_hardware_acceleration,
    generate_srt_file,
    generate_ass_file
)

def test_clean_json_string():
    raw_markdown = "```json\n{\"clips\": []}\n```"
    assert clean_json_string(raw_markdown) == "{\"clips\": []}"

    raw_text = "Here are the top clips:\n{\"clips\": [{\"id\": 1}]}\nHope you enjoy!"
    assert clean_json_string(raw_text) == "{\"clips\": [{\"id\": 1}]}"

def test_validate_and_normalize_ai_response():
    raw = """
    {
      "clips": [
        {
          "id": 1,
          "start_sec": 10.5,
          "end_sec": 35.0,
          "title": "Secret to viral videos",
          "rationale": "High hook and clear value proposition",
          "tags": ["viral", "hook"],
          "score": 0.95
        },
        {
          "id": 2,
          "start_sec": 12.0,
          "end_sec": 34.0,
          "title": "Duplicate clip that heavily overlaps #1",
          "rationale": "Overlaps by > 50%",
          "score": 0.70
        },
        {
          "id": 3,
          "start_sec": 45.0,
          "end_sec": 80.0,
          "title": "Second unique clip",
          "rationale": "No overlap with first clip",
          "score": 0.90
        }
      ]
    }
    """
    clips = validate_and_normalize_ai_response(
        raw_response_text=raw,
        media_duration_ms=120000,
        min_duration_sec=10,
        max_duration_sec=60
    )

    # Overlapping clip #2 should be dropped in favor of higher score clip #1
    assert len(clips) == 2
    assert clips[0].title == "Secret to viral videos"
    assert clips[0].start_ms == 10500
    assert clips[0].end_ms == 35000
    assert clips[0].score == 0.95

    assert clips[1].title == "Second unique clip"
    assert clips[1].start_ms == 45000
    assert clips[1].end_ms == 80000

def test_manual_handoff_packet_generation():
    transcript = TranscriptData(
        language="en",
        duration_ms=60000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=1000,
                end_ms=15000,
                speaker="speaker_0",
                text="Hello world, this is a test clip."
            )
        ]
    )
    packet = create_manual_handoff_packet(
        transcript=transcript,
        genre="comedy",
        clip_count=5
    )
    assert packet["genre"] == "comedy"
    assert packet["clip_count"] == 5
    assert "Hello world, this is a test clip." in packet["packet_text"]
    assert "CRITICAL RULES" in packet["packet_text"]

def test_project_persistence(tmp_path):
    test_db = str(tmp_path / "test_projects.db")
    init_database(test_db)

    media = MediaMetadata(
        file_path="C:/videos/test.mp4",
        file_name="test.mp4",
        file_size_bytes=1024000,
        duration_ms=120000,
        width=1920,
        height=1080,
        fps=30.0,
        video_codec="h264",
        audio_codec="aac",
        audio_channels=2
    )

    manifest = ProjectManifest(
        project_id="proj_test_01",
        name="Test Podcast Project",
        source_media=media,
        clips=[
            NormalizedClip(
                id="clip_1",
                original_start_ms=5000,
                original_end_ms=25000,
                start_ms=5000,
                end_ms=25000,
                title="Hook clip",
                rationale="Engaging",
                score=0.92
            )
        ]
    )

    save_project(manifest, save_manifest_file=False, db_path=test_db)

    loaded_manifest, _ = load_project("proj_test_01", db_path=test_db)
    assert loaded_manifest.project_id == "proj_test_01"
    assert loaded_manifest.name == "Test Podcast Project"
    assert len(loaded_manifest.clips) == 1
    assert loaded_manifest.clips[0].title == "Hook clip"

def test_hardware_acceleration():
    hw = detect_hardware_acceleration()
    assert "recommended_encoder" in hw
    assert "encoders_found" in hw

def test_subtitles_generation(tmp_path):
    transcript = TranscriptData(
        duration_ms=30000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=2000,
                end_ms=8000,
                speaker="speaker_0",
                text="This is an awesome viral moment.",
                words=[
                    WordItem(word="This", start_ms=2000, end_ms=2500),
                    WordItem(word="is", start_ms=2500, end_ms=3000),
                    WordItem(word="an", start_ms=3000, end_ms=3500),
                    WordItem(word="awesome", start_ms=3500, end_ms=5000),
                    WordItem(word="viral", start_ms=5000, end_ms=6500),
                    WordItem(word="moment.", start_ms=6500, end_ms=8000),
                ]
            )
        ]
    )

    clip = NormalizedClip(
        id="clip_test",
        original_start_ms=1000,
        original_end_ms=10000,
        start_ms=1000,
        end_ms=10000,
        title="Test Clip",
        rationale="Testing subtitles"
    )

    srt_path = str(tmp_path / "sub.srt")
    generate_srt_file(clip, transcript, srt_path)
    assert os.path.exists(srt_path)
    with open(srt_path, "r", encoding="utf-8") as f:
        content = f.read()
        assert "This is an awesome viral moment." in content
        # Relative time: 2000 - 1000 = 1000 ms -> 00:00:01,000
        assert "00:00:01,000 --> 00:00:07,000" in content

    settings = ProjectSettings()
    ass_path = str(tmp_path / "sub.ass")
    generate_ass_file(clip, transcript, settings.subtitle_style, ass_path)
    assert os.path.exists(ass_path)
    with open(ass_path, "r", encoding="utf-8") as f:
        ass_content = f.read()
        assert "[Script Info]" in ass_content
        assert "[V4+ Styles]" in ass_content
        assert "Dialogue:" in ass_content

if __name__ == "__main__":
    pytest.main([__file__, "-v"])
