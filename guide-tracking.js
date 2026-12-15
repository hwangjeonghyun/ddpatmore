/* 가이드 앱 이용 통계 (숫자만 셉니다)
   - 무슨 화면을 봤는지, 무슨 버튼을 눌렀는지, 무엇을 검색했는지만 서버에 보냅니다.
   - 손님 이름·연락처·IP·기기 정보는 보내지 않습니다.
   - 이 파일이 실패해도 가이드 화면에는 아무 영향이 없습니다(모든 동작을 try로 감쌈).
   - 내 폰을 통계에서 빼려면 가이드주소?notrack=1 을 한 번 여세요. 다시 세려면 ?notrack=0 */
(function () {
  try {
    var TRACK_URL = "https://guide-stats-wheat.vercel.app/api/e";
    var GUIDE = { "hyunstay.atmorestay.com": "01", "hongdae.atmorestay.com": "02", "ddp.atmorestay.com": "03" }[location.hostname] || "test";
    var NOTRACK_KEY = "atmore_notrack";
    var DAY_KEY = "atmore_track_day";

    var qs = location.search || "";
    if (/[?&]notrack=1\b/.test(qs)) { try { localStorage.setItem(NOTRACK_KEY, "1"); } catch (e) {} }
    if (/[?&]notrack=0\b/.test(qs)) { try { localStorage.removeItem(NOTRACK_KEY); } catch (e) {} }

    var off = false;
    try { off = localStorage.getItem(NOTRACK_KEY) === "1"; } catch (e) {}
    if (!/^https:/.test(location.protocol)) off = true;

    var queue = [];
    var timer = null;

    function currentLang() {
      try { return document.documentElement.lang || "other"; } catch (e) { return "other"; }
    }

    function flush() {
      try {
        if (timer) { clearTimeout(timer); timer = null; }
        if (off || !queue.length) return;
        var body = JSON.stringify({ g: GUIDE, e: queue.splice(0, 30) });
        // fetch(keepalive)를 먼저 써요. sendBeacon은 광고 차단기가 막는 경우가 많아서 예비로만 써요.
        if (window.fetch) {
          fetch(TRACK_URL, { method: "POST", body: body, keepalive: true, mode: "cors", credentials: "omit", headers: { "Content-Type": "text/plain" } }).catch(function () {});
        } else if (navigator.sendBeacon) {
          try { navigator.sendBeacon(TRACK_URL, new Blob([body], { type: "text/plain" })); } catch (e) {}
        }
      } catch (e) {}
    }
    function push(ev) {
      try {
        if (off) return;
        queue.push(ev);
        if (queue.length >= 20) flush();
        else if (!timer) timer = setTimeout(flush, 3000);
      } catch (e) {}
    }

    // 한국 날짜 (방문은 기기당 하루 1번)
    function kstDay() {
      return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
    }

    var lastScreen = "";
    function trackScreen(name) {
      try {
        name = String(name || "home").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "home";
        if (name === lastScreen) return;
        lastScreen = name;
        push({ k: "screen", n: name });
      } catch (e) {}
    }
    function trackAct(name) {
      try {
        name = String(name || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
        if (name) push({ k: "act", n: name });
      } catch (e) {}
    }
    function trackPlace(name) {
      try { if (name) push({ k: "place", n: String(name).slice(0, 60) }); } catch (e) {}
    }

    // 검색: 글자를 칠 때마다가 아니라, 1.5초 멈췄을 때 한 번만 보냅니다
    var searchTimer = null, lastSent = "";
    function trackSearch(q, resultCount) {
      try {
        if (searchTimer) clearTimeout(searchTimer);
        q = String(q || "").trim();
        if (q.length < 2) return;
        searchTimer = setTimeout(function () {
          if (q === lastSent) return;
          lastSent = q;
          push({ k: "search", q: q.slice(0, 40), r: resultCount > 0 ? 1 : 0 });
        }, 1500);
      } catch (e) {}
    }

    function screenFromHash() {
      return (location.hash || "").replace(/^#/, "").split(/[/?&]/)[0] || "home";
    }

    // 첫 방문 기록
    try {
      var today = kstDay(), seen = "";
      try { seen = localStorage.getItem(DAY_KEY) || ""; } catch (e) {}
      if (seen !== today) {
        try { localStorage.setItem(DAY_KEY, today); } catch (e) {}
        push({ k: "visit", l: currentLang() });
      }
      var standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
      var pwaSeen = false;
      try { pwaSeen = sessionStorage.getItem("atmore_pwa") === "1"; sessionStorage.setItem("atmore_pwa", "1"); } catch (e) {}
      if (standalone && !pwaSeen) push({ k: "pwa" });
    } catch (e) {}

    trackScreen(screenFromHash());
    window.addEventListener("hashchange", function () { trackScreen(screenFromHash()); });
    window.addEventListener("popstate", function () { trackScreen(screenFromHash()); });

    // data-track="이름" 이 붙은 버튼을 누르면 셉니다. data-track-place="가게 이름"이 있으면 가게도 셉니다.
    // 주소로 알 수 있는 링크(전화, 길찾기, Uber, LINE 등)에는 data-track 이름표를 자동으로 붙입니다.
    // 가이드 코드에서 이미 data-track을 붙인 버튼은 건드리지 않습니다.
    function nameForUrl(u) {
      if (/^tel:/i.test(u)) {
        var d = u.replace(/[^0-9]/g, "");
        if (d === "119") return "call_119";
        if (d === "112") return "call_112";
        if (/1330$/.test(d)) return "call_1330";
        return "call_host";
      }
      if (/^sms:/i.test(u)) return "contact_sms";
      if (/naver\.me\/|map\.naver\.com/i.test(u)) return "map_naver";
      if (/kko\.kakao\.com|map\.kakao\.com|kakaomap/i.test(u)) return "map_kakao";
      if (/maps\.app\.goo\.gl|google\.[a-z.]+\/maps/i.test(u)) return "map_google";
      if (/m\.uber\.com\/ul\/\?/i.test(u)) return "uber_ride";
      if (/uber\.com/i.test(u)) return "uber_app";
      if (/line\.me\//i.test(u)) return "contact_line";
      if (/pf\.kakao\.com|open\.kakao\.com/i.test(u)) return "contact_kakao";
      if (/airbnb\.[a-z.]+\/experiences/i.test(u)) return "experience_open";
      if (/airbnb\.[a-z.]+\/(guest\/inbox|messaging|hosting\/messages)/i.test(u)) return "contact_airbnb";
      if (/blog\.naver\.com|youtu\.?be/i.test(u)) return "way_video";
      return "";
    }
    function tagLinks(root) {
      try {
        if (!root || !root.querySelectorAll) return;
        var list = Array.prototype.slice.call(root.querySelectorAll("a[href]:not([data-track])"));
        if (root.matches && root.matches("a[href]:not([data-track])")) list.push(root);
        list.forEach(function (a) {
          var n = nameForUrl(a.getAttribute("href") || "");
          if (n) a.setAttribute("data-track", n);
        });
      } catch (e) {}
    }
    tagLinks(document.body || document.documentElement);
    try {
      new MutationObserver(function (muts) {
        muts.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) tagLinks(n); }); });
      }).observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}

    document.addEventListener("click", function (e) {
      try {
        var t = e.target && e.target.closest ? e.target.closest("[data-track]") : null;
        if (!t) return;
        trackAct(t.getAttribute("data-track"));
        var p = t.getAttribute("data-track-place");
        if (p) trackPlace(p);
      } catch (err) {}
    }, true);

    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });
    window.addEventListener("pagehide", flush);

    window.atmoreTrack = { trackScreen: trackScreen, trackAct: trackAct, trackPlace: trackPlace, trackSearch: trackSearch, currentLang: currentLang };
  } catch (e) {
    window.atmoreTrack = window.atmoreTrack || { trackScreen: function () {}, trackAct: function () {}, trackPlace: function () {}, trackSearch: function () {}, currentLang: function () { return ""; } };
  }
})();
