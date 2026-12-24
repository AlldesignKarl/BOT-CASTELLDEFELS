#!/bin/bash
# Instala ASTRIX encendido 24 horas en un servidor Linux (Ubuntu, Debian u Oracle Linux).
# Lo lanza el script que da el panel (Creador · Premium → «Bot encendido 24 horas»), con un código de un solo uso.
# Aquí no hay ninguna clave: la configuración llega cifrada desde el panel y se guarda solo para root.
set -Eeuo pipefail
umask 022
URL="${ASTRIX_URL:?Falta ASTRIX_URL}"; CODE="${ASTRIX_CODE:?Falta ASTRIX_CODE}"
REPO="${ASTRIX_REPO:-https://github.com/alldesignkarl/bot-castelldefels.git}"
DIR=/opt/astrix; NODE=/opt/node; ENVFILE=/etc/astrix.env; LOG=/var/log/astrix-instalar.log
[ "$(id -u)" = 0 ] || { echo 'Ejecútalo como root (sudo).'; exit 1; }
touch "$LOG"; chmod 600 "$LOG"; exec >>"$LOG" 2>&1
STEP='empezando'
# El código va por un archivo, no en la línea de comandos (se vería en la lista de procesos)
AUTH=$(mktemp); chmod 600 "$AUTH"; printf 'Authorization: Bearer %s\n' "$CODE" > "$AUTH"
trap 'rm -f "$AUTH"' EXIT
report() { curl -fsS -m 15 -H @"$AUTH" -H 'Content-Type: application/json' -d "{\"step\":\"$1\",\"error\":\"${2:-}\"}" "$URL/api/companion/report" >/dev/null || true; }
step() { STEP="$1"; echo "== $(date -u +%T) $1"; report "$1"; }
trap 'c=$?; echo "ERROR ($c) en la línea $LINENO: $STEP"; report "$STEP" "Ha fallado este paso (código $c, línea $LINENO)"; exit $c' ERR
again() { local i; for i in 1 2 3 4 5 6; do "$@" && return 0; sleep $((i * 5)); done; "$@"; }

# 1) Configuración (si ya se instaló antes, se queda la que hay)
if [ ! -s "$ENVFILE" ]; then
  (umask 077; curl -fsS --retry 5 --retry-connrefused -m 60 -X POST -H @"$AUTH" "$URL/api/companion/claim" -o "$ENVFILE.nuevo")
  grep -q '^DISCORD_TOKEN=' "$ENVFILE.nuevo"
  mv "$ENVFILE.nuevo" "$ENVFILE"
fi
chown root:root "$ENVFILE"; chmod 600 "$ENVFILE"

step 'preparando el servidor'
# Con poca memoria, un archivo de intercambio para que la instalación no se quede sin sitio
if [ "$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)" -lt 1800 ] && [ ! -e /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
if command -v apt-get >/dev/null; then
  export DEBIAN_FRONTEND=noninteractive
  again apt-get -o DPkg::Lock::Timeout=300 update -q; again apt-get -o DPkg::Lock::Timeout=300 install -yq git curl ca-certificates xz-utils
else
  again dnf install -y git curl ca-certificates xz tar
fi

step 'instalando Node.js'
case "$(uname -m)" in aarch64) A=arm64 ;; x86_64) A=x64 ;; *) echo "Procesador no compatible: $(uname -m)"; false ;; esac
if ! "$NODE/bin/node" -e 'process.exit(+process.versions.node.split(".")[0] === 22 ? 0 : 1)' 2>/dev/null; then
  T=$(mktemp -d); BASE=https://nodejs.org/dist/latest-v22.x
  again curl -fsSL "$BASE/SHASUMS256.txt" -o "$T/sums"
  F=$(grep -o "node-v22[^ ]*-linux-$A.tar.xz" "$T/sums" | head -1)
  again curl -fsSL "$BASE/$F" -o "$T/$F"
  (cd "$T" && grep " $F\$" sums | sha256sum -c -)
  rm -rf "$NODE"; mkdir -p "$NODE"; tar -xJf "$T/$F" -C "$NODE" --strip-components=1; rm -rf "$T"
fi

step 'descargando el bot'
id astrix >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/astrix --shell /usr/sbin/nologin astrix
mkdir -p "$DIR"; chown astrix:astrix "$DIR"
as() { runuser -u astrix -- env HOME=/var/lib/astrix PATH="$NODE/bin:/usr/bin:/bin" "$@"; }
[ -d "$DIR/.git" ] || again as git clone -q --depth 1 "$REPO" "$DIR"
cd "$DIR"
step 'instalando el bot'
again as npm ci --omit=dev --no-audit --no-fund --loglevel=error

step 'encendiendo el bot'
cat > /etc/systemd/system/astrix.service <<UNIT
[Unit]
Description=ASTRIX (bot de Discord 24 horas)
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=0

[Service]
User=astrix
WorkingDirectory=$DIR
EnvironmentFile=$ENVFILE
Environment=NODE_ENV=production
ExecStart=$NODE/bin/node src/index.js --companion
Restart=always
RestartSec=30
TimeoutStopSec=15
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/var/lib/astrix

[Install]
WantedBy=multi-user.target
UNIT
# Se pone al día solo con cada mejora del bot; si la nueva versión no arranca, vuelve a la anterior
cat > /usr/local/sbin/astrix-actualizar <<UPD
#!/bin/bash
set -uo pipefail
cd $DIR || exit 1
as() { runuser -u astrix -- env HOME=/var/lib/astrix PATH="$NODE/bin:/usr/bin:/bin" "\$@"; }
as git fetch -q --depth 1 origin HEAD || exit 0
OLD=\$(as git rev-parse HEAD); NEW=\$(as git rev-parse FETCH_HEAD)
[ "\$OLD" = "\$NEW" ] && exit 0
[ "\$(cat /var/lib/astrix-mala 2>/dev/null)" = "\$NEW" ] && exit 0
put() { as git reset -q --hard "\$1" && as npm ci --omit=dev --no-audit --no-fund --loglevel=error; }
if put "\$NEW" && as npm run -s check >/dev/null 2>&1; then
  systemctl restart astrix; sleep 60
  if systemctl is-active -q astrix && [ "\$(systemctl show astrix -p NRestarts --value)" = 0 ]; then echo "Actualizado a \$NEW"; exit 0; fi
fi
echo "La versión \$NEW falla: vuelvo a \$OLD"
echo "\$NEW" > /var/lib/astrix-mala
put "\$OLD"; systemctl restart astrix
UPD
chmod 755 /usr/local/sbin/astrix-actualizar
cat > /etc/systemd/system/astrix-actualizar.service <<UNIT
[Unit]
Description=Poner al día ASTRIX
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/astrix-actualizar
UNIT
cat > /etc/systemd/system/astrix-actualizar.timer <<UNIT
[Unit]
Description=Poner al día ASTRIX cada 10 minutos
[Timer]
OnBootSec=10min
OnUnitActiveSec=10min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable -q --now astrix.service astrix-actualizar.timer
sleep 25
if ! systemctl is-active -q astrix; then
  journalctl -u astrix -n 30 --no-pager || true
  report 'encendiendo el bot' 'El bot no arranca'; exit 1
fi
step 'instalado'
rm -f /root/instalar.sh
echo 'Listo.'
