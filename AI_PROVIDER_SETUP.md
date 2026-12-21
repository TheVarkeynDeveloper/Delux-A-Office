# DELUX AI ve DELUX VIP AI — Ücretsiz Workers AI

Delux AI, Delux VIP AI ve AI Departmanı aynı sunucu tarafı Cloudflare Workers AI motorunu kullanır. Tarayıcıya model indirilmez; kullanıcının ekran kartı veya WebGPU desteği gerekmez.

## Gerçek çalışma akışı

1. Kullanıcı Delux hesabıyla oturum açar.
2. Ön yüz, deluxhacktools-api FastAPI servisine oturum çereziyle istek gönderir.
3. API, oturum çerezini mevcut delux-game-ai Worker'ına iletir.
4. Worker oturumu /api/v1/auth/me üzerinden doğrular ve env.AI bağlamasıyla @cf/zai-org/glm-4.7-flash modelini çağırır.
5. AI sohbetinde Yönetici AI, Uzman AI ve Kalite AI rolleri üç ayrı model çağrısıyla sırayla çalışır. AI Departmanı görevleri de aynı üç aşamalı akışı kullanır.

Bu üç bot ayrı eğitilmiş modeller değildir; aynı gerçek Workers AI modelini farklı uzman talimatlarıyla çağıran üç ayrı görev aşamasıdır. Kullanıcı arayüzü her aşamanın başladığını ve tamamlandığını sunucudan gelen SSE olaylarıyla gösterir. Model sağlayıcısı bu dağıtımda tek tek token akışı sunmadığından yanıt metni aşamalar tamamlandıktan sonra görünür; aktif bot ve aşama durumları ise canlı güncellenir.

## Sunucu yapılandırması

Bu akış için DELUX_AI_API_KEY veya OpenRouter hesabı gerekmez. Cloudflare Worker zaten bağlı AI kaynağını kullanır. Render API servisinde mevcut Delux oturum/veritabanı yapılandırması korunmalıdır. Worker, kullanıcının oturumunu doğrulamadan model çağrısı yapmaz.

Worker sağlık yanıtı model adını ve bu kodda bildirilen günlük ücretsiz neuron tahsisini döndürür. Ücretsiz kullanım günlük tahsis, hız sınırları ve Cloudflare hesap/ürün koşullarına bağlıdır; sınırsız veya kesintisiz hizmet garantisi değildir.

## Kullanım ve gizlilik

- Delux hesabında açık oturum ve internet bağlantısı gerekir.
- Sohbet geçmişi bu asistan uç noktası tarafından veritabanına kaydedilmez.
- Yanıt üretmek için mesaj içeriği Delux API üzerinden Cloudflare Workers AI servisine iletilir.
- Parola, oturum çerezi, API anahtarı veya başka gizli bilgi sohbet alanına yazılmamalıdır.
- Kullanıcı kodu çalıştırılmaz. Kod incelemesinde çalıştırılmadığı açıkça belirtilir.
- Zararlı yazılım, kimlik bilgisi hırsızlığı, izinsiz erişim, saldırı, güvenlik önlemlerini aşma veya zarar verme istekleri engellenir.
- Canlı web araması bu sürümde yoktur. VIP profili daha ayrıntılı görev ve çıktı yönergesi kullanır; ayrı bir model veya sınırsız hizmet değildir.

## Uç noktalar

- GET /api/v1/assistant/status: Workers AI sağlık ve model bilgisi.
- POST /api/v1/assistant/chat: standart/VIP sohbeti; üç gerçek model aşamasını SSE ile bildirir.
- GET /api/v1/assistant/department-status: AI Departmanı model sağlık durumu.
- POST /api/v1/assistant/department-task/stream: üç uzman aşamasını canlı durum olaylarıyla çalıştırır.
- POST /api/v1/assistant/department-task: eski istemciler için JSON yanıtlı uyumluluk uç noktası.

## Dağıtım

Ön yüz ve API hfm-foundation dalından Render'a otomatik dağıtılır. delux-game-ai Worker'ı Cloudflare'da barındırılır. Worker değişikliklerinde AI binding, compatibility_date ve observability ayarları korunmalıdır.