#!/usr/bin/env bash
# Invoked by the portal job on the deployment host. Never put secrets in the web root.
set -Eeuo pipefail
test "$(id -u)" = 0
ip=$1
release=$2
[[ "$release" =~ ^[a-f0-9]{40}$ ]]
test "$(ip -4 -o addr | awk -v ip="$ip" 'index($4, ip"/")==1{print "found"}')" = found
base=/srv/supplier-portal
origin=https://$ip
install -d -m 755 "$base" "$base/releases" "$base/acme/.well-known/acme-challenge"
install -d -m 700 "$base/private" "$base/private/backup-$release"
backup=$base/private/backup-$release
dest=$base/releases/$release
install -d -m 755 "$dest"
tar --no-same-owner -xzf "/root/partner-$release.tar.gz" -C "$dest"
test -r "$dest/site/index.html"
test -r "$dest/server/partner-server.mjs"
test ! -e "$dest/server/.env"
pid=$(ss -ltnp 'sport = :8787' | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)
runtime=$(readlink -f "/proc/$pid/cwd")
envfile=$runtime/server/.env
test -f "$envfile"
f=$(docker inspect traefik --format='{{range .Mounts}}{{if eq .Destination "/etc/traefik/traefik.toml"}}{{.Source}}{{end}}{{end}}')
tls=$(docker inspect traefik --format='{{range .Mounts}}{{if eq .Destination "/letsencrypt"}}{{.Source}}{{end}}{{end}}')
test -d "$tls"
test -f "$f"
docker exec traefik traefik version | head -1
cp -p "$f" "$backup/edge.toml"
cp -p "$envfile" "$backup/admin.env"
old=$(readlink -f "$base/current" || true)
# Compare the public site's pre-release status, including its private preview gate.
main_status() {
  curl -sS -o /dev/null -w '%{http_code}' --resolve thecrafton.com:443:127.0.0.1 https://thecrafton.com/
}
before=$(main_status)
case "$before" in 200|301|302|303|307|308|401|403) ;; *) echo "Main site is not healthy"; exit 1;; esac
changed=0
rollback() {
  local code=$?
  trap - ERR
  set +e
  echo "Partner release interrupted at line $1, restoring routing"
  if [ "$changed" = 1 ]; then
    cat "$backup/edge.toml" > "$f"
    docker restart traefik >/dev/null
  fi
  if [ -d "$old" ] && [ "$old" != "$base/current" ] && [ "$old" != "$dest" ]; then
    ln -sfn "$old" "$base/current"
    systemctl restart supplier-portal
  elif [ ! -d "$old" ] || [ "$old" = "$base/current" ]; then
    docker stop supplier-gateway >/dev/null 2>&1 || true
    systemctl stop supplier-portal || true
  fi
  if [ -n "${prior:-}" ]; then
    docker stop supplier-gateway >/dev/null 2>&1 || true
    docker rename supplier-gateway "supplier-failed-$(date +%s)" || true
    docker rename "$prior" supplier-gateway
    docker start supplier-gateway >/dev/null
  fi
  exit "$code"
}
trap 'rollback "$LINENO"' ERR
echo "Preparing the independent service"
umask 077
node --env-file="$envfile" - "$origin" > "$base/private/runtime.env.next" <<'JS'
const url=process.env.SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY
if(!url?.startsWith("https://") || !key || /[\r\n]/.test(key+url))process.exit(1)
console.log("SUPABASE_URL="+url+"\nSUPABASE_SERVICE_ROLE_KEY="+key+"\nPARTNER_PUBLIC_ORIGIN="+process.argv[2])
JS
mv "$base/private/runtime.env.next" "$base/private/runtime.env"
umask 022
ln -sfn "$dest" "$base/current"
cat >/etc/systemd/system/supplier-portal.service <<UNIT
[Unit]
Description=Supplier workspace API
After=network-online.target
Wants=network-online.target
[Service]
DynamicUser=yes
Group=www-data
RuntimeDirectory=supplier-portal
RuntimeDirectoryPreserve=yes
RuntimeDirectoryMode=0750
UMask=0007
WorkingDirectory=$base/current
EnvironmentFile=$base/private/runtime.env
Environment=PARTNER_SOCKET=/run/supplier-portal/portal.sock
ExecStart=$(command -v node) server/partner-server.mjs
Restart=on-failure
RestartSec=3
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
ProtectKernelTunables=yes
ProtectControlGroups=yes
LimitCORE=0
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable supplier-portal >/dev/null
systemctl restart supplier-portal
for n in {1..20}; do
  if [ "$(curl -s --unix-socket /run/supplier-portal/portal.sock -o /dev/null -w '%{http_code}' http://localhost/api/workspace || true)" = 401 ]; then break; fi
  sleep 1
