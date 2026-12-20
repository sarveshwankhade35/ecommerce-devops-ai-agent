# Orbit Market: One EC2, K3s, GitHub Actions

This project runs a smartphone, laptop, and tablet storefront on **one Ubuntu EC2 instance**. The app, PostgreSQL, separate Kubernetes AI Agent UI/API, Prometheus, Grafana, and Node Exporter run as Kubernetes pods on a single-node K3s cluster. You create EC2 manually in AWS Console; the repository does not use Terraform, Helm, or ArgoCD.

When code is pushed to `main`, GitHub Actions runs tests, builds/pushes immutable Docker Hub images, and deploys the new image versions directly to K3s through a **self-hosted GitHub Actions runner on the EC2 instance**. The Kubernetes API remains private.

## Architecture

```mermaid
flowchart LR
  Browser -->|TCP 30080| Frontend[React storefront pod]
  Frontend -->|ClusterIP| API[FastAPI pod]
  API -->|ClusterIP| DB[(PostgreSQL StatefulSet + PVC)]
  Browser -->|TCP 30081, admin IP only| AgentUI[Agent React UI pod]
  AgentUI --> AgentAPI[Agent FastAPI pod]
  AgentAPI -->|Kubernetes Python client + RBAC| K3s[K3s on this EC2]
  GH[GitHub Actions] --> Tests[Tests]
  Tests --> Images[Docker Hub SHA images]
  Images --> Deploy[EC2 self-hosted runner]
  Deploy --> K3s
  NodeExporter[Node Exporter pod] --> Prom[Prometheus pod]
  KSM[kube-state-metrics pod] --> Prom
  API -->|/metrics| Prom
  Prom --> Grafana[Grafana pod]
```

## What's included

- React storefront for Samsung/Apple/Lenovo phones, tablets, and laptops; search, category filters, product images, cart, and order confirmation.
- FastAPI REST API with PostgreSQL, sample device data, validation, health endpoint, Swagger docs, and Prometheus metrics.
- Dockerfiles and Docker Compose for local development.
- K3s Kubernetes manifests for the application, PostgreSQL, AI Agent, and monitoring. PostgreSQL uses a local-path persistent volume and is not public.
- A separate Kubernetes AI Agent UI/API using the Kubernetes Python client. It reads real pod, event, deployment, node, and log information. Confirmed scaling is allowlisted to the frontend/backend deployments only.
- GitHub Actions tests and Docker Hub publishing. A self-hosted runner deploys only pushes to `main` to the local K3s API.
- Prometheus, Grafana, kube-state-metrics, and Node Exporter as plain Kubernetes manifests. No Helm chart is used.
- Ansible configures the manually created EC2 with Docker/Compose, kubectl, and K3s.

## EC2 size, costs, and network access

For the entire stack including monitoring, use at least **4 vCPU and 16 GiB RAM** (for example `t3.xlarge`, if available in your region). A smaller instance can run the app and AI Agent but may not have enough memory for monitoring and CI runner activity. Check the current price and account offer in AWS Pricing Calculator before launching. This project is not guaranteed to be free.

EC2 compute, EBS root storage, public IPv4, bandwidth, and snapshots can all incur charges. Stopping EC2 stops compute billing but does not necessarily stop EBS/public IPv4 charges. There is no EKS, RDS, NAT Gateway, or load balancer.

Create this Security Group when launching EC2:

| Inbound | Source | Purpose |
|---|---|---|
| TCP 22 | My IP | SSH administration |
| TCP 30080 | `0.0.0.0/0`, or My IP for private testing | Storefront NodePort |
| TCP 30081 | My IP only | AI Agent UI; no login is built in |

Do **not** expose 6443 (Kubernetes API), 5432 (PostgreSQL), 8000 (backend), 9090 (Prometheus), or 3000 (Grafana). The monitoring dashboards are accessed through SSH tunnels. The demo app uses HTTP; configure HTTPS before collecting real customer data.

PostgreSQL data lives on the EC2 disk via K3s local-path storage. It survives pod replacement, but not deletion/loss of the disk. One server is a single point of failure, not a highly available production architecture.

## 1. Launch the EC2 instance manually

In AWS Console, go to **EC2 > Launch instance**:

