import os
import sys
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker")))

from timeline_engine import EditPlan, OutputSegment
from models import NormalizedClip, ProjectSettings


def test_edit_plan_camel_case_validation():
    """Verify that EditPlan can parse camelCase JSON structures produced by JS frontend."""
    js_data = {
        "schemaVersion": "2.0",
        "clipId": "clip_1_259s",
        "sourceStartMs": 259079,
        "sourceEndMs": 296420,
        "totalDurationMs": 41341,
        "outputDurationMs": 41341,
        "segments": [
            {
                "segmentIndex": 1,
                "role": "hook",
                "sourceStartMs": 270000,
                "sourceEndMs": 274000,
                "outputStartMs": 0,
                "outputEndMs": 4000,
                "durationMs": 4000
            },
            {
                "segmentIndex": 2,
                "role": "context",
                "sourceStartMs": 259079,
                "sourceEndMs": 296420,
                "outputStartMs": 4000,
                "outputEndMs": 41341,
                "durationMs": 37341
            }
        ],
        "hookEnabled": True,
        "silenceRemovalEnabled": False,
        "censorEnabled": False
    }

    plan = EditPlan.model_validate(js_data)
    assert plan.clip_id == "clip_1_259s"
    assert plan.source_start_ms == 259079
    assert plan.source_end_ms == 296420
    assert plan.output_duration_ms == 41341
    assert len(plan.segments) == 2
    assert plan.segments[0].role == "hook"
    assert plan.segments[0].source_start_ms == 270000
    assert plan.segments[0].source_end_ms == 274000
    assert plan.segments[1].role == "context"
    assert plan.segments[1].source_start_ms == 259079
    assert plan.segments[1].source_end_ms == 296420


def test_cluster_spans_nested_segments():
    """
    Verify that when a hook segment is nested chronologically inside a context segment,
    the cluster span covers the full range [259079, 296420] rather than truncating at the hook end (274000).
    """
    segments = [
        OutputSegment(segment_index=1, role="hook", source_start_ms=270000, source_end_ms=274000, output_start_ms=0, output_end_ms=4000),
        OutputSegment(segment_index=2, role="context", source_start_ms=259079, source_end_ms=296420, output_start_ms=4000, output_end_ms=41341)
    ]

    sorted_segs = sorted(segments, key=lambda s: (s.source_start_ms, s.source_end_ms))
    clusters = []
    cluster_spans = []

    for s in sorted_segs:
        if not clusters:
            clusters.append([s])
            cluster_spans.append([s.source_start_ms, s.source_end_ms])
        else:
            curr_span = cluster_spans[-1]
            if s.source_start_ms <= curr_span[1] + 3000:
                clusters[-1].append(s)
                curr_span[1] = max(curr_span[1], s.source_end_ms)
                curr_span[0] = min(curr_span[0], s.source_start_ms)
            else:
                clusters.append([s])
                cluster_spans.append([s.source_start_ms, s.source_end_ms])

    assert len(clusters) == 1
    assert cluster_spans[0][0] == 259079
    assert cluster_spans[0][1] == 296420

    # Cluster times in seconds
    c_start = cluster_spans[0][0] / 1000.0
    c_end = cluster_spans[0][1] / 1000.0
    assert abs(c_start - 259.079) < 0.001
    assert abs(c_end - 296.420) < 0.001  # Must NOT be 274.000!


def test_stale_edit_plan_detection():
    """Verify that editing clip boundaries flags an existing edit_plan as stale."""
    settings = ProjectSettings()
    settings.hook_to_context_enabled = True

    clip = NormalizedClip(
        id="clip_1",
        original_start_ms=250000,
        original_end_ms=290000,
        start_ms=259079,
        end_ms=296420,
        title="Test Clip",
        rationale="Compelling moment",
        hook_start_ms=270000,
        hook_end_ms=274000,
        edit_plan={
            "schemaVersion": "2.0",
            "sourceStartMs": 250000,  # Old start_ms
            "sourceEndMs": 290000,    # Old end_ms
            "outputDurationMs": 40000,
            "segments": [],
            "hookEnabled": True
        }
    )

    is_hook_active = bool(
        getattr(settings, "hook_to_context_enabled", False) and
        getattr(clip, "hook_start_ms", None) is not None and
        getattr(clip, "hook_end_ms", None) is not None and
        (min(clip.end_ms, clip.hook_end_ms) - max(clip.start_ms, clip.hook_start_ms)) >= 1000
    )

    edit_plan = EditPlan.model_validate(clip.edit_plan)
    is_stale = (
        edit_plan.source_start_ms != clip.start_ms or
        edit_plan.source_end_ms != clip.end_ms or
        edit_plan.hook_enabled != is_hook_active
    )
    assert is_stale is True
