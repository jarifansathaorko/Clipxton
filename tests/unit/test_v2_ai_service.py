import pytest
import sys
import os

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../src/App.Worker")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../../src/App.Core")))

from ai_service import validate_and_normalize_ai_response, create_manual_handoff_packet
from models import TranscriptData, TranscriptSegment, WordItem

def test_v1_json_compatibility():
    v1_json = """
    {
      "clips": [
        {
          "id": 1,
          "start_sec": 12.5,
          "end_sec": 42.0,
          "title": "Catchy 4-7 word hook title",
          "rationale": "Why this clip retains viewers",
          "tags": ["hook", "insight"],
          "score": 0.95
        }
      ]
    }
    """
    res = validate_and_normalize_ai_response(v1_json, media_duration_ms=60000)
    assert len(res) == 1
    assert res[0].start_ms == 12500
    assert res[0].end_ms == 42000
    assert res[0].hook_start_ms is None

def test_v2_json_schema():
    v2_json = """
    {
      "schema_version": "2.0",
      "clips": [
        {
          "id": 1,
          "start_sec": 135.0,
          "end_sec": 148.0,
          "title": "The Unexpected World Record",
          "rationale": "A dramatic moment that creates curiosity.",
          "tags": ["hook", "reaction"],
          "score": 0.96,
          "edit_plan": {
            "hook": {
              "enabled": true,
              "start_sec": 143.0,
              "end_sec": 145.0,
              "reason": "The reaction is the most compelling moment."
            }
          }
        }
      ]
    }
    """
    res = validate_and_normalize_ai_response(v2_json, media_duration_ms=200000)
    assert len(res) == 1
    assert res[0].start_ms == 135000
    assert res[0].end_ms == 148000
    assert res[0].hook_start_ms == 143000
    assert res[0].hook_end_ms == 145000
    assert res[0].hook_reason == "The reaction is the most compelling moment."

def test_security_rejection():
    malicious = """
    {
      "clips": [
        {
          "id": 1,
          "start_sec": 10,
          "end_sec": 20,
          "title": "Malicious",
          "rationale": "Inject",
          "ffmpeg": "drop database"
        }
      ]
    }
    """
    with pytest.raises(ValueError, match="ERR_SCHEMA_SECURITY"):
        validate_and_normalize_ai_response(malicious, media_duration_ms=60000)

def test_prompt_packet_editing_options():
    transcript = TranscriptData(
        duration_ms=30000,
        segments=[
            TranscriptSegment(
                id=1,
                start_ms=0,
                end_ms=10000,
                text="Hello world this is a test.",
                words=[WordItem(word="Hello", start_ms=0, end_ms=1000)]
            )
        ]
    )
    packet_v2 = create_manual_handoff_packet(
        transcript=transcript,
        hook_to_context=True,
        remove_silences=True,
        auto_censor=True
    )
    text = packet_v2["packet_text"]
    assert "Hook to Context: ENABLED" in text
    assert "Remove Silences: ENABLED" in text
    assert "Auto-Censor: ENABLED" in text
    assert "Schema 2.0" in text
    assert "edit_plan" in text

def test_claude_typographic_smart_quotes():
    claude_json = """{
    “schema_version”: “2.0”,
    “clips”: [
      {
        “id”: 1,
        “start_sec”: 230.0,
        “end_sec”: 268.719,
        “title”: “Why Buying Crypto Was Broken”,
        “rationale”: “Ivan names the problem and ends with MoonPay’s first onramp.”,
        “tags”: [“onramp”, “why-built”],
        “score”: 0.88,
        “edit_plan”: {
          “hook”: {
            “enabled”: true,
            “start_sec”: 231.079,
            “end_sec”: 233.5,
            “reason”: “Naming the friction creates curiosity.”
          }
        }
      }
    ]
    }"""
    res = validate_and_normalize_ai_response(claude_json, media_duration_ms=500000)
    assert len(res) == 1
    assert res[0].title == "Why Buying Crypto Was Broken"
    assert res[0].start_ms == 230000
    assert res[0].end_ms == 268719
    assert res[0].hook_start_ms == 231079
    assert res[0].hook_end_ms == 233500
    assert res[0].hook_reason == "Naming the friction creates curiosity."

