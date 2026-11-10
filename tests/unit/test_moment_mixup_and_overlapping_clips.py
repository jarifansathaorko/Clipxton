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

from models import NormalizedClip, RawClipSuggestion, ProjectSettings
from ai_service import validate_and_normalize_ai_response
from timeline_engine import build_edit_plan, remap_transcript_words

def test_11_clips_from_short_video_all_accepted():
    """
    Verifies that when an AI generates 11 viral clips from a short 60s source clip,
    Clipxton accepts ALL 11 clips and does NOT drop them due to overlap.
    """
    clips_payload = {
        "clips": [
            {
                "id": i + 1,
                "start_sec": max(0.0, i * 3.5),
                "end_sec": min(60.0, max(0.0, i * 3.5) + 10.0),
                "title": f"Viral Clip #{i + 1} High Energy",
                "rationale": f"High engagement hook angle #{i + 1}",
                "tags": ["hook", "viral"],
                "score": 0.90 - (i * 0.01)
            }
            for i in range(11)
        ]
    }
    raw_json = json.dumps(clips_payload)

    # Short-source tolerance is inferred from the requested clip count.
    normalized = validate_and_normalize_ai_response(
        raw_response_text=raw_json,
        media_duration_ms=60000,
        min_duration_sec=10,
        max_duration_sec=30,
        requested_clip_count=11
    )
    assert len(normalized) == 11, f"Expected 11 clips, got {len(normalized)}"

    # 2. Auto-detection on short video (< 11 * 10s = 110s) when allow_overlap is None
    auto_normalized = validate_and_normalize_ai_response(
        raw_response_text=raw_json,
        media_duration_ms=60000,
        min_duration_sec=10,
        max_duration_sec=30
    )
    assert len(auto_normalized) == 11, f"Expected auto-detection to preserve all 11 clips, got {len(auto_normalized)}"


def test_multi_segment_moment_mixup_parsing():
    """
    Verifies that multi-segment cuts (splicing non-contiguous moments: hook + buildup + climax)
    are correctly parsed into NormalizedClip with segment metadata.
    """
    payload = {
        "clips": [
            {
                "id": "mixup_1",
                "title": "Unreal Climax Knockout",
                "rationale": "Hook from final scene spliced before early buildup",
                "tags": ["mixup", "knockout"],
                "score": 0.98,
                "segments": [
                    { "start_sec": 45.0, "end_sec": 48.5, "role": "hook" },
                    { "start_sec": 5.0, "end_sec": 18.0, "role": "context" },
                    { "start_sec": 42.0, "end_sec": 50.0, "role": "climax" }
                ]
            }
        ]
    }
    raw_json = json.dumps(payload)

    clips = validate_and_normalize_ai_response(
        raw_response_text=raw_json,
        media_duration_ms=60000,
        min_duration_sec=10,
        max_duration_sec=60
    )

    assert len(clips) == 1
    c = clips[0]
    assert c.title == "Unreal Climax Knockout"
    assert c.segments is not None
    assert len(c.segments) == 3

    # Segments in ms
    assert c.segments[0]["start_ms"] == 45000
    assert c.segments[0]["end_ms"] == 48500
    assert c.segments[0]["role"] == "hook"

    assert c.segments[1]["start_ms"] == 5000
    assert c.segments[1]["end_ms"] == 18000

    assert c.segments[2]["start_ms"] == 42000
    assert c.segments[2]["end_ms"] == 50000

    # Bounding start and end
    assert c.start_ms == 5000
    assert c.end_ms == 50000


def test_montage_mixup_requires_multiple_segments_and_selected_assembled_duration():
    payload = {"clips": [{
        "title": "Short montage",
        "segments": [
            {"start_sec": 10, "end_sec": 12, "role": "hook"},
            {"start_sec": 30, "end_sec": 33, "role": "payoff"},
        ],
    }]}
    valid = validate_and_normalize_ai_response(
        raw_response_text=json.dumps(payload),
        media_duration_ms=60_000,
        min_duration_sec=5,
        max_duration_sec=5,
        content_type="montage_mixup",
    )
    assert len(valid) == 1
    assert sum(segment["end_ms"] - segment["start_ms"] for segment in valid[0].segments) == 5_000

    payload["clips"][0]["segments"] = [{"start_sec": 10, "end_sec": 15, "role": "hook"}]
    with pytest.raises(ValueError, match="No valid clips"):
        validate_and_normalize_ai_response(
            raw_response_text=json.dumps(payload),
            media_duration_ms=60_000,
            min_duration_sec=5,
            max_duration_sec=5,
            content_type="montage_mixup",
        )


