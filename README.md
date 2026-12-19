# E-Commerce DevOps AI Agent: One EC2, One K3s Node

This guide runs the project on **one Ubuntu EC2 instance** using K3s. The storefront, FastAPI backend, PostgreSQL, AI Agent API, and AI Agent UI all run as Kubernetes pods on that same server. ArgoCD and Prometheus/Grafana can also run on the same node. No EKS, RDS, load balancer, or second EC2 instance is used.

The `docker-compose/` stack remains available for local development only. Do not start it on EC2 when using the Kubernetes deployment.

## Architecture

```mermaid
flowchart LR
  Browser -->|30080| Store[Storefront pod]
  Store -->|ClusterIP| API[FastAPI pod]
  API -->|ClusterIP| DB[(PostgreSQL pod + local PVC)]
  Browser -->|30081, admin IP only| AgentUI[Agent UI pod]
  AgentUI --> AgentAPI[Agent API pod]
  AgentAPI --> K8s[K3s API on same EC2]
  GitHub -->|images + manifest tags| DockerHub[Docker Hub]
  GitHub --> Repo[Git repository]
  Repo --> Argo[ArgoCD pod]
  Argo --> K8s
  Prom[Prometheus pod] --> Grafana[Grafana pod]
```

## Capacity and networking

For the complete stack including ArgoCD and monitoring, use an EC2 size with **at least 4 vCPU and 16 GiB RAM** (for example, `t3.xlarge`, subject to region availability). This is not guaranteed to be free. Check current EC2, EBS, public IPv4, bandwidth, and snapshot prices in AWS Pricing Calculator. A smaller host may run the app and AI Agent but can run out of memory when ArgoCD and monitoring are added. Check an existing instance with `free -h`, `nproc`, and `df -h /` before continuing.

## 1. Create the EC2 instance manually

In AWS Console, open **EC2 > Launch instance**. Terraform is not used by this project.

1. Select **Ubuntu Server 24.04 LTS, 64-bit x86**.
2. Select an instance with at least 4 vCPU and 16 GiB RAM for the entire stack. Check the current price for your region and account; this size is not assumed to be free.
3. Create or select an EC2 key pair. Download and keep the private key on your computer. Never upload it to GitHub.
4. Create a security group with inbound TCP 22 from **My IP**, TCP 30080 from the intended website audience (use My IP for a private test), and TCP 30081 from **My IP** only.
5. Do not add inbound rules for 6443, 5432, 8000, 9090, 3000, or 8080. Keep the default outbound rule so the host can download packages and container images.
6. Configure an encrypted gp3 root disk of at least 50 GiB. It stores container images and the PostgreSQL persistent volume.
7. Review the price for EC2 hours, EBS storage, public IPv4, data transfer, and any snapshots in AWS Pricing Calculator, then launch the instance.

For an existing instance, do not launch another one: confirm its instance type, Ubuntu release, disk space, and security group instead. To resize it in the console, stop the instance, change its instance type, then start it again. This causes downtime and may increase cost.

Configure the EC2 Security Group:

- TCP `22`: your administrator IP only.
- TCP `30080`: public storefront, or restrict to your IP while testing.
- TCP `30081`: your administrator IP only; the AI UI has no login.
- Do not expose TCP `6443` (Kubernetes API), `5432` (PostgreSQL), `8000` (backend), `9090` (Prometheus), `3000` (Grafana), or `8080` (ArgoCD).

The K3s local-path PVC stores PostgreSQL data on the EC2 disk. It survives pod replacement, but not deletion of its volume/instance. Back up data before destructive operations. One EC2 is a single point of failure; this is a portfolio/demo topology, not high availability.

## 2. Connect to Ubuntu and check the instance

Run this from your computer, replacing the SSH key and address:

```bash
ssh -i ~/.ssh/YOUR_EC2_KEY.pem ubuntu@YOUR_EC2_PUBLIC_IP
```

All following commands run in the Ubuntu EC2 shell unless noted.

```bash
cat /etc/os-release
free -h
nproc
df -h /
```

This guide assumes Ubuntu 22.04 or 24.04. If the machine has less than 16 GiB RAM, deploy the app and agent first and defer monitoring/ArgoCD until you resize it.

## 3. Install server software with Ansible

The repository includes an Ansible playbook that installs Docker Engine/Compose, kubectl, K3s, and Helm on this EC2. K3s uses its own containerd to run Kubernetes pods; Docker is installed for the Docker requirement and optional image testing.

```bash
sudo apt update
sudo apt install -y ansible git openssl
cd ~/ecommerce-devops-ai-agent/ansible
sudo ansible-playbook -i inventory/hosts.ini playbooks/setup-server.yml
sudo systemctl status k3s --no-pager
sudo k3s kubectl get nodes -o wide
sudo systemctl status docker --no-pager
sudo docker compose version
helm version
```

