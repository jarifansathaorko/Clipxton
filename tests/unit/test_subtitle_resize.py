"""
Unit tests for interactive subtitle resizing and export font size contract.
"""

import os
import sys
import tempfile
import pytest

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from models import (
    NormalizedClip,
    SubtitleConfig,
    TranscriptData,
    TranscriptSegment,
    WordItem,
    ProjectSettings
)
from video_processor import generate_ass_file


def test_normalized_clip_subtitle_font_size_field():
    clip = NormalizedClip(
        id="c1",
        original_start_ms=0,
        original_end_ms=10000,
        start_ms=0,
        end_ms=10000,
        title="Test Clip",
        rationale="Testing subtitle font size",
        subtitle_font_size=36
    )
    assert clip.subtitle_font_size == 36

    default_clip = NormalizedClip(
        id="c2",
        original_start_ms=0,
        original_end_ms=10000,
        start_ms=0,
        end_ms=10000,
        title="Default Clip",
        rationale="Testing default"
    )
    assert default_clip.subtitle_font_size is None


def test_generate_ass_file_uses_clip_subtitle_font_size():
    with tempfile.TemporaryDirectory() as tmpdir:
        ass_path = os.path.join(tmpdir, "test_resized.ass")
        clip = NormalizedClip(
            id="c_custom_size",
            original_start_ms=1000,
            original_end_ms=5000,
            start_ms=1000,
            end_ms=5000,
            title="Custom Sized Subtitles",
            rationale="Test",
            subtitle_font_size=42  # User dragged subtitle to 42px in preview
        )
        style = SubtitleConfig(preset="tiktok_pop", font_size=28)
        transcript = TranscriptData(
            duration_ms=10000,
            language="en",
            segments=[
                TranscriptSegment(
                    id=0,
                    start_ms=1200,
                    end_ms=4500,
                    text="asking how they",
                    words=[
                        WordItem(word="asking", start_ms=1200, end_ms=2000),
                        WordItem(word="how", start_ms=2000, end_ms=2800),
                        WordItem(word="they", start_ms=2800, end_ms=3600)
                    ]
                )
            ]
        )

        generate_ass_file(clip, transcript, style, ass_path, 1080, 1920)

        with open(ass_path, "r", encoding="utf-8") as f:
            content = f.read()

        # Target height is 1920, preview reference canvas height is 380
        # scale_factor = 1920 / 380.0 = 5.0526...
        # 42 * (1920/380) = ~212
        # If default 28 was used, it would be 28 * (1920/380) = ~141
        scale = 1920 / 380.0
        expected_scaled_font_size = int(round(42 * scale))
        assert f"Style: Default,Arial,{expected_scaled_font_size}" in content


def test_generate_ass_file_fallback_to_style_font_size():
    with tempfile.TemporaryDirectory() as tmpdir:
        ass_path = os.path.join(tmpdir, "test_default_size.ass")
        clip = NormalizedClip(
            id="c_default_size",
            original_start_ms=1000,
            original_end_ms=5000,
            start_ms=1000,
            end_ms=5000,
            title="Default Sized Subtitles",
            rationale="Test"
            # subtitle_font_size is None
        )
        style = SubtitleConfig(preset="tiktok_pop", font_size=28)
        transcript = TranscriptData(
            duration_ms=10000,
            language="en",
            segments=[
                TranscriptSegment(
                    id=0,
                    start_ms=1200,
                    end_ms=4500,
                    text="asking how they",
                    words=[
                        WordItem(word="asking", start_ms=1200, end_ms=2000)
                    ]
                )
            ]
        )

        generate_ass_file(clip, transcript, style, ass_path, 1080, 1920)

        with open(ass_path, "r", encoding="utf-8") as f:
            content = f.read()

        scale = 1920 / 380.0
        expected_scaled_font_size = int(round(28 * scale))
        assert f"Style: Default,Arial,{expected_scaled_font_size}" in content


def test_generate_ass_file_uses_live_preview_canvas_height_for_typography():
    with tempfile.TemporaryDirectory() as tmpdir:
        ass_path = os.path.join(tmpdir, "test_live_preview_height.ass")
        clip = NormalizedClip(
            id="c_live_preview_height",
            original_start_ms=0,
            original_end_ms=5000,
            start_ms=0,
            end_ms=5000,
            title="Live Preview Height",
            rationale="Verify the export uses the resized preview canvas as its scale reference",
            subtitle_font_size=24,
            on_screen_text_font_size=24
        )
        style = SubtitleConfig(preset="tiktok_pop", font_size=24)

        generate_ass_file(
            clip,
            None,
            style,
            ass_path,
            1080,
            1920,
            preview_canvas_height=400.0
        )

        content = open(ass_path, "r", encoding="utf-8").read()
        expected_size = int(round(24 * (1920 / 400.0)))
        assert f"Style: Default,Arial,{expected_size}" in content
        assert f"Style: TitleHeader,Arial,{expected_size}" in content


def test_normalized_clip_logo_fields():
    clip = NormalizedClip(
        id="c_logo",
        original_start_ms=0,
        original_end_ms=10000,
        start_ms=0,
        end_ms=10000,
        title="Clip with Logo",
        rationale="Logo test",
        logo_path="C:/path/to/brand_logo.png",
        logo_enabled=True,
        logo_pos_x_percent=0.88,
        logo_pos_y_percent=0.10,
        logo_width_percent=0.22,
        logo_opacity=0.9
    )
    assert clip.logo_path == "C:/path/to/brand_logo.png"
    assert clip.logo_enabled is True
    assert clip.logo_pos_x_percent == 0.88
    assert clip.logo_pos_y_percent == 0.10
    assert clip.logo_width_percent == 0.22
    assert clip.logo_opacity == 0.9


