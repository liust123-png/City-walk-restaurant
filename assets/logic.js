(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.WalkGuide = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const WALK = { 5: 400, 10: 800 };

  function norm(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9\u3400-\u9fff]+/g, "");
  }

  function hasCjk(value) {
    return /[\u3400-\u9fff]/.test(value);
  }

  function aliasHit(query, aliases) {
    const q = norm(query);
    if (!q) return 0;
    let best = 0;
    for (const alias of aliases || []) {
      const n = norm(alias);
      if (!n) continue;
      if (q === n) {
        best = 100;
        continue;
      }
      const shorter = Math.min(q.length, n.length);
      const diff = Math.abs(q.length - n.length);
      const cjk = hasCjk(q) || hasCjk(n);
      const starts = n.startsWith(q) || q.startsWith(n);
      if (!starts) continue;
      if (cjk && shorter >= 2 && diff <= 3) best = Math.max(best, 80 + shorter);
      if (!cjk && shorter >= 4 && diff <= 8) best = Math.max(best, 80 + Math.min(shorter, 12));
    }
    return best;
  }

  function finitePair(lat, lng) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    let a = lat;
    let b = lng;
    if (Math.abs(a) > 90 && Math.abs(b) <= 90) {
      const swap = a;
      a = b;
      b = swap;
    }
    if (Math.abs(a) > 90 || Math.abs(b) > 180) return null;
    return { lat: a, lng: b };
  }

  function parseCoords(text) {
    const raw = String(text || "");
    const patterns = [
      /@(-?\d{1,3}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/,
      /!3d(-?\d{1,3}\.\d{3,})!4d(-?\d{1,3}\.\d{3,})/,
      /[?&](?:q|ll|query)=(-?\d{1,3}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/i,
      /(-?\d{1,3}\.\d{3,})\s*°?\s*([ns])?\s*[,，\s]\s*(-?\d{1,3}\.\d{3,})\s*°?\s*([ew])?/i
    ];
    for (let i = 0; i < patterns.length; i += 1) {
      const match = raw.match(patterns[i]);
      if (!match) continue;
      if (i < 3) {
        const pair = finitePair(Number(match[1]), Number(match[2]));
        if (pair) return pair;
        continue;
      }
      let lat = Number(match[1]);
      let lng = Number(match[3]);
      if (match[2] && match[2].toLowerCase() === "s") lat = -Math.abs(lat);
      if (match[4] && match[4].toLowerCase() === "w") lng = -Math.abs(lng);
      const pair = finitePair(lat, lng);
      if (pair) return pair;
    }
    return null;
  }

  function haversine(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const lat1 = a.lat * rad;
    const lat2 = b.lat * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function radiusMeters(minutes) {
    return minutes === 10 ? WALK[10] : WALK[5];
  }

  function walkLabel(meters) {
    const minutes = meters / 80;
    if (minutes < 0.5) return "不到 1 分钟";
    const rounded = Math.round(minutes * 10) / 10;
    const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return "约 " + text + " 分钟";
  }

  function isClosed(restaurant) {
    if (!restaurant || restaurant.closed === true) return true;
    const status = String(restaurant.status || "").toLowerCase();
    return /closed|permanently|停业|歇业|永久关闭|已关闭/.test(status);
  }

  function matchCities(query, index) {
    const cities = (index && index.cities) || [];
    return cities
      .map(function (city) {
        const aliases = [city.name, city.nameEn, city.id].concat(city.aliases || []);
        return { city: city, score: aliasHit(query, aliases) };
      })
      .filter(function (item) { return item.score >= 80; })
      .sort(function (a, b) { return b.score - a.score; });
  }

  function bestAlias(query, entries, mapEntry) {
    let best = null;
    for (const entry of entries) {
      const score = aliasHit(query, entry.aliases || []);
      if (score < 80) continue;
      const mapped = mapEntry(entry, score);
      if (!best || mapped.score > best.score || (mapped.score === best.score && mapped.priority > best.priority)) {
        best = mapped;
      }
    }
    return best;
  }

  function suggestSource(query, rules) {
    const unknown = {
      source: null,
      sourceLabel: "还不能确定来源",
      detail: "没能从城市名判断国家。中国大陆用大众点评与黑珍珠（source 填 dianping-blackpearl）；米其林指南已覆盖的境外城市用米其林指南与必比登（source 填 michelin）；两者都没有时，用该国最常用的点评站，并在 source 写明站点，例如日本 Tabelog 填 tabelog。",
      score: 0
    };
    if (!rules) return unknown;
    const china = rules.china ? [rules.china] : [];
    const hits = [
      bestAlias(query, rules.michelinCities || [], function (entry, score) {
        return { source: "michelin", sourceLabel: "米其林指南与必比登", detail: entry.detail, score: score, priority: 4 };
      }),
      bestAlias(query, rules.fallbackCities || [], function (entry, score) {
        return { source: entry.source, sourceLabel: entry.sourceLabel, detail: entry.detail, score: score, priority: 4 };
      }),
      bestAlias(query, china, function (entry, score) {
        return { source: entry.source, sourceLabel: entry.sourceLabel, detail: entry.detail, score: score, priority: 3 };
      }),
      bestAlias(query, rules.regions || [], function (entry, score) {
        return { source: entry.source, sourceLabel: entry.sourceLabel, detail: entry.detail, score: score, priority: 1 };
      })
    ].filter(Boolean);
    if (!hits.length) return unknown;
    hits.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.priority - a.priority;
    });
    return hits[0];
  }

  function readJpegGps(buffer) {
    try {
      const view = buffer instanceof DataView ? buffer : new DataView(buffer);
      if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null;
      let offset = 2;
      while (offset + 4 < view.byteLength) {
        if (view.getUint8(offset) !== 0xff) return null;
        const marker = view.getUint8(offset + 1);
        if (marker === 0xda || marker === 0xd9) return null;
        const size = view.getUint16(offset + 2);
        if (size < 2) return null;
        if (marker === 0xe1 && ascii(view, offset + 4, 4) === "Exif") {
          return gpsFromTiff(view, offset + 10);
        }
        offset += 2 + size;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  function ascii(view, offset, length) {
    let text = "";
    for (let i = 0; i < length; i += 1) text += String.fromCharCode(view.getUint8(offset + i));
    return text;
  }

  function gpsFromTiff(view, tiffStart) {
    const endian = view.getUint16(tiffStart);
    const le = endian === 0x4949;
    if (!le && endian !== 0x4d4d) return null;
    const u16 = function (pos) { return view.getUint16(tiffStart + pos, le); };
    const u32 = function (pos) { return view.getUint32(tiffStart + pos, le); };
    if (u16(2) !== 42) return null;
    const gps = findTag(u16, u32, u32(4), 0x8825);
    if (!gps) return null;
    const lat = readGps(view, tiffStart, le, u16, u32, gps.value, 2, 1);
    const lng = readGps(view, tiffStart, le, u16, u32, gps.value, 4, 3);
    return finitePair(lat, lng);
  }

  function findTag(u16, u32, ifdOffset, tag) {
    if (!Number.isFinite(ifdOffset) || ifdOffset < 0) return null;
    const count = u16(ifdOffset);
    for (let i = 0; i < count; i += 1) {
      const entry = ifdOffset + 2 + i * 12;
      if (u16(entry) === tag) {
        return { entry: entry, type: u16(entry + 2), count: u32(entry + 4), value: u32(entry + 8) };
      }
    }
    return null;
  }

  function readGps(view, tiffStart, le, u16, u32, ifdOffset, valueTag, refTag) {
    const value = findTag(u16, u32, ifdOffset, valueTag);
    const ref = findTag(u16, u32, ifdOffset, refTag);
    if (!value || value.type !== 5 || value.count < 3) return null;
    const base = value.value;
    const parts = [0, 1, 2].map(function (index) {
      const pos = base + index * 8;
      const den = u32(pos + 4) || 1;
      return u32(pos) / den;
    });
    let degrees = parts[0] + parts[1] / 60 + parts[2] / 3600;
    const hemisphere = ref ? inlineAscii(view, tiffStart, ref) : "";
    if (hemisphere === "S" || hemisphere === "W") degrees = -Math.abs(degrees);
    return degrees;
  }

  function inlineAscii(view, tiffStart, tag) {
    const count = Math.min(tag.count || 0, 4);
    let text = "";
    for (let i = 0; i < count; i += 1) {
      const code = view.getUint8(tiffStart + tag.entry + 8 + i);
      if (code === 0) break;
      text += String.fromCharCode(code);
    }
    return text.trim().toUpperCase();
  }

  return {
    norm: norm,
    aliasHit: aliasHit,
    parseCoords: parseCoords,
    haversine: haversine,
    radiusMeters: radiusMeters,
    walkLabel: walkLabel,
    isClosed: isClosed,
    matchCities: matchCities,
    suggestSource: suggestSource,
    readJpegGps: readJpegGps
  };
});
