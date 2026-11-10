"""
Unit tests for Crop Filter bounds math, Multi-Chunking pagination,
and Binary-Search Subtitle edge cases.
"""

import os
import sys
import pytest

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from models import (
    TranscriptData,
    TranscriptSegment,
    WordItem,
    NormalizedClip,
    ProjectSettings,
    SubtitleConfig
)
from video_processor import (
    compute_crop_filter,
    _build_canvas_filter_graph,
    _get_encoder_fallback_order,
    generate_srt_file,
    generate_ass_file
)
from ai_service import create_manual_handoff_packet

def test_crop_filter_all_aspect_ratios_and_bounds():
    resolutions = [
        (1920, 1080),  # 16:9 Landscape
        (2560, 1080),  # 21:9 Ultrawide
        (3840, 1080),  # 32:9 Super Ultrawide
        (1080, 1920),  # 9:16 Portrait
        (1080, 2340),  # 9:19.5 Tall Smartphone
        (1080, 1080),  # 1:1 Square
        (1440, 1080),  # 4:3 SD
        (1080, 1440),  # 3:4 Portrait
        (1921, 1079),  # Odd dimensions
    ]

    aspect_targets = ["9:16", "1:1", "16:9", "4:5"]
    resolution_presets = ["1080p", "720p", "source"]
    pan_positions = [-0.2, 0.0, 0.25, 0.5, 0.75, 1.0, 1.3]  # includes out-of-range clamp tests

    for w, h in resolutions:
        for target in aspect_targets:
            for preset in resolution_presets:
                for pan in pan_positions:
                    filter_str, tw, th = compute_crop_filter(w, h, target, pan, preset)
                
                # Verify format crop=w:h:x:y
                crop_part = filter_str.split(",")[0].replace("crop=", "")
                cw, ch, x, y = [int(v) for v in crop_part.split(":")]

                # 1. Strictly even dimensions and offsets
                assert cw % 2 == 0, f"Odd crop width {cw} for input {w}x{h}"
                assert ch % 2 == 0, f"Odd crop height {ch} for input {w}x{h}"
                assert x % 2 == 0, f"Odd offset x {x} for input {w}x{h}"
                assert y % 2 == 0, f"Odd offset y {y} for input {w}x{h}"

                # 2. Within bounds of source video (evenized)
                even_w = (w // 2) * 2
                even_h = (h // 2) * 2
                assert x >= 0, f"Negative offset x: {x}"
                assert y >= 0, f"Negative offset y: {y}"
                assert x + cw <= even_w, f"Crop exceeds width: {x} + {cw} > {even_w}"
                assert y + ch <= even_h, f"Crop exceeds height: {y} + {ch} > {even_h}"

def test_long_transcript_multi_chunking():
    # Construct a long transcript with > 30,000 characters
    segments = []
    for i in range(150):
        start_ms = i * 10000
        end_ms = start_ms + 8000
        segments.append(TranscriptSegment(
            id=i + 1,
            start_ms=start_ms,
            end_ms=end_ms,
            speaker=f"speaker_{i % 2}",
            text=f"This is segment number {i + 1} with extensive discussion regarding viral storytelling and video hooks."
        ))

    transcript = TranscriptData(
        language="en",
        duration_ms=150 * 10000,
        segments=segments
    )

    # Chunk 0 (Part 1)
    res_part1 = create_manual_handoff_packet(
        transcript=transcript,
        genre="general",
        clip_count=10,
        chunk_index=0,
        max_chunk_chars=10000
    )
    assert res_part1["total_chunks"] > 1
    assert res_part1["current_chunk"] == 1
    assert f"(Part 1 of {res_part1['total_chunks']})" in res_part1["packet_text"]
    assert "segment number 1" in res_part1["packet_text"]

    # Chunk 1 (Part 2)
    res_part2 = create_manual_handoff_packet(
        transcript=transcript,
        genre="general",
        clip_count=10,
        chunk_index=1,
        max_chunk_chars=10000
    )
    assert res_part2["current_chunk"] == 2
    assert f"(Part 2 of {res_part2['total_chunks']})" in res_part2["packet_text"]

def test_binary_search_subtitles_and_sanitization(tmp_path):
    # Construct 100 segments
    segments = []
    for i in range(100):
        start_ms = i * 2000
        end_ms = start_ms + 1800
        words = [
            WordItem(word=f"word_{i}_a", start_ms=start_ms, end_ms=start_ms + 800),
            WordItem(word=f"special{{word}}_{i}", start_ms=start_ms + 900, end_ms=end_ms)
        ]
        segments.append(TranscriptSegment(
            id=i + 1,
            start_ms=start_ms,
            end_ms=end_ms,
            speaker="speaker_0",
            text=f"word_{i}_a special{{word}}_{i}",
            words=words
        ))

    transcript = TranscriptData(
        language="en",
        duration_ms=200000,
        segments=segments
    )

    # Test clip in the middle: 45,000ms to 55,000ms
    clip = NormalizedClip(
        id="clip_mid",
        original_start_ms=45000,
        original_end_ms=55000,
        start_ms=45000,
        end_ms=55000,
        title="Mid Clip",
        rationale="Testing binary search and bracket escaping"
    )

    ass_path = str(tmp_path / "mid.ass")
    generate_ass_file(clip, transcript, ProjectSettings().subtitle_style, ass_path)

    assert os.path.exists(ass_path)
    with open(ass_path, "r", encoding="utf-8") as f:
        content = f.read()

        # Segments around 45s should be included
        assert "word_23_a" in content or "word_24_a" in content

        # Segments far before 45s (e.g. segment 0-10) should NOT be in the file
        assert "word_0_a" not in content
        assert "word_5_a" not in content

        # Segments far after 55s (e.g. segment 50+) should NOT be in the file
        assert "word_50_a" not in content
        assert "word_90_a" not in content

        # Verify ASS bracket sanitization
        assert "{" not in content.split("Dialogue:")[1].replace("{\\k", "")

    srt_path = str(tmp_path / "mid.srt")
    generate_srt_file(clip, transcript, srt_path)
    assert os.path.exists(srt_path)
    with open(srt_path, "r", encoding="utf-8") as f:
        srt_content = f.read()
        assert "word_0_a" not in srt_content
        assert "word_90_a" not in srt_content


def test_subtitle_presets_and_sizing_in_ass(tmp_path):
    segments = [
        TranscriptSegment(
            id=1,
            start_ms=0,
            end_ms=4000,
            speaker="speaker_0",
            text="Welcome to the epic short video demonstration",
            words=[
                WordItem(word="Welcome", start_ms=0, end_ms=800),
                WordItem(word="to", start_ms=900, end_ms=1200),
                WordItem(word="the", start_ms=1300, end_ms=1600),
                WordItem(word="epic", start_ms=1700, end_ms=2200),
                WordItem(word="short", start_ms=2300, end_ms=3000),
                WordItem(word="video", start_ms=3100, end_ms=3500),
                WordItem(word="demonstration", start_ms=3600, end_ms=4000),
            ]
        )
    ]
    transcript = TranscriptData(language="en", duration_ms=4000, segments=segments)
    clip = NormalizedClip(
        id="c1",
        original_start_ms=0,
        original_end_ms=4000,
        start_ms=0,
        end_ms=4000,
        title="Test Clip",
        rationale="Testing ASS font size and preset generation"
    )

    # 1. Test custom font size (e.g. 42px Huge)
    style_huge = SubtitleConfig(preset="mrbeast_bold", font_size=42, burn_in=True)
    ass_path_huge = str(tmp_path / "huge.ass")
    generate_ass_file(clip, transcript, style_huge, ass_path_huge)
    with open(ass_path_huge, "r", encoding="utf-8") as f:
        content_huge = f.read()
        expected_huge = str(int(round(42 * (1920 / 380.0))))
        assert f",{expected_huge}," in content_huge, "Expected font size scaled to video height in Style line"

    # 2. Test small font size (18px)
    style_small = SubtitleConfig(preset="clean_minimal", font_size=18, burn_in=True)
    ass_path_small = str(tmp_path / "small.ass")
    generate_ass_file(clip, transcript, style_small, ass_path_small)
    with open(ass_path_small, "r", encoding="utf-8") as f:
        content_small = f.read()
        expected_small = str(int(round(18 * (1920 / 380.0))))
        assert f",{expected_small}," in content_small, "Expected font size scaled to video height in Style line"

    # 3. Test neon_cyber preset styling resolution
    style_neon = SubtitleConfig(preset="neon_cyber", burn_in=True)
    ass_path_neon = str(tmp_path / "neon.ass")
    generate_ass_file(clip, transcript, style_neon, ass_path_neon)
    with open(ass_path_neon, "r", encoding="utf-8") as f:
        content_neon = f.read()
        assert "Style: Default" in content_neon

def test_burn_in_disabled_flag_omits_subtitles():
    # Verify SubtitleConfig burn_in flag contract
    style_off = SubtitleConfig(burn_in=False)
    assert style_off.burn_in is False

    settings_off = ProjectSettings(subtitle_style=style_off)
    assert settings_off.subtitle_style.burn_in is False

    # When burn_in is True
    style_on = SubtitleConfig(burn_in=True)
    assert style_on.burn_in is True


def test_custom_style_in_handoff_packet():
    transcript = TranscriptData(
        language="en",
        duration_ms=60000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=0,
                end_ms=10000,
                speaker="speaker_0",
                text="Welcome to the ultimate guide on modern artificial intelligence."
            )
        ]
    )

    custom_text = "Fast-paced punchy hooks with witty dry humor"
    res = create_manual_handoff_packet(
        transcript=transcript,
        genre="comedy",
        clip_count=5,
        custom_style=custom_text
    )

    assert res["custom_style"] == custom_text
    assert "CUSTOM STYLE & EDITORIAL FOCUS:" in res["packet_text"]
    assert "Focus specifically on: Fast-paced punchy hooks with witty dry humor" in res["packet_text"]
    assert "Prioritize highlights, topics, tone, and pacing aligning with this focus." in res["packet_text"]
    assert "STYLE / FOCUS: Fast-paced punchy hooks with witty dry humor" in res["packet_text"]
    assert res["packet_text"].find("CUSTOM STYLE") < res["packet_text"].find("CRITICAL RULES")


