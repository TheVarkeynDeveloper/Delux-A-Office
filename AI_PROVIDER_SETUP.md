# DELUX AI Departmanı — Çoklu sağlayıcı yapısı

Delux AI Departmanı, tek bir sağlayıcıya bağımlı kalmamak için sunucu tarafında çoklu sağlayıcı yönlendirmesi kullanır.

## Çalışma sırası

1. Kullanıcı Delux hesabıyla oturum açar.
2. Delux FastAPI servisi oturum çerezini doğrular.
3. Görev önce mevcut Cloudflare Workers AI geçidine gönderilir.
4. Ana geçit geçici olarak yanıt vermezse OpenRouter'ın yalnızca ücretsiz modeli olan `openrouter/free` denenir. Groq ve Gemini anahtarları tek başına ücretli kullanım başlatmaz; faturalı kullanım ayrıca açık sunucu ayarı gerektirir.
5. Yönetici AI görevi planlar, uzman AI çözüm üretir, Kalite AI sonucu gözden geçirir. Bu üç aşama gerçek model çağrısıdır; üç ayrı eğitilmiş model oldukları iddia edilmez.
6. Canlı SSE olayları her aşamanın adını, durumunu, gerçek sağlayıcısını ve modelini arayüze iletir.

## İsteğe bağlı sağlayıcılar

| Sağlayıcı | Sunucu anahtarı | Varsayılan model |
| --- | --- | --- |
| Cloudflare Workers AI | Mevcut Worker yapılandırması | `@cf/zai-org/glm-4.7-flash` |
| Groq (isteğe bağlı, faturalı olabilir) | `GROQ_API_KEY` + `GROQ_ALLOW_BILLABLE=true` | `openai/gpt-oss-20b` |
| Google Gemini (proje kotasına bağlı) | `GEMINI_API_KEY` + `GEMINI_ALLOW_BILLABLE=true` | `gemini-3.5-flash-lite` |
| OpenRouter Free Router | `OPENROUTER_API_KEY` | `openrouter/free` (model slug'ı sabit) |

Bu proje varsayılan olarak ücretli sağlayıcıya geçmez. OpenRouter için yalnızca `openrouter/free` modeli sabitlenmiştir; bu ücretsiz model yönlendiricisinin fiyatı sıfırdır, fakat kullanım kotası ve erişilebilirliği garanti edilmez. Groq ve Gemini anahtarları tek başına yeterli değildir; bu sağlayıcıları açmak için ayrıca `GROQ_ALLOW_BILLABLE=true` veya `GEMINI_ALLOW_BILLABLE=true` gerekir. Bu bayraklar faturalı kullanım ihtimali olan sağlayıcılara açık izin anlamına gelir. Anahtar eklenirse Render servisinin Environment bölümünde sunucu taraflı secret olarak saklanmalıdır. API anahtarlarını GitHub'a, ön yüz koduna, sohbet alanına veya herkese açık loglara ekleme.

Model adı gerektiğinde aşağıdaki sunucu ortam değişkenleriyle değiştirilebilir: `GROQ_MODEL`, `GEMINI_MODEL`, `OPENROUTER_MODEL`. Anahtar yoksa o sağlayıcıya istek gönderilmez. Hatalı kimlik doğrulama, kota aşımı veya sağlayıcı kesintisi otomatik olarak başarı sayılmaz; diğer yapılandırılmış sağlayıcılar denenir ve hiçbiri çalışmazsa görev başarısız olarak raporlanır.

## Ücretsiz kullanım sınırları

Varsayılan akış ücretli geçiş yapmaz. OpenRouter'ın ücretsiz yönlendiricisi $0 model fiyatlıdır ancak kota/erişilebilirlik sınırları vardır. Gemini'nin ücretsiz katmanı hesap ve model uygunluğuna göre değişebilir. Groq GPT-OSS 20B fiyatlandırmalı bir API modelidir; ancak ayrıca açık izin verilirse kullanılabilir. Hiçbir ücretsiz katman kesintisiz veya sınırsız kullanım garantisi vermez.

## 422 ve görev boyutu

AI Departmanı görev alanı en fazla 18.000 karakter kabul eder. Sayaç sınırın aşılmasını ön yüzde gösterir; sunucu aynı sınırı ayrıca doğrular. API doğrulama hataları artık alan adı ve açıklamasıyla gösterilir. Geçersiz görev girdisi, model sağlayıcısı çevrimdışıymış gibi işaretlenmez.

## Gizlilik ve güvenlik

- API anahtarları yalnızca Render ortam değişkenlerinde tutulur; tarayıcıya gönderilmez.
- Kullanıcı oturumu doğrulanmadan model çağrısı yapılmaz.
- Görev sohbet geçmişi bu iş akışında veritabanına kaydedilmez.
- Kullanıcı kodu çalıştırılmaz. Çalıştırılmamış testler başarılı diye sunulmaz.
- Sistem zararlı yazılım, kimlik bilgisi hırsızlığı, izinsiz erişim, hizmet engelleme saldırıları, güvenlik önlemlerini aşma veya zarar verme isteklerinde yardımcı olmaz.
- Harici işlem, deploy veya test yapıldığına dair iddia ancak gerçek araç sonucu varsa gösterilir.

## API uç noktaları

- `GET /api/v1/assistant/department-status`: gerçek model yanıtını test eder ve sağlayıcı yapılandırma durumlarını döndürür.
- `POST /api/v1/assistant/department-task/stream`: üç aşamalı canlı görev akışı.
- `POST /api/v1/assistant/department-task`: JSON yanıtlı uyumluluk uç noktası.
- `POST /api/v1/assistant/chat`: mevcut standart/VIP sohbeti.

## Dağıtım notu

Render API ve statik site `hfm-foundation` dalını izler ve otomatik dağıtım açıktır. Bu değişiklikler API ve ön yüzü günceller; mevcut hesap veritabanı veya diğer modül ayarlarını değiştirmez.
