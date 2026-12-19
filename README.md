docker push $env:DOCKERHUB_USERNAME/ecommerce-backend:$SHA
docker push $env:DOCKERHUB_USERNAME/ecommerce-frontend:$SHA
docker push $env:DOCKERHUB_USERNAME/ecommerce-ai-agent:$SHA
docker push $env:DOCKERHUB_USERNAME/ecommerce-ai-agent:ui-$SHA
docker pull $env:DOCKERHUB_USERNAME/ecommerce-backend:$SHA
# E-Commerce on One Ubuntu EC2 Server

This is the simple deployment path for an existing Ubuntu EC2 instance. It uses Docker Compose to run the React storefront, FastAPI backend, and PostgreSQL on one server. You do not need Terraform, Ansible, Kubernetes, ArgoCD, Helm, Node.js, or Python installed on the EC2 host.

The Kubernetes AI Operations Agent is a separate optional extension. It requires a Kubernetes cluster and is not included in this simple Compose deployment.

## Architecture

```mermaid
flowchart LR
  Browser -->|HTTP port 80| Nginx[Frontend and API proxy]
  Nginx -->|internal network| API[FastAPI backend]
  API -->|internal network| DB[(PostgreSQL volume)]
```

## Before you begin

- An Ubuntu 22.04 or 24.04 EC2 instance with SSH access.
- At least 2 GiB RAM is recommended for the application stack. More memory is preferable for builds.
- In the EC2 Security Group, allow SSH TCP 22 only from your IP. Allow HTTP TCP 80 from the audience that should access the site. Do not open TCP 5432 or 8000. This guide serves HTTP only; add a domain and TLS reverse proxy before handling real user data.
- This project uses a local PostgreSQL container and volume, not Amazon RDS. Back up the database before replacing or deleting the instance.

## 1. Connect and install Docker

Connect from your computer, replacing the key path and address:

```bash
ssh -i ~/.ssh/YOUR_EC2_KEY.pem ubuntu@YOUR_EC2_PUBLIC_IP
```

Run the following commands in the EC2 Ubuntu terminal:

```bash
sudo apt update
sudo apt install -y ca-certificates curl git openssl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${UBUNTU_CODENAME:-$VERSION_CODENAME} stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
```

Both version commands should print versions without errors.

## 2. Get the project on EC2

If the repository is already cloned, update it:

```bash
cd ~/ecommerce-devops-ai-agent
git pull --ff-only
```

If it is not cloned yet:

```bash
cd ~
git clone https://github.com/sarveshwankhade35/ecommerce-devops-ai-agent.git
cd ~/ecommerce-devops-ai-agent
```

If your GitHub repository is private, authenticate with GitHub using your chosen secure method. Do not put an access token in the clone URL or commit it to the repository.

## 3. Set the database password and start the app

Create a private environment file containing a generated password. Keep this file on EC2; it is ignored by Git:

```bash
cd ~/ecommerce-devops-ai-agent/docker-compose
umask 077
printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env
chmod 600 .env
```

Build and start all three services:

```bash
sudo docker compose up -d --build
sudo docker compose ps
```

The first build may take several minutes. All services should show as running/healthy. Test the website and API from EC2:

```bash
curl -I http://localhost/
curl -fsS http://localhost/api/products
sudo docker compose exec backend python -c \
  "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/health').read().decode())"
```

Open `http://YOUR_EC2_PUBLIC_IP/` in your browser. The frontend proxies API requests internally, so the backend port does not need to be internet-accessible.

## 4. Common operations

Run these from the Compose directory:

```bash
cd ~/ecommerce-devops-ai-agent/docker-compose
sudo docker compose ps
sudo docker compose logs -f
sudo docker compose logs -f backend
sudo docker compose restart
sudo docker compose down
```

`docker compose down` stops and removes the containers but preserves the PostgreSQL data volume. To update after pushing changes to the Git branch:

```bash
cd ~/ecommerce-devops-ai-agent
git pull --ff-only
cd docker-compose
sudo docker compose up -d --build
sudo docker compose ps
```

To back up the database to the ubuntu user's home directory:

```bash
cd ~/ecommerce-devops-ai-agent/docker-compose
sudo docker compose exec -T postgres pg_dump -U shop shop \
  | gzip > "$HOME/shop-$(date +%Y%m%d-%H%M%S).sql.gz"
```

**Data loss warning:** `sudo docker compose down -v` deletes the database volume and all stored orders. Only run it when you intentionally want to erase the database.

## 5. Troubleshooting

Check container state and recent logs:

```bash
cd ~/ecommerce-devops-ai-agent/docker-compose
sudo docker compose ps
sudo docker compose logs --tail=100
sudo systemctl status docker --no-pager
df -h /
free -h
```

If port 80 is already in use, identify the process with `sudo ss -ltnp | grep ':80'`. Stop or reconfigure the conflicting service before starting this stack. If the site loads but products do not, check `sudo docker compose logs backend postgres` and confirm the `ecommerce-db` data volume was initialized successfully.

If you change `POSTGRES_PASSWORD` after the database volume has already been initialized, changing `.env` alone does not change the password inside PostgreSQL. Keep the original `.env` safe, or plan a database password rotation and update the database itself.

## Optional project components

The repository also contains Terraform, Ansible, Kubernetes/K3s, ArgoCD, monitoring, GitHub Actions, and the Kubernetes AI Agent. They are optional learning/deployment extensions and are not needed to run the one-server Compose deployment. The AI Agent specifically needs Kubernetes; it cannot report or scale Kubernetes workloads when only Docker Compose is running.

GitHub Actions can test the source and publish images to Docker Hub, but the simple EC2 deployment builds images directly on the instance and does not require Docker Hub credentials. For CI publishing, configure `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` as GitHub Actions repository secrets.

## Security and cost notes

- Restrict SSH TCP 22 to your IP. Expose only TCP 80 for this HTTP-only setup; do not expose PostgreSQL TCP 5432 or backend TCP 8000.
- Use HTTPS and a domain before collecting real customer information. This demo has no authentication or payment processing.
- Do not commit `docker-compose/.env`, private keys, AWS credentials, or Docker Hub tokens.
- EC2 compute, EBS storage, public IPv4, bandwidth, and snapshots may all incur charges. Stopping EC2 can leave storage and address charges. Check your AWS account's current offer and regional prices; this is not guaranteed to be free.

## Local development

The same Compose stack can run on a Linux development machine with Docker Engine and the Compose plugin. From the repository:

```bash
cd docker-compose
umask 077
printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env
docker compose up -d --build
docker compose ps
curl -fsS http://localhost/api/products
docker compose down
```

The named database volume is retained by `docker compose down`. Use `docker compose down -v` only when you intend to delete local database data.
