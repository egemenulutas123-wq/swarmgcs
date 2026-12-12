**Türkçe** / [English](README.en.md)

# SwarmGCS

**12 drone · 30 Hz fizik · Canlı WebSocket telemetrisi**

SwarmGCS, Türkçe bir yer kontrol istasyonunda otonom sürü davranışını deneyebileceğin yerel bir simülatör. Sentetik haritada hedef belirle, uçuşa kapalı bölgeler çiz, formasyonu değiştir ve her drone’un görevini canlı izle.

![SwarmGCS masaüstü görünümü, görev haritası ve seçili drone telemetrisi](docs/screenshots/desktop.png)

## Canlı demo

[![Canlı demo · Render](https://img.shields.io/badge/Canl%C4%B1%20demo-Render-5736b2?style=for-the-badge&logo=render&logoColor=white)](https://swarmgcs.onrender.com)

`main` dalına yapılan her push, Render üzerinden mevcut canlı demo adresine otomatik olarak dağıtılır.

[Proje portföyünü aç ↗](https://egemen-portfoy.vercel.app)

FastAPI sağlık kontrolü [`/health`](https://swarmgcs.onrender.com/health) adresinde. Uygulama, telemetri ve görev komutları için güvenli WebSocket bağlantısını (`/ws`) kullanır. Render ücretsiz servisi boşta kaldığında uykuya geçtiği için ilk açılış gecikebilir. Demo oturumu ziyaretçilerle ortak simülasyon durumunu paylaşır.

## Neden yaptık?

Formasyon, engel kaçınma, rüzgâr ve batarya gibi kuralların birbirini nasıl etkilediğini tek bir deneyde görmek istedik. Örneğin sürü, V formasyonuyla bir engelin çevresinden geçerken dağılıp yeniden toplanabilir. Bu sırada pili kritik seviyeye inen bir drone üsse dönüp şarj olur ve göreve katılır. Harita ve canlı grafik, bu geçişlerin nerede ve ne zaman gerçekleştiğini gösterir.

## Neler yapabilirsin?

| Kontrol | İşlevi |
| --- | --- |
| **Waypoint** | Haritaya tıklayarak görev sırasına hedef ekle. |
| **Yasak bölge** | Merkezden dışarı sürükleyerek kaçınılacak dairesel bir bölge çiz. |
| **Formasyon ve rüzgâr** | V ve daire düzenleri arasında geçiş yap. X/Y rüzgârını −25 ile +25 m/s arasında ayarla. |
| **Drone telemetrisi** | Haritadan veya filo listesinden seçim yap. Konumu, hız vektörünü, yönelimi, pili ve görev durumunu izle. Grafik son 14 saniyeye kadar hız ve mesafe verisi tutar. |

## Kullanılan teknolojiler

| Teknoloji | Görevi |
| --- | --- |
| **Python 3.12** | Sabit zaman adımlı fizik, sürü davranışı ve enerji modeli |
| **FastAPI, Uvicorn, WebSocket** | HTTP sunucusu, komut doğrulama ve çift yönlü canlı iletişim |
| **React, TypeScript, Vite** | Kontrol paneli, arayüz durumu ve üretim derlemesi |
| **HTML Canvas 2D** | Uçuş haritası, yörünge izleri ve hız/mesafe grafiği |
| **Pytest** | Çarpışma, engel, pil, şarj ve simülasyon saati kontrolleri |

## Motor nasıl çalışıyor?

1. **Yönlendirme.** Boids ayrışma, hizalanma ve sürü merkezine yakınsama davranışlarını sağlar. Formasyon ofsetleri ve waypoint, drone’un hedef konumunu belirler.
2. **Fizik.** Potansiyel alan engelleri ve yasak bölgeleri iter. Motor, drone çiftleri ve engeller için hareket parçasının tamamını kontrol eder. Rüzgâr hareketi ve enerji tüketimini etkiler.
3. **Görev ve şarj.** Pil kritik eşiğe veya tahmini dönüş rezervine inince drone kendi şarj noktasına döner. %95 pilde göreve yeniden katılır.
4. **Telemetri.** Tarayıcı komutları `/ws` üzerinden gönderir ve 12 drone’un durumunu aynı bağlantıdan alır. `/health` simülasyonun hedef frekansını ve adım sayısını döndürür.

## Geliştirme sırasında çözdüğümüz sorunlar

| Sorun | Çözüm |
| --- | --- |
| İki drone tek adımda birbirini geçebilir. Adım sonundaki konumlar bu kesişmeyi göstermeyebilir. | Göreli hareket parçasındaki en yakın mesafeyi hesapladık. Çakışan hareketleri durdurup diğer yolları yeniden değerlendirdik. |
| Sabit pil eşiği, uzaktaki veya rüzgâra karşı ilerleyen drone’a yeterli dönüş enerjisi ayırmayabilir. | Kritik eşiğe, mesafe ve rüzgârdan hesaplanan bir dönüş rezervi ekledik. Pil tamamen bittiğinde drone’un hareketini durdurduk. |
| Ayrı geliştirme sunucuları, arayüz ve WebSocket için iki adres gerektirir. | `npm start` ile arayüzü derleyip API’yi, WebSocket’i ve statik arayüzü Uvicorn üzerinden aynı adreste sunduk. |

## Yerelde çalıştır

Python **3.12**, Node.js **22.12+** ve npm gerekir. Önce depoyu klonla.

```sh
git clone https://github.com/egemenulutas123-wq/swarmgcs.git
cd swarmgcs
```

### Windows PowerShell

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm.cmd ci
```

### macOS ve Linux

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
```

### Tek komutla başlat

```sh
npm start
```

Tarayıcıda [127.0.0.1:8000](http://127.0.0.1:8000) adresini aç. PowerShell npm betiğini engellerse `npm.cmd start` kullan.

## Klasör yapısı

```text
swarmgcs/
├── backend/
│   ├── app.py              # FastAPI, WebSocket ve 30 Hz döngü
│   └── simulation.py       # Sürü fiziği, çarpışma ve enerji modeli
├── src/
│   ├── main.tsx            # React kontrol istasyonu
│   ├── map.ts              # Canvas harita ve grafik
│   └── style.css           # Masaüstü ve mobil yerleşim
├── tests/
│   └── test_simulation.py  # Pytest fizik senaryoları
├── docs/screenshots/       # Gerçek uygulama ekran görüntüleri
├── index.html
├── package.json
├── package-lock.json
├── requirements.txt
└── tsconfig.json
```

## Doğrulama

```sh
python -m pytest -q
npm run build
```

Sekiz Pytest testi ve Vite derlemesi geçti. Chrome’da `npm start` üzerinden 12 drone telemetrisi, formasyon değişimi, waypoint, yasak bölge çizimi, rüzgâr ve duraklatma akışları doğrulandı.

## Dar ekran görünümü

<img src="docs/screenshots/mobile.png" alt="SwarmGCS dar ekran yerleşimi, görev haritası ve filo listesi" width="390">