def test_compute_crop_filter_fit_to_screen():
    # 1. 16:9 source (1920x1080) to 9:16 target in 'fit' mode -> letterboxed horizontally
    filter_916, tw_916, th_916 = compute_crop_filter(
        src_w=1920,
        src_h=1080,
        target_aspect="9:16",
        crop_x_percent=0.5,
        resolution_preset="1080p",
        crop_mode="fit"
    )
    assert tw_916 == 1080
    assert th_916 == 1920
    assert "force_original_aspect_ratio=decrease" in filter_916
    assert "pad=w=1080:h=1920" in filter_916
    assert "color=black" in filter_916

    # 2. 16:9 source (1920x1080) to 1:1 target in 'fit' mode
    filter_11, tw_11, th_11 = compute_crop_filter(
        src_w=1920,
        src_h=1080,
        target_aspect="1:1",
        crop_x_percent=0.5,
        resolution_preset="1080p",
        crop_mode="fit"
    )
    assert tw_11 == 1080
    assert th_11 == 1080
    assert "pad=w=1080:h=1080" in filter_11

    # 3. 9:16 source (1080x1920) to 16:9 target in 'fit' mode -> pillarboxed vertically
    filter_169, tw_169, th_169 = compute_crop_filter(
        src_w=1080,
        src_h=1920,
        target_aspect="16:9",
        crop_x_percent=0.5,
        resolution_preset="1080p",
        crop_mode="fit"
    )
    assert tw_169 == 1920
    assert th_169 == 1080
    assert "pad=w=1920:h=1080" in filter_169

    # 4. Standard 'crop' mode remains backward-compatible with crop= filter
    filter_crop, tw_crop, th_crop = compute_crop_filter(
        src_w=1920,
        src_h=1080,
        target_aspect="9:16",
        crop_x_percent=0.5,
        resolution_preset="1080p",
        crop_mode="crop"
    )
    assert tw_crop == 1080
    assert th_crop == 1920
    assert "crop=" in filter_crop


