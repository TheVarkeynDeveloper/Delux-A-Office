#!/usr/bin/env bash
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Bu kurulum Ubuntu Linux sunucusunda root yetkisi ister." >&2
  exit 1
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
VPN_INTERFACE="${VPN_INTERFACE:-wg0}"
VPN_PUBLIC_IF="${VPN_PUBLIC_IF:-$(ip -4 route get 1.1.1.1 | awk '{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1); exit}}')}"
VPN_REGION_NAME="${VPN_REGION_NAME:-Ücretsiz Ana Sunucu}"
VPN_REGION_COUNTRY="${VPN_REGION_COUNTRY:-}"
VPN_MANAGER_DOMAIN="${VPN_MANAGER_DOMAIN:-}"

if [[ -z "$VPN_PUBLIC_IF" ]]; then
  echo "Sunucunun dış ağ arayüzü bulunamadı. VPN_PUBLIC_IF değerini belirle." >&2
  exit 1
fi

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y wireguard iptables iproute2 python3 python3-venv python3-pip curl openssl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

VPN_PUBLIC_IP="${VPN_PUBLIC_IP:-$(curl -4 -fsS --max-time 8 https://api.ipify.org)}"
VPN_ENDPOINT="${VPN_ENDPOINT:-${VPN_PUBLIC_IP}:51820}"
MANAGER_TOKEN="${DELUX_VPN_MANAGER_TOKEN:-$(openssl rand -hex 32)}"

install -d -m 700 /etc/wireguard /etc/delux-vpn /var/lib/delux-vpn /opt/delux-vpn-manager
umask 077

if [[ ! -s /etc/wireguard/server-private.key ]]; then
  wg genkey > /etc/wireguard/server-private.key
fi
wg pubkey < /etc/wireguard/server-private.key > /etc/wireguard/server-public.key
chmod 600 /etc/wireguard/server-private.key /etc/wireguard/server-public.key

SERVER_PRIVATE_KEY="$(cat /etc/wireguard/server-private.key)"
cat > "/etc/wireguard/${VPN_INTERFACE}.conf" <<EOF
[Interface]
Address = 10.73.0.1/24, fd73:1::1/64
ListenPort = 51820
PrivateKey = ${SERVER_PRIVATE_KEY}
PostUp = iptables -A FORWARD -i %i -j ACCEPT; iptables -A FORWARD -o %i -j ACCEPT; iptables -t nat -A POSTROUTING -s 10.73.0.0/24 -o ${VPN_PUBLIC_IF} -j MASQUERADE; ip6tables -A FORWARD -i %i -j ACCEPT; ip6tables -A FORWARD -o %i -j ACCEPT; ip6tables -t nat -A POSTROUTING -s fd73:1::/64 -o ${VPN_PUBLIC_IF} -j MASQUERADE
PostDown = iptables -D FORWARD -i %i -j ACCEPT; iptables -D FORWARD -o %i -j ACCEPT; iptables -t nat -D POSTROUTING -s 10.73.0.0/24 -o ${VPN_PUBLIC_IF} -j MASQUERADE; ip6tables -D FORWARD -i %i -j ACCEPT; ip6tables -D FORWARD -o %i -j ACCEPT; ip6tables -t nat -D POSTROUTING -s fd73:1::/64 -o ${VPN_PUBLIC_IF} -j MASQUERADE
SaveConfig = false

# DELUX_PEERS_BEGIN
# DELUX_PEERS_END
EOF
chmod 600 "/etc/wireguard/${VPN_INTERFACE}.conf"

cat > /etc/sysctl.d/99-delux-vpn.conf <<'EOF'
net.ipv4.ip_forward=1
net.ipv6.conf.all.forwarding=1
EOF
sysctl --system >/dev/null

cp "$SCRIPT_DIR/main.py" /opt/delux-vpn-manager/main.py
python3 -m venv /opt/delux-vpn-manager/.venv
/opt/delux-vpn-manager/.venv/bin/pip install --upgrade pip
/opt/delux-vpn-manager/.venv/bin/pip install -r "$SCRIPT_DIR/requirements.txt"

