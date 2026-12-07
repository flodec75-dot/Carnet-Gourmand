# In-process tests for POST /api/auth/session error mapping (upstream failure -> 502, bad payload -> 401)
import sys

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, "/app/backend")
import server  # noqa: E402


class _FakeResp:
    def __init__(self, status, payload):
        self.status_code = status
        self._p = payload

    def json(self):
        if isinstance(self._p, Exception):
            raise self._p
        return self._p


def _patch(monkeypatch, behaviour):
    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, *a, **k):
            if isinstance(behaviour, Exception):
                raise behaviour
            return behaviour

    monkeypatch.setattr(server.httpx, "AsyncClient", FakeClient)


@pytest.fixture
def client():
    with TestClient(server.app) as c:
        yield c


def test_upstream_timeout_502(monkeypatch, client):
    _patch(monkeypatch, httpx.ConnectTimeout("boom"))
    r = client.post("/api/auth/session", json={"session_id": "x"})
    assert r.status_code == 502


def test_upstream_bad_json_502(monkeypatch, client):
    _patch(monkeypatch, _FakeResp(200, ValueError("not json")))
    r = client.post("/api/auth/session", json={"session_id": "x"})
    assert r.status_code == 502


def test_missing_email_401(monkeypatch, client):
    _patch(monkeypatch, _FakeResp(200, {"session_token": "abc"}))
    r = client.post("/api/auth/session", json={"session_id": "x"})
    assert r.status_code == 401


def test_missing_token_401(monkeypatch, client):
    _patch(monkeypatch, _FakeResp(200, {"email": "a@b.c"}))
    r = client.post("/api/auth/session", json={"session_id": "x"})
    assert r.status_code == 401


def test_upstream_404_401(monkeypatch, client):
    _patch(monkeypatch, _FakeResp(404, {"detail": "nope"}))
    r = client.post("/api/auth/session", json={"session_id": "x"})
    assert r.status_code == 401


def test_upstream_list_payload(monkeypatch, client):
    # A non-dict JSON body (e.g. list) must not 500
    _patch(monkeypatch, _FakeResp(200, ["weird"]))
    r = client.post("/api/auth/session", json={"session_id": "x"})
    assert r.status_code in (401, 502), r.status_code