1. Select Ubuntu Server 24.04 LTS, 64-bit x86.
2. Select at least 4 vCPU and 16 GiB RAM for the full stack. Confirm the regional price and free-plan terms for your account.
3. Create/download an SSH key pair. Keep the private key only on your computer; never commit it.
4. Use the Security Group rules listed above.
5. Use an encrypted gp3 root volume of at least 50 GiB for Kubernetes images, logs, and the PostgreSQL volume.
6. Review estimated costs and launch the instance.

If you already have EC2, check OS and resources after SSH login:

```bash
cat /etc/os-release
free -h
nproc
df -h /
```

The full stack needs the RAM listed above. Resizing requires stopping the instance, changing its type, and starting it again, which causes downtime and may cost more.

## 2. Install Ansible and clone the repository

Connect from your computer (replace key path and address):

```bash
ssh -i ~/.ssh/YOUR_EC2_KEY.pem ubuntu@YOUR_EC2_PUBLIC_IP
```

In the Ubuntu EC2 shell:

```bash
sudo apt update
sudo apt install -y ansible git openssl curl
cd ~
# Skip clone if you already have this repository here.
git clone https://github.com/sarveshwankhade35/ecommerce-devops-ai-agent.git
cd ~/ecommerce-devops-ai-agent
```

For an existing clone, use `cd ~/ecommerce-devops-ai-agent && git pull --ff-only` instead. If the repository is private, authenticate Git securely; do not put a token in the URL or source files.

## 3. Configure the EC2 with Ansible

The inventory targets `localhost`, so Ansible configures this same EC2:

```bash
cd ~/ecommerce-devops-ai-agent
sudo ansible-playbook -i ansible/inventory/hosts.ini ansible/playbooks/setup-server.yml
```

This playbook installs Docker Engine/Compose, kubectl, and single-server K3s. Docker is installed as requested; K3s uses its bundled containerd to run the pods.

Verify the node and tools:

```bash
sudo systemctl is-active docker
sudo systemctl is-active k3s
sudo k3s kubectl get nodes -o wide
sudo docker compose version
kubectl version --client
```

Expected: both services print `active`; the K3s node reports `Ready`. No inbound Kubernetes API rule is needed.

If setup fails, inspect:

```bash
sudo journalctl -u k3s -n 100 --no-pager
sudo journalctl -u docker -n 100 --no-pager
sudo systemctl status k3s docker --no-pager
```

## 4. Configure Docker Hub and GitHub Actions secrets

Create public Docker Hub repositories named:

- `ecommerce-frontend`
- `ecommerce-backend`
- `ecommerce-ai-agent` (used for the Agent API and Agent UI tags)

In GitHub, open **Repository Settings > Secrets and variables > Actions > New repository secret** and add:

| Secret name | Value |
|---|---|
| `DOCKERHUB_USERNAME` | Your Docker Hub username |
| `DOCKERHUB_TOKEN` | A Docker Hub access token, not your password |
| `DATABASE_PASSWORD` | A strong alphanumeric password; generate with `openssl rand -hex 24` |
| `GRAFANA_ADMIN_PASSWORD` | A different strong password; generate with `openssl rand -hex 24` |

Generate passwords on your own terminal and paste them directly into GitHub Secrets. Do not commit them, paste them into chat, or print them in CI logs. The database password should be alphanumeric so it can safely be placed in the PostgreSQL connection URL.

## 5. Install the self-hosted GitHub Actions runner on EC2

The runner is installed on the same EC2 so GitHub Actions can deploy to K3s through the private local API. Protect the repository's `main` branch and only allow trusted maintainers to merge to it. Pull-request tests run on GitHub-hosted runners; the deploy job runs only on pushes to `main`.

Create a separate Linux user and give it a private copy of the K3s kubeconfig:

```bash
sudo useradd --create-home --shell /bin/bash ghrunner
sudo install -d -o ghrunner -g ghrunner -m 0750 /opt/actions-runner
sudo install -d -o ghrunner -g ghrunner -m 0700 /home/ghrunner/.kube
sudo install -o ghrunner -g ghrunner -m 0600 \
  /etc/rancher/k3s/k3s.yaml /home/ghrunner/.kube/config
```

The kubeconfig is powerful cluster-admin access. Do not use this runner for fork pull requests or untrusted workflow code. Restrict its runner group to this repository and the trusted deploy workflow.

In GitHub, open **Repository Settings > Actions > Runners > New self-hosted runner**, choose **Linux x64**, then copy the current Download and Configure commands shown by GitHub. Run them as `ghrunner` (the registration token from GitHub is temporary):

