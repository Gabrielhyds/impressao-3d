# Container de backup: cron diário com pg_dump, tar dos uploads e rclone para a cópia externa.
# Contexto de build: infra/backup (ver infra/docker-compose.yml).
FROM alpine:3.20
RUN apk add --no-cache bash postgresql16-client rclone tzdata jq ca-certificates
COPY backup.sh restore.sh /
COPY crontab /etc/crontabs/root
RUN chmod +x /backup.sh /restore.sh
CMD ["crond", "-f", "-l", "2"]
