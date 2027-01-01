/* Andersen funnel: shared by /discord, /apply, /apply-2 and /booked (each page says which one it is in
   <body data-page="…">). Leads go to the Google Sheet and from there to GoHighLevel, with "Redesign" or
   "Redesign 2" in the sheet's Version column (older rows show V1, V2 or Waitlist from pages that are gone now).
   Needs /assets/lead-form.js (phone rules, tidyName, emailOk) and /assets/vimeo-player.min.js first. */

const CONFIG = {
  leadSheetUrl: "https://script.google.com/macros/s/AKfycbwQXZi2FH5IEF41qGQJGkpAZJhIVEMLORR_sCQhwtqkPRKpj_t7-nOhhLW43xXb4Ls/exec",
  // The sheet's Version column: which page 2 the lead got, so the two can be compared.
  versions: { apply: "Redesign", apply2: "Redesign 2", booking: "DM Booking", discord2: "Discord V2" },   // the sheet's Version column
  // A/B test: share of new opt-ins sent to /apply (one question at a time). The rest go to /apply-2 (the form
  // beside the calendar). Each visitor keeps the one they got. ?v=1 or ?v=2 in a link picks one; ?v=reset forgets it.
  abSplitApply: 1,
  pages: { discord: "/discord", apply: "/apply", apply2: "/apply-2", booked: "/booked", start: "/start", booking: "/booking" },
  // /start and /booking (assets/site/trade-check.js).
  tradeCheck: {
    whatsapp: "",   // Andersen's WhatsApp number with country code, e.g. "+15125550123". Empty = no "Open WhatsApp" button.
    video: "",      // short Vimeo video above the calendar, like the ones below. Empty = no video.
    minutes: 30,    // how long the call is
    // The answers to the budget question on the calendar's form, word for word.
    budgets: ["Under $500", "$500 to $1,000", "$1,000 to $3,000", "$3,000 or more"],
    live: 20,       // this many people get the live call. 0 = no limit shown.
    liveYear: 2027, // "the first 20 people who book in for 2027"
  },
  videos: {
    vsl: "https://player.vimeo.com/video/1250675607",
    nextSteps: "https://player.vimeo.com/video/1251690491",
  },
  // FAQ videos on /booked: [question, Vimeo link]. Ones without a link are left out.
  faqVideos: [
    ["What's Inside The ACE Mentorship?", "https://player.vimeo.com/video/1251690460", "faqInside"],
    ["Elite Mentorship vs. The Free Discord", "https://player.vimeo.com/video/1251690458", "faqDiscord"],
    ["Will Andersen Work With Me Personally?", "https://player.vimeo.com/video/1251690459", "faqWho"],
    ["Do I Need Trading Experience?", "https://player.vimeo.com/video/1251690461", "faqExperience"],
  ],
  // The booking calendar in GoHighLevel: Calendars → the calendar's ⋮ → Share → Permanent link. It's used on every
  // page once it's filled in. While it's empty the pages keep using the NeetoCal one below.
  ghlCalendarUrl: "https://api.leadconnectorhq.com/widget/booking/7D5VqumdNcsLReG2vmEN",   // "Ace - Strategy Call"
  // The old calendar (NeetoCal inline embed, from NeetoCal → the meeting → Embed).
  neetoCal: { id: "615cfeed-ff18-4524-a52e-391b7b5c70ed", organization: "uncapped", slug: "andersen-strategy-call" },
  discordUrl: "" /* TODO: Andersen free Discord invite */,
  // Investment answers that don't qualify for a call: they see the free Discord instead of the calendar.
  disqualify: ["Under $500", "I want to, but don't have the resources to fund my goals"],
  // "Add it to your calendar" on /booked. The time comes from the calendar when it sends it; the length is a fallback.
  // (The Apple Calendar file's title and text are set in api/ics.js.)
  call: { title: "Strategy Call With Andersen", minutes: 30,
    details: "Your strategy call with Andersen (Ace Trades). The link to join is in your confirmation email and texts." },
};

// The application on /apply, one question at a time: the questions first, then name, email, Instagram and phone
// (people who opted in on /discord aren't asked for name, email or phone again).
// Scarcity pill on /apply. Keep these TRUE: spots Andersen actually has left this month.
const SPOTS = { left: 3, total: 20 };

const QUESTIONS = [
  { key: "goal", type: "choice", title: "Where do you want to be with your trading in the next 6-12 months?",
    options: ["💼 Trading full time and out of my 9–5", "💰 Passing evals and getting consistent payouts", "📈 Consistently profitable every month", "🌍 Free to trade from anywhere in the world"] },
  { key: "situation", type: "choice", title: "Which of these best describes your situation right now?",
    options: ["I'm already trading and want to become consistently profitable", "I keep buying evals and failing them", "I'm completely new to trading"] },
  { key: "investment", type: "choice",
    title: "In a world where this was a PERFECT fit and we knew without a doubt we could help you hit the goals you just mentioned, how much are you willing to invest into your trading? (the software, prop firm challenges and coaching)",
    help: "Full transparency is recommended. We'll help you either way.",
    options: ["$400 – $1,000", "$1,000 – $3,000", "$3,000 – $5,000", "I have a 650+ credit score", "I want to, but don't have the resources to fund my goals"] },
];
// /discord/v2: the 3 quick questions in the pop-up after name, email and phone. "investment" decides who sees the
// VSL + booking calendar: anyone NOT in V2_DISQUALIFY qualifies (so $500+ to trade with).
const V2_QUESTIONS = [
  { key: "experience", title: "How long have you been trading?",
    options: ["Haven't started yet", "Less than 6 months", "6 to 12 months", "More than a year"] },
  { key: "investment", title: "How much money do you have to trade with right now?",
    options: ["Under $500", "$500 – $1,000", "$1,000 – $5,000", "$5,000+"] },
  { key: "situation", title: "Which best describes you right now?",
    options: ["I'm completely new to trading", "I keep buying evals and failing them", "I'm trading but not consistent yet", "I'm already profitable and want to scale"] },
];
const V2_DISQUALIFY = ["Under $500"];
// The vertical video at the top of /discord/v2 (a Vimeo link). Empty = "Video coming soon" placeholder.
const V2_VIDEO = "";

const CONTACT_QUESTIONS = [
  { key: "name", type: "text", title: "What's your full name?", placeholder: "Full name", autocomplete: "name", contact: true },
  { key: "email", type: "email", title: "What's your email?", placeholder: "name@example.com", autocomplete: "email", contact: true },
  { key: "instagram", type: "text", title: "What's your Instagram handle?", placeholder: "@handle" },
  { key: "phone", type: "phone", title: "And lastly, your phone number?", placeholder: "Phone number", contact: true },
];