Ansible inventory targets `localhost`, so the playbook configures this same manually-created EC2. The K3s node should show `Ready`. Keep the Kubernetes API private; these commands use K3s' local kubectl wrapper and do not require opening port 6443.

If K3s fails, inspect `sudo journalctl -u k3s -n 100 --no-pager` and `sudo systemctl status k3s --no-pager`.

## 4. Get the code and confirm images exist

If the repo is already cloned:

```bash
cd ~/ecommerce-devops-ai-agent
git pull --ff-only
```

Otherwise, clone the repo:

```bash
cd ~
git clone https://github.com/sarveshwankhade35/ecommerce-devops-ai-agent.git
cd ~/ecommerce-devops-ai-agent
```

The repo must be pushed to GitHub for GitHub Actions and ArgoCD. The GitHub Actions secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` should already be configured. Open the repository's **Actions** page and confirm the latest workflow completed successfully. It builds/pushes the images and updates the Kubernetes manifests with immutable commit tags. Wait for this job before deploying if the image tags in the manifests do not exist yet.

Check the image references:

```bash
grep -R "image:" kubernetes/frontend kubernetes/backend kubernetes/ai-agent
```

The names should point to your Docker Hub account and must not contain `DOCKERHUB_USERNAME`. These repositories need to be public for the manifests to pull images without a registry Secret. For private images, configure Kubernetes `imagePullSecrets` first.

## 5. Create the namespace and database credential

The database password is created on the EC2 host and stored as a Kubernetes Secret. It is not committed to Git. The database manifest intentionally does not define a Secret.

```bash
cd ~/ecommerce-devops-ai-agent
sudo k3s kubectl apply -f kubernetes/namespace.yaml
DB_PASSWORD="$(openssl rand -hex 24)"
sudo k3s kubectl -n ecommerce create secret generic ecommerce-db-secret \
  --from-literal=POSTGRES_DB=shop \
  --from-literal=POSTGRES_USER=shop \
  --from-literal=POSTGRES_PASSWORD="$DB_PASSWORD" \
  --from-literal=DATABASE_URL="postgresql+psycopg://shop:${DB_PASSWORD}@postgres:5432/shop" \
  --dry-run=client -o yaml | sudo k3s kubectl apply -f -
unset DB_PASSWORD
sudo k3s kubectl -n ecommerce get secret ecommerce-db-secret
```

The last command shows the Secret name, not the password. Avoid printing Secret values or committing them.

## 6. Deploy application and AI Agent pods

Apply the manifests recursively so Kubernetes reads nested directories:

```bash
cd ~/ecommerce-devops-ai-agent
sudo k3s kubectl apply -R -f kubernetes/
sudo k3s kubectl get pods -n ecommerce -w
```

Wait until PostgreSQL, backend, frontend, and AI Agent pods are `Running` and ready. Open a second EC2 terminal to inspect status:

```bash
sudo k3s kubectl get deployments,services,pvc -n ecommerce
sudo k3s kubectl get events -n ecommerce --sort-by=.lastTimestamp
```

Open the storefront at `http://YOUR_EC2_PUBLIC_IP:30080` and the AI Agent UI at `http://YOUR_EC2_PUBLIC_IP:30081`. The AI UI is restricted by the Security Group to your IP. In it, test `Show Kubernetes cluster status`, then `Increase frontend pods to 2` and confirm. Troubleshooting is read-only; scaling is limited to the two approved deployments and 1-3 replicas.

Useful logs and inspection:

```bash
sudo k3s kubectl -n ecommerce logs deployment/ecommerce-backend
sudo k3s kubectl -n ecommerce logs statefulset/postgres
sudo k3s kubectl -n ecommerce describe pod POD_NAME
sudo k3s kubectl -n ecommerce logs deployment/ecommerce-ai-agent -c backend
```

To test the backend internally without opening its port:

```bash
sudo k3s kubectl -n ecommerce port-forward service/ecommerce-backend 8000:8000
```

While that command is running in the terminal, use another EC2 shell to call `curl http://127.0.0.1:8000/health`.

## 7. Install ArgoCD on the same K3s node

The ArgoCD Application is configured for this repository and recursively reads the nested Kubernetes manifests. Install ArgoCD after the app works directly:

```bash
sudo k3s kubectl create namespace argocd
sudo k3s kubectl apply -n argocd \
  -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
sudo k3s kubectl -n argocd rollout status deployment/argocd-server --timeout=300s
cd ~/ecommerce-devops-ai-agent
sudo k3s kubectl apply -f argocd/project.yaml
sudo k3s kubectl apply -f argocd/application.yaml
sudo k3s kubectl get applications -n argocd
```

ArgoCD self-heals manual changes and prunes resources deleted from Git. Review manifest deletions before pushing. The DB Secret is created separately on the cluster and is deliberately absent from Git, so ArgoCD will not overwrite it.

