# DELUX AI ve DELUX VIP AI — Ücretsiz model kurulumu

İki sohbet arayüzü aynı, sunucu tarafındaki OpenRouter anahtarını kullanır; fakat birbirinden farklı ücretsiz model kimlikleri çağırır. Anahtar yalnızca Render API ortam değişkenlerinde tutulur; tarayıcıya veya Git deposuna konmaz.

## Modeller

- DELUX AI: recursive/flint-v1.1:free — kod ajanları, hata ayıklama ve düzeltme önerileri için tasarlanmış model.
- DELUX VIP AI: nvidia/nemotron-3-ultra-550b-a55b:free — daha kapsamlı akıl yürütme ve kod ajanı işleri için tasarlanmış model.

Model kimliklerinin sonundaki :free zorunludur. Backend farklı bir uç noktayı veya ücretli model kimliğini kabul etmez. Ücretli yedek/fallback yoktur. Ücretsiz modellerin listesi, kullanılabilirliği ve kotası sağlayıcı tarafından değiştirilebilir.

## Render ortam değişkenleri

Render servisinde (deluxhacktools-api) Environment bölümüne ekle:

- DELUX_AI_API_KEY = OpenRouter hesabından alınan sunucu API anahtarı
- DELUX_AI_BASE_URL = https://openrouter.ai/api/v1
- DELUX_AI_MODEL = recursive/flint-v1.1:free
- DELUX_VIP_AI_MODEL = nvidia/nemotron-3-ultra-550b-a55b:free

DELUX_AI_BASE_URL varsayılan olarak doğru adrese ayarlıdır; istersen açıkça tanımlayabilirsin. API anahtarını sohbete, GitHub'a, ön yüz dosyalarına veya ekran görüntülerine koyma. Anahtarı yalnızca Render'ın gizli Environment alanına ekle. Hesap ve anahtar işlemlerini site sahibi/veli yönetmelidir.

## Ücretsiz kullanım sınırları

OpenRouter'ın güncel ücretsiz model varyantları için yayımladığı temel sınır 20 istek/dakika ve 50 istek/gündür. Bu limit API anahtarının/hesabının kullanımına bağlıdır; tüm site kullanıcıları aynı sağlayıcı kotasını paylaşır. Limit, ücretsiz kullanımda satın alma yapmadan da geçerlidir. Kotanın dolması halinde sistem isteği durdurur; ücretli modele geçmez.

Ücretsiz varyantın model fiyatı 0'dır; ancak sağlayıcı/hesap kota sınırları vardır. Güncel liste ve limitler:
- https://openrouter.ai/collections/free-models/
- https://openrouter.ai/docs/api-reference/limits

## Özellik ve doğruluk sınırları

- Standart ve VIP ekranları farklı model kimlikleri kullanır. Gerçek hız oranı sağlayıcı yoğunluğuna, istek uzunluğuna ve model durumuna göre değişir; 20 katlık hız farkı garanti veya ölçülmüş sonuç olarak sunulmaz.
- VIP modu daha geniş yanıt bütçesi ve daha ayrıntılı kod inceleme yönergesi kullanır. Hiçbir model %100 doğru sonuç garantisi vermez.
- Canlı web araması bu dağıtımda bağlı değildir. Modelden güncel web verisi çektiğini iddia etmesi istenmez.
- Kullanıcı kodu çalıştırılmaz ve bu özellik tarafından kalıcı olarak kaydedilmez. Üçüncü taraf model sağlayıcısı isteği işler; kullanıcılar şifre, API anahtarı ve özel verileri sohbete yapıştırmamalıdır.
- Üç analiz aşaması aynı seçilen modelin tek yanıtı içinde simüle edilir; bunlar bağımsız eğitilmiş üç ayrı yapay zekâ değildir.

## Hata davranışı

- Anahtar yoksa her iki ekran bağlantı durumunu "kurulum bekleniyor" olarak gösterir.
- Kota (429), kimlik (401/403), model (404) veya sağlayıcı hatası halinde ücretli yedek kullanılmaz.
- Kullanıcı başına uygulama sınırı ayrıca dakikada 3 istektir; sağlayıcının günlük kotasını aşmayı önlemeye yardımcı olur.