def test_project_settings_logo_fields():
    from models import ProjectSettings
    settings = ProjectSettings(
        logo_path="C:/brand/watermark.png",
        logo_enabled=True,
        logo_pos_x_percent=0.85,
        logo_pos_y_percent=0.12,
        logo_width_percent=0.18,
        logo_opacity=1.0
    )
    assert settings.logo_path == "C:/brand/watermark.png"
    assert settings.logo_enabled is True
    assert settings.logo_width_percent == 0.18


def test_custom_subtitle_and_title_styling():
    with tempfile.TemporaryDirectory() as tmpdir:
        ass_path = os.path.join(tmpdir, "test_custom_adv.ass")
        clip = NormalizedClip(
            id="c_custom_adv",
            original_start_ms=0,
            original_end_ms=5000,
            start_ms=0,
            end_ms=5000,
            title="Custom Title Hook",
            rationale="Test adv styling",
            on_screen_text="Dynamic Custom Title Hook",
            on_screen_text_case="uppercase",
            on_screen_text_font_family="Montserrat",
            on_screen_text_color="#00FFCC",
            on_screen_text_stroke_color="#FF007F",
            on_screen_text_stroke_width=4
        )
        style = SubtitleConfig(
            preset="custom",
            font_family="Montserrat",
            text_case="uppercase",
            primary_color="#D30303",
            highlight_color="#E8E7DE",
            stroke_color="#FB18BF",
            stroke_width=5,
            background_box="boxed"
        )
        transcript = TranscriptData(
            duration_ms=5000,
            language="en",
            segments=[
                TranscriptSegment(
                    id=1,
                    start_ms=100,
                    end_ms=4000,
                    text="like the price",
                    words=[
                        WordItem(word="like", start_ms=100, end_ms=1000),
                        WordItem(word="the", start_ms=1100, end_ms=2000),
                        WordItem(word="price", start_ms=2100, end_ms=3500)
                    ]
                )
            ]
        )

        generate_ass_file(clip, transcript, style, ass_path, 1080, 1920)

        with open(ass_path, "r", encoding="utf-8") as f:
            content = f.read()

        assert "Style: Default,Montserrat" in content
        assert "Style: TitleHeader,Montserrat" in content
        assert "BorderStyle, Outline, Shadow" in content
        # Check that uppercase transformation happened for words
        assert "LIKE" in content and "THE" in content and "PRICE" in content
        # Check that title is uppercase and rendered (wrapped with \N)
        assert "DYNAMIC CUSTOM" in content and "TITLE HOOK" in content


def test_subtitle_box_width_margins():
    with tempfile.TemporaryDirectory() as tmpdir:
        ass_path = os.path.join(tmpdir, "test_box_width.ass")
        clip = NormalizedClip(
            id="c_box_w",
            original_start_ms=0,
            original_end_ms=5000,
            start_ms=0,
            end_ms=5000,
            title="Box Width Clip",
            rationale="Test",
            subtitle_width_percent=0.80  # 80% width on 1080px width canvas -> 108px margins
        )
        style = SubtitleConfig(preset="tiktok_pop")
        transcript = TranscriptData(
            duration_ms=5000,
            language="en",
            segments=[
                TranscriptSegment(
                    id=1,
                    start_ms=0,
                    end_ms=4000,
                    text="testing box width margins",
                    words=[WordItem(word="testing", start_ms=0, end_ms=1000)]
                )
            ]
        )

        generate_ass_file(clip, transcript, style, ass_path, 1080, 1920)

        with open(ass_path, "r", encoding="utf-8") as f:
            content = f.read()

        # (1080 * (1 - 0.80)) / 2 = 108
        assert ",108,108," in content


def test_project_settings_apply_to_all_clips():
    settings = ProjectSettings(apply_to_all_clips=True)
    assert settings.apply_to_all_clips is True
    settings_default = ProjectSettings()
    assert settings_default.apply_to_all_clips is False


def test_generate_ass_file_per_clip_custom_colors_and_stroke():
    with tempfile.TemporaryDirectory() as tmpdir:
        ass_path = os.path.join(tmpdir, "test_per_clip_colors.ass")
        clip = NormalizedClip(
            id="c_custom_colors",
            original_start_ms=0,
            original_end_ms=5000,
            start_ms=0,
            end_ms=5000,
            title="Custom Colors Clip",
            rationale="Test",
            subtitle_primary_color="#ed0c0c",
            subtitle_highlight_color="#d93fc5",
            subtitle_stroke_color="#5ecc14",
            subtitle_stroke_width=5,
            subtitle_font_family="Montserrat",
            subtitle_text_case="uppercase"
        )
        style = SubtitleConfig(preset="tiktok_pop")
        transcript = TranscriptData(
            duration_ms=5000,
            language="en",
            segments=[
                TranscriptSegment(
                    id=1,
                    start_ms=0,
                    end_ms=4000,
                    text="like the price",
                    words=[
                        WordItem(word="like", start_ms=0, end_ms=1000),
                        WordItem(word="the", start_ms=1000, end_ms=2000),
                        WordItem(word="price", start_ms=2000, end_ms=3000),
                    ]
                )
            ]
        )
        generate_ass_file(clip, transcript, style, ass_path, 1080, 1920)

        with open(ass_path, "r", encoding="utf-8") as f:
            content = f.read()

        assert "Montserrat" in content
        assert "&h0014cc5e&" in content.lower()
        assert "&h00c53fd9&" in content.lower()
        assert "LIKE" in content and "PRICE" in content