To access the ArgoCD UI without exposing it publicly, run on EC2 and keep it open:

```bash
sudo k3s kubectl -n argocd port-forward svc/argocd-server 8080:443 --address 127.0.0.1
```

In a second terminal on your own computer, create the SSH tunnel:

```bash
ssh -i ~/.ssh/YOUR_EC2_KEY.pem -L 8080:127.0.0.1:8080 ubuntu@YOUR_EC2_PUBLIC_IP
```

Open `https://localhost:8080`. Get the initial admin password on EC2 with:

```bash
sudo k3s kubectl -n argocd get secret argocd-initial-admin-secret \
  -o jsonpath='{.data.password}' | base64 -d; echo
```

Change the initial password after login. Never add a public inbound rule for port 8080.

## 8. Install monitoring on the same node (optional, resource-heavy)

Install Helm on Ubuntu:

```bash
curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | sudo bash
helm version
```

Create a private Grafana password file and install the chart using the repo's low-retention values:

```bash
sudo sh -c 'umask 077; openssl rand -hex 24 > /root/grafana-admin-password'
sudo env KUBECONFIG=/etc/rancher/k3s/k3s.yaml helm repo add prometheus-community \
  https://prometheus-community.github.io/helm-charts
sudo env KUBECONFIG=/etc/rancher/k3s/k3s.yaml helm repo update
sudo env KUBECONFIG=/etc/rancher/k3s/k3s.yaml helm upgrade --install prometheus \
  prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace \
  --values ~/ecommerce-devops-ai-agent/monitoring/prometheus/values.yaml \
  --set-file grafana.adminPassword=/root/grafana-admin-password
```

Keep monitoring on the same EC2 only if memory is adequate. Check pod health:

```bash
sudo k3s kubectl get pods -n monitoring
```

For Grafana access, run on EC2 and leave it running:

```bash
sudo k3s kubectl -n monitoring port-forward svc/prometheus-grafana 3000:80 --address 127.0.0.1
```

Then use a second terminal on your computer to tunnel `3000` with `ssh -L 3000:127.0.0.1:3000 ...`; open `http://localhost:3000`. The username is `admin`; retrieve the password with `sudo cat /root/grafana-admin-password`. Import `monitoring/grafana/dashboard.json` in Grafana. Do not expose Grafana or Prometheus ports publicly.

## 9. CI updates and deployments

Every successful push to `main` runs frontend/backend checks, builds the four images, pushes immutable commit tags, and updates the image tags in `kubernetes/`. ArgoCD detects the Git commit and syncs the pods. Pull requests test code but do not publish images with Docker Hub credentials.

On EC2, observe a rollout after ArgoCD sync:

```bash
sudo k3s kubectl get applications -n argocd
sudo k3s kubectl get pods -n ecommerce -w
```

If not using ArgoCD, pull the updated manifests on EC2 and re-apply them with `sudo k3s kubectl apply -R -f kubernetes/`.

## 10. Back up and operate the single node

Back up PostgreSQL to the Ubuntu user's home directory:

```bash
sudo k3s kubectl -n ecommerce exec statefulset/postgres -- \
  pg_dump -U shop shop | gzip > "$HOME/shop-$(date +%Y%m%d-%H%M%S).sql.gz"
```

Inspect resource pressure and service status:

```bash
free -h
df -h /
sudo systemctl status k3s --no-pager
sudo k3s kubectl get pods -A
sudo k3s kubectl top nodes
```

If pods are `Pending` or `OOMKilled`, inspect `describe pod` and node memory. Disable/remove monitoring before reducing the EC2 size. If K3s stops, inspect `sudo journalctl -u k3s -n 100 --no-pager`.

## 11. Stop or remove resources

Restart application pods without deleting PostgreSQL data:

```bash
sudo k3s kubectl rollout restart deployment -n ecommerce
```

To remove only the app namespace (this deletes the app, Secret, and PVC/database data):

```bash
sudo k3s kubectl delete namespace ecommerce
```

To uninstall monitoring:

```bash
sudo env KUBECONFIG=/etc/rancher/k3s/k3s.yaml helm uninstall prometheus -n monitoring
sudo k3s kubectl delete namespace monitoring
```

To stop the cluster service:

```bash
sudo systemctl stop k3s
```

Stopping EC2 may still leave EBS and public IPv4 charges. Back up the database before deleting the instance or its disk. Delete snapshots and other retained resources separately if no longer needed.

## 12. Local development

Docker Compose remains the easy local development route; it is not the EC2/Kubernetes deployment path. On a Linux machine with Docker Compose:

```bash
cd docker-compose
umask 077
printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env
sudo docker compose up -d --build
sudo docker compose ps
sudo docker compose down
```
