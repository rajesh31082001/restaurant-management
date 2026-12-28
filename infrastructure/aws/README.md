# AWS Production Deployment & Operations Checklist

> **Free-Tier Hybrid Guide (AWS Amplify + EC2 Docker/Caddy):** See [docs/amplify-ec2-deployment-guide.md](../../docs/amplify-ec2-deployment-guide.md) alongside `amplify.yml`, `infrastructure/aws/docker-compose.ec2.yml`, `infrastructure/aws/Caddyfile`, and `infrastructure/aws/.env.ec2.example`.

## Recommended Network & Service Topology

- **Route 53**: `app.<domain>` (Admin Web), `menu.<domain>` (Customer QR PWA), `api.<domain>` (NestJS API).
- **Application Load Balancer (ALB)**:
  - Enforce HTTPS (TLS 1.2+) with ACM certificates and HTTP->HTTPS redirect.
  - Set ALB idle timeout to `60s` (`main.ts` sets `keepAliveTimeout = 65000` and `headersTimeout = 66000`).
  - Point target group health checks to `GET /api/v1/health/ready` (`HealthController`, `@SkipThrottle()`).
- **Compute (ECS Fargate / EC2)**:
  - Container image built from `infrastructure/docker/api.Dockerfile`.
  - Run `npx --workspace=@restro/api prisma migrate deploy` as a one-off pre-traffic deployment task before scaling new tasks.
  - Enable Socket.IO Redis adapter if scaling horizontally beyond 1 API instance.
- **Database (Amazon RDS for PostgreSQL)**:
  - Deploy in private subnets only (no public IP access).
  - Restrict inbound port `5432` to the API security group only.
  - Enable automated daily snapshots + Multi-AZ + deletion protection.
- **Redis (Amazon ElastiCache)**:
  - Private subnet with security group restricted to the API service.
  - Use `rediss://` TLS URL in production.
- **Secrets (AWS Secrets Manager)**:
  - Inject `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, Razorpay/Cashfree webhook secrets, and Meta WhatsApp credentials as secret environment bindings.
  - Leave `ENABLE_SWAGGER=false` in production unless explicitly gated behind VPN.

## Deployment Rollback Plan

1. Shift ALB/ECS service target weights or deploy the previous immutable ECR image tag.
2. Never edit already-applied Prisma production migrations; write forward corrective migrations tested on staging first.
3. For critical database incidents, follow the verified point-in-time / `pg_restore` procedure in `infrastructure/scripts/`.
