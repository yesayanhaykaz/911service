# 911 Service production host

The live deployment uses the host Nginx and Cloudflare proxy. It runs Docker Compose services `db`, `api`, and `web` under the `911service` project. The Compose `edge` service is for standalone deployments. Nginx proxies application traffic to loopback, and the PostgreSQL administrator endpoint is available on `127.0.0.1:15432` through SSH.

## Layout

| Path | Purpose |
| --- | --- |
| `/opt/911service/releases/` | Versioned application source |
| `/opt/911service/current` | Current release |
| `/opt/911service/shared/compose.env` | Root-only persistent configuration |
| `/opt/911service/backups/` | Nightly local PostgreSQL archives with a 14-day retention window |
| `/etc/nginx/conf.d/vardan.salooote.am.conf` | Live virtual host |
| `/opt/911service/shared/nginx-before-*.conf` | Previous virtual host for rollback |

The PostgreSQL container uses the `service911` administrator for database management. The API uses `service911_app`, which owns this database and runs migrations. PostgreSQL keeps its data in the `911service_pg_data` volume.

## Check the deployment

```bash
cd /opt/911service/current
docker compose -p 911service --env-file /opt/911service/shared/compose.env \
  -f compose.yaml -f deploy/compose.nginx.yaml ps
curl -fsS http://127.0.0.1:18091/health/ready
systemctl list-timers 911service-db-backup.timer
```

To roll the proxy back to the previous frontend, verify that `911service.service` is running. Restore the matching saved Nginx virtual host, run `nginx -t`, then reload Nginx. The original frontend listens on port 3003.
