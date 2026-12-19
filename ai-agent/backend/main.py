import os, re, uuid
from datetime import datetime, timezone
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from kubernetes import client, config
from kubernetes.client.rest import ApiException

NAMESPACE = os.getenv("KUBERNETES_NAMESPACE", "ecommerce")
APPROVED = {"ecommerce-frontend", "ecommerce-backend"}
MIN_REPLICAS = int(os.getenv("MIN_REPLICAS", "1"))
MAX_REPLICAS = int(os.getenv("MAX_REPLICAS", "3"))

try:
    config.load_incluster_config()
except config.ConfigException:
    try:
        config.load_kube_config()
    except Exception:
        pass

apps = client.AppsV1Api()
core = client.CoreV1Api()
app = FastAPI(title="Kubernetes Operations Agent")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "*").split(","), allow_methods=["*"], allow_headers=["*"])
pending: dict[str, dict] = {}
audit: list[dict] = []

class ChatRequest(BaseModel):
    message: str

class Confirmation(BaseModel):
    operation_id: str

class ScaleRequest(BaseModel):
    deployment: str
    replicas: int

def now():
    return datetime.now(timezone.utc).isoformat()

def audit_entry(request: str, operation: str, target: str, previous: Optional[int], requested: Optional[int], result: str):
    audit.insert(0, {"timestamp": now(), "request": request, "operation": operation, "target": target,
                     "previous_replicas": previous, "requested_replicas": requested, "result": result})

def k8s_error(exc):
    return f"Kubernetes API unavailable or insufficient RBAC: {exc.status if isinstance(exc, ApiException) else str(exc)}"

def deployment_status(name: str):
    dep = apps.read_namespaced_deployment(name, NAMESPACE)
    spec = dep.spec.replicas or 0
    ready = dep.status.ready_replicas or 0
    return {"name": name, "desired": spec, "ready": ready, "available": dep.status.available_replicas or 0}

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/api/overview")
def overview():
    try:
        nodes = core.list_node()
        pods = core.list_namespaced_pod(NAMESPACE)
        deployments = apps.list_namespaced_deployment(NAMESPACE)
        running = sum(1 for p in pods.items if p.status.phase == "Running")
        failed = sum(1 for p in pods.items if p.status.phase in ("Failed", "Unknown"))
        return {"nodes": [{"name": n.metadata.name, "ready": any(c.type == "Ready" and c.status == "True" for c in (n.status.conditions or []))} for n in nodes.items],
                "pods": {"total": len(pods.items), "running": running, "failed": failed},
                "deployments": [{"name": d.metadata.name, "desired": d.spec.replicas or 0, "ready": d.status.ready_replicas or 0} for d in deployments.items],
                "events": [{"reason": e.reason, "message": e.message, "object": e.involved_object.name if e.involved_object else "", "last_timestamp": str(e.last_timestamp or e.event_time or "")} for e in core.list_namespaced_event(NAMESPACE).items[-10:]],
                "operations": audit[:20]}
    except Exception as exc:
        raise HTTPException(503, k8s_error(exc))

@app.get("/api/pods")
def pods():
    try:
        items = core.list_namespaced_pod(NAMESPACE).items
        return [{"name": p.metadata.name, "phase": p.status.phase, "pod_ip": p.status.pod_ip,
                 "restarts": sum(c.restart_count for c in (p.status.container_statuses or [])),
                 "containers": [{"name": c.name, "ready": c.ready, "reason": c.state.waiting.reason if c.state.waiting else (c.state.terminated.reason if c.state.terminated else None)} for c in (p.status.container_statuses or [])]}
                for p in items]
    except Exception as exc:
        raise HTTPException(503, k8s_error(exc))

@app.post("/api/chat")
def chat(req: ChatRequest):
    text = req.message.strip()
    low = text.lower()
    match = re.search(r"(?:increase|scale|set).*?(frontend|backend).*?to\s+(\d+)", low)
    if not match:
        scale_match = re.search(r"(?:scale|increase|set).*?(ecommerce-(?:frontend|backend)|frontend|backend).*?(\d+)", low)
        if scale_match:
            match = scale_match
    if match:
        target_word = match.group(1)
        replicas = int(match.group(2))
        target = "ecommerce-frontend" if "frontend" in target_word else "ecommerce-backend"
        if target not in APPROVED:
            raise HTTPException(400, "Only ecommerce-frontend and ecommerce-backend may be scaled")
        if replicas < MIN_REPLICAS or replicas > MAX_REPLICAS:
            raise HTTPException(400, f"Replica count must be between {MIN_REPLICAS} and {MAX_REPLICAS}")
        try:
            current = deployment_status(target)
        except Exception as exc:
            raise HTTPException(503, k8s_error(exc))
        operation_id = str(uuid.uuid4())
        pending[operation_id] = {"request": text, "target": target, "previous": current["desired"], "requested": replicas}
        return {"intent": "scale_confirmation", "operation_id": operation_id, "target": target,
                "current_replicas": current["desired"], "requested_replicas": replicas,
                "message": f"Current {target} replicas: {current['desired']}. Requested replicas: {replicas}. Do you want to continue?"}

    if "cluster status" in low or "cluster health" in low:
        return {"intent": "status", "message": overview()}

    if "replica count" in low or "deployment status" in low or ("status" in low and ("frontend" in low or "backend" in low)):
        target = "ecommerce-frontend" if "frontend" in low else "ecommerce-backend" if "backend" in low else None
        if target:
            try:
                status = deployment_status(target)
                return {"intent": "status", "message": f"{target}: desired {status['desired']}, ready {status['ready']}"}
            except Exception as exc:
                raise HTTPException(503, k8s_error(exc))

    if "running pod" in low or "show pods" in low or "list pods" in low:
        items = pods()
        if "running" in low:
            items = [item for item in items if item["phase"] == "Running"]
        return {"intent": "pods", "message": items}

    if "event" in low and ("recent" in low or "show" in low or "list" in low):
        return {"intent": "events", "message": events()}

    if "troubleshoot" in low or "not accessible" in low or "not working" in low or "restart" in low or "error" in low or "failing" in low or "unhealthy" in low:
        target = "ecommerce-backend" if "backend" in low else "ecommerce-frontend" if "frontend" in low else None
        return troubleshoot(target)

    raise HTTPException(400, "Try: show cluster status, show running pods, show recent events, show frontend deployment status, or troubleshoot backend pods.")