/* ======================================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const PAGE = document.body.dataset.page;
// Analytics for /admin (assets/track.js). If that file didn't load, these do nothing and the page works as usual.
const analytics = window.rt || { start() {}, set() {}, once() {}, hit() {}, flush() {}, label: () => "", video: () => ({ view() {}, time() {}, ended() {} }) };

// Kept in the browser for 30 days (shared with the main funnel), so a reload keeps what they entered.
const store = {
  get(k) {
    try {
      const saved = JSON.parse(localStorage.getItem("acetrades_" + k));
      return saved && Date.now() - saved.at < 30 * 864e5 ? saved.v : null;
    } catch { return null; }
  },
  set(k, v) { try { localStorage.setItem("acetrades_" + k, JSON.stringify({ v, at: Date.now() })); } catch {} },
};

let lead = store.get("lead") || {};
const qs = new URLSearchParams(location.search);
["name", "email", "phone"].forEach(k => { const v = qs.get(k); if (v) lead[k] = v; });
// UTMs from the latest link that had them, and the referring site, are remembered for the sheet.
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
const tracking = (() => {
  const saved = store.get("tracking") || {};
  const pick = o => Object.fromEntries(UTM_KEYS.map(k => [k, o[k] || ""]).filter(([, v]) => v));
  const fromLink = pick(Object.fromEntries(qs));
  let external = "";
  try { external = document.referrer && new URL(document.referrer).host !== location.host ? document.referrer : ""; } catch {}
  const now = { ...(Object.keys(fromLink).length ? fromLink : pick(saved)), referrer: external || saved.referrer || "" };
  store.set("tracking", now);
  return now;
})();

// Moves to another page, keeping ?utm_… and other link options (but not ?v=reset, so a reset only happens once).
function go(page) {
  const q = new URLSearchParams(location.search);
  if (q.get("v") === "reset") q.delete("v");
  location.href = CONFIG.pages[page] + (q.toString() ? "?" + q : "");
}

// Which page 2 this visitor gets ("apply" or "apply2"): picked once at random, then remembered.
function abPage() {
  const v = qs.get("v");
  try { if (v === "reset") localStorage.removeItem("acetrades_ab_page"); } catch {}
  let page = v === "1" ? "apply" : v === "2" ? "apply2" : "";
  try { page = page || localStorage.getItem("acetrades_ab_page") || ""; } catch {}
  if (!CONFIG.versions[page]) page = Math.random() < CONFIG.abSplitApply ? "apply" : "apply2";
  try { localStorage.setItem("acetrades_ab_page", page); } catch {}
  return page;
}

// The A/B version /admin counts things under: V1 = /apply, V2 = /apply-2. Page 2 is its own; before and after it,
// the one they were given at opt-in (none before the opt-in, since the split happens there).
const TRACK_VER = { apply: "V1", apply2: "V2" };
function trackVersion() {
  if (TRACK_VER[PAGE]) return TRACK_VER[PAGE];
  if (PAGE === "booking") return "";   // not part of the A/B test
  if (!lead.email) return "";
  try { return TRACK_VER[localStorage.getItem("acetrades_ab_page")] || ""; } catch { return ""; }
}
analytics.start({ page: PAGE, ver: trackVersion() });

/* ---------- Send to the Google Sheet (and from there to GoHighLevel) ---------- */
// type "optin" adds a row; "application" and "booked" fill in that person's row (matched by email).
function sendLead(data, type = "optin") {
  if (!CONFIG.leadSheetUrl) return;
  const body = new URLSearchParams({
    ...data,
    version: data.version || document.body.dataset.version || CONFIG.versions[PAGE] || CONFIG.versions.apply,
    type,
    funnel: document.title,
    page_url: location.href.split("#")[0],
    ...Object.fromEntries(UTM_KEYS.map(k => [k, tracking[k] || ""])),
    referrer: tracking.referrer || document.referrer,
    source_link: analytics.label(),   // the /go/… link (or app/site) they came from, as on /admin
    device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "Mobile" : "Desktop",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
  });
  // Apps Script doesn't send CORS headers, so the answer can't be read; "no-cors" still delivers it.
  fetch(CONFIG.leadSheetUrl, { method: "POST", mode: "no-cors", body, keepalive: true }).catch(() => {});
}