def test_montage_small_duration_overruns_are_trimmed_instead_of_dropping_clips():
    clips = [
        {
            "title": "Long hook",
            "score": 0.96,
            "segments": [
                {"start_sec": 60.0, "end_sec": 82.859, "role": "hook"},
                {"start_sec": 30.0, "end_sec": 37.699, "role": "climax"},
            ],
        },
        {
            "title": "Long climax",
            "score": 0.94,
            "segments": [
                {"start_sec": 15.0, "end_sec": 29.659, "role": "hook"},
                {"start_sec": 49.1, "end_sec": 50.5, "role": "context"},
                {"start_sec": 0.0, "end_sec": 15.0, "role": "climax"},
            ],
        },
        {
            "title": "Short payoff",
            "score": 0.92,
            "segments": [
                {"start_sec": 49.1, "end_sec": 50.5, "role": "hook"},
                {"start_sec": 24.0, "end_sec": 29.659, "role": "context"},
                {"start_sec": 60.0, "end_sec": 82.859, "role": "climax"},
                {"start_sec": 90.0, "end_sec": 90.5, "role": "payoff"},
            ],
        },
    ]
    normalized = validate_and_normalize_ai_response(
        raw_response_text=json.dumps({"clips": clips}),
        media_duration_ms=90_500,
        min_duration_sec=10,
        max_duration_sec=30,
        requested_clip_count=3,
        content_type="montage_mixup",
    )

    assert len(normalized) == 3
    by_title = {clip.title: clip for clip in normalized}
    for clip in normalized:
        assembled_ms = sum(segment["end_ms"] - segment["start_ms"] for segment in clip.segments)
        assert 10_000 <= assembled_ms <= 30_000
    assert len(by_title["Short payoff"].segments) == 4
    assert by_title["Short payoff"].segments[2]["end_ms"] == 82_441


def test_build_edit_plan_with_segments():
    """
    Verifies that timeline_engine.build_edit_plan constructs seamless sequential OutputSegments
    when passed non-contiguous cuts.
    """
    settings = ProjectSettings()
    segments_in = [
        { "start_ms": 45000, "end_ms": 48000, "role": "hook" },     # 3000 ms
        { "start_ms": 10000, "end_ms": 20000, "role": "context" },  # 10000 ms
        { "start_ms": 52000, "end_ms": 58000, "role": "climax" }   # 6000 ms
    ]

    plan = build_edit_plan(
        clip_id="test_cut",
        start_ms=10000,
        end_ms=58000,
        settings=settings,
        segments=segments_in
    )

    assert plan.output_duration_ms == 19000
    assert len(plan.segments) == 3

    # Segment 1: hook
    assert plan.segments[0].output_start_ms == 0
    assert plan.segments[0].output_end_ms == 3000
    assert plan.segments[0].source_start_ms == 45000
    assert plan.segments[0].source_end_ms == 48000
    assert plan.segments[0].role == "hook"

    # Segment 2: context
    assert plan.segments[1].output_start_ms == 3000
    assert plan.segments[1].output_end_ms == 13000
    assert plan.segments[1].source_start_ms == 10000
    assert plan.segments[1].source_end_ms == 20000

    # Segment 3: climax
    assert plan.segments[2].output_start_ms == 13000
    assert plan.segments[2].output_end_ms == 19000
    assert plan.segments[2].source_start_ms == 52000
    assert plan.segments[2].source_end_ms == 58000

    # Test time mapping: a source event at 46000 (1s into hook) should map to output 1000
    mapped = plan.map_source_time(46000)
    assert mapped == [1000]

    # A source event at 15000 (5s into context) should map to output 3000 + 5000 = 8000
    mapped2 = plan.map_source_time(15000)
    assert mapped2 == [8000]

