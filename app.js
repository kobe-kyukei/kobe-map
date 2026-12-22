"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  let messageTimer;
  function showMessage(text, keep = false) {
    clearTimeout(messageTimer);
    $("message").textContent = text;
    $("message").hidden = false;
    if (!keep) messageTimer = setTimeout(() => { $("message").hidden = true; }, 7000);
  }

  // 似た記号で書かれていても同じ意味として扱う
  function mark(value) {
    const v = String(value ?? "").trim();
    if (["○", "〇", "◯", "あり"].includes(v)) return "○";
    if (["×", "✕", "✖", "x", "X", "なし"].includes(v)) return "×";
    return "未確認";
  }
  const markText = (value, yes, no) => ({ "○": `○ ${yes}`, "×": `× ${no}` })[mark(value)] || "未確認";

  function parsePosition(value) {
    const parts = String(value ?? "").normalize("NFKC").replace(/[()]/g, "").split(/[,、]/);
    if (parts.length !== 2 || parts.some((p) => !p.trim())) return null;
    const [lat, lng] = parts.map(Number);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
  }

  const map = L.map("map").setView([34.66, 135.17], 12);
  map.zoomControl.setPosition("topleft");
  map.attributionControl.setPrefix('<a href="https://leafletjs.com/">Leaflet</a>');
  let tileWarned = false;
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).on("tileerror", () => {
    if (tileWarned) return;
    tileWarned = true;
    showMessage("地図の一部を読み込めませんでした。電波の良い所で開き直してください。");
  }).addTo(map);

  const dataLoaded = typeof PLACES !== "undefined" && Array.isArray(PLACES);
  const places = [];
  const broken = [];
  (dataLoaded ? PLACES : []).forEach((data, i) => {
    const position = parsePosition(data?.位置);
    if (!position) { broken.push(data?.名前 || `${i + 1}件目`); return; }
    const status = String(data.状態 || "未確認").trim();
    const verified = status === "確認済み";
    const sample = status.includes("見本");
    const place = { data, status, verified, sample };
    place.marker = L.marker(position, {
      title: data.名前, alt: `${data.名前 || "名前なし"}(${status})`,
      icon: L.divIcon({
        className: `pin${verified ? " ok" : ""}`,
        html: `<span><b>${sample ? "見本" : verified ? "P" : "?"}</b></span>`,
        iconSize: [44, 48], iconAnchor: [22, 46],
      }),
    }).on("click", () => openSheet(place));
    places.push(place);
  });

  if (!dataLoaded) {
    showMessage("場所のデータを読み込めません。places.js の「\"」や「,」が抜けていないか確認してください。", true);
  } else if (broken.length) {
    showMessage(`位置の書き方を確認してください:${broken.join("、")}`, true);
  }
  $("sample-note").hidden = !places.some((p) => p.sample);

  let selected = null;
  function closeSheet() {
    selected?.marker.getElement()?.classList.remove("selected");
    selected = null;
    $("sheet").hidden = true;
  }
  function openSheet(place) {
    closeSheet();
    selected = place;
    place.marker.getElement()?.classList.add("selected");
    const d = place.data;
    $("status").textContent = place.status;
    $("status").className = place.verified ? "ok" : "";
    $("name").textContent = d.名前 || "名前なし";
    const rows = [
      ["無料駐車", markText(d.無料駐車, "あり", "なし")],
      ["無料の条件", d.無料条件 || "未確認"],
      ["トイレ", markText(d.トイレ, "あり", "なし")],
      ["電源", markText(d.電源, "あり", "なし")],
      ["Wi-Fi", markText(d.WiFi, "あり", "なし")],
      ["メモ", d.メモ || "なし"],
    ];
    if (d.確認日) rows.push(["確認日", d.確認日]);
    $("details").replaceChildren(...rows.flatMap(([label, text]) => {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = text;
      return [dt, dd];
    }));
    $("sheet").hidden = false;
    $("sheet").scrollTop = 0;
    $("name").focus({ preventScroll: true });
    // ピンが詳細の下に隠れないように地図を動かす
    const size = map.getSize();
    const visibleHeight = size.y - $("sheet").offsetHeight;
    const point = map.latLngToContainerPoint(place.marker.getLatLng());
    map.panBy(point.subtract([size.x / 2, visibleHeight / 2 + 24]));
  }
  $("close").addEventListener("click", closeSheet);
  map.on("click", closeSheet);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

  const buttons = [...document.querySelectorAll(".filters button")];
  function applyFilters() {
    const keys = buttons.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.key);
    let count = 0;
    places.forEach((place) => {
      const show = keys.every((key) => mark(place.data[key]) === "○");
      if (show) { place.marker.addTo(map); count++; } else {
        if (place === selected) closeSheet();
        place.marker.remove();
      }
    });
    $("count").textContent = keys.length && !count ? "該当なし" : `${count}件`;
  }
  buttons.forEach((b) => b.addEventListener("click", () => {
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    applyFilters();
  }));
  applyFilters();
  if (places.length) {
    map.fitBounds(L.latLngBounds(places.map((p) => p.marker.getLatLng())), { padding: [50, 60], maxZoom: 14 });
  }

  let here = null;
  $("locate").addEventListener("click", () => {
    if (!navigator.geolocation) { showMessage("このブラウザでは現在地を表示できません。"); return; }
    const button = $("locate");
    button.disabled = true;
    button.textContent = "確認中…";
    const done = () => { button.disabled = false; button.textContent = "現在地"; };
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      done();
      const point = [coords.latitude, coords.longitude];
      here?.remove();
      here = L.layerGroup([
        L.circle(point, { radius: coords.accuracy, color: "#1a73e8", weight: 1, fillOpacity: 0.12, interactive: false }),
        L.circleMarker(point, { radius: 9, color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1, interactive: false }),
      ]).addTo(map);
      map.setView(point, 15);
    }, (error) => {
      done();
      showMessage(error.code === 1
        ? "位置情報が許可されていません。スマホの設定で、ブラウザの位置情報を許可してください。"
        : "現在地を確認できませんでした。空の見える所でもう一度押してください。");
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
})();
