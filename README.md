# E-Commerce DevOps AI Agent

A complete beginner-friendly portfolio project that combines a React storefront, FastAPI/PostgreSQL application, Docker, AWS EC2, Ansible, K3s, ArgoCD, Prometheus/Grafana, GitHub Actions, and a read-only troubleshooting plus confirmed-scaling Kubernetes AI agent.

## Architecture

```mermaid
flowchart LR
  U[Browser] --> F[React Storefront]
  F --> B[FastAPI Backend]
  B --> P[(PostgreSQL PVC)]
  G[GitHub Actions] --> D[Docker Hub]
  G -->|SHA image commits| R[Git Repository]
  R --> A[ArgoCD]
  A --> K[K3s on EC2]
  K --> F
  K --> B
  K --> P
  UI[React AI UI] --> AB[FastAPI Agent]
  AB --> KAPI[Kubernetes API]
  KAPI --> FD[Approved Deployments]
  PM[Prometheus] --> GF[Grafana]
  NE[Node Exporter] --> PM
```

## Stack

React/Vite, FastAPI, SQLAlchemy, PostgreSQL, Docker/Compose, AWS EC2, Terraform, Ansible, K3s, kubectl, Helm, GitHub Actions, ArgoCD, Prometheus, Grafana, Node Exporter, and the Kubernetes Python client.

## Repository map

- `frontend/`: storefront UI and Docker image.
- `backend/`: FastAPI API and tests.
- `database/init.sql`: PostgreSQL schema and sample products.
- `docker-compose/`: local application stack.
- `terraform/`: EC2, key pair, security group, and output configuration.
- `ansible/`: Docker, kubectl, K3s, and Helm installation.
- `kubernetes/`: namespace, application, database, monitoring, and agent resources.
- `argocd/`: project and Application manifests.
- `.github/workflows/ci.yaml`: tests, images, and GitOps commits.
- `monitoring/`: Prometheus values and Grafana dashboard.
- `ai-agent/`: Kubernetes operations backend and separate UI.
- `docs/TEST_PLAN.md`: test and report template.

## Prerequisites

Install Git, Docker Desktop, Node 20+, Python 3.13+, Terraform 1.6+, Ansible, kubectl, and an AWS account. Install an SSH client. On Windows, use PowerShell and a directory without spaces for your SSH key if possible.

Create Docker Hub repositories: `ecommerce-frontend`, `ecommerce-backend`, and `ecommerce-ai-agent`. GitHub Actions will push to these names.

## 1. Local application

```powershell
cd ecommerce-devops-ai-agent
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest -q
cd ..\frontend
npm install
npm test
npm run build
cd ..
```

Start PostgreSQL and application containers:

```powershell
cd docker-compose
docker compose up -d --build
docker compose ps
docker compose logs -f
```

Open `http://localhost:3000`, API docs at `http://localhost:8000/docs`, and health at `http://localhost:8000/health`. Stop with:

```powershell
docker compose down
# Remove database volume too:
docker compose down -v
```

## 2. Docker Hub

```powershell
# Never enter a token directly in source or shell history when avoidable.
docker login -u $env:DOCKERHUB_USERNAME
$SHA = git rev-parse --short HEAD
docker build -t $env:DOCKERHUB_USERNAME/ecommerce-backend:$SHA ./backend
docker build -t $env:DOCKERHUB_USERNAME/ecommerce-frontend:$SHA ./frontend
docker build -t $env:DOCKERHUB_USERNAME/ecommerce-ai-agent:$SHA ./ai-agent/backend
docker build -t $env:DOCKERHUB_USERNAME/ecommerce-ai-agent:ui-$SHA ./ai-agent/frontend
docker push $env:DOCKERHUB_USERNAME/ecommerce-backend:$SHA
docker push $env:DOCKERHUB_USERNAME/ecommerce-frontend:$SHA
docker push $env:DOCKERHUB_USERNAME/ecommerce-ai-agent:$SHA
docker push $env:DOCKERHUB_USERNAME/ecommerce-ai-agent:ui-$SHA
docker pull $env:DOCKERHUB_USERNAME/ecommerce-backend:$SHA
```

Use Docker Hub PAT or fine-grained token. Store `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` only in GitHub Secrets.

## 3. AWS and cost planning

Before applying, verify current account Free Tier and instance pricing in AWS console, AWS Pricing Calculator, and AWS Cost Explorer. AWS pricing changes by region and account.

