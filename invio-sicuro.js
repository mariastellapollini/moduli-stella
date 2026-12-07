/*
  invio-sicuro.js · piano B per tutte le pagine di moduli-stella che inviano con FormSubmit.
  Se FormSubmit non risponde (server giù, timeout, invio rifiutato), la cliente vede subito
  una finestra con tutto il testo pronto da copiare in WhatsApp o da scaricare come file.
  Non cancella mai nessun dato salvato sul dispositivo.
  Si collega con <script src="/moduli-stella/invio-sicuro.js"></script> nel <head>.
*/
(function () {
  if (window.InvioSicuro) return;

  var TIMEOUT_MS = 12000;
  /* Secondo servizio automatico: Web3Forms (gratis, 250 invii/mese, solo dal browser). Parte solo se FormSubmit fallisce. */
  var WEB3FORMS_KEY = "4fec4791-5943-4e52-a95d-596a357b2cd2";
  var origFetch = window.fetch ? window.fetch.bind(window) : null;

  function isFormSubmit(url) { return String(url || "").indexOf("formsubmit.co") !== -1; }

  function okRisposta(j) { return !!(j && (j.success === true || j.success === "true")); }

  function conTimeout(url, init, ms) {
    init = init || {};
    var opts = {};
    for (var k in init) opts[k] = init[k];
    var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    if (ctrl) opts.signal = ctrl.signal;
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () {
        if (ctrl) ctrl.abort();
        reject(new Error("timeout"));
      }, ms || TIMEOUT_MS);
      origFetch(url, opts).then(function (r) { clearTimeout(t); resolve(r); },
                                function (e) { clearTimeout(t); reject(e); });
    });
  }

  /* ---------- testo leggibile ---------- */

  function pulisci(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }

  function bodyToObj(body) {
    if (!body) return {};
    if (typeof body === "string") {
      try { return JSON.parse(body); } catch (e) { return { Testo: body }; }
    }
    var o = {};
    if ((typeof FormData !== "undefined" && body instanceof FormData) ||
        (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams)) {
      body.forEach(function (v, k) { if (typeof v === "string") o[k] = o[k] ? o[k] + ", " + v : v; });
    }
    return o;
  }

  function objToInfo(obj) {
    var titolo = obj._subject || document.title || "Riepilogo";
    var righe = [titolo, ""];
    Object.keys(obj).forEach(function (k) {
      if (k.charAt(0) === "_") return;
      var v = obj[k];
      if (v === null || v === undefined) return;
      v = String(v).trim();
      if (!v) return;
      righe.push(k + ":" + (v.indexOf("\n") >= 0 ? "\n" : " ") + v, "");
    });
    return { titolo: titolo, testo: righe.join("\n").trim() };
  }

  function etichetta(el) {
    var row = el.closest && el.closest(".scale-row");
    if (row) { var sl = row.querySelector(".scale-label"); if (sl) return pulisci(sl.textContent); }
    var t = "";
    if (el.id) {
      var labs = document.getElementsByTagName("label");
      for (var i = 0; i < labs.length; i++) if (labs[i].htmlFor === el.id) { t = labs[i].textContent; break; }
    }
    if (!t && el.closest) { var p = el.closest("label"); if (p) t = p.textContent; }
    if (!t && el.closest) {
      var f = el.closest(".field");
      if (f) { var l2 = f.querySelector("label"); if (l2) t = l2.textContent; }
    }
    return pulisci(t) || el.name;
  }

  function gruppo(el) {
    if (!el.closest) return "";
    var d = el.closest("details");
    if (d) { var s = d.querySelector("summary"); if (s) return pulisci(s.textContent); }
    var sec = el.closest(".section");
    if (sec) { var h = sec.querySelector("h2"); if (h) return pulisci(h.textContent); }
    return "";
  }

  function formToInfo(form) {
    var subj = form.querySelector("[name=\"_subject\"]");
    var titolo = (subj && subj.value) || document.title || "Riepilogo";
    var gruppi = [], perNome = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.name.charAt(0) === "_") return;
      if (el.type === "submit" || el.type === "button") return;
      if ((el.type === "checkbox" || el.type === "radio") && !el.checked) return;
      var v = String(el.value || "").trim();
      if (!v) return;
      var g = gruppo(el);
      if (!perNome[g]) { perNome[g] = { nome: g, righe: [], testo: false }; gruppi.push(perNome[g]); }
      var isScala = el.type === "range";
      if (!isScala) perNome[g].testo = true;
      perNome[g].righe.push(etichetta(el) + ":" + (v.indexOf("\n") >= 0 ? "\n" : " ") + v + (isScala ? "/" + (el.max || 10) : ""));
    });
    var out = [titolo, ""];
    gruppi.forEach(function (g) {
      if (!g.testo) return; /* giorni lasciati vuoti: non riempire il testo con i soli cursori */
      if (g.nome) out.push("— " + g.nome.toUpperCase() + " —");
      out.push(g.righe.join("\n"), "");
    });
    return { titolo: titolo, testo: out.join("\n").trim() };
  }

  /* ---------- finestra ---------- */

  function copia(testo, area, btn) {
    function fatto() { var o = btn.textContent; btn.textContent = "Copiato ✓"; setTimeout(function () { btn.textContent = o; }, 2200); }
    function manuale() {
      area.focus(); area.select();
      try { area.setSelectionRange(0, testo.length); } catch (e) {}
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      if (ok) fatto(); else btn.textContent = "Tieni premuto sul testo e scegli Copia";
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(testo).then(fatto, manuale);
    else manuale();
  }

  function scarica(testo, titolo) {
    var nome = (titolo || "riepilogo").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "riepilogo";
    var blob = new Blob(["﻿" + testo], { type: "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nome + ".txt";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  function el(tag, css, txt) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; }

  var BTN = "font:inherit;font-weight:600;font-size:15px;border-radius:30px;padding:12px 20px;cursor:pointer;border:1.5px solid #5a4330;margin:4px;";

  /*
    mostra(info, opzioni)
    info: { titolo, testo }
    opzioni: { errore: bool, titolo, intro, passi: [..], scarica: bool, condividi: bool, etichettaCopia }
  */
  function mostra(info, o) {
    o = o || {};
    var vecchia = document.getElementById("invio-sicuro-overlay");
    if (vecchia) vecchia.remove();

    var ov = el("div", "position:fixed;inset:0;background:rgba(40,28,18,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;");
    ov.id = "invio-sicuro-overlay";
    var box = el("div", "background:#fbf6ee;color:#3d2c1e;max-width:560px;width:100%;max-height:92vh;overflow:auto;border-radius:16px;padding:22px 22px 18px;box-shadow:0 10px 40px rgba(0,0,0,.3);font-family:Poppins,system-ui,sans-serif;line-height:1.5;");
    ov.appendChild(box);

    box.appendChild(el("h2", "font-size:20px;margin:0 0 10px;",
      o.titolo || (o.errore ? "L’email non è partita, ma non hai perso niente" : "Mandami quello che hai scritto")));
    box.appendChild(el("p", "font-size:14.5px;margin:0 0 10px;",
      o.intro || (o.errore
        ? "Il servizio che mi spedisce le email in questo momento non risponde. Quello che hai scritto è ancora tutto salvato qui. Mandamelo su WhatsApp, ci vuole un attimo:"
        : "Ecco tutto quello che hai scritto. Mandamelo su WhatsApp, ci vuole un attimo:")));

    var passi = o.passi || [
      "Tocca «Copia il testo».",
      "Apri la chat WhatsApp con Mariastella e incolla il testo (tieni premuto nel campo del messaggio e scegli Incolla).",
      "Invia. Fatto!"
    ];
    var ol = el("ol", "font-size:14.5px;margin:0 0 12px 20px;padding:0;");
    passi.forEach(function (p) { ol.appendChild(el("li", "margin-bottom:4px;", p)); });
    box.appendChild(ol);

    var area = el("textarea", "width:100%;box-sizing:border-box;height:150px;font:13px/1.4 ui-monospace,Menlo,monospace;border:1px solid #d8c8b4;border-radius:10px;padding:10px;background:#fff;color:#3d2c1e;");
    area.readOnly = true;
    area.value = info.testo;
    box.appendChild(area);

    var riga = el("div", "display:flex;flex-wrap:wrap;justify-content:center;margin-top:12px;");
    var bCopia = el("button", BTN + "background:#5a4330;color:#fbf5ea;", o.etichettaCopia || "Copia il testo");
    bCopia.type = "button";
    bCopia.onclick = function () { copia(info.testo, area, bCopia); };
    riga.appendChild(bCopia);

    if (o.condividi && navigator.share) {
      var bSh = el("button", BTN + "background:#fff;color:#5a4330;", "Condividi…");
      bSh.type = "button";
      bSh.onclick = function () { navigator.share({ title: info.titolo, text: info.testo }).catch(function () {}); };
      riga.appendChild(bSh);
    }
    if (o.scarica !== false) {
      var bDl = el("button", BTN + "background:#fff;color:#5a4330;", "Scarica come file");
      bDl.type = "button";
      bDl.onclick = function () { scarica(info.testo, info.titolo); };
      riga.appendChild(bDl);
    }
    var bX = el("button", BTN + "background:transparent;color:#7a6754;border-color:transparent;", "Chiudi");
    bX.type = "button";
    bX.onclick = function () { ov.remove(); };
    riga.appendChild(bX);
    box.appendChild(riga);

    if (o.scarica !== false) {
      box.appendChild(el("p", "font-size:12.5px;color:#7a6754;margin:10px 0 0;text-align:center;",
        "Se preferisci, scarica il file e mandamelo su WhatsApp come documento."));
    }
    document.body.appendChild(ov);
    return ov;
  }

  /* ---------- riserva: Web3Forms ---------- */

  function riserva(info) {
    if (!WEB3FORMS_KEY) return Promise.reject(new Error("nessuna riserva"));
    var dati = {
      access_key: WEB3FORMS_KEY,
      subject: info.titolo,
      from_name: "Moduli Stella",
      "Inviato con": "Web3Forms (FormSubmit non rispondeva)",
      Contenuto: info.testo
    };
    return conTimeout("https://api.web3forms.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(dati)
    }, 15000).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok || !okRisposta(j)) throw new Error("web3forms non riuscito");
      });
    });
  }

  function provaFormSubmit(url, init) {
    return conTimeout(url, init).then(function (res) {
      return res.clone().json().catch(function () { return null; }).then(function (j) {
        if (!res.ok || !okRisposta(j)) throw new Error("formsubmit non riuscito");
        return res;
      });
    });
  }

  /* ---------- 1) pagine che inviano con fetch (bussola, occhiometro, esercizi, ecc.) ---------- */

  if (origFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      if (!isFormSubmit(url)) return origFetch(input, init);
      var info = objToInfo(bodyToObj(init && init.body));
      return provaFormSubmit(url, init).catch(function () {
        return riserva(info).then(function () {
          return new Response(JSON.stringify({ success: "true", via: "web3forms" }),
                              { status: 200, headers: { "Content-Type": "application/json" } });
        }, function () {
          mostra(info, { errore: true });
          throw new Error("invio non riuscito");
        });
      });
    };
  }

  /* ---------- 2) pagine con form classico (diari, movimento, scheda pre-call) ---------- */

  document.addEventListener("submit", function (e) {
    var form = e.target;
    if (!form || form.tagName !== "FORM" || !isFormSubmit(form.getAttribute("action"))) return;
    if (e.defaultPrevented || !origFetch || typeof FormData === "undefined") return; /* senza fetch resta l'invio classico */
    e.preventDefault();

    var info = formToInfo(form);
    var btn = form.querySelector("[type=submit]");
    var testoBtn = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Invio in corso…"; }

    var fd = new FormData(form);
    var next = fd.get("_next");
    fd.delete("_next");
    var ajax = form.getAttribute("action").replace("formsubmit.co/ajax/", "formsubmit.co/").replace("formsubmit.co/", "formsubmit.co/ajax/");

    provaFormSubmit(ajax, { method: "POST", body: fd, headers: { Accept: "application/json" } })
      .catch(function () { return riserva(info); })
      .then(function () {
        if (next) { window.location.href = next; return; }
        if (btn) { btn.disabled = false; btn.textContent = "Inviato ✓"; }
      })
      .catch(function () {
        if (btn) { btn.disabled = false; btn.textContent = testoBtn; }
        mostra(info, { errore: true });
      });
  }, false);

  window.InvioSicuro = { mostra: mostra, formToInfo: formToInfo, scarica: scarica, timeoutMs: TIMEOUT_MS };
})();