@app.post("/api/confirm")
def confirm(req: Confirmation):
    item = pending.pop(req.operation_id, None)
    if not item:
        raise HTTPException(404, "Operation not found or already completed")
    target, replicas = item["target"], item["requested"]
    try:
        apps.patch_namespaced_deployment_scale(target, NAMESPACE, {"spec": {"replicas": replicas}})
        for _ in range(12):
            status = deployment_status(target)
            if status["ready"] == replicas:
                audit_entry(item["request"], "scale", target, item["previous"], replicas, "success")
                return {"status": "success", "message": f"{target} scaled successfully.", "desired": replicas, "ready": status["ready"]}
            import time; time.sleep(2)
        status = deployment_status(target)
        audit_entry(item["request"], "scale", target, item["previous"], replicas, "timeout")
        return {"status": "timeout", "message": "Scaling applied, but rollout was not ready in time.", "desired": replicas, "ready": status["ready"]}
    except Exception as exc:
        audit_entry(item["request"], "scale", target, item["previous"], replicas, "failure")
        raise HTTPException(503, k8s_error(exc))

@app.post("/api/cancel")
def cancel(req: Confirmation):
    if pending.pop(req.operation_id, None):
        return {"status": "cancelled"}
    raise HTTPException(404, "Operation not found")

@app.get("/api/audit")
def audit_log():
    return audit

@app.get("/api/events")
def events():
    try:
        result = core.list_namespaced_event(NAMESPACE)
        items = sorted(result.items, key=lambda event: str(event.last_timestamp or event.event_time or event.metadata.creation_timestamp or ""))
        return [{"type": e.type, "reason": e.reason, "message": e.message, "object": e.involved_object.name if e.involved_object else "", "count": e.count} for e in items[-20:]]
    except Exception as exc:
        raise HTTPException(503, k8s_error(exc))

def troubleshoot(target: Optional[str]):
    try:
        pod_items = core.list_namespaced_pod(NAMESPACE).items
        if target:
            pod_items = [p for p in pod_items if target in (p.metadata.labels or {}).values() or target in p.metadata.name]
        findings = []
        evidence = []
        for pod in pod_items:
            restart_count = sum(c.restart_count for c in (pod.status.container_statuses or []))
            reasons = []
            for c in (pod.status.container_statuses or []):
                if c.state.waiting:
                    reasons.append(c.state.waiting.reason)
                if c.state.terminated:
                    reasons.append(c.state.terminated.reason)
                if c.ready is False:
                    reasons.append("not ready")
            if pod.status.phase == "Pending": reasons.append("Pending")
            if pod.status.phase == "Failed": reasons.append("Failed")
            if restart_count:
                reasons.append(f"restarts={restart_count}")
            if reasons:
                findings.append({"pod": pod.metadata.name, "issues": reasons})
                try:
                    logs = core.read_namespaced_pod_log(pod.metadata.name, NAMESPACE, tail_lines=20)
                    evidence.append({"pod": pod.metadata.name, "logs": logs[-2000:]})
                except Exception:
                    evidence.append({"pod": pod.metadata.name, "logs": "Logs unavailable; container may not have started."})
        event_items = core.list_namespaced_event(NAMESPACE).items
        warning_events = sorted(
            [e for e in event_items if e.type == "Warning" and (not target or target in str(e.involved_object.name if e.involved_object else ""))],
            key=lambda event: str(event.last_timestamp or event.event_time or event.metadata.creation_timestamp or ""),
        )[-20:]
        events = [{"type": e.type, "reason": e.reason, "message": e.message, "object": e.involved_object.name if e.involved_object else "", "count": e.count}
                  for e in warning_events]
        if findings or events:
            summary = f"Found {len(findings)} pod(s) with unhealthy status and {len(events)} recent warning event(s)."
            recommendation = "Review the pod reasons, warning events, and available logs below. Check image availability, database connectivity, scheduling, probes, and resource limits as indicated by that evidence. No resources were changed."
        else:
            summary = "No unhealthy pods or Kubernetes warning events were found in this check."
            recommendation = "If the site is still unreachable, check the frontend Service and NodePort, the EC2 security-group rule, and the browser URL. Normal scheduling and image-pull events are informational, not failures."
        return {"intent": "troubleshoot", "target": target or "all application pods", "findings": findings,
                "evidence": evidence, "events": events, "summary": summary,
                "recommendation": recommendation}
    except Exception as exc:
        raise HTTPException(503, k8s_error(exc))