This project defaults to `t3.micro`, but AWS does not guarantee that an account or region qualifies for a free offer. Its EC2 and public IPv4 charges must be checked. The 30 GiB gp3 root volume, bandwidth, snapshots, public IPv4 address, and any stopped/active resources can generate cost. No NAT gateway, RDS, ALB, or EKS is created.

A common planning estimate for 24/7 `t3.micro` plus 30 GiB gp3 and public IPv4 is roughly $13-$15 USD/month before bandwidth and taxes. A `t3.small` is more stable for all components but is typically more expensive and may not qualify for a free offer. Stop monitoring, ArgoCD, or AI UI when not needed if resources are constrained.

## 4. Terraform

```powershell
cd terraform
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform fmt -check
terraform validate
terraform plan
terraform apply
terraform output
```

Get your public IP without exposing it in logs, then set `public_ip_cidr="YOUR_IP/32"`. Generate a key pair outside the repository:

```powershell
ssh-keygen -t ed25519 -f $env:USERPROFILE\.ssh\ecommerce-devops
```

Set `ssh_public_key` to the contents of `.pub`. Never commit `.tfvars` or private keys.

To destroy later:

```powershell
terraform plan -destroy
terraform destroy
```

Terraform never destroys automatically in this project.

## 5. Ansible and K3s

Copy the Terraform public IP into `ansible/inventory/hosts.ini`, then:

```powershell
ssh-copy-id -i $env:USERPROFILE\.ssh\ecommerce-devops.pub ubuntu@SERVER_IP
cd ansible
ansible-playbook -i inventory/hosts.ini playbooks/setup-server.yml
ssh -i $env:USERPROFILE\.ssh\ecommerce-devops ubuntu@SERVER_IP "sudo k3s kubectl get nodes"
ssh -i $env:USERPROFILE\.ssh\ecommerce-devops ubuntu@SERVER_IP "sudo systemctl is-active docker"
```

K3s disables Traefik to keep the footprint small. Troubleshooting: verify Ubuntu 24.04 DNS, port 22, `/usr/bin/python3`, Docker logs with `journalctl -u docker`, K3s logs with `journalctl -u k3s`, and K3s with `sudo k3s kubectl get nodes`.

## 6. Kubernetes secrets and deployment

Before applying, replace `REPLACE_WITH_SECURE_DATABASE_PASSWORD` in the database Secret and its `DATABASE_URL` value. Kubernetes stores a Secret only as base64 by default, not encrypted; production would add external secret management or an encrypted etcd setup.

Replace `DOCKERHUB_USERNAME` in application manifests, or run the GitHub workflow so the commit updates the tags.

```bash
kubectl apply -f kubernetes/namespace.yaml
kubectl apply -f kubernetes/database/postgresql.yaml
kubectl apply -f kubernetes/backend/backend.yaml
kubectl apply -f kubernetes/frontend/frontend.yaml
kubectl apply -f kubernetes/ai-agent/rbac.yaml
kubectl apply -f kubernetes/ai-agent/ai-agent.yaml
kubectl get pods -n ecommerce
kubectl get svc -n ecommerce
kubectl get deployments -n ecommerce
kubectl describe pod <pod-name> -n ecommerce
kubectl logs <pod-name> -n ecommerce
```

The frontend is at `http://SERVER_IP:30080`. The AI UI is at `http://SERVER_IP:30081`. PostgreSQL is headless/ClusterIP-only. Do not expose the backend or database NodePort.

## 7. GitHub Actions

Add repository Secrets:

- `DOCKERHUB_USERNAME`: Docker Hub account.
- `DOCKERHUB_TOKEN`: Docker Hub PAT/token.

Pull requests run tests and builds but privileged credentials are not available to untrusted PR code. Main pushes build immutable SHA tags, optionally latest tags, and update Kubernetes manifests. The workflow uses the GitHub token to create a bot commit. The repository Settings may require Actions write permission and branch rules.

## 8. ArgoCD

```bash
kubectl create namespace argocd
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl get pods -n argocd
kubectl apply -f argocd/project.yaml
kubectl apply -f argocd/application.yaml
kubectl get application ecommerce -n argocd
kubectl port-forward svc/argoproj-server 8080:443 -n argocd
```

The initial ArgoCD port-forward URL is `https://localhost:8080`. Update `argocd/application.yaml` with the real GitHub owner and repository. Automated sync deploys Git changes; `selfHeal` reverses manual drift; `prune` deletes resources removed from Git. Pruning is enabled deliberately, so review every manifest removal before merge.