/* ---------- Videos (Vimeo, with our own controls) ---------- */
const VIMEO_CLEAN = { title: 0, byline: 0, portrait: 0, badge: 0, vimeo_logo: 0, pip: 0, playsinline: 1, dnt: 1, autopause: 0, texttrack: "false" };
const ICONS = {
  replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 3.5v5h5"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4l14 8-14 8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5c1.5 1.5 1.5 5.5 0 7M19.5 5.5c3.2 3.2 3.2 9.8 0 13"/></svg>',
  muted: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>',
  full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  listen: '<svg viewBox="0 0 124 124" fill="currentColor" aria-hidden="true"><path d="M15.9 51.4v20.6c0 2.8 2.3 5.1 5.2 5.1h15.4l16.9 16.9c3.2 3.3 8.8.9 8.8-3.6V33c0-4.6-5.6-6.9-8.8-3.7L36.5 46.3H21.1c-2.9 0-5.2 2.3-5.2 5.1z"/><path d="M77.9 44.7c-2.2-2-5.4-.2-5.4 2.8v1.3c0 1 .4 1.9 1 2.7 2.2 2.9 3.5 6.3 3.5 10 0 3.7-1.3 7.2-3.5 10-.6.8-1 1.8-1 2.8v1.7c0 3 3.1 4.8 5.3 2.8 4.6-4.2 7.6-10.3 7.6-17.1 0-6.8-2.9-12.9-7.5-17z"/><path d="M72.5 22.9v1c0 2 1.3 3.7 3.1 4.4 13.3 5.3 22.7 18.3 22.7 33.4s-9.4 28.1-22.7 33.4c-1.8.8-3.1 2.4-3.1 4.4v1c0 3.3 3.3 5.5 6.3 4.4 17.4-6.6 29.8-23.5 29.8-43.2S96.2 25.2 78.8 18.5c-3-1.2-6.3 1.2-6.3 4.4z"/></svg>',
};
const players = [];
function vimeoEmbedUrl(url, custom, autoplay, start) {
  const u = new URL(url);
  const extra = { ...(custom ? { controls: 0 } : {}), ...(autoplay && custom ? { autoplay: 1, muted: 1 } : start ? { autoplay: 1 } : {}) };
  Object.entries({ ...VIMEO_CLEAN, ...extra }).forEach(([k, v]) => u.searchParams.set(k, v));
  return u;
}
// Puts a Vimeo video in a .vslframe box. autoplay = starts muted with "Click to unmute" (the VSL and thank-you video);
// start = plays with sound straight away (a video someone just clicked).
function mountVideo(box, url, { autoplay = false, start = false, title = "Video", name = "" } = {}) {
  if (!box || !url || box.classList.contains("has-embed")) return;
  box.classList.add("has-embed");
  const custom = !!window.Vimeo;   // without the player library Vimeo keeps its own controls
  box.innerHTML = `<iframe src="${esc(vimeoEmbedUrl(url, custom, autoplay, start).href)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen title="${esc(title)}"${autoplay || start ? "" : ' loading="lazy"'}></iframe>`;
  if (custom) videoControls(box, autoplay, name);
}
// A video that only loads when it's clicked: Vimeo's still and a play button until then, so a page with several
// videos doesn't start several players at once (the FAQ videos on /booked).
function videoOnClick(box, url, title, name) {
  if (!box || !url) return;
  box.classList.add("vp", "is-paused", "vp--still");
  box.innerHTML = `<button class="vp__hit" type="button" aria-label="Play: ${esc(title)}"></button><span class="vp__big" aria-hidden="true">${ICONS.play}</span>`;
  const id = (url.match(/video\/(\d+)/) || [])[1];
  const still = () => fetch("https://vimeo.com/api/oembed.json?width=960&url=" + encodeURIComponent("https://vimeo.com/" + id))
    .then(r => r.ok ? r.json() : null)
    .then(d => { if (d && d.thumbnail_url && box.classList.contains("vp--still")) box.style.backgroundImage = `url("${d.thumbnail_url.replace(/"/g, "%22")}")`; })
    .catch(() => {});
  if (id) {
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); still(); } }, { rootMargin: "300px 0px" });
      io.observe(box);
    } else still();
  }
  $(".vp__hit", box).addEventListener("click", () => {
    box.classList.remove("vp", "is-paused", "vp--still");
    box.style.backgroundImage = "";
    mountVideo(box, url, { start: true, title, name });
  }, { once: true });
}
function videoControls(box, autoplay, name) {
  const player = new Vimeo.Player(box.querySelector("iframe"));
  players.push(player);
  // Analytics: who saw it, who watched with sound, and how far (a muted autoplay doesn't count as watching).
  const watch = name ? analytics.video(name) : { view() {}, time() {}, ended() {} };
  watch.view();
  // No captions (Vimeo switches them on by itself during a muted autoplay).
  const noCaptions = () => player.disableTextTrack().catch(() => {});
  player.ready().then(noCaptions).catch(() => {});
  ["loaded", "play", "volumechange"].forEach(ev => player.on(ev, noCaptions));
  player.on("cuechange", d => { if (d && d.cues && d.cues.length) noCaptions(); });
  fitVideoShape(box, player);
  box.insertAdjacentHTML("beforeend", `
    <button class="vp__hit" type="button" aria-label="Play or pause"></button>
    <span class="vp__big" aria-hidden="true">${ICONS.play}</span>
    <div class="vp__bar">
      <button class="vp__btn vp__toggle" type="button" aria-label="Play or pause">${ICONS.play}${ICONS.pause}</button>
      <div class="vp__track" role="slider" aria-label="Seek" tabindex="0"><span class="vp__rail"><span class="vp__fill"></span></span></div>
      <button class="vp__btn vp__mute" type="button" aria-label="Sound on or off">${ICONS.sound}${ICONS.muted}</button>
      <button class="vp__btn vp__full" type="button" aria-label="Full screen">${ICONS.full}</button>
    </div>
    <button class="vp__replay" type="button" hidden><i>${ICONS.replay}</i><span>Replay</span></button>
    ${autoplay ? `<button class="listen vp__listen" type="button">${ICONS.listen}<strong>Your Video Is Playing<br>Click To Unmute</strong></button>` : ""}`);
  box.classList.add("vp", "is-paused");
  box.classList.toggle("is-muted", autoplay);
  const listen = $(".vp__listen", box), fill = $(".vp__fill", box);
  let paused = true, muted = autoplay, duration = 0, touch = false, uiTimer = null;
  const showUi = () => { box.classList.add("show-ui"); clearTimeout(uiTimer); uiTimer = setTimeout(() => box.classList.remove("show-ui"), 2500); };
  const setMuted = m => { muted = m; box.classList.toggle("is-muted", m); player.setMuted(m).catch(() => {}); if (!m) player.setVolume(1).catch(() => {}); };
  const play = () => player.play().catch(() => {
    if (!muted) { setMuted(true); player.play().catch(() => {}); if (listen) listen.hidden = false; }
  });
  // "Click to unmute" starts the video over from the beginning, with sound.
  const unmute = () => { listen.hidden = true; player.setCurrentTime(0).catch(() => {}); setMuted(false); play(); };
  const toggle = () => {
    if (listen && !listen.hidden) return unmute();
    if (paused) play(); else player.pause().catch(() => {});
  };
  // The end: Vimeo would show its own end screen ("More from …" with other videos). So the video stops just before
  // its last half second, goes back to the start and shows our Replay button instead. If Vimeo ever gets to the
  // real end first, the Replay layer covers its end screen completely.
  const replay = $(".vp__replay", box);
  let ended = false;
  const finish = hard => {
    if (ended) return;
    ended = true; paused = true;
    box.classList.add("is-paused", "is-ended");
    box.classList.toggle("is-hard-end", !!hard);
    replay.hidden = false;
    if (listen) listen.hidden = true;
    fill.style.width = "0%";
    player.pause().catch(() => {});
    player.setCurrentTime(0).catch(() => {});
    watch.ended(!muted);
  };
  replay.addEventListener("click", () => { setMuted(false); player.setCurrentTime(0).catch(() => {}); play(); });
  player.on("play", () => {
    paused = false; box.classList.remove("is-paused");
    if (ended) { ended = false; replay.hidden = true; box.classList.remove("is-ended", "is-hard-end"); }
    player.getMuted().then(m => { muted = m; box.classList.toggle("is-muted", m); }).catch(() => {});
    players.forEach(p => { if (p !== player) p.pause().catch(() => {}); });   // one video at a time
  });
  player.on("pause", () => { paused = true; box.classList.add("is-paused"); });
  player.on("ended", () => finish(true));
  player.on("timeupdate", d => {
    duration = d.duration || duration;
    watch.time(d.seconds, d.percent, d.duration, !muted && !paused && !ended);
    if (!ended && !paused && d.duration > 2 && d.seconds >= d.duration - 0.6) return finish(false);
    if (!ended) fill.style.width = (d.percent || 0) * 100 + "%";
  });
  const hit = $(".vp__hit", box);
  hit.addEventListener("pointerdown", e => { touch = e.pointerType === "touch"; });
  hit.addEventListener("click", () => {
    // On phones the first tap on a playing video just shows the controls.
    if (touch && !paused && !box.classList.contains("show-ui") && !(listen && !listen.hidden)) return showUi();
    toggle(); showUi();
  });
  box.addEventListener("pointermove", e => { if (e.pointerType === "mouse") showUi(); });
  listen?.addEventListener("click", unmute);
  $(".vp__toggle", box).addEventListener("click", () => { toggle(); showUi(); });
  $(".vp__mute", box).addEventListener("click", () => { if (listen && !listen.hidden) return unmute(); setMuted(!muted); showUi(); });
  $(".vp__full", box).addEventListener("click", () => {
    if (document.fullscreenElement || document.webkitFullscreenElement) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    const full = box.requestFullscreen || box.webkitRequestFullscreen;
    if (full) full.call(box); else player.requestFullscreen().catch(() => {});
  });
  const track = $(".vp__track", box);
  const seek = pct => { if (duration) player.setCurrentTime(Math.max(0, Math.min(1, pct)) * duration * 0.999).catch(() => {}); };
  track.addEventListener("click", e => { const r = track.getBoundingClientRect(); seek((e.clientX - r.left) / r.width); showUi(); });
  track.addEventListener("keydown", e => {
    const step = { ArrowRight: .05, ArrowLeft: -.05 }[e.key];
    if (step) { e.preventDefault(); seek(parseFloat(fill.style.width || 0) / 100 + step); }
  });
}
// The box takes the video's own shape (e.g. the 4:3 thank-you video), at most 600px tall.
function fitVideoShape(box, player) {
  Promise.all([player.getVideoWidth(), player.getVideoHeight()]).then(([w, h]) => {
    if (!w || !h) return;
    box.style.aspectRatio = w + " / " + h;
    if (h > w * .6) box.style.maxWidth = Math.round(600 * w / h) + "px";
  }).catch(() => {});
}