def test_edit_plan_time_mapping_uses_half_open_boundaries_and_all_roles():
    plan = build_edit_plan(
        clip_id="roles",
        start_ms=0,
        end_ms=30000,
        settings=ProjectSettings(),
        segments=[
            {"start_ms": 20000, "end_ms": 23000, "role": "hook"},
            {"start_ms": 0, "end_ms": 10000, "role": "context"},
            {"start_ms": 25000, "end_ms": 30000, "role": "climax"},
        ],
    )
    assert plan.map_source_time(26000) == [14000]
    source_ms, segment = plan.map_output_time(3000)
    assert source_ms == 0
    assert segment.role == "context"
    source_ms, segment = plan.map_output_time(13000)
    assert source_ms == 25000
    assert segment.role == "climax"


def _validate_clips(clips, *, media_duration_ms=120_000, requested_count=2, allow_overlap=None):
    return validate_and_normalize_ai_response(
        raw_response_text=json.dumps({"clips": clips}),
        media_duration_ms=media_duration_ms,
        min_duration_sec=10,
        max_duration_sec=60,
        allow_overlap=allow_overlap,
        requested_clip_count=requested_count,
    )


def test_near_identical_single_take_clips_are_deduplicated_even_when_overlap_requested():
    clips = [
        {"start_sec": 10, "end_sec": 30, "title": "First", "score": 0.95},
        {"start_sec": 11, "end_sec": 30, "title": "Near copy", "score": 0.90},
    ]

    result = _validate_clips(clips, media_duration_ms=300_000, requested_count=2, allow_overlap=True)

    assert len(result) == 1
    assert result[0].title == "First"


def test_short_video_overlap_tolerance_keeps_distinct_cuts_but_drops_near_clones():
    distinct_cuts = [
        {"start_sec": 0, "end_sec": 20, "title": "Angle one", "score": 0.95},
        {"start_sec": 5, "end_sec": 25, "title": "Angle two", "score": 0.90},
    ]
    near_clones = [
        {"start_sec": 0, "end_sec": 20, "title": "Angle one", "score": 0.95},
        {"start_sec": 1, "end_sec": 21, "title": "Near clone", "score": 0.90},
    ]

    assert len(_validate_clips(distinct_cuts, media_duration_ms=30_000, requested_count=4)) == 2
    assert len(_validate_clips(near_clones, media_duration_ms=30_000, requested_count=4)) == 1


def test_overlap_tolerance_is_not_enabled_for_long_video_even_when_requested():
    clips = [
        {"start_sec": 0, "end_sec": 20, "title": "First", "score": 0.95},
        {"start_sec": 5, "end_sec": 25, "title": "Second", "score": 0.90},
    ]

    result = _validate_clips(clips, media_duration_ms=300_000, requested_count=2, allow_overlap=True)

    assert len(result) == 1


def test_distinct_segment_structures_and_hooks_survive_high_source_overlap():
    bounds = {"start_sec": 0, "end_sec": 30}
    clips = [
        {
            **bounds,
            "title": "Hook at start",
            "score": 0.95,
            "edit_plan": {"hook": {"enabled": True, "start_sec": 1, "end_sec": 4}},
            "segments": [{"start_sec": 0, "end_sec": 10, "role": "hook"}],
        },
        {
            **bounds,
            "title": "Hook at end",
            "score": 0.90,
            "edit_plan": {"hook": {"enabled": True, "start_sec": 20, "end_sec": 24}},
            "segments": [{"start_sec": 20, "end_sec": 30, "role": "climax"}],
        },
    ]

    result = _validate_clips(clips, media_duration_ms=300_000, requested_count=2)

    assert len(result) == 2


def test_distinct_hooks_alone_are_preserved_when_clip_envelopes_match():
    clips = [
        {
            "start_sec": 0,
            "end_sec": 30,
            "title": "Opening hook",
            "score": 0.95,
            "edit_plan": {"hook": {"enabled": True, "start_sec": 1, "end_sec": 4}},
        },
        {
            "start_sec": 0,
            "end_sec": 30,
            "title": "Closing hook",
            "score": 0.90,
            "edit_plan": {"hook": {"enabled": True, "start_sec": 20, "end_sec": 24}},
        },
    ]

    assert len(_validate_clips(clips, media_duration_ms=300_000, requested_count=2)) == 2
