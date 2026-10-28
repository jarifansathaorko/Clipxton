"""
Project Persistence Manager for AI Clipper.
Combines SQLite database for atomic transactions and relational querying
with human-readable versioned JSON manifest (.clipx / project.json).
"""

import os
import sys
import sqlite3
import json
import time
import re
import tempfile
from typing import List, Optional, Dict, Any, Tuple

worker_dir = os.path.dirname(__file__)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)
core_dir = os.path.abspath(os.path.join(worker_dir, "..", "App.Core"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)

from models import (
    ProjectManifest,
    TranscriptData,
    MediaMetadata,
    ProjectSettings,
    NormalizedClip
)

def get_default_projects_dir() -> str:
    user_data = os.environ.get("CLIPXTON_USER_DATA")
    if user_data and user_data.strip():
        return os.path.join(os.path.abspath(user_data), "projects")
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "projects"))

def get_default_db_path() -> str:
    """Returns writable database path in user data dir (packaged) or repo root (dev)."""
    user_data = os.environ.get("CLIPXTON_USER_DATA")
    if user_data and user_data.strip():
        return os.path.join(os.path.abspath(user_data), "projects", "clipxton_projects.db")
    return os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "projects", "clipxton_projects.db"))

DEFAULT_DB_PATH = get_default_db_path()

def get_db_connection(db_path: Optional[str] = None) -> sqlite3.Connection:
    path = db_path or get_default_db_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    return conn

def init_database(db_path: Optional[str] = None):
    """Initializes tables for projects, transcripts, clips, and exports with WAL mode and indices."""
    conn = get_db_connection(db_path)
    cur = conn.cursor()

    cur.execute("PRAGMA journal_mode = WAL;")
    cur.execute("PRAGMA synchronous = NORMAL;")
    cur.execute("PRAGMA foreign_keys = ON;")

    cur.execute("""
    CREATE TABLE IF NOT EXISTS projects (
        project_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version TEXT NOT NULL,
        source_video_path TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_modified TEXT NOT NULL,
        manifest_json TEXT NOT NULL
    )
    """)

    cur.execute("""
    CREATE TABLE IF NOT EXISTS transcripts (
        project_id TEXT PRIMARY KEY,
        language TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        model_used TEXT NOT NULL,
        created_at TEXT NOT NULL,
        transcript_json TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE
    )
    """)

    cur.execute("""
    CREATE TABLE IF NOT EXISTS clips (
        clip_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        start_ms INTEGER NOT NULL,
        end_ms INTEGER NOT NULL,
        title TEXT NOT NULL,
        rationale TEXT NOT NULL,
        score REAL NOT NULL,
        status TEXT NOT NULL,
        export_status TEXT NOT NULL,
        exported_path TEXT,
        clip_json TEXT NOT NULL,
        PRIMARY KEY (clip_id, project_id),
        FOREIGN KEY (project_id) REFERENCES projects(project_id) ON DELETE CASCADE
    )
    """)

    cur.execute("""
    CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    )
    """)

    cur.execute("""
    CREATE TABLE IF NOT EXISTS templates (
        template_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        template_json TEXT NOT NULL
    )
    """)

    # Performance indices for scalability
    cur.execute("CREATE INDEX IF NOT EXISTS idx_clips_project_id ON clips(project_id);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_projects_last_modified ON projects(last_modified DESC);")

    conn.commit()
    conn.close()

