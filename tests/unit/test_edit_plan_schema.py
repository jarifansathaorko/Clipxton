import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CORE_PATH = ROOT / "src" / "App.Core"
if str(CORE_PATH) not in sys.path:
    sys.path.insert(0, str(CORE_PATH))

from models import NormalizedClip, ProjectSettings, RawClipSuggestion


def test_project_settings_accepts_new_canvas_modes_and_defaults():
    settings = ProjectSettings(crop_mode="fit_blur")
    assert settings.crop_mode == "fit_blur"
    assert settings.canvas_bg_color == "#000000"
    assert settings.blur_strength == 20

    solid = ProjectSettings(crop_mode="fit_solid", canvas_bg_color="#123ABC")
    assert solid.crop_mode == "fit_solid"
    assert solid.canvas_bg_color == "#123ABC"


def test_project_settings_rejects_invalid_canvas_configuration():
    import pytest

    with pytest.raises(ValueError):
        ProjectSettings(crop_mode="arbitrary_filtergraph")
    with pytest.raises(ValueError):
        ProjectSettings(canvas_bg_color="red")
    with pytest.raises(ValueError):
        ProjectSettings(blur_strength=101)


def test_normalized_clip_carries_per_clip_canvas_configuration():
    clip = NormalizedClip(
        id="clip-1",
        original_start_ms=0,
        original_end_ms=5000,
        start_ms=0,
        end_ms=5000,
        title="Sample",
        rationale="Test clip",
        crop_mode="fit_solid",
        canvas_bg_color="#FEDCBA",
        blur_strength=12,
    )
    assert clip.crop_mode == "fit_solid"
    assert clip.canvas_bg_color == "#FEDCBA"
    assert clip.blur_strength == 12


def test_legacy_manifest_crop_modes_and_missing_canvas_values_remain_valid():
    settings = ProjectSettings(crop_mode="fit")
    clip = NormalizedClip(
        id="legacy",
        original_start_ms=0,
        original_end_ms=1000,
        start_ms=0,
        end_ms=1000,
        title="Legacy",
        rationale="Existing manifest",
        crop_mode="fit",
    )
    assert settings.crop_mode == "fit"
    assert clip.crop_mode == "fit"
    assert clip.canvas_bg_color is None
    assert clip.blur_strength is None


def test_raw_suggestion_preserves_structured_segments_and_hook_plan():
    suggestion = RawClipSuggestion.model_validate({
        "id": "mix-1",
        "segments": [
            {"start_sec": 18.2, "end_sec": 20.4, "role": "hook"},
            {"start_sec": 4.0, "end_sec": 8.5, "role": "context"},
        ],
        "title": "Mixed moments",
        "rationale": "A hook followed by context",
        "edit_plan": {
            "hook": {"enabled": True, "start_sec": 18.2, "end_sec": 20.4},
            "segments": [{"start_sec": 18.2, "end_sec": 20.4, "role": "hook"}],
        },
    })
    assert suggestion.segments[0]["role"] == "hook"
    assert suggestion.edit_plan.hook.start_sec == 18.2
    assert suggestion.edit_plan.segments[0]["role"] == "hook"