done
systemctl is-active --quiet supplier-portal
test "$(curl -s --unix-socket /run/supplier-portal/portal.sock -o /dev/null -w '%{http_code}' http://localhost/api/workspace)" = 401
echo "API denies anonymous access"
cat > "$base/edge.conf" <<'NGINX'
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events {}
http {
  include /etc/nginx/mime.types;
  access_log off;
  client_body_temp_path /tmp/client;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server {
    listen 8080;
    server_tokens off;
    root /portal/current/site;
    client_max_body_size 16m;
    add_header Referrer-Policy no-referrer always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Robots-Tag "noindex, nofollow, noarchive" always;
    add_header Cache-Control "no-store" always;
    add_header Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" always;
    location ^~ /.well-known/acme-challenge/ { root /acme; try_files $uri =404; }
    location = / { try_files /index.html =404; }
    location ^~ /assets/ { try_files $uri =404; }
    location ^~ /api/ {
      proxy_pass http://unix:/run/supplier-portal/portal.sock:;
      proxy_set_header X-Real-IP $http_x_real_ip;
      proxy_set_header Host $host;
      proxy_read_timeout 120s;
    }
    location / { return 404; }
  }
}
NGINX
# The gateway sees only the current site, public ACME challenges and the socket.
if docker inspect supplier-gateway >/dev/null 2>&1; then
  test "$(docker inspect supplier-gateway --format '{{index .Config.Labels "supplier.managed"}}')" = yes
  prior="supplier-prior-$(date +%s)"
  docker stop supplier-gateway >/dev/null
  docker rename supplier-gateway "$prior"
fi
docker run -d --name supplier-gateway --restart unless-stopped --network hostedapps_default \
  --label supplier.managed=yes --label traefik.enable=false --read-only --tmpfs /tmp:rw,noexec,nosuid \
  --cap-drop ALL --security-opt=no-new-privileges --user "101:$(getent group www-data|cut -d: -f3)" \
  -v "$dest/site:/portal/current/site:ro" -v "$base/acme:/acme:ro" \
  -v "$base/edge.conf:/etc/nginx/nginx.conf:ro" -v /run/supplier-portal:/run/supplier-portal:ro \
  --entrypoint nginx nginx:1.27-alpine -g 'daemon off;' >/dev/null
sleep 2
test "$(docker inspect supplier-gateway --format '{{.State.Running}}')" = true
echo "Private gateway ready"
# Keep the built-in ACME handler for every domain. Only the literal IPv4 address
# is delegated to the separate certificate client.
cfg=$tls/supplier-routes
install -d -m 700 "$cfg" "$tls/supplier-keys"
docker inspect traefik --format '{{json .NetworkSettings.Networks}}' | grep -q hostedapps_default
cat > "$cfg/check.toml.next" <<CFG
[http.routers.supplier-challenge]
  entryPoints = ["web"]
  rule = "Host(\`$ip\`) && PathPrefix(\`/.well-known/acme-challenge/\`)"
  priority = 100500
  service = "supplier"
[http.routers.existing-challenges]
  entryPoints = ["web"]
  rule = "!Host(\`$ip\`) && PathPrefix(\`/.well-known/acme-challenge/\`)"
  priority = 100490
  service = "acme-http@internal"
[http.services.supplier.loadBalancer]
  [[http.services.supplier.loadBalancer.servers]]
    url = "http://supplier-gateway:8080"
CFG
mv "$cfg/check.toml.next" "$cfg/check.toml"
if ! grep -q 'supplier-routes' "$f"; then
  python3 - "$f" "$backup/next.toml" <<'PY'
from pathlib import Path
import sys, re
s=Path(sys.argv[1]).read_text()
assert not re.search(r'(?i)providers\.file|allowACMEByPass',s)
s,n=re.subn(r'(?im)^(\s*\[entrypoints\.web\]\s*)$',r'\1\n    allowACMEByPass = true',s)
assert n==1
s+='\n[providers.file]\n  directory = "/letsencrypt/supplier-routes"\n  watch = true\n'
Path(sys.argv[2]).write_text(s)
PY
  echo "Validating updated edge settings"
  image=$(docker inspect traefik --format '{{.Image}}')
  install -d "$backup/test/supplier-routes"
  docker run -d --rm --name supplier-config-check --network none -v "$backup/test:/letsencrypt" --tmpfs /tmp \
    -v "$backup/next.toml:/etc/traefik/traefik.toml:ro" "$image" >/dev/null
  sleep 3
  test "$(docker inspect supplier-config-check --format '{{.State.Running}}')" = true
  docker stop supplier-config-check >/dev/null
  changed=1
  cat "$backup/next.toml" > "$f"
  docker restart traefik >/dev/null