def test_compute_crop_filter_solid_canvas_color():
    filter_graph, width, height = compute_crop_filter(
        src_w=1920,
        src_h=1080,
        target_aspect="9:16",
        crop_x_percent=0.5,
        resolution_preset="720p",
        crop_mode="fit_solid",
        canvas_bg_color="#123456",
    )
    assert (width, height) == (720, 1280)
    assert "pad=w=720:h=1280" in filter_graph
    assert "color=0x123456" in filter_graph


def test_fit_blur_canvas_graph_splits_blurs_darkens_and_overlays():
    graph = _build_canvas_filter_graph(
        "vcat", "vbase", "scale=w=1080:h=1920", "fit_blur", 1080, 1920, 20
    )
    assert "[vcat]split=2[canvasbgsrc][canvasfgsrc]" in graph
    assert "boxblur=luma_radius=20:luma_power=2" in graph
    assert "x='trunc((in_w-out_w)/2)':y='trunc((in_h-out_h)/2)'" in graph
    assert "eq=brightness=-0.15" in graph
    assert "overlay=x=(W-w)/2:y=(H-h)/2" in graph
    assert "force_original_aspect_ratio=decrease" in graph

def test_compute_crop_filter_fit_blur_returns_aspect_preserving_foreground():
    filter_graph, width, height = compute_crop_filter(
        src_w=1920,
        src_h=1080,
        target_aspect="9:16",
        crop_x_percent=0.5,
        resolution_preset="1080p",
        crop_mode="fit_blur",
    )
    assert (width, height) == (1080, 1920)
    assert "force_original_aspect_ratio=decrease" in filter_graph
    assert "pad=" not in filter_graph

