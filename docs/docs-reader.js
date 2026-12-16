/* Zero-dependency Markdown reader: escape first, then build a small safe HTML subset. */
window.MEMLOOM_DOC_RENDERER = (function () {
  "use strict";

  var GITHUB_BASE = "https://github.com/hongmaple0820/memloom/blob/main/";
  var RAW_BASE = "https://raw.githubusercontent.com/hongmaple0820/memloom/main/";

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function slugify(text) {
    return String(text || "")
      .toLowerCase()
      .trim()
      .replace(/[`*_~]/g, "")
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function safeUrl(raw, options) {
    var url = String(raw || "").trim();
    if (!url) return "";
    var lower = url.toLowerCase();
    // 协议白名单：任何脚本协议都不允许进入 href/src。
    if (/^(javascript|data|vbscript|file):/.test(lower)) return "";
    if (/^(https?:|mailto:|#)/.test(lower)) return url;
    if (/^\.\.?\//.test(url) || /^[\w./-]+\.(md|svg|png|jpe?g|gif|webp)(\b|$)/i.test(url)) {
      return resolveRelative(url, options);
    }
    return "";
  }

  function resolveRelative(raw, options) {
    var opts = options || {};
    var clean = String(raw || "").replace(/^\.\.?\//, "");
    if (opts.slugForPath) {
      var pathOnly = clean.split("#")[0];
      var slug = opts.slugForPath(pathOnly);
      if (slug) {
        var fragment = clean.indexOf("#") >= 0 ? clean.slice(clean.indexOf("#")) : "";
        return "#doc/" + slug + fragment;
      }
    }
    if (/\.(svg|png|jpe?g|gif|webp)$/i.test(clean)) {
      if (clean.indexOf("docs/assets/") === 0) return "./assets/" + clean.slice("docs/assets/".length);
      if (clean.indexOf("docs/screenshots/") === 0) return "./screenshots/" + clean.slice("docs/screenshots/".length);
      if (clean.indexOf("assets/") === 0) return "./" + clean;
      return RAW_BASE + clean.replace(/^docs\//, "");
    }
    return GITHUB_BASE + clean.replace(/^docs\//, "");
  }

  function inline(text, options) {
    // 先转义所有输入，再只把白名单语法转成标签；原始 HTML 永远不会被执行。
    var out = escapeHtml(text);
    out = out.replace(/`([^`]+)`/g, function (_, code) {
      return "<code>" + code + "</code>";
    });
    out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, function (_, alt, src) {
      var url = safeUrl(unescapeAttr(src), options);
      if (!url) return escapeHtml(alt || "");
      return '<img src="' + escapeHtml(url) + '" alt="' + alt + '" />';
    });
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, label, href) {
      var url = safeUrl(unescapeAttr(href), options);
      if (!url) return label;
      var external = /^https?:/i.test(url);
      return '<a href="' + escapeHtml(url) + '"' + (external ? ' target="_blank" rel="noopener"' : "") + ">" + label + "</a>";
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    return out;
  }

  function unescapeAttr(value) {
    return String(value || "")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
  }

  function isTableDivider(line) {
    return /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && /-/.test(line);
  }

  function cells(line) {
    return String(line).replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map(function (c) {
      return c.trim();
    });
  }

  function renderMarkdown(markdown, options) {
    var opts = options || {};
    var lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
    var parts = [];
    var headings = [];
    var i = 0;

    function addHeading(level, text) {
      var id = slugify(text);
      var index = headings.length;
      headings.push({ level: level, text: text, id: id, index: index });
      // data-heading-index 与检索索引的 headingIndex 对齐，搜索结果据此精确定位标题（标题 slug 可能重复）。
      return '<h' + level + ' id="' + escapeHtml(id) + '" data-heading-index="' + index + '">' + inline(text, opts) + "</h" + level + ">";
    }

    while (i < lines.length) {
      var line = lines[i];

      if (/^```/.test(line.trim())) {
        var codeLines = [];
        i += 1;
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i += 1;
        }
        i += 1;
        var code = codeLines.join("\n");
        parts.push(
          '<pre class="code doc-code"><button class="btn-copy" type="button" data-copy="' +
            escapeHtml(code) +
            '">Copy</button><code>' +
            escapeHtml(code) +
            "</code></pre>"
        );
        continue;
      }

      var heading = /^(#{1,6})\s+(.+)$/.exec(line);
      if (heading) {
        parts.push(addHeading(heading[1].length, heading[2]));
        i += 1;
        continue;
      }

      if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
        parts.push("<hr />");
        i += 1;
        continue;
      }

      if (/^>\s?/.test(line)) {
        var quote = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quote.push(lines[i].replace(/^>\s?/, ""));
          i += 1;
        }
        parts.push("<blockquote>" + inline(quote.join(" "), opts) + "</blockquote>");
        continue;
      }

      if (line.indexOf("|") >= 0 && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        var head = cells(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf("|") >= 0 && lines[i].trim()) {
          rows.push(cells(lines[i]));
          i += 1;
        }
        var table = '<table class="grid-table"><thead><tr>';
        for (var h = 0; h < head.length; h++) table += "<th>" + inline(head[h], opts) + "</th>";
        table += "</tr></thead><tbody>";
        for (var r = 0; r < rows.length; r++) {
          table += "<tr>";
          for (var c = 0; c < head.length; c++) table += "<td>" + inline(rows[r][c] || "", opts) + "</td>";
          table += "</tr>";
        }
        parts.push(table + "</tbody></table>");
        continue;
      }

      if (/^\s*[-*]\s+/.test(line)) {
        var items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(inline(lines[i].replace(/^\s*[-*]\s+/, ""), opts));
          i += 1;
        }
        parts.push("<ul>" + items.map(function (item) { return "<li>" + item + "</li>"; }).join("") + "</ul>");
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        var nums = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          nums.push(inline(lines[i].replace(/^\s*\d+\.\s+/, ""), opts));
          i += 1;
        }
        parts.push("<ol>" + nums.map(function (item) { return "<li>" + item + "</li>"; }).join("") + "</ol>");
        continue;
      }

      if (!line.trim()) {
        i += 1;
        continue;
      }

      var para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6})\s|^\s*[-*]\s+|^\s*\d+\.\s+|^```|^>/.test(lines[i])) {
        para.push(lines[i].trim());
        i += 1;
      }
      parts.push("<p>" + inline(para.join(" "), opts) + "</p>");
    }

    return { html: parts.join("\n"), headings: headings };
  }

  return { escapeHtml: escapeHtml, slugify: slugify, safeUrl: safeUrl, inline: inline, renderMarkdown: renderMarkdown };
})();
