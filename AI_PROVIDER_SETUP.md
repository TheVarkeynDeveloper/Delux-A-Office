# DELUX AI ve DELUX VIP AI — Yerel ücretsiz motor

İki AI paneli artık OpenRouter veya başka bir bulut API'sine bağlanmaz. Model, kullanıcının kendi tarayıcısında WebGPU üzerinden çalışır.

## Nasıl çalışır?

- Kütüphane: `@mlc-ai/web-llm` (WebLLM).
- Model: `Qwen2.5-0.5B-Instruct-q4f16_1-MLC`.
- İlk mesaj gönderildiğinde model dosyaları indirilip tarayıcıda hazırlanır.
- WebLLM model verilerini tarayıcı önbelleğinde tutar; sonraki ziyaretlerde yeniden indirme gerekmeyebilir.
- Sohbet isteği üçüncü taraf AI API'sine veya Delux API sunucusuna gönderilmez. İşlem ziyaretçinin cihazında yapılır.
- Herhangi bir API anahtarı, OpenRouter hesabı, Render gizli değişkeni veya ücretli yedek gerekmez.

## Gereksinimler ve sınırlar

- Site HTTPS üzerinde açılmalıdır.
- Tarayıcı WebGPU ve uyumlu bir GPU adaptörü sunmalıdır. Güncel Chrome veya Edge önerilir.
- İlk model indirmesi internet bağlantısı ve cihazda yeterli depolama/GPU belleği gerektirir.
- WebGPU bulunamazsa panel açık bir uyumluluk mesajı gösterir; bulut sağlayıcıya otomatik geçiş yapılmaz.
- Delux AI ve Delux VIP AI aynı yerel model ağırlıklarını kullanır. VIP modu daha ayrıntılı analiz yönergesi ve daha yüksek yanıt sınırı uygular; ayrı veya daha büyük bir model değildir.
- Küçük yerel model, büyük bulut modellerinden daha zayıf olabilir. Yanıtlar test edilmelidir; doğruluk garantisi yoktur.
- Canlı web araması ve kod çalıştırma bu sürümde yoktur.
- Sohbetler bu bileşende kalıcı olarak kaydedilmez. Tarayıcı sayfası yenilenince mevcut sohbet geçmişi sıfırlanır.

## Dağıtım

Ön yüz bağımlılığı `package.json` içindeki `@mlc-ai/web-llm` paketidir. GitHub'daki `hfm-foundation` dalına yapılan değişiklikler Render statik site dağıtımını otomatik başlatır. API servisine AI ortam değişkeni eklenmesi gerekmez.

## Güvenlik

Asistan zararlı yazılım, kimlik bilgisi hırsızlığı, izinsiz erişim, saldırı veya güvenlik önlemlerini aşmaya yönelik istekleri reddetmelidir. Kullanıcılar parola, API anahtarı veya başka gizli bilgileri sohbete yazmamalıdır.
