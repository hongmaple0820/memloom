/* Memloom — Loom Archive Native Federation Module (v2.1 · Pure Data Layer)
 * - Unified Local Non-Sticky Rotating Notice Bar: Left/Right Arrows + <=5 Sliding Dots + Centered Copy + Session Temp Dismiss
 * - Native Loom Archive Works Matrix (/api/works), Friend Links (/api/friends), and Master-first 3 Community QRs
 */
(function () {
  'use strict';

  var MASTER_ORIGIN = 'https://scale-os.hongmaple.top';
  var NOTICE_INTERVAL_MS = 5500;
  var MAX_DOTS = 5;

  function isZh() {
    var l = (document.documentElement.lang || '').toLowerCase();
    return l.indexOf('zh') === 0;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function computeDots(mdc, active, total) {
    if (mdc && typeof mdc.computePaginationWindow === 'function') {
      return mdc.computePaginationWindow(active, total, MAX_DOTS);
    }
    var count = Math.min(total, MAX_DOTS);
    var start = Math.max(0, active - Math.floor(count / 2));
    if (start + count > total) start = Math.max(0, total - count);
    var indices = [];
    for (var i = 0; i < count; i++) indices.push(start + i);
    return { indices: indices, hasPrevWindow: start > 0, hasNextWindow: start + count < total };
  }

  function mountLocalNotice(mdc) {
    var host = document.getElementById('memloomNoticeBar');
    if (!host) return null;
    try { if (sessionStorage.getItem('memloom:notice:closed') === '1') { host.hidden = true; return null; } } catch (_) {}

    var timer = 0;
    var idx = 0;
    var items = [];
    var stop = function () { if (timer) { clearInterval(timer); timer = 0; } };

    var buildItems = function () {
      var zh = isZh();
      var rel = window.MEMLOOM_RELEASES || {};
      var ver = rel.current || '5.2.0';
      var delivered = Array.isArray(rel.delivered) ? rel.delivered : [];
      var list = [];
      for (var i = 0; i < delivered.length && list.length < 5; i++) {
        var d = delivered[i];
        list.push({
          tag: i === 0 ? ('v' + ver) : (zh ? '已交付' : 'SHIPPED'),
          text: zh
            ? (d.titleZh + ' — ' + d.noteZh)
            : (d.titleEn + ' — ' + d.noteEn),
          href: i === 0 ? '#changelog' : '#roadmap',
        });
      }
      list.push({
        tag: zh ? '双轨协议' : 'LICENSE',
        text: zh
          ? 'Memloom Community License v2.0：个人与企业日常使用全部制品免费开放。'
          : 'Memloom Community License v2.0: all artifacts free for personal and commercial use.',
        href: '#license',
      });
      return list;
    };

    var paint = function () {
      if (!items.length || host.hidden) return;
      if (idx < 0 || idx >= items.length) idx = 0;
      var zh = isZh();
      var win = computeDots(mdc, idx, items.length);
      var dotsHtml = items.length > 1
        ? ('<div class="ln-dots" role="tablist">' +
            win.indices.map(function (dotIdx, pos) {
              var isEdge = (pos === 0 && win.hasPrevWindow) || (pos === win.indices.length - 1 && win.hasNextWindow);
              return '<button type="button" class="ln-dot' + (dotIdx === idx ? ' is-active' : '') + (isEdge ? ' is-edge' : '') + '" data-ln-dot="' + dotIdx + '" role="tab" aria-selected="' + String(dotIdx === idx) + '" aria-label="' + esc(items[dotIdx].tag) + '"></button>';
            }).join('') +
          '</div>')
        : '';

      host.innerHTML =
        '<div class="wrap ln-inner">' +
          '<div class="ln-side">' +
            '<span class="ln-pill mono">' + (zh ? '站内公告' : 'NOTICE') + '</span>' +
            (items.length > 1 ? '<button type="button" class="ln-ctrl" data-ln-prev aria-label="' + (zh ? '上一条公告' : 'Previous notice') + '">&#8249;</button>' : '') +
          '</div>' +
          '<div class="ln-viewport" role="status" aria-live="polite">' +
            items.map(function (it, k) {
              return '<a class="ln-slide' + (k === idx ? ' is-active' : '') + '" aria-hidden="' + String(k !== idx) + '"' + (k === idx ? '' : ' tabindex="-1"') + ' href="' + esc(it.href) + '">' +
                '<span class="ln-tag mono">[' + esc(it.tag) + ']</span>' +
                '<span class="ln-text">' + esc(it.text) + '</span>' +
              '</a>';
            }).join('') +
          '</div>' +
          '<div class="ln-side">' +
            dotsHtml +
            (items.length > 1 ? '<button type="button" class="ln-ctrl" data-ln-next aria-label="' + (zh ? '下一条公告' : 'Next notice') + '">&#8250;</button>' : '') +
            '<button type="button" class="ln-ctrl" data-ln-close aria-label="' + (zh ? '收起公告' : 'Dismiss notice') + '">×</button>' +
          '</div>' +
        '</div>';

      var pBtn = host.querySelector('[data-ln-prev]');
      var nBtn = host.querySelector('[data-ln-next]');
      var cBtn = host.querySelector('[data-ln-close]');
      if (pBtn) pBtn.addEventListener('click', function () { step(-1); });
      if (nBtn) nBtn.addEventListener('click', function () { step(1); });
      if (cBtn) cBtn.addEventListener('click', function () {
        stop();
        host.hidden = true;
        try { sessionStorage.setItem('memloom:notice:closed', '1'); } catch (_) {}
      });
      host.querySelectorAll('[data-ln-dot]').forEach(function (dot) {
        dot.addEventListener('click', function () {
          var next = Number(dot.getAttribute('data-ln-dot'));
          if (Number.isFinite(next)) { idx = next; paint(); start(); }
        });
      });
    };

    var start = function () {
      stop();
      if (items.length > 1 && !host.hidden && !document.hidden) {
        timer = setInterval(function () { idx = (idx + 1) % items.length; paint(); }, NOTICE_INTERVAL_MS);
      }
    };
    var step = function (d) {
      if (items.length < 2) return;
      idx = (idx + d + items.length) % items.length;
      paint();
      start();
    };

    var render = function () {
      stop();
      items = buildItems();
      idx = 0;
      paint();
      start();
    };

    host.addEventListener('pointerenter', stop);
    host.addEventListener('pointerleave', start);
    host.addEventListener('focusin', stop);
    host.addEventListener('focusout', start);
    host.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    });
    var touchX = null;
    host.addEventListener('touchstart', function (e) { touchX = e.touches && e.touches[0] ? e.touches[0].clientX : null; }, { passive: true });
    host.addEventListener('touchend', function (e) {
      if (touchX == null) return;
      var dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : touchX) - touchX;
      touchX = null;
      if (Math.abs(dx) >= 36) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });

    render();
    return { rerender: render };
  }

  function renderCommunityQr(mdc, payload) {
    var host = document.getElementById('memloomCommunityQr');
    var qr = mdc.resolveCommunityQrUrls(payload, {
      localWechatQr: './assets/wechat-group-qr.webp',
      localZsxqQr: './assets/knowledge-planet-poster.webp',
      localWechatPublicQr: './assets/wechat-public-qr.jpg',
    });

    // Enhance existing Knowledge Planet QR and WeChat Official Account QR in #community
    document.querySelectorAll('img[data-mpk-qr="zsxq"]').forEach(function (img) {
      mdc.bindResilientImg(img, qr.zsxq);
      img.addEventListener('load', function () {
        if (img.currentSrc || img.src) img.setAttribute('data-zoom-src', img.currentSrc || img.src);
      });
    });
    document.querySelectorAll('img[src*="wechat-public.jpg"]').forEach(function (img) {
      mdc.bindResilientImg(img, qr.wechatPublic.concat(['./assets/wechat-public.jpg']));
      img.addEventListener('load', function () {
        if (img.currentSrc || img.src) img.setAttribute('data-zoom-src', img.currentSrc || img.src);
      });
    });

    if (!host) return;
    var zh = isZh();
    host.innerHTML =
      '<div class="loom-qr-grid">' +
        '<div class="loom-qr-card">' +
          '<span class="loom-qr-frame"><img id="memloomFedWxQr" alt="' + (zh ? '微信技术交流群二维码' : 'WeChat Tech Group QR') + '" decoding="async" /></span>' +
          '<div><strong>' + (zh ? '微信技术交流群' : 'WeChat Tech Group') + '</strong><small>' + (zh ? '本地 0ms 秒显 + 主站热更新 · 断网自动回退本地备份' : 'Instant local render + live master upgrade') + '</small></div>' +
        '</div>' +
        '<div class="loom-qr-card">' +
          '<span class="loom-qr-frame"><img id="memloomFedZsxqQr" alt="' + (zh ? '知识星球二维码' : 'Knowledge Planet QR') + '" decoding="async" /></span>' +
          '<div><strong>' + (zh ? '知识星球 · 枫琳 Agent 社群' : 'Knowledge Planet · Fenglin') + '</strong><small>' + (zh ? '夏韵鸿峰 · 深度记忆架构与源码实战' : 'Deep memory architecture & source walkthroughs') + '</small></div>' +
        '</div>' +
        '<div class="loom-qr-card">' +
          '<span class="loom-qr-frame"><img id="memloomFedPubQr" alt="' + (zh ? '微信公众号二维码' : 'WeChat Official Account QR') + '" decoding="async" /></span>' +
          '<div><strong>' + (zh ? '微信公众号 · 鸿枫技术栈' : 'WeChat Official · Hongfeng') + '</strong><small>' + (zh ? '主站统一同步 · 工程方法论与版本更新' : 'Synced live with master · releases & architecture notes') + '</small></div>' +
        '</div>' +
      '</div>';
    mdc.bindResilientImg(document.getElementById('memloomFedWxQr'), qr.wechat);
    mdc.bindResilientImg(document.getElementById('memloomFedZsxqQr'), qr.zsxq);
    mdc.bindResilientImg(document.getElementById('memloomFedPubQr'), qr.wechatPublic);
  }

  function createWorksRenderer(mdc) {
    var host = document.getElementById('worksMatrix');
    var group = 'all';
    var items = [];
    var paint = function () {
      if (!host || !items.length) return;
      var zh = isZh();
      var groups = [
        { id: 'all', label: zh ? '全部作品' : 'All' },
        { id: 'flagship', label: zh ? '旗舰作品' : 'Flagship' },
        { id: 'opensource', label: zh ? '开源生态' : 'Open Source' },
        { id: 'online', label: zh ? '在线应用' : 'Online Apps' },
      ];
      var filtered = group === 'all' ? items : items.filter(function (w) { return w.group === group; });
      host.innerHTML =
        '<div class="band"><div class="wrap"><div class="sec-head">' +
          '<span class="sec-num mono">14</span>' +
          '<h2 class="sec-title" id="memloomWorksTitle">' + (zh ? '鸿枫作品矩阵' : 'Hongmaple Works Matrix') + '</h2>' +
          '<p class="sec-note">' + (zh ? '数据源实时同步自主站 SCALE OS · 涵盖工作流、记忆系统、插件套装与在线 AI 应用。' : 'Synced live from SCALE OS master SSOT — workflows, memory OS, plugin packs & AI apps.') + '</p>' +
        '</div></div></div>' +
        '<div class="wrap sec-body"><div class="layout">' +
          '<aside class="rail">' +
            '<p class="rail-k mono">SHEET 14</p>' +
            '<p class="rail-v">' + (zh ? '作品矩阵' : 'Works') + '</p>' +
            '<p class="rail-note mono"><a href="' + MASTER_ORIGIN + '/works" target="_blank" rel="noopener noreferrer">' + (zh ? '主站完整矩阵 ↗' : 'Master Works ↗') + '</a></p>' +
          '</aside>' +
          '<div class="body">' +
            '<div class="loom-fed-tabs">' +
              groups.map(function (g) {
                var c = g.id === 'all' ? items.length : items.filter(function (w) { return w.group === g.id; }).length;
                return '<button type="button" class="loom-fed-tab mono' + (g.id === group ? ' is-active' : '') + '" data-ml-group="' + g.id + '">' + esc(g.label) + ' (' + c + ')</button>';
              }).join('') +
            '</div>' +
            '<div class="loom-fed-grid">' +
              filtered.map(function (w) {
                var isSelf = mdc.isCurrentWork(w, 'memloom');
                var shot = w.screenshotUrl || (w.screenshot && w.screenshot.charAt(0) === '/' ? MASTER_ORIGIN + w.screenshot : '');
                return '<article class="loom-fed-card' + (isSelf ? ' is-current' : '') + '">' +
                  (shot ? '<div class="loom-fed-shot"><img src="' + esc(shot) + '" alt="' + esc(w.screenshotAlt || w.name) + '" loading="lazy" decoding="async" onerror="this.parentElement.style.display=\'none\'"></div>' : '') +
                  '<div class="loom-fed-top">' +
                    '<span class="loom-fed-badge mono' + (isSelf ? ' is-thread' : '') + '">' + esc(isSelf ? (zh ? '当前站点' : 'CURRENT SITE') : (w.badge || w.group || '')) + '</span>' +
                    (w.githubUrl ? '<a class="mono" style="font-size:11px;color:var(--ink-soft)" href="' + esc(w.githubUrl) + '" target="_blank" rel="noopener noreferrer">GitHub ↗</a>' : '') +
                  '</div>' +
                  '<h3>' + esc(w.name) + '</h3>' +
                  '<p>' + esc(w.tagline || w.category || '') + '</p>' +
                  '<div class="loom-fed-foot">' +
                    (isSelf
                      ? '<span class="btn btn-plain">' + (zh ? '当前所在站点' : 'Current Site') + '</span>'
                      : '<a class="btn btn-primary" href="' + esc(w.siteUrl) + '" target="_blank" rel="noopener noreferrer">' + (zh ? '访问官网 →' : 'Visit Site →') + '</a>') +
                    (w.githubUrl ? '<a class="btn btn-plain" href="' + esc(w.githubUrl) + '" target="_blank" rel="noopener noreferrer">' + (zh ? '源码' : 'Source') + '</a>' : '') +
                  '</div>' +
                '</article>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div></div>';

      host.querySelectorAll('[data-ml-group]').forEach(function (btn) {
        btn.addEventListener('click', function () { group = btn.getAttribute('data-ml-group') || 'all'; paint(); });
      });
    };
    return {
      update: function (payload) {
        if (payload && Array.isArray(payload.works) && payload.works.length) { items = payload.works; paint(); }
      },
      rerender: paint,
    };
  }

  function createFriendsRenderer(mdc) {
    var host = document.getElementById('friends');
    var list = [];
    var paint = function () {
      if (!host || !list.length) return;
      var zh = isZh();
      host.innerHTML =
        '<div class="band"><div class="wrap"><div class="sec-head">' +
          '<span class="sec-num mono">15</span>' +
          '<h2 class="sec-title" id="memloomFriendsTitle">' + (zh ? '友情链接' : 'Friend Links') + '</h2>' +
          '<p class="sec-note">' + (zh ? '数据源实时同步自主站 SCALE OS · 同系作品与开源生态伙伴。' : 'Synced live from SCALE OS — sister projects & open-source ecosystem partners.') + '</p>' +
        '</div></div></div>' +
        '<div class="wrap sec-body"><div class="layout">' +
          '<aside class="rail">' +
            '<p class="rail-k mono">SHEET 15</p>' +
            '<p class="rail-v">' + (zh ? '友情链接' : 'Friends') + '</p>' +
            '<p class="rail-note mono"><a href="' + MASTER_ORIGIN + '/friends" target="_blank" rel="noopener noreferrer">' + (zh ? '申请友链 / 主站 ↗' : 'Master Friends ↗') + '</a></p>' +
          '</aside>' +
          '<div class="body"><div class="loom-fed-grid">' +
            list.map(function (f) {
              return '<article class="loom-fed-card">' +
                '<div class="loom-fed-top">' +
                  '<span class="loom-fed-badge mono">' + esc(zh ? (f.badge || '友情链接') : (f.badgeEn || f.badge || 'Friend')) + '</span>' +
                  '<span class="mono" style="font-size:11px;color:var(--ink-soft)">' + esc(f.displayUrl || '') + '</span>' +
                '</div>' +
                '<h3><a href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer" style="color:inherit">' + esc(f.name) + ' ↗</a></h3>' +
                '<p>' + esc(zh ? (f.tagline || '') : (f.taglineEn || f.tagline || '')) + '</p>' +
                '<div class="loom-fed-foot">' +
                  '<a class="btn btn-plain" href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer">' + (zh ? '直达站点 →' : 'Visit →') + '</a>' +
                  (f.pluginUrl ? '<a class="btn btn-plain" href="' + esc(f.pluginUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(f.pluginLabel || (zh ? '配套插件' : 'Plugin')) + ' →</a>' : '') +
                '</div>' +
              '</article>';
            }).join('') +
          '</div></div>' +
        '</div></div>';
    };
    return {
      update: function (payload) {
        if (!payload) return;
        list = mdc.filterFriendsForSubsite(payload, 'memloom');
        paint();
      },
      rerender: paint,
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    var mdc = window.MapleDataClient;
    var noticeApi = mountLocalNotice(mdc);
    if (!mdc) return;

    var worksApi = createWorksRenderer(mdc);
    var friendsApi = createFriendsRenderer(mdc);
    var latestSponsors = null;

    var applySponsors = function (res) {
      if (!res || !res.data) return;
      latestSponsors = res.data;
      renderCommunityQr(mdc, res.data);
    };
    var fbS = mdc.getFallback('sponsors');
    if (fbS) applySponsors({ data: fbS });
    mdc.loadSponsors(applySponsors).then(function (r) { if (r && r.source !== 'fallback') applySponsors(r); });

    var fbW = mdc.getFallback('works');
    if (fbW) worksApi.update(fbW);
    mdc.loadWorks(function (r) { if (r && r.data) worksApi.update(r.data); })
      .then(function (r) { if (r && r.source !== 'fallback' && r.data) worksApi.update(r.data); });

    var fbF = mdc.getFallback('friends');
    if (fbF) friendsApi.update(fbF);
    mdc.loadFriends(function (r) { if (r && r.data) friendsApi.update(r.data); })
      .then(function (r) { if (r && r.source !== 'fallback' && r.data) friendsApi.update(r.data); });

    var langBtn = document.getElementById('langToggle');
    if (langBtn) {
      langBtn.addEventListener('click', function () {
        setTimeout(function () {
          if (noticeApi) noticeApi.rerender();
          if (latestSponsors) renderCommunityQr(mdc, latestSponsors);
          worksApi.rerender();
          friendsApi.rerender();
        }, 0);
      });
    }
  });
})();