/* ---------- Sticky button at the bottom: after the hero, hidden while the form is on screen ---------- */
const sticky = $("#sticky-cta");
if (sticky) {
  document.body.classList.add("has-sticky");
  const hero = $(".hero, .v2-hero"), target = $(sticky.dataset.hide);
  const tick = () => {
    const past = window.scrollY > hero.offsetTop + hero.offsetHeight - 80;
    const r = target.getBoundingClientRect();
    sticky.classList.toggle("on", past && !(r.top < innerHeight && r.bottom > 0));
  };
  addEventListener("scroll", tick, { passive: true });
  addEventListener("resize", tick);
  tick();
}

/* ---------- Phone box with a searchable country picker (all countries, US first) ---------- */
// The page keeps its plain <select name="cc"> (so the rest of the code reads form.cc as before); it is hidden and a
// button + searchable list like "🇺🇸 +1 ▾ → 🔎 search → Ukraine +380" sits on top of it.
function phoneField(select, input) {
  if (!select.options.length) select.innerHTML = COUNTRY_OPTIONS;
  const country = () => select.selectedOptions[0]?.dataset.country || "US";
  const wrap = select.parentElement;
  wrap.classList.add("phone--picker");
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "cc-btn"; btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-label", "Country code");
  const pop = document.createElement("div");
  pop.className = "cc-pop"; pop.hidden = true;
  pop.innerHTML = `<div class="cc-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" placeholder="Search country" aria-label="Search country" autocomplete="off"></div><ul class="cc-list" role="listbox"></ul>`;
  select.hidden = true; select.tabIndex = -1;
  wrap.insertBefore(btn, select); wrap.appendChild(pop);
  const search = $("input", pop), list = $(".cc-list", pop);
  const paintBtn = () => { const i = countryInfo(country()); btn.innerHTML = `<span class="cc-flag">${i.flag}</span><span>+${i.code}</span><svg class="cc-caret" viewBox="0 0 24 24" fill="currentColor"><path d="M7 10l5 5 5-5z"/></svg>`; input.placeholder = phoneHint(country()).replace(/^like /, ""); };
  const paintList = q => {
    q = (q || "").trim().toLowerCase().replace(/^\+/, "");
    const rows = COUNTRIES.filter(x => !q || x.name.toLowerCase().includes(q) || x.code.startsWith(q) || x.c.toLowerCase() === q);
    list.innerHTML = rows.map((x, n) => `${n === TOP_COUNTRIES.length && !q ? '<li class="cc-sep" aria-hidden="true"></li>' : ""}<li role="option" data-c="${x.c}" class="${x.c === country() ? "on" : ""}"><span class="cc-flag">${x.flag}</span><span class="cc-name">${esc(x.name)}</span><span class="cc-code">+${x.code}</span></li>`).join("") || `<li class="cc-none">No country found</li>`;
  };
  const pick = c => { const o = [...select.options].find(o => o.dataset.country === c); if (o) { o.selected = true; paintBtn(); } };
  const openPop = () => { paintList(""); pop.hidden = false; btn.setAttribute("aria-expanded", "true"); search.value = ""; if (matchMedia("(hover: hover)").matches) search.focus(); $(".on", list)?.scrollIntoView({ block: "center" }); };
  const closePop = () => { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", () => pop.hidden ? openPop() : closePop());
  search.addEventListener("input", () => paintList(search.value));
  search.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); const f = $("li[data-c]", list); if (f) f.click(); } if (e.key === "Escape") { e.stopPropagation(); closePop(); btn.focus(); } });
  list.addEventListener("click", e => { const li = e.target.closest("li[data-c]"); if (!li) return; pick(li.dataset.c); closePop(); if (input.value.trim()) check(true); input.focus(); });
  document.addEventListener("click", e => { if (!pop.hidden && !wrap.contains(e.target)) closePop(); });

  // → null when empty, else { ok, e164, national, country }. A typed "+44…" switches the country.
  const check = show => {
    const raw = input.value.trim();
    if (!raw) { input.removeAttribute("aria-invalid"); return null; }
    const p = readPhone(raw, country());
    if (p.country && p.country !== country()) pick(p.country);
    if (show) { input.setAttribute("aria-invalid", !p.ok); if (p.ok) input.value = formatPhone(p.national, p.country); }
    return p;
  };
  // Format as they type, keeping the cursor at the end when they're typing at the end.
  input.addEventListener("input", e => {
    const atEnd = input.selectionStart === input.value.length;
    if (atEnd && e.inputType !== "deleteContentBackward") { const v = formatTyping(input.value, country()); if (v !== input.value) input.value = v; }
    if (input.getAttribute("aria-invalid") === "true" && check(false)?.ok) input.removeAttribute("aria-invalid");
  });
  input.addEventListener("blur", () => { if (input.value.trim()) check(true); });
  select.addEventListener("change", () => { paintBtn(); if (input.value.trim()) check(true); });
  paintBtn();
  const problem = p => !p ? "Please add your phone number."
    : !p.ok ? "Please add a valid " + countryInfo(p.country).name + " phone number (" + phoneHint(p.country) + ")." : "";
  return { check, country, pick, problem };
}
const COUNTRY_OPTIONS = COUNTRIES.map(x => `<option value="+${x.code}" data-country="${x.c}">${x.flag} +${x.code}</option>`).join("");
const phoneBad = p => p ? "a valid " + countryInfo(p.country).name + " phone number (" + phoneHint(p.country) + ")" : "a phone number";

/* ======================================================================= */
/* /discord: the opt-in                                            */
/* ======================================================================= */
if (PAGE === "discord") {
  const form = $("#optin-form"), err = $("#optin-error");
  form.cc.innerHTML = COUNTRY_OPTIONS;
  const phone = phoneField(form.cc, form.phone);
  // What they type is kept, so a reload doesn't wipe it.
  const saveDraft = () => store.set("draft", { name: form.name.value, email: form.email.value, phone: form.phone.value, country: phone.country() });
  form.addEventListener("input", saveDraft);
  const draft = store.get("draft") || (lead.email ? { name: lead.name, email: lead.email, phone: lead.phoneNational || "", country: lead.country } : null);
  if (draft) {
    if (draft.country) phone.pick(draft.country);
    ["name", "email", "phone"].forEach(k => { if (!form[k].value && draft[k]) form[k].value = draft[k]; });
  }
  form.addEventListener("submit", e => {
    e.preventDefault();
    form.name.value = tidyName(form.name.value);
    const name = form.name.value, email = form.email.value.trim(), p = phone.check(true);
    const bad = [];
    form.name.setAttribute("aria-invalid", !name); if (!name) bad.push("your name");
    form.phone.setAttribute("aria-invalid", !p?.ok); if (!p?.ok) bad.push(phoneBad(p));
    form.email.setAttribute("aria-invalid", !emailOk(email)); if (!emailOk(email)) bad.push("a valid email");
    if (bad.length) { err.textContent = "Please add " + bad.join(", ") + "."; err.hidden = false; analytics.once("s:optin_error"); return; }
    err.hidden = true;
    lead = { name, email, phone: p.e164, phoneNational: form.phone.value.trim(), country: p.country };
    saveDraft();
    store.set("lead", lead);
    const next = "apply";   // no A/B test any more: everyone goes to /apply
    analytics.set({ ver: TRACK_VER[next] });
    analytics.once("s:optin", { now: true });
    sendLead({ name, email, phone: p.e164, country: p.country, version: document.body.dataset.version || CONFIG.versions[next] });
    try { sessionStorage.setItem("acetrades_just_joined", "1"); } catch {}
    go(next);
  });
  form.addEventListener("focusin", () => analytics.once("s:optin_start"));
  // Load the next page's video player and calendar in hidden frames once they start the form, so page 2 opens fast.
  form.addEventListener("focusin", () => setTimeout(() => {
    [vimeoEmbedUrl(CONFIG.videos.vsl, true, false).href].filter(Boolean).forEach(src => {
      const f = document.createElement("iframe");
      f.src = src; f.title = ""; f.tabIndex = -1; f.setAttribute("aria-hidden", "true");
      f.style.cssText = "position:fixed;left:-10000px;top:0;width:640px;height:360px;opacity:0;pointer-events:none;border:0";
      f.addEventListener("load", () => setTimeout(() => f.remove(), 8000));
      document.body.appendChild(f);
    });
  }, 1500), { once: true });
}