```bash
sudo -iu ghrunner
cd /opt/actions-runner
# Run the current download/extract commands displayed by GitHub here.
# Configure using the URL for this repository and add label: ecommerce.
# Do not save the temporary registration token in a project file.
```

When GitHub's configure step completes, exit the `ghrunner` shell and install/start its service as Ubuntu:

```bash
exit
sudo /opt/actions-runner/svc.sh install ghrunner
sudo /opt/actions-runner/svc.sh start
sudo /opt/actions-runner/svc.sh status
```

GitHub Settings > Actions > Runners should show this runner as **Idle** with labels `self-hosted`, `linux`, `x64`, and `ecommerce`. If it is offline, check `sudo journalctl -u actions.runner* --no-pager` and the runner's `_diag` logs under `/opt/actions-runner`.

## 6. Push code and deploy automatically

Make sure the workflow is on `main` and the Actions secrets are configured. Push a commit:

```bash
cd ~/ecommerce-devops-ai-agent
git pull --ff-only
git add .
git commit -m "Deploy Orbit Market"
git push origin main
```

If there are no code changes to commit, push an empty commit from a trusted local clone:

```bash
git commit --allow-empty -m "Run deployment"
git push origin main
```

Watch **GitHub > Actions**. The workflow performs these steps:

1. Tests the storefront, backend, and AI Agent on GitHub-hosted runners.
2. Builds and pushes the frontend, backend, Agent API, and Agent UI images with the commit SHA tag.
3. Dispatches the deploy job to the EC2 self-hosted runner.
4. Creates/updates database and Grafana Kubernetes Secrets from GitHub Secrets.
5. Generates the PostgreSQL seed ConfigMap and Grafana dashboard ConfigMap from repository files.
6. Applies the Kubernetes manifests, updates Deployments to the new SHA images, runs the idempotent SQL migration/seed, and waits for rollouts.

The deploy workflow only runs for a push to `main`. PR test jobs never use the EC2 runner or Docker Hub credentials. If a job fails, open the failing Actions step and fix that error before expecting a deployment.

## 7. Check the deployment

On EC2:

```bash
sudo k3s kubectl get nodes
sudo k3s kubectl get pods -A
sudo k3s kubectl get deployments,services,pvc -n ecommerce
sudo k3s kubectl get pods -n monitoring
sudo k3s kubectl get events -A --sort-by=.lastTimestamp | tail -40
```

Application pods should be `Running` and ready. Open:

- Storefront: `http://YOUR_EC2_PUBLIC_IP:30080`
- AI Agent UI: `http://YOUR_EC2_PUBLIC_IP:30081` (from the administrator IP allowed in the Security Group)

Check products/API from EC2:

```bash
curl -fsS http://127.0.0.1:30080/api/products
sudo k3s kubectl -n ecommerce logs deployment/ecommerce-backend --tail=80
sudo k3s kubectl -n ecommerce logs deployment/ecommerce-ai-agent -c backend --tail=80
```

Test the Agent with `Show Kubernetes cluster status`, `Show all running pods`, `Show recent Kubernetes events`, and `Troubleshoot backend pods`. Scaling requests show current/desired replicas and require confirmation. Only `ecommerce-frontend` and `ecommerce-backend` are approved targets; the replica range is 1-3. Troubleshooting is read-only.

## 8. Prometheus, Grafana, and Node Exporter

Monitoring is deployed automatically from `kubernetes/monitoring/` as plain manifests. Node Exporter reports EC2 host metrics, kube-state-metrics reports Kubernetes object status, and the backend exposes `/metrics` for HTTP request counts and latency. These services are ClusterIP-only; do not open their ports in the Security Group.

The dashboard Services are `ClusterIP`, so opening `http://EC2_PUBLIC_IP:9090` or `:3000` will not work. This is intentional: keep those ports closed in the EC2 Security Group. Use two EC2 SSH sessions and a tunnel from your Windows computer.

In the first SSH session on EC2, start the Prometheus forward and leave it running:

```bash
sudo k3s kubectl -n monitoring port-forward svc/prometheus 9090:9090 --address 127.0.0.1
```

In a second SSH session on EC2, start the Grafana forward and leave it running:

```bash
sudo k3s kubectl -n monitoring port-forward svc/grafana 3000:3000 --address 127.0.0.1
```

From Windows PowerShell, create one SSH tunnel for both ports. Replace the key path and address:

