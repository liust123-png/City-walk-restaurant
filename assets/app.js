(function () {
  const G = window.WalkGuide;
  const state = {
    index: null,
    rules: null,
    city: null,
    minutes: 5,
    origin: null,
    showAll: false,
    map: null,
    markers: null,
    userMarker: null,
    circle: null
  };

  const cityInput = document.getElementById("city-input");
  const cityForm = document.getElementById("city-form");
  const cityStatus = document.getElementById("city-status");
  const citySuggestions = document.getElementById("city-suggestions");
  const stepPlace = document.getElementById("step-place");
  const results = document.getElementById("results");
  const placeInput = document.getElementById("place-input");
  const placeForm = document.getElementById("place-form");
  const placeStatus = document.getElementById("place-status");
  const geoChoices = document.getElementById("geo-choices");
  const dropZone = document.getElementById("drop-zone");
  const layout = document.getElementById("layout");
  const list = document.getElementById("list");
  const listTitle = document.getElementById("list-title");
  const listSub = document.getElementById("list-sub");
  const toggleAll = document.getElementById("toggle-all");
  const coordNote = document.getElementById("coord-note");
  const walk5 = document.getElementById("walk-5");
  const walk10 = document.getElementById("walk-10");

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    const props = attrs || {};
    Object.keys(props).forEach(function (key) {
      const value = props[key];
      if (value == null || value === false) return;
      if (key === "class") node.className = value;
      else node.setAttribute(key, value);
    });
    const items = [].concat(children || []);
    items.forEach(function (child) {
      if (child == null || child === false) return;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    });
    return node;
  }

  function fileUrl(path) {
    return new URL(path, window.location.href).toString();
  }

  async function loadJson(path) {
    const response = await fetch(fileUrl(path));
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  function openRestaurants(city) {
    return (city.restaurants || []).filter(function (restaurant) {
      return !G.isClosed(restaurant);
    });
  }

  function hasCoords(restaurant) {
    return Number.isFinite(restaurant.lat) && Number.isFinite(restaurant.lng);
  }

  function setMinutes(minutes) {
    state.minutes = minutes === 10 ? 10 : 5;
    walk5.setAttribute("aria-pressed", state.minutes === 5 ? "true" : "false");
    walk10.setAttribute("aria-pressed", state.minutes === 10 ? "true" : "false");
    if (state.city && state.map) {
      drawRestaurants();
      if (state.circle) state.map.fitBounds(state.circle.getBounds(), { padding: [24, 24], maxZoom: 16 });
    }
    renderList();
  }

  function renderSuggestions() {
    clear(citySuggestions);
    const query = cityInput.value.trim();
    if (!state.index) return;
    const matches = query ? G.matchCities(query, state.index).slice(0, 6) : state.index.cities.slice(0, 6);
    matches.forEach(function (item) {
      const city = item.city || item;
      const button = el("button", { type: "button" }, city.name + " · " + (city.sourceLabel || ""));
      button.addEventListener("click", function () {
        cityInput.value = city.name;
        loadCity(city);
      });
      citySuggestions.append(button);
    });
  }

  function templateFor(suggestion) {
    const source = suggestion.source || "填写来源";
    const label = suggestion.sourceLabel || "来源名称";
    const inChina = suggestion.source === "dianping-blackpearl";
    return [
      "{",
      '  "id": "your-city",',
      '  "name": "城市中文名",',
      '  "nameEn": "English name",',
      '  "aliases": ["别名"],',
      '  "country": "",',
      '  "countryCode": "",',
      '  "inChina": ' + (inChina ? "true" : "false") + ',',
      '  "source": "' + source + '",',
      '  "sourceLabel": "' + label + '",',
      '  "asOf": "YYYY-MM-DD",',
      '  "bbox": [最小经度, 最小纬度, 最大经度, 最大纬度],',
      '  "center": [纬度, 经度],',
      '  "restaurants": [',
      "    {",
      '      "id": "restaurant-id",',
      '      "name": "餐厅名",',
      '      "category": "档次或评分",',
      '      "categoryLabel": "显示用档次",',
      '      "cuisine": "Cuisine",',
      '      "cuisineZh": "菜系",',
      '      "price": "价格带",',
      '      "priceLabel": "价格说明",',
      '      "hoursListed": true,',
      '      "hours": "每日 11:00–21:00",',
      '      "lat": 0,',
      '      "lng": 0,',
      '      "address": "",',
      '      "closed": false',
      "    }",
      "  ]",
      "}"
    ].join("\n");
  }

  function showMissing(query) {
    const suggestion = G.suggestSource(query, state.rules);
    state.city = null;
    state.origin = null;
    stepPlace.hidden = true;
    results.hidden = true;
    layout.classList.add("solo");
    document.title = "步行餐厅";
    clear(cityStatus);
    const box = el("div", { class: "empty" }, [
      el("h3", {}, "还没有「" + query + "」的数据"),
      el("p", {}, ["建议来源：" + suggestion.sourceLabel].concat(suggestion.source ? ["。source 字段：", el("code", {}, suggestion.source)] : [])),
      el("p", {}, suggestion.detail),
      el("p", {}, "这个页面不会联网抓取米其林、大众点评、黑珍珠或其他点评站，也不会编造餐厅。请把核对过的名单写成 JSON。"),
      el("h3", {}, "怎样添加"),
      el("ol", {}, [
        el("li", {}, "在 data/cities/ 下新建一个 JSON 文件，文件名用英文或拼音，例如 shanghai.json。"),
        el("li", {}, "按下面的字段填写。已关闭的店不要写入；如果写了，把 closed 设为 true，页面会隐藏。"),
        el("li", {}, "没有官方营业时间时，hoursListed 设为 false，hours 写「官方未列出营业时间」，不要自己编时间。"),
        el("li", {}, "在 data/cities/index.json 的 cities 数组里登记 id、file、name、aliases、source、sourceLabel。")
      ]),
      el("pre", {}, templateFor(suggestion))
    ]);
    cityStatus.append(box);
  }

  async function loadCity(entry) {
    clear(cityStatus);
    cityStatus.append(el("p", { class: "status" }, "正在读取 " + entry.name + "…"));
    let city;
    try {
      if (!/^[\w.-]+\.json$/.test(entry.file || "")) throw new Error("bad file");
      city = await loadJson("data/cities/" + entry.file);
    } catch (err) {
      clear(cityStatus);
      cityStatus.append(el("div", { class: "empty" }, [
        el("h3", {}, "找不到这座城市的数据文件"),
        el("p", {}, "目录里有「" + entry.name + "」，但没有读到 data/cities/" + (entry.file || "") + "。请补上这个 JSON 文件，或检查 index.json 里的 file 字段。")
      ]));
      return;
    }
    state.city = city;
    state.origin = null;
    state.showAll = false;
    layout.classList.remove("solo");
    placeStatus.textContent = "";
    clear(geoChoices);
    placeInput.value = "";
    renderCityStatus(city);
    stepPlace.hidden = false;
    results.hidden = false;
    ensureMap();
    drawRestaurants();
    renderList();
    document.title = city.name + " · 步行餐厅";
  }

  function renderCityStatus(city) {
    const open = openRestaurants(city);
    const closedCount = (city.restaurants || []).length - open.length;
    const counts = { "1-star": 0, "bib-gourmand": 0, recommended: 0 };
    open.forEach(function (restaurant) {
      if (counts[restaurant.category] != null) counts[restaurant.category] += 1;
    });
    clear(cityStatus);
    const bits = [];
    if (counts["1-star"]) bits.push("一星 " + counts["1-star"]);
    if (counts["bib-gourmand"]) bits.push("必比登 " + counts["bib-gourmand"]);
    if (counts.recommended) bits.push("推荐 " + counts.recommended);
    const summary = el("div", { class: "city-summary" }, [
      el("div", {}, [
        el("strong", {}, city.name),
        el("p", {}, (city.sourceLabel || city.source || "未标明来源") + (city.asOf ? " · 截至 " + city.asOf : "")),
        el("p", {}, open.length + " 家在营" + (bits.length ? " · " + bits.join(" · ") : "") + (closedCount ? " · 已隐藏关闭 " + closedCount + " 家" : ""))
      ]),
      el("button", { class: "ghost", type: "button", id: "change-city" }, "换城市")
    ]);
    cityStatus.append(summary);
    document.getElementById("change-city").addEventListener("click", function () {
      cityInput.focus();
      cityInput.select();
    });
    if (!open.length) {
      cityStatus.append(el("p", { class: "status" }, "这座城市已经登记，但文件里还没有可显示的餐厅。"));
    }
  }

  function ensureMap() {
    if (state.map) {
      setTimeout(function () { state.map.invalidateSize(); }, 50);
      return;
    }
    const iconBase = fileUrl("assets/vendor/leaflet/images/");
    delete L.Icon.Default.prototype._getIconUrl;
    L.Icon.Default.mergeOptions({
      iconRetinaUrl: iconBase + "marker-icon-2x.png",
      iconUrl: iconBase + "marker-icon.png",
      shadowUrl: iconBase + "marker-shadow.png"
    });
    state.map = L.map("map", { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(state.map);
    state.markers = L.layerGroup().addTo(state.map);
    state.map.on("click", function (event) {
      setOrigin(event.latlng.lat, event.latlng.lng, "地图上的针");
    });
  }

  function markerIcon(category) {
    return L.divIcon({
      className: "pin pin-" + (category || "recommended"),
      html: "<i></i>",
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
  }

  function popupNode(restaurant, extra) {
    const node = el("div", {}, [
      el("strong", {}, restaurant.name),
      el("div", {}, restaurant.categoryLabel || restaurant.category || ""),
      extra ? el("div", {}, extra) : null
    ]);
    return node;
  }

  function drawRestaurants() {
    const city = state.city;
    if (!state.map || !city) return;
    state.markers.clearLayers();
    const visible = restaurantsForMap();
    visible.forEach(function (restaurant) {
      if (!hasCoords(restaurant)) return;
      const marker = L.marker([restaurant.lat, restaurant.lng], {
        icon: markerIcon(restaurant.category),
        keyboard: false
      });
      marker.bindPopup(popupNode(restaurant));
      marker.addTo(state.markers);
    });
    coordNote.textContent = city.coordNote || "";
    if (!state.origin) {
      const points = visible.filter(hasCoords).map(function (restaurant) {
        return [restaurant.lat, restaurant.lng];
      });
      if (points.length) state.map.fitBounds(points, { padding: [24, 24], maxZoom: 14 });
      else if (city.center) state.map.setView(city.center, 13);
    }
    drawOrigin();
    setTimeout(function () { state.map.invalidateSize(); }, 50);
  }

  function restaurantsForMap() {
    const open = openRestaurants(state.city);
    if (!state.origin || state.showAll) return open;
    return ranked(open).matches;
  }

  function drawOrigin() {
    if (!state.map) return;
    if (state.userMarker) {
      state.map.removeLayer(state.userMarker);
      state.userMarker = null;
    }
    if (state.circle) {
      state.map.removeLayer(state.circle);
      state.circle = null;
    }
    if (!state.origin) return;
    const meters = G.radiusMeters(state.minutes);
    state.circle = L.circle([state.origin.lat, state.origin.lng], {
      radius: meters,
      color: "#b4332a",
      weight: 1,
      fillColor: "#b4332a",
      fillOpacity: 0.08
    }).addTo(state.map);
    state.userMarker = L.marker([state.origin.lat, state.origin.lng], {
      draggable: true,
      icon: markerIcon("me"),
      zIndexOffset: 800
    }).addTo(state.map);
    state.userMarker.bindPopup(state.origin.label || "你的位置");
    state.userMarker.on("dragend", function () {
      const point = state.userMarker.getLatLng();
      state.origin = { lat: point.lat, lng: point.lng, label: "地图上的针" };
      drawOriginCircleOnly();
      renderList();
      drawRestaurants();
    });
  }

  function drawOriginCircleOnly() {
    if (!state.map || !state.origin) return;
    if (state.circle) state.map.removeLayer(state.circle);
    state.circle = L.circle([state.origin.lat, state.origin.lng], {
      radius: G.radiusMeters(state.minutes),
      color: "#b4332a",
      weight: 1,
      fillColor: "#b4332a",
      fillOpacity: 0.08
    }).addTo(state.map);
  }

  function setOrigin(lat, lng, label, options) {
    state.origin = { lat: lat, lng: lng, label: label };
    state.showAll = false;
    if (!options || !options.fromInput) {
      placeInput.value = lat.toFixed(5) + ", " + lng.toFixed(5);
    }
    placeStatus.textContent = "已定位：" + label + "（" + lat.toFixed(5) + ", " + lng.toFixed(5) + "）";
    drawRestaurants();
    if (state.circle) state.map.fitBounds(state.circle.getBounds(), { padding: [24, 24], maxZoom: 16 });
    renderList();
  }

  function ranked(open) {
    const limit = G.radiusMeters(state.minutes);
    const rows = open.map(function (restaurant) {
      if (!state.origin || !hasCoords(restaurant)) return { restaurant: restaurant, meters: null };
      return {
        restaurant: restaurant,
        meters: G.haversine(state.origin, { lat: restaurant.lat, lng: restaurant.lng })
      };
    });
    const withDistance = rows.filter(function (row) { return row.meters != null; });
    withDistance.sort(function (a, b) { return a.meters - b.meters; });
    return {
      matches: withDistance.filter(function (row) { return row.meters <= limit + 0.5; }).map(function (row) { return row.restaurant; }),
      nearest: withDistance[0] || null,
      rows: rows
    };
  }

  function renderList() {
    const city = state.city;
    if (!city) return;
    const open = openRestaurants(city);
    clear(list);
    const limit = G.radiusMeters(state.minutes);
    const info = state.origin ? ranked(open) : null;
    const showingMatches = state.origin && !state.showAll;
    const rows = showingMatches
      ? info.matches.map(function (restaurant) {
          return { restaurant: restaurant, meters: G.haversine(state.origin, restaurant) };
        })
      : open.map(function (restaurant) {
          const meters = state.origin && hasCoords(restaurant) ? G.haversine(state.origin, restaurant) : null;
          return { restaurant: restaurant, meters: meters };
        });
    if (showingMatches) rows.sort(function (a, b) { return a.meters - b.meters; });

    listTitle.textContent = showingMatches ? "步行范围内的推荐" : "这座城市的餐厅";
    if (showingMatches) {
      listSub.textContent = "步行 " + state.minutes + " 分钟内（约 " + limit + " 米）· 最近的 " + rows.length + " 家 · 只算步行";
    } else if (state.origin) {
      listSub.textContent = "正在查看全部在营餐厅。步行范围仍是 " + state.minutes + " 分钟（约 " + limit + " 米）。";
    } else {
      listSub.textContent = "还没有位置。选定位置后，会按步行时间推荐最近的店。";
    }
    toggleAll.hidden = !state.origin;
    toggleAll.textContent = state.showAll ? "只看步行范围内" : "查看全部 " + open.length + " 家";

    if (!rows.length) {
      const nearest = info && info.nearest;
      const message = el("div", { class: "empty" });
      message.append(el("h3", {}, "这个范围内没有餐厅"));
      message.append(el("p", {}, "步行 " + state.minutes + " 分钟（约 " + limit + " 米）内没有收录、且带坐标的餐厅。"));
      if (state.minutes === 5) message.append(el("p", {}, "可以改成步行 10 分钟，或换一个位置。"));
      if (nearest) {
        message.append(el("p", {}, "最近的一家是「" + nearest.restaurant.name + "」，" + G.walkLabel(nearest.meters) + "（" + Math.round(nearest.meters) + " 米），已经超出当前范围。"));
      }
      list.append(message);
      return;
    }

    rows.forEach(function (row) {
      list.append(cardFor(row.restaurant, row.meters, limit));
    });
  }

  function cardFor(restaurant, meters, limit) {
    const badges = [el("span", { class: "badge " + badgeClass(restaurant.category) }, restaurant.categoryLabel || restaurant.category || "未分类")];
    if (restaurant.greenStar) badges.push(el("span", { class: "badge green" }, "绿星"));
    const cuisine = [restaurant.cuisineZh, restaurant.cuisine].filter(Boolean).join(" · ");
    const price = [restaurant.price, restaurant.priceLabel].filter(Boolean).join(" ");
    const hours = restaurant.hoursListed === false
      ? "营业时间：官方未列出营业时间"
      : "营业时间：" + (restaurant.hours || "官方未列出营业时间");
    const coordText = hasCoords(restaurant)
      ? "坐标：" + Number(restaurant.lat).toFixed(6) + ", " + Number(restaurant.lng).toFixed(6)
      : "这份记录没有坐标，不能按步行距离筛选。";
    let walk = null;
    if (meters != null) {
      const inside = meters <= limit + 0.5;
      walk = el("p", {}, (inside ? "步行 " : "超出当前范围 · 步行 ") + G.walkLabel(meters) + " · " + Math.round(meters) + " 米");
    }
    return el("article", { class: "card" }, [
      el("header", {}, [el("h3", {}, restaurant.name)].concat(badges)),
      el("p", {}, [cuisine, price].filter(Boolean).join("  ·  ")),
      el("p", { class: "hours" }, hours),
      walk,
      el("p", {}, coordText),
      restaurant.address ? el("p", {}, restaurant.address) : null,
      restaurant.guideUrl ? el("a", { href: restaurant.guideUrl, target: "_blank", rel: "noopener" }, "名单页面") : null
    ]);
  }

  function badgeClass(category) {
    if (category === "1-star") return "star";
    if (category === "bib-gourmand") return "bib";
    return "rec";
  }

  async function searchPlace(query) {
    const coords = G.parseCoords(query);
    if (coords) {
      clear(geoChoices);
      setOrigin(coords.lat, coords.lng, "粘贴的坐标");
      return;
    }
    if (!state.city || !state.city.bbox) {
      placeStatus.textContent = "请先选择城市。";
      return;
    }
    placeStatus.textContent = "正在查找地点…";
    clear(geoChoices);
    const bbox = state.city.bbox;
    const params = new URLSearchParams({
      format: "jsonv2",
      q: query,
      limit: "5",
      addressdetails: "1",
      countrycodes: state.city.countryCode || "",
      viewbox: bbox[0] + "," + bbox[3] + "," + bbox[2] + "," + bbox[1],
      bounded: "1"
    });
    let rows = [];
    try {
      rows = await nominatim(params);
      if (!rows.length) {
        params.set("bounded", "0");
        rows = await nominatim(params);
        rows = rows.filter(function (item) {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          return lat >= bbox[1] && lat <= bbox[3] && lng >= bbox[0] && lng <= bbox[2];
        });
      }
    } catch (err) {
      placeStatus.textContent = "地点没有解析成功。请换一种街道写法、粘贴坐标（例如 10.7769, 106.7009），或在地图上钉一颗针。";
      return;
    }
    if (!rows.length) {
      placeStatus.textContent = "没有在这座城市里找到这个地点。请换一种写法、粘贴坐标（例如 10.7769, 106.7009），或在地图上钉一颗针。";
      return;
    }
    const first = rows[0];
    setOrigin(Number(first.lat), Number(first.lon), shortName(first));
    if (rows.length > 1) {
      placeStatus.textContent = "已定位到：" + shortName(first) + "。如果不是这里，点下面另一个结果。";
      rows.slice(1).forEach(function (item) {
        const button = el("button", { type: "button" }, shortName(item));
        button.addEventListener("click", function () {
          setOrigin(Number(item.lat), Number(item.lon), shortName(item));
        });
        geoChoices.append(button);
      });
    }
  }

  function shortName(item) {
    return String(item.display_name || "地点").split(",").slice(0, 3).join("，");
  }

  async function nominatim(params) {
    const response = await fetch("https://nominatim.openstreetmap.org/search?" + params.toString(), {
      headers: { Accept: "application/json", "Accept-Language": "zh,en,vi" }
    });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    return Array.isArray(data) ? data : [];
  }

  function handleImage(file) {
    if (!state.city) {
      placeStatus.textContent = "请先选择城市，再根据照片定位。";
      return;
    }
    if (!file || !/^image\//.test(file.type || "")) {
      placeStatus.textContent = "这不是图片。地图截图请改用粘贴坐标，或在地图上钉一颗针。";
      return;
    }
    file.arrayBuffer().then(function (buffer) {
      const gps = G.readJpegGps(buffer);
      if (!gps) {
        placeStatus.textContent = "这张图片里没有可用的定位信息。地图截图一般读不出坐标。请粘贴坐标（例如 10.7769, 106.7009），或在地图上钉一颗针。";
        return;
      }
      setOrigin(gps.lat, gps.lng, "照片里的定位");
    }).catch(function () {
      placeStatus.textContent = "没有读到这张图片的位置。请粘贴坐标，或在地图上钉一颗针。";
    });
  }

  cityForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const query = cityInput.value.trim();
    if (!query) return;
    if (!state.index) {
      cityStatus.textContent = "";
      cityStatus.append(el("p", { class: "status" }, "城市目录还没载入。请用静态网站打开本页，不要直接双击文件。"));
      return;
    }
    const matches = G.matchCities(query, state.index);
    if (!matches.length) {
      showMissing(query);
      return;
    }
    const top = matches[0].score;
    const close = matches.filter(function (item) { return item.score >= top - 5; });
    if (close.length === 1) {
      loadCity(close[0].city);
      return;
    }
    clear(cityStatus);
    const box = el("div", { class: "empty" }, [el("h3", {}, "有多座城市接近这个名字"), el("p", {}, "点一座载入。")]);
    const choices = el("div", { class: "choices" });
    close.forEach(function (item) {
      const button = el("button", { type: "button" }, item.city.name);
      button.addEventListener("click", function () { loadCity(item.city); });
      choices.append(button);
    });
    box.append(choices);
    cityStatus.append(box);
  });

  cityInput.addEventListener("input", renderSuggestions);

  placeForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const query = placeInput.value.trim();
    if (!query) return;
    searchPlace(query);
  });

  placeInput.addEventListener("input", function () {
    const coords = G.parseCoords(placeInput.value);
    if (coords && state.city) setOrigin(coords.lat, coords.lng, "粘贴的坐标", { fromInput: true });
  });

  document.getElementById("geo-btn").addEventListener("click", function () {
    if (!navigator.geolocation) {
      placeStatus.textContent = "这台浏览器没有定位功能。请输入街道、粘贴坐标，或在地图上钉针。";
      return;
    }
    placeStatus.textContent = "正在请求当前定位…";
    navigator.geolocation.getCurrentPosition(function (position) {
      setOrigin(position.coords.latitude, position.coords.longitude, "当前定位");
    }, function () {
      placeStatus.textContent = "浏览器没有给出定位。请输入街道、粘贴坐标，或在地图上钉针。";
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  });

  walk5.addEventListener("click", function () { setMinutes(5); });
  walk10.addEventListener("click", function () { setMinutes(10); });
  toggleAll.addEventListener("click", function () {
    state.showAll = !state.showAll;
    drawRestaurants();
    renderList();
  });

  ["dragenter", "dragover"].forEach(function (name) {
    dropZone.addEventListener(name, function (event) {
      event.preventDefault();
      dropZone.classList.add("hot");
    });
  });
  dropZone.addEventListener("dragleave", function () { dropZone.classList.remove("hot"); });
  dropZone.addEventListener("drop", function (event) {
    event.preventDefault();
    dropZone.classList.remove("hot");
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    handleImage(file);
  });
  window.addEventListener("dragover", function (event) { event.preventDefault(); });
  window.addEventListener("drop", function (event) {
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) return;
    event.preventDefault();
    handleImage(file);
  });

  loadJson("data/cities/index.json").then(function (index) {
    state.index = index;
    renderSuggestions();
  }).catch(function () {
    clear(cityStatus);
    cityStatus.append(el("div", { class: "empty" }, [
      el("h3", {}, "城市目录没有载入"),
      el("p", {}, "请用静态网站打开本页（仓库根目录），不要直接双击 index.html。本地可以运行 python3 -m http.server。")
    ]));
  });

  loadJson("data/source-rules.json").then(function (rules) {
    state.rules = rules;
  }).catch(function () {
    state.rules = {};
  });
})();
