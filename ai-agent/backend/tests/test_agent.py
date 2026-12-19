from types import SimpleNamespace

import main as agent


def test_running_pod_request_uses_pod_list(monkeypatch):
    expected = [{"name": "frontend-abc", "phase": "Running", "restarts": 0}]
    monkeypatch.setattr(agent, "pods", lambda: expected)

    result = agent.chat(agent.ChatRequest(message="Show all running pods"))

    assert result == {"intent": "pods", "message": expected}


def test_recent_events_request_uses_events_endpoint(monkeypatch):
    expected = [{"type": "Warning", "reason": "BackOff", "object": "backend-abc", "message": "restarting"}]
    monkeypatch.setattr(agent, "events", lambda: expected)

    result = agent.chat(agent.ChatRequest(message="Show recent Kubernetes events"))

    assert result == {"intent": "events", "message": expected}


def test_healthy_pods_and_normal_events_are_reported_as_healthy(monkeypatch):
    container_status = SimpleNamespace(
        restart_count=0,
        state=SimpleNamespace(waiting=None, terminated=None),
        ready=True,
    )
    pod = SimpleNamespace(
        metadata=SimpleNamespace(name="ecommerce-frontend-abc", labels={"app": "ecommerce-frontend"}),
        status=SimpleNamespace(phase="Running", container_statuses=[container_status]),
    )
    normal_event = SimpleNamespace(
        type="Normal",
        reason="Pulled",
        message="Image pulled",
        involved_object=SimpleNamespace(name="ecommerce-frontend-abc"),
        count=1,
        last_timestamp=None,
        event_time=None,
        metadata=SimpleNamespace(creation_timestamp="2026-12-19T00:00:00Z"),
    )
    monkeypatch.setattr(agent.core, "list_namespaced_pod", lambda namespace: SimpleNamespace(items=[pod]))
    monkeypatch.setattr(agent.core, "list_namespaced_event", lambda namespace: SimpleNamespace(items=[normal_event]))

    result = agent.troubleshoot(None)

    assert result["findings"] == []
    assert result["events"] == []
    assert "No unhealthy pods or Kubernetes warning events" in result["summary"]
    assert "Normal scheduling and image-pull events are informational" in result["recommendation"]
