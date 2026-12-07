/* WeSet clean look: simpler menu labels and grouping. Does not touch data or logic. */
(function () {
  const labels = { dashboard: "Home", clients: "Clients", quotes: "Quotes & Invoices", installations: "Jobs", accounting: "Money", items: "Items", users: "Users" };
  function tidy() {
    const nav = document.querySelector(".sidebar nav");
    if (!nav) return;
    nav.querySelectorAll(".nav-item").forEach((b) => { const l = labels[b.dataset.view]; if (l && b.textContent !== l) b.textContent = l; });
    const order = ["dashboard", "clients", "quotes", "installations", "accounting", "items", "users"];
    const current = [...nav.querySelectorAll(".nav-item")].map((b) => b.dataset.view).join();
    if (current !== order.join()) order.forEach((v) => { const b = nav.querySelector(`.nav-item[data-view="${v}"]`); if (b) nav.appendChild(b); });
    if (!nav.querySelector(".nav-group-label") && nav.querySelector('.nav-item[data-view="items"]')) {
      const items = nav.querySelector('.nav-item[data-view="items"]');
      if (items) { const s = document.createElement("div"); s.className = "nav-group-label"; s.textContent = "Settings"; nav.insertBefore(s, items); }
    }
    const le = document.querySelector("#loginError"); if (le && /^Sign in with your Supa/i.test(le.textContent)) le.textContent = "";
    const active = nav.querySelector(".nav-item.is-active");
    if (active) document.body.dataset.view = active.dataset.view;
    const t = document.querySelector("#pageTitle");
    if (t && active && labels[active.dataset.view] && t.textContent !== labels[active.dataset.view]) t.textContent = labels[active.dataset.view];
    const s = document.querySelector("#searchInput"); if (s && s.placeholder.startsWith("Client")) s.placeholder = "Search clients and quotes";
    document.querySelectorAll(".panel-head button").forEach((b) => { if (b.textContent.trim() === "Expand") b.style.display = "none"; });
  }
  let busy = false;
  new MutationObserver(() => { if (busy) return; busy = true; setTimeout(() => { tidy(); busy = false; }, 30); }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  document.addEventListener("DOMContentLoaded", tidy);
  tidy();
})();
