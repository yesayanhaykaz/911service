#!/usr/bin/env bash
set -euo pipefail
umask 077

base=/opt/911service
backup_dir=$base/backups
install -d -m 0700 "$backup_dir"
compose=(docker compose -p 911service --env-file "$base/shared/compose.env" -f "$base/current/compose.yaml" -f "$base/current/deploy/compose.nginx.yaml")
draft=$(mktemp "$backup_dir/.db.XXXXXX")
trap 'rm -f -- "$draft"' EXIT
"${compose[@]}" exec -T db pg_dump -U service911 -d service911 --format=custom > "$draft"
"${compose[@]}" exec -T db pg_restore --list < "$draft" >/dev/null
mv -- "$draft" "$backup_dir/service911-$(date -u +%Y%m%dT%H%M%SZ).dump"
find "$backup_dir" -maxdepth 1 -type f -name 'service911-*.dump' -mtime +14 -delete