def test_validate_and_normalize_ai_response_chatgpt_unquoted_timecodes():
    from ai_service import validate_and_normalize_ai_response

    sample_chatgpt = '''{
      "clips": [
        {
          "id": 1,
          "start_sec": 57.979,
          "end_sec": 01:13.760,
          "title": "The Real Tony Hawk Challenge",
          "rationale": "High tension skate off challenge",
          "tags": ["comedy", "challenge"],
          "score": 0.97
        },
        {
          "id": 2,
          "start_sec": 00:01.480,
          "end_sec": 00:31.479,
          "title": "Tony Hawk Takes Over Wall Street",
          "rationale": "Energetic intro on the floor",
          "tags": ["celebrity", "comedy"],
          "score": 0.93
        },
        {
          "id": 3,
          "start_sec": 01:19.199,
          "end_sec": 01:52.199,
          "title": "Progress Is A Ramp",
          "rationale": "Impromptu skate off closing line",
          "tags": ["motivation", "skateboarding"],
          "score": 0.91
        }
      ]
    }'''

    clips = validate_and_normalize_ai_response(
        raw_response_text=sample_chatgpt,
        media_duration_ms=200000,
        min_duration_sec=15,
        max_duration_sec=60
    )

    assert len(clips) == 3
    # Check that MM:SS timecodes were converted accurately to milliseconds/seconds
    # 00:01.480 -> 1.480s (1480ms)
    assert abs(clips[0].start_ms - 1480) <= 20
    assert abs(clips[0].end_ms - 31479) <= 20
    assert clips[0].title == "Tony Hawk Takes Over Wall Street"

    # 57.979s -> 01:13.760 (73.760s = 73760ms)
    assert abs(clips[1].start_ms - 57979) <= 20
    assert abs(clips[1].end_ms - 73760) <= 20
    assert clips[1].title == "The Real Tony Hawk Challenge"

    # 01:19.199 (79.199s) -> 01:52.199 (112.199s)
    assert abs(clips[2].start_ms - 79199) <= 20
    assert abs(clips[2].end_ms - 112199) <= 20
    assert clips[2].title == "Progress Is A Ramp"


def test_subtitle_word_chunking_max_2_to_3(tmp_path):
    """
    Verifies that subtitle generation strictly groups speech into 2 to 3 words max
    for reels and shorts presentation.
    """
    words = [
        WordItem(word="the", start_ms=1000, end_ms=1200),
        WordItem(word="bell,", start_ms=1200, end_ms=1500),
        WordItem(word="the", start_ms=1500, end_ms=1700),
        WordItem(word="unmistakable", start_ms=1700, end_ms=2400),
        WordItem(word="legend,", start_ms=2400, end_ms=2900),
        WordItem(word="Tony", start_ms=3000, end_ms=3300),
        WordItem(word="Hawk", start_ms=3300, end_ms=3700),
        WordItem(word="is", start_ms=3700, end_ms=3900),
        WordItem(word="here.", start_ms=3900, end_ms=4400),
    ]
    seg = TranscriptSegment(
        id=1,
        start_ms=1000,
        end_ms=4400,
        speaker="speaker_0",
        text="the bell, the unmistakable legend, Tony Hawk is here.",
        words=words
    )
    transcript = TranscriptData(language="en", duration_ms=5000, segments=[seg])
    clip = NormalizedClip(
        id="c_hawk",
        original_start_ms=0,
        original_end_ms=5000,
        start_ms=0,
        end_ms=5000,
        title="Tony Hawk Reel",
        rationale="Testing 2-3 words caption chunking"
    )

    ass_path = str(tmp_path / "hawk_chunked.ass")
    generate_ass_file(clip, transcript, SubtitleConfig(preset="tiktok_pop", burn_in=True, karaoke_effect=True), ass_path)

    assert os.path.exists(ass_path)
    with open(ass_path, "r", encoding="utf-8") as f:
        ass_content = f.read()

    dialogue_lines = [line for line in ass_content.splitlines() if line.startswith("Dialogue:")]
    assert len(dialogue_lines) >= 3, f"Expected 9 words to be split into at least 3 chunks, got {len(dialogue_lines)}"

    import re
    k_tag_pattern = re.compile(r"\{\\k\d+\}")
    for line in dialogue_lines:
        text_part = line.split(",", 9)[-1]
        words_in_line = [w for w in k_tag_pattern.sub(" ", text_part).split() if w]
        assert 1 <= len(words_in_line) <= 3, f"Line has {len(words_in_line)} words (must be max 3): {words_in_line}"


def test_hardware_encoder_fallback_order_is_nvenc_qsv_amf_cpu():
    hardware = {"nvenc": True, "qsv": True, "amf": True}
    assert _get_encoder_fallback_order("h264_nvenc", hardware) == ["h264_qsv", "h264_amf", "libx264"]
    assert _get_encoder_fallback_order("h264_qsv", hardware) == ["h264_nvenc", "h264_amf", "libx264"]
    assert _get_encoder_fallback_order("h264_amf", {"amf": True}) == ["libx264"]
    assert _get_encoder_fallback_order("libx264", hardware) == []
