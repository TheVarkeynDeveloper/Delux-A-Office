# DELUX AI — Ücretsiz sağlayıcı yapılandırması

Asistan, FastAPI arka ucundan OpenAI uyumlu sohbet API'si kullanır. API anahtarları yalnızca Render sunucu ortam değişkenlerinde tutulur; tarayıcıya veya Git deposuna konmaz.

## Sıfır ücret ilkesi

- Asistan yalnızca `IS_FREE=true` olarak açıkça işaretlenmiş sağlayıcıları kullanır.
- İşaretlenmemiş sağlayıcılar, ücretli modeller ve ücretli yedekler otomatik olarak devreye girmez.
- Bu işaret bir fiyat doğrulayıcısı değildir. Sağlayıcının/modelin ücretsiz katmanında olduğunun hesap sahibi tarafından doğrulanması gerekir.
- Her başarılı kullanıcı mesajı tek bir model çağrısıyla üç inceleme rolünü (analiz, güvenlik/kalite, yanıt sentezi) yürütür. Bir sağlayıcı hatası olursa ücretsiz olarak işaretlenmiş diğer sağlayıcılar denenebilir; bu başarısız denemeler de sağlayıcı kotasına sayılabilir.
- Ücretsiz kotalar sınırlıdır; sistem kota yenileyemez veya sınırsız kullanım vaat edemez.

## Sağlayıcı yuvaları

Birincil yuva mevcut Game Arena API ayarlarını kullanır:

- `GAME_AI_API_KEY`
- `GAME_AI_BASE_URL`
- `GAME_AI_MODEL`
- `DELUX_AI_PRIMARY_IS_FREE=true`

Ek yuvalar 2–5 için her birinde şu dört değer gerekir:

- `DELUX_AI_PROVIDER_2_API_KEY`
- `DELUX_AI_PROVIDER_2_BASE_URL`
- `DELUX_AI_PROVIDER_2_MODEL`
- `DELUX_AI_PROVIDER_2_IS_FREE=true`

2 yerine 3, 4 ve 5 kullanarak aynı yapıyı tekrarla. Her anahtar, kendi sağlayıcısının HTTPS adresi ve ücretsiz model kimliğiyle eşleşmelidir. Aynı anahtarı farklı sağlayıcı gibi göstermeyin.

Değerleri Render **deluxhacktools-api** servisinin Environment bölümüne gir. API anahtarlarını sohbete, GitHub'a, web koduna veya ekran görüntülerine koyma. Bu değişkenler eklenmeden sunucu tarafında AI çalışmaz.

## Kota ve hata davranışı

- Sistem yalnızca açıkça ücretsiz olarak işaretlenmiş sağlayıcılar arasında döner.
- Kota/ödeme sınırı yanıtları (402/429) ilgili yuvayı 12 saat beklemeye alır; kimlik/model hataları 24 saat, geçici bağlantı hataları 45 saniye bekletilir.
- Tüm ücretsiz yuvalar kullanılamıyorsa kullanıcıya geçici erişilememe hatası döner. Ücretli sağlayıcıya geçiş yapılmaz.
- Sağlayıcıların ücretsiz kotası ve yenilenme zamanı kendi politikalarına bağlıdır.

## Barındırma

Render API servisi mevcut Free planındadır; boşta 15 dakika sonra uykuya geçebilir ve sonraki istekte uyanır. Sürekli açık kalma garantisi yoktur. Ücretli plana yükseltme yapılmamıştır.

## Güvenlik ve sınırlar

Kullanıcı kodu çalıştırılmaz ve bu özellik tarafından kalıcı olarak saklanmaz. Üç inceleme rolü aynı seçili model içinde simüle edilir; bunlar ayrı, bağımsız eğitilmiş yapay zekâlar değildir. Zararlı veya izinsiz işlemleri kolaylaştıran istekler reddedilir.
