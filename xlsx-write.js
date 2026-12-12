/* Создание .xlsx прямо в браузере, без библиотек и без интернета.
   makeXlsx(rows, {sheet, widths, highlightCol, groups, mergeCols, boldCol}) → Blob.
   Первая строка — заголовок (жирный, закреплён). Числа пишутся числами, остальное текстом.
   Строки, где в highlightCol есть значение, выделяются.
   mergeCols: колонки, где одинаковые значения подряд (внутри одной группы из groups) сливаются в одну ячейку.
   Первая из mergeCols сливается по всей группе. */
(function () {
  "use strict";

  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // Zip без сжатия: Excel и Numbers такие открывают, а код остаётся простым.
  function zip(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    function h16(v) { return [v & 255, (v >>> 8) & 255]; }
    function h32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
      var common = [].concat(h16(20), h16(0x0800), h16(0), h16(0), h16(0x21), h32(crc), h32(data.length), h32(data.length), h16(name.length), h16(0));
      var local = new Uint8Array([].concat(h32(0x04034b50), common));
      parts.push(local, name, data);
      central.push(new Uint8Array([].concat(h32(0x02014b50), h16(20), common, h16(0), h16(0), h16(0), h32(0), h32(offset))), name);
      offset += local.length + name.length + data.length;
    });
    var csize = central.reduce(function (n, p) { return n + p.length; }, 0);
    var end = new Uint8Array([].concat(h32(0x06054b50), h16(0), h16(0), h16(files.length), h16(files.length), h32(csize), h32(offset), h16(0)));
    return new Blob(parts.concat(central, [end]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  function x(s) {
    return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function col(i) { var s = ""; i++; while (i) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - 1 - m) / 26; } return s; }

  window.makeXlsx = function (rows, opt) {
    opt = opt || {};
    var hl = opt.highlightCol, mcols = opt.mergeCols || [], groups = opt.groups || [];
    // Диапазоны слияния: для каждой колонки ищем подряд идущие строки с тем же значением и той же группой.
    var merges = [], covered = {};
    mcols.forEach(function (c, k) {
      var start = 1;
      for (var r = 1; r <= rows.length; r++) {
        var same = r < rows.length && groups[r] === groups[start] &&
          (k === 0 || String(rows[r][c]) === String(rows[start][c]));
        if (same) continue;
        if (r - 1 > start) {
          merges.push(col(c) + (start + 1) + ":" + col(c) + r);
          for (var q = start + 1; q < r; q++) covered[q + ":" + c] = 1;
        }
        start = r;
      }
    });
    var isM = {};
    mcols.forEach(function (c) { isM[c] = 1; });
    var sheetRows = rows.map(function (row, r) {
      // Стили: 1 — заголовок, 2 — выделенная строка (есть заявка), 0 — обычная,
      // 3 — объединяемая колонка (по центру по высоте), 4 — то же жирным.
      var rowStyle = r === 0 ? 1 : (hl != null && row[hl] !== "" && row[hl] != null ? 2 : 0);
      var cells = row.map(function (v, c) {
        var style = rowStyle;
        if (r > 0 && isM[c]) { style = c === opt.boldCol ? 4 : 3; if (covered[r + ":" + c]) v = ""; }
        var ref = col(c) + (r + 1), s = style ? ' s="' + style + '"' : "";
        if (v === "" || v == null) return '<c r="' + ref + '"' + s + "/>";
        if (typeof v === "number" && isFinite(v)) return '<c r="' + ref + '"' + s + "><v>" + v + "</v></c>";
        return '<c r="' + ref + '"' + s + ' t="inlineStr"><is><t xml:space="preserve">' + x(v) + "</t></is></c>";
      }).join("");
      return '<row r="' + (r + 1) + '">' + cells + "</row>";
    }).join("");
    var cols = (opt.widths || []).map(function (w, i) {
      return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
    }).join("");
    var NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    var REL = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    var sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet ' + NS + " " + REL + ">" +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      (cols ? "<cols>" + cols + "</cols>" : "") + "<sheetData>" + sheetRows + "</sheetData>" +
      (rows[0] ? '<autoFilter ref="A1:' + col(rows[0].length - 1) + rows.length + '"/>' : "") +
      (merges.length ? '<mergeCells count="' + merges.length + '">' + merges.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join("") + "</mergeCells>" : "") +
      "</worksheet>";
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet ' + NS + ">" +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFDCE7FB"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF4CE"/></patternFill></fill></fills>' +
      '<borders count="2"><border/><border><left style="thin"><color rgb="FFC8CDD5"/></left><right style="thin"><color rgb="FFC8CDD5"/></right>' +
      '<top style="thin"><color rgb="FFC8CDD5"/></top><bottom style="thin"><color rgb="FFC8CDD5"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>' +
      '<cellXfs count="5"><xf borderId="1" applyBorder="1"/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
      '<xf fillId="3" borderId="1" applyFill="1" applyBorder="1"/>' +
      '<xf borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
      '<xf fontId="1" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    return zip([
      { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
      { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ' + NS + " " + REL + ">" +
        '<sheets><sheet name="' + x((opt.sheet || "Лист1").slice(0, 31)) + '" sheetId="1" r:id="rId1"/></sheets>' +
        (rows[0] ? '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'' + x((opt.sheet || "Лист1").slice(0, 31)) + "'!$A$1:$" + col(rows[0].length - 1) + "$" + rows.length + "</definedName></definedNames>" : "") +
        "</workbook>" },
      { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: "xl/worksheets/sheet1.xml", data: sheet },
      { name: "xl/styles.xml", data: styles }
    ]);
  };
})();
