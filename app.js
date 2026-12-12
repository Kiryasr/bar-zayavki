/* Заявки бара: работает без сервера и без интернета, всё хранится в телефоне (localStorage). */
(function () {
  "use strict";

  var KEY = "barOrders.v1";
  var app = document.getElementById("app");
  var tabbar = document.getElementById("tabbar");

  // ---------- данные ----------

  function newPoint(name) { return { id: "p" + uid(), name: name, catalog: [], draft: null, history: [] }; }

  // Каждая точка (подразделение) хранит свой справочник, черновик и историю.
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { s = null; /* испорченные данные: начинаем заново */ }
    if (s && s.catalog && !s.points) {
      // Данные первой версии, без точек: всё переносим в точку «Бар».
      s = { points: [{ id: "p1", name: "Бар", catalog: s.catalog, draft: s.draft, history: s.history || [] }], cur: "p1" };
    }
    if (!s || !s.points || !s.points.length) s = { points: [newPoint("Бар")] };
    if (!s.points.some(function (x) { return x.id === s.cur; })) s.cur = s.points[0].id;
    return s;
  }
  function point() {
    for (var i = 0; i < db.points.length; i++) if (db.points[i].id === db.cur) return db.points[i];
    return db.points[0];
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { toast("Не удалось сохранить: мало места в телефоне"); }
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  var db = load();
  var pt = point();
  function switchPoint(id) { db.cur = id; pt = point(); save(); ui.sup = null; ui.q = ""; ui.only = false; }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  function supplier(id) {
    for (var i = 0; i < pt.catalog.length; i++) if (pt.catalog[i].id === id) return pt.catalog[i];
    return null;
  }
  function totalItems() {
    return pt.catalog.reduce(function (n, s) { return n + s.items.length; }, 0);
  }
  function entry(itemId) { return (pt.draft && pt.draft.entries[itemId]) || { left: "", qty: 0 }; }
  function setEntry(itemId, patch) {
    var e = Object.assign({}, entry(itemId), patch);
    if (!e.left && !e.qty) delete pt.draft.entries[itemId];
    else pt.draft.entries[itemId] = e;
    save();
  }

  // Строки заявки по поставщикам: [{sup:{id,name,contact,phone}, lines:[{cat,name,unit,qty,left}]}]
  function draftGroups() {
    var out = [];
    pt.catalog.forEach(function (s) {
      var lines = [];
      s.items.forEach(function (it) {
        var e = entry(it.id);
        if (e.qty > 0) lines.push({ id: it.id, cat: it.cat, name: it.name, unit: it.unit, qty: e.qty, left: e.left });
      });
      if (lines.length) out.push({ sup: { id: s.id, name: s.name, contact: s.contact, phone: s.phone }, lines: lines });
    });
    return out;
  }
  function filledCount() {
    if (!pt.draft) return 0;
    return Object.keys(pt.draft.entries).length;
  }
  function orderCount(groups) {
    return groups.reduce(function (n, g) { return n + g.lines.length; }, 0);
  }

  // ---------- форматирование ----------

  var MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  var DAYS = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
  function dayMonth(iso) { var d = new Date(iso); return d.getDate() + " " + MONTHS[d.getMonth()]; }
  function longDate(iso) { var d = new Date(iso); return DAYS[d.getDay()] + ", " + dayMonth(iso); }
  function shortDate(iso) {
    var d = new Date(iso);
    return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." + d.getFullYear();
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function num(n) { return String(Math.round(n * 1000) / 1000).replace(".", ","); }
  function parseNum(v) {
    var n = parseFloat(String(v).replace(",", ".").replace(/[^0-9.]/g, ""));
    return isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : 0;
  }
  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return n + " " + one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return n + " " + few;
    return n + " " + many;
  }
  function positions(n) { return plural(n, "позиция", "позиции", "позиций"); }
  function suppliersWord(n) { return plural(n, "поставщика", "поставщиков", "поставщиков"); }
  function suppliersNom(n) { return plural(n, "поставщик", "поставщика", "поставщиков"); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function phonePretty(p) {
    var d = String(p || "").replace(/\D/g, "");
    if (d.length !== 11) return p || "";
    return "8 " + d.slice(1, 4) + " " + d.slice(4, 7) + "-" + d.slice(7, 9) + "-" + d.slice(9);
  }

  function messageText(group, iso) {
    var out = ["Заявка — " + pt.name + ", " + shortDate(iso), group.sup.name, ""];
    var cat = null;
    group.lines.forEach(function (l) {
      if (l.cat !== cat) { cat = l.cat; if (cat) out.push(cat); }
      out.push("- " + l.name + " — " + num(l.qty) + " " + l.unit);
    });
    out.push("", "Спасибо!");
    return out.join("\n");
  }

  // ---------- общий интерфейс ----------

  var ICON_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  var ICON_SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/></svg>';

  function top(title, back, sub) {
    return '<div class="top"><a class="back" href="' + back + '" aria-label="Назад">' + ICON_BACK + "</a>" +
      '<h1>' + esc(title) + "</h1>" + (sub ? '<div class="sub">' + esc(sub) + "</div>" : "") + "</div>";
  }

  var toastTimer;
  function toast(text) {
    var t = document.getElementById("toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // ---------- экраны ----------

  var ui = { sup: null, q: "", only: false };

  function route() {
    var h = location.hash.replace(/^#\/?/, "");
    var parts = h.split("/");
    document.body.classList.remove("with-footer");
    tabbar.querySelectorAll("a").forEach(function (a) {
      a.classList.toggle("on", a.dataset.tab === (parts[0] === "catalog" || parts[0] === "sup" || parts[0] === "item" ? "catalog" : "home"));
    });
    if (parts[0] === "fill" && pt.draft) return renderFill();
    if (parts[0] === "review" && pt.draft) return renderReview();
    if (parts[0] === "send" && pt.draft) return renderSend(parts[1]);
    if (parts[0] === "history") return renderHistory();
    if (parts[0] === "order") return renderOrder(parts[1]);
    if (parts[0] === "catalog") return renderCatalog();
    if (parts[0] === "sup") return renderSupplier(parts[1]);
    if (parts[0] === "item") return renderItem(parts[1], parts[2]);
    if (parts[0] === "points") return renderPoints();
    return renderHome();
  }

  function renderHome() {
    var now = new Date().toISOString();
    var h = '<div class="hero"><div><div class="hero-date">' + esc(longDate(now)) + '</div><h1>Заявки</h1></div>' +
      '<div class="pill">Работает без сети</div></div>' + pointChips();
    if (!pt.catalog.length) {
      app.innerHTML = h + '<div class="card"><div class="big" style="margin-top:0">Сначала загрузите бланк</div>' +
        '<p class="hint" style="margin:0 0 14px">Выберите Excel-файл с бланком заявки (колонки «Поставщик», «Категория», «Название продукции», «Ед. изм.»). ' +
        "Файл останется только в этом телефоне.</p>" + importButton("Выбрать файл Excel") + "</div>";
      bindImport();
      bindPointChips();
      return;
    }
    if (pt.draft) {
      var groups = draftGroups(), filled = filledCount(), total = totalItems();
      var pct = total ? Math.round(filled * 100 / total) : 0;
      var sentN = groups.filter(function (g) { return pt.draft.sent[g.sup.id]; }).length;
      h += '<div class="card"><div class="label">Черновик заявки от ' + esc(dayMonth(pt.draft.created)) + "</div>" +
        '<div class="big">Заполнено ' + filled + " из " + total + " позиций</div>" +
        '<div class="progress"><div style="width:' + pct + '%"></div></div>' +
        '<p class="hint">' + (groups.length
          ? "К заказу: " + positions(orderCount(groups)) + " у " + suppliersWord(groups.length) + (sentN ? ", отправлено " + sentN + " из " + groups.length : "")
          : "Пока ничего не отмечено к заказу") + "</p>" +
        '<div class="gap"></div><a class="btn" href="#/fill">Продолжить заявку</a></div><div class="gap"></div>' +
        '<button class="btn ghost" id="new">+ Новая заявка</button>';
    } else {
      h += '<button class="btn" id="new">+ Новая заявка</button>';
    }
    var hist = pt.history.slice(0, 5);
    h += '<div class="section-title"><h2>Прошлые заявки</h2>' + (pt.history.length > 5 ? '<a href="#/history">Все</a>' : "") + "</div>";
    h += hist.length ? '<div class="list">' + hist.map(historyRow).join("") + "</div>"
      : '<div class="empty">Здесь появятся завершённые заявки</div>';
    app.innerHTML = h;
    bindPointChips();
    document.getElementById("new").onclick = function () {
      if (pt.draft && filledCount() && !confirm("Начать новую заявку? Незавершённый черновик удалится.")) return;
      newDraft({});
    };
  }

  function newDraft(entries) {
    pt.draft = { id: uid(), created: new Date().toISOString(), entries: entries, sent: {} };
    save();
    ui.sup = null; ui.q = ""; ui.only = false;
    location.hash = "#/fill";
  }

  function historyRow(o) {
    var sups = {}, n = o.lines.length;
    o.lines.forEach(function (l) { sups[l.supId] = 1; });
    var sn = Object.keys(sups).length, sent = Object.keys(o.sent || {}).length;
    var done = sent >= sn;
    return '<a class="item-link" href="#/order/' + esc(o.id) + '"><div><div class="t">' + esc(dayMonth(o.created)) + "</div>" +
      '<div class="s">' + positions(n) + " · " + suppliersNom(sn) + "</div></div>" +
      '<div class="status' + (done ? " ok" : "") + '">Отправлено ' + sent + "/" + sn + "</div></a>";
  }

  // --- Заполнение ---

  function renderFill() {
    document.body.classList.add("with-footer");
    if (!ui.sup || !supplier(ui.sup)) ui.sup = pt.catalog[0] && pt.catalog[0].id;
    app.innerHTML = top("Заявка " + dayMonth(pt.draft.created), "#/", db.points.length > 1 ? pt.name : "") +
      '<div class="sticky"><label for="q" style="position:absolute;left:-9999px">Поиск</label>' +
      '<input id="q" class="search" type="search" placeholder="Поиск позиции" autocomplete="off" value="' + esc(ui.q) + '">' +
      '<div class="chips" id="chips"></div></div>' +
      '<div class="filter"><span id="where"></span><label><input type="checkbox" id="only"' + (ui.only ? " checked" : "") + "> Только к заказу</label></div>" +
      '<div class="cols"><div class="c1">Позиция</div><div class="c2">Остаток</div><div class="c3">Заказать</div></div>' +
      '<div id="rows"></div>' +
      '<div class="footer"><div><div class="sum"><span class="label">К заказу</span><b id="sum"></b></div>' +
      '<a class="btn" href="#/review">Проверить</a></div></div>';
    document.getElementById("q").oninput = function (e) { ui.q = e.target.value; drawRows(); drawChips(); };
    document.getElementById("only").onchange = function (e) { ui.only = e.target.checked; drawRows(); };
    document.getElementById("chips").onclick = function (e) {
      var b = e.target.closest(".chip"); if (!b) return;
      ui.sup = b.dataset.id; ui.q = ""; document.getElementById("q").value = "";
      drawChips(); drawRows(); window.scrollTo(0, 0);
    };
    var rows = document.getElementById("rows");
    rows.onclick = function (e) {
      var b = e.target.closest("button[data-d]"); if (!b) return;
      var id = b.closest(".pos").dataset.id, cur = entry(id).qty || 0;
      var next = Math.max(0, cur + Number(b.dataset.d));
      if (cur % 1 && Number(b.dataset.d) < 0) next = Math.floor(cur);
      setEntry(id, { qty: next });
      updateRow(id);
    };
    rows.addEventListener("change", function (e) {
      var pos = e.target.closest(".pos"); if (!pos) return;
      var id = pos.dataset.id;
      if (e.target.classList.contains("left")) setEntry(id, { left: e.target.value.trim() });
      if (e.target.classList.contains("qty")) setEntry(id, { qty: parseNum(e.target.value) });
      updateRow(id);
    });
    rows.addEventListener("focusin", function (e) { if (e.target.select) e.target.select(); });
    drawChips(); drawRows(); drawSum();
  }

  function supOrderCount(s) {
    return s.items.filter(function (it) { return entry(it.id).qty > 0; }).length;
  }

  function drawChips() {
    var el = document.getElementById("chips"); if (!el) return;
    el.innerHTML = pt.catalog.map(function (s) {
      var n = supOrderCount(s), on = !ui.q && s.id === ui.sup;
      return '<button class="chip' + (on ? " on" : "") + '" data-id="' + esc(s.id) + '">' + esc(s.name) + (n ? " · " + n : "") + "</button>";
    }).join("");
    var cur = el.querySelector(".on");
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest", inline: "center" });
  }

  function rowHtml(it, supName) {
    var e = entry(it.id);
    return '<div class="pos" data-id="' + esc(it.id) + '"><div class="nm"><b>' + esc(it.name) + "</b><small>" +
      esc(it.unit) + (supName ? " · " + esc(supName) : "") + "</small></div>" +
      '<input class="left" inputmode="decimal" placeholder="—" aria-label="Остаток: ' + esc(it.name) + '" value="' + esc(e.left) + '">' +
      '<div class="stepper"><button data-d="-1" aria-label="Меньше">−</button>' +
      '<input class="qty' + (e.qty > 0 ? " has" : "") + '" inputmode="decimal" aria-label="Заказать: ' + esc(it.name) + '" value="' + num(e.qty || 0) + '">' +
      '<button class="plus" data-d="1" aria-label="Больше">+</button></div></div>';
  }

  function drawRows() {
    var el = document.getElementById("rows"); if (!el) return;
    var q = ui.q.trim().toLowerCase(), h = "", where = document.getElementById("where");
    if (q) {
      var found = [];
      pt.catalog.forEach(function (s) {
        s.items.forEach(function (it) {
          if ((it.name + " " + it.cat).toLowerCase().indexOf(q) >= 0 && (!ui.only || entry(it.id).qty > 0)) found.push(rowHtml(it, s.name));
        });
      });
      where.textContent = "Найдено: " + found.length;
      h = found.join("") || '<div class="empty">Ничего не нашлось</div>';
    } else {
      var s = supplier(ui.sup);
      where.textContent = s ? (s.contact ? s.contact : "") : "";
      var cat = null, any = false;
      (s ? s.items : []).forEach(function (it) {
        if (ui.only && !(entry(it.id).qty > 0)) return;
        if (it.cat !== cat) { cat = it.cat; if (cat) h += '<div class="cat">' + esc(cat) + "</div>"; }
        h += rowHtml(it); any = true;
      });
      if (!any) h = '<div class="empty">' + (ui.only ? "У этого поставщика пока ничего не заказано" : "Нет позиций") + "</div>";
    }
    el.innerHTML = h;
  }

  function updateRow(id) {
    var pos = document.querySelector('.pos[data-id="' + id + '"]'); if (!pos) return;
    var e = entry(id), qty = pos.querySelector(".qty");
    qty.value = num(e.qty || 0);
    qty.classList.toggle("has", e.qty > 0);
    drawSum(); drawChips();
  }

  function drawSum() {
    var g = draftGroups(), el = document.getElementById("sum");
    if (el) el.textContent = g.length ? positions(orderCount(g)) + " · " + suppliersNom(g.length) : "пока ничего";
  }

  // --- Проверка ---

  function renderReview() {
    var groups = draftGroups();
    var h = top("Проверка", "#/fill");
    if (!groups.length) {
      app.innerHTML = h + '<div class="empty">Ещё ничего не отмечено к заказу.<br>Вернитесь и нажмите «+» у нужных позиций.</div>';
      return;
    }
    h += '<p class="hint" style="margin:0 0 14px">' + positions(orderCount(groups)) + " у " + suppliersWord(groups.length) +
      ". Отправьте каждому его часть.</p>";
    groups.forEach(function (g) {
      var sent = pt.draft.sent[g.sup.id];
      h += '<div class="card"><div class="sup-head"><div><div class="t">' + esc(g.sup.name) + '</div><div class="label">' +
        positions(g.lines.length) + "</div></div>" +
        '<div class="status' + (sent ? " ok" : "") + '">' + (sent ? "Отправлено ✓" : "Не отправлено") + "</div></div>" +
        '<div class="lines">' + g.lines.map(function (l) {
          return esc(l.name) + " — " + num(l.qty) + " " + esc(l.unit);
        }).join("<br>") + "</div><div class=\"gap\"></div>" +
        '<a class="btn' + (sent ? " ghost small" : "") + '" href="#/send/' + esc(g.sup.id) + '">' + (sent ? "Открыть ещё раз" : "Отправить") + "</a></div>";
    });
    h += '<div class="gap"></div><button class="btn ghost" id="excel">Выгрузить всю заявку в Excel</button>' +
      '<p class="hint">Один файл со всеми позициями, заявкой и остатками, чтобы отправить на проверку управляющему.</p>' +
      '<div class="gap"></div><button class="btn ghost" id="finish">Завершить заявку</button>' +
      '<p class="hint">Завершённая заявка уйдёт в «Прошлые заявки».</p>';
    app.innerHTML = h;
    document.getElementById("excel").onclick = function () { shareExcel(exportRows(true), pt.draft.created); };
    document.getElementById("finish").onclick = function () {
      var unsent = groups.filter(function (g) { return !pt.draft.sent[g.sup.id]; }).length;
      if (unsent && !confirm("Не отправлено поставщикам: " + unsent + ". Всё равно завершить?")) return;
      finishDraft(groups);
    };
  }

  function finishDraft(groups) {
    var lines = [];
    groups.forEach(function (g) {
      g.lines.forEach(function (l) {
        lines.push({ supId: g.sup.id, supName: g.sup.name, phone: g.sup.phone, itemId: l.id, cat: l.cat, name: l.name, unit: l.unit, qty: l.qty, left: l.left });
      });
    });
    pt.history.unshift({ id: pt.draft.id, created: pt.draft.created, finished: new Date().toISOString(), lines: lines, sent: pt.draft.sent });
    pt.history = pt.history.slice(0, 200);
    pt.draft = null;
    save();
    toast("Заявка сохранена в истории");
    location.hash = "#/";
  }

  // --- Отправка поставщику ---

  function renderSend(supId) {
    var g = draftGroups().filter(function (x) { return x.sup.id === supId; })[0];
    if (!g) { location.hash = "#/review"; return; }
    var text = messageText(g, pt.draft.created), sent = !!pt.draft.sent[supId];
    var digits = String(g.sup.phone || "").replace(/\D/g, "");
    var h = top(g.sup.name, "#/review", "") +
      (g.sup.phone || g.sup.contact ? '<p class="hint" style="margin:-6px 0 12px">' + esc([g.sup.contact, phonePretty(g.sup.phone)].filter(Boolean).join(" · ")) + "</p>" : "") +
      '<label class="label" for="msg">Текст сообщения, можно поправить перед отправкой</label><div class="gap" style="height:6px"></div>' +
      '<textarea id="msg" class="message">' + esc(text) + "</textarea><div class=\"gap\"></div>" +
      '<button class="btn" id="share">' + ICON_SHARE + "Отправить…</button><div class=\"gap\"></div>" +
      '<div class="row2">' +
      '<a class="btn ghost small" id="tg" href="#">Telegram</a>' +
      '<button class="btn ghost small" id="copy">Скопировать</button>' +
      (digits ? '<a class="btn ghost small" href="tel:+' + digits + '">Позвонить</a>' : "") + "</div>" +
      '<label class="check"><input type="checkbox" id="sent"' + (sent ? " checked" : "") + "> Отметить как отправленное</label>";
    app.innerHTML = h;
    var msg = document.getElementById("msg");
    function markSent(v) {
      if (v) pt.draft.sent[supId] = new Date().toISOString(); else delete pt.draft.sent[supId];
      save();
      document.getElementById("sent").checked = !!v;
    }
    document.getElementById("share").onclick = function () {
      if (navigator.share) {
        navigator.share({ text: msg.value }).then(function () { markSent(true); toast("Отмечено как отправленное"); }, function () {});
      } else {
        copyText(msg.value).then(function (ok) { toast(ok ? "Текст скопирован, вставьте его в мессенджер" : "Не получилось скопировать"); });
      }
    };
    document.getElementById("copy").onclick = function () {
      copyText(msg.value).then(function (ok) { toast(ok ? "Текст скопирован" : "Не получилось скопировать"); });
    };
    document.getElementById("tg").onclick = function (e) {
      // Открывает Telegram с готовым текстом: остаётся выбрать чат поставщика.
      e.preventDefault();
      markSent(true);
      copyText(msg.value);
      location.href = "tg://msg?text=" + encodeURIComponent(msg.value);
    };
    document.getElementById("sent").onchange = function (e) { markSent(e.target.checked); };
  }

  // --- История ---

  function renderHistory() {
    app.innerHTML = top("Прошлые заявки", "#/") +
      (pt.history.length ? '<div class="list">' + pt.history.map(historyRow).join("") + "</div>" : '<div class="empty">Пока пусто</div>');
  }

  function orderGroups(o) {
    var map = {}, out = [];
    o.lines.forEach(function (l) {
      if (!map[l.supId]) { map[l.supId] = { sup: { id: l.supId, name: l.supName, phone: l.phone }, lines: [] }; out.push(map[l.supId]); }
      map[l.supId].lines.push(l);
    });
    return out;
  }

  function renderOrder(id) {
    var o = pt.history.filter(function (x) { return x.id === id; })[0];
    if (!o) { location.hash = "#/history"; return; }
    var groups = orderGroups(o);
    var h = top("Заявка " + dayMonth(o.created), "#/", "");
    groups.forEach(function (g, i) {
      var sent = o.sent && o.sent[g.sup.id];
      h += '<div class="card"><div class="sup-head"><div class="t">' + esc(g.sup.name) + '</div><div class="status' + (sent ? " ok" : "") + '">' +
        (sent ? "Отправлено ✓" : "Не отправлено") + '</div></div><div class="lines">' +
        g.lines.map(function (l) { return esc(l.name) + " — " + num(l.qty) + " " + esc(l.unit) + (l.left ? ' <span class="label">(остаток ' + esc(l.left) + ")</span>" : ""); }).join("<br>") +
        '</div><div class="gap"></div><button class="btn ghost small" data-copy="' + i + '">Скопировать текст</button></div>';
    });
    h += '<div class="gap"></div><button class="btn ghost" id="excel">Выгрузить в Excel</button><div class="gap"></div>' +
      '<button class="btn" id="repeat">Повторить заявку</button>' +
      '<p class="hint">Создаст новую заявку с теми же количествами, их можно будет поправить.</p>' +
      '<button class="danger-link" id="del">Удалить из истории</button>';
    app.innerHTML = h;
    app.querySelectorAll("[data-copy]").forEach(function (b) {
      b.onclick = function () {
        copyText(messageText(groups[Number(b.dataset.copy)], o.created)).then(function (ok) { toast(ok ? "Текст скопирован" : "Не получилось скопировать"); });
      };
    });
    document.getElementById("excel").onclick = function () { shareExcel(exportRows(false, o), o.created); };
    document.getElementById("repeat").onclick = function () {
      if (pt.draft && filledCount() && !confirm("Заменить текущий черновик этой заявкой?")) return;
      var entries = {};
      o.lines.forEach(function (l) { if (l.itemId) entries[l.itemId] = { left: "", qty: l.qty }; });
      newDraft(entries);
    };
    document.getElementById("del").onclick = function () {
      if (!confirm("Удалить эту заявку из истории?")) return;
      pt.history = pt.history.filter(function (x) { return x.id !== id; });
      save();
      location.hash = "#/";
    };
  }

  // --- Справочник ---

  function renderCatalog() {
    var h = '<div class="hero"><div><h1>Справочник</h1></div></div>' + pointChips() +
      '<p class="hint" style="margin:-8px 0 14px">' + suppliersNom(pt.catalog.length) + " · " + positions(totalItems()) + "</p>";
    pt.catalog.forEach(function (s) {
      var digits = String(s.phone || "").replace(/\D/g, "");
      h += '<details class="card cat-sup"><summary><div><div class="t" style="font-weight:600">' + esc(s.name) + '</div><div class="label">' +
        esc([s.contact, phonePretty(s.phone)].filter(Boolean).join(" · ") || "нет контакта") + '</div></div><span class="label">' + s.items.length + " поз. ›</span></summary>" +
        '<div class="row2" style="margin-top:8px">' +
        (digits ? '<a class="btn ghost small" href="tel:+' + digits + '">Позвонить</a>' : "") +
        '<a class="btn ghost small" href="#/sup/' + esc(s.id) + '">Изменить</a></div>' +
        '<div class="items">' + s.items.map(function (it) {
          return "<div>" + esc(it.name) + "<span>" + esc(it.cat ? it.cat + " · " : "") + esc(it.unit) + "</span></div>";
        }).join("") + "</div></details>";
    });
    h += '<div class="gap"></div><button class="btn ghost" id="add-sup">+ Добавить поставщика</button><div class="gap"></div>' + importButton(pt.catalog.length ? "Загрузить бланк заново из Excel" : "Загрузить бланк из Excel", !!pt.catalog.length) +
      '<p class="hint">Новый бланк заменит справочник. Прошлые заявки останутся.</p>';
    app.innerHTML = h;
    bindImport();
    bindPointChips();
    var add = document.getElementById("add-sup");
    if (add) add.onclick = addSupplier;
  }

  // --- Загрузка бланка и правка поставщика ---

  function importButton(label, ghost) {
    return '<label class="btn' + (ghost ? " ghost" : "") + '" style="cursor:pointer">' + esc(label) +
      '<input type="file" id="xlsx" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="position:absolute;left:-9999px"></label>';
  }

  // Новый бланк для точки: черновик сохраняется, кроме позиций, которых в бланке больше нет.
  function applyCatalog(x, catalog) {
    x.catalog = catalog;
    if (!x.draft) return;
    var ids = {};
    catalog.forEach(function (s) { ids[s.id] = 1; s.items.forEach(function (it) { ids[it.id] = 1; }); });
    Object.keys(x.draft.entries).forEach(function (k) { if (!ids[k]) delete x.draft.entries[k]; });
    Object.keys(x.draft.sent).forEach(function (k) { if (!ids[k]) delete x.draft.sent[k]; });
  }

  function bindImport() {
    var input = document.getElementById("xlsx");
    if (!input) return;
    input.onchange = function () {
      var file = input.files && input.files[0];
      input.value = "";
      if (!file) return;
      if (pt.catalog.length && !confirm("Заменить справочник данными из файла «" + file.name + "»?")) return;
      toast("Читаю файл…");
      window.readBlank(file).then(function (catalog) {
        applyCatalog(pt, catalog);
        save();
        ui.sup = null;
        toast("Загружено: " + suppliersNom(catalog.length) + ", " + positions(totalItems()));
        route();
      }).catch(function (e) {
        toast("Не получилось: " + (e && e.message ? e.message : "файл не читается"));
      });
    };
  }

  var UNITS = ["шт", "л", "кг", "уп", "место", "кега"];

  function cleanDraftOf(ids) {
    if (!pt.draft) return;
    ids.forEach(function (k) { delete pt.draft.entries[k]; delete pt.draft.sent[k]; });
  }

  function renderSupplier(id) {
    var s = supplier(id);
    if (!s) { location.hash = "#/catalog"; return; }
    var cat = null, items = "";
    s.items.forEach(function (it) {
      if (it.cat !== cat) { cat = it.cat; if (cat) items += '<div class="cat">' + esc(cat) + "</div>"; }
      items += '<a class="edit-row" href="#/item/' + esc(s.id) + "/" + esc(it.id) + '"><span>' + esc(it.name) +
        "</span><small>" + esc(it.unit) + " ›</small></a>";
    });
    app.innerHTML = top("Поставщик", "#/catalog") +
      '<div class="card form">' +
      '<label class="label" for="f-name">Название</label><input id="f-name" class="search" value="' + esc(s.name) + '">' +
      '<label class="label" for="f-contact">Контакт</label><input id="f-contact" class="search" placeholder="Имя менеджера" value="' + esc(s.contact) + '">' +
      '<label class="label" for="f-phone">Телефон</label><input id="f-phone" class="search" type="tel" placeholder="8 900 000-00-00" value="' + esc(phonePretty(s.phone)) + '">' +
      '<button class="btn small" id="f-save">Сохранить</button></div>' +
      '<div class="section-title"><h2>Позиции (' + s.items.length + ")</h2></div>" +
      '<a class="btn ghost small" href="#/item/' + esc(s.id) + '/new">+ Добавить позицию</a>' +
      '<div class="edit-list">' + (items || '<div class="empty">Позиций пока нет</div>') + "</div>" +
      '<button class="danger-link" id="f-del">Удалить поставщика</button>';
    document.getElementById("f-save").onclick = function () {
      var name = document.getElementById("f-name").value.trim();
      if (!name) { toast("Название не может быть пустым"); return; }
      var d = document.getElementById("f-phone").value.replace(/\D/g, "");
      s.name = name;
      s.contact = document.getElementById("f-contact").value.trim();
      s.phone = d.length === 11 ? "+7" + d.slice(1) : (d.length === 10 ? "+7" + d : "");
      save();
      toast("Сохранено");
    };
    document.getElementById("f-del").onclick = function () {
      if (!confirm("Удалить поставщика «" + s.name + "» и все его позиции (" + s.items.length + ")?")) return;
      cleanDraftOf([s.id].concat(s.items.map(function (it) { return it.id; })));
      pt.catalog = pt.catalog.filter(function (x) { return x.id !== s.id; });
      save();
      toast("Поставщик удалён");
      location.hash = "#/catalog";
    };
  }

  function addSupplier() {
    var s = { id: "s" + uid(), name: "Новый поставщик", contact: "", phone: "", items: [] };
    pt.catalog.push(s);
    save();
    location.hash = "#/sup/" + s.id;
  }

  function renderItem(supId, itemId) {
    var s = supplier(supId);
    if (!s) { location.hash = "#/catalog"; return; }
    var isNew = itemId === "new";
    var it = isNew ? { name: "", cat: (s.items[s.items.length - 1] || {}).cat || "", unit: "шт" }
      : s.items.filter(function (x) { return x.id === itemId; })[0];
    if (!it) { location.hash = "#/sup/" + supId; return; }
    var cats = {};
    s.items.forEach(function (x) { if (x.cat) cats[x.cat] = 1; });
    var units = UNITS.slice();
    if (units.indexOf(it.unit) < 0) units.push(it.unit);
    app.innerHTML = top(isNew ? "Новая позиция" : "Позиция", "#/sup/" + supId, s.name) +
      '<div class="card form">' +
      '<label class="label" for="i-name">Название</label><input id="i-name" class="search" placeholder="Например: Сироп ваниль" value="' + esc(it.name) + '">' +
      '<label class="label" for="i-cat">Категория</label><input id="i-cat" class="search" list="i-cats" placeholder="Например: Сиропы" value="' + esc(it.cat) + '">' +
      '<datalist id="i-cats">' + Object.keys(cats).map(function (c) { return '<option value="' + esc(c) + '">'; }).join("") + "</datalist>" +
      '<span class="label">Единица</span><div class="units">' + units.map(function (u) {
        return '<button type="button" class="chip' + (u === it.unit ? " on" : "") + '" data-u="' + esc(u) + '">' + esc(u) + "</button>";
      }).join("") + '</div><input id="i-unit" class="search" placeholder="или впишите свою" value="' + esc(it.unit) + '">' +
      '<button class="btn small" id="i-save">' + (isNew ? "Добавить" : "Сохранить") + "</button></div>" +
      (isNew ? "" : '<button class="danger-link" id="i-del">Удалить позицию</button>');
    var unitInput = document.getElementById("i-unit");
    app.querySelector(".units").onclick = function (e) {
      var b = e.target.closest("[data-u]"); if (!b) return;
      unitInput.value = b.dataset.u;
      app.querySelectorAll(".units .chip").forEach(function (c) { c.classList.toggle("on", c === b); });
    };
    document.getElementById("i-save").onclick = function () {
      var name = document.getElementById("i-name").value.trim().replace(/\s+/g, " ");
      if (!name) { toast("Впишите название"); return; }
      var cat = document.getElementById("i-cat").value.trim().replace(/\s+/g, " ");
      var unit = unitInput.value.trim() || "шт";
      if (isNew) {
        var item = { id: "i" + uid(), name: name, cat: cat, unit: unit }, at = -1;
        s.items.forEach(function (x, k) { if (x.cat === cat) at = k; });
        if (at >= 0) s.items.splice(at + 1, 0, item); else s.items.push(item);
      } else {
        var oldCat = it.cat;
        it.name = name; it.unit = unit; it.cat = cat;
        if (cat !== oldCat) {
          // Позиция переехала в другую категорию: ставим её к своим.
          s.items.splice(s.items.indexOf(it), 1);
          var pos = -1;
          s.items.forEach(function (x, k) { if (x.cat === cat) pos = k; });
          if (pos >= 0) s.items.splice(pos + 1, 0, it); else s.items.push(it);
        }
      }
      save();
      toast(isNew ? "Позиция добавлена" : "Сохранено");
      location.hash = "#/sup/" + supId;
    };
    var del = document.getElementById("i-del");
    if (del) del.onclick = function () {
      if (!confirm("Удалить позицию «" + it.name + "»?")) return;
      s.items = s.items.filter(function (x) { return x.id !== it.id; });
      cleanDraftOf([it.id]);
      save();
      toast("Позиция удалена");
      location.hash = "#/sup/" + supId;
    };
  }

  // --- Точки (подразделения) ---

  function pointChips() {
    return '<div class="chips points" id="points">' + db.points.map(function (x) {
      var n = x.draft ? Object.keys(x.draft.entries).filter(function (k) { return x.draft.entries[k].qty > 0; }).length : 0;
      return '<button class="chip' + (x.id === pt.id ? " on" : "") + '" data-p="' + esc(x.id) + '">' + esc(x.name) + (n ? " · " + n : "") + "</button>";
    }).join("") + '<a class="chip" href="#/points">Точки…</a></div>';
  }

  function bindPointChips() {
    var el = document.getElementById("points");
    if (!el) return;
    el.onclick = function (e) {
      var b = e.target.closest("[data-p]"); if (!b) return;
      if (b.dataset.p !== pt.id) { switchPoint(b.dataset.p); route(); }
    };
  }

  function pointNameFromFile(fileName) {
    var n = fileName.replace(/\.xlsx$/i, "").replace(/^заявка[\s_-]*/i, "").replace(/[_]+/g, " ").trim();
    return n || "Новая точка";
  }

  function renderPoints() {
    var h = top("Точки", "#/") +
      '<p class="hint" style="margin:-6px 0 14px">У каждой точки свой бланк, свои заявки и история.</p><div class="list">';
    db.points.forEach(function (x) {
      var items = x.catalog.reduce(function (n, s) { return n + s.items.length; }, 0);
      h += '<div class="card"><div class="sup-head"><div><div class="t">' + esc(x.name) + (x.id === pt.id ? ' <span class="status ok">· выбрана</span>' : "") +
        '</div><div class="label">' + (x.catalog.length ? suppliersNom(x.catalog.length) + " · " + positions(items) : "бланк не загружен") +
        (x.history.length ? " · заявок: " + x.history.length : "") + "</div></div></div>" +
        '<div class="row2" style="margin-top:10px">' +
        '<button class="btn ghost small" data-rename="' + esc(x.id) + '">Переименовать</button>' +
        '<button class="btn ghost small" data-del="' + esc(x.id) + '">Удалить</button></div>' +
        (x.id === pt.id ? "" : '<div class="gap" style="height:8px"></div><button class="btn small" data-open="' + esc(x.id) + '">Открыть</button>') + "</div>";
    });
    h += '</div><div class="gap"></div><button class="btn ghost" id="add-point">+ Добавить точку</button><div class="gap"></div>' +
      '<label class="btn" style="cursor:pointer">Добавить точки из файлов Excel' +
      '<input type="file" id="xlsx-many" multiple accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="position:absolute;left:-9999px"></label>' +
      '<p class="hint">Можно выбрать сразу несколько бланков: каждый файл станет отдельной точкой, название возьмётся из имени файла («Заявка Кухня.xlsx» → «Кухня»). Если такая точка уже есть, у неё обновится бланк.</p>';
    app.innerHTML = h;
    app.querySelectorAll("[data-rename]").forEach(function (b) {
      b.onclick = function () {
        var x = db.points.filter(function (p) { return p.id === b.dataset.rename; })[0];
        var name = prompt("Название точки", x.name);
        if (name && name.trim()) { x.name = name.trim(); save(); renderPoints(); }
      };
    });
    app.querySelectorAll("[data-del]").forEach(function (b) {
      b.onclick = function () {
        var x = db.points.filter(function (p) { return p.id === b.dataset.del; })[0];
        if (db.points.length === 1) { toast("Нельзя удалить последнюю точку"); return; }
        if (!confirm("Удалить точку «" + x.name + "» вместе с её бланком и историей заявок?")) return;
        db.points = db.points.filter(function (p) { return p.id !== x.id; });
        if (db.cur === x.id) switchPoint(db.points[0].id); else save();
        renderPoints();
      };
    });
    app.querySelectorAll("[data-open]").forEach(function (b) {
      b.onclick = function () { switchPoint(b.dataset.open); location.hash = "#/"; };
    });
    document.getElementById("add-point").onclick = function () {
      var name = prompt("Название новой точки", "");
      if (!name || !name.trim()) return;
      var x = newPoint(name.trim());
      db.points.push(x);
      switchPoint(x.id);
      location.hash = "#/";
    };
    var many = document.getElementById("xlsx-many");
    many.onchange = function () {
      var files = Array.prototype.slice.call(many.files || []);
      many.value = "";
      if (!files.length) return;
      toast("Читаю файлы: " + files.length);
      var added = [], updated = [], failed = [];
      // Единственную пустую точку (бланк ещё не загружали) заменим загруженными.
      var only = db.points.length === 1 && !db.points[0].catalog.length && !db.points[0].history.length ? db.points[0].id : null;
      files.reduce(function (chain, f) {
        return chain.then(function () {
          return window.readBlank(f).then(function (catalog) {
            var name = pointNameFromFile(f.name);
            var same = db.points.filter(function (x) { return x.name.toLowerCase() === name.toLowerCase() && x.id !== only; })[0];
            if (same) { applyCatalog(same, catalog); updated.push(same.name); return; }
            var x = newPoint(name);
            x.catalog = catalog;
            db.points.push(x);
            added.push(x.name);
          }, function () { failed.push(f.name); });
        });
      }, Promise.resolve()).then(function () {
        if (only && added.length) db.points = db.points.filter(function (x) { return x.id !== only; });
        if (!db.points.some(function (x) { return x.id === db.cur; })) db.cur = db.points[0].id;
        pt = point();
        save();
        toast((added.length ? "Добавлены точки: " + added.join(", ") : "Новых точек нет") +
          (updated.length ? ". Обновлён бланк: " + updated.join(", ") : "") +
          (failed.length ? ". Не прочитались: " + failed.join(", ") : ""));
        renderPoints();
      });
    };
  }

  // --- Выгрузка в Excel ---

  // Строки для Excel и номер поставщика у каждой строки (по нему объединяются ячейки).
  function exportRows(fromDraft, order) {
    var rows = [["Поставщик", "Контакт", "Категория", "Название продукции", "Ед.изм.", "Заявка", "Остаток"]], groups = [null];
    if (fromDraft) {
      pt.catalog.forEach(function (s) {
        var contact = [s.contact, phonePretty(s.phone)].filter(Boolean).join(", ");
        s.items.forEach(function (it) {
          var e = entry(it.id);
          rows.push([s.name, contact, it.cat, it.name, it.unit, e.qty > 0 ? e.qty : "", leftValue(e.left)]);
          groups.push(s.id);
        });
      });
    } else {
      order.lines.forEach(function (l) {
        rows.push([l.supName, phonePretty(l.phone), l.cat, l.name, l.unit, l.qty, leftValue(l.left)]);
        groups.push(l.supId);
      });
    }
    return { rows: rows, groups: groups };
  }


  function leftValue(v) {
    var t = String(v || "").trim();
    return /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : t;
  }

  function shareExcel(data, iso) {
    if (typeof window.makeXlsx !== "function") {
      toast("Приложение обновилось не до конца. Закройте его и откройте снова.");
      return;
    }
    var name = "Заявка " + pt.name.replace(/[\\/:*?"<>|]/g, " ") + " " + shortDate(iso) + ".xlsx";
    var blob, file = null;
    try {
      blob = window.makeXlsx(data.rows, {
        sheet: "Заявка", widths: [22, 22, 18, 40, 9, 9, 10], highlightCol: 5,
        // Поставщик и контакт — одна ячейка на поставщика, категория — одна ячейка на категорию внутри поставщика.
        groups: data.groups, mergeCols: [0, 1, 2], boldCol: 0
      });
      file = new File([blob], name, { type: blob.type });
    } catch (e) {
      toast("Не получилось сделать файл: " + (e && e.message ? e.message : "ошибка"));
      return;
    }
    // Меню «Поделиться» вызываем сразу в нажатии: иначе iPhone его не откроет.
    var canFiles = false;
    function can(f) { try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [f] })); } catch (e) { return false; } }
    canFiles = can(file);
    if (!canFiles) {
      // Некоторые телефоны не знают тип Excel: пробуем отдать файл как «просто файл».
      try { var alt = new File([blob], name, { type: "application/octet-stream" }); if (can(alt)) { file = alt; canFiles = true; } } catch (e) { /* остаёмся на запасном пути */ }
    }
    if (canFiles) {
      try {
        navigator.share({ files: [file] }).catch(function (e) {
          if (e && e.name === "AbortError") return; // человек сам закрыл меню
          offerDownload(blob, name);
        });
        return;
      } catch (e) { /* ниже — запасной путь */ }
    }
    offerDownload(blob, name);
  }

  // Запасной путь: экран со ссылкой на файл. Нажатие на ссылку открывает файл,
  // а дальше его можно отправить кнопкой «Поделиться» телефона.
  function offerDownload(blob, name) {
    var url = URL.createObjectURL(blob);
    var box = document.createElement("div");
    box.className = "sheet";
    box.innerHTML = '<div class="sheet-card"><div class="big" style="margin-top:0">Файл готов</div>' +
      '<p class="hint" style="margin:0 0 14px">' + esc(name) + "</p>" +
      '<a class="btn" href="' + url + '" download="' + esc(name) + '">Открыть файл</a><div class="gap"></div>' +
      '<button class="btn ghost" type="button">Закрыть</button></div>';
    var closed = false;
    function close() {
      if (closed) return;
      closed = true;
      if (box.parentNode) box.parentNode.removeChild(box);
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    }
    box.querySelector("button").onclick = close;
    box.onclick = function (e) { if (e.target === box) close(); };
    // Нажали «Открыть файл»: окно больше не нужно, убираем его сразу, чтобы при возврате в приложение оно не висело.
    box.querySelector("a").addEventListener("click", function () { setTimeout(close, 300); });
    document.body.appendChild(box);
  }


  window.addEventListener("hashchange", function () { route(); window.scrollTo(0, 0); });
  window.addEventListener("storage", function (e) { if (e.key === KEY) { db = load(); pt = point(); route(); } });
  route();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
