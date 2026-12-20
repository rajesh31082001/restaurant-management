# Deployment Guide

## Target AWS Architecture

- **DNS**: Amazon Route 53
- **Load Balancing & TLS**: Application Load Balancer (HTTPS termination)
- **Compute**: Amazon ECS or EC2 running the NestJS API container (`node dist/main.js`)
- **Database**: Amazon RDS for PostgreSQL (private subnet, non-public, automated backups)
- **Cache / Queues**: Amazon ElastiCache for Redis (private subnet)
- **Object Storage**: Amazon S3 (or Cloudflare R2)
- **Secrets**: AWS Secrets Manager
- **Logs & Monitoring**: Amazon CloudWatch
- **CI/CD**: GitHub Actions

## Container & Production Compose Builds

- Production container definitions:
  - API (`@restro/api`): `infrastructure/docker/api.Dockerfile` (multi-stage Node 24 Alpine, Prisma client generation, non-root `node` user, built-in `/api/v1/health/live` `HEALTHCHECK`).
  - Web SPAs (`@restro/customer-web`, `@restro/admin-web`): `infrastructure/docker/web.Dockerfile` + `infrastructure/docker/nginx.spa.conf` (proxies `/api` and `/socket.io` to upstream `api:3000`, SPA history fallback, security headers).
  - Production stack template: `docker-compose.prod.yml`.

## Backup & Restore Verification

- Windows PowerShell scripts:
  - Create verified compressed backup + SHA-256 checksum: `infrastructure/scripts/backup-postgres.ps1`
  - Non-destructive backup + isolated temporary DB `pg_restore` + table parity verification: `infrastructure/scripts/verify-backup-restore.ps1`
- Linux/CI backup script:
  - `infrastructure/scripts/backup-postgres.sh`

## HTTP Server & Health Probe Notes

- `main.ts` configures `trust proxy = 1`, `keepAliveTimeout = 65000`, `headersTimeout = 66000` (above standard 60s ALB idle timeout), and `app.enableShutdownHooks()`.
- Use `GET /api/v1/health/live` for container liveness probes and `GET /api/v1/health/ready` for load balancer readiness checks.
- Run `prisma migrate deploy` deliberately as part of staging/production deployment pipelines before shifting traffic.
- See `infrastructure/aws/README.md` for AWS topology and rollback procedures and `.github/workflows/ci.yml` for automated CI verification.
