# Test Plan

## Application
- Frontend loads from `http://SERVER_PUBLIC_IP:30080`.
- Products are returned by `GET /api/products`.
- Cart add/remove updates quantities.
- Order placement creates an order and decrements stock.
- `/health` reports database connectivity and `/docs` loads.

## Infrastructure
- Manually launched Ubuntu EC2 has the selected CPU, memory, disk, and security-group rules.
- SSH is allowed only from the administrator's IP; Kubernetes API and database ports are not public.
- Ansible completes Docker, Compose, kubectl, Helm, and K3s tasks on localhost.
- Docker and K3s report active/running status; K3s node reports Ready.

## CI/CD
- Pull requests test but do not receive Docker Hub credentials.
- Main pushes build and push immutable SHA tags.
- ArgoCD detects the manifest commit and synchronizes.

## Kubernetes
- Pods are Running and Ready.
- Database is ClusterIP-only and data survives pod recreation.
- Frontend NodePort is reachable; backend and PostgreSQL are not public.

## Monitoring
- Prometheus targets are up.
- Grafana shows node, pod, restart, and deployment metrics.
- Node Exporter reports EC2 host metrics.

## AI Agent
- UI loads on port 30081.
- Overview values match real Kubernetes responses.
- Scaling requests require confirmation and are limited to 1–3.
- Frontend scales to 3 and backend scales to 2.
- Troubleshooting reports restart counts, events, and logs.
- Unauthorized deployment names and replica values are rejected.
- RBAC denies Secrets and resource deletion.

# Test Report

| Area | Result | Evidence |
|---|---|---|
| Backend unit tests | PASS | 2 tests passed locally |
| Frontend build | NOT RUN | Node/npm unavailable in the current Windows shell |
| Docker Compose | NOT RUN | Docker unavailable in the current shell |
| Manual EC2/Ansible/K3s | NOT RUN | No AWS console or live EC2 access was available |
| Kubernetes/ArgoCD | NOT RUN | No live cluster was provided |
| Monitoring | NOT RUN | No live cluster was provided |
| AI Agent live operations | NOT RUN | No live Kubernetes kubeconfig was provided |

Re-run this report after the live environment is provisioned. Replace NOT RUN entries only with evidence from commands and screenshots.
