/* MEDIA CLEANER — Photo Studio v2 Controller
 * Photo-only studio: Exact star removal + real binary AI/C2PA/XMP/IPTC/EXIF stripper & verifier.
 */
(function () {
  "use strict";

  const $ = id => document.getElementById(id);

  // Crisp Lucide-style inline SVG icons (zero emojis)
  const ICO = {
    upload: `<svg class="ico ico-xl" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
    image: `<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>`,
    shield: `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    shieldCheck: `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
    sparkle: `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>`,
    check: `<svg class="ico ico-sm" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`,
    alert: `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    download: `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    copy: `<svg class="ico ico-sm" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    sliders: `<svg class="ico ico-sm" viewBox="0 0 24 24"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/></svg>`,
    eye: `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
    target: `<svg class="ico ico-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>`,
    refresh: `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
    x: `<svg class="ico ico-sm" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    splitHandle: `<svg class="ico ico-sm" viewBox="0 0 24 24"><polyline points="9 18 3 12 9 6"/><polyline points="15 6 21 12 15 18"/></svg>`,
    sun: `<svg class="ico ico-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
    moon: `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
    trash: `<svg class="ico ico-sm" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
    info: `<svg class="ico ico-sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
  };

  // Instantiate exact original pattern engine (+ Tier-2 glow inpaint & drag-box erase)
  const engine = createAlgorithmEngine(WM_B64, BIG_B64);

  const state = {
    items: [],
    nextId: 1,
    activeUrls: new Set(),
    viewerUrl: null,
    theme: localStorage.getItem("mc_photo_theme") || "dark"
  };

  function trackUrl(u) { if (u) state.activeUrls.add(u); return u; }
  function releaseUrl(u) {
    if (!u) return;
    state.activeUrls.delete(u);
    try { URL.revokeObjectURL(u); } catch (_) {}
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[ch]));
  }

  function fmtBytes(n) {
    if (!Number.isFinite(n) || n <= 0) return "0 B";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function toast(msg, kind = "info", ms = 2600) {
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    const icon = kind === "ok" ? ICO.shieldCheck : kind === "warn" ? ICO.alert : kind === "err" ? ICO.alert : ICO.info;
    el.innerHTML = `${icon}<span>${esc(msg)}</span>`;
    $("toastStack").appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(10px) scale(0.96)";
      el.style.transition = "all 0.22s ease";
      setTimeout(() => el.remove(), 240);
    }, ms);
  }

  function applyTheme(t) {
    state.theme = t === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", state.theme);
    try { localStorage.setItem("mc_photo_theme", state.theme); } catch (_) {}
    const btn = $("btnTheme");
    if (btn) btn.innerHTML = state.theme === "dark" ? ICO.sun : ICO.moon;
  }

  function globalOpts() {
    return {
      format: $("optFormat").value,
      stripMeta: $("optStripMeta").checked,
      neutralName: $("optNeutralName").checked,
      autoInpaint: $("optAutoInpaint").checked,
      grain: parseFloat($("optGrain").value) || 0
    };
  }

  function mimeFor(fmt) {
    if (fmt === "jpg") return "image/jpeg";
    if (fmt === "webp") return "image/webp";
    return "image/png";
  }

  function cleanFilename(origName, fmt, idx) {
    if (globalOpts().neutralName) return MetadataCleaner.makeNeutralFilename(fmt, idx);
    const stem = (origName || "photo").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|]+/g, "_");
    return `${stem}-clean.${fmt}`;
  }

  function triggerDownload(name, blob) {
    const url = trackUrl(URL.createObjectURL(blob));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => releaseUrl(url), 4000);
  }

  function openViewer(blob, title) {
    if (state.viewerUrl) releaseUrl(state.viewerUrl);
    state.viewerUrl = trackUrl(URL.createObjectURL(blob));
    $("viewImg").src = state.viewerUrl;
    $("viewTitle").textContent = title || "Cleaned Photo";
    $("viewerDlg").showModal();
  }

  function openMetadataDialog(it) {
    const before = it.metaBefore || { format: "IMAGE", entries: [], aiTags: [] };
    const after = it.metaAfter || { format: "IMAGE", entries: [], aiTags: [] };

    const beforeHtml = before.entries.length
      ? before.entries.map(e => `
          <li class="meta-item ${e.isAi ? "ai" : ""}">
            <span>${esc(e.label)}${e.detail ? `<br><small style="opacity:.75">${esc(e.detail)}</small>` : ""}</span>
            <span class="meta-tag-chip">${e.isAi ? "AI" : fmtBytes(e.bytes)}</span>
          </li>`).join("")
      : `<li class="meta-item"><span>No metadata segments found in source bytes.</span></li>`;

    const afterHtml = after.entries.length
      ? after.entries.map(e => `
          <li class="meta-item">
            <span>${esc(e.label)}</span>
            <span class="fmt-badge">${fmtBytes(e.bytes)}</span>
          </li>`).join("")
      : `<li class="meta-item" style="border:1px solid var(--ok-line);color:var(--ok);">
           <span>Verified clean — 0 EXIF, 0 XMP, 0 IPTC, 0 C2PA/JUMBF, 0 GPS, 0 AI text chunks.</span>
         </li>`;

    $("metaDlgTitle").textContent = it.file.name;
    $("metaDlgBody").innerHTML = `
      <div class="meta-compare-grid">
        <div class="meta-col">
          <h4>Before (${before.entries.length})</h4>
          <ul class="meta-list">${beforeHtml}</ul>
        </div>
        <div class="meta-col clean">
          <h4>After (${after.aiTags.length} AI)</h4>
          <ul class="meta-list">${afterHtml}</ul>
        </div>
      </div>
      <div class="meta-note">
        <strong>Stripped:</strong> C2PA, JUMBF, IPTC DigitalSourceType, XMP, EXIF, GPS &amp; PNG text chunks.<br>
        <strong>Note:</strong> Invisible pixel-level watermarks (e.g. SynthID) are not claimed removed.
      </div>
    `;
    $("metaDlg").showModal();
  }

  function updateStats() {
    const total = state.items.length;
    const bar = $("statsBar");
    bar.hidden = total === 0;
    if (!total) return;

    let stars = 0, metaStripped = 0, ready = 0;
    for (const it of state.items) {
      if (it.done) ready++;
      if (it.starRemoved) stars++;
      if (it.metaBefore) metaStripped += it.metaBefore.entries.length;
    }
    $("stTotal").textContent = String(total);
    $("stStars").textContent = String(stars);
    $("stMeta").textContent = String(metaStripped);
    $("btnSaveAll").disabled = ready === 0;
    $("btnSaveAllLabel").textContent = ready > 1 ? `Download All (${ready})` : "Download";
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = trackUrl(URL.createObjectURL(file));
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => {
        releaseUrl(url);
        reject(new Error("Could not decode image file. Try PNG, JPG, or WebP."));
      };
      img.src = url;
    });
  }

  function applySubtleGrain(px, w, h, amountPct) {
    if (!amountPct || amountPct <= 0) return;
    const amp = (amountPct / 100) * 6.5; // gentle natural sensor grain (0.5%–3% => ~3–19 max, centered at 0)
    let seed = (Date.now() & 0x7fffffff) || 9187;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed / 4294967296) - 0.5; };
    const n = w * h * 4;
    for (let i = 0; i < n; i += 4) {
      const d = (rnd() + rnd()) * amp;
      px[i]     = Math.max(0, Math.min(255, Math.round(px[i] + d)));
      px[i + 1] = Math.max(0, Math.min(255, Math.round(px[i + 1] + d)));
      px[i + 2] = Math.max(0, Math.min(255, Math.round(px[i + 2] + d)));
    }
  }

  function canvasToBlob(canvas, fmt) {
    const mime = mimeFor(fmt);
    const quality = fmt === "png" ? undefined : 0.95;
    return new Promise(resolve => canvas.toBlob(b => resolve(b), mime, quality));
  }

  async function processItem(it, customHint, customBox) {
    const q = sel => it.card.querySelector(sel);
    it.processing = true;
    q(".scan-overlay").hidden = false;
    q(".status-pill").className = "status-pill processing";
    q(".st-text").textContent = "Cleaning";
    q(".btn-download").disabled = true;
    q(".btn-copy").disabled = true;
    q(".btn-target").disabled = true;
    q(".scan-label-text").textContent = "Scanning…";

    // Brief frame yield so the radar animation visibly paints before heavy pixel math
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 90)));

    try {
      const opts = globalOpts();
      if (!it.metaBefore) {
        it.metaBefore = await MetadataCleaner.scanImageMetadata(it.file);
      }

      if (!it.origData) {
        const { img, url } = await loadImageFromFile(it.file);
        it.origUrl = url;
        it.w = img.naturalWidth;
        it.h = img.naturalHeight;
        const origCv = q(".cv-orig");
        const cleanCv = q(".cv-clean");
        origCv.width = cleanCv.width = it.w;
        origCv.height = cleanCv.height = it.h;
        const octx = origCv.getContext("2d", { willReadFrequently: true });
        octx.drawImage(img, 0, 0, it.w, it.h);
        it.origData = octx.getImageData(0, 0, it.w, it.h);
        q(".card-dims").textContent = `${it.w} × ${it.h}`;
      }

      const work = new Uint8ClampedArray(it.origData.data);
      const isLossy = /jpe?g|webp/i.test(it.file.type) || /\.(jpe?g|webp)$/i.test(it.file.name);
      const hint = customHint !== undefined ? customHint : it.manualHint;
      const box = customBox !== undefined ? customBox : it.manualBox;

      let res;
      if (box) {
        res = engine.eraseBox(work, it.w, it.h, box.x0, box.y0, box.x1, box.y1);
      } else {
        res = engine.removeSparkle(work, it.w, it.h, hint, isLossy, {
          autoInpaint: opts.autoInpaint,
          exactOnly: !opts.autoInpaint && !hint,
          scaleRefW: it.w,
          scaleRefH: it.h,
          scaleRefMin: Math.min(it.w, it.h)
        });
      }

      if (opts.grain > 0) {
        applySubtleGrain(work, it.w, it.h, opts.grain);
      }

      const cleanCv = q(".cv-clean");
      cleanCv.getContext("2d").putImageData(new ImageData(work, it.w, it.h), 0, 0);

      it.starRemoved = !!(res && res.ok);
      it.starExact = !!(res && res.exact);
      it.starMeta = res && res.ok ? res : null;

      q(".scan-label-text").textContent = "Cleaning…";
      const fmt = it.format || opts.format;
      const blob = await canvasToBlob(cleanCv, fmt);
      if (!blob) throw new Error("Browser failed to encode cleaned image.");
      it.outBlob = blob;
      it.format = fmt;

      // Re-verify exported binary bytes actually have ZERO AI tracking / metadata!
      q(".scan-label-text").textContent = "Verifying…";
      it.metaAfter = await MetadataCleaner.scanImageMetadata(blob);

      // Update UI badges & 3-step verification strip
      const beforeCount = it.metaBefore.entries.length;
      const beforeAi = it.metaBefore.aiTags.length;
      const afterAi = it.metaAfter.aiTags.length;

      const stepStar = q(".step-star");
      const stepMeta = q(".step-meta");
      const stepVer = q(".step-verify");

      if (it.starRemoved) {
        stepStar.className = "v-step ok";
        stepStar.querySelector(".v-step-ico").innerHTML = ICO.check;
        stepStar.querySelector(".v-step-sub").textContent = it.starExact
          ? `Exact unblend (${it.starMeta.size}px)`
          : `Seamless erase (${it.starMeta.size}px)`;
      } else {
        stepStar.className = "v-step warn clickable";
        stepStar.querySelector(".v-step-ico").innerHTML = ICO.target;
        stepStar.querySelector(".v-step-sub").textContent = "Not matched — tap Set Target";
      }

      stepMeta.className = "v-step ok clickable";
      stepMeta.querySelector(".v-step-ico").innerHTML = ICO.shieldCheck;
      stepMeta.querySelector(".v-step-sub").textContent = beforeCount
        ? `${beforeCount} stripped${beforeAi ? ` (${beforeAi} AI)` : ""}`
        : "Source had 0 tags";

      if (afterAi === 0) {
        stepVer.className = "v-step ok clickable";
        stepVer.querySelector(".v-step-ico").innerHTML = ICO.check;
        stepVer.querySelector(".v-step-sub").textContent = `${fmt.toUpperCase()} · 0 AI tags left`;
      } else {
        stepVer.className = "v-step warn clickable";
        stepVer.querySelector(".v-step-ico").innerHTML = ICO.alert;
        stepVer.querySelector(".v-step-sub").textContent = `${afterAi} tag(s) remain`;
      }

      q(".card-size").textContent = `${fmtBytes(it.file.size)} → ${fmtBytes(blob.size)}`;
      it.card.classList.toggle("is-clean", it.starRemoved && afterAi === 0);

      const pill = q(".status-pill");
      if (it.starRemoved && afterAi === 0) {
        pill.className = "status-pill ok";
        q(".st-text").textContent = "Clean & Verified";
      } else if (afterAi === 0) {
        pill.className = "status-pill warn";
        q(".st-text").textContent = "Meta Clean · Pick Star";
      } else {
        pill.className = "status-pill warn";
        q(".st-text").textContent = "Check Details";
      }

      it.done = true;
      q(".btn-download").disabled = false;
      q(".btn-copy").disabled = false;
      q(".btn-target").disabled = false;
      q(".btn-hold").disabled = false;
      q(".btn-reprocess").disabled = false;
      q(".inline-fmt").disabled = false;
      q(".inline-fmt").value = fmt;
      it.applyView(it.viewMode || "split");
      updateStats();
    } catch (err) {
      q(".status-pill").className = "status-pill warn";
      q(".st-text").textContent = "Error";
      toast(err.message || "Failed processing photo.", "err", 3600);
    } finally {
      it.processing = false;
      q(".scan-overlay").hidden = true;
    }
  }

  async function reencodeOnly(it, newFmt) {
    if (!it.done || it.processing) return;
    const q = sel => it.card.querySelector(sel);
    it.format = newFmt;
    const blob = await canvasToBlob(q(".cv-clean"), newFmt);
    if (!blob) return;
    it.outBlob = blob;
    it.metaAfter = await MetadataCleaner.scanImageMetadata(blob);
    q(".card-size").textContent = `${fmtBytes(it.file.size)} → ${fmtBytes(blob.size)}`;
    q(".step-verify .v-step-sub").textContent = `${newFmt.toUpperCase()} · ${it.metaAfter.aiTags.length} AI tags left`;
    const dl = q(".btn-download");
    dl.classList.remove("is-saved");
    dl.innerHTML = `${ICO.download}<span>Download ${newFmt.toUpperCase()}</span>`;
  }

  function addPhotoCard(file) {
    const id = state.nextId++;
    const card = document.createElement("article");
    card.className = "photo-card";
    card.innerHTML = `
      <div class="card-head">
        <div class="card-meta-left">
          <div class="card-thumb-ico">${ICO.image}</div>
          <div class="card-title-wrap">
            <div class="card-name">${esc(file.name)}</div>
            <div class="card-specs tabular">
              <span class="card-dims">Reading…</span>
              <span class="spec-dot"></span>
              <span class="card-size">${fmtBytes(file.size)}</span>
            </div>
          </div>
        </div>
        <div class="card-badges">
          <span class="status-pill processing"><span class="s-dot"></span><span class="st-text">Queued</span></span>
          <button class="btn btn-ghost btn-icon btn-danger-ghost btn-remove" type="button" title="Remove photo">${ICO.x}</button>
        </div>
      </div>

      <div class="card-body">
        <div class="stage-toolbar">
          <div class="view-tabs" role="tablist">
            <button class="view-tab active" data-view="split" type="button">${ICO.sliders}<span>Split</span></button>
            <button class="view-tab" data-view="after" type="button">${ICO.sparkle}<span>After</span></button>
            <button class="view-tab" data-view="before" type="button">${ICO.eye}<span>Before</span></button>
          </div>
          <div class="stage-controls-right">
            <div class="zoom-pill" aria-label="Corner zoom">
              <button class="zoom-btn active" data-zoom="1" type="button">1x</button>
              <button class="zoom-btn" data-zoom="2" type="button">2x</button>
              <button class="zoom-btn" data-zoom="4" type="button">4x</button>
            </div>
          </div>
        </div>

        <div class="stage-shell">
          <div class="stage split-active">
            <div class="stage-inner">
              <canvas class="cv-clean"></canvas>
              <div class="cv-orig-wrap"><canvas class="cv-orig"></canvas></div>
            </div>
            <div class="split-line"><div class="split-handle">${ICO.splitHandle}</div></div>
            <span class="stage-badge left badge-l">Before</span>
            <span class="stage-badge right accent badge-r">After</span>
            <span class="stage-badge center badge-c" hidden>Original</span>
            <div class="target-reticle" hidden></div>
            <div class="target-box-rect" hidden></div>
            <div class="scan-overlay" hidden>
              <div class="scan-glow"></div>
              <div class="scan-line"></div>
              <div class="scan-label"><span class="spinner"></span><span class="scan-label-text">Analyzing photo…</span></div>
            </div>
          </div>
        </div>

        <div class="verify-strip">
          <div class="v-step step-star">
            <div class="v-step-ico">${ICO.sparkle}</div>
            <div class="v-step-text">
              <div class="v-step-title">Star</div>
              <div class="v-step-sub">Scanning…</div>
            </div>
          </div>
          <div class="v-step step-meta clickable" title="Inspect tags">
            <div class="v-step-ico">${ICO.shield}</div>
            <div class="v-step-text">
              <div class="v-step-title">AI Tags</div>
              <div class="v-step-sub">Scanning…</div>
            </div>
          </div>
          <div class="v-step step-verify clickable" title="Verify output">
            <div class="v-step-ico">${ICO.check}</div>
            <div class="v-step-text">
              <div class="v-step-title">Output</div>
              <div class="v-step-sub">Pending…</div>
            </div>
          </div>
        </div>
      </div>

      <div class="card-footer">
        <div class="footer-left">
          <button class="btn btn-ghost btn-sm btn-target" type="button" disabled>${ICO.target}<span>Set Target</span></button>
          <button class="btn btn-ghost btn-sm btn-hold" type="button" disabled>${ICO.eye}<span>Hold Original</span></button>
          <button class="btn btn-ghost btn-sm btn-reprocess" type="button" disabled title="Re-run with current options">${ICO.refresh}<span>Re-clean</span></button>
        </div>
        <div class="footer-right">
          <select class="inline-fmt" aria-label="Export format" disabled>
            <option value="png">PNG</option>
            <option value="jpg">JPG 95%</option>
            <option value="webp">WebP 95%</option>
          </select>
          <button class="btn btn-secondary btn-sm btn-copy" type="button" disabled>${ICO.copy}<span>Copy</span></button>
          <button class="btn btn-download btn-sm" type="button" disabled>${ICO.download}<span>Download ${globalOpts().format.toUpperCase()}</span></button>
        </div>
      </div>
    `;
    $("photoList").appendChild(card);

    const it = {
      id, file, card,
      origUrl: null, origData: null, outBlob: null,
      w: 0, h: 0,
      format: globalOpts().format,
      metaBefore: null, metaAfter: null,
      starRemoved: false, starExact: false, starMeta: null,
      manualHint: null, manualBox: null, pickMode: false,
      viewMode: "split", splitPct: 50, zoom: 1,
      processing: false, done: false
    };
    state.items.push(it);
    updateStats();

    const q = sel => card.querySelector(sel);
    const stage = q(".stage");
    const stageInner = q(".stage-inner");
    const origWrap = q(".cv-orig-wrap");
    const splitLine = q(".split-line");
    const badgeL = q(".badge-l"), badgeR = q(".badge-r"), badgeC = q(".badge-c");

    const setSplit = pct => {
      it.splitPct = Math.max(2, Math.min(98, pct));
      const r = (100 - it.splitPct).toFixed(2);
      origWrap.style.clipPath = `inset(0 ${r}% 0 0)`;
      origWrap.style.webkitClipPath = `inset(0 ${r}% 0 0)`;
      splitLine.style.left = `${it.splitPct.toFixed(2)}%`;
      badgeL.hidden = it.splitPct < 14;
      badgeR.hidden = it.splitPct > 86;
    };

    const applyView = mode => {
      it.viewMode = mode;
      card.querySelectorAll("[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === mode));
      stage.classList.toggle("split-active", mode === "split" && !it.pickMode);
      if (mode === "split") {
        origWrap.hidden = false;
        splitLine.hidden = false;
        badgeC.hidden = true;
        setSplit(it.splitPct);
      } else if (mode === "before") {
        origWrap.hidden = false;
        origWrap.style.clipPath = "inset(0 0 0 0)";
        origWrap.style.webkitClipPath = "inset(0 0 0 0)";
        splitLine.hidden = true;
        badgeL.hidden = true; badgeR.hidden = true;
        badgeC.hidden = false; badgeC.textContent = "Before (Original)"; badgeC.classList.remove("accent");
      } else {
        origWrap.hidden = true;
        splitLine.hidden = true;
        badgeL.hidden = true; badgeR.hidden = true;
        badgeC.hidden = false; badgeC.textContent = "After (Clean)"; badgeC.classList.add("accent");
      }
    };
    it.applyView = applyView;

    card.querySelectorAll("[data-view]").forEach(b => {
      b.addEventListener("click", () => applyView(b.dataset.view));
    });

    card.querySelectorAll("[data-zoom]").forEach(b => {
      b.addEventListener("click", () => {
        const z = parseFloat(b.dataset.zoom) || 1;
        it.zoom = z;
        card.querySelectorAll("[data-zoom]").forEach(x => x.classList.toggle("active", x === b));
        stageInner.style.transformOrigin = it.manualHint
          ? `${(it.manualHint.x / Math.max(1, it.w) * 100).toFixed(1)}% ${(it.manualHint.y / Math.max(1, it.h) * 100).toFixed(1)}%`
          : "bottom right";
        stageInner.style.transform = z === 1 ? "" : `scale(${z})`;
      });
    });

    // Split drag + manual tap/box picking on stage
    let draggingSplit = false;
    let dragBoxStart = null;
    const retEl = q(".target-reticle");
    const boxEl = q(".target-box-rect");
    const normPt = ev => {
      const rc = q(".cv-clean").getBoundingClientRect();
      return {
        nx: Math.max(0, Math.min(1, (ev.clientX - rc.left) / Math.max(1, rc.width))),
        ny: Math.max(0, Math.min(1, (ev.clientY - rc.top) / Math.max(1, rc.height))),
        px: ev.clientX - rc.left,
        py: ev.clientY - rc.top
      };
    };
    const renderBox = (x0, y0, x1, y1) => {
      boxEl.style.left = `${(Math.min(x0, x1) * 100).toFixed(2)}%`;
      boxEl.style.top = `${(Math.min(y0, y1) * 100).toFixed(2)}%`;
      boxEl.style.width = `${(Math.abs(x1 - x0) * 100).toFixed(2)}%`;
      boxEl.style.height = `${(Math.abs(y1 - y0) * 100).toFixed(2)}%`;
      boxEl.hidden = false;
    };

    stage.addEventListener("pointerdown", e => {
      if (it.processing) return;
      if (it.pickMode) {
        e.preventDefault();
        dragBoxStart = normPt(e);
        try { stage.setPointerCapture(e.pointerId); } catch (_) {}
        retEl.hidden = true;
        renderBox(dragBoxStart.nx, dragBoxStart.ny, dragBoxStart.nx, dragBoxStart.ny);
        return;
      }
      if (it.viewMode !== "split") return;
      draggingSplit = true;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      const rc = stage.getBoundingClientRect();
      setSplit(((e.clientX - rc.left) / Math.max(1, rc.width)) * 100);
    });
    stage.addEventListener("pointermove", e => {
      if (dragBoxStart && it.pickMode) {
        const cur = normPt(e);
        renderBox(dragBoxStart.nx, dragBoxStart.ny, cur.nx, cur.ny);
        return;
      }
      if (draggingSplit && it.viewMode === "split") {
        const rc = stage.getBoundingClientRect();
        setSplit(((e.clientX - rc.left) / Math.max(1, rc.width)) * 100);
      }
    });
    const endPointer = e => {
      draggingSplit = false;
      if (!dragBoxStart) return;
      const start = dragBoxStart;
      dragBoxStart = null;
      const end = normPt(e);
      it.pickMode = false;
      stage.classList.remove("pick-mode");
      q(".btn-target").classList.remove("active");
      q(".btn-target span").textContent = "Set Target";
      boxEl.hidden = true;
      retEl.hidden = true;
      if (Math.abs(end.px - start.px) >= 12 || Math.abs(end.py - start.py) >= 12) {
        it.manualBox = {
          x0: Math.round(Math.min(start.nx, end.nx) * it.w),
          y0: Math.round(Math.min(start.ny, end.ny) * it.h),
          x1: Math.round(Math.max(start.nx, end.nx) * it.w),
          y1: Math.round(Math.max(start.ny, end.ny) * it.h)
        };
        it.manualHint = { x: Math.round((it.manualBox.x0 + it.manualBox.x1) / 2), y: Math.round((it.manualBox.y0 + it.manualBox.y1) / 2) };
        processItem(it, it.manualHint, it.manualBox);
      } else {
        it.manualBox = null;
        it.manualHint = { x: Math.round(end.nx * it.w), y: Math.round(end.ny * it.h) };
        processItem(it, it.manualHint, null);
      }
    };
    stage.addEventListener("pointerup", endPointer);
    stage.addEventListener("pointercancel", () => { draggingSplit = false; dragBoxStart = null; });

    // Hold to view original
    const holdBtn = q(".btn-hold");
    let holdPrev = "split";
    const startHold = e => {
      if (!it.done || it.processing) return;
      e.preventDefault();
      holdPrev = it.viewMode;
      applyView("before");
    };
    const endHold = () => {
      if (it.viewMode === "before" && holdPrev !== "before") applyView(holdPrev);
    };
    holdBtn.addEventListener("pointerdown", startHold);
    ["pointerup", "pointercancel", "pointerleave"].forEach(ev => holdBtn.addEventListener(ev, endHold));

    // Set Target button
    const enterPick = () => {
      if (it.processing) return;
      it.pickMode = !it.pickMode;
      stage.classList.toggle("pick-mode", it.pickMode);
      stage.classList.toggle("split-active", !it.pickMode && it.viewMode === "split");
      q(".btn-target").classList.toggle("active", it.pickMode);
      q(".btn-target span").textContent = it.pickMode ? "Cancel" : "Set Target";
      if (it.pickMode) {
        applyView("before");
        toast("Tap the watermark or drag a box around it.", "info", 2400);
      } else {
        applyView("split");
      }
    };
    q(".btn-target").addEventListener("click", enterPick);
    q(".step-star").addEventListener("click", () => { if (!it.starRemoved) enterPick(); });
    q(".step-meta").addEventListener("click", () => openMetadataDialog(it));
    q(".step-verify").addEventListener("click", () => openMetadataDialog(it));

    // Re-clean button
    q(".btn-reprocess").addEventListener("click", () => processItem(it, it.manualHint, it.manualBox));

    // Format switch
    q(".inline-fmt").addEventListener("change", e => reencodeOnly(it, e.target.value));

    // Copy to clipboard
    q(".btn-copy").addEventListener("click", async () => {
      if (!it.done) return;
      try {
        const pngBlob = it.format === "png" && it.outBlob ? it.outBlob : await canvasToBlob(q(".cv-clean"), "png");
        await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
        const b = q(".btn-copy");
        b.innerHTML = `${ICO.check}<span>Copied</span>`;
        toast("Clean photo copied to clipboard.", "ok", 2000);
        setTimeout(() => { b.innerHTML = `${ICO.copy}<span>Copy</span>`; }, 1800);
      } catch (_) {
        toast("Clipboard copy unavailable — use Download.", "warn", 2400);
      }
    });

    // Animated Download button
    const dlBtn = q(".btn-download");
    dlBtn.addEventListener("click", () => {
      if (!it.outBlob) return;
      const idx = state.items.indexOf(it);
      const name = cleanFilename(it.file.name, it.format, state.items.length > 1 ? idx : undefined);
      triggerDownload(name, it.outBlob);
      dlBtn.classList.add("is-saved");
      dlBtn.innerHTML = `${ICO.check}<span>Saved ${it.format.toUpperCase()}</span>`;
      toast(`Downloaded ${name} (0 AI tags)`, "ok", 2400);
      setTimeout(() => {
        dlBtn.classList.remove("is-saved");
        dlBtn.innerHTML = `${ICO.download}<span>Download ${it.format.toUpperCase()}</span>`;
      }, 2400);
    });

    // Remove card
    q(".btn-remove").addEventListener("click", () => {
      releaseUrl(it.origUrl);
      card.style.opacity = "0";
      card.style.transform = "scale(0.96)";
      card.style.transition = "all 0.22s ease";
      setTimeout(() => {
        card.remove();
        state.items = state.items.filter(x => x.id !== id);
        updateStats();
      }, 220);
    });

    processItem(it);
  }

  function handleFiles(fileList) {
    const valid = Array.from(fileList || []).filter(f =>
      /^image\/(png|jpe?g|webp)$/i.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name)
    );
    if (!valid.length) {
      toast("Please choose PNG, JPG, JPEG, or WebP photos.", "warn", 2800);
      return;
    }
    valid.forEach(addPhotoCard);
  }

  function init() {
    applyTheme(state.theme);

    // Detect embedded social-app browsers that block programmatic downloads
    const ua = navigator.userAgent || "";
    if (/Instagram|FBAN|FBAV|TikTok|musical_ly|Line\//i.test(ua)) {
      $("inappBanner").hidden = false;
    }

    const drop = $("dropzone");
    const input = $("fileInput");
    $("btnBrowse").addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      input.click();
    });
    drop.addEventListener("click", e => {
      if (e.target.closest("#btnBrowse")) return;
      input.click();
    });
    input.addEventListener("change", () => {
      if (input.files && input.files.length) handleFiles(input.files);
      input.value = "";
    });

    ["dragenter", "dragover"].forEach(ev => {
      drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); });
    });
    ["dragleave", "drop"].forEach(ev => {
      drop.addEventListener(ev, e => {
        e.preventDefault();
        drop.classList.remove("over");
        if (ev === "drop" && e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
      });
    });

    // Paste photo from clipboard (Ctrl+V)
    document.addEventListener("paste", e => {
      const files = [];
      for (const item of (e.clipboardData ? e.clipboardData.items : [])) {
        if (item.type && item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length) {
        handleFiles(files);
        toast(`Pasted ${files.length} photo(s) from clipboard.`, "info", 2000);
      }
    });

    $("btnTheme").addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));

    $("optGrain").addEventListener("input", () => {
      const v = parseFloat($("optGrain").value) || 0;
      $("grainVal").textContent = `${v.toFixed(1)}%`;
    });

    $("optFormat").addEventListener("change", () => {
      const fmt = $("optFormat").value;
      for (const it of state.items) {
        if (it.done) reencodeOnly(it, fmt);
      }
    });

    // Download All individually (no forced ZIP!)
    $("btnSaveAll").addEventListener("click", async () => {
      const ready = state.items.filter(it => it.done && it.outBlob);
      if (!ready.length) return;
      for (let i = 0; i < ready.length; i++) {
        const it = ready[i];
        const name = cleanFilename(it.file.name, it.format, ready.length > 1 ? i : undefined);
        triggerDownload(name, it.outBlob);
        await new Promise(r => setTimeout(r, 260));
      }
      toast(`Downloaded ${ready.length} clean photo(s) directly.`, "ok", 2800);
    });

    $("btnClearAll").addEventListener("click", () => {
      for (const it of state.items) {
        releaseUrl(it.origUrl);
        it.card.remove();
      }
      state.items = [];
      updateStats();
    });

    $("btnCloseMeta").addEventListener("click", () => $("metaDlg").close());
    $("btnCloseMetaX").addEventListener("click", () => $("metaDlg").close());
    $("btnCloseView").addEventListener("click", () => $("viewerDlg").close());
    $("btnCloseViewX").addEventListener("click", () => $("viewerDlg").close());
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
