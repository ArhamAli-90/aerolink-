/**
 * AEROLINK Dedicated Fuzzy Search Engine
 * Runs in the page only, so bag details are never copied into storage on the device.
 */
(function initAerolinkSearch() {
  "use strict";

  const SEARCH_CATALOG = [
    // Destinations & Hubs
    { id: "DEST-AMS", category: "DESTINATION", title: "Amsterdam (AMS)", subtitle: "Schiphol Airport · Hub", keywords: "ams amsterdam schiphol netherlands holland amstrdam amstredam", actionView: "book", actionPayload: "AMS" },
    { id: "DEST-BCN", category: "DESTINATION", title: "Barcelona (BCN)", subtitle: "El Prat Airport · 2h 15m", keywords: "bcn barcelona el prat spain barclona barcelna barsalona", actionView: "book", actionPayload: "BCN" },
    { id: "DEST-LIS", category: "DESTINATION", title: "Lisbon (LIS)", subtitle: "Humberto Delgado · 2h 55m", keywords: "lis lisbon portugal lisban lisbun", actionView: "book", actionPayload: "LIS" },
    { id: "DEST-CDG", category: "DESTINATION", title: "Paris (CDG)", subtitle: "Charles de Gaulle · 1h 20m", keywords: "cdg paris france charles de gaulle parris paaris", actionView: "book", actionPayload: "CDG" },
    { id: "DEST-FCO", category: "DESTINATION", title: "Rome (FCO)", subtitle: "Fiumicino · 2h 30m", keywords: "fco rome italy fiumicino roma", actionView: "book", actionPayload: "FCO" },
    { id: "DEST-JFK", category: "DESTINATION", title: "New York (JFK)", subtitle: "John F. Kennedy · 7h 55m", keywords: "jfk new york usa america nyc newyork", actionView: "book", actionPayload: "JFK" },
    { id: "DEST-CPH", category: "DESTINATION", title: "Copenhagen (CPH)", subtitle: "Kastrup · 1h 25m", keywords: "cph copenhagen denmark copenhagan", actionView: "book", actionPayload: "CPH" },
    { id: "DEST-IST", category: "DESTINATION", title: "Istanbul (IST)", subtitle: "Istanbul Airport · 3h 25m", keywords: "ist istanbul turkey estanbul istanbl isthanbul", actionView: "book", actionPayload: "IST" },
    { id: "DEST-MAD", category: "DESTINATION", title: "Madrid (MAD)", subtitle: "Barajas Airport · 2h 40m", keywords: "mad madrid spain madrd", actionView: "book", actionPayload: "MAD" },
    { id: "DEST-DUB", category: "DESTINATION", title: "Dublin (DUB)", subtitle: "Dublin Airport · 1h 40m", keywords: "dub dublin ireland dubln", actionView: "book", actionPayload: "DUB" },
    { id: "DEST-DXB", category: "DESTINATION", title: "Dubai (DXB)", subtitle: "Dubai International · Terminal 3", keywords: "dxb dubai uae emirates dubia dubaai dubay", actionView: "book", actionPayload: "DXB" },
    { id: "DEST-DOH", category: "DESTINATION", title: "Doha (DOH)", subtitle: "Hamad International · Qatar Hub", keywords: "doh doha qatar hamad", actionView: "book", actionPayload: "DOH" },
    { id: "DEST-LHR", category: "DESTINATION", title: "London (LHR)", subtitle: "London Heathrow · Terminal 5", keywords: "lhr london heathrow uk britain lundon londn", actionView: "book", actionPayload: "LHR" },
    { id: "DEST-KHI", category: "DESTINATION", title: "Karachi (KHI)", subtitle: "Jinnah International · Pakistan", keywords: "khi karachi jinnah pakistan krachi karche krchi", actionView: "book", actionPayload: "KHI" },
    { id: "DEST-LHE", category: "DESTINATION", title: "Lahore (LHE)", subtitle: "Allama Iqbal Intl · Pakistan", keywords: "lhe lahore allama iqbal pakistan lahor lhore lahorr", actionView: "book", actionPayload: "LHE" },
    { id: "DEST-ISB", category: "DESTINATION", title: "Islamabad (ISB)", subtitle: "Islamabad International · Pakistan", keywords: "isb islamabad pakistan islmabad islamabd", actionView: "book", actionPayload: "ISB" },

    // Airlines & Fleet
    { id: "AIR-KLM", category: "AIRLINE", title: "KLM · AeroLink", subtitle: "Boeing 737-800", keywords: "klm royal dutch aerolink a320neo ax412", actionView: "experience", actionPayload: "AIR-KLM" },
    { id: "AIR-EK", category: "AIRLINE", title: "Emirates", subtitle: "Airbus A380-800 · DXB Terminal 3", keywords: "emirates ek a380 dubai emirets emirts emirats", actionView: "experience", actionPayload: "AIR-EK" },
    { id: "AIR-QR", category: "AIRLINE", title: "Qatar Airways", subtitle: "Airbus A350-1000 · Doha Hub", keywords: "qatar airways qr a350 doha qatr qtar qatarr", actionView: "experience", actionPayload: "AIR-QR" },
    { id: "AIR-PK", category: "AIRLINE", title: "PIA · Pakistan Intl", subtitle: "Boeing 777-200ER · Long-Haul", keywords: "pia pakistan international airlines boeing 777 pk paksitan pakstan", actionView: "experience", actionPayload: "AIR-PK" },
    { id: "AIR-BA", category: "AIRLINE", title: "British Airways", subtitle: "Boeing 747-400 · LHR Hub", keywords: "british airways ba 747 london britsh brtish", actionView: "experience", actionPayload: "AIR-BA" },
    { id: "AIR-LH", category: "AIRLINE", title: "Lufthansa", subtitle: "Airbus A321-200 · European Network", keywords: "lufthansa lh a321 germany lufhtansa lufthnsa", actionView: "experience", actionPayload: "AIR-LH" },

    // Journey Steps, Seats, Boarding Pass, Baggage Collection
    { id: "JRN-TICKET", category: "JOURNEY", title: "Book a flight", subtitle: "Search flights and fares", keywords: "ticket tikt book booking pnr fare flight reservation", actionView: "book", actionPayload: "search" },
    { id: "JRN-SEAT", category: "JOURNEY", title: "Your seat", subtitle: "See your seat or choose another", keywords: "seat seats seet map row window aisle cabin 2d aircraft legroom", actionView: "seat-map", actionPayload: "seat-map" },
    { id: "JRN-PASS", category: "JOURNEY", title: "Boarding pass", subtitle: "Gate, seat and boarding time", keywords: "boarding pass bording pas qr barcode gate check in checkin", actionView: "pass", actionPayload: "pass" },
    { id: "JRN-BAGS", category: "JOURNEY", title: "Your bag", subtitle: "Bag scans and arrivals belt", keywords: "bag baggage bagag luggage collection belt carousel pickup rfid tag", actionView: "bags", actionPayload: "bags" },
    { id: "JRN-AIRPORT", category: "JOURNEY", title: "Way to your gate", subtitle: "Security, passport control and your gate", keywords: "airport airprt terminal security lane gate map wayfinding lounge", actionView: "airport", actionPayload: "airport" },
    { id: "JRN-TRACK", category: "JOURNEY", title: "Flight status", subtitle: "Departure, progress and arrival time", keywords: "track radar live flight status altitude speed eta", actionView: "track", actionPayload: "track" },
  ];

  function normalizeText(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function phoneticSkeleton(str) {
    const norm = normalizeText(str).replace(/\s+/g, "");
    if (!norm) return "";
    // Keep first letter, collapse vowels and duplicate consonants for phonetic tolerance
    let out = norm[0];
    let prev = out;
    for (let i = 1; i < norm.length; i++) {
      const ch = norm[i];
      if ("aeiouy".includes(ch)) continue;
      const mapped = ch === "q" || ch === "c" ? "k" : ch === "z" ? "s" : ch === "v" ? "w" : ch === "p" && norm[i + 1] === "h" ? "f" : ch;
      if (mapped !== prev) {
        out += mapped;
        prev = mapped;
      }
    }
    return out;
  }

  function damerauLevenshtein(a, b) {
    const la = a.length;
    const lb = b.length;
    if (la === 0) return lb;
    if (lb === 0) return la;
    const dp = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
    for (let i = 0; i <= la; i++) dp[i][0] = i;
    for (let j = 0; j <= lb; j++) dp[0][j] = j;

    for (let i = 1; i <= la; i++) {
      for (let j = 1; j <= lb; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let val = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + cost
        );
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          val = Math.min(val, dp[i - 2][j - 2] + cost);
        }
        dp[i][j] = val;
      }
    }
    return dp[la][lb];
  }

  function similarityRatio(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const maxLen = Math.max(a.length, b.length);
    return Math.max(0, 1 - damerauLevenshtein(a, b) / maxLen);
  }

  function scoreEntry(queryNorm, entry) {
    const titleNorm = normalizeText(entry.title);
    const subNorm = normalizeText(entry.subtitle);
    const keysNorm = normalizeText(entry.keywords);
    const combined = `${titleNorm} ${subNorm} ${keysNorm}`;

    if (titleNorm === queryNorm || keysNorm.split(" ").includes(queryNorm)) {
      return { score: 1.0, exact: true, matchedToken: entry.title };
    }
    if (titleNorm.startsWith(queryNorm)) {
      return { score: 0.96, exact: true, matchedToken: entry.title };
    }
    if (combined.includes(queryNorm) && queryNorm.length >= 2) {
      return { score: 0.9, exact: true, matchedToken: entry.title };
    }

    const qTokens = queryNorm.split(" ").filter(Boolean);
    const targetTokens = Array.from(new Set(combined.split(" ").filter(Boolean)));
    const qSkel = phoneticSkeleton(queryNorm);

    let totalScore = 0;
    let bestWord = entry.title;

    for (const qt of qTokens) {
      let bestTokScore = 0;
      const qtSkel = phoneticSkeleton(qt);

      for (const tt of targetTokens) {
        if (tt === qt) {
          bestTokScore = 1;
          bestWord = tt;
          break;
        }
        if (tt.startsWith(qt) && qt.length >= 2) {
          bestTokScore = Math.max(bestTokScore, 0.88);
          bestWord = tt;
        } else {
          let sim = similarityRatio(qt, tt);
          const ttSkel = phoneticSkeleton(tt);
          if (qtSkel.length >= 2 && ttSkel.length >= 2) {
            const skelSim = similarityRatio(qtSkel, ttSkel);
            sim = Math.max(sim, skelSim * 0.92);
          }
          if (sim > bestTokScore) {
            bestTokScore = sim;
            bestWord = tt;
          }
        }
      }
      totalScore += bestTokScore;
    }

    const avg = qTokens.length ? totalScore / qTokens.length : 0;
    const fullSim = Math.max(similarityRatio(queryNorm, titleNorm), similarityRatio(qSkel, phoneticSkeleton(entry.title)) * 0.88);
    const finalScore = Math.max(avg, fullSim);

    return {
      score: Number(finalScore.toFixed(3)),
      exact: false,
      matchedToken: bestWord
    };
  }

  function buildDynamicCatalog() {
    const dynamicItems = [...SEARCH_CATALOG];
    if (typeof window.aerolinkGetAirlines === "function") {
      window.aerolinkGetAirlines().forEach((air) => {
        if (!air || air.status !== "ACTIVE") return;
        const exists = dynamicItems.some((item) => item.title.toLowerCase().includes(air.name.toLowerCase()));
        if (!exists) {
          dynamicItems.push({
            id: `AIR-${air.id}`,
            category: "AIRLINE",
            title: air.name,
            subtitle: `${air.aircraft} · ${air.flightNo || air.code} · ${air.detail}`,
            keywords: `${air.name} ${air.code} ${air.aircraft} ${air.flightNo || ""}`,
            actionView: "experience",
            actionPayload: air.id
          });
        }
      });
    }
    if (typeof window.aerolinkGetBags === "function") {
      window.aerolinkGetBags().forEach((bag) => {
        if (!bag) return;
        const exists = dynamicItems.some((item) => item.actionPayload === bag.bagId);
        if (!exists) {
          dynamicItems.push({
            id: `BAG-${bag.bagId}`,
            category: "BAGGAGE",
            title: `Bag Tag ${bag.bagId}`,
            subtitle: `${bag.flight} (${bag.route}) · ${bag.status} · ${bag.belt}`,
            keywords: `${bag.bagId} ${bag.ownerName} ${bag.flight} ${bag.route}`,
            actionView: "bags",
            actionPayload: bag.bagId
          });
        }
      });
    }
    return dynamicItems;
  }

  function fuzzySearch(rawQuery, category = "ALL", limit = 8) {
    const qNorm = normalizeText(rawQuery);
    if (!qNorm) return [];

    const catalog = buildDynamicCatalog().filter(
      (item) => !category || category === "ALL" || item.category === category
    );

    const scored = [];
    for (const item of catalog) {
      const res = scoreEntry(qNorm, item);
      if (res.score >= 0.44) {
        scored.push({
          ...item,
          score: res.score,
          exact: res.exact,
          didYouMean: res.exact ? "" : item.title
        });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }

  window.aerolinkFuzzySearch = fuzzySearch;
})();