def save_project(
    manifest: ProjectManifest,
    transcript: Optional[TranscriptData] = None,
    save_manifest_file: bool = True,
    db_path: Optional[str] = None
) -> str:
    """
    Saves project to SQLite and optionally writes project.json / .clipx.
    """
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}", manifest.project_id):
        raise ValueError("ERR_PROJ_ID: project_id may contain only letters, numbers, dots, underscores, and hyphens.")

    init_database(db_path)
    conn = get_db_connection(db_path)
    cur = conn.cursor()

    manifest.last_modified = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    manifest_str = manifest.model_dump_json(indent=2)

    cur.execute("""
    INSERT INTO projects (project_id, name, version, source_video_path, created_at, last_modified, manifest_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(project_id) DO UPDATE SET
        name=excluded.name,
        source_video_path=excluded.source_video_path,
        last_modified=excluded.last_modified,
        manifest_json=excluded.manifest_json
    """, (
        manifest.project_id,
        manifest.name,
        manifest.version,
        manifest.source_media.file_path,
        manifest.created_at,
        manifest.last_modified,
        manifest_str
    ))

    if transcript:
        trans_str = transcript.model_dump_json(indent=2)
        cur.execute("""
        INSERT INTO transcripts (project_id, language, duration_ms, model_used, created_at, transcript_json)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(project_id) DO UPDATE SET
            language=excluded.language,
            duration_ms=excluded.duration_ms,
            model_used=excluded.model_used,
            transcript_json=excluded.transcript_json
        """, (
            manifest.project_id,
            transcript.language,
            transcript.duration_ms,
            transcript.model_used,
            transcript.created_at,
            trans_str
        ))

    cur.execute("DELETE FROM clips WHERE project_id = ?", (manifest.project_id,))
    for c in manifest.clips:
        c_str = c.model_dump_json()
        cur.execute("""
        INSERT INTO clips (clip_id, project_id, start_ms, end_ms, title, rationale, score, status, export_status, exported_path, clip_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            c.id,
            manifest.project_id,
            c.start_ms,
            c.end_ms,
            c.title,
            c.rationale,
            c.score,
            c.status,
            c.export_status,
            c.exported_file_path,
            c_str
        ))

    conn.commit()
    conn.close()

    if save_manifest_file:
        proj_dir = get_default_projects_dir()
        os.makedirs(proj_dir, exist_ok=True)
        manifest_file = os.path.join(proj_dir, f"{manifest.project_id}.clipx")
        temp_path = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=proj_dir,
                prefix=f".{manifest.project_id}.", suffix=".tmp", delete=False
            ) as f:
                temp_path = f.name
                f.write(manifest_str)
                f.flush()
                os.fsync(f.fileno())
            os.replace(temp_path, manifest_file)
        finally:
            if temp_path and os.path.exists(temp_path):
                os.remove(temp_path)
        return manifest_file

    return manifest.project_id

def load_project(
    project_id_or_path: str,
    db_path: Optional[str] = None
) -> Tuple[ProjectManifest, Optional[TranscriptData]]:
    """
    Loads project from SQLite or from .clipx / project.json file.
    """
    init_database(db_path)

    if os.path.isfile(project_id_or_path):
        with open(project_id_or_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            manifest = ProjectManifest.model_validate(data)
            project_id = manifest.project_id
            transcript = get_transcript_for_project(project_id, db_path)
            return manifest, transcript

    project_id = project_id_or_path
    conn = get_db_connection(db_path)
    cur = conn.cursor()

    cur.execute("SELECT manifest_json FROM projects WHERE project_id = ?", (project_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        raise FileNotFoundError(f"Project '{project_id}' not found in database.")

    manifest = ProjectManifest.model_validate_json(row["manifest_json"])
    transcript = get_transcript_for_project(project_id, db_path)
    conn.close()
    return manifest, transcript

def get_transcript_for_project(project_id: str, db_path: Optional[str] = None) -> Optional[TranscriptData]:
    conn = get_db_connection(db_path)
    cur = conn.cursor()
    cur.execute("SELECT transcript_json FROM transcripts WHERE project_id = ?", (project_id,))
    row = cur.fetchone()
    conn.close()
    if row:
        return TranscriptData.model_validate_json(row["transcript_json"])
    return None

def list_projects(db_path: Optional[str] = None) -> List[Dict[str, Any]]:
    """Lists all stored projects with metadata and clip counts."""
    init_database(db_path)
    conn = get_db_connection(db_path)
    cur = conn.cursor()
    cur.execute("""
    SELECT p.project_id, p.name, p.source_video_path, p.last_modified,
           (SELECT COUNT(*) FROM clips c WHERE c.project_id = p.project_id) AS clip_count
    FROM projects p
    ORDER BY p.last_modified DESC
    """)
    rows = cur.fetchall()
    conn.close()

    result = []
    for r in rows:
        video_exists = os.path.exists(r["source_video_path"])
        result.append({
            "project_id": r["project_id"],
            "name": r["name"],
            "source_video_path": r["source_video_path"],
            "last_modified": r["last_modified"],
            "media_exists": video_exists,
            "clip_count": r["clip_count"]
        })
    return result

def relink_media(project_id: str, new_path: str, db_path: Optional[str] = None) -> ProjectManifest:
    """Updates media file path if moved and re-clamps bounds if new media is shorter."""
    manifest, transcript = load_project(project_id, db_path)
    if not os.path.exists(new_path):
        raise FileNotFoundError(f"New media file does not exist at: {new_path}")

    from media_probe import probe_media_file
    new_metadata = probe_media_file(new_path)
    manifest.source_media = new_metadata

    # Re-clamp clip boundaries if new file has a different duration
    max_ms = new_metadata.duration_ms
    for c in manifest.clips:
        if c.start_ms > max_ms:
            c.start_ms = max(0, max_ms - 5000)
        if c.end_ms > max_ms:
            c.end_ms = max_ms

    save_project(manifest, transcript, save_manifest_file=True, db_path=db_path)
    return manifest

def save_custom_template(template_data: Dict[str, Any], db_path: Optional[str] = None) -> Dict[str, Any]:
    """Saves or updates a custom styling/subtitle template in SQLite."""
    init_database(db_path)
    conn = get_db_connection(db_path)
    cur = conn.cursor()
    template_id = str(template_data.get("template_id") or f"tpl_{int(time.time()*1000)}")
    name = str(template_data.get("name") or "Custom Template")[:50]
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    template_data["template_id"] = template_id
    template_data["name"] = name
    if "created_at" not in template_data:
        template_data["created_at"] = now
    template_data["updated_at"] = now
    payload_json = json.dumps(template_data)

    cur.execute("""
    INSERT INTO templates (template_id, name, version, created_at, updated_at, template_json)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(template_id) DO UPDATE SET
        name=excluded.name,
        updated_at=excluded.updated_at,
        template_json=excluded.template_json
    """, (template_id, name, "1.0", template_data["created_at"], now, payload_json))
    conn.commit()
    conn.close()
    return template_data

def list_custom_templates(db_path: Optional[str] = None) -> List[Dict[str, Any]]:
    """Retrieves all persisted user templates."""
    init_database(db_path)
    conn = get_db_connection(db_path)
    cur = conn.cursor()
    cur.execute("SELECT template_json FROM templates ORDER BY updated_at DESC")
    rows = cur.fetchall()
    conn.close()
    result = []
    for r in rows:
        try:
            result.append(json.loads(r["template_json"]))
        except Exception:
            pass
    return result

def delete_custom_template(template_id: str, db_path: Optional[str] = None) -> bool:
    """Removes a custom template by its identifier."""
    init_database(db_path)
    conn = get_db_connection(db_path)
    cur = conn.cursor()
    cur.execute("DELETE FROM templates WHERE template_id = ?", (template_id,))
    deleted = cur.rowcount > 0
    conn.commit()
    conn.close()
    return deleted

def delete_project(project_id: str, db_path: Optional[str] = None) -> bool:
    """
    Permanently deletes a project, its associated transcript, clips, and manifest file.
    """
    init_database(db_path)
    conn = get_db_connection(db_path)
    cur = conn.cursor()
    cur.execute("DELETE FROM clips WHERE project_id = ?", (project_id,))
    cur.execute("DELETE FROM transcripts WHERE project_id = ?", (project_id,))
    cur.execute("DELETE FROM projects WHERE project_id = ?", (project_id,))
    deleted = cur.rowcount > 0
    conn.commit()
    conn.close()

    # Clean up project file (.clipx) if it exists on disk
    try:
        proj_dir = get_default_projects_dir()
        manifest_file = os.path.join(proj_dir, f"{project_id}.clipx")
        if os.path.exists(manifest_file):
            os.remove(manifest_file)
    except Exception:
        pass

    return deleted