fi
probe="p-$(openssl rand -hex 12)"
echo "$probe" > "$base/acme/.well-known/acme-challenge/$probe"
for n in {1..24}; do
  if [ "$(curl -s -H "Host: $ip" "http://127.0.0.1/.well-known/acme-challenge/$probe" || true)" = "$probe" ]; then break; fi
  sleep 1
done
test "$(curl -s -H "Host: $ip" "http://127.0.0.1/.well-known/acme-challenge/$probe")" = "$probe"
unlink "$base/acme/.well-known/acme-challenge/$probe"
test "$(main_status)" = "$before"
echo "Existing domain and IP challenge verified"
cat > "$base/private/cert" <<'CERT'
#!/usr/bin/env bash
set -euo pipefail
base=/srv/supplier-portal
ip=$(sed -n 's|^PARTNER_PUBLIC_ORIGIN=https://||p' "$base/private/runtime.env")
tls=$(docker inspect traefik --format='{{range .Mounts}}{{if eq .Destination "/letsencrypt"}}{{.Source}}{{end}}{{end}}')
test -d "$tls/supplier-routes"
dir=$base/private/certificates
install -d -m 700 "$dir"
image=certbot/certbot@sha256:4f127fb6dd85678252f90895a50ff724508d0623f159c8c846fb4203a012b430
cert=$dir/live/supplier-ip
if ! openssl x509 -in "$cert/fullchain.pem" -noout -checkend 172800 >/dev/null 2>&1; then
  docker run --rm -v "$dir:/etc/letsencrypt" -v "$base/acme:/challenge" "$image" certonly \
    --non-interactive --agree-tos --register-unsafely-without-email --cert-name supplier-ip \
    --preferred-profile shortlived --webroot --webroot-path /challenge --ip-address "$ip" --force-renewal
fi
openssl x509 -in "$cert/fullchain.pem" -noout -checkip "$ip" | grep -q 'does match'
serial=$(openssl x509 -in "$cert/fullchain.pem" -noout -serial | cut -d= -f2)
test -n "$serial"
if ! grep -q "$serial" "$tls/supplier-routes/ip-cert.toml" 2>/dev/null; then
  install -m 600 "$cert/fullchain.pem" "$tls/supplier-keys/$serial.crt"
  install -m 600 "$cert/privkey.pem" "$tls/supplier-keys/$serial.key"
  cat > "$tls/supplier-routes/ip-cert.toml.next" <<TLS
[tls.stores.default.defaultCertificate]
  certFile = "/letsencrypt/supplier-keys/$serial.crt"
  keyFile = "/letsencrypt/supplier-keys/$serial.key"
TLS
  mv "$tls/supplier-routes/ip-cert.toml.next" "$tls/supplier-routes/ip-cert.toml"
fi
CERT
chmod 700 "$base/private/cert"
if ! "$base/private/cert" >"$base/private/cert.log" 2>&1; then
  tail -14 "$base/private/cert.log" | sed -E 's/([0-9]+\.){3}[0-9]+/HOST/g'
  false
fi
echo "IP certificate ready"
cat > "$cfg/site.toml.next" <<CFG
[http.routers.supplier-ip]
  entryPoints = ["websecure"]
  rule = "Host(\`$ip\`)"
  priority = 10000
  service = "supplier"
  [http.routers.supplier-ip.tls]
[http.routers.supplier-redirect]
  entryPoints = ["web"]
  rule = "Host(\`$ip\`)"
  priority = 10000
  service = "supplier"
  middlewares = ["supplier-https"]
[http.middlewares.supplier-https.redirectScheme]
  scheme = "https"
  permanent = true
CFG
mv "$cfg/site.toml.next" "$cfg/site.toml"
for n in {1..30}; do
  if curl -fs --connect-to "$ip:443:127.0.0.1:443" "$origin/" | grep -q '供应商工作台'; then break; fi
  sleep 1
done
curl -fsS --connect-to "$ip:443:127.0.0.1:443" "$origin/" | grep -q '供应商工作台'
test "$(curl -s --connect-to "$ip:443:127.0.0.1:443" -o /dev/null -w '%{http_code}' "$origin/api/workspace")" = 401
test "$(main_status)" = "$before"
cat > /etc/systemd/system/supplier-cert.service <<UNIT
[Unit]
Description=Update supplier IP certificate
After=docker.service
[Service]
Type=oneshot
ExecStart=$base/private/cert
ExecStartPost=/usr/bin/curl --retry 3 --retry-delay 4 --retry-all-errors -fsS --connect-to $ip:443:127.0.0.1:443 $origin/ -o /dev/null
UNIT
cat > /etc/systemd/system/supplier-cert.timer <<UNIT
[Unit]
Description=Check supplier IP certificate every six hours
[Timer]
OnBootSec=10min
OnUnitActiveSec=6h
RandomizedDelaySec=15min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now supplier-cert.timer
systemctl is-active --quiet supplier-cert.timer
if grep -q '^PARTNER_PUBLIC_ORIGIN=' "$envfile"; then
  sed -i "s|^PARTNER_PUBLIC_ORIGIN=.*|PARTNER_PUBLIC_ORIGIN=$origin|" "$envfile"
else
  printf '\nPARTNER_PUBLIC_ORIGIN=%s\n' "$origin" >>"$envfile"
fi
echo "Supplier site verified. Admin environment ready for main release."