To retrieve the initial admin password:

```bash
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | base64 -d
```

## 9. Monitoring

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
helm upgrade --install prometheus prometheus-community/kube-prometheus-stack -n ecommerce-monitoring --create-namespace -f monitoring/prometheus/values.yaml
kubectl get pods -n ecommerce-monitoring
kubectl port-forward -n ecommerce-monitoring svc/prometheus-kube-prometheus-prometheus 9090:9090
kubectl port-forward -n ecommerce-monitoring svc/prometheus-grafana 3000:80
```

Import `monitoring/grafana/dashboard.json`. Change the Grafana password before deployment. Do not expose Grafana publicly.

Example PromQL:

```promql
sum(kube_pod_status_phase{namespace="ecommerce",phase="Running"})
100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)
node_memory_MemAvailable_bytes
sum by(pod) (kube_pod_container_status_restarts_total{namespace="ecommerce"})
kube_deployment_status_replicas_available{namespace="ecommerce"}
```

## 10. AI Operations Agent

The agent has a separate UI and backend. The backend uses Kubernetes in-cluster credentials and the namespace-scoped `ecommerce-ai-agent` ServiceAccount. It is read-only for troubleshooting and can only patch replica counts on `ecommerce-frontend` and `ecommerce-backend` after server-side confirmation.

Supported requests:

- `Increase frontend pods to 3.`
- `Scale backend deployment to 2 replicas.`
- `Show frontend replica count.`
- `Show backend deployment status.`
- `Show all running pods.`
- `Show Kubernetes cluster status.`
- `Troubleshoot frontend pods.`
- `Why is backend restarting?`
- `Check why my application is not accessible.`
- `Show recent Kubernetes errors.`

Example scaling flow:

1. Agent reads the real current replica count.
2. UI shows current and requested values.
3. User confirms or cancels.
4. Backend validates target and replica range.
5. Backend patches only the approved Deployment.
6. Agent waits for readiness and returns ready/desired counts.

Troubleshooting gathers pod phase, restarts, waiting/terminated reasons, readiness, events, and sanitized tail logs. It does not delete pods, restart deployments, modify Services, read Secrets, or execute shell/kubectl commands. Kubernetes operations are performed with the Python client. Audit entries keep timestamp, request, target, replica counts, and result in memory; configure persistent log storage before production use.

Optional LLM keys are read from environment variables only. The provided `.env.example` is a configuration interface. The default deterministic parser still works without an LLM key. Never send kubeconfig, tokens, Secrets, or raw sensitive logs to an LLM.

## 11. Security and credential rotation

- Terraform SSH ingress is restricted to `public_ip_cidr`.
- No K3s API port or PostgreSQL port is public.
- Database credentials use a Kubernetes Secret placeholder.
- Docker tokens use GitHub Secrets.
- AWS credentials stay in local credentials providers or CI OIDC; never commit them.
- Containers run as non-root where applicable.
- Rotate database passwords, Grafana passwords, Docker Hub PATs, AWS access, and SSH keys periodically.
- Use Trivy locally or in CI optionally:

```bash
trivy image --severity HIGH,CRITICAL ecommerce-backend:latest
```

## 12. Testing and cleanup

Run the application and infrastructure test plan in `docs/TEST_PLAN.md`. Verification commands:

```bash
kubectl get nodes
kubectl get pods -n ecommerce
kubectl get svc -n ecommerce
kubectl get deployments -n ecommerce
kubectl top nodes
kubectl top pods -n ecommerce
curl http://SERVER_IP:30080/
curl http://SERVER_IP:30081/api/overview
```

Stop EC2 to stop compute usage, understanding that EBS and public IPv4 may still incur charges and bandwidth/snapshot charges may continue. Delete snapshots and Elastic IP resources separately. EBS root storage and public IPv4 remain relevant depending on AWS state and age of resources.

Full teardown:

```bash
kubectl delete namespace ecommerce
helm uninstall prometheus -n ecommerce-monitoring
kubectl delete namespace ecommerce-monitoring
kubectl delete -n argocd -f argocd/application.yaml
kubectl delete namespace argocd
cd terraform
terraform destroy
```

Never run `terraform destroy` until you have backed up required data and reviewed `terraform plan -destroy`. PostgreSQL persistence is local to the EC2 PVC/EBS-backed root or attached storage; snapshot it before destruction if data is needed.