/* ======================================================================= */
/* /apply: VSL, then the application, then the calendar            */
/* ======================================================================= */
if (PAGE === "apply" || PAGE === "apply2") {
  // They just joined: a short burst of blue confetti, once.
  try { if (sessionStorage.getItem("acetrades_just_joined")) { sessionStorage.removeItem("acetrades_just_joined"); confetti(); } } catch {}
  mountVideo($("#vsl"), CONFIG.videos.vsl, { autoplay: true, title: "Watch this first", name: "vsl" });
  const nqBtn = $("#nq-discord");
  if (nqBtn) { nqBtn.href = CONFIG.discordUrl; nqBtn.addEventListener("click", () => analytics.once("s:nq_discord", { now: true })); }
}
if (PAGE === "apply") {
  const quiz = $("#quiz"), form = $("#quiz-form"), bar = $("#quiz-bar"), back = $("#quiz-back");
  const knowThem = !!(lead.name && lead.email && lead.phone);
  const steps = [...QUESTIONS, ...CONTACT_QUESTIONS.filter(q => !(knowThem && q.contact))];
  const answers = {};
  let index = 0, sent = "", advanceTimer = null, phone = null;

  form.innerHTML = steps.map((q, i) => {
    const id = "q-" + q.key, count = "";
    const ok = `<div class="q__actions"><button type="button" class="q__ok">OK <span aria-hidden="true">→</span></button><span class="q__hint">press Enter ↵</span></div>`;
    const field = q.type === "choice"
      ? `<div class="q__opts" role="radiogroup" aria-labelledby="${id}-t">${q.options.map((o, k) =>
          `<label class="q__opt"><input type="radio" name="${q.key}" value="${esc(o)}"><span class="q__key">${String.fromCharCode(65 + k)}</span><span>${esc(o)}</span></label>`).join("")}</div>`
      : q.type === "long"
        ? `<textarea class="input" id="${id}" name="${q.key}" placeholder="${esc(q.placeholder || "")}"></textarea>${ok}`
        : q.type === "phone"
          ? `<div class="phone"><select class="select" name="cc" aria-label="Country code">${COUNTRY_OPTIONS}</select><input class="input" id="${id}" name="phone" type="tel" autocomplete="tel-national" placeholder="${esc(q.placeholder)}"></div>${ok}<p class="q__consent">By continuing, you agree to receive emails, calls and texts (incl. automated) from Ace Trades about your application and our programs. Consent is not a condition of purchase. Msg &amp; data rates may apply. Reply STOP to opt out. <a href="/privacy" target="_blank">Privacy</a> · <a href="/terms" target="_blank">Terms</a></p>`
          : `<input class="input" id="${id}" name="${q.key}" type="${q.type === "email" ? "email" : "text"}" placeholder="${esc(q.placeholder || "")}"${q.autocomplete ? ` autocomplete="${q.autocomplete}"` : ""}>${ok}`;
    return `<div class="q" data-i="${i}" hidden>${count}<label class="q__title" id="${id}-t" for="${id}">${esc(q.title)}</label>${q.help ? `<p class="q__help">${esc(q.help)}</p>` : ""}${field}<p class="q__err" hidden></p></div>`;
  }).join("");
  const stepEls = $$(".q", form);
  if (!knowThem) phone = phoneField(form.cc, form.phone);
  if (lead.name && form.elements.name) form.elements.name.value = lead.name;
  if (lead.email && form.elements.email) form.elements.email.value = lead.email;

  const show = i => {
    clearTimeout(advanceTimer);
    index = i;
    stepEls.forEach((el, k) => { el.hidden = k !== i; el.classList.toggle("is-in", k === i); });
    bar.style.width = (i / steps.length) * 100 + "%";
    back.disabled = i === 0;
    const input = $("input:not([type=radio]), textarea", stepEls[i]);
    if (input && matchMedia("(hover: hover)").matches) input.focus({ preventScroll: true });
  };
  const valueOf = q => q.type === "choice" ? form.querySelector(`input[name="${q.key}"]:checked`)?.value || "" : (form.elements[q.key]?.value || "").trim();
  const next = () => {
    const q = steps[index], el = stepEls[index], err = $(".q__err", el);
    if (q.key === "name") form.elements.name.value = tidyName(form.elements.name.value);
    let value = valueOf(q), problem = "";
    if (q.type === "phone") {
      // Any country: a number with its own +code is taken as typed; otherwise the picked country's code is added.
      const raw = form.elements.phone.value.trim(), digits = raw.replace(/\D/g, "");
      const p = phone.check(true);
      if (p && p.ok) { value = p.e164; lead.country = p.country; }
      else if (raw.startsWith("+") && digits.length >= 8 && digits.length <= 15) { value = "+" + digits; lead.country = ""; }
      else if (!raw.startsWith("+") && digits.length >= 6 && digits.length <= 14) { value = "+" + (form.cc.value || "+1").replace(/\D/g, "") + digits.replace(/^0+/, ""); lead.country = phone.country(); }
      else problem = "Please add a valid phone number (include your country code if it's not in the list, like +234…).";
      if (!problem) { form.elements.phone.removeAttribute("aria-invalid"); lead.phoneNational = raw; }
    }
    else if (!value) problem = q.type === "choice" ? "Please pick an answer." : "Please fill this in.";
    else if (q.type === "email" && !emailOk(value)) problem = "Please enter a valid email.";
    if (problem) { err.textContent = problem; err.hidden = false; return; }
    err.hidden = true;
    answers[q.key] = value;
    if (["name", "email", "phone"].includes(q.key)) { lead[q.key] = value; store.set("lead", lead); }
    else { analytics.once("s:apply_start"); analytics.once("q:a1:" + q.key); }
    const last = index === steps.length - 1;
    if (q.key === "phone") {
      // Name, email and phone given here count as the opt-in (a new row in the sheet, the Discord pipeline in GoHighLevel).
      analytics.once("s:optin", { now: true });
      sendLead({ name: lead.name, email: lead.email, phone: lead.phone, country: lead.country || "" });
      initCalendar();
    }
    if (lead.email && lead.phone) {
      // Each answer is saved as it's given (drop-offs show in the sheet). The last one carries "stage".
      const data = { name: lead.name || "", email: lead.email, ...answers };
      const out = last && CONFIG.disqualify.includes(answers.investment);
      if (last) data.stage = out ? "not_qualified" : "applied";
      const key = JSON.stringify(data);
      if (key !== sent) { sent = key; sendLead(data, "application"); }
      if (last) analytics.once(out ? "s:not_qualified" : "s:applied", { now: true });
    }
    if (!last) return show(index + 1);
    quiz.hidden = true;
    if (CONFIG.disqualify.includes(answers.investment)) {
      $("#nq").hidden = false;
      $("#cal").remove();
    } else {
      initCalendar();
      $("#cal").classList.add("is-open");
    }
    $(".book-panel").scrollIntoView({ behavior: "smooth", block: "start" });
  };
  form.addEventListener("submit", e => e.preventDefault());
  form.addEventListener("click", e => {
    if (e.target.closest(".q__ok")) return next();
    // A pick (even of the answer already chosen) moves on after a moment, so they can see it.
    if (e.target.matches("input[type=radio]")) { clearTimeout(advanceTimer); advanceTimer = setTimeout(next, 450); }
  });
  form.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && e.target.matches("input, textarea")) { e.preventDefault(); next(); }
  });
  back.addEventListener("click", () => { if (index > 0) show(index - 1); });
  show(0);
  if (knowThem) calendarSoon(quiz);   // loads hidden in the background, so it's ready the moment the last answer is in
}

