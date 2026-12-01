#!/bin/sh
set -eu
umask 077
cd /home/deploy/maplestudios-site/backend
export DOTENV_CONFIG_PATH=/home/deploy/maplestudios-site/backend/.env
export CONTENT_BACKUP_KEY_FILE=/home/deploy/private/content-local-backup.key
export PATH=/home/deploy/.local/opt/mongodb-database-tools-ubuntu2404-x86_64-100.20.1/bin:$PATH
/usr/bin/node --dns-result-order=ipv4first --import dotenv/config ../operations/content/local-backup.mjs backup "/home/deploy/backups/maple-studios-content/daily-$(date -u +%Y%m%dT%H%M%S).archive.gz"
exec /usr/bin/node --dns-result-order=ipv4first --env-file=/home/deploy/private/maple-r2.env --import dotenv/config ../operations/content/r2-backup.mjs upload /home/deploy/backups/maple-studios-content/latest.json /home/deploy/backups/maple-studios-content/latest-r2.json
