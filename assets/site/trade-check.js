/* /start (send two trades) and /booking (pick a time). Loaded after funnel.js and uses its helpers: CONFIG, store, lead,
   sendLead, phoneField, initCalendar, mountVideo and analytics. Settings are in CONFIG.tradeCheck in funnel.js. */
(() => {
  const TC = CONFIG.tradeCheck;
  const first = n => String(n || "").trim().split(/\s+/)[0] || "";
  const pretty = p => { const x = p && LPN.parse(p, "US"); return x ? x.formatInternational() : p || ""; };
  const later = ms => new Promise(r => setTimeout(r, ms));

  /* ===================================================================== */
  /* /start                                                                */
  /* ===================================================================== */
  if (PAGE === "start") {
    const form = $("#form"), bar = $("#bar"), back = $("#back"), file = $("#file");
    const saved = store.get("trade_check_draft") || {};
    const a = saved.a || {};            // the answers so far (kept, so a reload doesn't lose them; screenshots aren't)
    let on = saved.on || "WhatsApp", current = "market", locked = false, busy = false;
    const shots = [null, null];         // { blob, url }
    // What Andersen says back to an answer, on the next screen. Short, and only things that are true for him.
    const SAY = {
      blown: { "None yet": "Good. Let's keep it that way.", "3 to 5": "I blew my life savings. I get it.", "6 or more": "I blew my life savings. I get it." },
      killed_by: { "I tried to win a loss back": "That was me too.", "I sized up": "Show me where.", "I forced trades near the target": "So close. That one hurts.", "The prop firm rules": "Let's see which one.", "No idea": "That's what I'm here for." },
    };
    const stepEl = s => $(`[data-step="${s}"]`, form);

    // Which questions this person gets. Nobody is asked the size of an account they no longer have.
    const order = () => {
      const prop = a.trading_on === "A prop firm eval" || a.trading_on === "A funded account";
      const size = prop ? ["size_prop"] : a.trading_on === "My own money" ? ["size_own"] : [];
      return ["market", "trading_on", ...size, "experience", "blown", "killed_by", "photos", "name", "number", "email"];
    };
    const saveDraft = () => store.set("trade_check_draft", { a, on });

    const show = (s, push = true) => {
      current = s;
      $$(".step", form).forEach(el => { el.hidden = el.dataset.step !== s; el.classList.toggle("in", el.dataset.step === s); });
      const list = order(), i = list.indexOf(s);
      bar.style.width = (s === "sending" ? 100 : i < 0 ? 0 : (i / list.length) * 100) + "%";
      back.hidden = s === "market" || s === "sending";
      if (s === "killed_by") $("#t-killed_by").textContent = a.blown === "None yet" ? "What do you keep getting wrong?" : "What killed the last one?";
      $$("[data-say]", stepEl(s)).forEach(el => { const t = (SAY[el.dataset.say] || {})[a[el.dataset.say]] || ""; el.textContent = t; el.hidden = !t; });
      if (s === "number") $("#t-number").textContent = `Where should I send your review, ${first(form.name.value)}?`;
      // The phone's own back button goes to the question before, not off the page.
      if (push) { history.pushState({ step: s }, ""); scrollTo(0, 0); $("h1, h2", stepEl(s))?.focus({ preventScroll: true }); }
      analytics.once("q:start:" + s);
    };
    const next = () => { const l = order(); show(l[l.indexOf(current) + 1]); };
    history.replaceState({ step: "market" }, "");
    addEventListener("popstate", e => { if (current !== "sending" && !busy) show((e.state && e.state.step) || "market", false); });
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
      paint(); saveDraft();
      setTimeout(() => { locked = false; if (a.trading_on === "I haven't started yet" && b.dataset.key === "trading_on") show("none"); else next(); }, 170);
    });
    paint();

    /* ---------- The two screenshots ---------- */
    const drawShots = () => {
      $$(".shot").forEach((el, i) => {
        el.innerHTML = shots[i]
          ? `<img src="${shots[i].url}" alt="Trade ${i + 1}"><button type="button" class="del" data-del="${i}" aria-label="Remove trade ${i + 1}">Remove</button>`
          : `<button type="button" class="add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16"/></svg>${i ? "Second trade" : "First trade"}</button>`;
      });
      const n = shots.filter(Boolean).length, btn = $("#photos-next");
      btn.disabled = !n;
      btn.textContent = "Next";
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
        const t = document.createElement("canvas"), side = Math.min(img.naturalWidth, img.naturalHeight);
        t.width = t.height = 160;
        t.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 160, 160);
        return { blob, url: URL.createObjectURL(blob), thumb: t.toDataURL("image/jpeg", .75) };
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
        try { shots[free] = await shrink(f); drawShots(); }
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
    const numberOk = () => {
      const p = phone.check(true);
      showNumber();
      perr.textContent = phone.problem(p); perr.hidden = !!(p && p.ok);
      if (!(p && p.ok)) form.phone.focus();
      return p && p.ok ? p : null;
    };
    $("#number-next").addEventListener("click", () => { if (numberOk()) next(); });

    const nameNext = () => {
      form.name.value = tidyName(form.name.value);
      const ok = !!form.name.value;
      form.name.setAttribute("aria-invalid", !ok); $("#name-err").textContent = "Add your name."; $("#name-err").hidden = ok;
      if (ok) next(); else form.name.focus();
    };
    $("#name-next").addEventListener("click", nameNext);

    /* ---------- Send ---------- */
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (current === "name") return nameNext();                       // Enter in a box
      if (current === "number") { if (numberOk()) next(); return; }
      if (current !== "email" || busy) return;
      const err = $("#email-err"), name = tidyName(form.name.value), email = form.email.value.trim();
      if (!name) return show("name");
      const p = phone.check(false);
      if (!p || !p.ok) return show("number");
      form.email.setAttribute("aria-invalid", !emailOk(email));
      if (!emailOk(email)) { err.textContent = "That email doesn't look right."; err.hidden = false; form.email.focus(); analytics.once("s:optin_error"); return; }
      err.hidden = true; busy = true;
      lead = { name, email, phone: p.e164, phoneNational: form.phone.value.trim(), country: p.country };
      store.set("lead", lead);
      const pics = shots.filter(Boolean);
      const check = { on, picked: pics.length, sent: 0, killed: a.killed_by || "", at: Date.now() };
      store.set("trade_check", check); store.set("booking", {});
      // The answers go first and on their own, so a slow photo can never lose the lead.
      sendLead({ name, email, phone: lead.phone, country: lead.country, ...a, contact_on: on, note: form.note.value.trim(),
        photo_count: String(pics.length), stage: "trades_in" }, "optin");
      analytics.once("s:optin", { now: true });
      if (pics.length) {
        $("#thumbs").innerHTML = pics.map(x => `<img src="${x.url}" alt="">`).join("");
        show("sending", false);
        const load = $("#load");
        [18, 38, 56, 70, 80, 87].forEach((w, i) => setTimeout(() => { load.style.width = w + "%"; }, 250 + i * 900));
        if (await uploadShots(pics, email)) check.sent = pics.length;
        // Small copies for the next page, so they see their own trades there. Only in this browser tab.
        try { if (check.sent) sessionStorage.setItem("acetrades_thumbs", JSON.stringify(pics.map(x => x.thumb))); } catch {}
        load.style.width = "100%";
        store.set("trade_check", check);
        await later(250);
      } else await later(350);
      store.set("trade_check_draft", {});
      go("booking");
    });

    // The screenshots, to the same Google script as the answers. True only when it says it has them.
    async function uploadShots(pics, email) {
      const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(blob); });
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000);
      try {
        const photos = await Promise.all(pics.map(async s => ({ type: "image/jpeg", data: await b64(s.blob) })));
        const r = await fetch(CONFIG.leadSheetUrl + "?source=photos", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ email, photos }), signal: stop.signal });
        const out = await r.json();
        return !!(out && out.ok && out.saved === pics.length);
      } catch { analytics.once("s:photos_failed"); return false; }
      finally { clearTimeout(timer); }
    }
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

    // What Andersen looks at first, from their own answer. He sees the same answer in the "Record this one" message.
    const LOOK = {
      "I tried to win a loss back": "I'll look at what you do after a loss.",
      "I sized up": "I'll look at your size first.",
      "I forced trades near the target": "I'll look at what you do near the target.",
      "The prop firm rules": "I'll check them against the prop firm rules.",
      "No idea": "I'll find what you're missing before the call.",
      "": "I go through your trades before the call.",
    };
    if (known) {
      const got = check.sent > 0;
      $("#pick-title").textContent = got ? `Got them, ${name}. When are you free to talk?` : `Hey ${name}, when are you free to talk?`;
      $("#pick-lead").textContent = LOOK[check.killed] || LOOK[""];
      let thumbs = [];
      try { thumbs = JSON.parse(sessionStorage.getItem("acetrades_thumbs") || "[]"); } catch {}
      if (got && thumbs.length) {
        $("#thumbs").append(...thumbs.filter(t => /^data:image\/jpeg;base64,/.test(t)).map(t => Object.assign(new Image(), { src: t, alt: "Your trade" })));
        $("#thumbs").hidden = false;
      }
      const paintWa = () => {
        const missing = got ? "" : check.picked ? " Your screenshots didn't come through, send them there." : " Send your 2 trades there.";
        wa.innerHTML = `Your review goes to <b>${esc(pretty(lead.phone))}</b> ${onWa ? "on WhatsApp" : "by text"}.${missing} <button type="button">Change</button>`;
        wa.classList.toggle("is-text", !onWa); wa.hidden = false;
        $("button", wa).addEventListener("click", () => { fix.hidden = false; fix.phone.focus(); });
      };
      paintWa();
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
      const b = store.get("booking") || {}, start = b.start ? new Date(b.start) : null;
      $("#pick").hidden = true; $("#done").hidden = false;
      $("#done-title").textContent = name ? `You're in, ${name}.` : "You're in.";
      if (start) $("#done-when").textContent = start.toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
      if (known) {
        const open = $("#wa-open"), title = $("#todo-wa-title"), text = $("#todo-wa-text");
        text.textContent = check.sent ? "" : "Send me your 2 trades there before the call.";
        if (onWa && TC.whatsapp) {
          title.textContent = "Text me so I have your number";
          open.href = "https://wa.me/" + TC.whatsapp.replace(/\D/g, "") + "?text=" + encodeURIComponent(`Yo Andersen, it's ${name}. I just booked my call. ` + (check.sent ? "You've got my trades." : "Here are my 2 trades:"));
          open.hidden = false;
          open.addEventListener("click", () => analytics.once("s:wa_open", { now: true }));
        } else title.innerHTML = `Watch your ${onWa ? "WhatsApp" : "texts"}. I'm writing to ${esc(pretty(lead.phone)).replace(/ /g, "&nbsp;")}.`;
      } else $("#todo-wa").hidden = true;
      if (!lead.email) $("#todo-money").hidden = true;
      const c = callCalendar.links({ start: b.start, end: b.end, minutes: TC.minutes, title: "Going through my trades with Andersen's team", details: "The call link is in your email.", email: lead.email });
      $("#add-google").href = c.google; $("#add-outlook").href = c.outlook;
      if (c.apple) { $("#add-apple").href = c.apple; $("#add-apple").hidden = false; }
      scrollTo(0, 0); $("#done-title").focus({ preventScroll: true });
    };
    $("#money").addEventListener("click", e => {
      const b = e.target.closest(".opt");
      if (!b) return;
      $$(".opt", $("#money")).forEach(o => o.setAttribute("aria-pressed", o === b));
      $("#money-ok").hidden = false;
      sendLead({ name: lead.name || "", email: lead.email, investment: b.dataset.value, stage: "money" }, "application");
      analytics.once("s:money", { now: true });
    });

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