/* ---------- Blue confetti (about 2 seconds, skipped for people who turn motion off) ---------- */
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas"), ctx = c.getContext("2d"), dpr = Math.min(devicePixelRatio || 1, 2);
  c.className = "confetti"; c.setAttribute("aria-hidden", "true");
  document.body.appendChild(c);
  const size = () => { c.width = innerWidth * dpr; c.height = innerHeight * dpr; };
  size();
  const colors = ["#5ef2c4", "#a8f9e0", "#ffd23f", "#ff8a2a", "#ffffff"];
  const bits = Array.from({ length: 160 }, (_, i) => {
    const fromLeft = i % 2 === 0, angle = (fromLeft ? -60 : -120) + (Math.random() - .5) * 50;
    const speed = (9 + Math.random() * 10) * dpr;
    return {
      x: (fromLeft ? .08 : .92) * c.width, y: c.height * .75,
      vx: Math.cos(angle * Math.PI / 180) * speed, vy: Math.sin(angle * Math.PI / 180) * speed,
      w: (6 + Math.random() * 6) * dpr, h: (3 + Math.random() * 4) * dpr,
      r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3, color: colors[i % colors.length],
    };
  });
  const start = performance.now();
  const frame = now => {
    const t = now - start;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1500) / 700);
    bits.forEach(b => {
      b.vy += .35 * dpr; b.vx *= .99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.color;
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
    });
    if (t < 2200) requestAnimationFrame(frame); else c.remove();
  };
  requestAnimationFrame(frame);
}

/* ======================================================================= */
/* /apply-2: VSL, then a short form beside the calendar (iClose style)       */
/* ======================================================================= */
// The calendar sits blurred and locked beside the form and opens once every answer is in. Visitors who didn't
// come through /discord also give name, email and phone at the top; that counts as their opt-in.
const APPLY2_FIELDS = ["experience", "motivation", "investment", "reason", "ready", "instagram"];
if (PAGE === "apply2") {
  const form = $("#apply-form"), cal = $("#booker-cal"), frameBox = $("#cal-frame");
  const knowThem = !!(lead.name && lead.email && lead.phone);
  let phone = null, optinSent = knowThem, sent = "", timer = null, wasOpen = false;
  if (knowThem) $("#contact-fields").remove();
  else {
    form.cc.innerHTML = COUNTRY_OPTIONS;
    phone = phoneField(form.cc, form.phone);
    if (lead.name) form.elements.name.value = lead.name;
    if (lead.email) form.elements.email.value = lead.email;
    form.elements.name.addEventListener("blur", () => { form.elements.name.value = tidyName(form.elements.name.value); });
  }
  const answers = () => Object.fromEntries(APPLY2_FIELDS.map(k => [k, (form.elements[k].value || "").trim()]));
  // Name, email and phone, once all three are valid (→ the opt-in), or null.
  const contact = () => {
    if (knowThem) return null;
    const name = tidyName(form.elements.name.value), email = form.elements.email.value.trim(), p = phone.check(false);
    return name && emailOk(email) && p && p.ok ? { name, email, phone: p.e164, country: p.country, phoneNational: form.elements.phone.value.trim() } : null;
  };
  const update = () => {
    const c = contact();
    if (c && !optinSent) {
      optinSent = true;
      lead = { ...c };
      store.set("lead", lead);
      analytics.once("s:optin", { now: true });
      sendLead({ name: c.name, email: c.email, phone: c.phone, country: c.country }, "optin");
      initCalendar();
    }
    const a = answers(), done = Object.values(a).every(Boolean) && (knowThem || !!c);
    Object.entries(a).forEach(([k, v]) => { if (v) { analytics.once("s:apply_start"); analytics.once("q:a2:" + k); } });
    const out = done && CONFIG.disqualify.includes(a.investment), open = done && !out;
    cal.classList.toggle("is-locked", !open);
    frameBox.inert = !open;
    $("#cal-lock").hidden = open;
    $("#st-form").classList.toggle("on", !open);
    $("#st-book").classList.toggle("on", open);
    // Phones: the calendar is under the form, so bring it into view when it opens.
    if (open && !wasOpen && matchMedia("(max-width: 860px)").matches) cal.scrollIntoView({ behavior: "smooth", block: "start" });
    wasOpen = open;
    // Saved once the form is complete (and again if they change it), a moment later so typing doesn't send a row per key.
    clearTimeout(timer);
    if (!done) return;
    timer = setTimeout(() => {
      const data = { name: lead.name || "", email: lead.email, ...a, stage: out ? "not_qualified" : "applied" }, key = JSON.stringify(data);
      if (key !== sent) { sent = key; sendLead(data, "application"); }
      analytics.once(out ? "s:not_qualified" : "s:applied", { now: true });
      if (out) { $("#booker-body").hidden = true; $(".booker__steps").hidden = true; $("#nq").hidden = false; }
    }, 1500);
  };
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  form.addEventListener("submit", e => e.preventDefault());
  if (knowThem) calendarSoon(form);   // loads behind the blur in the background, so it's ready the moment the form is done
  update();
}