cat > /etc/delux-vpn/manager.env <<EOF
DELUX_VPN_MANAGER_TOKEN=${MANAGER_TOKEN}
VPN_INTERFACE=${VPN_INTERFACE}
VPN_SERVER_CONFIG=/etc/wireguard/${VPN_INTERFACE}.conf
VPN_STATE_DIR=/var/lib/delux-vpn
VPN_ENDPOINT=${VPN_ENDPOINT}
VPN_PUBLIC_IP=${VPN_PUBLIC_IP}
VPN_SERVER_NAME=Delux VPN
VPN_REGION_ID=free-node
VPN_REGION_NAME=${VPN_REGION_NAME}
VPN_REGION_COUNTRY=${VPN_REGION_COUNTRY}
VPN_DNS=1.1.1.1,1.0.0.1
VPN_IPV4_NETWORK=10.73.0.0/24
VPN_IPV6_NETWORK=fd73:1::/64
VPN_MAX_PEERS=100
EOF
chmod 600 /etc/delux-vpn/manager.env

cat > /etc/systemd/system/delux-vpn-manager.service <<'EOF'
[Unit]
Description=Delux VPN control-plane manager
After=network-online.target wg-quick@wg0.service
Wants=network-online.target

[Service]
Type=simple
User=root
Group=root
WorkingDirectory=/opt/delux-vpn-manager
EnvironmentFile=/etc/delux-vpn/manager.env
ExecStart=/opt/delux-vpn-manager/.venv/bin/uvicorn main:APP --host 127.0.0.1 --port 8765
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=full
ReadWritePaths=/etc/wireguard /var/lib/delux-vpn

[Install]
WantedBy=multi-user.target
EOF

# Allow the configured interface name in the systemd dependency.
sed -i "s/wg0.service/${VPN_INTERFACE}.service/" /etc/systemd/system/delux-vpn-manager.service

systemctl daemon-reload
systemctl enable --now "wg-quick@${VPN_INTERFACE}"
systemctl enable --now delux-vpn-manager

if [[ -n "$VPN_MANAGER_DOMAIN" ]]; then
  if [[ ! "$VPN_MANAGER_DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]]; then
    echo "VPN_MANAGER_DOMAIN geçerli bir alan adı olmalı." >&2
    exit 1
  fi
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y caddy
  cat > /etc/caddy/Caddyfile <<EOF
${VPN_MANAGER_DOMAIN} {
    encode zstd gzip
    reverse_proxy 127.0.0.1:8765
}
EOF
  systemctl enable --now caddy
  systemctl reload caddy
fi

echo
echo "DELUX VPN MANAGER KURULDU"
echo "WireGuard endpoint: ${VPN_ENDPOINT} (UDP 51820)"
echo "Manager local health: http://127.0.0.1:8765/health"
echo "Manager token (gizli tut): ${MANAGER_TOKEN}"
echo
if [[ -n "$VPN_MANAGER_DOMAIN" ]]; then
  echo "Caddy için alan adı: ${VPN_MANAGER_DOMAIN}"
  echo "Caddyfile: ${VPN_MANAGER_DOMAIN} { reverse_proxy 127.0.0.1:8765 }"
  echo "Render DELUX_VPN_MANAGER_URL=https://${VPN_MANAGER_DOMAIN}"
else
  echo "HTTPS için ücretsiz DuckDNS benzeri bir alan adı ve Caddy reverse proxy yapılandır."
  echo "Ardından Render DELUX_VPN_MANAGER_URL=https://<alan-adin> olmalı."
fi
echo "Render DELUX_VPN_MANAGER_TOKEN değeri yukarıdaki gizli token ile aynı olmalı."
echo "Bulut güvenlik duvarında UDP 51820, TCP 80 ve TCP 443 izinlerini aç."
echo "Sadece Always Free kaynaklarını kullan; ücretli yükseltme yapma."
