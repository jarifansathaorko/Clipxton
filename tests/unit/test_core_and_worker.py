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
    SubtitleConfig,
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
    relink_media,
    delete_project
)
from video_processor import (
    detect_hardware_acceleration,
    generate_srt_file,
    generate_ass_file
)
from media_probe import probe_media_file

def test_clean_json_string():
    raw_markdown = "```json\n{\"clips\": []}\n```"
    assert clean_json_string(raw_markdown) == "{\"clips\": []}"

    raw_text = "Here are the top clips:\n{\"clips\": [{\"id\": 1}]}\nHope you enjoy!"
    assert clean_json_string(raw_text) == "{\"clips\": [{\"id\": 1}]}"

    # Test trailing comma stripping (common LLM hallucination)
    raw_with_trailing_commas = '{"clips": [{"id": 1, "start_sec": 5.0, "end_sec": 15.0,},],}'
    cleaned = clean_json_string(raw_with_trailing_commas)
    parsed = json.loads(cleaned)
    assert len(parsed["clips"]) == 1

    # Test stripping JS-style comments
    raw_with_comments = """
    // Here is your JSON
    {
      // Top clips array
      "clips": [
        {"id": 1, "start_sec": 1.0, "end_sec": 15.0} // first clip
      ]
    }
    """
    cleaned_comments = clean_json_string(raw_with_comments)
    parsed_comments = json.loads(cleaned_comments)
    assert len(parsed_comments["clips"]) == 1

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

    # Test alternative dictionary key ("highlights" instead of "clips")
    alt_raw = '{"highlights": [{"title": "Alt Key Hook", "start_sec": 5.0, "end_sec": 20.0, "score": 0.88}]}'
    alt_clips = validate_and_normalize_ai_response(alt_raw, 60000)
    assert len(alt_clips) == 1
    assert alt_clips[0].title == "Alt Key Hook"

    # Test percentage scores (e.g. 95 -> 0.95) and alternative timestamp format [x, y]
    pct_raw = '{"clips": [{"title": "Percentage Clip", "timestamps": [8.0, 24.0], "score": 95}]}'
    pct_clips = validate_and_normalize_ai_response(pct_raw, 60000)
    assert len(pct_clips) == 1
    assert pct_clips[0].title == "Percentage Clip"
    assert pct_clips[0].start_ms == 8000
    assert pct_clips[0].end_ms == 24000
    assert pct_clips[0].score == 0.95

def test_probe_media_file_validation():
    with pytest.raises(ValueError) as exc:
        probe_media_file("")
    assert "ERR_INP_MISSING" in str(exc.value)

    with pytest.raises(ValueError) as exc:
        probe_media_file(None)
    assert "ERR_INP_MISSING" in str(exc.value)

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

    # Test list_projects with clip count
    projects_list = list_projects(db_path=test_db)
    assert len(projects_list) == 1
    assert projects_list[0]["project_id"] == "proj_test_01"
    assert projects_list[0]["clip_count"] == 1

    # Test delete_project removes project and associated clips
    assert delete_project("proj_test_01", db_path=test_db) is True
    assert len(list_projects(db_path=test_db)) == 0
    assert delete_project("proj_test_01", db_path=test_db) is False

def test_hardware_acceleration():
    hw = detect_hardware_acceleration()
    assert "recommended_encoder" in hw
    assert "encoders_found" in hw
    assert "recommended_decoder" in hw
    assert "active_gpu" in hw
    assert "gpu_vendor" in hw
    assert "nvenc" in hw
    assert "qsv" in hw
    assert "amf" in hw
    assert hw["recommended_encoder"] in ["h264_qsv", "h264_nvenc", "h264_amf", "libx264"]

def test_hardware_acceleration_caching():
    hw1 = detect_hardware_acceleration(force_refresh=False)
    hw2 = detect_hardware_acceleration(force_refresh=False)
    assert hw1 is hw2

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

    # Test custom subtitle override and boxed badge styling
    clip_custom = NormalizedClip(
        id="clip_custom",
        original_start_ms=1000,
        original_end_ms=10000,
        start_ms=1000,
        end_ms=10000,
        title="Custom Sub Clip",
        rationale="Custom sub",
        custom_subtitle_text="Manually edited hook caption!"
    )
    custom_srt = str(tmp_path / "custom.srt")
    generate_srt_file(clip_custom, transcript, custom_srt)
    with open(custom_srt, "r", encoding="utf-8") as f:
        assert "Manually edited hook caption!" in f.read()

    settings.subtitle_style.preset = "boxed_badge"
    custom_ass = str(tmp_path / "custom.ass")
    generate_ass_file(clip_custom, transcript, settings.subtitle_style, custom_ass)
    with open(custom_ass, "r", encoding="utf-8") as f:
        custom_ass_content = f.read()
        assert "Manually edited hook caption!" in custom_ass_content
        style_default = next(l for l in custom_ass_content.splitlines() if l.startswith("Style: Default"))
        style_fields = style_default.split(",")
        assert style_fields[15] == "3"  # BorderStyle 3 (box)

    # Test custom dragged 2D subtitle positioning
    clip_dragged = NormalizedClip(
        id="clip_dragged",
        original_start_ms=0,
        original_end_ms=5000,
        start_ms=0,
        end_ms=5000,
        title="Dragged Clip",
        rationale="Test",
        subtitle_pos_x_percent=0.40,
        subtitle_pos_y_percent=0.65
    )
    dragged_ass = str(tmp_path / "dragged.ass")
    generate_ass_file(clip_dragged, transcript, settings.subtitle_style, dragged_ass, target_width=1080, target_height=1920)
    with open(dragged_ass, "r", encoding="utf-8") as f:
        dragged_ass_content = f.read()
        # 0.40 * 1080 = 432, 0.65 * 1920 = 1248
        assert r"\an5\pos(432,1248)" in dragged_ass_content

