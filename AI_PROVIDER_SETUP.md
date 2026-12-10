# DELUX AI ve DELUX VIP AI — Sunucu tabanlı çalışma

Delux AI, kullanıcının cihazında model çalıştırmaz. Modern tarayıcılarda GPU/WebGPU gerektirmeden, Delux API üzerinden yanıt üretir.

## Çalışma şekli

- Ön yüz, deluxhacktools-api sunucusunun /api/v1/assistant uç noktasını kullanır.
- Kullanıcının mevcut Delux oturumu korunur; istekler kimlik doğrulama çereziyle gönderilir.
- Sohbet mesajları yanıt oluşturmak için Delux API ve yapılandırılmış AI sağlayıcısına iletilir.
- Sohbet geçmişi AI asistanı tarafından veritabanına kaydedilmez.
- Tarayıcıda model indirilmez; WebGPU, ekran kartı veya özel sürücü gerekmez.
- İnternet bağlantısı ve Delux hesabında açık oturum gerekir.

## Sunucu yapılandırması

Render'daki deluxhacktools-api servisine şu gizli değişken eklenmelidir:

- DELUX_AI_API_KEY: OpenRouter anahtarı. Bu değer yalnızca API servisinin sunucu ortamında tutulur; hiçbir zaman ön yüze gönderilmez.

Asistan varsayılan olarak :free ile biten ücretsiz model kimliklerini kullanır:

- Standart: recursive/flint-v1.1:free
- VIP: nvidia/nemotron-3-ultra-550b-a55b:free

İsteğe bağlı model değişkenleri: DELUX_AI_MODEL ve DELUX_VIP_AI_MODEL. Ücretli modele geçiş kod tarafından engellenir. Ücretsiz modellerin kullanılabilirliği, sağlayıcı kotası ve hız sınırları zamanla değişebilir; kesintisiz hizmet garantisi yoktur.

Önemli: Kullanıcının mesajları harici AI sağlayıcısına gönderilir. Parola, oturum çerezi, API anahtarı veya kişisel gizli bilgi gönderilmemelidir. Sunucu anahtarı GitHub'a veya tarayıcı koduna yazılmamalıdır.

## Sınırlar

- AI sağlayıcısı ücretsiz kota veya hız sınırına ulaşırsa istek geçici olarak başarısız olabilir.
- Canlı web araması ve kullanıcı kodunu çalıştırma bu sürümde yoktur.
- VIP profili daha kapsamlı yanıt yönergesi ve daha yüksek çıktı sınırı kullanır; ayrı bir model olduğu anlamına gelmez.
- Kodlar çalıştırılmış gibi sunulmaz. Cevaplar doğrulanmalıdır.

## Dağıtım

Ön yüz hfm-foundation dalında Render statik site servisine, API ise aynı dalın backend/ kodundan Render web servisine dağıtılır. AI sağlayıcı anahtarı yalnızca deluxhacktools-api servisinin ortam değişkenlerinde yapılandırılır.
