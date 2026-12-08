# Delux VPN — ücretsiz WireGuard düğümü

Bu klasör Delux'un kendi WireGuard sunucusu için yönetim servisini ve Ubuntu kurulum betiğini içerir.

## Gerçekçi ücretsiz çalışma modeli

Delux'un web arayüzü ve API'si Render'da kalır. VPN tüneli ise UDP 51820 kabul edebilen ayrı bir Linux sunucusunda çalışır. Render web servisleri yalnızca web trafiğini HTTP portuna yönlendirir; WireGuard'ın UDP tünelini barındıramaz.

Ücretsiz bir seçenek olarak, uygun kapasite bulunduğunda bir bulut sağlayıcısının Always Free sanal makinesi değerlendirilebilir. Bu hizmetin kullanılabilirliği, bölge kapasitesi, hesap doğrulaması ve ücretsiz kota sınırları garanti değildir. Oracle Always Free kaynaklarında aylık 10 TB dışa veri aktarımı ve belirli VM kaynakları bulunur; kullanılmayan bazı VM'ler sağlayıcı tarafından geri alınabilir. Ücretli plana geçiş yapmadan ve ücret oluşabilecek kaynakları seçmeden ilerlenmelidir.

## Kurulum özeti

1. Bir yetişkin hesap sahibi, bulut sağlayıcısının şartlarına uygun şekilde ücretsiz VM hesabını ve Ubuntu VM'yi hazırlar. Hesap açılışı telefon/ödeme doğrulaması isteyebilir; yaş veya kimlik doğrulaması atlatılmamalıdır.
2. VM için genel IPv4 adresi atanır. Bulut güvenlik duvarında yalnızca gerekli girişler açılır: UDP 51820 (WireGuard), TCP 80 ve 443 (HTTPS sertifikası ve yönetim API'si), SSH ise yalnızca yönetici IP adresinden.
3. Bu depoyu VM'ye alıp kurulum betiğini çalıştır:

```bash
git clone -b hfm-foundation https://github.com/TheVarkeynDeveloper/Delux-A-Office.git
cd Delux-A-Office
sudo VPN_MANAGER_DOMAIN=vpn-manager.senin-ucretsiz-alan-adin.example ./vpn-manager/install-ubuntu.sh
```

4. Ücretsiz bir DNS adı sağlayıcısında alan adı oluştur ve A kaydını VM'nin genel IPv4 adresine yönlendir. Sunucuda Caddy kurulu olmalı. `vpn-manager/Caddyfile.example` örneğini kendi alan adına göre düzenleyip `/etc/caddy/Caddyfile` içine yerleştir, ardından:

```bash
sudo systemctl reload caddy
sudo systemctl status delux-vpn-manager
sudo systemctl status wg-quick@wg0
```

Caddy, alan adı ve TCP 80/443 erişimi doğruysa HTTPS sertifikasını otomatik alır. Yönetim API'si yalnızca `127.0.0.1:8765` üzerinde dinler; bu portu internete açma.

5. Render Dashboard'da `deluxhacktools-api` servisine şu iki ortam değişkenini ekle:
   - `DELUX_VPN_MANAGER_URL` = `https://vpn-manager.senin-ucretsiz-alan-adin.example`
   - `DELUX_VPN_MANAGER_TOKEN` = kurulum betiğinin bir kez ekrana yazdığı gizli yönetim anahtarı

   Anahtarı siteye, GitHub deposuna veya herkese açık bir sohbete koyma. Sadece Render'ın gizli environment variable alanına ekle. Değişkenleri kaydettikten sonra backend yeniden dağıtılır.

6. VPN panelinde bir cihaz profili oluştur. Her cihaz için ayrı yapılandırma indirilir. Kullanıcı, WireGuard'ın resmî uygulamasında bu dosyayı içe aktarır ve tüneli oradan etkinleştirir.

## Bağlanma nasıl çalışır?

Tarayıcı, işletim sisteminin VPN tünelini doğrudan açamaz. Delux'taki **BAĞLAN** düğmesi cihaza özel WireGuard profili indirir ve içe aktarma adımını gösterir. Kullanıcı tüneli WireGuard uygulamasında etkinleştirir. Sunucu gerçek WireGuard el sıkışmasını gördüğünde panelde cihazı çevrimiçi gösterir; bağlantı kesildiğinde durum güncellenir.

## Güvenlik

- Yönetim API'si HTTPS reverse proxy arkasında ve localhost'a bağlı çalışır.
- Render backend ile yönetim servisi arasında uzun, gizli Bearer anahtarı kullanılır.
- Her cihaz ayrı anahtar çifti ve profil alır; erişim iptal edilince peer kaldırılır.
- İndirilen `.conf` dosyası özel anahtar içerir. Kimseyle paylaşma; kaybolursa panelden o cihazı iptal et.
- Sunucu profil dosyaları ve veritabanı yalnızca root tarafından okunabilir şekilde saklanır.

## Sınırlar

Bu kurulum tek bir ücretsiz sunucu konumu kullanır; çok bölgeli ağ, yüksek hız veya kesintisiz 7/24 çalışma garantisi vermez. Ücretsiz VM kapasitesi tükenmiş olabilir, performans ve veri aktarımı kota sınırlarına tabidir. Birden çok kullanıcının VPN trafiği aynı sunucunun bant genişliğini paylaşır. Sunucu kurulup HTTPS alan adı ve Render gizli değişkenleri yapılandırılmadan gerçek bağlantı etkinleşmez.