def test_ass_font_family_clean_and_karaoke_colors(tmp_path):
    clip = NormalizedClip(
        id="c_luxury",
        original_start_ms=0,
        original_end_ms=5000,
        start_ms=0,
        end_ms=5000,
        title="Luxury Test",
        rationale="Testing comma font family sanitization"
    )
    transcript = TranscriptData(
        language="en",
        duration_ms=5000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=0,
                end_ms=3000,
                speaker="speaker_0",
                text="Luxury wealth and finance",
                words=[
                    WordItem(word="Luxury", start_ms=0, end_ms=800),
                    WordItem(word="wealth", start_ms=900, end_ms=1600),
                    WordItem(word="and", start_ms=1700, end_ms=2100),
                    WordItem(word="finance", start_ms=2200, end_ms=3000)
                ]
            )
        ]
    )
    style = SubtitleConfig(
        preset="golden_luxury",
        font_family="Georgia, Times New Roman, serif",
        font_size=42,
        burn_in=True,
        karaoke_effect=True
    )
    ass_path = str(tmp_path / "luxury.ass")
    generate_ass_file(clip, transcript, style, ass_path, target_width=1080, target_height=1920)

    with open(ass_path, "r", encoding="utf-8") as f:
        content = f.read()

    style_line = [line for line in content.splitlines() if line.startswith("Style: Default")][0]
    fields = style_line.split(",")
    assert fields[1] == "Georgia", f"Font name should be single Georgia, got {fields[1]}"
    expected_fs = str(int(round(42 * (1920 / 380.0))))
    assert fields[2] == expected_fs, f"Font size should be scaled to video resolution ({expected_fs}), got {fields[2]}"
    assert fields[11] == "100", f"ScaleX should be 100, got {fields[11]}"
    assert fields[12] == "100", f"ScaleY should be 100, got {fields[12]}"

def test_on_screen_title_header_generation(tmp_path):
    transcript = TranscriptData(
        language="en",
        duration_ms=10000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=0,
                end_ms=4000,
                speaker="speaker_0",
                text="This is a quick demo",
                words=[
                    WordItem(word="This", start_ms=0, end_ms=500),
                    WordItem(word="is", start_ms=600, end_ms=1000),
                    WordItem(word="a", start_ms=1100, end_ms=1400),
                    WordItem(word="quick", start_ms=1500, end_ms=2500),
                    WordItem(word="demo", start_ms=2600, end_ms=4000)
                ]
            )
        ]
    )
    # 1. Defaults to clip title
    clip_default = NormalizedClip(
        id="c_title_default",
        original_start_ms=0,
        original_end_ms=5000,
        start_ms=0,
        end_ms=5000,
        title="30,000 Meme Coins Launch Every Day",
        rationale="Viral title test"
    )
    style = SubtitleConfig(preset="tiktok_pop", burn_in=True)
    ass_path1 = str(tmp_path / "title_default.ass")
    generate_ass_file(clip_default, transcript, style, ass_path1, target_width=1080, target_height=1920)

    with open(ass_path1, "r", encoding="utf-8") as f:
        c1 = f.read()

    assert "Style: TitleHeader" in c1
    assert r"\an5\pos(540,345)" in c1  # 0.5 * 1080 = 540, 0.18 * 1920 = 345
    assert "30,000 Meme" in c1 and "Coins" in c1

    # 2. Custom edited on-screen text, custom 2D position and font size
    clip_custom = NormalizedClip(
        id="c_title_custom",
        original_start_ms=0,
        original_end_ms=5000,
        start_ms=0,
        end_ms=5000,
        title="Original Title",
        rationale="Test",
        on_screen_text="Custom Viral Hook Headline",
        on_screen_text_pos_x_percent=0.45,
        on_screen_text_pos_y_percent=0.25,
        on_screen_text_font_size=32
    )
    ass_path2 = str(tmp_path / "title_custom.ass")
    generate_ass_file(clip_custom, transcript, style, ass_path2, target_width=1080, target_height=1920)

    with open(ass_path2, "r", encoding="utf-8") as f:
        c2 = f.read()

    assert "Viral Hook" in c2 and "Headline" in c2
    assert "Original Title" not in c2
    # 0.45 * 1080 = 486, 0.25 * 1920 = 480
    assert r"\an5\pos(486,480)" in c2

    # 3. On-screen text disabled
    clip_disabled = NormalizedClip(
        id="c_title_dis",
        original_start_ms=0,
        original_end_ms=5000,
        start_ms=0,
        end_ms=5000,
        title="Should Not Appear",
        rationale="Test",
        on_screen_text_enabled=False
    )
    ass_path3 = str(tmp_path / "title_dis.ass")
    generate_ass_file(clip_disabled, transcript, style, ass_path3, target_width=1080, target_height=1920)

    with open(ass_path3, "r", encoding="utf-8") as f:
        c3 = f.read()

    assert "Should Not Appear" not in c3

    # 4. Title only (subtitles disabled)
    ass_path4 = str(tmp_path / "title_only.ass")
    generate_ass_file(clip_default, transcript, style, ass_path4, target_width=1080, target_height=1920, include_subtitles=False, include_title=True)

    with open(ass_path4, "r", encoding="utf-8") as f:
        c4 = f.read()

    assert "30,000 Meme" in c4 and "Coins" in c4
    assert "This is a quick demo" not in c4


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
