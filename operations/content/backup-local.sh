#!/bin/sh
set -eu
umask 077
cd /home/deploy/maplestudios-site/backend
export DOTENV_CONFIG_PATH=/home/deploy/maplestudios-site/backend/.env
export CONTENT_BACKUP_KEY_FILE=/home/deploy/private/content-local-backup.key
export PATH=/home/deploy/.local/opt/mongodb-database-tools-ubuntu2404-x86_64-100.20.1/bin:$PATH
exec /usr/bin/node --import dotenv/config ../operations/content/local-backup.mjs backup "/home/deploy/backups/maple-studios-content/daily-$(date -u +%Y%m%dT%H%M%S).archive.gz"