/* ---------- GoHighLevel calendar ---------- */
// The calendar is the heaviest thing on the page, so the video goes first: it loads once the page has finished
// loading (plus a moment), or as soon as they touch the form, whichever comes first. Only ever once.
function calendarSoon(form) {
  let started = false;
  const start = () => { if (!started) { started = true; initCalendar(); } };
  ["pointerdown", "focusin", "keydown"].forEach(ev => form.addEventListener(ev, start, { once: true, passive: true }));
  const afterLoad = () => setTimeout(start, 2000);
  if (document.readyState === "complete") afterLoad(); else addEventListener("load", afterLoad, { once: true });
  setTimeout(start, 9000);   // even if something on the page is slow to finish loading
}
function initCalendar() {
  const frame = $("#cal-frame");
  // Loaded once per person (again only if their email changes). /booking loads it for anyone, filled in if we know them.
  const who = lead.email || "";
  if (!frame || !(CONFIG.ghlCalendarUrl || CONFIG.neetoCal) || (frame.dataset.loaded && frame.dataset.for === who)) return;
  frame.dataset.for = who; frame.dataset.loaded = "1";
  if (CONFIG.ghlCalendarUrl) {
    const url = new URL(CONFIG.ghlCalendarUrl), [firstName, ...rest] = String(lead.name || "").trim().split(/\s+/);
    Object.entries({ first_name: firstName, last_name: rest.join(" "), email: lead.email, phone: lead.phone }).forEach(([k, v]) => { if (v) url.searchParams.set(k, v); });
    const cal = Object.assign(document.createElement("iframe"), { src: url.href, id: "ghl-cal-" + Date.now(), title: "Pick a time for your call" });
    frame.replaceChildren(cal);
    // GoHighLevel's own script makes the frame as tall as the calendar. Without it the calendar scrolls inside the frame.
    document.querySelector('script[src*="form_embed.js"]')?.remove();
    document.head.appendChild(Object.assign(document.createElement("script"), { async: true, src: "https://link.msgsndr.com/js/form_embed.js" }));
    return;
  }
  frame.innerHTML = '<div id="neeto-cal" style="width:100%"></div>';
  window.neetoCal = window.neetoCal || { embed: function () { (neetoCal.q = neetoCal.q || []).push(arguments); } };
  if (!document.querySelector('script[src*="cdn.neetocal.com"]')) {
    const js = document.createElement("script"); js.async = true; js.src = "https://cdn.neetocal.com/javascript/embed.js"; document.head.appendChild(js);
  }
  // Filled in from what they gave us. The sidebar (call title, length) is hidden.
  const fill = Object.fromEntries(Object.entries({ name: lead.name, email: lead.email, phone: (lead.phone || "").replace(/[^\d+]/g, "") }).filter(([, v]) => v));
  neetoCal.embed({
    type: "inline", id: CONFIG.neetoCal.id, organization: CONFIG.neetoCal.organization, slug: CONFIG.neetoCal.slug,
    elementSelector: "#neeto-cal", styles: "height: 100%; width: 100%;",
    queryParams: { dynamicHeight: true, ...fill }, isSidebarAndCoverImgHidden: "true", shouldForwardQueryParams: "false",
  });
}

/* ======================================================================= */
/* /discord/v2: vertical video + button → pop-up opt-in, 3 questions,     */
/* then (if they qualify) the VSL and the booking calendar in the pop-up  */
/* ======================================================================= */
if (PAGE === "discord2") {
  if (V2_VIDEO) mountVideo($("#v2-video"), V2_VIDEO, { autoplay: true, title: "Watch this first", name: "v2video" });
  // "Sensitive content · Watch video" cover over the video: a tap removes it and turns the sound on.
  $("#v2-gate")?.addEventListener("click", e => {
    e.currentTarget.remove();
    analytics.once("s:v2_watch", { now: true });
    $("#v2-video .vp__listen")?.click();
  });
  const overlay = $("#v2-overlay"), sheet = $(".v2-sheet", overlay), form = $("#v2-form"), err = $("#v2-error");
  const qBox = $("#v2-questions"), back = $("#v2-back"), dots = $("#v2-dots");
  form.cc.innerHTML = COUNTRY_OPTIONS;
  const phone = phoneField(form.cc, form.phone);
  if (lead.email) { form.name.value = lead.name || ""; form.email.value = lead.email; form.phone.value = lead.phoneNational || ""; if (lead.country) phone.pick(lead.country); }

  qBox.innerHTML = V2_QUESTIONS.map((q, i) => `<section class="v2-step" data-step="q${i}" hidden>
      <p class="v2-count">Question ${i + 1} of ${V2_QUESTIONS.length}</p>
      <h2>${esc(q.title)}</h2>
      <div class="v2-opts">${q.options.map((o, n) => `<button type="button" class="v2-opt" data-key="${q.key}" data-value="${esc(o)}"><span class="v2-opt__k">${"ABCDEF"[n]}</span><span class="v2-opt__t">${esc(o)}</span><span class="v2-opt__c" aria-hidden="true"></span></button>`).join("")}</div>
    </section>`).join("");
  const order = ["contact", ...V2_QUESTIONS.map((_, i) => "q" + i)];
  dots.innerHTML = order.map(() => "<i></i>").join("") + "<i></i>";
  const answers = {};
  let current = "contact";
  const show = step => {
    current = step;
    $$(".v2-step", overlay).forEach(s => s.hidden = s.dataset.step !== step);
    const idx = order.indexOf(step);
    $$("i", dots).forEach((d, i) => d.classList.toggle("on", idx === -1 ? true : i <= idx));
    back.hidden = !(idx > 0);
    sheet.classList.toggle("v2-sheet--wide", step === "booking");
    sheet.scrollTop = 0;
  };
  const open = () => {
    overlay.hidden = false; requestAnimationFrame(() => overlay.classList.add("open"));
    document.body.style.overflow = "hidden"; document.body.classList.add("v2-open");
    analytics.once("s:v2_open", { now: true });
    if (current === "contact") setTimeout(() => form.name.focus({ preventScroll: true }), 250);
  };
  const close = () => { overlay.classList.remove("open"); document.body.style.overflow = ""; document.body.classList.remove("v2-open"); setTimeout(() => overlay.hidden = true, 200); };
  $$("[data-open-optin]").forEach(b => b.addEventListener("click", open));
  $$("[data-close]", overlay).forEach(b => b.addEventListener("click", close));
  overlay.addEventListener("click", e => { if (e.target === overlay) close(); });
  addEventListener("keydown", e => { if (e.key === "Escape" && !overlay.hidden) close(); });
  back.addEventListener("click", () => { const i = order.indexOf(current); if (i > 0) show(order[i - 1]); });

  // Step 1: name, email, phone → the opt-in (new row in the sheet, Discord pipeline in GoHighLevel).
  form.addEventListener("submit", e => {
    e.preventDefault();
    form.name.value = tidyName(form.name.value);
    const name = form.name.value, email = form.email.value.trim(), p = phone.check(true), bad = [];
    form.name.setAttribute("aria-invalid", !name); if (!name) bad.push("your name");
    form.email.setAttribute("aria-invalid", !emailOk(email)); if (!emailOk(email)) bad.push("a valid email");
    form.phone.setAttribute("aria-invalid", !p?.ok); if (!p?.ok) bad.push(phoneBad(p));
    if (bad.length) { err.textContent = "Please add " + bad.join(", ") + "."; err.hidden = false; return; }
    err.hidden = true;
    const isNew = lead.email !== email;
    lead = { name, email, phone: p.e164, phoneNational: form.phone.value.trim(), country: p.country };
    store.set("lead", lead);
    if (isNew || !store.get("v2_optin")) { sendLead({ name, email, phone: p.e164, country: p.country }); store.set("v2_optin", email); }
    analytics.once("s:optin", { now: true });
    show("q0");
  });
  form.addEventListener("focusin", () => analytics.once("s:optin_start"));

  // Questions: tap an answer → saved straight away, next question. The last one decides what they see.
  qBox.addEventListener("click", e => {
    const b = e.target.closest(".v2-opt"); if (!b || qBox.dataset.busy) return; qBox.dataset.busy = "1"; setTimeout(() => delete qBox.dataset.busy, 400);
    $$(".v2-opt", b.parentElement).forEach(o => o.classList.toggle("on", o === b));
    answers[b.dataset.key] = b.dataset.value;
    const i = order.indexOf(current), last = i === order.length - 1;
    const out = V2_DISQUALIFY.includes(answers.investment);
    const data = { name: lead.name, email: lead.email, phone: lead.phone, ...answers };
    if (last) data.stage = out ? "not_qualified" : "applied";
    sendLead(data, "application");
    analytics.once("s:v2_" + b.dataset.key, { now: true });
    setTimeout(() => {
      if (!last) return show(order[i + 1]);
      if (out) {
        const d = $("#v2-discord"); if (CONFIG.discordUrl) { d.href = CONFIG.discordUrl; d.hidden = false; }
        analytics.once("s:v2_not_qualified", { now: true });
        show("joined");
      } else {
        analytics.once("s:v2_qualified", { now: true });
        show("booking");
        mountVideo($("#v2-vsl"), CONFIG.videos.vsl, { autoplay: true, title: "Watch this first", name: "vsl" });
        initCalendar();
      }
    }, 320);
  });
}

