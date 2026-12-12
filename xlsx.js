/* Чтение бланка заявки из .xlsx прямо в браузере, без сервера и без сторонних библиотек.
   readXlsx(file) → Promise<строки первого листа: массив массивов текстов>
   parseBlank(rows) → Promise<справочник: [{id, name, contact, phone, items:[{id, cat, name, unit}]}]> */
(function () {
  "use strict";

  // --- zip ---
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  function unzipEntries(buf) {
    var b = new Uint8Array(buf), eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
      if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("Это не файл Excel (.xlsx)");
    var n = u16(b, eocd + 10), p = u32(b, eocd + 16), out = {};
    for (var k = 0; k < n; k++) {
      if (u32(b, p) !== 0x02014b50) throw new Error("Файл повреждён");
      var method = u16(b, p + 10), csize = u32(b, p + 20), nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32);
      var local = u32(b, p + 42);
      var name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
      var start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
      out[name] = { method: method, data: b.subarray(start, start + csize) };
      p += 46 + nlen + xlen + clen;
    }
    return out;
  }

  function inflate(entry) {
    if (entry.method === 0) return Promise.resolve(new TextDecoder().decode(entry.data));
    if (entry.method !== 8) return Promise.reject(new Error("Неизвестное сжатие в файле"));
    if (typeof DecompressionStream === "undefined") {
      return Promise.reject(new Error("Телефон не умеет открывать Excel: обновите iOS до 16.4 или новее"));
    }
    var stream = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(stream).text();
  }

  function xml(text) { return new DOMParser().parseFromString(text, "application/xml"); }
  function byTag(node, tag) { return Array.prototype.slice.call(node.getElementsByTagNameNS("*", tag)); }
  function textOf(node) {
    // Текст ячейки или общей строки: все <t> внутри, кроме фонетических подсказок <rPh>.
    return byTag(node, "t").filter(function (t) { return t.parentNode.localName !== "rPh"; })
      .map(function (t) { return t.textContent; }).join("");
  }
  function colIndex(ref) {
    var m = /^([A-Z]+)/.exec(ref || ""), n = 0;
    if (!m) return -1;
    for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  }

  function readXlsx(file) {
    return file.arrayBuffer().then(function (buf) {
      var z = unzipEntries(buf);
      function get(name) { return z[name] ? inflate(z[name]) : Promise.resolve(null); }
      return Promise.all([get("xl/workbook.xml"), get("xl/_rels/workbook.xml.rels"), get("xl/sharedStrings.xml")]).then(function (r) {
        if (!r[0]) throw new Error("В файле нет листов Excel");
        var sheetPath = "xl/worksheets/sheet1.xml";
        var first = byTag(xml(r[0]), "sheet")[0];
        if (first && r[1]) {
          var rid = first.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || first.getAttribute("r:id");
          byTag(xml(r[1]), "Relationship").forEach(function (rel) {
            if (rel.getAttribute("Id") === rid) {
              var t = rel.getAttribute("Target").replace(/^\//, "");
              sheetPath = t.indexOf("xl/") === 0 ? t : "xl/" + t;
            }
          });
        }
        var shared = r[2] ? byTag(xml(r[2]), "si").map(textOf) : [];
        return get(sheetPath).then(function (sheetXml) {
          if (!sheetXml) throw new Error("Не нашёлся первый лист");
          var rows = [];
          byTag(xml(sheetXml), "row").forEach(function (row) {
            var ri = Number(row.getAttribute("r")) - 1, cells = [];
            byTag(row, "c").forEach(function (c) {
              var ci = colIndex(c.getAttribute("r")), t = c.getAttribute("t"), v = byTag(c, "v")[0], val = "";
              if (t === "s" && v) val = shared[Number(v.textContent)] || "";
              else if (t === "inlineStr") val = textOf(c);
              else if (v) val = v.textContent;
              if (ci >= 0) cells[ci] = val;
            });
            rows[ri] = cells;
          });
          for (var i = 0; i < rows.length; i++) rows[i] = rows[i] || [];
          return rows;
        });
      });
    });
  }

  // --- бланк ---
  function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }

  // Короткий устойчивый код: у позиции тот же id после повторной загрузки того же бланка.
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  var PHONE = /(?:\+7|8)[\s\-()]*\d(?:[\s\-()]*\d){9}/g;
  function normPhone(p) {
    var d = p.replace(/\D/g, "");
    return d.length === 11 ? "+7" + d.slice(1) : "";
  }

  // Частые имена: «Стимул Мария» → поставщик «Стимул», контакт «Мария».
  var NAMES = ("Александр Александра Алексей Алёна Алена Алина Анастасия Анатолий Андрей Анна Антон Артём Артем Борис Вадим Валентина " +
    "Валерий Валерия Василий Вера Виктор Виктория Виталий Владимир Владислав Галина Георгий Глеб Григорий Дарья Денис Диана Дмитрий " +
    "Евгений Евгения Егор Екатерина Елена Елизавета Иван Игорь Илья Инна Ирина Кирилл Константин Кристина Ксения Лариса Леонид Лилия " +
    "Любовь Людмила Максим Маргарита Марина Мария Михаил Надежда Наталья Наталия Никита Николай Нина Оксана Олег Ольга Павел Полина " +
    "Роман Руслан Светлана Семён Семен Сергей Станислав Степан Тамара Татьяна Тимур Фёдор Федор Юлия Юрий Яна Ярослав").split(" ");

  // «Julius Mienl     Вадим     89833213740» → название, контакт, телефон.
  function splitSupplier(raw) {
    var text = String(raw || "");
    var phones = (text.match(PHONE) || []).map(normPhone).filter(Boolean);
    var rest = text.replace(PHONE, "  ").replace(/\n/g, "  ");
    var parts = rest.split(/\s{2,}|\s*[,;]\s*/).map(clean).filter(Boolean);
    var name = parts.shift() || clean(text);
    var words = name.split(" "), moved = [];
    while (words.length > 1 && NAMES.indexOf(words[words.length - 1]) >= 0) moved.unshift(words.pop());
    if (moved.length) { name = words.join(" "); parts.unshift(moved.join(" ")); }
    var contact = parts.concat(phones.slice(1).map(function (p) {
      return "8 " + p.slice(2, 5) + " " + p.slice(5, 8) + "-" + p.slice(8, 10) + "-" + p.slice(10);
    })).join(", ");
    return { name: name, contact: contact, phone: phones[0] || "" };
  }

  function findColumns(rows) {
    for (var r = 0; r < Math.min(rows.length, 10); r++) {
      var row = rows[r].map(function (c) { return clean(c).toLowerCase(); }), cols = {};
      row.forEach(function (c, i) {
        if (c.indexOf("поставщик") === 0) cols.sup = i;
        else if (c.indexOf("категор") === 0) cols.cat = i;
        else if (c.indexOf("назван") === 0 || c.indexOf("наименован") === 0 || c.indexOf("продукц") >= 0) cols.name = i;
        else if (c.indexOf("ед") === 0) cols.unit = i;
      });
      if (cols.sup != null && cols.name != null) return { header: r, cols: cols };
    }
    return { header: 0, cols: { sup: 0, cat: 1, name: 2, unit: 3 } };
  }

  function parseBlank(rows) {
    var f = findColumns(rows), c = f.cols, out = [], sup = null, cat = "";
    for (var r = f.header + 1; r < rows.length; r++) {
      var row = rows[r], s = clean(row[c.sup]), name = clean(row[c.name]);
      if (s) {
        var info = splitSupplier(row[c.sup]);
        var sid = "s" + hash(info.name + "|" + info.contact + "|" + out.length);
        sup = { id: sid, name: info.name, contact: info.contact, phone: info.phone, items: [] };
        out.push(sup);
        cat = "";
      }
      if (c.cat != null && clean(row[c.cat])) cat = clean(row[c.cat]);
      if (!name) continue;
      if (!sup) { sup = { id: "s0", name: "Без поставщика", contact: "", phone: "", items: [] }; out.push(sup); }
      sup.items.push({ id: "i" + hash(sup.name + "|" + name), cat: cat, name: name, unit: clean(row[c.unit]) || "шт" });
    }
    out = out.filter(function (s) { return s.items.length; });
    var seen = {};
    out.forEach(function (s) {
      while (seen[s.id]) s.id += "x";
      seen[s.id] = 1;
      s.items.forEach(function (it) { while (seen[it.id]) it.id += "x"; seen[it.id] = 1; });
    });
    if (!out.length) throw new Error("В файле не нашлось позиций. Нужны колонки «Поставщик» и «Название продукции».");
    return out;
  }

  window.readBlank = function (file) { return readXlsx(file).then(parseBlank); };
  window._blankTest = { splitSupplier: splitSupplier };
})();