```powershell
ssh -i "$HOME\.ssh\YOUR_EC2_KEY.pem" -N `
  -L 9090:127.0.0.1:9090 `
  -L 3000:127.0.0.1:3000 `
  ubuntu@YOUR_EC2_PUBLIC_IP
```

Keep the two EC2 port-forward commands and the PowerShell tunnel running. Then open `http://localhost:9090/targets`; Prometheus, Node Exporter, kube-state-metrics, and the ecommerce API should be `UP`. Open Grafana at `http://localhost:3000`, sign in as `admin` with `GRAFANA_ADMIN_PASSWORD`, and use the provisioned dashboard.

If local ports 3000 or 9090 are already in use, use alternate local ports, for example `-L 13000:127.0.0.1:3000` and `-L 19090:127.0.0.1:9090`, then browse to those localhost ports. The dashboard JSON is provisioned from `monitoring/grafana/dashboard.json`.

Useful PromQL:

```promql
100 - (avg(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)
node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes
sum(kube_pod_status_phase{namespace="ecommerce",phase="Running"})
sum by (pod) (kube_pod_container_status_restarts_total{namespace="ecommerce"})
kube_deployment_status_replicas_available{namespace="ecommerce"}
sum(rate(ecommerce_http_requests_total[5m]))
rate(ecommerce_http_request_duration_seconds_sum[5m]) / rate(ecommerce_http_request_duration_seconds_count[5m])
```

## 9. Local development with Docker Compose

Docker Compose is for local development. It is not the EC2 production deployment path. Install Docker Engine and the Compose plugin on a Linux development machine, then:

```bash
cd docker-compose
umask 077
printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env
sudo docker compose up -d --build
sudo docker compose ps
curl -fsS http://localhost/api/products
sudo docker compose logs -f
sudo docker compose down
```

The named Postgres volume persists when running `docker compose down`. `docker compose down -v` deletes the database data; use it only when you intend to reset local development.

## 10. Troubleshooting and operations

Inspect pods, events, and logs:

```bash
sudo k3s kubectl get pods -A -o wide
sudo k3s kubectl get events -A --sort-by=.lastTimestamp | tail -60
sudo k3s kubectl -n ecommerce describe pod POD_NAME
sudo k3s kubectl -n ecommerce logs POD_NAME --all-containers --tail=100
free -h
df -h /
```

Image pull failures: confirm the SHA tag exists in Docker Hub and the repository is public (or add image pull secrets). `Pending` pods: check free disk, RAM, PVC events, and `describe pod`. Database health: `sudo k3s kubectl -n ecommerce logs statefulset/postgres`. K3s service: `sudo journalctl -u k3s -n 100 --no-pager`. Runner failures: verify runner is Idle, has label `ecommerce`, and its KUBECONFIG is readable.

Normal `Scheduled`, `Pulled`, `Created`, `Started`, or `ScaledReplicaSet` events are not failures. The AI Agent now diagnoses using unhealthy pod states and Warning events; it does not restart or delete resources.

## 11. Backups and cleanup

Back up PostgreSQL before removing pods or the EC2 disk:

```bash
sudo k3s kubectl -n ecommerce exec statefulset/postgres -- \
  pg_dump -U shop shop | gzip > "$HOME/shop-$(date +%Y%m%d-%H%M%S).sql.gz"
```

Restart app deployments without removing the database:

```bash
sudo k3s kubectl -n ecommerce rollout restart deployment
```

Delete only monitoring resources:

```bash
sudo k3s kubectl delete namespace monitoring
```

Delete all app data and pods only if you intend to erase the database PVC too:

```bash
sudo k3s kubectl delete namespace ecommerce
```

Stop/uninstall the GitHub runner before deleting the instance:

```bash
sudo /opt/actions-runner/svc.sh stop
sudo /opt/actions-runner/svc.sh uninstall
```

Deleting the EC2 instance or local disk deletes its PostgreSQL persistent volume. EBS, public IPv4, bandwidth, and snapshots may continue to cost money depending on what remains in the AWS account. Remove unneeded resources in AWS Console after backing up.

## Test status

Local verification in this repository: ecommerce backend tests pass, AI Agent behavior tests pass, and Kubernetes/CI YAML parses. Frontend/Docker builds and EC2 deployment must be verified by the GitHub Actions run and the live commands above; they cannot be claimed as passed until that run succeeds.