/* ======================================================================= */
/* /booking: just the calendar (the link setters send in DMs)             */
/* ======================================================================= */
// Loaded by trade-check.js.

// GoHighLevel tells the page when the call is booked (["msgsndr-booking-complete", …]); then on to /booked.
let bookingSent = false, calBudget = "";
addEventListener("message", e => {
  if (/[?&]debug\b/.test(location.search)) console.log("[calendar message]", e.origin, e.data);   // add ?debug to the link to see them
  if (!["apply", "apply2", "booking", "discord2"].includes(PAGE) || bookingSent) return;
  let fromCal = false, fromGhl = false;
  try {
    const host = new URL(e.origin).hostname;
    fromGhl = !!CONFIG.ghlCalendarUrl && (host === new URL(CONFIG.ghlCalendarUrl).hostname || /(^|\.)(leadconnectorhq|msgsndr)\.com$/.test(host));
    fromCal = fromGhl || /(^|\.)neetocal\.com$/.test(host);
  } catch {}
  let text = "";
  try { text = typeof e.data === "string" ? e.data : JSON.stringify(e.data); } catch {}
  // NeetoCal tells the page when a meeting is booked; anything that looks like "booked/scheduled/confirmed" counts.
  // Its "booked" message has no answers in it, but just before that one it sends the contact, with the budget question
  // (the contact field "Trading Budget" in GoHighLevel).
  if (fromGhl && /trading_budget/.test(text)) {
    try { calBudget = JSON.parse((typeof e.data === "string" ? JSON.parse(e.data) : e.data)[2]).trading_budget || calBudget; } catch {}
  }
  if (!fromCal || !/(book|schedul|confirm)(ed|ing[_-]?(complete|success|confirmed))|meeting[_-]?(created|scheduled|booked)/i.test(text)) return;
  if (fromGhl && !/booking[-_ ]?complete/i.test(text)) return;   // its other messages (height, page changes) don't count
  bookingSent = true;
  analytics.once("s:booked", { now: true });
  // On /booking we may not know them yet: take their details from the calendar's message when it has them.
  if (!lead.email && window.callCalendar) {
    const c = callCalendar.contactFromMessage(e.data);
    if (c && c.email) { lead = { ...lead, ...c }; store.set("lead", lead); }
  }
  // The sheet matches people by email, so without one there's nothing to fill in (GoHighLevel has the booking anyway).
  const callTime = (window.callCalendar && callCalendar.fromMessage(e.data)) || {};
  const budget = CONFIG.tradeCheck.budgets.find(v => v === calBudget || text.includes(v)) || "";   // /booking: their answer to the calendar's budget question
  if (lead.email) sendLead({ name: lead.name || "", email: lead.email, phone: lead.phone || "", call_time: callTime.start || "", ...(budget && { investment: budget }) }, "booked");
  // The call time, if the calendar's message has it, for "Add it to your calendar" on /booked.
  store.set("booking", { bookedAt: Date.now(), sent: !!lead.email, ...callTime });
  if (PAGE === "booking" && window.onCallBooked) return setTimeout(window.onCallBooked, 1200);   // /booking shows its own next steps
  setTimeout(() => go("booked"), 1500);
});

/* ======================================================================= */
/* /booked                                                          */
/* ======================================================================= */
if (PAGE === "booked") {
  {
    const b = store.get("booking") || {};
    if (lead.email && !b.sent && !(b.bookedAt && Date.now() - b.bookedAt < 6e5 && b.fromPage)) {
      sendLead({ name: lead.name || "", email: lead.email, phone: lead.phone || "" }, "booked");
      analytics.once("s:booked", { now: true });
      store.set("booking", { ...b, bookedAt: b.bookedAt || Date.now(), sent: true });
    }
  }
  mountVideo($("#next-steps"), CONFIG.videos.nextSteps, { autoplay: true, title: "Next steps", name: "nextSteps" });
  const grid = $("#faq-videos");
  grid.innerHTML = CONFIG.faqVideos.filter(([, url]) => url).map(([q], i) =>
    `<article class="vid-card"><h3>${esc(q)}</h3><div class="vslframe" data-faq="${i}"></div></article>`).join("");
  $$("[data-faq]", grid).forEach((box, i) => {
    const [q, url, name] = CONFIG.faqVideos.filter(([, u]) => u)[i];
    videoOnClick(box, url, q, name);
  });
  // Step 3 of "Confirm your call": add-to-calendar links (assets/call-calendar.js). With the call time from the
  // calendar they add the exact event; without it, Google and Outlook open a new event for them to set the time.
  const booking = store.get("booking") || {};
  if (window.callCalendar) {
    const cal = callCalendar.links({ start: booking.start, end: booking.end, minutes: CONFIG.call.minutes, title: CONFIG.call.title, details: CONFIG.call.details, email: lead.email });
    $("#addcal-google").href = cal.google;
    $("#addcal-outlook").href = cal.outlook;
    if (cal.apple) { $("#addcal-apple").href = cal.apple; $("#addcal-apple").hidden = false; }
    if (!booking.start) $("#addcal-hint").textContent = "Tap an icon, then set the time from your confirmation email.";
  }
  ["google", "apple", "outlook"].forEach(k => $("#addcal-" + k)?.addEventListener("click", () => analytics.once("s:addcal_" + k, { now: true })));
}

// Fill the spots numbers on /apply from SPOTS above.
document.querySelectorAll("#spots-count").forEach(el => el.textContent = SPOTS.left + "/" + SPOTS.total);
document.querySelectorAll("[data-spots-left]").forEach(el => el.textContent = SPOTS.left);
