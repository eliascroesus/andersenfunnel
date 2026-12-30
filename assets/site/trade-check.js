/* /start (send a trade) and /booking (pick a time). Loaded after funnel.js and uses its helpers: CONFIG, store, lead,
   sendLead, phoneField, initCalendar, mountVideo and analytics. Settings are in CONFIG.tradeCheck in funnel.js. */
(() => {
  const TC = CONFIG.tradeCheck;
  const first = n => String(n || "").trim().split(/\s+/)[0] || "";
  const pretty = p => { const x = p && LPN.parse(p, "US"); return x ? x.formatInternational() : p || ""; };
  const later = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- The 20 spots ----------
     The lead sheet knows how many people from /start have booked, so the board always shows the real number and the
     limit disappears once they're gone. Until the sheet has answered (or if it can't), there's only the sentence. */
  const left = () => { const n = store.get("live_booked"); return typeof n === "number" ? Math.max(0, TC.live - n) : null; };
  const isLive = () => !!TC.live && left() !== 0;
  const loadLive = async then => {
    if (!TC.live) return;
    try {
      const out = await (await fetch(CONFIG.leadSheetUrl + "?live=1")).json();
      if (typeof out.booked === "number") { store.set("live_booked", out.booked); then(); }
    } catch {}
  };

  // A small tap you can feel, on phones that allow it.
  const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };
  const confetti = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = document.createElement("canvas"), x = c.getContext("2d"), k = Math.min(2, devicePixelRatio || 1);
    c.id = "confetti"; c.width = innerWidth * k; c.height = innerHeight * k; document.body.append(c);
    const bits = Array.from({ length: 110 }, (_, i) => ({ x: c.width * (i % 2 ? .1 : .9), y: c.height * .45, vx: (i % 2 ? 1 : -1) * (2 + Math.random() * 9) * k, vy: -(7 + Math.random() * 12) * k,
      s: (5 + Math.random() * 6) * k, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: ["#1d6cf0", "#18a957", "#ffb020", "#7fb0ff", "#ff6b6b"][i % 5] }));
    const start = performance.now();
    (function draw(now) {
      const t = now - start;
      x.clearRect(0, 0, c.width, c.height);
      if (t > 2600) return c.remove();
      x.globalAlpha = Math.min(1, (2600 - t) / 700);
      bits.forEach(b => { b.vy += .42 * k; b.vx *= .985; b.x += b.vx; b.y += b.vy; b.r += b.vr; x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.fillStyle = b.c; x.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * .62); x.restore(); });
      requestAnimationFrame(draw);
    })(start);
  };

  /* ---------- The screenshot ----------
     /start packs it, /booking sends it to the same Google script as the answers. It waits in sessionStorage in between,
     and stays there until the script says it has it, so a reload tries again. */
  const PHOTOS = "acetrades_photos";
  const packShots = async (pics, email) => {
    if (!pics.length) return "";
    const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(blob); });
    try { return JSON.stringify({ email, photos: await Promise.all(pics.map(async s => ({ type: "image/jpeg", data: await b64(s.blob) }))) }); } catch { return ""; }
  };
  const postShots = async body => {   // true only when the script says it saved them
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000);
    try {
      const out = await (await fetch(CONFIG.leadSheetUrl + "?source=photos", { method: "POST", headers: { "Content-Type": "text/plain" }, body, signal: stop.signal })).json();
      return !!(out && out.ok && out.saved > 0);
    } catch { return false; }
    finally { clearTimeout(timer); }
  };

  /* ===================================================================== */
  /* /start                                                                */
  /* ===================================================================== */
  if (PAGE === "start") {
    const form = $("#form"), bar = $("#bar"), back = $("#back"), file = $("#file");
    const saved = store.get("trade_check_draft") || {};
    const a = {};                       // the answers so far (kept, so a reload doesn't lose them; screenshots aren't)
    ["trading_on", "account_size", "experience"].forEach(k => { if (saved.a && saved.a[k]) a[k] = saved.a[k]; });
    let on = saved.on || "WhatsApp", current = "photos", locked = false, busy = false;
    const shots = [null];               // { blob, url }; add a null for each extra screenshot
    const stepEl = s => $(`[data-step="${s}"]`, form);

    // Which questions this person gets. Nobody is asked the size of an account they no longer have.
    const order = () => {
      const prop = a.trading_on === "A prop firm eval" || a.trading_on === "A funded account";
      const size = prop ? ["size_prop"] : a.trading_on === "My own money" ? ["size_own"] : a.trading_on ? [] : ["size"];   // "size": counted until we know which one
      return ["photos", "trading_on", ...size, "experience", "number", "person"];
    };
    const saveDraft = () => store.set("trade_check_draft", { a, on });

    const show = (s, push = true) => {
      current = s;
      $$(".step", form).forEach(el => { el.hidden = el.dataset.step !== s; el.classList.toggle("in", el.dataset.step === s); });
      const list = order(), i = list.indexOf(s);
      // The bar moves fastest at the start (the screenshot is the biggest step). In experiments that kept more people
      // going than a bar at a steady pace.
      bar.style.width = Math.max(4, i < 0 ? 100 : 100 * (1 - (1 - i / list.length) ** 1.8)) + "%";
      back.hidden = s === "photos";
      if (s === "person") $("#t-person").textContent = shots.some(Boolean) ? "Who's sending it?" : "Who's this?";
      // The phone's own back button goes to the question before, not off the page.
      if (push) { history.pushState({ step: s }, ""); scrollTo(0, 0); $("h1, h2", stepEl(s))?.focus({ preventScroll: true }); }
      analytics.once("q:start:" + s);
    };
    const next = () => { const l = order(); show(l[l.indexOf(current) + 1]); };
    history.replaceState({ step: "photos" }, "");
    addEventListener("popstate", e => { if (!busy) show((e.state && e.state.step) || "photos", false); });
    back.addEventListener("click", () => history.back());

    // Tap an answer → next question.
    const paint = () => $$(".opt", form).forEach(b => b.setAttribute("aria-pressed", a[b.dataset.key] === b.dataset.value));
    form.addEventListener("click", e => {
      const b = e.target.closest(".opt");
      if (!b || locked) return;
      locked = true;
      analytics.once("s:optin_start");
      if (b.dataset.key === "trading_on" && a.trading_on !== b.dataset.value) delete a.account_size;
      a[b.dataset.key] = b.dataset.value;
      paint(); saveDraft(); buzz(12);
      setTimeout(() => { locked = false; if (a.trading_on === "I haven't started yet" && b.dataset.key === "trading_on") show("none"); else next(); }, 200);
    });
    paint();

    /* ---------- The screenshot ---------- */
    const drawShots = () => {
      $$(".shot").forEach((el, i) => {
        el.innerHTML = shots[i]
          ? `<img src="${shots[i].url}" alt="Your trade"><button type="button" class="del" data-del="${i}" aria-label="Remove screenshot">Remove</button>`
          : `<button type="button" class="add"><svg class="ghost" viewBox="0 0 160 96" preserveAspectRatio="none" aria-hidden="true"><path d="M7 62v12M4 66h6v4h-6zM18 54v16M15 58h6v8h-6zM29 48v14M26 52h6v6h-6zM41 48v12M38 52h6v4h-6zM52 40v20M49 44h6v12h-6zM63 32v16M60 36h6v8h-6zM74 32v13M71 36h6v5h-6zM85 26v19M82 30h6v11h-6zM97 18v16M94 22h6v8h-6zM108 18v12M105 22h6v4h-6zM119 22v44M116 26h6v36h-6zM130 58v20M127 62h6v12h-6zM141 64v14M138 68h6v6h-6zM153 64v22M150 68h6v14h-6z" fill="#1d6cf0" stroke="#1d6cf0"/></svg><i class="plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></i><span>Add screenshot</span></button>`;
      });
      const n = shots.filter(Boolean).length, btn = $("#photos-next");
      btn.hidden = !n;
      $("#photos-later").hidden = n > 0;
    };
    // Phone photos are several MB: make them at most 1800px, which is still easy to read on a chart.
    const shrink = async f => {
      const url = URL.createObjectURL(f);
      try {
        const img = new Image(); img.src = url; await img.decode();
        const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .86));
        if (!blob) throw new Error("no blob");
        return { blob, url: URL.createObjectURL(blob) };
      } finally { URL.revokeObjectURL(url); }
    };
    $(".shots").addEventListener("click", e => {
      const del = e.target.closest("[data-del]");
      if (del) { shots[+del.dataset.del] = null; drawShots(); }
      else if (e.target.closest(".add")) { file.value = ""; file.click(); }
    });
    file.addEventListener("change", async () => {
      const err = $("#photo-err"), files = [...file.files];
      err.hidden = true;
      for (const f of files) {
        const free = shots.indexOf(null);
        if (free < 0) break;
        try { shots[free] = await shrink(f); drawShots(); buzz(18); }
        catch { err.textContent = "That file didn't open. Try a normal screenshot or photo."; err.hidden = false; }
      }
    });
    drawShots();
    $("#photos-next").addEventListener("click", next);
    $("#photos-later").addEventListener("click", () => { analytics.once("s:photos_later"); next(); });

    /* ---------- The number ---------- */
    form.cc.innerHTML = COUNTRY_OPTIONS;
    const phone = phoneField(form.cc, form.phone), perr = $("#phone-err"), goes = $("#goes");
    if (lead.country) phone.pick(lead.country);
    else {   // start on the country they're in, going by the phone's language and region
      const region = (navigator.language || "").split("-")[1];
      if (region && COUNTRIES.some(c => c.c === region.toUpperCase())) phone.pick(region.toUpperCase());
    }
    if (lead.phoneNational) form.phone.value = lead.phoneNational;
    if (lead.name) form.name.value = lead.name;
    if (lead.email) form.email.value = lead.email;
    // Their own number shown back to them in full is the easiest way to spot a typo.
    const showNumber = () => {
      const p = form.phone.value.trim() ? readPhone(form.phone.value, phone.country()) : null;
      goes.hidden = !(p && p.ok);
      if (p && p.ok) { goes.innerHTML = `<b>${esc(pretty(p.e164))}</b> ${on === "WhatsApp" ? "on WhatsApp" : "by text"}, right?`; perr.hidden = true; }
      goes.classList.toggle("is-wa", on === "WhatsApp");
    };
    const setOn = v => {
      on = v;
      $$(".pick button").forEach(b => b.setAttribute("aria-pressed", b.dataset.on === v));
      saveDraft(); showNumber();
    };
    $(".pick").addEventListener("click", e => { const b = e.target.closest("button"); if (b) setOn(b.dataset.on); });
    ["input", "change"].forEach(ev => stepEl("number").addEventListener(ev, showNumber));
    stepEl("number").addEventListener("click", () => setTimeout(showNumber, 0));   // after picking a country
    setOn(on);
    // Red goes away as soon as they fix it.
    [["name", "#name-err"], ["phone", "#phone-err"], ["email", "#email-err"]].forEach(([k, e]) => form[k].addEventListener("input", () => { form[k].removeAttribute("aria-invalid"); $(e).hidden = true; }));
    const numberOk = () => {
      const p = phone.check(true);
      showNumber();
      perr.textContent = phone.problem(p); perr.hidden = !!(p && p.ok);
      if (!(p && p.ok)) form.phone.focus();
      return p && p.ok ? p : null;
    };
    $("#number-next").addEventListener("click", () => { if (numberOk()) next(); });
    /* ---------- Send ---------- */
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (current === "number") { if (numberOk()) next(); return; }   // Enter in the box
      if (current !== "person" || busy) return;
      const name = form.name.value = tidyName(form.name.value), email = form.email.value.trim();
      const bad = (box, err, text) => { box.setAttribute("aria-invalid", !!text); err.textContent = text; err.hidden = !text; return text ? box : null; };
      const noName = bad(form.name, $("#name-err"), name ? "" : "Add your name.");
      const noEmail = bad(form.email, $("#email-err"), emailOk(email) ? "" : "That email doesn't look right.");
      if (noName || noEmail) { (noName || noEmail).focus(); analytics.once("s:optin_error"); return; }
      const p = phone.check(false);
      if (!p || !p.ok) return show("number");
      busy = true;
      lead = { name, email, phone: p.e164, phoneNational: form.phone.value.trim(), country: p.country };
      store.set("lead", lead);
      const pics = shots.filter(Boolean);
      const check = { on, picked: pics.length, sent: 0, at: Date.now() };
      store.set("trade_check", check); store.set("booking", {});
      // The answers go first and on their own, so a slow photo can never lose the lead.
      sendLead({ name, email, phone: lead.phone, country: lead.country, ...a, contact_on: on,
        photo_count: String(pics.length), stage: "trades_in" }, "optin");
      analytics.once("s:optin", { now: true });
      // Straight on to /booking: it uploads the screenshot in the background. Only a browser that can't hold on to the
      // picture between the two pages uploads it here first.
      const send = $("#send"); send.disabled = true; send.textContent = "Sending…"; bar.style.width = "100%";
      try { sessionStorage.removeItem(PHOTOS); } catch {}
      const [photos] = await Promise.all([packShots(pics, email), later(350)]);
      if (photos) try { sessionStorage.setItem(PHOTOS, photos); } catch {
        check.sent = await postShots(photos) ? pics.length : 0; store.set("trade_check", check);
      }
      store.set("trade_check_draft", {});
      go("booking");
    });

    // Back from /booking with the phone's back button: the page as it was, but with the button working again.
    addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
  }

  /* ===================================================================== */
  /* /booking                                                              */
  /* ===================================================================== */
  if (PAGE === "booking") {
    const check = store.get("trade_check");              // null for people a setter sent straight here
    const known = !!(check && lead.email && lead.phone);
    if (known) document.body.dataset.version = "Trade Check";
    $$("[data-minutes]").forEach(el => { el.textContent = TC.minutes; });
    const name = first(lead.name), wa = $("#wa"), fix = $("#fix");
    const onWa = !!check && check.on === "WhatsApp";

    const how = onWa ? "WhatsApp" : "text";
    let waiting = "";                                   // a screenshot that still has to be sent
    try { waiting = (known && sessionStorage.getItem(PHOTOS)) || ""; } catch {}
    // The board: taken spots grey, the next free one is theirs to take.
    const offer = () => {
      const n = left(), board = isLive() && n !== null, taken = TC.live - n;
      $("#spots").hidden = !isLive();
      $("#spots-text").textContent = `Only ${TC.live} spots for ${TC.liveYear}.`;
      $("#dots").hidden = !board;
      if (!board) return;
      $("#dots").innerHTML = Array.from({ length: TC.live }, (_, i) => `<i style="--n:${i}" class="${i < taken ? "taken" : i === taken ? "yours" : ""}"></i>`).join("");
      if (taken > 0) $("#spots-text").textContent += n === 1 ? " 1 left." : ` ${n} left.`;
    };
    offer(); loadLive(offer);
    if (known) {
      $("#pick-title").textContent = `Want to go through it live, ${name}?`;
      const paintWa = () => {
        const to = `<b>${esc(pretty(lead.phone))}</b>`;
        wa.innerHTML = (check.sent > 0 || waiting ? `Can't make it? All good. I'll still ${how} your breakdown to ${to}.`
          : `${check.picked ? "Your screenshot didn't upload. " : ""}I'll ${how} you at ${to}. Send me your trade there and I'll break it down either way.`) + ` <button type="button">Change number</button>`;
        wa.hidden = false;
        $("button", wa).addEventListener("click", () => { fix.hidden = false; fix.phone.focus(); });
      };
      paintWa();
      if (waiting) (async () => {
        const ok = await postShots(waiting) || (await later(4000), await postShots(waiting));
        if (ok) { check.sent = check.picked; try { sessionStorage.removeItem(PHOTOS); } catch {} } else analytics.once("s:photos_failed");
        waiting = ""; store.set("trade_check", { ...store.get("trade_check"), sent: check.sent });
        paintWa();
      })();
      fix.cc.innerHTML = COUNTRY_OPTIONS;
      const phone = phoneField(fix.cc, fix.phone);
      if (lead.country) phone.pick(lead.country);
      fix.phone.value = lead.phoneNational || "";
      fix.addEventListener("submit", e => {
        e.preventDefault();
        const p = phone.check(true), err = $("#fix-err");
        err.textContent = phone.problem(p); err.hidden = !!(p && p.ok);
        if (!p || !p.ok) return;
        lead = { ...lead, phone: p.e164, phoneNational: fix.phone.value.trim(), country: p.country };
        store.set("lead", lead);
        sendLead({ name: lead.name, email: lead.email, phone: lead.phone, country: lead.country }, "application");
        fix.hidden = true; paintWa();
        const f = $("#cal-frame"); delete f.dataset.loaded; initCalendar();   // the calendar gets the new number too
      });
    }
    if (TC.video) { $("#note-video").hidden = false; mountVideo($("#note-video"), TC.video, { title: "A message from Andersen", name: "tradecheck" }); }

    /* ---------- After they booked (funnel.js calls this when the calendar says so) ---------- */
    window.onCallBooked = () => {
      const b = store.get("booking") || {}, start = b.start ? new Date(b.start) : null, free = left();
      $("#pick").hidden = true; $("#done").hidden = false;
      $("#done-title").textContent = name ? `You're booked, ${name}.` : "You're booked.";
      if (start) $("#done-when").textContent = start.toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
      if (isLive() && free) { $("#done-spot").textContent = `Spot ${TC.live - free + 1} of ${TC.live} is yours`; $("#done-spot").hidden = false; }
      confetti(); buzz([25, 50, 25, 50, 60]);
      if (known) {
        const open = $("#wa-open"), title = $("#todo-wa-title"), text = $("#todo-wa-text");
        text.textContent = check.sent || waiting ? "" : "Send me your trade there.";
        if (onWa && TC.whatsapp) {
          title.textContent = "Now send me a WhatsApp.";
          open.href = "https://wa.me/" + TC.whatsapp.replace(/\D/g, "") + "?text=" + encodeURIComponent(`Yo Andersen, it's ${name}. I just booked my call. ` + (check.sent || waiting ? "You've got my trade." : "Here is my trade:"));
          open.hidden = false;
          open.addEventListener("click", () => analytics.once("s:wa_open", { now: true }));
        } else title.textContent = `I'll ${how} you before the call.`;
      } else $("#todo-wa").hidden = true;
      const c = callCalendar.links({ start: b.start, end: b.end, minutes: TC.minutes, title: "Live trade review with Ace Trades", details: "The call link is in your email.", email: lead.email });
      $("#add-google").href = c.google; $("#add-outlook").href = c.outlook;
      if (c.apple) { $("#add-apple").href = c.apple; $("#add-apple").hidden = false; }
      scrollTo(0, 0); $("#done-title").focus({ preventScroll: true });
    };
    // Their budget is a required question on the calendar's own form (GoHighLevel), after picking a time. It gets to the
    // sheet with the booking: from the calendar's message here, or from GoHighLevel's webhook.
    if (!qs.has("booked")) initCalendar();

    // Backup: set NeetoCal's "redirect after booking" to /booking?booked=1. If it opens inside the calendar's own
    // frame it moves the whole page there. They only count as booked once.
    if (qs.has("booked")) {
      if (window.top !== window.self) { try { window.top.location.href = location.href; } catch {} }
      else {
        const b = store.get("booking") || {};
        if (lead.email && !b.sent) {
          sendLead({ name: lead.name || "", email: lead.email, phone: lead.phone || "" }, "booked");
          analytics.once("s:booked", { now: true });
          store.set("booking", { ...b, bookedAt: Date.now(), sent: true });
        }
        window.onCallBooked();
      }
    }
  }
})();
