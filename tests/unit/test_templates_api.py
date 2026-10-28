import os
import sys
import json
import pytest
import threading
import time
from urllib.request import Request, urlopen

core_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Core"))
worker_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "App.Worker"))
if core_dir not in sys.path:
    sys.path.insert(0, core_dir)
if worker_dir not in sys.path:
    sys.path.insert(0, worker_dir)

from worker_server import ThreadedHTTPServer, WorkerHandler, init_database
from project_manager import save_custom_template, list_custom_templates, delete_custom_template

@pytest.fixture(scope="module")
def server_port():
    init_database()
    server = ThreadedHTTPServer(("127.0.0.1", 0), WorkerHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    time.sleep(0.1)
    yield port
    server.shutdown()
    server.server_close()

def http_get(port: int, path: str):
    url = f"http://127.0.0.1:{port}{path}"
    req = Request(url, headers={"User-Agent": "TestClient"})
    with urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8")), resp.status

def http_post(port: int, path: str, data: dict):
    url = f"http://127.0.0.1:{port}{path}"
    body = json.dumps(data).encode("utf-8")
    req = Request(url, data=body, headers={"Content-Type": "application/json", "User-Agent": "TestClient"})
    with urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8")), resp.status

def test_custom_templates_lifecycle(server_port):
    # 1. Save new template
    tpl_data = {
        "name": "Test Viral Template",
        "layout": "fill",
        "subtitle": {"preset": "mrbeast_bold", "font_size": 34},
        "headline": {"enabled": True, "style": "bold_yellow"},
        "background": {"type": "blur"},
        "logo": None
    }
    save_resp, status = http_post(server_port, "/api/custom-templates/save", tpl_data)
    assert status == 200
    assert save_resp["success"] is True
    tpl_id = save_resp["template"]["template_id"]
    assert tpl_id.startswith("tpl_")

    # 2. List templates
    list_resp, status = http_get(server_port, "/api/custom-templates/list")
    assert status == 200
    assert list_resp["success"] is True
    found = [t for t in list_resp["templates"] if t.get("template_id") == tpl_id]
    assert len(found) == 1
    assert found[0]["name"] == "Test Viral Template"
    assert found[0]["layout"] == "fill"

    # 3. Delete template
    del_resp, status = http_post(server_port, "/api/custom-templates/delete", {"template_id": tpl_id})
    assert status == 200
    assert del_resp["success"] is True

    # 4. Confirm deleted
    list_resp2, _ = http_get(server_port, "/api/custom-templates/list")
    found2 = [t for t in list_resp2["templates"] if t.get("template_id") == tpl_id]
    assert len(found2) == 0
