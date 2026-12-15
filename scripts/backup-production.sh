#!/bin/sh
set -eu
umask 077

snapshot=
success=false
cleanup() {
    code=$?
    trap - EXIT
    if [ -n "$snapshot" ]; then
        rm -f -- "$snapshot" || :
    fi
    if [ "$success" != true ]; then
        message='Teamtime backup failed. Check the backup service journal.'
        printf '%s\n' "$message" >&2
        if [ -n "${TEAMTIME_BACKUP_ALERT_COMMAND:-}" ]; then
            "$TEAMTIME_BACKUP_ALERT_COMMAND" "$message" ||
                printf '%s\n' 'Teamtime backup alert command failed.' >&2
        fi
        [ "$code" -ne 0 ] || code=1
    fi
    exit "$code"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

: "${TEAMTIME_BACKUP_DIR:?Set an existing backup destination outside the app server}"
timestamp=$(date -u +%Y-%m-%dT%H%M%SZ)
target="$TEAMTIME_BACKUP_DIR/teamtime-$timestamp.sqlite"
snapshot=$(mktemp "$TEAMTIME_BACKUP_DIR/.teamtime-XXXXXX")

# The app verifies the snapshot before streaming it. The destination is published
# only after the entire stream arrives and the container command succeeds.
docker compose exec -T app sh -eu -c '
    directory=$(mktemp -d)
    trap '\''rm -rf -- "$directory"'\'' EXIT
    node scripts/database.mjs backup "$DB_PATH" "$directory/teamtime.sqlite" >&2
    cat "$directory/teamtime.sqlite"
' > "$snapshot"
test -s "$snapshot"
ln -- "$snapshot" "$target"
success=true
printf 'Teamtime backup saved: %s\n' "$target"
