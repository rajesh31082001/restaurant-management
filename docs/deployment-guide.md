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

## HTTP Server & Health Probe Notes

- `main.ts` configures `trust proxy = 1`, `keepAliveTimeout = 65000`, `headersTimeout = 66000` (above standard 60s ALB idle timeout), and `app.enableShutdownHooks()`.
- Use `GET /api/v1/health/live` for container liveness probes and `GET /api/v1/health/ready` for load balancer readiness checks.
- Run `prisma migrate deploy` deliberately as part of staging/production deployment pipelines before shifting traffic.
