# MapStudio Car v2 — No-API-Key Setup (OpenFreeMap + KartaView + Fast 30/60fps MP4)

यह एक **प्राइवेट, ज़ीरो-API-की सेटअप** वाला Car Route Travel Video Studio है। इसमें कोई Google `mt0.google.com` अनऑफिशियल लिंक नहीं है और कोई API Key डाले बिना तुरंत काम शुरू हो जाता है।

## 1. तुरंत कैसे चलाएँ (2 सबसे आसान तरीके)

### तरीका A: GitHub + Vercel (सबसे अच्छा — `/api/streetview` प्रॉक्सी भी चालू रहेगा)
1. इस पूरे फोल्डर को GitHub पर एक **Private Repo** में अपलोड करें।
2. Vercel में **Import Project** करें और सीधे **Deploy** दबाएँ।
3. **कोई Environment Variable डालना ज़रूरी नहीं है।**

### तरीका B: अपने कंप्यूटर पर तुरंत टेस्ट (VS Code Live Server / Python)
1. फोल्डर को VS Code में खोलें और `index.html` पर **Open with Live Server** करें (या टर्मिनल में `python -m http.server 8000` चलाएँ और ब्राउज़र में `http://localhost:8000` खोलें)।
2. लोकल सर्वर पर भी रूटिंग (`OSRM`), सर्च (`Photon/Nominatim`), मैप (`OpenFreeMap`), और `KartaView` सीधे ब्राउज़र फॉलबैक से चलते हैं।

---

## 2. इस वर्जन में क्या-क्या बेहतर किया गया है?
- **Sharp Vector Maps (`OpenFreeMap`)** — `Bright`, `Liberty (3D Buildings)`, `Positron`, और `Night Neon` थीम। झुकाने (Tilt) पर भी **Hindi/English नाम ब्लर नहीं होते**।
- **Optional Satellite Test Toggle** — केवल टेस्टिंग के लिए (`Esri World Imagery` क्रेडिट के साथ)। पेड क्लाइंट ऑर्डर से पहले अपना लाइसेंस्ड सैटेलाइट URL `config/providers.js` में जोड़ें।
- **No Earth Zoom-In by default** — सीधे स्टार्ट पॉइंट (`00:00`) से वीडियो शुरू होता है (चाहें तो चालू भी कर सकते हैं)।
- **Street View (KartaView) Auto-Scan + Dual-Color Route** — जहाँ KartaView रोड फोटो उपलब्ध हों, उस हिस्से को **नारंगी रंग** से हाईलाइट करता है। आप स्लाइडर से चुन सकते हैं कि कितनी दूर `Map` और कितनी दूर `Street View` / `3D Orbit` चले।
- **My Clip / Photo Slot (हर स्टॉप या किसी भी KM रेंज पर)** — ग्रामीण इलाकों (जैसे जौनपुर के गाँवों) में जहाँ Street View न हो, वहाँ अपनी 3–5 सेकंड की असली फोन वीडियो क्लिप या फोटो जोड़ें। एक्सपोर्ट में भी यह फ्रेम-टू-फ्रेम सिंक होता है।
- **4 Premium Top-Down Cars + Baraat Convoy (1–5 Cars)** — `White SUV`, `Red Vintage Tourer`, `Black Sedan`, और फूलों से सजी `Baraat Wedding Car`।
- **Place Style Modes (`Always` / `When passed` / `While passing`)** — नाम भीड़ नहीं करते और Safe-Zone + Collision Check से हेडर/सबटाइटल/HUD के नीचे नहीं दबते।
- **Fast Precomputed Kinematics + Tile Prefetcher (`<= 4 parallel`, `<= 3000 tiles`)** — बिना अटके तेज़ रेंडरिंग।
- **30fps Draft / 60fps Final MP4 (`8–12 Mbps`)** — Dynamic-width HUD (कोई टेक्स्ट ओवरलैप नहीं) और अंत में ग्लास समरी कार्ड।
- **Save / Load Project (`.json`)** — क्लाइंट से बदलाव आने पर सेकंडों में दोबारा एडिट करके 60fps एक्सपोर्ट निकालें।

---

## 3. बाद में पेड/फ्री API Key जोड़नी हो तो (Optional)
सारी सेटिंग्स सिर्फ़ एक फाइल **`config/providers.js`** में अलग रखी हैं:
- **`ORS_API_KEY` (Vercel Env Var)** जोड़ने पर `/api/route.js` अपने आप `api.heigit.org/openrouteservice/v2/directions` पर शिफ्ट हो जाता है (तब क्रेडिट `© openrouteservice by HeiGIT | Data from OpenStreetMap` दिखाएँ)।
- किसी कमर्शियल सैटेलाइट प्रोवाइडर का लाइसेंस लेने पर `config/providers.js` में `satellite_licensed` स्लॉट भर दें।

## 4. क्रेडिट / लाइसेंस नियम (Attribution)
वीडियो के निचले कोने में मौजूद क्रेडिट टेक्स्ट को **क्रॉप या हाइड न करें**:
- OpenFreeMap वेक्टर मैप: `OpenFreeMap © OpenMapTiles Data from OpenStreetMap`
- KartaView रोड फोटो: `© Grab and KartaView Contributors (CC BY-SA 4.0)`
- रूटिंग (OSRM / HeiGIT): `Data © OpenStreetMap contributors` (HeiGIT होने पर `© openrouteservice by HeiGIT`)
- Satellite Test लेयर: `© Esri, Maxar, Earthstar Geographics` (केवल टेस्टिंग के लिए)
