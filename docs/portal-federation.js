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

  function mountPatronRail(mdc) {
    var host = document.getElementById('patronStrip');
    if (!host || !mdc || typeof mdc.mountUnifiedCarousel !== 'function') return null;
    var ctrl = null;
    var lastData = null;
    var render = function (payload) {
      if (!payload) return;
      lastData = payload;
      var lang = isZh() ? 'zh' : 'en';
      var slides = mdc.buildSubsiteRailSlides(payload, { siteId: 'memloom', siteName: 'Memloom', lang: lang });
      if (!ctrl) {
        ctrl = mdc.mountUnifiedCarousel(host, {
          palette: 'memloom',
          role: 'sponsor',
          sticky: 'sticky',
          headerSelector: '.topbar, .site-header, header',
          theme: 'auto',
          dismissible: false,
          lang: lang,
          ariaLabel: lang === 'en' ? 'Official site and sponsors' : '主站与首席赞助商轮播',
          slides: slides,
        });
      } else {
        ctrl.update(slides, { lang: lang });
      }
    };
    return { render: render, rerender: function () { if (lastData) render(lastData); } };
  }

  function mountLocalNotice(mdc) {
    var host = document.getElementById('memloomNoticeBar');
    if (!host || !mdc || typeof mdc.mountUnifiedCarousel !== 'function') return null;
    var ctrl = null;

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
          name: zh ? d.titleZh : d.titleEn,
          copy: zh ? d.noteZh : d.noteEn,
          href: i === 0 ? '#changelog' : '#roadmap',
          cta: zh ? '查看' : 'View',
        });
      }
      list.push({
        tag: zh ? '双轨协议' : 'LICENSE',
        name: 'Memloom Community License v2.0',
        copy: zh ? '个人与企业日常使用全部制品免费开放' : 'All artifacts free for personal and commercial use',
        href: '#license',
        cta: zh ? '查看协议' : 'License',
      });
      return mdc.buildSubsiteNoticeSlides(list, {
        lang: zh ? 'zh' : 'en',
        sponsorGuide: {
          href: '#patrons',
          name: '赞助商与伙伴席位',
          nameEn: 'Sponsor & Partner Slot',
          copy: '只挂自己真在用的工具，返佣关系透明披露 · 查看赞助原则',
          copyEn: 'Only tools we actually use, transparent disclosure — view patronage',
          cta: '前往赞助区',
          ctaEn: 'Patrons',
        },
        aboutGuide: {
          href: '#community',
          name: 'Memloom · 社区与关于',
          nameEn: 'Memloom · Community & About',
          copy: '加入微信技术交流群、知识星球「枫琳 Agent 社群」与公众号',
          copyEn: 'Join WeChat group, Knowledge Planet & Official Account',
          cta: '加入社区',
          ctaEn: 'Community',
        },
      });
    };

    var render = function () {
      var lang = isZh() ? 'zh' : 'en';
      var slides = buildItems();
      if (!ctrl) {
        ctrl = mdc.mountUnifiedCarousel(host, {
          palette: 'memloom',
          role: 'notice',
          sticky: false,
          theme: 'auto',
          dismissible: false,
          lang: lang,
          ariaLabel: lang === 'en' ? 'Sponsors, community & Memloom notices' : '赞助入口、社区与站内公告轮播',
          slides: slides,
        });
      } else {
        ctrl.update(slides, { lang: lang });
      }
    };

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
    var railApi = mountPatronRail(mdc);
    var noticeApi = mountLocalNotice(mdc);
    if (!mdc) return;

    var worksApi = createWorksRenderer(mdc);
    var friendsApi = createFriendsRenderer(mdc);
    var latestSponsors = null;

    var applySponsors = function (res) {
      if (!res || !res.data) return;
      latestSponsors = res.data;
      if (railApi) railApi.render(res.data);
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
          if (railApi) railApi.rerender();
          if (noticeApi) noticeApi.rerender();
          if (latestSponsors) renderCommunityQr(mdc, latestSponsors);
          worksApi.rerender();
          friendsApi.rerender();
        }, 0);
      });
    }
  });
})();
