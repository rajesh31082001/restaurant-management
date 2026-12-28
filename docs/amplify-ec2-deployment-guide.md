# Free-Tier AWS Deployment Guide: AWS Amplify Hosting + EC2 Backend

This guide deploys **RestroManagement** on AWS using the AWS Free Tier architecture:

- **AWS Amplify Hosting** (2 monorepo frontend apps built from root `amplify.yml`):
  - `apps/customer-web` — Customer QR Dining & Google Maps Delivery PWA
  - `apps/admin-web` — Staff, Kitchen, Waiter, Cashier, Owner & Platform Admin Console
- **AWS EC2 Free Tier VM** (`t2.micro` or `t3.micro`, Ubuntu 24.04 LTS) running:
  - `postgres:16-alpine` (PostgreSQL database)
  - `redis:7-alpine` (Redis for BullMQ & throttler/caching)
  - `migrate` (`infrastructure/docker/api.Dockerfile` `migrator` target running `prisma migrate deploy`)
  - `api` (NestJS `@restro/api` container on port `3000`, internal only)
  - `caddy:2-alpine` (Automatic Let's Encrypt HTTPS reverse proxy on ports `80`/`443` with WebSocket support for Socket.IO)

> [!IMPORTANT]
> Why split Amplify + EC2? AWS Amplify Hosting serves static Vite SPAs (`customer-web` and `admin-web`) and cannot host long-running NestJS + Socket.IO + PostgreSQL + Redis containers. Pairing Amplify with a single EC2 Free Tier VM gives you HTTPS, WebSockets, PostgreSQL, Redis, and background workers on AWS Free Tier.

---

## Prerequisites

- An AWS account with Free Tier eligibility (or standard AWS account).
- A GitHub repository containing this project.
- Optional custom domain (e.g. `api.yourdomain.com`, `menu.yourdomain.com`, `app.yourdomain.com`).
  - **No custom domain yet?** You can use the default `*.amplifyapp.com` URLs from Amplify for the frontends and `<EC2_PUBLIC_IP>.sslip.io` for the API so Caddy can still issue a real Let's Encrypt HTTPS certificate for free.

---

## Step 1: Push Your Code Cleanly to GitHub

On your local workstation, verify no real secrets (`.env`, `.env.ec2`, private certificates, or database dumps) are staged, then commit and push to GitHub:

```powershell
git status
git add .
git commit -m "chore: prepare AWS Amplify and EC2 deployment config"
git push origin main
```

Never commit `infrastructure/aws/.env.ec2` or `apps/api/.env`. Only commit `.env.example` and `infrastructure/aws/.env.ec2.example`.

---

## Step 2: Launch and Provision the EC2 Backend VM

### 2.1 Launch EC2 Instance in AWS Console

1. Open **AWS Console -> EC2 -> Launch instance**.
2. **Name**: `restro-api-prod`
3. **AMI**: Ubuntu Server **24.04 LTS** (64-bit x86).
4. **Instance type**: `t2.micro` or `t3.micro` (eligible under AWS 12-month Free Tier).
5. **Key pair**: Create or select an `.pem` SSH key pair.
6. **Network settings (Security Group)** — Allow inbound traffic on:
   - **SSH (`22`)**: Your IP only (recommended)
   - **HTTP (`80`)**: `0.0.0.0/0` (required for Let's Encrypt HTTP-01 certificate challenge & HTTP->HTTPS redirect)
   - **HTTPS (`443`)**: `0.0.0.0/0` (API & Socket.IO TLS traffic)
   - **Do NOT** expose ports `5432` (PostgreSQL), `6379` (Redis), or `3000` (raw HTTP API) publicly.
7. **Storage**: `20 GiB` or `30 GiB` `gp3` (AWS Free Tier includes up to 30 GB EBS).
8. Launch the instance and note its **Public IPv4 address** (consider attaching an **Elastic IP** so the IP never changes across stop/start).

### 2.2 Connect via SSH & Add 2 GB Swap (Critical on 1 GB RAM Free Tier VMs)

A `t2.micro`/`t3.micro` has 1 GB RAM. Building the NestJS + `argon2` Docker image can hit OOM without swap space:

```bash
ssh -i /path/to/your-key.pem ubuntu@<EC2_PUBLIC_IP>

# Create 2 GB swapfile
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

### 2.3 Install Docker & Docker Compose Plugin

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker ubuntu
newgrp docker
```

### 2.4 Clone Repo & Configure `.env.ec2`

```bash
git clone https://github.com/<YOUR_ORG_OR_USER>/<YOUR_REPO>.git
cd <YOUR_REPO>
cp infrastructure/aws/.env.ec2.example infrastructure/aws/.env.ec2
```

Generate strong secrets on the server:

```bash
openssl rand -hex 32   # use for JWT_ACCESS_SECRET
openssl rand -hex 32   # use for JWT_REFRESH_SECRET (must be different!)
openssl rand -hex 24   # use for POSTGRES_PASSWORD
openssl rand -hex 24   # use for PAYMENT_WEBHOOK_SECRET
```

Edit `infrastructure/aws/.env.ec2`:

```bash
nano infrastructure/aws/.env.ec2
```

Set:
- `API_DOMAIN`:
  - Custom domain: `api.yourdomain.com` (first create an `A` DNS record pointing `api.yourdomain.com` -> `<EC2_PUBLIC_IP>`).
  - No custom domain yet: `<EC2_PUBLIC_IP>.sslip.io` (for example `13.232.10.25.sslip.io`).
- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (must be distinct, >= 32 chars, not placeholder strings)
- `PAYMENT_WEBHOOK_SECRET` (>= 16 chars)
- Temporarily set `FRONTEND_URL=https://localhost` and `CUSTOMER_WEB_URL=https://localhost` until Step 3 gives you your Amplify URLs (you will update both in Step 4).

### 2.5 Start PostgreSQL, Redis, Migrations, API & Caddy

From the repository root on EC2:

```bash
docker compose --env-file infrastructure/aws/.env.ec2 -f infrastructure/aws/docker-compose.ec2.yml up -d --build
```

Monitor startup and verify Prisma migrations and API health:

```bash
docker compose --env-file infrastructure/aws/.env.ec2 -f infrastructure/aws/docker-compose.ec2.yml ps
docker compose --env-file infrastructure/aws/.env.ec2 -f infrastructure/aws/docker-compose.ec2.yml logs -f migrate api caddy
```

Once Caddy issues the TLS certificate (usually 10-30 seconds), test from your browser or local terminal:

```bash
curl https://<API_DOMAIN>/api/v1/health/ready
```

You should receive a `200 OK` JSON response indicating PostgreSQL and Redis are healthy.

---

## Step 3: Deploy Both Frontends on AWS Amplify Hosting

You will create **two separate Amplify apps** connected to the same GitHub repository, using the root [amplify.yml](file:///e:/rajesh/restaurant-management/amplify.yml) monorepo build spec.

### 3.1 Deploy `customer-web` (`apps/customer-web`)

1. Open **AWS Console -> AWS Amplify -> Create new app**.
2. Connect **GitHub** and select your repository and branch (`main` or `master`, whichever your repo uses — make sure `amplify.yml` is already pushed to that branch).
3. Under **Root directory** (shown as `./`), click **Edit** and set it to:
   - `apps/customer-web` *(no leading `./` or `/`; in newer Amplify Consoles this replaces the older "My app is a monorepo" checkbox)*
4. Set **App name** to something clear like `restro-customer-web`.
5. Expand **Optional settings -> Add environment variables** (or set after creation under **Hosting -> Environment variables**), and add:
   - `VITE_API_BASE_URL` = `https://<API_DOMAIN>/api/v1`
6. Click **Create and deploy** (or **Save and deploy**). Note the generated production URL under **Overview -> Domain** (or **Settings -> Environments**), e.g.:
   `https://restro-customer-web.amplify.app`
7. Client-side routing (`/t/:qrToken`, `/d/:deliveryToken`) is handled by `apps/customer-web/amplify.jsonc` (`"spa_fallback": "/index.html"` in the new Amplify Gen 3 console). *(If using the legacy Amplify Gen 1/2 console that has **Hosting -> Rewrites and redirects**, add the `200 (Rewrite)` rule `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>` -> `/index.html` there instead.)*

### 3.2 Deploy `admin-web` (`apps/admin-web`)

1. Repeat **Create new app** in AWS Amplify for the same GitHub repository & branch.
2. Set **App name** to `restro-admin-web`.
3. Under **Root directory** (`./`), click **Edit** and set it to:
   - `apps/admin-web` *(no leading `./` or `/`)*
4. Expand **Optional settings -> Add environment variables**, and add:
   - `VITE_API_BASE_URL` = `https://<API_DOMAIN>/api/v1`
   - `VITE_WS_URL` = `https://<API_DOMAIN>`
   - `VITE_CUSTOMER_WEB_URL` = `https://<CUSTOMER_AMPLIFY_DOMAIN>` *(the URL from Step 3.1, e.g. `https://master.<customer-app-id>.amplifyapp.com`, no trailing slash — used when generating printable table QR codes and Google Maps delivery links)*
5. Click **Create and deploy**. Note the generated production URL under **Overview -> Domain**, e.g.:
   `https://restro-admin-web.amplify.app`
6. Client-side routing (`/app/*`) is handled by `apps/admin-web/amplify.jsonc` (`"spa_fallback": "/index.html"`). *(If using the legacy Amplify Gen 1/2 console, add the same `200 (Rewrite)` rule under **Hosting -> Rewrites and redirects**.)*

> [!NOTE]
> Adding `VITE_CUSTOMER_WEB_URL` in `admin-web` ensures QR table URLs (`/t/:qrToken`) and Google Maps delivery links (`/d/:deliveryToken`) point directly to your live `customer-web` Amplify domain instead of falling back to the admin domain.

---

## Step 4: Wire Amplify CORS Back to EC2 & Create Top Admin

### 4.1 Update `FRONTEND_URL` & `CUSTOMER_WEB_URL` on EC2

On your EC2 instance, edit `infrastructure/aws/.env.ec2` and replace the placeholder URLs with your real Amplify URLs (no trailing slashes):

```env
FRONTEND_URL=https://main.<customer-app-id>.amplifyapp.com,https://main.<admin-app-id>.amplifyapp.com
CUSTOMER_WEB_URL=https://main.<customer-app-id>.amplifyapp.com
```

Recreate the `api` container so the new CORS and customer link origins take effect:

```bash
docker compose --env-file infrastructure/aws/.env.ec2 -f infrastructure/aws/docker-compose.ec2.yml up -d api
```

### 4.2 Create the Initial Platform Top Admin User

Run the built-in idempotent script inside the running `api` container (do not commit these credentials anywhere):

```bash
docker compose --env-file infrastructure/aws/.env.ec2 -f infrastructure/aws/docker-compose.ec2.yml exec \
  -e PLATFORM_ADMIN_EMAIL="owner@yourdomain.com" \
  -e PLATFORM_ADMIN_PASSWORD="StrongAdminPassword123!" \
  -e PLATFORM_ADMIN_NAME="Platform Top Admin" \
  api node apps/api/dist/scripts/create-platform-admin.js
```

You should see `PLATFORM_ADMIN_READY: {...}`. Log into your `admin-web` Amplify URL with these credentials to create restaurants, assign restaurant owners, configure branch UPI VPA (`upiVpa`), set the branch map geofence & delivery radius, and download QR/delivery links.

---

## Step 5: Smoke Verification, Updates & Backups

### Live Smoke Checklist

1. Open `admin-web` (`https://main.<admin-app-id>.amplifyapp.com`) -> confirm login, live Socket.IO indicator (`Live Sync`), and `/app/platform` restaurant creation.
2. Set branch **Merchant UPI VPA (`upiVpa`)** and branch **Map Pin / Geofence / Delivery Radius** in **Settings & Staff**.
3. Create a table, download/open its QR link on your phone (`https://<customer-domain>/t/...`), and verify GPS geofencing works over HTTPS (mobile browsers require HTTPS for Geolocation API).
4. Copy the branch's **Google Maps Delivery Link** (`/d/...`), open it in a browser, place a test delivery order, and verify it arrives live in `admin-web` Kitchen/Orders without needing a table.

### Deploying Future Updates

- **Frontend changes**: Push to `main` — AWS Amplify automatically builds and deploys the changed workspace.
- **Backend / Prisma migration changes**: SSH into EC2 and run:

```bash
cd <YOUR_REPO>
git pull origin main
docker compose --env-file infrastructure/aws/.env.ec2 -f infrastructure/aws/docker-compose.ec2.yml up -d --build
```

The `migrate` service automatically runs `npx --workspace=@restro/api prisma migrate deploy` before `api` starts.

### Database Backups on EC2

Run periodic backups from EC2 (and optionally copy `.dump` files off-host or to S3):

```bash
mkdir -p ~/backups
docker compose --env-file infrastructure/aws/.env.ec2 -f infrastructure/aws/docker-compose.ec2.yml exec -T \
  postgres pg_dump -U restro_user -d restro_management -Fc > ~/backups/restro_$(date -u +%Y%m%d_%H%M%S).dump
```

(If using RDS or native PostgreSQL instead of Docker, use `infrastructure/scripts/backup-postgres.sh`.)
