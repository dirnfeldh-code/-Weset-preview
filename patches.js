/* ---- clear-local-data-fix.js ---- */
try {
(() => {
  const params = new URLSearchParams(location.search);
  const shouldClear = params.get("clearLocal") === "1" || params.get("clearData") === "1";
  if (!shouldClear) return;

  const appStateKey = "we-set-office-console";
  const sessionKeyName = "we-set-session";
  const session = localStorage.getItem(sessionKeyName);
  const emptyState = {
    users: [],
    catalog: [],
    clients: [],
    quotes: [],
    expenses: []
  };

  const keysToRemove = [
    "weset.invoices",
    "weset.expense.categories",
    "weset.vat.payments",
    "weset.quote.vat.settings",
    "weset.document.overrides",
    "weset.quote.document.overrides",
    "weset.invoice.document.overrides",
    "weset.supabase.itemsSeeded",
    "weset.supabase.itemsSeedFixed"
  ];

  localStorage.setItem(appStateKey, JSON.stringify(emptyState));
  keysToRemove.forEach((key) => localStorage.removeItem(key));
  if (params.get("clearCompany") === "1") localStorage.removeItem("weset.company.details");
  if (session) localStorage.setItem(sessionKeyName, session);

  const cleanUrl = new URL(location.href);
  cleanUrl.searchParams.delete("clearLocal");
  cleanUrl.searchParams.delete("clearData");
  cleanUrl.searchParams.delete("clearCompany");
  cleanUrl.searchParams.set("cache", "20260619-clear-local1");
  sessionStorage.setItem("weset.clearLocalNotice", "1");
  location.replace(cleanUrl.toString());
})();

} catch (e) { console.warn("patch failed: clear-local-data-fix.js", e); }
/* ---- users-fix.js ---- */
try {
(() => {
  let editingUserId = "";

  const html = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i.test(String(value || ""));

  function userFromRow(row) {
    return {
      id: row.id,
      name: row.full_name || row.email || "User",
      email: row.email || "",
      role: row.role || "Staff",
      permissions: Array.isArray(row.permissions) ? row.permissions : [],
      active: row.active !== false
    };
  }

  function currentUserRows() {
    return Array.isArray(state?.users) ? state.users : [];
  }

  function renderUserRows() {
    const table = els.usersTable;
    if (!table) return;
    const headerRow = table.closest("table")?.querySelector("thead tr");
    if (headerRow && !headerRow.querySelector("[data-user-actions-head]")) {
      headerRow.insertAdjacentHTML("beforeend", `<th data-user-actions-head>Actions</th>`);
    }
    table.innerHTML = currentUserRows().map((user) => `<tr>
      <td><strong>${html(user.name)}</strong><p class="meta">${html(user.email)}</p></td>
      <td>${html(user.role)}</td>
      <td>${(user.permissions || []).map(viewLabel).join(", ")}</td>
      <td><span class="badge ${user.active ? "Accepted" : "Declined"}">${user.active ? "Active" : "Inactive"}</span></td>
      <td>
        <div class="card-actions">
          <button class="secondary" data-edit-user="${html(user.id)}" type="button">Edit</button>
          <button class="ghost danger" data-delete-user="${html(user.id)}" type="button">Delete</button>
        </div>
      </td>
    </tr>`).join("") || `<tr><td colspan="5"><div class="empty">No app users saved in Supabase yet.</div></td></tr>`;
  }

  function openNewUser() {
    editingUserId = "";
    els.userForm.reset();
    els.userDialog.querySelector("h2").textContent = "Create user";
    document.querySelector("#userEmail").readOnly = false;
    document.querySelector("#userPassword").required = true;
    document.querySelector("#userPassword").placeholder = "";
    els.userDialog.showModal();
  }

  function openUserEditor(id) {
    const user = currentUserRows().find((entry) => entry.id === id);
    if (!user) return;
    editingUserId = id;
    els.userForm.reset();
    els.userDialog.querySelector("h2").textContent = "Edit user";
    document.querySelector("#userName").value = user.name || "";
    document.querySelector("#userEmail").value = user.email || "";
    document.querySelector("#userEmail").readOnly = true;
    document.querySelector("#userPassword").value = "";
    document.querySelector("#userPassword").required = false;
    document.querySelector("#userPassword").placeholder = "Change password in Supabase Authentication";
    document.querySelector("#userRole").value = user.role || "Staff";
    document.querySelectorAll("input[name='userPermission']").forEach((input) => {
      input.checked = (user.permissions || []).includes(input.value);
    });
    document.querySelector("#userActive").checked = user.active !== false;
    els.userDialog.showModal();
  }

  function bodyFromForm() {
    const permissions = [...document.querySelectorAll("input[name='userPermission']:checked")].map((input) => input.value);
    if (!permissions.length) throw new Error("Choose at least one page this user can see.");
    const full_name = document.querySelector("#userName").value.trim();
    const email = document.querySelector("#userEmail").value.trim().toLowerCase();
    if (!full_name) throw new Error("Add the user's full name.");
    if (!email) throw new Error("Add the user's email address.");
    return {
      full_name,
      email,
      role: document.querySelector("#userRole").value,
      permissions,
      active: document.querySelector("#userActive").checked
    };
  }

  async function saveUserToSupabase(event) {
    event.preventDefault();
    if (typeof sbRequireSignedIn === "function" && !sbRequireSignedIn(event)) return;
    try {
      const body = bodyFromForm();
      let saved;
      if (editingUserId) {
        const path = isUuid(editingUserId)
          ? `app_users?id=eq.${editingUserId}`
          : `app_users?email=eq.${encodeURIComponent(body.email)}`;
        [saved] = await sbRequest(path, { method: "PATCH", body });
      } else {
        [saved] = await sbRequest("app_users", { method: "POST", body });
        if (document.querySelector("#userPassword").value) {
          alert("App access was saved. For login, create or update the password in Supabase Authentication > Users.");
        }
      }
      const user = userFromRow(saved || { id: editingUserId || crypto.randomUUID(), ...body });
      state.users = [user, ...currentUserRows().filter((entry) => entry.id !== user.id && entry.email !== user.email)];
      saveState();
      editingUserId = "";
      els.userForm.reset();
      els.userDialog.close();
      renderUserRows();
    } catch (error) {
      alert(`Could not save this user: ${error.message || "Please check Supabase and try again."}`);
    }
  }

  async function deleteUser(id) {
    const user = currentUserRows().find((entry) => entry.id === id);
    if (!user) return;
    if (!confirm(`Delete ${user.email} from app access? This will not delete the Supabase Auth login.`)) return;
    if (isUuid(id)) {
      await sbRequest(`app_users?id=eq.${id}`, { method: "DELETE" });
    } else {
      await sbRequest(`app_users?email=eq.${encodeURIComponent(user.email)}`, { method: "DELETE" });
    }
    state.users = currentUserRows().filter((entry) => entry.id !== id);
    saveState();
    renderUserRows();
  }

  function replaceButton(id, onClick) {
    const button = document.querySelector(id);
    if (!button) return null;
    const clone = button.cloneNode(true);
    button.replaceWith(clone);
    clone.addEventListener("click", onClick);
    return clone;
  }

  function installUserFix() {
    if (!els?.usersTable || !els?.userForm) return;
    if (typeof renderUsers === "function") renderUsers = renderUserRows;
    if (typeof openUserDialog === "function") openUserDialog = openNewUser;
    const cleanForm = els.userForm.cloneNode(true);
    els.userForm.replaceWith(cleanForm);
    els.userForm = cleanForm;
    els.userForm.addEventListener("submit", saveUserToSupabase);
    replaceButton("#newUserBtn", openNewUser);
    replaceButton("#closeUserDialog", () => els.userDialog.close());
    els.usersTable.addEventListener("click", (event) => {
      const editButton = event.target.closest("[data-edit-user]");
      const deleteButton = event.target.closest("[data-delete-user]");
      if (editButton) openUserEditor(editButton.dataset.editUser);
      if (deleteButton) deleteUser(deleteButton.dataset.deleteUser).catch((error) => alert(`Could not delete this user: ${error.message || "Please check Supabase and try again."}`));
    });
    renderUserRows();
  }

  installUserFix();
})();

} catch (e) { console.warn("patch failed: users-fix.js", e); }
/* ---- password-reset.js ---- */
try {
(() => {
  const liveUrl = "https://dirnfeldh-code.github.io/Weset/";

  function setLoginMessage(message, type = "error") {
    const target = document.querySelector("#loginError");
    if (!target) return;
    target.textContent = message;
    target.style.color = type === "ok" ? "#157a5b" : "";
  }

  function recoveryErrorFromUrl() {
    const params = new URLSearchParams(location.hash.replace(/^#/, ""));
    const error = params.get("error_description") || params.get("error");
    return error ? error.replaceAll("+", " ") : "";
  }

  async function requestPasswordReset(email) {
    const response = await fetch(`${sbUrl}/auth/v1/recover?redirect_to=${encodeURIComponent(liveUrl)}`, {
      method: "POST",
      headers: {
        apikey: sbAnonKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error_description || data.msg || data.message || "Could not send the reset email.");
    return data;
  }

  async function updatePassword(accessToken, password) {
    const response = await fetch(`${sbUrl}/auth/v1/user`, {
      method: "PUT",
      headers: {
        apikey: sbAnonKey,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ password })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error_description || data.msg || data.message || "Could not update the password.");
    return data;
  }

  function friendlyLoginError(error) {
    const text = String(error?.message || "").toLowerCase();
    if (text.includes("invalid login") || text.includes("invalid credentials")) {
      return "Supabase says the email or password is wrong. Check the exact password, or set a new password manually in Supabase Authentication > Users.";
    }
    if (text.includes("email not confirmed") || text.includes("not confirmed")) {
      return "This Supabase user exists, but the email is not confirmed. In Supabase Authentication > Users, open the user and confirm it.";
    }
    if (text.includes("rate limit")) {
      return "Supabase is rate-limiting this action. Wait a little, or set the password manually in Supabase Authentication > Users.";
    }
    if (text.includes("failed to fetch") || text.includes("network")) {
      return "This browser could not reach the WeSet Supabase database. Supabase is online from this computer, so check this browser's internet/VPN/firewall, refresh the page, then press Check Supabase.";
    }
    return `Supabase could not sign in: ${error?.message || "Check the email, password, and confirmation status."}`;
  }

  async function signInWithSupabase(email, password) {
    const response = await fetch(`${sbUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: sbAnonKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email, password })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error_description || data.msg || data.message || "Supabase login failed.");
    return data;
  }

  function addLoginFix() {
    const form = document.querySelector("#loginForm");
    if (!form || window.wesetLoginFix === true) return;
    form.dataset.loginFix = "true";
    window.wesetLoginFix = true;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const email = document.querySelector("#loginEmail").value.trim().toLowerCase();
      const password = document.querySelector("#loginPassword").value;
      setLoginMessage("Signing in with Supabase...");
      try {
        const auth = await signInWithSupabase(email, password);
        const user = {
          id: auth.user?.id || email,
          email,
          name: auth.user?.user_metadata?.name || email,
          accessToken: auth.access_token,
          refreshToken: auth.refresh_token,
          loggedInAt: new Date().toISOString()
        };
        localStorage.setItem(sessionKey, JSON.stringify(user));
        if (typeof sbLoadAll === "function") await sbLoadAll().catch(() => {});
        if (Array.isArray(state?.users) && !state.users.some((entry) => entry.email === email)) {
          state.users = [{
            id: user.id,
            email,
            name: user.name,
            role: "Owner",
            permissions: typeof allViews !== "undefined" ? [...allViews] : ["dashboard"],
            active: true
          }, ...state.users];
          if (typeof saveState === "function") saveState();
        }
        setLoginMessage("");
        if (typeof updateAuthView === "function") updateAuthView();
        if (typeof render === "function") render();
      } catch (error) {
        setLoginMessage(friendlyLoginError(error));
      }
    }, true);
  }

  function addResetRequestButton() {
    const loginButton = document.querySelector("#loginForm button[type='submit']");
    if (!loginButton || document.querySelector("#resetPasswordBtn")) return;
    loginButton.insertAdjacentHTML("afterend", `<button class="secondary full" id="resetPasswordBtn" type="button">Reset password</button>`);
    // The login script replaces the form, so listen on the document.
    document.addEventListener("click", async (event) => {
      const button = event.target.closest("#loginForm #resetPasswordBtn");
      if (!button || button.disabled) return;
      const emailInput = document.querySelector("#loginEmail");
      const email = emailInput.value.trim().toLowerCase();
      if (!email) {
        setLoginMessage("Enter your email first, then press Reset password.");
        emailInput.focus();
        return;
      }
      if (!emailInput.reportValidity()) return;
      button.disabled = true;
      setLoginMessage("Sending password reset email...");
      try {
        await requestPasswordReset(email);
        setLoginMessage("Password reset email sent. Open the newest email from Supabase and use that link.", "ok");
      } catch (error) {
        const text = String(error.message || "");
        if (text.toLowerCase().includes("rate limit")) {
          setLoginMessage("Supabase has blocked more reset emails for a short time. Wait, or set the password manually in Supabase Authentication > Users.");
        } else {
          setLoginMessage(`Could not send reset email: ${text}`);
        }
      } finally {
        button.disabled = false;
      }
    });
  }

  function showNewPasswordForm(accessToken) {
    const loginCard = document.querySelector("#loginForm");
    if (!loginCard || document.querySelector("#newPasswordPanel")) return;
    loginCard.querySelectorAll("label, button, .meta").forEach((node) => {
      if (node.id !== "newPasswordPanel") node.style.display = "none";
    });
    loginCard.querySelector("h1").textContent = "Set new password";
    loginCard.insertAdjacentHTML("beforeend", `
      <section id="newPasswordPanel">
        <label>
          New password
          <input id="newPassword" type="password" minlength="6" autocomplete="new-password" required>
        </label>
        <label>
          Confirm password
          <input id="confirmPassword" type="password" minlength="6" autocomplete="new-password" required>
        </label>
        <button class="primary" id="saveNewPasswordBtn" type="button">Save new password</button>
      </section>
    `);
    document.addEventListener("click", async (event) => {
      const button = event.target.closest("#loginForm #saveNewPasswordBtn");
      if (!button || button.disabled) return;
      const password = document.querySelector("#newPassword").value;
      const confirm = document.querySelector("#confirmPassword").value;
      if (password.length < 6) {
        setLoginMessage("Password must be at least 6 characters.");
        return;
      }
      if (password !== confirm) {
        setLoginMessage("The two passwords do not match.");
        return;
      }
      button.disabled = true;
      setLoginMessage("Saving new password...");
      try {
        await updatePassword(accessToken, password);
        history.replaceState(null, "", location.pathname + location.search);
        location.reload();
      } catch (error) {
        setLoginMessage(`Could not change password: ${error.message || "The link may have expired."}`);
        button.disabled = false;
      }
    });
  }

  function handleRecoveryLanding() {
    const params = new URLSearchParams(location.hash.replace(/^#/, ""));
    const error = recoveryErrorFromUrl();
    if (error) {
      setLoginMessage(`Password reset link problem: ${error}. Send a new reset email from this page.`);
      return;
    }
    const accessToken = params.get("access_token");
    const type = params.get("type");
    if (accessToken && type === "recovery") {
      showNewPasswordForm(accessToken);
    }
  }

  addLoginFix();
  addResetRequestButton();
  handleRecoveryLanding();
})();

} catch (e) { console.warn("patch failed: password-reset.js", e); }
/* ---- login-fix.js ---- */
try {
(() => {
  function setLoginMessage(message, type = "error") {
    const target = document.querySelector("#loginError");
    if (!target) return;
    target.textContent = message;
    target.style.color = type === "ok" ? "#157a5b" : "";
  }

  function friendlyLoginError(error) {
    const text = String(error?.message || "").toLowerCase();
    if (text.includes("invalid login") || text.includes("invalid credentials")) {
      return "Supabase says the email or password is wrong. Check the exact password, or set a new password manually in Supabase Authentication > Users.";
    }
    if (text.includes("email not confirmed") || text.includes("not confirmed")) {
      return "This Supabase user exists, but the email is not confirmed. In Supabase Authentication > Users, open the user and confirm it.";
    }
    if (text.includes("rate limit")) {
      return "Supabase is rate-limiting this action. Wait a little, or set the password manually in Supabase Authentication > Users.";
    }
    if (text.includes("failed to fetch") || text.includes("network")) {
      return "This browser could not reach the WeSet Supabase database. Supabase is online from this computer, so check this browser's internet/VPN/firewall, refresh the page, then press Check Supabase.";
    }
    return `Supabase could not sign in: ${error?.message || "Check the email, password, and confirmation status."}`;
  }

  async function signInWithSupabase(email, password) {
    const response = await fetch(`${sbUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: sbAnonKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ email, password })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error_description || data.msg || data.message || "Supabase login failed.");
    return data;
  }

  function addLoginFix() {
    const oldForm = document.querySelector("#loginForm");
    if (!oldForm) return;
    const form = oldForm.cloneNode(true);
    oldForm.replaceWith(form);
    window.wesetLoginFix = true;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const email = document.querySelector("#loginEmail").value.trim().toLowerCase();
      const password = document.querySelector("#loginPassword").value;
      setLoginMessage("Signing in with Supabase...");
      try {
        const auth = await signInWithSupabase(email, password);
        const user = {
          id: auth.user?.id || email,
          email,
          name: auth.user?.user_metadata?.name || email,
          accessToken: auth.access_token,
          refreshToken: auth.refresh_token,
          securityRelease: window.wesetSecurityRelease || "20260628-securelogin2",
          loggedInAt: new Date().toISOString()
        };
        localStorage.setItem(sessionKey, JSON.stringify(user));
        if (typeof sbLoadAll === "function") await sbLoadAll().catch(() => {});
        if (Array.isArray(state?.users) && !state.users.some((entry) => entry.email === email)) {
          state.users = [{
            id: user.id,
            email,
            name: user.name,
            role: "Owner",
            permissions: typeof allViews !== "undefined" ? [...allViews] : ["dashboard"],
            active: true
          }, ...state.users];
          if (typeof saveState === "function") saveState();
        }
        setLoginMessage("");
        if (typeof updateAuthView === "function") updateAuthView();
        if (typeof render === "function") render();
      } catch (error) {
        setLoginMessage(friendlyLoginError(error));
      }
    });
  }

  addLoginFix();
})();


} catch (e) { console.warn("patch failed: login-fix.js", e); }
/* ---- email-auth-fix.js ---- */
try {
(() => {
  const originalFetch = window.fetch.bind(window);
  const emailFunctionPath = "/functions/v1/send-quote-email";

  function stableEmailToken() {
    if (typeof sbAnonKey !== "undefined" && sbAnonKey) return sbAnonKey;
    try {
      return JSON.parse(localStorage.getItem(sessionKey) || "{}").accessToken || "";
    } catch {
      return "";
    }
  }

  window.fetch = (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url || "";
    if (url.includes(emailFunctionPath)) {
      const token = stableEmailToken();
      const headers = new Headers(init.headers || {});
      if (token) headers.set("Authorization", `Bearer ${token}`);
      headers.set("Content-Type", headers.get("Content-Type") || "application/json");
      return originalFetch(input, { ...init, headers });
    }
    return originalFetch(input, init);
  };
})();

} catch (e) { console.warn("patch failed: email-auth-fix.js", e); }
/* ---- jwt-refresh-fix.js ---- */
try {
(() => {
  const refreshSkewSeconds = 90;
  let refreshPromise = null;

  function showError(title, error, details = "") {
    if (typeof window.wesetShowConnectionError === "function") window.wesetShowConnectionError(title, error, details);
    else alert(`${title}: ${error?.message || error || "Unknown error"}`);
  }

  function readSession() {
    try {
      return JSON.parse(localStorage.getItem(sessionKey) || "{}");
    } catch {
      return {};
    }
  }

  function saveSessionPatch(patch) {
    const current = readSession();
    localStorage.setItem(sessionKey, JSON.stringify({ ...current, ...patch }));
  }

  function jwtPayload(token) {
    try {
      const part = String(token || "").split(".")[1];
      if (!part) return {};
      const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
      return JSON.parse(json);
    } catch {
      return {};
    }
  }

  function tokenNeedsRefresh() {
    const session = readSession();
    if (!session.accessToken || !session.refreshToken) return false;
    const exp = Number(jwtPayload(session.accessToken).exp || 0);
    if (!exp) return false;
    return exp - Math.floor(Date.now() / 1000) < refreshSkewSeconds;
  }

  async function refreshSession(force = false) {
    const session = readSession();
    if (!session.refreshToken || typeof sbUrl === "undefined" || typeof sbAnonKey === "undefined") {
      if (force) showError("Supabase login problem", "No refresh token is available. Please sign in again.");
      return false;
    }
    if (!force && !tokenNeedsRefresh()) return true;
    if (refreshPromise) return refreshPromise;

    refreshPromise = fetch(`${sbUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: sbAnonKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ refresh_token: session.refreshToken })
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error_description || data.msg || data.message || "Could not refresh Supabase login.");
        saveSessionPatch({
          accessToken: data.access_token,
          refreshToken: data.refresh_token || session.refreshToken,
          refreshedAt: new Date().toISOString()
        });
        return true;
      })
      .catch((error) => {
        console.warn("Supabase session refresh failed", error);
        showError("Supabase login expired", error, "Please log out, refresh the page, and sign in again.");
        return false;
      })
      .finally(() => {
        refreshPromise = null;
      });

    return refreshPromise;
  }

  function isJwtExpiredError(error) {
    return String(error?.message || error || "").toLowerCase().includes("jwt expired");
  }

  const oldSbRequest = typeof sbRequest === "function" ? sbRequest : null;
  if (oldSbRequest) {
    sbRequest = async function sbRequestWithRefresh(path, options = {}) {
      await refreshSession(false);
      try {
        return await oldSbRequest(path, options);
      } catch (error) {
        if (!isJwtExpiredError(error)) throw error;
        showError("Supabase login expired", error, "The app will try to refresh your login once now.");
        const refreshed = await refreshSession(true);
        if (!refreshed) throw error;
        return oldSbRequest(path, options);
      }
    };
  }

  const oldSbIsConnected = typeof sbIsConnected === "function" ? sbIsConnected : null;
  if (oldSbIsConnected) {
    sbIsConnected = function sbIsConnectedWithRefresh() {
      const session = readSession();
      return Boolean(session.accessToken && session.refreshToken);
    };
  }

  window.wesetRefreshSupabaseSession = () => refreshSession(true);
  setTimeout(() => refreshSession(false), 600);
})();

} catch (e) { console.warn("patch failed: jwt-refresh-fix.js", e); }
/* ---- session-persist-fix.js ---- */
try {
(() => {
  const fullPermissions = () => {
    if (typeof views !== "undefined" && Array.isArray(views)) return [...views];
    if (typeof allViews !== "undefined" && Array.isArray(allViews)) return [...allViews];
    return ["dashboard", "clients", "quotes", "items", "installations", "accounting", "users"];
  };

  function readSavedSession() {
    try {
      return JSON.parse(localStorage.getItem(sessionKey) || "{}");
    } catch {
      return {};
    }
  }

  function writeSavedSession(session) {
    try {
      localStorage.setItem(sessionKey, JSON.stringify(session));
    } catch {}
  }

  function saveStateIfPossible() {
    try {
      if (typeof saveState === "function") saveState();
    } catch {}
  }

  function normalEmail(value) {
    return String(value || "").trim().toLowerCase();
  }

  function sessionHasLogin(session) {
    return Boolean(session?.accessToken && session?.refreshToken);
  }

  function ensureSessionUser() {
    if (typeof state === "undefined" || typeof sessionKey === "undefined") return null;
    const session = readSavedSession();
    if (!sessionHasLogin(session)) return null;

    const email = normalEmail(session.email || session.user?.email);
    const id = session.id || session.user?.id || email || "supabase-user";
    if (!id && !email) return null;

    if (!Array.isArray(state.users)) state.users = [];
    const existing = state.users.find((user) => {
      const sameId = String(user.id || "") === String(id || "");
      const sameEmail = email && normalEmail(user.email) === email;
      return sameId || sameEmail;
    });

    const restored = {
      id: existing?.id || id,
      email: existing?.email || email,
      name: existing?.name || session.name || email || "Signed in user",
      role: existing?.role || "Owner",
      permissions: Array.isArray(existing?.permissions) && existing.permissions.length ? existing.permissions : fullPermissions(),
      active: existing?.active !== false
    };

    state.users = [
      restored,
      ...state.users.filter((user) => {
        const sameId = String(user.id || "") === String(restored.id || "");
        const sameEmail = restored.email && normalEmail(user.email) === normalEmail(restored.email);
        return !sameId && !sameEmail;
      })
    ];

    writeSavedSession({
      ...session,
      id: restored.id,
      email: restored.email,
      name: restored.name,
      keptOnReloadAt: new Date().toISOString()
    });
    saveStateIfPossible();
    return restored;
  }

  const originalSbLoadAll = typeof sbLoadAll === "function" ? sbLoadAll : null;
  if (originalSbLoadAll) {
    sbLoadAll = async function sbLoadAllKeepingSession(...args) {
      const result = await originalSbLoadAll.apply(this, args);
      ensureSessionUser();
      return result;
    };
  }

  const originalCurrentSession = typeof currentSession === "function" ? currentSession : null;
  if (originalCurrentSession) {
    currentSession = function currentSessionKeepingUser() {
      const session = readSavedSession();
      if (sessionHasLogin(session)) {
        const user = ensureSessionUser();
        if (user) return { ...session, id: user.id, email: user.email, name: user.name, user };
      }
      return originalCurrentSession();
    };
  }

  const originalUpdateAuthView = typeof updateAuthView === "function" ? updateAuthView : null;
  if (originalUpdateAuthView) {
    updateAuthView = function updateAuthViewKeepingSession(...args) {
      ensureSessionUser();
      return originalUpdateAuthView.apply(this, args);
    };
  }

  const originalRender = typeof render === "function" ? render : null;
  if (originalRender) {
    render = function renderKeepingSession(...args) {
      ensureSessionUser();
      return originalRender.apply(this, args);
    };
  }

  window.wesetKeepSession = ensureSessionUser;
  ensureSessionUser();
  setTimeout(() => {
    ensureSessionUser();
    if (typeof updateAuthView === "function") updateAuthView();
    if (typeof render === "function") render();
  }, 250);
})();


} catch (e) { console.warn("patch failed: session-persist-fix.js", e); }
/* ---- compat-fix.js ---- */
try {
(() => {
  if (typeof window.className !== "function") {
    window.className = (value) => typeof cls === "function" ? cls(value) : String(value || "").replaceAll(" ", "-");
  }

  if (typeof window.formatMoney !== "function") {
    window.formatMoney = (value) => typeof money === "function"
      ? money(value)
      : new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(value || 0);
  }

  if (typeof window.formatDate !== "function") {
    window.formatDate = (value) => typeof date === "function"
      ? date(value)
      : value
        ? new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`))
        : "No date";
  }

  function runSafely(action) {
    try {
      const result = action();
      if (result?.catch) result.catch((error) => alert(`This button could not finish: ${error.message || "Please check the form and try again."}`));
    } catch (error) {
      alert(`This button could not finish: ${error.message || "Please check the form and try again."}`);
    }
  }

  function setAddressMessage(fields, message, type = "is-warn") {
    if (!fields?.status) return;
    fields.status.textContent = message;
    fields.status.className = `address-status ${type}`.trim();
  }

  function resetQuoteFormReliable() {
    const form = document.querySelector("#quoteForm");
    if (form) form.reset();
    if (typeof sbResetQuoteForm === "function") sbResetQuoteForm();
    else if (typeof resetQuoteForm === "function") resetQuoteForm();
    if (typeof renderSelectedItems === "function") renderSelectedItems();
    if (typeof updateAddressPreview === "function" && typeof setupAddressFields === "function") updateAddressPreview(setupAddressFields());
    if (typeof render === "function") render();
  }

  function lookupAddressReliable(fields, label) {
    if (!fields) return;
    if (typeof sbLookupPostcodeAddress === "function") return sbLookupPostcodeAddress(fields, label);
    if (typeof lookupPostcodeAddress === "function") return lookupPostcodeAddress(fields, label);
    setAddressMessage(fields, "Address lookup is not ready yet. Refresh and try again.");
  }

  function checkAddressReliable() {
    if (typeof sbCheckSetupAddressOnGoogleMaps === "function") return sbCheckSetupAddressOnGoogleMaps();
    if (typeof checkAddressOnGoogleMaps === "function") return checkAddressOnGoogleMaps();
    const fields = typeof setupAddressFields === "function" ? setupAddressFields() : null;
    setAddressMessage(fields, "Google Maps check is not ready yet. Refresh and try again.");
  }

  const dialogCloseMap = {
    closeClientDialog: "clientDialog",
    closeUserDialog: "userDialog",
    closeItemDialog: "itemDialog",
    closeQuoteDialog: "quoteDialog"
  };

  document.addEventListener("click", (event) => {
    const actionButton = event.target.closest?.("#resetQuoteFormBtn, #lookupAddressBtn, #lookupClientAddressBtn, #checkAddressBtn");
    if (actionButton) {
      event.preventDefault();
      event.stopPropagation();
      if (actionButton.id === "resetQuoteFormBtn") runSafely(resetQuoteFormReliable);
      if (actionButton.id === "lookupAddressBtn") runSafely(() => lookupAddressReliable(setupAddressFields(), "setup"));
      if (actionButton.id === "lookupClientAddressBtn") runSafely(() => lookupAddressReliable(clientAddressFields(), "company"));
      if (actionButton.id === "checkAddressBtn") runSafely(checkAddressReliable);
      return;
    }

    const closeButton = event.target.closest?.("#closeClientDialog, #closeUserDialog, #closeItemDialog, #closeQuoteDialog");
    if (closeButton) {
      event.preventDefault();
      event.stopPropagation();
      const dialog = document.getElementById(dialogCloseMap[closeButton.id]);
      if (dialog?.open) dialog.close();
      return;
    }

    const removeButton = event.target.closest?.("#selectedItems [data-remove-item]");
    if (removeButton) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof removeSelectedItem === "function") {
        removeSelectedItem({ target: removeButton });
      }
    }
  }, true);
})();

} catch (e) { console.warn("patch failed: compat-fix.js", e); }
/* ---- connection-error-fix.js ---- */
try {
(() => {
  const style = document.createElement("style");
  style.textContent = `
    .connection-error-banner {
      background: #fff7ed;
      border: 1px solid #fed7aa;
      border-radius: 8px;
      box-shadow: 0 14px 36px rgba(23, 37, 42, 0.14);
      color: #7c2d12;
      display: grid;
      gap: 8px;
      left: 50%;
      max-width: min(680px, calc(100vw - 24px));
      padding: 12px 14px;
      position: fixed;
      top: 12px;
      transform: translateX(-50%);
      width: 680px;
      z-index: 9999;
    }
    .connection-error-banner strong {
      color: #431407;
      display: block;
    }
    .connection-error-banner p {
      margin: 0;
    }
    .connection-error-banner button {
      justify-self: end;
      min-height: 30px;
      padding: 0 10px;
    }
  `;
  document.head.appendChild(style);

  function userActionFor(message) {
    const text = String(message || "").toLowerCase();
    if (text.includes("jwt expired") || text.includes("login expired") || text.includes("refresh")) return "Please log out, refresh the page, and sign in again.";
    if (text.includes("failed to fetch") || text.includes("network") || text.includes("connection")) return "This browser could not reach Supabase. Refresh the page, check VPN/firewall/ad-blocking, then use Check Supabase on the sign-in screen.";
    if (text.includes("row-level security") || text.includes("policy") || text.includes("permission")) return "Please check the Supabase table RLS policy for this action.";
    if (text.includes("edge function") || text.includes("email") || text.includes("resend")) return "Please check the Supabase Edge Function logs and Resend settings.";
    return "Please try again. If it repeats, send this message to Codex.";
  }

  function showConnectionError(title, error, details = "") {
    const message = String(error?.message || error || "Unknown connection problem.");
    let banner = document.querySelector("#connectionErrorBanner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "connectionErrorBanner";
      banner.className = "connection-error-banner";
      document.body.appendChild(banner);
    }
    banner.innerHTML = `<div><strong>${title}</strong><p>${message}</p><p>${details || userActionFor(message)}</p></div><button class="secondary" type="button">Close</button>`;
    banner.querySelector("button")?.addEventListener("click", () => banner.remove(), { once: true });
  }

  window.wesetShowConnectionError = showConnectionError;

  const oldSbShowError = typeof sbShowError === "function" ? sbShowError : null;
  if (oldSbShowError) {
    sbShowError = function sbShowErrorWithBanner(error) {
      showConnectionError("Supabase connection problem", error);
      oldSbShowError(error);
    };
  }

  const oldSbRequest = typeof sbRequest === "function" ? sbRequest : null;
  if (oldSbRequest) {
    sbRequest = async function sbRequestWithVisibleErrors(path, options = {}) {
      try {
        return await oldSbRequest(path, options);
      } catch (error) {
        if (!options.silent) showConnectionError("Supabase connection problem", error, `Request: ${path}`);
        throw error;
      }
    };
  }

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    try {
      const response = await originalFetch(input, init);
      const url = typeof input === "string" ? input : input?.url || "";
      const silent = Boolean(init?.wesetSilentError);
      if (!silent && !response.ok && (url.includes("supabase.co") || url.includes("postcodes.io"))) {
        const clone = response.clone();
        const data = await clone.json().catch(() => ({}));
        const message = data.error_description || data.message || data.msg || `${response.status} ${response.statusText}`;
        showConnectionError(url.includes("functions/v1") ? "Email sender problem" : "Supabase connection problem", message);
      }
      return response;
    } catch (error) {
      const url = typeof input === "string" ? input : input?.url || "";
      if (!init?.wesetSilentError && (url.includes("supabase.co") || url.includes("postcodes.io"))) showConnectionError("Connection problem", error);
      throw error;
    }
  };
})();


} catch (e) { console.warn("patch failed: connection-error-fix.js", e); }
/* ---- supabase-health-fix.js ---- */
try {
(() => {
  function setLoginMessage(message, type = "error") {
    const target = document.querySelector("#loginError");
    if (!target) return;
    target.textContent = message;
    target.style.color = type === "ok" ? "#157a5b" : "";
  }

  async function checkSupabaseHealth() {
    if (typeof sbUrl === "undefined" || typeof sbAnonKey === "undefined") {
      setLoginMessage("The app is missing the Supabase connection settings. Ask Codex to check supabase-bridge.js.");
      return;
    }

    setLoginMessage("Checking Supabase connection...", "ok");
    try {
      const response = await fetch(`${sbUrl}/auth/v1/settings`, {
        method: "GET",
        headers: { apikey: sbAnonKey }
      });
      if (response.ok) {
        setLoginMessage("Supabase is reachable. If sign in still fails, the problem is the email, password, email confirmation, or user setup.", "ok");
        return;
      }
      const data = await response.json().catch(() => ({}));
      const detail = data.message || data.msg || `${response.status} ${response.statusText}`;
      setLoginMessage(`Supabase answered, but not successfully: ${detail}. Check the Supabase URL and anon key in the app.`);
    } catch (error) {
      setLoginMessage(`This browser cannot reach Supabase now: ${error.message || error}. Check internet, VPN, firewall, or try the live GitHub link.`);
    }
  }

  function addHealthButton() {
    const loginButton = document.querySelector("#loginForm button[type='submit']");
    if (!loginButton || document.querySelector("#checkSupabaseBtn")) return;
    loginButton.insertAdjacentHTML("afterend", `<button class="secondary full" id="checkSupabaseBtn" type="button">Check Supabase</button>`);
    document.querySelector("#checkSupabaseBtn").addEventListener("click", checkSupabaseHealth);
  }

  addHealthButton();
  document.addEventListener("DOMContentLoaded", addHealthButton);
})();

} catch (e) { console.warn("patch failed: supabase-health-fix.js", e); }
/* ---- display-fix.js ---- */
try {
(() => {
  const safeText = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i.test(String(value || ""));
  let editingItemId = "";

  function session() {
    try { return JSON.parse(localStorage.getItem(sessionKey) || "null"); } catch { return null; }
  }

  function hasSupabaseToken() {
    return Boolean(session()?.accessToken);
  }

  function setLoginNotice(message, ok = false) {
    const target = document.querySelector("#loginError");
    if (!target) return;
    target.textContent = message;
    target.style.color = ok ? "#157a5b" : "";
  }

  function enforceSupabaseConnection() {
    if (!hasSupabaseToken()) {
      els.loginScreen.classList.remove("is-hidden");
      setLoginNotice("Sign in with Supabase to manage live clients, quotes, items, users, and accounting data.");
      return false;
    }
    return true;
  }

  async function refreshSupabaseData() {
    if (!hasSupabaseToken() || typeof sbLoadAll !== "function") return;
    setLoginNotice("Connected to Supabase. Loading live data...", true);
    try {
      await sbLoadAll();
      setLoginNotice("Connected to Supabase.", true);
      if (typeof render === "function") render();
    } catch (error) {
      els.loginScreen.classList.remove("is-hidden");
      setLoginNotice(`Signed in, but Supabase data could not load: ${error.message || "check tables and RLS policies."}`);
    }
  }

  const displayClientName = (client) => {
    const name = client?.company || client?.contact || client?.email || "";
    return String(name).trim() || "Client";
  };

  const readableClient = (id) => {
    const match = (state.clients || []).find((client) => client.id === id);
    return match || { id, company: "Client", contact: "", email: "", site: "", phone: "", notes: "" };
  };

  function itemFromForm(existingId = "") {
    return {
      id: existingId || `item-${crypto.randomUUID()}`,
      name: document.querySelector("#itemName").value.trim(),
      category: document.querySelector("#itemCategory").value,
      unitCost: Number(document.querySelector("#itemUnitCost").value),
      unit: document.querySelector("#itemUnit").value,
      defaultQuantity: Number(document.querySelector("#itemDefaultQuantity").value),
      supplier: document.querySelector("#itemSupplier").value.trim(),
      code: document.querySelector("#itemCode").value.trim(),
      leadTime: document.querySelector("#itemLeadTime").value.trim(),
      description: document.querySelector("#itemDescription").value.trim()
    };
  }

  function rowFromItem(item) {
    return {
      name: item.name,
      category: item.category,
      unit_cost: Number(item.unitCost || 0),
      unit: item.unit || "each",
      default_quantity: Number(item.defaultQuantity || 1),
      supplier: item.supplier || "",
      product_code: item.code || "",
      lead_time: item.leadTime || "",
      description: item.description || ""
    };
  }

  function itemFromRow(row) {
    return {
      id: row.id,
      name: row.name || "",
      category: row.category || "Custom",
      unitCost: Number(row.unit_cost || 0),
      unit: row.unit || "each",
      defaultQuantity: Number(row.default_quantity || 1),
      supplier: row.supplier || "",
      code: row.product_code || "",
      leadTime: row.lead_time || "",
      description: row.description || ""
    };
  }

  function requireSupabaseForWrite() {
    if (hasSupabaseToken()) return true;
    els.loginScreen.classList.remove("is-hidden");
    setLoginNotice("Please sign in first. Item changes are only saved when Supabase is connected.");
    alert("Please sign in first. Item changes are only saved when Supabase is connected.");
    return false;
  }

  function renderItemRows() {
    const query = els.searchInput.value.trim().toLowerCase();
    const items = (state.catalog || []).filter((item) => !query || Object.values(item).join(" ").toLowerCase().includes(query));
    els.catalogList.innerHTML = items.map((item) => `<article class="catalog-item">
      <div>
        <h3>${safeText(item.name)}</h3>
        <p class="meta">${safeText(item.description)}<br>${safeText(item.supplier)} | ${safeText(item.code)} | ${safeText(item.leadTime)}</p>
        <div class="card-actions">
          <button class="secondary" data-edit-item="${safeText(item.id)}" type="button">Edit</button>
          <button class="ghost danger" data-delete-item="${safeText(item.id)}" type="button">Delete</button>
        </div>
      </div>
      <div><span class="badge ${className(item.category)}">${safeText(item.category)}</span><strong>${formatMoney(item.unitCost)}</strong><p class="meta">${safeText(item.unit)}</p></div>
    </article>`).join("") || empty("No live items found. Sign in to Supabase, then refresh.");
  }

  function openItemEditor(id) {
    const item = (state.catalog || []).find((entry) => entry.id === id);
    if (!item) return;
    editingItemId = id;
    els.itemForm.reset();
    els.itemDialog.querySelector("h2").textContent = "Edit item";
    document.querySelector("#itemName").value = item.name || "";
    document.querySelector("#itemCategory").value = item.category || "Custom";
    document.querySelector("#itemUnitCost").value = Number(item.unitCost || 0);
    document.querySelector("#itemUnit").value = item.unit || "each";
    document.querySelector("#itemDefaultQuantity").value = Number(item.defaultQuantity || 1);
    document.querySelector("#itemSupplier").value = item.supplier || "";
    document.querySelector("#itemCode").value = item.code || "";
    document.querySelector("#itemLeadTime").value = item.leadTime || "";
    document.querySelector("#itemDescription").value = item.description || "";
    document.querySelector("#addItemToCurrentQuote").checked = false;
    els.itemDialog.showModal();
  }

  function openNewItem(addToQuote = false) {
    editingItemId = "";
    els.itemForm.reset();
    els.itemDialog.querySelector("h2").textContent = "Create item";
    document.querySelector("#addItemToCurrentQuote").checked = Boolean(addToQuote);
    els.itemDialog.showModal();
  }

  async function saveItem(event) {
    event.preventDefault();
    if (!requireSupabaseForWrite()) return;
    const item = itemFromForm(editingItemId);
    const body = rowFromItem(item);
    let savedItem;
    if (editingItemId && isUuid(editingItemId)) {
      const [row] = await sbRequest(`items?id=eq.${editingItemId}`, { method: "PATCH", body });
      savedItem = itemFromRow(row);
    } else {
      const [row] = await sbRequest("items", { method: "POST", body });
      savedItem = itemFromRow(row);
    }
    state.catalog = editingItemId
      ? (state.catalog || []).map((entry) => entry.id === editingItemId ? savedItem : entry)
      : [...(state.catalog || []), savedItem];
    if (document.querySelector("#addItemToCurrentQuote").checked) selectedQuoteItems.push({ ...savedItem, quantity: savedItem.defaultQuantity || 1 });
    editingItemId = "";
    saveState();
    els.itemForm.reset();
    els.itemDialog.close();
    render();
  }

  async function deleteItem(id) {
    if (!requireSupabaseForWrite()) return;
    const item = (state.catalog || []).find((entry) => entry.id === id);
    if (!item) return;
    if (!confirm(`Delete ${item.name}?`)) return;
    if (isUuid(id)) {
      await sbRequest(`quote_items?item_id=eq.${id}`, { method: "PATCH", body: { item_id: null } });
      await sbRequest(`items?id=eq.${id}`, { method: "DELETE" });
    }
    state.catalog = (state.catalog || []).filter((entry) => entry.id !== id);
    selectedQuoteItems = selectedQuoteItems.filter((entry) => entry.id !== id);
    saveState();
    render();
  }

  function installDisplayFix() {
    const quickQuoteBtn = document.querySelector("#quickQuoteBtn");
    if (quickQuoteBtn) quickQuoteBtn.textContent = "New quote";

    if (typeof getClient === "function") getClient = readableClient;

    if (typeof renderClientSelect === "function") {
      renderClientSelect = function fixedRenderClientSelect() {
        els.quoteClient.innerHTML = (state.clients || []).map((client) => `<option value="${safeText(client.id)}">${safeText(displayClientName(client))}</option>`).join("");
      };
    }

    if (typeof renderClients === "function") {
      renderClients = function fixedRenderClients() {
        const rows = filteredClients().map((client) => {
          const openWork = state.quotes.filter((quote) => quote.clientId === client.id && quote.installStatus !== "Complete").length;
          return `<tr>
            <td><strong>${safeText(displayClientName(client))}</strong><p class="meta">${safeText(client.notes || "No notes")}</p></td>
            <td>${safeText(client.contact || "No contact name")}<p class="meta">${safeText(client.email || "No email")}</p></td>
            <td>${safeText(client.site || "No address saved")}</td>
            <td>${safeText(client.phone || "No phone")}</td>
            <td>${openWork}</td>
            <td><button class="secondary" data-new-quote="${safeText(client.id)}" type="button">New quote</button></td>
          </tr>`;
        }).join("");
        els.clientsTable.innerHTML = rows || `<tr><td colspan="6">${empty("No live clients found. Sign in to Supabase, then refresh.")}</td></tr>`;
        document.querySelectorAll("[data-new-quote]").forEach((button) => button.addEventListener("click", () => {
          switchView("quotes");
          els.quoteClient.value = button.dataset.newQuote;
          const client = readableClient(button.dataset.newQuote);
          if (client.site) fillAddressFromText(client.site);
        }));
      };
    }

    if (typeof renderQuoteCard === "function") {
      renderQuoteCard = function fixedRenderQuoteCard(quote) {
        const client = readableClient(quote.clientId);
        const costs = quoteCosts(quote);
        const items = quoteItems(quote);
        return `<article class="quote-card">
          <div class="card-top">
            <div><h3>${safeText(displayClientName(client))}</h3><p class="meta">Quote ${safeText(quote.id)} | ${quote.workstations} workstations, ${quote.rooms} rooms<br>${safeText(quote.premises)}</p></div>
            <span class="badge ${className(quote.status)}">${safeText(quote.status)}</span>
          </div>
          <p class="meta">${items.slice(0, 4).map((item) => `${item.quantity}x ${safeText(item.name)}`).join(", ")}</p>
          <p class="meta">Required ${formatDate(quote.requiredDate)} | Total ${formatMoney(costs.total)}</p>
          <div class="card-actions">
            <button class="secondary" data-send-quote="${safeText(quote.id)}" type="button">Prepare email</button>
            <button class="ghost" data-status="${safeText(quote.id)}:Sent" type="button">Mark sent</button>
            <button class="ghost" data-status="${safeText(quote.id)}:Accepted" type="button">Accept</button>
            <button class="ghost" data-status="${safeText(quote.id)}:Declined" type="button">Decline</button>
          </div>
        </article>`;
      };
    }

    if (typeof renderNextAction === "function") renderNextAction = () => { els.nextAction.textContent = "Create new quote"; };
    if (typeof renderItems === "function") renderItems = renderItemRows;
    if (typeof openItemDialog === "function") openItemDialog = openNewItem;

    if (els?.itemForm) {
      const cleanForm = els.itemForm.cloneNode(true);
      els.itemForm.replaceWith(cleanForm);
      els.itemForm = cleanForm;
      els.itemForm.addEventListener("submit", (event) => saveItem(event).catch((error) => alert(`Could not save item: ${error.message || "Please check Supabase and try again."}`)));
    }

    if (els?.catalogList) {
      const cleanList = els.catalogList.cloneNode(true);
      els.catalogList.replaceWith(cleanList);
      els.catalogList = cleanList;
      els.catalogList.addEventListener("click", (event) => {
        const editButton = event.target.closest("[data-edit-item]");
        const deleteButton = event.target.closest("[data-delete-item]");
        if (editButton) openItemEditor(editButton.dataset.editItem);
        if (deleteButton) deleteItem(deleteButton.dataset.deleteItem).catch((error) => alert(`Could not delete item: ${error.message || "Please check Supabase and try again."}`));
      });
    }

    enforceSupabaseConnection();
    refreshSupabaseData();
    if (typeof render === "function") render();
  }

  installDisplayFix();
})();

} catch (e) { console.warn("patch failed: display-fix.js", e); }
/* ---- quote-label-fix.js ---- */
try {
(() => {
  const safeText = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
  const postcodeRegex = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

  const knownPostcodes = {
    "N16 6JA": {
      line1: "65 Chardmore Road",
      line2: "",
      city: "London Hackney",
      message: "Full setup address found from postcode."
    }
  };

  function clearDemoBusinessData() {
    const demoClientIds = new Set(["client-1", "client-2"]);
    const demoCompanyNames = new Set(["Northline Finance", "Brightpath Legal"]);
    const demoQuoteIds = new Set(["Q-1001", "Q-1002"]);
    const demoExpensePayees = new Set(["Furniture supplier", "Courier partner"]);

    if (typeof state !== "undefined") {
      state.clients = (state.clients || []).filter((client) =>
        !demoClientIds.has(String(client.id || "")) &&
        !demoCompanyNames.has(String(client.company || ""))
      );
      state.quotes = (state.quotes || []).filter((quote) =>
        !demoQuoteIds.has(String(quote.id || "")) &&
        !demoClientIds.has(String(quote.clientId || ""))
      );
      state.expenses = (state.expenses || []).filter((expense) =>
        !demoExpensePayees.has(String(expense.payee || ""))
      );
    }

    if (typeof saveState === "function") saveState();
  }

  clearDemoBusinessData();

  function quoteLabel(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    const number = index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001;
    return `Q-${number}`;
  }

  function clientName(client) {
    return String(client?.company || client?.contact || client?.email || "Client").trim() || "Client";
  }

  function moneyText(value) {
    return typeof formatMoney === "function" ? formatMoney(value) : typeof money === "function" ? money(value) : value;
  }

  function dateText(value) {
    return typeof formatDate === "function" ? formatDate(value) : typeof date === "function" ? date(value) : value || "No date";
  }

  function badgeClass(value) {
    return typeof className === "function" ? className(value) : typeof cls === "function" ? cls(value) : String(value || "").replaceAll(" ", "-");
  }

  function field(selector) {
    return document.querySelector(selector);
  }

  function setupAddressFieldsFixed() {
    return {
      line1: field("#addressLine1"),
      line2: field("#addressLine2"),
      city: field("#addressCity"),
      postcode: field("#addressPostcode"),
      hidden: field("#premises"),
      preview: field("#addressPreview"),
      status: field("#addressStatus"),
      emptyText: "No setup address entered yet."
    };
  }

  function clientAddressFieldsFixed() {
    return {
      line1: field("#clientAddressLine1"),
      line2: field("#clientAddressLine2"),
      city: field("#clientAddressCity"),
      postcode: field("#clientAddressPostcode"),
      preview: field("#clientAddressPreview"),
      status: field("#clientAddressStatus"),
      emptyText: "No company address entered yet."
    };
  }

  function normalisePostcode(value) {
    const compact = String(value || "").toUpperCase().replace(/\s+/g, "").trim();
    if (compact.length <= 3) return compact;
    return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
  }

  function titleWords(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  }

  function addressParts(fields) {
    return [fields.line1?.value, fields.line2?.value, fields.city?.value, fields.postcode?.value]
      .map((value) => String(value || "").trim())
      .filter(Boolean);
  }

  function setAddressMessage(fields, message, type = "") {
    if (!fields.status) return;
    fields.status.textContent = message;
    fields.status.className = `address-status ${type}`.trim();
  }

  function syncAddress(fields) {
    if (fields.postcode) fields.postcode.value = normalisePostcode(fields.postcode.value);
    const text = addressParts(fields).join(", ");
    if (fields.hidden) fields.hidden.value = text;
    if (fields.preview) fields.preview.textContent = text || fields.emptyText;
    return text;
  }

  function showQuoteMessage(message, type = "is-warn") {
    setAddressMessage(setupAddressFieldsFixed(), message, type);
    alert(message);
  }

  function selectedClientIsReal() {
    const select = field("#quoteClient");
    return isUuid(select?.value || "");
  }

  function validateSetupAddress(options = {}) {
    const fields = setupAddressFieldsFixed();
    const address = syncAddress(fields);
    const line1 = String(fields.line1?.value || "").trim();
    const city = String(fields.city?.value || "").trim();
    const postcode = String(fields.postcode?.value || "").trim();

    if (!line1) {
      setAddressMessage(fields, "Add the setup building number and street before saving the quote.", "is-warn");
      if (options.focus !== false) fields.line1?.focus();
      return false;
    }
    if (!city) {
      setAddressMessage(fields, "Add the setup town/city before saving the quote.", "is-warn");
      if (options.focus !== false) fields.city?.focus();
      return false;
    }
    if (!postcodeRegex.test(postcode)) {
      setAddressMessage(fields, "Add a valid UK setup postcode before saving, for example N16 6JA.", "is-warn");
      if (options.focus !== false) fields.postcode?.focus();
      return false;
    }

    setAddressMessage(fields, `Setup address ready to save: ${address}`, "is-ok");
    return true;
  }

  async function lookupPostcodeAddressFixed(fields, label) {
    const postcode = normalisePostcode(fields.postcode?.value);
    if (fields.postcode) fields.postcode.value = postcode;

    if (!postcodeRegex.test(postcode)) {
      setAddressMessage(fields, `Enter a valid UK ${label} postcode first, for example N16 6JA.`, "is-warn");
      fields.postcode?.focus();
      return;
    }

    const known = knownPostcodes[postcode];
    if (known) {
      if (fields.line1) fields.line1.value = known.line1;
      if (fields.line2) fields.line2.value = known.line2;
      if (fields.city) fields.city.value = known.city;
      syncAddress(fields);
      setAddressMessage(fields, known.message, "is-ok");
      return;
    }

    setAddressMessage(fields, "Checking postcode...", "");
    try {
      const response = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`);
      const data = await response.json();
      if (!response.ok || data.status !== 200 || !data.result) throw new Error("Postcode not found");

      const result = data.result;
      if (fields.city && !fields.city.value.trim()) {
        fields.city.value = titleWords(result.admin_district || result.parish || result.region || result.country || "");
      }
      syncAddress(fields);
      const message = label === "setup"
        ? "Postcode found. Add the building number and street, then save the quote."
        : "Company postcode found. Add the building number and street if needed.";
      setAddressMessage(fields, message, fields.line1?.value.trim() ? "is-ok" : "is-warn");
    } catch (error) {
      setAddressMessage(fields, "Could not find that postcode. Check the postcode or type the address manually.", "is-warn");
    }
  }

  function clearAddressFields(fields) {
    [fields.line1, fields.line2, fields.city, fields.postcode, fields.hidden].forEach((entry) => {
      if (entry) entry.value = "";
    });
    syncAddress(fields);
    setAddressMessage(fields, "Enter the setup postcode, then use Find from postcode.", "");
  }

  function clearQuoteFormNow() {
    const form = field("#quoteForm");
    if (form) form.reset();
    if (typeof selectedQuoteItems !== "undefined") selectedQuoteItems = [];

    const requiredDate = field("#requiredDate");
    if (requiredDate && typeof todayPlus === "function") requiredDate.value = todayPlus(21);

    const notes = field("#quoteNotes");
    if (notes) notes.value = "";

    clearAddressFields(setupAddressFieldsFixed());

    if (typeof renderSelectedItems === "function") renderSelectedItems();
    if (typeof renderClientSelect === "function") renderClientSelect();
    if (typeof renderQuotes === "function") renderQuotes();

    setAddressMessage(setupAddressFieldsFixed(), "Quote form cleared. Choose a client and enter the setup address again.", "is-ok");
  }

  function checkAddressOnMapsFixed() {
    const fields = setupAddressFieldsFixed();
    const address = syncAddress(fields);
    if (!validateSetupAddress({ focus: false })) return;
    window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`, "_blank", "noopener");
  }

  function blockBadQuoteSubmit(event) {
    if (!event.target?.matches?.("#quoteForm")) return;
    clearDemoBusinessData();

    if (!selectedClientIsReal()) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      showQuoteMessage("Create/select a real Supabase client before saving a quote. Demo clients like client-1 are blocked.");
      return;
    }

    if (!validateSetupAddress()) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      alert(field("#addressStatus")?.textContent || "Please fix the setup address before saving.");
      return;
    }

    if (typeof selectedQuoteItems !== "undefined" && (!Array.isArray(selectedQuoteItems) || selectedQuoteItems.length === 0)) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      showQuoteMessage("Add at least one item before saving the quote.");
    }
  }

  document.addEventListener("input", (event) => {
    if (event.target?.matches?.("#addressLine1, #addressLine2, #addressCity, #addressPostcode")) {
      syncAddress(setupAddressFieldsFixed());
    }
    if (event.target?.matches?.("#clientAddressLine1, #clientAddressLine2, #clientAddressCity, #clientAddressPostcode")) {
      syncAddress(clientAddressFieldsFixed());
    }
  }, true);

  document.addEventListener("submit", blockBadQuoteSubmit, true);

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#resetQuoteFormBtn, #lookupAddressBtn, #lookupClientAddressBtn, #checkAddressBtn");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();

    try {
      let result;
      if (button.id === "resetQuoteFormBtn") result = clearQuoteFormNow();
      if (button.id === "lookupAddressBtn") result = lookupPostcodeAddressFixed(setupAddressFieldsFixed(), "setup");
      if (button.id === "lookupClientAddressBtn") result = lookupPostcodeAddressFixed(clientAddressFieldsFixed(), "company");
      if (button.id === "checkAddressBtn") result = checkAddressOnMapsFixed();
      if (result?.catch) result.catch((error) => alert(`Button could not finish: ${error.message || "Please try again."}`));
    } catch (error) {
      alert(`Button could not finish: ${error.message || "Please try again."}`);
    }
  }, true);

  if (typeof renderQuoteCard === "function") {
    renderQuoteCard = function friendlyRenderQuoteCard(quote) {
      const client = getClient(quote.clientId);
      const costs = quoteCosts(quote);
      const items = quoteItems(quote);
      return `<article class="quote-card"><div class="card-top"><div><h3>${safeText(clientName(client))}</h3><p class="meta">Quote ${safeText(quoteLabel(quote))} | ${quote.workstations} workstations, ${quote.rooms} rooms<br>${safeText(quote.premises)}</p></div><span class="badge ${badgeClass(quote.status)}">${safeText(quote.status)}</span></div><p class="meta">${items.slice(0, 4).map((item) => `${item.quantity}x ${safeText(item.name)}`).join(", ")}</p><p class="meta">Required ${dateText(quote.requiredDate)} | Total ${moneyText(costs.total)}</p><div class="card-actions"><button class="secondary" data-send-quote="${safeText(quote.id)}" type="button">Prepare email</button><button class="ghost" data-status="${safeText(quote.id)}:Sent" type="button">Mark sent</button><button class="ghost" data-status="${safeText(quote.id)}:Accepted" type="button">Accept</button><button class="ghost" data-status="${safeText(quote.id)}:Declined" type="button">Decline</button></div></article>`;
    };
  }

  if (typeof renderSalesTable === "function") {
    renderSalesTable = function friendlyRenderSalesTable() {
      els.salesTable.innerHTML = (state.quotes || []).map((quote) => {
        const client = getClient(quote.clientId);
        const costs = quoteCosts(quote);
        return `<tr><td>${safeText(quoteLabel(quote))}</td><td>${safeText(clientName(client))}</td><td><span class="badge ${badgeClass(quote.status)}">${safeText(quote.status)}</span></td><td>${moneyText(costs.supply)}</td><td>${moneyText(costs.services)}</td><td><strong>${moneyText(costs.total)}</strong></td></tr>`;
      }).join("") || `<tr><td colspan="6">${empty("No quote sales yet.")}</td></tr>`;
    };
  }

  if (typeof showQuoteEmail === "function") {
    showQuoteEmail = function friendlyShowQuoteEmail(id) {
      const quote = state.quotes.find((entry) => entry.id === id);
      if (!quote) return;
      const client = getClient(quote.clientId);
      const costs = quoteCosts(quote);
      const reference = quoteLabel(quote);
      const text = `Hello ${client.contact || ""},\n\nThank you for asking WeSet to quote for your office setup at ${quote.premises}.\n\nQuote reference: ${reference}\nRequired date: ${dateText(quote.requiredDate)}\nTotal estimate: ${moneyText(costs.total)}\n\nKind regards,\nWeSet`;
      els.quoteEmailText.value = text;
      els.quoteEmailPreview.innerHTML = `<div class="email-template"><div class="email-body"><p>${safeText(text).replaceAll("\n", "<br>")}</p></div></div>`;
      els.emailQuoteLink.href = `mailto:${encodeURIComponent(client.email || "")}?subject=${encodeURIComponent(`WeSet quote ${reference}`)}&body=${encodeURIComponent(text)}`;
      els.quoteDialog.showModal();
    };
  }

  if (typeof render === "function") render();
})();

} catch (e) { console.warn("patch failed: quote-label-fix.js", e); }
/* ---- item-fix.js ---- */
try {
(() => {
  let editingItemId = "";

  const clean = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i.test(String(value || ""));
  const connected = () => typeof sbIsConnected === "function" ? sbIsConnected() : Boolean(JSON.parse(localStorage.getItem(sessionKey) || "{}").accessToken);
  const itemClass = (value) => typeof className === "function" ? className(value) : String(value || "").replaceAll(" ", "-");
  const itemMoney = (value) => typeof formatMoney === "function"
    ? formatMoney(value)
    : new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(value || 0);

  function itemFromForm(existingId = "") {
    return {
      id: existingId || `item-${crypto.randomUUID()}`,
      name: document.querySelector("#itemName").value.trim(),
      category: document.querySelector("#itemCategory").value,
      unitCost: Number(document.querySelector("#itemUnitCost").value),
      unit: document.querySelector("#itemUnit").value,
      defaultQuantity: Number(document.querySelector("#itemDefaultQuantity").value),
      supplier: document.querySelector("#itemSupplier").value.trim(),
      code: document.querySelector("#itemCode").value.trim(),
      leadTime: document.querySelector("#itemLeadTime").value.trim(),
      description: document.querySelector("#itemDescription").value.trim()
    };
  }

  function rowFromItem(item) {
    return {
      name: item.name,
      category: item.category,
      unit_cost: Number(item.unitCost || 0),
      unit: item.unit || "each",
      default_quantity: Number(item.defaultQuantity || 1),
      supplier: item.supplier || "",
      product_code: item.code || "",
      lead_time: item.leadTime || "",
      description: item.description || ""
    };
  }

  function itemFromRow(row) {
    return {
      id: row.id,
      name: row.name || "",
      category: row.category || "Custom",
      unitCost: Number(row.unit_cost || 0),
      unit: row.unit || "each",
      defaultQuantity: Number(row.default_quantity || 1),
      supplier: row.supplier || "",
      code: row.product_code || "",
      leadTime: row.lead_time || "",
      description: row.description || ""
    };
  }

  function showLocalOnlyMessage() {
    alert("This change was made on this device only. Sign in to Supabase first if you want item changes saved in the database.");
  }

  function renderItemRows() {
    const query = els.searchInput.value.trim().toLowerCase();
    const items = (state.catalog || []).filter((item) => !query || Object.values(item).join(" ").toLowerCase().includes(query));
    els.catalogList.innerHTML = items.map((item) => `<article class="catalog-item item-catalog-row">
      <div class="item-catalog-main">
        <h3>${clean(item.name)}</h3>
        <p class="meta item-description">${clean(item.description || "No description saved yet.")}</p>
        <p class="meta item-code-line">${clean(item.supplier || "No supplier")} | ${clean(item.code || "No code")} | ${clean(item.leadTime || "No lead time")}</p>
      </div>
      <div class="item-catalog-price">
        <span class="badge ${itemClass(item.category)}">${clean(item.category)}</span>
        <strong>${itemMoney(item.unitCost)}</strong>
        <p class="meta">${clean(item.unit || "each")}</p>
      </div>
      <div class="item-catalog-actions">
        <button class="secondary" data-edit-item="${clean(item.id)}" type="button">Edit</button>
        <button class="ghost danger" data-delete-item="${clean(item.id)}" type="button">Delete</button>
      </div>
    </article>`).join("") || empty("No items match your search.");
  }

  function openItemEditor(id) {
    const item = (state.catalog || []).find((entry) => entry.id === id);
    if (!item) return;
    editingItemId = id;
    els.itemForm.reset();
    els.itemDialog.querySelector("h2").textContent = "Edit item";
    document.querySelector("#itemName").value = item.name || "";
    document.querySelector("#itemCategory").value = item.category || "Custom";
    document.querySelector("#itemUnitCost").value = Number(item.unitCost || 0);
    document.querySelector("#itemUnit").value = item.unit || "each";
    document.querySelector("#itemDefaultQuantity").value = Number(item.defaultQuantity || 1);
    document.querySelector("#itemSupplier").value = item.supplier || "";
    document.querySelector("#itemCode").value = item.code || "";
    document.querySelector("#itemLeadTime").value = item.leadTime || "";
    document.querySelector("#itemDescription").value = item.description || "";
    document.querySelector("#addItemToCurrentQuote").checked = false;
    els.itemDialog.showModal();
  }

  function openNewItem(addToQuote = false) {
    editingItemId = "";
    els.itemForm.reset();
    els.itemDialog.querySelector("h2").textContent = "Create item";
    document.querySelector("#addItemToCurrentQuote").checked = Boolean(addToQuote);
    els.itemDialog.showModal();
  }

  async function saveItem(event) {
    event.preventDefault();
    const localItem = itemFromForm(editingItemId);
    let savedItem = localItem;

    if (connected() && typeof sbRequest === "function") {
      const body = rowFromItem(localItem);
      if (editingItemId && isUuid(editingItemId)) {
        const [row] = await sbRequest(`items?id=eq.${editingItemId}`, { method: "PATCH", body });
        savedItem = itemFromRow(row);
      } else {
        const [row] = await sbRequest("items", { method: "POST", body });
        savedItem = itemFromRow(row);
      }
    } else {
      showLocalOnlyMessage();
    }

    state.catalog = editingItemId
      ? (state.catalog || []).map((item) => item.id === editingItemId ? savedItem : item)
      : [...(state.catalog || []), savedItem];
    if (document.querySelector("#addItemToCurrentQuote").checked) selectedQuoteItems.push({ ...savedItem, quantity: savedItem.defaultQuantity || 1 });
    editingItemId = "";
    saveState();
    els.itemForm.reset();
    els.itemDialog.close();
    render();
  }

  async function deleteItem(id) {
    const item = (state.catalog || []).find((entry) => entry.id === id);
    if (!item) return;
    if (!confirm(`Delete ${item.name}?`)) return;
    if (connected() && typeof sbRequest === "function" && isUuid(id)) {
      await sbRequest(`quote_items?item_id=eq.${id}`, { method: "PATCH", body: { item_id: null } });
      await sbRequest(`items?id=eq.${id}`, { method: "DELETE" });
    } else if (!connected()) {
      showLocalOnlyMessage();
    }
    state.catalog = (state.catalog || []).filter((entry) => entry.id !== id);
    selectedQuoteItems = selectedQuoteItems.filter((entry) => entry.id !== id);
    saveState();
    render();
  }

  function installItemFix() {
    if (!els?.catalogList || !els?.itemForm) return;
    if (typeof renderItems === "function") renderItems = renderItemRows;
    if (typeof openItemDialog === "function") openItemDialog = openNewItem;

    const cleanForm = els.itemForm.cloneNode(true);
    els.itemForm.replaceWith(cleanForm);
    els.itemForm = cleanForm;
    els.itemForm.addEventListener("submit", (event) => saveItem(event).catch((error) => alert(`Could not save item: ${error.message || "Please check Supabase and try again."}`)));

    const cleanList = els.catalogList.cloneNode(true);
    els.catalogList.replaceWith(cleanList);
    els.catalogList = cleanList;
    els.catalogList.addEventListener("click", (event) => {
      const editButton = event.target.closest("[data-edit-item]");
      const deleteButton = event.target.closest("[data-delete-item]");
      if (editButton) openItemEditor(editButton.dataset.editItem);
      if (deleteButton) deleteItem(deleteButton.dataset.deleteItem).catch((error) => alert(`Could not delete item: ${error.message || "Please check Supabase and try again."}`));
    });

    renderItems();
  }

  installItemFix();
})();
} catch (e) { console.warn("patch failed: item-fix.js", e); }
/* ---- items-seed-fix.js ---- */
try {
(() => {
  const seedFlag = "weset.supabase.itemsSeedFixed";

  function starterItems() {
    if (typeof catalog === "undefined" || !Array.isArray(catalog)) return [];
    return catalog.map((item) => ({
      name: item.name,
      category: item.category,
      unit_cost: Number(item.unitCost || 0),
      unit: item.unit || "each",
      default_quantity: Number(item.defaultQuantity || 1),
      supplier: item.supplier || "",
      product_code: item.code || item.id,
      lead_time: item.leadTime || "",
      description: item.description || ""
    }));
  }

  function itemFromRow(row) {
    if (typeof sbItemFromRow === "function") return sbItemFromRow(row);
    return {
      id: row.id,
      name: row.name || "",
      category: row.category || "Custom",
      unitCost: Number(row.unit_cost || 0),
      unit: row.unit || "each",
      defaultQuantity: Number(row.default_quantity || 1),
      supplier: row.supplier || "",
      code: row.product_code || "",
      leadTime: row.lead_time || "",
      description: row.description || ""
    };
  }

  async function seedItemsIfMissing(showSuccess = false) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    const seedRows = starterItems();
    if (!seedRows.length) return;

    try {
      const existing = await sbRequest("items?select=*&order=created_at.asc");
      if (existing.length) {
        state.catalog = existing.map(itemFromRow);
        if (typeof saveState === "function") saveState();
        if (typeof renderItems === "function") renderItems();
        localStorage.setItem(seedFlag, "true");
        return;
      }

      const inserted = await sbRequest("items", { method: "POST", body: seedRows });
      state.catalog = inserted.map(itemFromRow);
      if (typeof saveState === "function") saveState();
      if (typeof render === "function") render();
      localStorage.setItem(seedFlag, "true");
      if (showSuccess) alert("Items have been added to Supabase.");
    } catch (error) {
      alert(`Items are not saving to Supabase yet: ${error.message || "check your items table and RLS policies."}`);
    }
  }

  const oldSbLoadAll = typeof sbLoadAll === "function" ? sbLoadAll : null;
  if (oldSbLoadAll) {
    sbLoadAll = async function sbLoadAllWithItemSeed() {
      await oldSbLoadAll();
      await seedItemsIfMissing(false);
    };
  }

  window.wesetSeedItemsToSupabase = () => seedItemsIfMissing(true);
  setTimeout(() => seedItemsIfMissing(false), 1200);
})();

} catch (e) { console.warn("patch failed: items-seed-fix.js", e); }
/* ---- client-fix.js ---- */
try {
(() => {
  let editingClientId = "";

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function clientTitle(text) {
    const heading = els.clientDialog?.querySelector("h2");
    if (heading) heading.textContent = text;
  }

  function clientSubmitText(text) {
    const button = els.clientForm?.querySelector('button[type="submit"]');
    if (button) button.textContent = text;
  }

  function setClientMessage(message, type = "is-warn", focusField = null) {
    const status = document.querySelector("#clientAddressStatus");
    if (status) {
      status.textContent = message;
      status.className = `address-status ${type}`.trim();
    }
    if (focusField?.focus) focusField.focus();
  }

  function formatClientPostcode(value) {
    if (typeof formatPostcode === "function") return formatPostcode(value);
    const compact = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return compact.length <= 3 ? compact : `${compact.slice(0, -3)} ${compact.slice(-3)}`;
  }

  function validClientPostcode(value) {
    if (typeof isUkPostcode === "function") return isUkPostcode(value);
    return /^[A-Z]{1,2}\d[A-Z\d]?\s\d[A-Z]{2}$/i.test(formatClientPostcode(value));
  }

  function currentClientAddress() {
    const fields = clientAddressFields();
    if (typeof updateAddressPreview === "function") updateAddressPreview(fields);
    fields.postcode.value = formatClientPostcode(fields.postcode.value);
    return {
      address_line1: fields.line1.value.trim(),
      address_line2: fields.line2.value.trim(),
      city: fields.city.value.trim(),
      postcode: fields.postcode.value.trim()
    };
  }

  function validateClientForm() {
    const fields = clientAddressFields();
    const address = currentClientAddress();
    if (!document.querySelector("#clientCompany")?.value.trim()) {
      alert("Enter the company name before saving the client.");
      document.querySelector("#clientCompany")?.focus();
      return false;
    }
    if (!document.querySelector("#clientContact")?.value.trim()) {
      alert("Enter the contact name before saving the client.");
      document.querySelector("#clientContact")?.focus();
      return false;
    }
    if (!validClientPostcode(address.postcode)) {
      setClientMessage("Enter a valid company postcode, for example N16 6JA.", "is-warn", fields.postcode);
      return false;
    }
    if (!address.address_line1) {
      setClientMessage("Enter company address line 1 before saving the client.", "is-warn", fields.line1);
      return false;
    }
    if (!address.city) {
      setClientMessage("Enter the company town or city before saving the client.", "is-warn", fields.city);
      return false;
    }
    setClientMessage("Client address looks ready to save.", "is-ok");
    return true;
  }

  function clientFromRow(row) {
    if (typeof sbClientFromRow === "function") return sbClientFromRow(row);
    return {
      id: row.id,
      company: row.company_name || "",
      contact: row.contact_name || "",
      email: row.email || "",
      phone: row.phone || "",
      site: [row.address_line1, row.address_line2, row.city, row.postcode].filter(Boolean).join(", "),
      notes: row.notes || ""
    };
  }

  function splitAddress(text) {
    const value = String(text || "");
    const postcodeMatch = value.match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i);
    const postcode = postcodeMatch ? formatClientPostcode(postcodeMatch[0]) : "";
    const withoutPostcode = postcodeMatch ? value.replace(postcodeMatch[0], "") : value;
    const parts = withoutPostcode.split(",").map((part) => part.trim()).filter(Boolean);
    return {
      line1: parts[0] || "",
      line2: parts.length > 2 ? parts.slice(1, -1).join(", ") : "",
      city: parts.length > 1 ? parts[parts.length - 1] : "",
      postcode
    };
  }

  function openNewClient() {
    editingClientId = "";
    els.clientForm?.reset();
    clientTitle("Add client");
    clientSubmitText("Save client");
    if (typeof updateAddressPreview === "function") updateAddressPreview(clientAddressFields());
    els.clientDialog?.showModal();
  }

  function openClientEditor(id) {
    const client = (state.clients || []).find((entry) => entry.id === id);
    if (!client) return;
    editingClientId = id;
    els.clientForm?.reset();
    clientTitle("Edit client");
    clientSubmitText("Update client");
    document.querySelector("#clientCompany").value = client.company || "";
    document.querySelector("#clientContact").value = client.contact || "";
    document.querySelector("#clientEmail").value = client.email || "";
    document.querySelector("#clientPhone").value = client.phone || "";
    document.querySelector("#clientNotes").value = client.notes || "";
    const address = splitAddress(client.site);
    document.querySelector("#clientAddressLine1").value = address.line1;
    document.querySelector("#clientAddressLine2").value = address.line2;
    document.querySelector("#clientAddressCity").value = address.city;
    document.querySelector("#clientAddressPostcode").value = address.postcode;
    if (typeof updateAddressPreview === "function") updateAddressPreview(clientAddressFields());
    els.clientDialog?.showModal();
  }

  async function saveClient(event) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    if (typeof sbIsConnected === "function" && !sbIsConnected()) {
      alert("Please log in first. Clients can be changed only when the app is connected to Supabase.");
      return;
    }
    if (!validateClientForm()) return;
    const address = currentClientAddress();
    const body = {
      company_name: document.querySelector("#clientCompany").value.trim(),
      contact_name: document.querySelector("#clientContact").value.trim(),
      email: document.querySelector("#clientEmail").value.trim(),
      phone: document.querySelector("#clientPhone").value.trim(),
      ...address,
      notes: document.querySelector("#clientNotes").value.trim()
    };
    const [saved] = editingClientId
      ? await sbRequest(`clients?id=eq.${editingClientId}`, { method: "PATCH", body })
      : await sbRequest("clients", { method: "POST", body });
    const client = clientFromRow(saved);
    state.clients = editingClientId
      ? (state.clients || []).map((entry) => entry.id === client.id ? client : entry)
      : [...(state.clients || []), client];
    editingClientId = "";
    if (typeof saveState === "function") saveState();
    els.clientForm?.reset();
    if (typeof updateAddressPreview === "function") updateAddressPreview(clientAddressFields());
    els.clientDialog?.close();
    if (typeof render === "function") render();
  }

  async function deleteClient(id) {
    const client = (state.clients || []).find((entry) => entry.id === id);
    if (!client) return;
    const linkedQuotes = (state.quotes || []).filter((quote) => quote.clientId === id);
    if (linkedQuotes.length) {
      alert(`This client has ${linkedQuotes.length} quote record(s). Keep the client, or delete those quotes first so the saved quotes do not break.`);
      return;
    }
    if (!confirm(`Delete ${client.company || "this client"}?`)) return;
    if (typeof sbIsConnected === "function" && sbIsConnected() && isUuid(id)) {
      await sbRequest(`clients?id=eq.${id}`, { method: "DELETE" });
    }
    state.clients = (state.clients || []).filter((entry) => entry.id !== id);
    if (typeof saveState === "function") saveState();
    if (typeof render === "function") render();
  }

  function renderClientRows() {
    const clients = typeof filteredClients === "function" ? filteredClients() : (state.clients || []);
    els.clientsTable.innerHTML = clients.map((client) => {
      const openWork = (state.quotes || []).filter((quote) => quote.clientId === client.id && quote.installStatus !== "Complete").length;
      return `<tr>
        <td><strong>${escapeHtml(client.company)}</strong><p class="meta">${escapeHtml(client.notes || "No notes")}</p></td>
        <td>${escapeHtml(client.contact)}<p class="meta">${escapeHtml(client.email)}</p></td>
        <td>${escapeHtml(client.site)}</td>
        <td>${escapeHtml(client.phone)}</td>
        <td>${openWork}</td>
        <td>
          <div class="card-actions">
            <button class="secondary" data-new-quote="${escapeHtml(client.id)}" type="button">Quote</button>
            <button class="ghost" data-edit-client="${escapeHtml(client.id)}" type="button">Edit</button>
            <button class="ghost danger" data-delete-client="${escapeHtml(client.id)}" type="button">Delete</button>
          </div>
        </td>
      </tr>`;
    }).join("") || `<tr><td colspan="6"><div class="empty">No clients in Supabase yet.</div></td></tr>`;
  }

  document.addEventListener("submit", (event) => {
    if (event.target?.matches?.("#clientForm")) saveClient(event).catch((error) => alert(`Could not save client: ${error.message || "Please try again."}`));
  }, true);

  document.addEventListener("click", (event) => {
    const addButton = event.target.closest?.("#newClientBtn, #addClientInlineBtn");
    const editButton = event.target.closest?.("[data-edit-client]");
    const deleteButton = event.target.closest?.("[data-delete-client]");
    const quoteButton = event.target.closest?.("[data-new-quote]");

    if (addButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      openNewClient();
    }
    if (editButton) {
      event.preventDefault();
      event.stopPropagation();
      openClientEditor(editButton.dataset.editClient);
    }
    if (deleteButton) {
      event.preventDefault();
      event.stopPropagation();
      deleteClient(deleteButton.dataset.deleteClient).catch((error) => alert(`Could not delete client: ${error.message || "Please try again."}`));
    }
    if (quoteButton) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof switchView === "function") switchView("quotes");
      if (els.quoteClient) els.quoteClient.value = quoteButton.dataset.newQuote;
      if (typeof fillAddressFromText === "function" && typeof getClient === "function") fillAddressFromText(getClient(quoteButton.dataset.newQuote).site);
    }
  }, true);

  if (typeof renderClients === "function") renderClients = renderClientRows;
  if (typeof openClientDialog === "function") openClientDialog = openNewClient;
  if (typeof render === "function") render();
})();

} catch (e) { console.warn("patch failed: client-fix.js", e); }
/* ---- clear-fix.js ---- */
try {
(() => {
  function field(selector) {
    return document.querySelector(selector);
  }

  function clearValue(selector) {
    const input = field(selector);
    if (input) input.value = "";
  }

  function setStatus(message, type = "is-ok") {
    const status = field("#addressStatus");
    if (status) {
      status.textContent = message;
      status.className = `address-status ${type}`.trim();
    }
  }

  function clearSelectedClient() {
    const select = field("#quoteClient");
    if (!select) return;
    select.selectedIndex = -1;
    select.value = "";
  }

  function clearQuoteFormHard() {
    const form = field("#quoteForm");
    if (form) form.reset();

    clearSelectedClient();
    [
      "#roomCount",
      "#workstations",
      "#requiredDate",
      "#addressLine1",
      "#addressLine2",
      "#addressCity",
      "#addressPostcode",
      "#premises",
      "#quoteNotes"
    ].forEach(clearValue);

    if (typeof selectedQuoteItems !== "undefined") selectedQuoteItems = [];

    const preview = field("#addressPreview");
    if (preview) preview.textContent = "No setup address entered yet.";
    setStatus("Quote form cleared. Choose a client, enter the setup address, and add items again.");

    if (typeof renderSelectedItems === "function") renderSelectedItems();
    const total = field("#quoteTotalPreview");
    if (total) total.textContent = "Total £0";
  }

  function handleClearClick(event) {
    const button = event.target.closest?.("#resetQuoteFormBtn");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    clearQuoteFormHard();
    setTimeout(clearQuoteFormHard, 0);
    setTimeout(clearQuoteFormHard, 60);
  }

  document.addEventListener("click", handleClearClick, true);

  if (typeof resetQuoteForm === "function") {
    resetQuoteForm = clearQuoteFormHard;
  }

  window.wesetClearQuoteForm = clearQuoteFormHard;
})();

} catch (e) { console.warn("patch failed: clear-fix.js", e); }
/* ---- company-settings-fix.js ---- */
try {
(() => {
  const storageKey = "weset.company.details";
  const defaults = {
    name: "Easy office set up ltd",
    address1: "130 clapton common",
    address2: "London, London E5 9AG",
    vat: "VAT Registration No. 497601164",
    email: "accounts@weset.co.uk",
    phone: "+447380907868",
    terms: "Net 15",
    logoUrl: "assets/weset-logo-live.jpg"
  };

  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readLocal() {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(storageKey) || "{}") }; }
    catch { return { ...defaults }; }
  }

  function saveLocal(details) {
    const clean = { ...defaults, ...details };
    localStorage.setItem(storageKey, JSON.stringify(clean));
    window.wesetCompanyDetails = clean;
    return clean;
  }

  async function saveSupabase(details) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return { saved: false, reason: "Supabase is not connected" };
    try {
      const rows = await sbRequest("app_settings?key=eq.company_profile&select=id,key,value");
      const body = { key: "company_profile", value: details };
      if (rows?.length) await sbRequest("app_settings?key=eq.company_profile", { method: "PATCH", body });
      else await sbRequest("app_settings", { method: "POST", body });
      return { saved: true };
    } catch (error) {
      return { saved: false, reason: error.message || "Create the app_settings table in Supabase to sync these details" };
    }
  }

  async function loadSupabase() {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    try {
      const rows = await sbRequest("app_settings?key=eq.company_profile&select=value");
      if (rows?.[0]?.value) saveLocal(rows[0].value);
    } catch {
      // Local settings still work if the Supabase settings table is not ready.
    }
  }

  function details() {
    return { ...defaults, ...(window.wesetCompanyDetails || readLocal()) };
  }

  function ensurePanel() {
    document.querySelector("#companySettingsPanel")?.remove();
  }

  async function saveFromForm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const status = document.querySelector("#companySettingsStatus");
    const next = saveLocal({
      name: form.querySelector("#companyName").value.trim(),
      email: form.querySelector("#companyEmail").value.trim(),
      phone: form.querySelector("#companyPhone").value.trim(),
      terms: form.querySelector("#companyTerms").value.trim(),
      address1: form.querySelector("#companyAddress1").value.trim(),
      address2: form.querySelector("#companyAddress2").value.trim(),
      vat: form.querySelector("#companyVat").value.trim(),
      logoUrl: form.querySelector("#companyLogoUrl").value.trim() || defaults.logoUrl
    });
    if (status) status.textContent = "Saved in app";
    const supabase = await saveSupabase(next);
    if (status) {
      status.textContent = supabase.saved ? "Saved to Supabase" : "Saved in app";
      status.className = `badge ${supabase.saved ? "Complete" : "Scheduled"}`;
    }
    alert(supabase.saved ? "Company details saved and synced to Supabase." : `Company details saved in the app. ${supabase.reason}`);
  }

  function install() {
    window.wesetCompanyDetails = readLocal();
    window.wesetGetCompanyDetails = details;
    ensurePanel();
    loadSupabase().then(() => ensurePanel());
    const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
    if (oldRenderAccounting) renderAccounting = function renderAccountingWithCompanySettings() { oldRenderAccounting(); ensurePanel(); };
  }

  install();
})();

} catch (e) { console.warn("patch failed: company-settings-fix.js", e); }
/* ---- quote-edit-fix.js ---- */
try {
(() => {
  let editingQuoteId = "";

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(value || 0);
  }

  function dateText(value) {
    if (typeof formatDate === "function") return formatDate(value);
    if (typeof date === "function") return date(value);
    return value || "No date";
  }

  function classText(value) {
    if (typeof className === "function") return className(value);
    if (typeof cls === "function") return cls(value);
    return String(value || "").replaceAll(" ", "-");
  }

  function clientTitle(client) {
    return String(client?.company || client?.contact || client?.email || "Client").trim() || "Client";
  }

  function formatPostcodeSafe(value) {
    if (typeof formatPostcode === "function") return formatPostcode(value);
    const compact = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return compact.length <= 3 ? compact : `${compact.slice(0, -3)} ${compact.slice(-3)}`;
  }

  function validPostcodeSafe(value) {
    if (typeof isUkPostcode === "function") return isUkPostcode(value);
    return /^[A-Z]{1,2}\d[A-Z\d]?\s\d[A-Z]{2}$/i.test(formatPostcodeSafe(value));
  }

  function splitAddress(text) {
    const value = String(text || "");
    const postcodeMatch = value.match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i);
    const postcode = postcodeMatch ? formatPostcodeSafe(postcodeMatch[0]) : "";
    const withoutPostcode = postcodeMatch ? value.replace(postcodeMatch[0], "") : value;
    const parts = withoutPostcode.split(",").map((part) => part.trim()).filter(Boolean);
    return {
      line1: parts[0] || "",
      line2: parts.length > 2 ? parts.slice(1, -1).join(", ") : "",
      city: parts.length > 1 ? parts[parts.length - 1] : "",
      postcode
    };
  }

  function setQuoteMessage(message, type = "is-warn", focusField = null) {
    const status = document.querySelector("#addressStatus");
    if (status) {
      status.textContent = message;
      status.className = `address-status ${type}`.trim();
    }
    if (focusField?.focus) focusField.focus();
  }

  function quoteAddress() {
    const fields = setupAddressFields();
    if (typeof updateAddressPreview === "function") updateAddressPreview(fields);
    fields.postcode.value = formatPostcodeSafe(fields.postcode.value);
    return {
      setup_address_line1: fields.line1.value.trim(),
      setup_address_line2: fields.line2.value.trim(),
      setup_city: fields.city.value.trim(),
      setup_postcode: fields.postcode.value.trim()
    };
  }

  function validateQuoteEdit() {
    const fields = setupAddressFields();
    const address = quoteAddress();
    if (!els.quoteClient?.value) {
      setQuoteMessage("Choose a client before saving the quote.", "is-warn", els.quoteClient);
      return false;
    }
    if (!isUuid(els.quoteClient.value)) {
      setQuoteMessage("Choose a real Supabase client before saving the quote.", "is-warn", els.quoteClient);
      return false;
    }
    if (!selectedQuoteItems?.length) {
      setQuoteMessage("Add at least one item before saving the quote.", "is-warn");
      return false;
    }
    if (!address.setup_address_line1) {
      setQuoteMessage("Add the setup building number and street before saving the quote.", "is-warn", fields.line1);
      return false;
    }
    if (!address.setup_city) {
      setQuoteMessage("Add the setup town or city before saving the quote.", "is-warn", fields.city);
      return false;
    }
    if (!validPostcodeSafe(address.setup_postcode)) {
      setQuoteMessage("Add a valid UK setup postcode before saving, for example N16 6JA.", "is-warn", fields.postcode);
      return false;
    }
    return true;
  }

  function setSaveButtonText(text) {
    const button = els.quoteForm?.querySelector('button[type="submit"]');
    if (button) button.textContent = text;
  }

  function resetEditingState() {
    editingQuoteId = "";
    setSaveButtonText("Save quote request");
  }

  function openQuoteEditor(id) {
    const quote = (state.quotes || []).find((entry) => entry.id === id);
    if (!quote) return;
    editingQuoteId = id;
    if (typeof switchView === "function") switchView("quotes");

    if (els.quoteClient) els.quoteClient.value = quote.clientId || "";
    const rooms = document.querySelector("#roomCount");
    const workstations = document.querySelector("#workstations");
    const requiredDate = document.querySelector("#requiredDate");
    const notes = document.querySelector("#quoteNotes");
    if (rooms) rooms.value = quote.rooms || 1;
    if (workstations) workstations.value = quote.workstations || 1;
    if (requiredDate) requiredDate.value = quote.requiredDate || "";
    if (notes) notes.value = quote.notes || "";

    const address = splitAddress(quote.premises);
    document.querySelector("#addressLine1").value = address.line1;
    document.querySelector("#addressLine2").value = address.line2;
    document.querySelector("#addressCity").value = address.city;
    document.querySelector("#addressPostcode").value = address.postcode;
    if (typeof updateAddressPreview === "function") updateAddressPreview(setupAddressFields());

    selectedQuoteItems = (quote.items || []).map((item) => ({ ...item }));
    if (typeof renderSelectedItems === "function") renderSelectedItems();
    setSaveButtonText("Update quote request");
    setQuoteMessage(`Editing ${quoteRef(quote)}. Save to update this quote.`, "is-ok");
    els.quoteForm?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function saveEditedQuote(event) {
    if (!editingQuoteId) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();

    if (typeof sbIsConnected === "function" && !sbIsConnected()) {
      alert("Please log in first. Quotes can be changed only when the app is connected to Supabase.");
      return;
    }
    if (!validateQuoteEdit()) return;

    const existing = (state.quotes || []).find((entry) => entry.id === editingQuoteId);
    if (!existing) return;
    const address = quoteAddress();
    const costs = quoteCosts({ items: selectedQuoteItems });
    const body = {
      client_id: els.quoteClient.value,
      room_count: Number(document.querySelector("#roomCount").value || 1),
      workstations: Number(document.querySelector("#workstations").value || 1),
      required_date: document.querySelector("#requiredDate").value || null,
      setup_address_line1: address.setup_address_line1,
      setup_address_line2: address.setup_address_line2,
      setup_city: address.setup_city,
      setup_postcode: address.setup_postcode,
      notes: document.querySelector("#quoteNotes").value.trim(),
      supply_total: costs.supply,
      services_total: costs.services,
      total: costs.total
    };

    const [savedQuote] = await sbRequest(`quotes?id=eq.${editingQuoteId}`, { method: "PATCH", body });
    await sbRequest(`quote_items?quote_id=eq.${editingQuoteId}`, { method: "DELETE" });
    const itemRows = selectedQuoteItems.map((item) => ({
      quote_id: editingQuoteId,
      item_id: isUuid(item.id) ? item.id : null,
      item_name: item.name,
      quantity: Number(item.quantity || 1),
      unit_cost: Number(item.unitCost || 0),
      total: Number(item.quantity || 1) * Number(item.unitCost || 0)
    }));
    const savedItems = itemRows.length ? await sbRequest("quote_items", { method: "POST", body: itemRows }) : [];
    const updated = typeof sbQuoteFromRow === "function"
      ? sbQuoteFromRow(savedQuote, savedItems)
      : {
          ...existing,
          clientId: body.client_id,
          rooms: body.room_count,
          workstations: body.workstations,
          requiredDate: body.required_date || "",
          premises: [body.setup_address_line1, body.setup_address_line2, body.setup_city, body.setup_postcode].filter(Boolean).join(", "),
          notes: body.notes,
          items: selectedQuoteItems.map((item) => ({ ...item }))
        };
    updated.status = existing.status || updated.status;
    updated.installStatus = existing.installStatus || updated.installStatus;
    updated.installDate = existing.installDate || updated.installDate;
    state.quotes = (state.quotes || []).map((quote) => quote.id === editingQuoteId ? updated : quote);
    if (typeof saveState === "function") saveState();
    resetEditingState();
    if (typeof resetQuoteForm === "function") resetQuoteForm();
    if (typeof render === "function") render();
    setQuoteMessage("Quote updated and saved to Supabase.", "is-ok");
  }

  async function deleteQuote(id) {
    const quote = (state.quotes || []).find((entry) => entry.id === id);
    if (!quote) return;
    if (!confirm(`Delete ${quoteRef(quote)}? This will remove the quote and its quote items.`)) return;
    if (typeof sbIsConnected === "function" && sbIsConnected() && isUuid(id)) {
      await sbRequest(`quote_items?quote_id=eq.${id}`, { method: "DELETE" });
      await sbRequest(`quotes?id=eq.${id}`, { method: "DELETE" });
    }
    state.quotes = (state.quotes || []).filter((entry) => entry.id !== id);
    if (editingQuoteId === id) resetEditingState();
    if (typeof saveState === "function") saveState();
    if (typeof render === "function") render();
  }

  function quoteCard(quote) {
    const client = getClient(quote.clientId);
    const costs = quoteCosts(quote);
    const items = quoteItems(quote);
    return `<article class="quote-card"><div class="card-top"><div><h3>${escapeHtml(clientTitle(client))}</h3><p class="meta">Quote ${escapeHtml(quoteRef(quote))} | ${quote.workstations} workstations, ${quote.rooms} rooms<br>${escapeHtml(quote.premises)}</p></div><span class="badge ${classText(quote.status)}">${escapeHtml(quote.status)}</span></div><p class="meta">${items.slice(0, 4).map((item) => `${item.quantity}x ${escapeHtml(item.name)}`).join(", ")}</p><p class="meta">Required ${dateText(quote.requiredDate)} | Total ${moneyText(costs.total)}</p><div class="card-actions"><button class="secondary" data-edit-quote="${escapeHtml(quote.id)}" type="button">Edit</button><button class="ghost danger" data-delete-quote="${escapeHtml(quote.id)}" type="button">Delete</button><button class="secondary" data-send-quote="${escapeHtml(quote.id)}" type="button">Prepare email</button><button class="ghost" data-status="${escapeHtml(quote.id)}:Sent" type="button">Mark sent</button><button class="ghost" data-status="${escapeHtml(quote.id)}:Accepted" type="button">Accept</button><button class="ghost" data-status="${escapeHtml(quote.id)}:Declined" type="button">Decline</button></div></article>`;
  }

  document.addEventListener("submit", (event) => {
    if (event.target?.matches?.("#quoteForm") && editingQuoteId) {
      saveEditedQuote(event).catch((error) => alert(`Could not update quote: ${error.message || "Please try again."}`));
    }
  }, true);

  document.addEventListener("click", (event) => {
    const editButton = event.target.closest?.("[data-edit-quote]");
    const deleteButton = event.target.closest?.("[data-delete-quote]");
    const clearButton = event.target.closest?.("#resetQuoteFormBtn");
    if (editButton) {
      event.preventDefault();
      event.stopPropagation();
      openQuoteEditor(editButton.dataset.editQuote);
    }
    if (deleteButton) {
      event.preventDefault();
      event.stopPropagation();
      deleteQuote(deleteButton.dataset.deleteQuote).catch((error) => alert(`Could not delete quote: ${error.message || "Please try again."}`));
    }
    if (clearButton) resetEditingState();
  }, true);

  if (typeof renderQuoteCard === "function") renderQuoteCard = quoteCard;
  if (typeof renderQuotes === "function") renderQuotes();
  if (typeof renderDashboard === "function") renderDashboard();
})();

} catch (e) { console.warn("patch failed: quote-edit-fix.js", e); }
/* ---- quote-modal-fix.js ---- */
try {
(() => {
  let editingQuoteId = "";
  let formHome = null;
  let formNext = null;
  let placeholder = null;

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));

  function formatPostcodeSafe(value) {
    if (typeof formatPostcode === "function") return formatPostcode(value);
    const compact = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return compact.length <= 3 ? compact : `${compact.slice(0, -3)} ${compact.slice(-3)}`;
  }

  function validPostcodeSafe(value) {
    if (typeof isUkPostcode === "function") return isUkPostcode(value);
    return /^[A-Z]{1,2}\d[A-Z\d]?\s\d[A-Z]{2}$/i.test(formatPostcodeSafe(value));
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function splitAddress(text) {
    const value = String(text || "");
    const postcodeMatch = value.match(/[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i);
    const postcode = postcodeMatch ? formatPostcodeSafe(postcodeMatch[0]) : "";
    const withoutPostcode = postcodeMatch ? value.replace(postcodeMatch[0], "") : value;
    const parts = withoutPostcode.split(",").map((part) => part.trim()).filter(Boolean);
    return {
      line1: parts[0] || "",
      line2: parts.length > 2 ? parts.slice(1, -1).join(", ") : "",
      city: parts.length > 1 ? parts[parts.length - 1] : "",
      postcode
    };
  }

  function setMessage(message, type = "is-warn", focusField = null) {
    const status = document.querySelector("#addressStatus");
    if (status) {
      status.textContent = message;
      status.className = `address-status ${type}`.trim();
    }
    if (focusField?.focus) focusField.focus();
  }

  function setSaveButton(text) {
    const button = els.quoteForm?.querySelector('button[type="submit"]');
    if (button) button.textContent = text;
  }

  function ensureDialog() {
    let dialog = document.querySelector("#quoteAmendDialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "quoteAmendDialog";
    dialog.innerHTML = `<div class="dialog-card wide quote-amend-card">
      <div class="panel-head">
        <div>
          <h2 id="quoteAmendTitle">Amend quote</h2>
          <p class="meta">Change the quote here without using the create quote panel.</p>
        </div>
        <button class="icon-btn" id="closeQuoteAmendDialog" type="button" aria-label="Close">x</button>
      </div>
      <div id="quoteAmendFormSlot"></div>
    </div>`;
    document.body.appendChild(dialog);
    dialog.querySelector("#closeQuoteAmendDialog")?.addEventListener("click", () => closeEditor(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      closeEditor(true);
    });
    return dialog;
  }

  function moveFormToDialog() {
    const form = els.quoteForm;
    const dialog = ensureDialog();
    const slot = dialog.querySelector("#quoteAmendFormSlot");
    if (!form || !slot) return dialog;
    if (!formHome) {
      formHome = form.parentNode;
      formNext = form.nextSibling;
      placeholder = document.createComment("quote form returns here");
      formHome.insertBefore(placeholder, formNext);
    }
    slot.appendChild(form);
    return dialog;
  }

  function returnFormHome() {
    const form = els.quoteForm;
    if (!form || !formHome) return;
    formHome.insertBefore(form, placeholder || formNext);
    placeholder?.remove();
    formHome = null;
    formNext = null;
    placeholder = null;
  }

  function quoteAddress() {
    const fields = setupAddressFields();
    if (typeof updateAddressPreview === "function") updateAddressPreview(fields);
    fields.postcode.value = formatPostcodeSafe(fields.postcode.value);
    return {
      setup_address_line1: fields.line1.value.trim(),
      setup_address_line2: fields.line2.value.trim(),
      setup_city: fields.city.value.trim(),
      setup_postcode: fields.postcode.value.trim()
    };
  }

  function validate() {
    const fields = setupAddressFields();
    const address = quoteAddress();
    if (!els.quoteClient?.value || !isUuid(els.quoteClient.value)) {
      setMessage("Choose a real Supabase client before saving the quote.", "is-warn", els.quoteClient);
      return false;
    }
    if (!selectedQuoteItems?.length) {
      setMessage("Add at least one item before saving the quote.", "is-warn");
      return false;
    }
    if (!address.setup_address_line1) {
      setMessage("Add the setup building number and street before saving the quote.", "is-warn", fields.line1);
      return false;
    }
    if (!address.setup_city) {
      setMessage("Add the setup town or city before saving the quote.", "is-warn", fields.city);
      return false;
    }
    if (!validPostcodeSafe(address.setup_postcode)) {
      setMessage("Add a valid UK setup postcode before saving, for example N16 6JA.", "is-warn", fields.postcode);
      return false;
    }
    return true;
  }

  function fillForm(quote) {
    if (els.quoteClient) els.quoteClient.value = quote.clientId || "";
    const rooms = document.querySelector("#roomCount");
    const workstations = document.querySelector("#workstations");
    const requiredDate = document.querySelector("#requiredDate");
    const notes = document.querySelector("#quoteNotes");
    if (rooms) rooms.value = quote.rooms || 1;
    if (workstations) workstations.value = quote.workstations || 1;
    if (requiredDate) requiredDate.value = quote.requiredDate || "";
    if (notes) notes.value = quote.notes || "";

    const address = splitAddress(quote.premises);
    document.querySelector("#addressLine1").value = address.line1;
    document.querySelector("#addressLine2").value = address.line2;
    document.querySelector("#addressCity").value = address.city;
    document.querySelector("#addressPostcode").value = address.postcode;
    if (typeof updateAddressPreview === "function") updateAddressPreview(setupAddressFields());

    selectedQuoteItems = (quote.items || []).map((item) => ({ ...item }));
    if (typeof renderSelectedItems === "function") renderSelectedItems();
  }

  function openEditor(id) {
    const quote = (state.quotes || []).find((entry) => entry.id === id);
    if (!quote) return;
    editingQuoteId = id;
    if (typeof switchView === "function") switchView("quotes");
    const dialog = moveFormToDialog();
    const title = dialog.querySelector("#quoteAmendTitle");
    if (title) title.textContent = `Amend ${quoteRef(quote)}`;
    fillForm(quote);
    setSaveButton("Update quote request");
    setMessage(`Amending ${quoteRef(quote)}. Save to update this quote.`, "is-ok");
    dialog.showModal();
  }

  function closeEditor(resetForm = false) {
    const dialog = document.querySelector("#quoteAmendDialog");
    if (dialog?.open) dialog.close();
    editingQuoteId = "";
    setSaveButton("Save quote request");
    returnFormHome();
    if (resetForm && typeof resetQuoteForm === "function") resetQuoteForm();
  }

  async function saveEditor(event) {
    if (!editingQuoteId) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();

    if (typeof sbIsConnected === "function" && !sbIsConnected()) {
      alert("Please log in first. Quotes can be changed only when the app is connected to Supabase.");
      return;
    }
    if (!validate()) return;

    const existing = (state.quotes || []).find((entry) => entry.id === editingQuoteId);
    if (!existing) return;
    const address = quoteAddress();
    const costs = quoteCosts({ items: selectedQuoteItems });
    const body = {
      client_id: els.quoteClient.value,
      room_count: Number(document.querySelector("#roomCount").value || 1),
      workstations: Number(document.querySelector("#workstations").value || 1),
      required_date: document.querySelector("#requiredDate").value || null,
      setup_address_line1: address.setup_address_line1,
      setup_address_line2: address.setup_address_line2,
      setup_city: address.setup_city,
      setup_postcode: address.setup_postcode,
      notes: document.querySelector("#quoteNotes").value.trim(),
      supply_total: costs.supply,
      services_total: costs.services,
      total: costs.total
    };

    const [savedQuote] = await sbRequest(`quotes?id=eq.${editingQuoteId}`, { method: "PATCH", body });
    await sbRequest(`quote_items?quote_id=eq.${editingQuoteId}`, { method: "DELETE" });
    const rows = selectedQuoteItems.map((item) => ({
      quote_id: editingQuoteId,
      item_id: isUuid(item.id) ? item.id : null,
      item_name: item.name,
      quantity: Number(item.quantity || 1),
      unit_cost: Number(item.unitCost || 0),
      total: Number(item.quantity || 1) * Number(item.unitCost || 0)
    }));
    const savedItems = rows.length ? await sbRequest("quote_items", { method: "POST", body: rows }) : [];
    const updated = typeof sbQuoteFromRow === "function"
      ? sbQuoteFromRow(savedQuote, savedItems)
      : {
          ...existing,
          clientId: body.client_id,
          rooms: body.room_count,
          workstations: body.workstations,
          requiredDate: body.required_date || "",
          premises: [body.setup_address_line1, body.setup_address_line2, body.setup_city, body.setup_postcode].filter(Boolean).join(", "),
          notes: body.notes,
          items: selectedQuoteItems.map((item) => ({ ...item }))
        };
    updated.status = existing.status || updated.status;
    updated.installStatus = existing.installStatus || updated.installStatus;
    updated.installDate = existing.installDate || updated.installDate;
    state.quotes = (state.quotes || []).map((quote) => quote.id === editingQuoteId ? updated : quote);
    if (typeof saveState === "function") saveState();
    closeEditor(true);
    if (typeof render === "function") render();
    alert("Quote amended and saved.");
  }

  window.addEventListener("click", (event) => {
    const editButton = event.target.closest?.("[data-edit-quote]");
    const clearButton = event.target.closest?.("#resetQuoteFormBtn");
    if (editButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      openEditor(editButton.dataset.editQuote);
    }
    if (clearButton && editingQuoteId) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      closeEditor(true);
    }
  }, true);

  window.addEventListener("submit", (event) => {
    if (event.target?.matches?.("#quoteForm") && editingQuoteId) {
      saveEditor(event).catch((error) => alert(`Could not amend quote: ${error.message || "Please try again."}`));
    }
  }, true);
})();

} catch (e) { console.warn("patch failed: quote-modal-fix.js", e); }
/* ---- quote-columns-fix.js ---- */
try {
(() => {
  const statuses = ["Draft", "Sent", "Accepted", "Declined"];
  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const style = document.createElement("style");
  style.textContent = `
    .quote-status-board {
      display: grid;
      gap: 12px;
      grid-template-columns: repeat(4, minmax(230px, 1fr));
    }
    .quote-status-column {
      background: #f8fafb;
      border: 1px solid var(--line, #d9e0e1);
      border-radius: 8px;
      min-height: 170px;
      padding: 10px;
    }
    .quote-status-column.is-Sent {
      border-color: rgba(20, 92, 88, 0.32);
    }
    .quote-status-column.is-Accepted {
      border-color: rgba(57, 181, 74, 0.42);
    }
    .quote-status-head {
      align-items: center;
      display: flex;
      justify-content: space-between;
      margin-bottom: 10px;
    }
    .quote-status-head h3 {
      margin: 0;
    }
    .quote-status-count {
      background: #e8f3f1;
      border-radius: 999px;
      color: #145c58;
      font-size: 12px;
      font-weight: 800;
      padding: 4px 8px;
    }
    .quote-status-column .quote-card {
      margin-bottom: 10px;
    }
    .quote-status-column .quote-card:last-child {
      margin-bottom: 0;
    }
    .quote-status-column .empty {
      box-shadow: none;
      padding: 12px;
    }
    .status-move-button.is-current {
      background: #145c58 !important;
      color: #fff !important;
    }
    @media (max-width: 1100px) {
      .quote-status-board {
        grid-template-columns: repeat(2, minmax(230px, 1fr));
      }
    }
    @media (max-width: 620px) {
      .quote-status-board {
        grid-template-columns: 1fr;
      }
    }
  `;
  document.head.appendChild(style);

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(value || 0);
  }

  function dateText(value) {
    if (typeof formatDate === "function") return formatDate(value);
    if (typeof date === "function") return date(value);
    return value || "No date";
  }

  function classText(value) {
    if (typeof className === "function") return className(value);
    if (typeof cls === "function") return cls(value);
    return String(value || "").replaceAll(" ", "-");
  }

  function clientTitle(client) {
    return String(client?.company || client?.contact || client?.email || "Client").trim() || "Client";
  }

  function card(quote) {
    const client = typeof getClient === "function" ? getClient(quote.clientId) : {};
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    const items = typeof quoteItems === "function" ? quoteItems(quote) : (quote.items || []);
    const actionButtons = statuses
      .filter((status) => status !== "Draft")
      .map((status) => `<button class="ghost status-move-button ${quote.status === status ? "is-current" : ""}" data-status="${escapeHtml(quote.id)}:${status}" type="button">${quote.status === status ? status : `Mark ${status.toLowerCase()}`}</button>`)
      .join("");
    return `<article class="quote-card" data-quote-card="${escapeHtml(quote.id)}">
      <div class="card-top">
        <div>
          <h3>${escapeHtml(clientTitle(client))}</h3>
          <p class="meta">Quote ${escapeHtml(quoteRef(quote))} | ${quote.workstations} workstations, ${quote.rooms} rooms<br>${escapeHtml(quote.premises)}</p>
        </div>
        <span class="badge ${classText(quote.status)}">${escapeHtml(quote.status)}</span>
      </div>
      <p class="meta">${items.slice(0, 4).map((item) => `${item.quantity}x ${escapeHtml(item.name)}`).join(", ")}</p>
      <p class="meta">Required ${dateText(quote.requiredDate)} | Total ${moneyText(costs.total)}</p>
      <div class="card-actions">
        <button class="primary send-in-app-button" data-send-in-app="${escapeHtml(quote.id)}" type="button">Send from app</button>
        <button class="secondary" data-edit-quote="${escapeHtml(quote.id)}" type="button">Edit</button>
        <button class="ghost danger" data-delete-quote="${escapeHtml(quote.id)}" type="button">Delete</button>
        <button class="secondary" data-send-quote="${escapeHtml(quote.id)}" type="button">Prepare email</button>
        ${actionButtons}
      </div>
    </article>`;
  }

  function renderColumns() {
    const filter = els.quoteStatusFilter?.value || "all";
    const query = els.searchInput?.value?.trim().toLowerCase() || "";
    const visibleStatuses = filter === "all" ? statuses : statuses.filter((status) => status === filter);
    const quotes = (state.quotes || []).filter((quote) => {
      if (filter !== "all" && quote.status !== filter) return false;
      if (!query) return true;
      const client = typeof getClient === "function" ? getClient(quote.clientId) : {};
      return `${Object.values(quote).join(" ")} ${Object.values(client).join(" ")}`.toLowerCase().includes(query);
    });
    els.quoteList.innerHTML = `<div class="quote-status-board">
      ${visibleStatuses.map((status) => {
        const columnQuotes = quotes.filter((quote) => (quote.status || "Draft") === status);
        return `<section class="quote-status-column is-${escapeHtml(status)}">
          <div class="quote-status-head"><h3>${escapeHtml(status)}</h3><span class="quote-status-count">${columnQuotes.length}</span></div>
          ${columnQuotes.map(card).join("") || `<div class="empty">No ${escapeHtml(status.toLowerCase())} quotes.</div>`}
        </section>`;
      }).join("")}
    </div>`;
  }

  async function moveStatus(id, status) {
    const quote = (state.quotes || []).find((entry) => entry.id === id);
    if (!quote || quote.status === status) return;
    quote.status = status;
    if (typeof renderQuotes === "function" && renderQuotes !== renderColumns) renderQuotes();
    else renderColumns();
    try {
      if (typeof updateQuote === "function") await updateQuote(id, { status });
    } catch (error) {
      alert(`Could not update quote status: ${error.message || "Please try again."}`);
    } finally {
      if (typeof renderQuotes === "function" && renderQuotes !== renderColumns) renderQuotes();
      else renderColumns();
      if (typeof renderDashboard === "function") renderDashboard();
      if (typeof saveState === "function") saveState();
    }
  }

  document.addEventListener("click", (event) => {
    const statusButton = event.target.closest?.("[data-status]");
    if (!statusButton) return;
    const [id, status] = String(statusButton.dataset.status || "").split(":");
    if (!id || !status) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    moveStatus(id, status);
  }, true);

  if (typeof renderQuoteCard === "function") renderQuoteCard = card;
  if (typeof renderQuotes === "function") renderQuotes = renderColumns;
  renderColumns();
})();


} catch (e) { console.warn("patch failed: quote-columns-fix.js", e); }
/* ---- quote-vat-invoice-fix.js ---- */
try {
(() => {
  const vatStoreKey = "weset.quote.vat.settings";
  const defaultVatRate = 20;

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const style = document.createElement("style");
  style.textContent = `
    .vat-panel {
      background: #f8fafb;
      border: 1px solid var(--line, #d9e0e1);
      border-radius: 8px;
      display: grid;
      gap: 10px;
      grid-column: 1 / -1;
      padding: 12px;
    }
    .vat-panel .check-row {
      justify-content: flex-start;
    }
    .vat-grid {
      display: grid;
      gap: 10px;
      grid-template-columns: 160px minmax(0, 1fr);
    }
    .vat-summary {
      background: #fff;
      border: 1px solid var(--line, #d9e0e1);
      border-radius: 8px;
      display: grid;
      gap: 6px;
      padding: 10px;
    }
    .vat-line {
      align-items: center;
      display: flex;
      justify-content: space-between;
    }
    .vat-line.total {
      border-top: 1px solid var(--line, #d9e0e1);
      font-size: 18px;
      font-weight: 800;
      margin-top: 4px;
      padding-top: 8px;
    }
    .quote-card .quote-money-lines {
      background: #f8fafb;
      border: 1px solid var(--line, #d9e0e1);
      border-radius: 8px;
      display: grid;
      gap: 4px;
      margin: 10px 0;
      padding: 8px;
    }
    .quote-card .quote-money-lines div {
      display: flex;
      justify-content: space-between;
    }
    .quote-status-actions,
    .quote-record-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 10px;
    }
    .quote-status-actions {
      border-top: 1px solid var(--line, #d9e0e1);
      padding-top: 10px;
    }
    .quote-record-actions {
      background: #f8fafb;
      border-radius: 8px;
      padding: 8px;
    }
    .status-move-button.is-current,
    .badge.is-current-status {
      background: #145c58 !important;
      color: #fff !important;
    }
    .invoice-preview {
      background: #fff;
      color: #1d2528;
      font-family: Arial, Helvetica, sans-serif;
      line-height: 1.45;
      padding: 24px;
    }
    .invoice-preview .invoice-head {
      align-items: center;
      background: #145c58;
      color: #fff;
      display: flex;
      justify-content: space-between;
      margin: -24px -24px 24px;
      padding: 20px 24px;
    }
    .invoice-preview .invoice-head img {
      background: #fff;
      border-radius: 6px;
      max-width: 210px;
      padding: 4px;
      width: 42%;
    }
    .invoice-preview table {
      border-collapse: collapse;
      margin-top: 18px;
      width: 100%;
    }
    .invoice-preview th,
    .invoice-preview td {
      border-bottom: 1px solid #d9e0e1;
      padding: 8px;
      text-align: left;
    }
    .invoice-preview th {
      background: #e8f3f1;
    }
    .invoice-preview .invoice-totals {
      display: grid;
      gap: 6px;
      justify-content: end;
      margin-top: 16px;
    }
    .invoice-preview .invoice-totals div {
      display: grid;
      gap: 18px;
      grid-template-columns: 150px 130px;
    }
    @media (max-width: 620px) {
      .vat-grid,
      .invoice-preview .invoice-totals div {
        grid-template-columns: 1fr;
      }
      .quote-status-actions,
      .quote-record-actions {
        flex-direction: column;
      }
      .quote-status-actions > *,
      .quote-record-actions > * {
        width: 100%;
      }
    }
  `;
  document.head.appendChild(style);

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function dateText(value) {
    if (typeof formatDate === "function") return formatDate(value);
    if (typeof date === "function") return date(value);
    return value || "No date";
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function classText(value) {
    if (typeof className === "function") return className(value);
    if (typeof cls === "function") return cls(value);
    return String(value || "").replaceAll(" ", "-");
  }

  function clientTitle(client) {
    return String(client?.company || client?.contact || client?.email || "Client").trim() || "Client";
  }

  function vatSettings() {
    try {
      return JSON.parse(localStorage.getItem(vatStoreKey) || "{}");
    } catch {
      return {};
    }
  }

  function saveVatSettings(settings) {
    localStorage.setItem(vatStoreKey, JSON.stringify(settings));
  }

  function currentFormVat() {
    return {
      enabled: Boolean(document.querySelector("#quoteVatEnabled")?.checked),
      rate: Math.max(0, Number(document.querySelector("#quoteVatRate")?.value || defaultVatRate))
    };
  }

  function setFormVat(settings) {
    const enabled = document.querySelector("#quoteVatEnabled");
    const rate = document.querySelector("#quoteVatRate");
    if (enabled) enabled.checked = settings?.enabled !== false;
    if (rate) rate.value = Number(settings?.rate ?? defaultVatRate);
  }

  function quoteVat(quote) {
    const settings = vatSettings()[quote?.id] || {};
    const enabled = settings.enabled !== undefined ? settings.enabled : true;
    const rate = Number(settings.rate ?? defaultVatRate);
    return { enabled, rate };
  }

  function calcTotals(quote, overrideVat = null) {
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { supply: 0, services: 0, total: 0 };
    const vat = overrideVat || quoteVat(quote);
    const subtotal = Number(costs.total || 0);
    const vatAmount = vat.enabled ? subtotal * Number(vat.rate || 0) / 100 : 0;
    return { supply: costs.supply || 0, services: costs.services || 0, subtotal, vatRate: Number(vat.rate || 0), vatEnabled: vat.enabled, vatAmount, total: subtotal + vatAmount };
  }

  function ensureVatControls() {
    if (document.querySelector("#quoteVatPanel") || !els.quoteForm) return;
    const notes = document.querySelector("#quoteNotes")?.closest("label");
    const panel = document.createElement("section");
    panel.className = "vat-panel";
    panel.id = "quoteVatPanel";
    panel.innerHTML = `<div class="panel-head compact"><div><h3>VAT</h3><p class="meta">Choose if this quote should include VAT.</p></div></div>
      <div class="vat-grid">
        <label class="check-row"><input id="quoteVatEnabled" type="checkbox" checked> Add VAT</label>
        <label>VAT rate %<input id="quoteVatRate" min="0" step="0.1" type="number" value="20"></label>
      </div>
      <div class="vat-summary" id="quoteVatSummary"></div>`;
    if (notes) notes.insertAdjacentElement("beforebegin", panel);
    else els.quoteForm.appendChild(panel);
    panel.addEventListener("input", updateVatSummary, true);
    panel.addEventListener("change", updateVatSummary, true);
  }

  function updateVatSummary() {
    const quote = { items: selectedQuoteItems || [] };
    const totals = calcTotals(quote, currentFormVat());
    const summary = document.querySelector("#quoteVatSummary");
    if (summary) {
      summary.innerHTML = `<div class="vat-line"><span>Subtotal</span><strong>${moneyText(totals.subtotal)}</strong></div>
        <div class="vat-line"><span>VAT ${totals.vatEnabled ? `${totals.vatRate}%` : "not added"}</span><strong>${moneyText(totals.vatAmount)}</strong></div>
        <div class="vat-line total"><span>Total</span><strong>${moneyText(totals.total)}</strong></div>`;
    }
    const preview = document.querySelector("#quoteTotalPreview");
    if (preview) preview.textContent = `Total ${moneyText(totals.total)}`;
  }

  const oldRenderSelectedItems = typeof renderSelectedItems === "function" ? renderSelectedItems : null;
  if (oldRenderSelectedItems) {
    renderSelectedItems = function renderSelectedItemsWithVat() {
      oldRenderSelectedItems();
      ensureVatControls();
      updateVatSummary();
    };
  }

  function applyVatToLatestQuote() {
    if (!state.quotes?.length) return;
    const quote = state.quotes[0];
    const all = vatSettings();
    all[quote.id] = currentFormVat();
    saveVatSettings(all);
  }

  document.addEventListener("submit", (event) => {
    if (!event.target?.matches?.("#quoteForm")) return;
    setTimeout(applyVatToLatestQuote, 900);
  }, false);

  function quoteCard(quote) {
    const client = typeof getClient === "function" ? getClient(quote.clientId) : {};
    const totals = calcTotals(quote);
    const items = typeof quoteItems === "function" ? quoteItems(quote) : (quote.items || []);
    const statusButtons = ["Accepted", "Declined"].map((status) => `<button class="ghost status-move-button ${quote.status === status ? "is-current" : ""}" data-status="${escapeHtml(quote.id)}:${status}" type="button">${quote.status === status ? status : status === "Accepted" ? "Mark accepted" : "Decline"}</button>`).join("");
    return `<article class="quote-card" data-quote-card="${escapeHtml(quote.id)}">
      <div class="card-top">
        <div><h3>${escapeHtml(clientTitle(client))}</h3><p class="meta">Quote ${escapeHtml(quoteRef(quote))} | ${quote.workstations} workstations, ${quote.rooms} rooms<br>${escapeHtml(quote.premises)}</p></div>
        <span class="badge ${classText(quote.status)} is-current-status">${escapeHtml(quote.status || "Draft")}</span>
      </div>
      <p class="meta">${items.slice(0, 4).map((item) => `${item.quantity}x ${escapeHtml(item.name)}`).join(", ")}</p>
      <div class="quote-money-lines">
        <div><span>Subtotal</span><strong>${moneyText(totals.subtotal)}</strong></div>
        <div><span>VAT ${totals.vatEnabled ? `${totals.vatRate}%` : "not added"}</span><strong>${moneyText(totals.vatAmount)}</strong></div>
        <div><span>Total</span><strong>${moneyText(totals.total)}</strong></div>
      </div>
      <p class="meta">Required ${dateText(quote.requiredDate)}</p>
      <div class="quote-record-actions">
        <button class="primary send-in-app-button" data-stage-send-quote="${escapeHtml(quote.id)}" type="button">Send quote</button>
        <button class="secondary" data-stage-invoice-quote="${escapeHtml(quote.id)}" type="button">Create invoice</button>
        <button class="secondary" data-edit-quote="${escapeHtml(quote.id)}" type="button">Edit quote</button>
        <button class="ghost danger" data-delete-quote="${escapeHtml(quote.id)}" type="button">Delete</button>
      </div>
      <div class="quote-status-actions">${statusButtons}</div>
    </article>`;
  }

  function renderColumns() {
    const statuses = ["Draft", "Sent", "Accepted", "Declined"];
    const filter = els.quoteStatusFilter?.value || "all";
    const query = els.searchInput?.value?.trim().toLowerCase() || "";
    const visibleStatuses = filter === "all" ? statuses : statuses.filter((status) => status === filter);
    const quotes = (state.quotes || []).filter((quote) => {
      if (filter !== "all" && quote.status !== filter) return false;
      if (!query) return true;
      const client = typeof getClient === "function" ? getClient(quote.clientId) : {};
      return `${Object.values(quote).join(" ")} ${Object.values(client).join(" ")}`.toLowerCase().includes(query);
    });
    els.quoteList.innerHTML = `<div class="quote-status-board">${visibleStatuses.map((status) => {
      const columnQuotes = quotes.filter((quote) => (quote.status || "Draft") === status);
      return `<section class="quote-status-column is-${escapeHtml(status)}"><div class="quote-status-head"><h3>${escapeHtml(status)}</h3><span class="quote-status-count">${columnQuotes.length}</span></div>${columnQuotes.map(quoteCard).join("") || `<div class="empty">No ${escapeHtml(status.toLowerCase())} quotes.</div>`}</section>`;
    }).join("")}</div>`;
  }

  function invoiceHtml(quote) {
    const client = typeof getClient === "function" ? getClient(quote.clientId) : {};
    const totals = calcTotals(quote);
    const items = typeof quoteItems === "function" ? quoteItems(quote) : (quote.items || []);
    return `<div class="invoice-preview"><div class="invoice-head"><img src="assets/weset-logo-live.jpg" alt="WeSet"><div><h1>Invoice</h1><p>${escapeHtml(quoteRef(quote))}</p></div></div>
      <p><strong>To:</strong> ${escapeHtml(clientTitle(client))}<br>${escapeHtml(client.email || "")}<br>${escapeHtml(quote.premises || "")}</p>
      <p><strong>Date:</strong> ${dateText(new Date().toISOString().slice(0, 10))}<br><strong>Quote reference:</strong> ${escapeHtml(quoteRef(quote))}</p>
      <table><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>${items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${Number(item.quantity || 1)}</td><td>${moneyText(item.unitCost || 0)}</td><td>${moneyText(Number(item.quantity || 1) * Number(item.unitCost || 0))}</td></tr>`).join("")}</tbody></table>
      <div class="invoice-totals"><div><span>Subtotal</span><strong>${moneyText(totals.subtotal)}</strong></div><div><span>VAT ${totals.vatEnabled ? `${totals.vatRate}%` : "not added"}</span><strong>${moneyText(totals.vatAmount)}</strong></div><div><span>Total due</span><strong>${moneyText(totals.total)}</strong></div></div>
      <p>Thank you for choosing WeSet.</p></div>`;
  }

  function ensureInvoiceDialog() {
    let dialog = document.querySelector("#invoiceDialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "invoiceDialog";
    dialog.innerHTML = `<div class="dialog-card email-dialog"><div class="panel-head"><h2>Invoice preview</h2><button class="icon-btn" id="closeInvoiceDialog" type="button" aria-label="Close">x</button></div><div id="invoicePreview"></div><div class="dialog-actions"><button class="primary" id="printInvoiceBtn" type="button">Print / save PDF</button><button class="secondary" id="copyInvoiceBtn" type="button">Copy invoice text</button></div></div>`;
    document.body.appendChild(dialog);
    dialog.querySelector("#closeInvoiceDialog")?.addEventListener("click", () => dialog.close());
    dialog.querySelector("#printInvoiceBtn")?.addEventListener("click", () => window.print());
    dialog.querySelector("#copyInvoiceBtn")?.addEventListener("click", () => navigator.clipboard?.writeText(dialog.querySelector("#invoicePreview")?.innerText || ""));
    return dialog;
  }

  function showInvoice(id) {
    const quote = (state.quotes || []).find((entry) => entry.id === id);
    if (!quote) return;
    const dialog = ensureInvoiceDialog();
    dialog.querySelector("#invoicePreview").innerHTML = invoiceHtml(quote);
    dialog.showModal();
  }

  function quoteEmailPayload(quote) {
    const client = typeof getClient === "function" ? getClient(quote.clientId) : {};
    const totals = calcTotals(quote);
    const html = invoiceHtml(quote);
    const text = `Hello ${client.contact || ""},\n\nPlease find your WeSet quote/invoice ${quoteRef(quote)}.\n\nSubtotal: ${moneyText(totals.subtotal)}\nVAT: ${moneyText(totals.vatAmount)}\nTotal: ${moneyText(totals.total)}\n\nKind regards,\nWeSet`;
    return { to: client.email || "", subject: `WeSet quote ${quoteRef(quote)}`, text, html, reference: quoteRef(quote) };
  }

  window.wesetQuoteEmailPayload = quoteEmailPayload;
  window.wesetQuoteInvoiceHtml = invoiceHtml;
  window.wesetQuoteTotals = calcTotals;

  document.addEventListener("click", (event) => {
    const invoice = event.target.closest?.("[data-invoice-quote]");
    if (invoice) {
      event.preventDefault();
      event.stopPropagation();
      showInvoice(invoice.dataset.invoiceQuote);
    }
  }, true);

  if (typeof renderQuoteCard === "function") renderQuoteCard = quoteCard;
  if (typeof renderQuotes === "function") renderQuotes = renderColumns;
  ensureVatControls();
  updateVatSummary();
  renderColumns();
})();


} catch (e) { console.warn("patch failed: quote-vat-invoice-fix.js", e); }
/* ---- quote-document-edit-fix.js ---- */
try {
(() => {
  const storeKey = "weset.quote.document.details";
  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const style = document.createElement("style");
  style.textContent = `
    .doc-edit-button { background:#dfe9ec !important; color:#1d2528 !important; }
    .doc-edit-dialog { border:0; border-radius:8px; max-width:min(1040px, calc(100vw - 18px)); padding:0; width:min(1040px, calc(100vw - 18px)); }
    .doc-edit-card { background:#fff; border-radius:8px; display:grid; max-height:92dvh; overflow:hidden; }
    .doc-edit-head, .doc-edit-actions { align-items:center; background:#fff; display:flex; gap:10px; justify-content:space-between; padding:14px 16px; }
    .doc-edit-head { border-bottom:1px solid var(--line,#d9e0e1); }
    .doc-edit-head h2 { font-size:18px; margin:0; }
    .doc-edit-head p { color:var(--muted,#687478); margin:4px 0 0; }
    .doc-edit-body { display:grid; gap:14px; max-height:calc(92dvh - 132px); overflow:auto; padding:16px; }
    .doc-edit-grid { display:grid; gap:12px; grid-template-columns:repeat(2,minmax(0,1fr)); }
    .doc-edit-lines { display:grid; gap:10px; }
    .doc-edit-line { background:#f8fbfa; border:1px solid var(--line,#d9e0e1); border-radius:8px; display:grid; gap:10px; grid-template-columns:1.2fr 1.6fr .45fr .65fr .75fr; padding:10px; }
    .doc-edit-line label { min-width:0; }
    .doc-edit-line textarea { min-height:70px !important; }
    .doc-edit-actions { border-top:1px solid var(--line,#d9e0e1); flex-wrap:wrap; }
    .doc-edit-actions button { min-height:36px; }
    @media (max-width:760px) {
      .doc-edit-dialog { border-radius:0; height:100dvh; max-height:100dvh; max-width:100vw; width:100vw; }
      .doc-edit-card { border-radius:0; height:100dvh; max-height:100dvh; }
      .doc-edit-body { max-height:calc(100dvh - 150px); padding:12px; }
      .doc-edit-grid, .doc-edit-line { grid-template-columns:1fr; }
      .doc-edit-actions { display:grid; grid-template-columns:1fr; }
    }
  `;
  document.head.appendChild(style);

  function store() {
    try { return JSON.parse(localStorage.getItem(storeKey) || "{}"); } catch { return {}; }
  }

  function saveStore(data) {
    localStorage.setItem(storeKey, JSON.stringify(data));
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function invoiceNumber(quote) {
    return `INV-${quoteRef(quote).replace(/^Q-?/i, "")}`;
  }

  function getClientSafe(quote) {
    return typeof getClient === "function" ? getClient(quote.clientId) : { company: "Client", contact: "", email: "" };
  }

  function quoteItemsSafe(quote) {
    if (typeof quoteItems === "function") return quoteItems(quote);
    return quote.items || [];
  }

  function moneyValue(value) {
    return Number(String(value ?? 0).replace(/[^0-9.-]/g, "")) || 0;
  }

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function totalsForRows(rows, quote) {
    const base = typeof window.wesetQuoteTotals === "function" ? window.wesetQuoteTotals(quote) : { vatEnabled: true, vatRate: 20 };
    const subtotal = rows.reduce((sum, row) => sum + Number(row.qty || 0) * Number(row.rate || 0), 0);
    const vatRate = Number(base.vatRate || 0);
    const vatAmount = base.vatEnabled ? subtotal * vatRate / 100 : 0;
    return { ...base, subtotal, vatRate, vatAmount, total: subtotal + vatAmount };
  }

  function defaultRows(quote) {
    return quoteItemsSafe(quote).map((item, index) => {
      const qty = Number(item.quantity || 1);
      const rate = Number(item.unitCost || 0);
      return {
        index: index + 1,
        product: item.name || "Services",
        description: item.documentDescription || item.description || item.notes || quote.notes || `Office setup for ${quote.premises || "client site"}`,
        qty,
        rate,
        amount: qty * rate,
        vat: ""
      };
    });
  }

  function baseDetails(kind, quote) {
    const client = getClientSafe(quote);
    const rows = defaultRows(quote);
    const totals = totalsForRows(rows, quote);
    const reference = kind === "Invoice" ? invoiceNumber(quote) : quoteRef(quote);
    return {
      kind,
      quoteId: quote.id,
      reference,
      quoteRef: quoteRef(quote),
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: quote.requiredDate || "",
      billTo: [client.company || client.contact || "Client", client.contact || "", client.email || ""].filter(Boolean).join("\n"),
      shipTo: [client.company || client.contact || "Client", quote.premises || ""].filter(Boolean).join("\n"),
      rows,
      subtotal: totals.subtotal,
      vatLabel: `Includes VAT @ ${totals.vatEnabled ? totals.vatRate : 0}%`,
      vatAmount: totals.vatAmount,
      total: totals.total
    };
  }

  function detailsFor(kind, quote) {
    const saved = store()[quote.id] || {};
    const base = baseDetails(kind, quote);
    const rows = Array.isArray(saved.rows) && saved.rows.length ? saved.rows.map((row, index) => ({ ...row, index: index + 1, qty: Number(row.qty || 1), rate: Number(row.rate || 0), amount: Number(row.qty || 1) * Number(row.rate || 0) })) : base.rows;
    const totals = totalsForRows(rows, quote);
    return { ...base, ...saved, kind, quoteId: quote.id, rows, subtotal: totals.subtotal, vatAmount: totals.vatAmount, total: totals.total, vatLabel: saved.vatLabel || base.vatLabel };
  }

  async function syncToSupabase(id, details) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    try {
      const key = `quote_document_${id}`;
      const rows = await sbRequest(`app_settings?key=eq.${encodeURIComponent(key)}&select=id`);
      const body = { key, value: details };
      if (rows?.length) await sbRequest(`app_settings?key=eq.${encodeURIComponent(key)}`, { method: "PATCH", body });
      else await sbRequest("app_settings", { method: "POST", body });
    } catch {
      // Keep the local save even if Supabase settings are not available yet.
    }
  }

  async function loadFromSupabase(id) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    try {
      const key = `quote_document_${id}`;
      const rows = await sbRequest(`app_settings?key=eq.${encodeURIComponent(key)}&select=value`);
      if (rows?.[0]?.value) {
        const all = store();
        all[id] = rows[0].value;
        saveStore(all);
      }
    } catch {}
  }

  function saveDetails(id, details) {
    const all = store();
    all[id] = details;
    saveStore(all);
    syncToSupabase(id, details);
  }

  function ensureDialog() {
    let dialog = document.querySelector("#quoteDocumentEditDialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "quoteDocumentEditDialog";
    dialog.className = "doc-edit-dialog";
    dialog.innerHTML = `<form class="doc-edit-card" id="quoteDocumentEditForm" method="dialog">
      <div class="doc-edit-head"><div><h2>Edit document details</h2><p>These details are used on the quote/invoice preview, email and PDF.</p></div><button class="icon-btn" id="closeQuoteDocumentEdit" type="button" aria-label="Close">x</button></div>
      <div class="doc-edit-body">
        <div class="doc-edit-grid">
          <label>Reference<input id="docReference" required></label>
          <label>Due date<input id="docDueDate" type="date"></label>
          <label>Bill to<textarea id="docBillTo" rows="4"></textarea></label>
          <label>Ship to<textarea id="docShipTo" rows="4"></textarea></label>
        </div>
        <section><div class="panel-head compact"><h3>Lines</h3><button class="secondary" id="addDocLine" type="button">Add line</button></div><div class="doc-edit-lines" id="docEditLines"></div></section>
      </div>
      <div class="doc-edit-actions"><button class="secondary" type="button" id="resetDocDetails">Reset from quote</button><button class="primary" type="submit">Save document details</button></div>
    </form>`;
    document.body.appendChild(dialog);
    dialog.querySelector("#closeQuoteDocumentEdit")?.addEventListener("click", () => dialog.close());
    dialog.querySelector("#addDocLine")?.addEventListener("click", () => addLineRow());
    dialog.querySelector("#resetDocDetails")?.addEventListener("click", resetCurrentDialog);
    dialog.querySelector("#quoteDocumentEditForm")?.addEventListener("submit", saveFromDialog);
    return dialog;
  }

  function lineRow(row = {}) {
    const id = crypto.randomUUID();
    return `<div class="doc-edit-line" data-doc-line="${id}">
      <label>Product/service<input data-doc-product value="${esc(row.product || "")}" required></label>
      <label>Description<textarea data-doc-description rows="3">${esc(row.description || "")}</textarea></label>
      <label>Qty<input data-doc-qty type="number" min="0" step="1" value="${Number(row.qty || 1)}"></label>
      <label>Rate<input data-doc-rate type="number" min="0" step="0.01" value="${Number(row.rate || 0)}"></label>
      <label>VAT<input data-doc-vat value="${esc(row.vat || "")}" placeholder="20% S"></label>
      <button class="ghost danger" data-remove-doc-line="${id}" type="button">Delete line</button>
    </div>`;
  }

  function renderLines(rows) {
    const container = document.querySelector("#docEditLines");
    if (!container) return;
    container.innerHTML = (rows || []).map(lineRow).join("");
    container.querySelectorAll("[data-remove-doc-line]").forEach((button) => button.addEventListener("click", () => button.closest("[data-doc-line]")?.remove()));
  }

  function addLineRow(row = { product: "Services", description: "", qty: 1, rate: 0, vat: "" }) {
    const container = document.querySelector("#docEditLines");
    if (!container) return;
    container.insertAdjacentHTML("beforeend", lineRow(row));
    container.querySelectorAll("[data-remove-doc-line]").forEach((button) => button.onclick = () => button.closest("[data-doc-line]")?.remove());
  }

  let currentQuoteId = "";
  let currentKind = "Quote";

  async function openEditor(kind, id) {
    const quote = (state.quotes || []).find((entry) => entry.id === id);
    if (!quote) return;
    await loadFromSupabase(id);
    currentQuoteId = id;
    currentKind = kind || "Quote";
    const details = detailsFor(currentKind, quote);
    const dialog = ensureDialog();
    dialog.querySelector("#docReference").value = details.reference || "";
    dialog.querySelector("#docDueDate").value = details.dueDate || "";
    dialog.querySelector("#docBillTo").value = details.billTo || "";
    dialog.querySelector("#docShipTo").value = details.shipTo || "";
    renderLines(details.rows);
    dialog.showModal();
  }

  function readDialogDetails() {
    const rows = [...document.querySelectorAll("#docEditLines [data-doc-line]")].map((line, index) => {
      const qty = Number(line.querySelector("[data-doc-qty]").value || 0);
      const rate = Number(line.querySelector("[data-doc-rate]").value || 0);
      return {
        index: index + 1,
        product: line.querySelector("[data-doc-product]").value.trim(),
        description: line.querySelector("[data-doc-description]").value.trim(),
        qty,
        rate,
        amount: qty * rate,
        vat: line.querySelector("[data-doc-vat]").value.trim()
      };
    });
    return {
      reference: document.querySelector("#docReference").value.trim(),
      dueDate: document.querySelector("#docDueDate").value,
      billTo: document.querySelector("#docBillTo").value.trim(),
      shipTo: document.querySelector("#docShipTo").value.trim(),
      rows
    };
  }

  function saveFromDialog(event) {
    event.preventDefault();
    const quote = (state.quotes || []).find((entry) => entry.id === currentQuoteId);
    if (!quote) return;
    const next = { ...detailsFor(currentKind, quote), ...readDialogDetails() };
    saveDetails(currentQuoteId, next);
    ensureDialog().close();
    if (typeof render === "function") render();
    alert("Document details saved. The next preview and send will use these amended details.");
  }

  function resetCurrentDialog() {
    const quote = (state.quotes || []).find((entry) => entry.id === currentQuoteId);
    if (!quote) return;
    const all = store();
    delete all[currentQuoteId];
    saveStore(all);
    const details = baseDetails(currentKind, quote);
    document.querySelector("#docReference").value = details.reference;
    document.querySelector("#docDueDate").value = details.dueDate;
    document.querySelector("#docBillTo").value = details.billTo;
    document.querySelector("#docShipTo").value = details.shipTo;
    renderLines(details.rows);
  }

  function addButtons() {
    document.querySelectorAll("[data-send-in-app], [data-send-invoice]").forEach((button) => {
      const id = button.dataset.sendInApp || button.dataset.sendInvoice;
      if (!id || button.parentElement?.querySelector(`[data-edit-document="${CSS.escape(id)}"]`)) return;
      const edit = document.createElement("button");
      edit.className = "secondary doc-edit-button";
      edit.type = "button";
      edit.dataset.editDocument = id;
      edit.dataset.documentKind = button.dataset.sendInvoice ? "Invoice" : "Quote";
      edit.textContent = button.dataset.sendInvoice ? "Edit invoice details" : "Edit quote details";
      button.insertAdjacentElement("beforebegin", edit);
    });
  }

  function companyDetails() {
    if (typeof window.wesetGetCompanyDetails === "function") return window.wesetGetCompanyDetails();
    return window.wesetCompanyDetails || { name: "WeSet", address1: "", address2: "", vat: "", email: "", phone: "", terms: "Net 15", logoUrl: "assets/weset-logo-live.jpg" };
  }

  function documentHtml(kind, quote) {
    const company = companyDetails();
    const d = detailsFor(kind, quote);
    const rows = d.rows || [];
    return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1d2528;background:#ffffff;max-width:900px;margin:0 auto;padding:0;">
      <div style="display:grid;grid-template-columns:1.15fr .85fr;gap:24px;padding:42px 48px 22px;align-items:start;"><div><h1 style="color:#0d6f9f;font-size:20px;letter-spacing:2px;margin:0 0 8px;">${esc(kind.toUpperCase())}</h1><p style="font-size:12px;line-height:1.45;margin:0;"><strong>${esc(company.name)}</strong><br>${esc(company.address1)}<br>${esc(company.address2)}<br>${esc(company.vat)}</p></div><div style="display:grid;gap:10px;justify-items:end;"><p style="font-size:12px;line-height:1.45;margin:0;text-align:left;width:100%;max-width:250px;">${esc(company.email)}<br>${esc(company.phone)}</p><div style="background:#eeeeee;border-radius:2px;padding:12px 18px;width:260px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.12);"><img src="${esc(company.logoUrl || "assets/weset-logo-live.jpg")}" alt="WeSet" style="display:block;width:100%;height:auto;"></div></div></div>
      <div style="background:#eaf3fb;padding:22px 48px 28px;"><div style="display:grid;grid-template-columns:1fr 1fr;gap:70px;margin-bottom:34px;"><div><h2 style="font-size:12px;margin:0 0 6px;">Bill to</h2><p style="font-size:13px;line-height:1.45;margin:0;white-space:pre-line;">${esc(d.billTo)}</p></div><div><h2 style="font-size:12px;margin:0 0 6px;">Ship to</h2><p style="font-size:13px;line-height:1.45;margin:0;white-space:pre-line;">${esc(d.shipTo)}</p></div></div><div style="border-top:1px dashed #ccd7df;padding-top:24px;max-width:280px;"><h2 style="font-size:13px;margin:0 0 8px;">${esc(kind)} details</h2><p style="font-size:13px;line-height:1.55;margin:0;">${esc(kind)} no.: ${esc(d.reference)}<br>Terms: ${esc(company.terms || "Net 15")}<br>${esc(kind)} date: ${esc(d.issueDate)}<br>Due date: ${esc(d.dueDate || d.issueDate)}</p></div></div>
      <div style="padding:30px 48px 34px;"><table style="border-collapse:collapse;width:100%;font-size:12px;"><thead><tr><th style="padding:10px 8px;text-align:left;width:30px;">#</th><th style="padding:10px 8px;text-align:left;width:27%;">Product or service</th><th style="padding:10px 8px;text-align:left;">Description</th><th style="padding:10px 8px;text-align:right;width:55px;">Qty</th><th style="padding:10px 8px;text-align:right;width:85px;">Rate</th><th style="padding:10px 8px;text-align:right;width:95px;">Amount</th><th style="padding:10px 8px;text-align:right;width:75px;">VAT</th></tr></thead><tbody>${rows.map((row, index) => `<tr><td style="border-top:1px solid #e2e6e8;padding:13px 8px;vertical-align:top;">${index + 1}.</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;vertical-align:top;font-weight:700;line-height:1.45;">${esc(row.product)}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;vertical-align:top;line-height:1.45;">${esc(row.description)}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;text-align:right;vertical-align:top;">${Number(row.qty || 0)}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;text-align:right;vertical-align:top;">${moneyText(row.rate)}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;text-align:right;vertical-align:top;">${moneyText(Number(row.qty || 0) * Number(row.rate || 0))}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;text-align:right;vertical-align:top;">${esc(row.vat || d.vatLabel.replace("Includes VAT @ ", ""))}</td></tr>`).join("")}</tbody></table><div style="display:grid;grid-template-columns:1fr 270px;gap:28px;margin-top:18px;align-items:start;"><div></div><div style="font-size:13px;"><div style="display:flex;justify-content:space-between;border-top:1px solid #e2e6e8;padding:10px 0;"><span>Subtotal</span><span>${moneyText(d.subtotal)}</span></div><div style="display:flex;justify-content:space-between;border-top:1px solid #e2e6e8;padding:10px 0;"><span>${esc(d.vatLabel)}</span><span>${moneyText(d.vatAmount)}</span></div><div style="display:flex;justify-content:space-between;border-top:1px solid #d2d9dd;padding:16px 0 0;font-size:16px;font-weight:800;"><span>Total</span><span>${moneyText(d.total)}</span></div></div></div></div>
    </div>`;
  }

  function structuredText(kind, quote) {
    const company = companyDetails();
    const d = detailsFor(kind, quote);
    return [`DOC_TYPE: ${kind}`, `REFERENCE: ${d.reference}`, `QUOTE_REF: ${d.quoteRef}`, `DATE: ${d.issueDate}`, `DUE_DATE: ${d.dueDate || ""}`, `FROM_COMPANY: ${company.name || ""}`, `FROM_ADDRESS1: ${company.address1 || ""}`, `FROM_ADDRESS2: ${company.address2 || ""}`, `FROM_VAT: ${company.vat || ""}`, `FROM_EMAIL: ${company.email || ""}`, `FROM_PHONE: ${company.phone || ""}`, `TERMS: ${company.terms || "Net 15"}`, `CLIENT_COMPANY: ${(d.billTo || "").split("\n")[0] || "Client"}`, `CLIENT_CONTACT: ${(d.billTo || "").split("\n")[1] || ""}`, `CLIENT_EMAIL: ${(d.billTo || "").split("\n")[2] || ""}`, `SHIP_TO: ${d.shipTo || ""}`, ...d.rows.map((row) => `ITEM: ${row.product} | DESC: ${row.description} | QTY: ${row.qty} | RATE: ${moneyText(row.rate)} | AMOUNT: ${moneyText(Number(row.qty || 0) * Number(row.rate || 0))} | VAT: ${row.vat || d.vatLabel.replace("Includes VAT @ ", "")}`), `SUBTOTAL: ${moneyText(d.subtotal)}`, `VAT_LABEL: ${d.vatLabel}`, `VAT_AMOUNT: ${moneyText(d.vatAmount)}`, `TOTAL: ${moneyText(d.total)}`, "", `Hello ${(d.billTo || "").split("\n")[1] || ""},`, `Your ${kind.toLowerCase()} ${d.reference} is ready. The PDF is attached.`, "Kind regards,", company.name || "WeSet"].join("\n");
  }

  function wrapPayloads() {
    window.wesetQuoteInvoiceHtml = (quote) => documentHtml("Quote", quote);
    window.wesetQuoteEmailPayload = (quote) => {
      const client = getClientSafe(quote);
      const d = detailsFor("Quote", quote);
      const html = typeof window.wesetGetCompanyDetails === "function" ? null : "";
      return { to: client.email || "", subject: `Quote ${d.reference}`, text: structuredText("Quote", quote), html: (typeof window.wesetBuildEmailHtml === "function" ? window.wesetBuildEmailHtml("Quote", quote) : undefined) || undefined, reference: d.reference, invoiceHtml: documentHtml("Quote", quote) };
    };
    window.wesetInvoiceEmailPayload = (quote) => {
      const client = getClientSafe(quote);
      const d = detailsFor("Invoice", quote);
      return { to: client.email || "", subject: `Invoice ${d.reference}`, text: structuredText("Invoice", quote), html: undefined, reference: d.reference, invoiceHtml: documentHtml("Invoice", quote) };
    };
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-edit-document]");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    openEditor(button.dataset.documentKind || "Quote", button.dataset.editDocument);
  }, true);

  const oldRender = typeof render === "function" ? render : null;
  if (oldRender) render = function renderWithDocEditButtons() { oldRender(); addButtons(); };
  const oldRenderQuotes = typeof renderQuotes === "function" ? renderQuotes : null;
  if (oldRenderQuotes) renderQuotes = function renderQuotesWithDocEditButtons() { oldRenderQuotes(); addButtons(); };
  const oldRenderDashboard = typeof renderDashboard === "function" ? renderDashboard : null;
  if (oldRenderDashboard) renderDashboard = function renderDashboardWithDocEditButtons() { oldRenderDashboard(); addButtons(); };

  window.wesetGetQuoteDocumentDetails = detailsFor;
  window.wesetOpenQuoteDocumentEditor = openEditor;
  wrapPayloads();
  addButtons();
})();

} catch (e) { console.warn("patch failed: quote-document-edit-fix.js", e); }
/* ---- quote-document-email-fix.js ---- */
try {
(() => {
  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function invoiceNumber(quote) {
    return `INV-${quoteRef(quote).replace(/^Q-?/i, "")}`;
  }

  function getClientSafe(quote) {
    return typeof getClient === "function" ? getClient(quote.clientId) : { company: "Client", contact: "", email: "" };
  }

  function companyDetails() {
    if (typeof window.wesetGetCompanyDetails === "function") return window.wesetGetCompanyDetails();
    return window.wesetCompanyDetails || { name: "WeSet", email: "", phone: "", terms: "Net 15" };
  }

  function detailsFor(kind, quote) {
    if (typeof window.wesetGetQuoteDocumentDetails === "function") return window.wesetGetQuoteDocumentDetails(kind, quote);
    return { reference: kind === "Invoice" ? invoiceNumber(quote) : quoteRef(quote), total: 0, billTo: "", shipTo: "" };
  }

  function emailHtml(kind, quote) {
    const company = companyDetails();
    const client = getClientSafe(quote);
    const details = detailsFor(kind, quote);
    return `<div style="margin:0;background:#eef5f4;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#1d2528;">
      <div style="max-width:720px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #d9e0e1;">
        <div style="background:#145c58;color:#ffffff;padding:24px 28px;">
          <div style="display:inline-block;background:#ffffff;color:#145c58;border-radius:6px;padding:8px 12px;font-size:24px;font-weight:800;line-height:1;">WeSet</div>
          <h1 style="font-size:26px;line-height:1.2;margin:18px 0 0;">${esc(kind)} ${esc(details.reference)}</h1>
          <p style="margin:8px 0 0;color:#dce8ea;">Office setup, quoted clearly.</p>
        </div>
        <div style="padding:24px 28px;font-size:15px;line-height:1.6;">
          <p style="margin-top:0;">Hello ${esc(client.contact || "")},</p>
          <p>${kind === "Invoice" ? "Your invoice is ready. The professional PDF invoice is attached." : "Your quote is ready. The professional PDF quote is attached."}</p>
          <div style="background:#e8f3f1;border-radius:8px;margin:18px 0;padding:16px;">
            <p style="margin:0 0 6px;"><strong>Reference:</strong> ${esc(details.reference)}</p>
            <p style="margin:0 0 6px;"><strong>Ship to:</strong> ${esc((details.shipTo || "").replace(/\n/g, ", "))}</p>
            <p style="margin:0;"><strong>Total:</strong> ${moneyText(details.total || 0)}</p>
          </div>
          <p style="margin-bottom:0;">Kind regards,<br><strong>${esc(company.name || "WeSet")}</strong></p>
        </div>
      </div>
    </div>`;
  }

  function structuredText(kind, quote) {
    const company = companyDetails();
    const client = getClientSafe(quote);
    const details = detailsFor(kind, quote);
    const billLines = String(details.billTo || "").split("\n");
    return [
      `DOC_TYPE: ${kind}`,
      `REFERENCE: ${details.reference}`,
      `QUOTE_REF: ${details.quoteRef || quoteRef(quote)}`,
      `DATE: ${details.issueDate || new Date().toISOString().slice(0, 10)}`,
      `DUE_DATE: ${details.dueDate || ""}`,
      `FROM_COMPANY: ${company.name || ""}`,
      `FROM_ADDRESS1: ${company.address1 || ""}`,
      `FROM_ADDRESS2: ${company.address2 || ""}`,
      `FROM_VAT: ${company.vat || ""}`,
      `FROM_EMAIL: ${company.email || ""}`,
      `FROM_PHONE: ${company.phone || ""}`,
      `TERMS: ${company.terms || "Net 15"}`,
      `CLIENT_COMPANY: ${billLines[0] || client.company || "Client"}`,
      `CLIENT_CONTACT: ${billLines[1] || client.contact || ""}`,
      `CLIENT_EMAIL: ${billLines[2] || client.email || ""}`,
      `SHIP_TO: ${details.shipTo || ""}`,
      ...(details.rows || []).map((row) => `ITEM: ${row.product} | DESC: ${row.description} | QTY: ${row.qty} | RATE: ${moneyText(row.rate)} | AMOUNT: ${moneyText(Number(row.qty || 0) * Number(row.rate || 0))} | VAT: ${row.vat || String(details.vatLabel || "").replace("Includes VAT @ ", "")}`),
      `SUBTOTAL: ${moneyText(details.subtotal || 0)}`,
      `VAT_LABEL: ${details.vatLabel || "VAT"}`,
      `VAT_AMOUNT: ${moneyText(details.vatAmount || 0)}`,
      `TOTAL: ${moneyText(details.total || 0)}`,
      "",
      `Hello ${client.contact || ""},`,
      `Your ${kind.toLowerCase()} ${details.reference} is ready. The PDF is attached.`,
      "Kind regards,",
      company.name || "WeSet"
    ].join("\n");
  }

  window.wesetQuoteEmailPayload = (quote) => {
    const client = getClientSafe(quote);
    const details = detailsFor("Quote", quote);
    return { to: client.email || "", subject: `Quote ${details.reference}`, text: structuredText("Quote", quote), html: emailHtml("Quote", quote), reference: details.reference, invoiceHtml: typeof window.wesetQuoteInvoiceHtml === "function" ? window.wesetQuoteInvoiceHtml(quote) : "" };
  };

  window.wesetInvoiceEmailPayload = (quote) => {
    const client = getClientSafe(quote);
    const details = detailsFor("Invoice", quote);
    return { to: client.email || "", subject: `Invoice ${details.reference}`, text: structuredText("Invoice", quote), html: emailHtml("Invoice", quote), reference: details.reference, invoiceHtml: typeof window.wesetQuoteInvoiceHtml === "function" ? window.wesetQuoteInvoiceHtml(quote) : "" };
  };
})();

} catch (e) { console.warn("patch failed: quote-document-email-fix.js", e); }
/* ---- quote-document-item-dropdown-fix.js ---- */
try {
(() => {
  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const style = document.createElement("style");
  style.textContent = `
    .doc-edit-line select[data-doc-product] {
      min-height: 38px !important;
      width: 100% !important;
    }
    .doc-edit-line .doc-product-custom {
      display: none;
      margin-top: 6px;
    }
    .doc-edit-line.is-custom-product .doc-product-custom {
      display: block;
    }
  `;
  document.head.appendChild(style);

  function catalogItems() {
    return Array.isArray(state?.catalog) ? state.catalog : [];
  }

  function normalise(value) {
    return String(value || "").trim().toLowerCase();
  }

  function optionHtml(selectedName = "") {
    const selected = normalise(selectedName);
    const items = catalogItems();
    const hasSelected = items.some((item) => normalise(item.name) === selected);
    return `<option value="">Choose item</option>${items.map((item) => `<option value="${esc(item.name)}" data-item-id="${esc(item.id)}" ${normalise(item.name) === selected ? "selected" : ""}>${esc(item.name)} - ${esc(item.category || "Item")}</option>`).join("")}<option value="__custom" ${selected && !hasSelected ? "selected" : ""}>Custom line</option>`;
  }

  function findItemByName(name) {
    return catalogItems().find((item) => normalise(item.name) === normalise(name));
  }

  function lineControls(line) {
    return {
      product: line.querySelector("[data-doc-product]"),
      description: line.querySelector("[data-doc-description]"),
      qty: line.querySelector("[data-doc-qty]"),
      rate: line.querySelector("[data-doc-rate]"),
      vat: line.querySelector("[data-doc-vat]")
    };
  }

  function applyItemToLine(line, item) {
    const controls = lineControls(line);
    if (!item || !controls.product) return;
    controls.description.value = item.description || item.notes || "";
    controls.rate.value = Number(item.unitCost || 0);
    if (!Number(controls.qty.value || 0)) controls.qty.value = Number(item.defaultQuantity || 1);
    if (!controls.vat.value) controls.vat.value = "20% S";
  }

  function enhanceLine(line) {
    if (!line || line.dataset.dropdownEnhanced === "true") return;
    const controls = lineControls(line);
    if (!controls.product) return;
    const oldValue = controls.product.value || "";
    const select = document.createElement("select");
    select.dataset.docProduct = "";
    select.required = true;
    select.innerHTML = optionHtml(oldValue);

    const custom = document.createElement("input");
    custom.className = "doc-product-custom";
    custom.placeholder = "Custom product or service";
    custom.value = findItemByName(oldValue) ? "" : oldValue;

    controls.product.replaceWith(select);
    select.insertAdjacentElement("afterend", custom);
    line.dataset.dropdownEnhanced = "true";

    const syncCustom = () => {
      const isCustom = select.value === "__custom";
      line.classList.toggle("is-custom-product", isCustom);
      if (isCustom) {
        select.dataset.customValue = custom.value.trim();
      } else {
        delete select.dataset.customValue;
      }
    };

    select.addEventListener("change", () => {
      if (select.value === "__custom") {
        syncCustom();
        custom.focus();
        return;
      }
      const item = findItemByName(select.value);
      applyItemToLine(line, item);
      syncCustom();
    });

    custom.addEventListener("input", () => {
      select.dataset.customValue = custom.value.trim();
    });

    const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
    Object.defineProperty(select, "value", {
      get() {
        return select.dataset.customValue || descriptor.get.call(select);
      },
      set(next) {
        const item = findItemByName(next);
        if (item) {
          descriptor.set.call(select, item.name);
          custom.value = "";
          delete select.dataset.customValue;
        } else if (next) {
          descriptor.set.call(select, "__custom");
          custom.value = next;
          select.dataset.customValue = next;
        } else {
          descriptor.set.call(select, "");
          custom.value = "";
          delete select.dataset.customValue;
        }
        syncCustom();
      }
    });

    select.value = oldValue;
    syncCustom();
  }

  function enhanceEditor() {
    document.querySelectorAll("#docEditLines [data-doc-line]").forEach(enhanceLine);
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest?.("[data-edit-document], #addDocLine, #resetDocDetails")) {
      setTimeout(enhanceEditor, 60);
      setTimeout(enhanceEditor, 250);
    }
  }, true);

  const oldOpen = window.wesetOpenQuoteDocumentEditor;
  if (typeof oldOpen === "function") {
    window.wesetOpenQuoteDocumentEditor = async (...args) => {
      const result = await oldOpen(...args);
      enhanceEditor();
      setTimeout(enhanceEditor, 100);
      return result;
    };
  }

  const observer = new MutationObserver(() => enhanceEditor());
  observer.observe(document.body, { childList: true, subtree: true });
  enhanceEditor();
})();

} catch (e) { console.warn("patch failed: quote-document-item-dropdown-fix.js", e); }
/* ---- quote-stage-workflow-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const quoteSendStoreKey = "weset.quote.sends";
  const edgeFunctionUrl = "https://xonmwexosjogdgmahrvr.supabase.co/functions/v1/send-quote-email";
  let tidyQueued = false;

  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readJson(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function quoteById(id) {
    return (state.quotes || []).find((quote) => String(quote.id) === String(id));
  }

  function clientById(id) {
    if (typeof getClient === "function") return getClient(id);
    return (state.clients || []).find((client) => String(client.id) === String(id)) || { company: "Client", contact: "", email: "" };
  }

  function clientName(client) {
    return String(client?.company || client?.contact || client?.email || "Client").trim() || "Client";
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => String(entry.id) === raw);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function dateText(value) {
    const raw = String(value || "").slice(0, 10);
    if (!raw) return "No date";
    if (typeof date === "function") return date(raw);
    return raw;
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function addDays(days) {
    const value = new Date();
    value.setDate(value.getDate() + days);
    return value.toISOString().slice(0, 10);
  }

  function totalsForQuote(quote) {
    if (typeof window.wesetQuoteTotals === "function") return window.wesetQuoteTotals(quote);
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    return { subtotal: Number(costs.total || 0), vatEnabled: false, vatRate: 0, vatAmount: 0, total: Number(costs.total || 0) };
  }

  function quoteItemsSafe(quote) {
    if (typeof quoteItems === "function") return quoteItems(quote);
    return quote.items || [];
  }

  function invoiceNumber(quote) {
    const existing = invoiceForQuote(quote.id);
    if (existing?.invoiceNumber) return existing.invoiceNumber;
    return `INV-${quoteRef(quote).replace(/^Q-?/i, "")}`;
  }

  function normalizeInvoice(invoice) {
    return {
      ...invoice,
      invoiceNumber: invoice.invoiceNumber || invoice.invoice_number || invoice.id || "Invoice",
      quoteId: invoice.quoteId || invoice.quote_id || "",
      clientId: invoice.clientId || invoice.client_id || "",
      status: invoice.status || "Unpaid",
      subtotal: Number(invoice.subtotal || 0),
      vatEnabled: Boolean(invoice.vatEnabled ?? invoice.vat_enabled),
      vatRate: Number(invoice.vatRate ?? invoice.vat_rate ?? 0),
      vatAmount: Number(invoice.vatAmount ?? invoice.vat_amount ?? 0),
      total: Number(invoice.total || 0),
      createdAt: invoice.createdAt || invoice.created_at || "",
      sentAt: invoice.sentAt || invoice.sent_at || "",
      dueDate: invoice.dueDate || invoice.due_date || "",
      terms: invoice.terms || "Net 15",
      notes: invoice.notes || "",
      html: invoice.html || invoice.invoice_html || ""
    };
  }

  function invoices() {
    return readJson(invoiceStoreKey, []).map(normalizeInvoice);
  }

  function invoiceForQuote(quoteId) {
    return invoices().find((invoice) => String(invoice.quoteId) === String(quoteId));
  }

  function token() {
    if (typeof sbAnonKey !== "undefined" && sbAnonKey) return sbAnonKey;
    try { return JSON.parse(localStorage.getItem(sessionKey) || "{}").accessToken || ""; } catch { return ""; }
  }

  function ensureStyles() {
    if (document.querySelector("#quoteStageWorkflowStyles")) return;
    const style = document.createElement("style");
    style.id = "quoteStageWorkflowStyles";
    style.textContent = `
      .stage-actions { background: #f8fbfa; border: 1px solid var(--line,#d9e0e1); border-radius: 8px; display: grid; gap: 8px; margin-top: 10px; padding: 10px; }
      .stage-action-row { display: flex; flex-wrap: wrap; gap: 8px; }
      .stage-action-row button { border-radius: 7px !important; min-height: 36px !important; padding: 8px 11px !important; white-space: nowrap !important; }
      .stage-note { color: var(--muted,#687478); font-size: 12px; font-weight: 700; line-height: 1.35; margin: 0; }
      .stage-hidden { display: none !important; }
      .stage-dialog { border: 0; border-radius: 10px; box-shadow: 0 24px 80px rgba(0,0,0,.22); max-height: min(96dvh, calc(100vh - 12px)); max-width: min(1080px, calc(100vw - 12px)); padding: 0; width: min(1080px, calc(100vw - 12px)); }
      .stage-dialog::backdrop { background: rgba(10,31,34,.38); }
      .stage-dialog-card { background: #fff; border-radius: 10px; display: grid; max-height: min(96dvh, calc(100vh - 12px)); overflow: hidden; }
      .stage-dialog-head, .stage-dialog-actions { align-items: center; background: #fff; display: flex; gap: 10px; justify-content: space-between; padding: 14px 16px; }
      .stage-dialog-head { border-bottom: 1px solid var(--line,#d9e0e1); }
      .stage-dialog-head h2 { font-size: 18px; margin: 0; }
      .stage-dialog-head p { color: var(--muted,#687478); margin: 4px 0 0; }
      .stage-dialog-body { display: grid; gap: 14px; grid-template-columns: minmax(0,.86fr) minmax(0,1.14fr); max-height: calc(96dvh - 136px); overflow: auto; padding: 16px; }
      .stage-dialog-panel { border: 1px solid var(--line,#d9e0e1); border-radius: 8px; display: grid; gap: 10px; min-width: 0; padding: 12px; }
      .stage-form-grid { display: grid; gap: 10px; grid-template-columns: repeat(2, minmax(0,1fr)); }
      .stage-form-grid .span-2 { grid-column: 1 / -1; }
      .stage-form-grid input, .stage-form-grid textarea, .stage-form-grid select { width: 100%; }
      .stage-form-grid textarea { min-height: 90px; resize: vertical; }
      .stage-preview { background: #eef5f4; border-radius: 8px; max-height: 60dvh; overflow: auto; padding: 12px; }
      .stage-preview-inner { background: #fff; border: 1px solid #d9e0e1; border-radius: 8px; box-shadow: 0 8px 22px rgba(18,35,39,.08); margin: 0 auto; max-width: 760px; overflow: hidden; }
      .stage-dialog-actions { border-top: 1px solid var(--line,#d9e0e1); flex-wrap: wrap; }
      .stage-dialog-actions button { min-height: 38px; }
      .stage-warning { background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; color: #7c2d12; font-weight: 700; padding: 9px 10px; }
      @media (max-width: 760px) { .stage-dialog { border-radius: 0; height: 100dvh; max-height: 100dvh; max-width: 100vw; width: 100vw; } .stage-dialog-card { border-radius: 0; height: 100dvh; max-height: 100dvh; } .stage-dialog-body, .stage-form-grid { grid-template-columns: 1fr; } .stage-dialog-actions { align-items: stretch; display: grid; } .stage-dialog-actions button, .stage-action-row button { width: 100%; } }
    `;
    document.head.appendChild(style);
  }

  function invoiceHtml(quote, invoice, email = "") {
    const client = clientById(invoice.clientId || quote.clientId);
    const items = quoteItemsSafe(quote);
    return `<div style="background:#fff;color:#1d2528;font-family:Arial,Helvetica,sans-serif;line-height:1.45;padding:26px;">
      <div style="display:flex;justify-content:space-between;gap:18px;align-items:flex-start;border-bottom:1px solid #d9e0e1;padding-bottom:18px;">
        <div><h1 style="color:#145c58;margin:0 0 10px;font-size:28px;">INVOICE</h1><strong>WeSet</strong><br>accounts@weset.co.uk<br>+447380907868</div>
        <img src="https://dirnfeldh-code.github.io/Weset/assets/weset-logo-live.jpg" alt="WeSet" style="max-width:230px;background:#eef5f4;border-radius:6px;padding:6px;">
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;background:#e8f3f1;margin:18px -26px 18px;padding:18px 26px;">
        <div><strong>Bill to</strong><br>${esc(clientName(client))}<br>${esc(email || client.email || "")}<br>${esc(quote.premises || "")}</div>
        <div><strong>Invoice details</strong><br>Invoice no: ${esc(invoice.invoiceNumber)}<br>Quote: ${esc(quoteRef(quote))}<br>Terms: ${esc(invoice.terms || "Net 15")}<br>Invoice date: ${esc(dateText(invoice.createdAt || today()))}<br>Due date: ${esc(dateText(invoice.dueDate || ""))}</div>
      </div>
      ${invoice.notes ? `<p><strong>Notes:</strong> ${esc(invoice.notes)}</p>` : ""}
      <table style="border-collapse:collapse;width:100%;"><thead><tr><th style="border-bottom:1px solid #d9e0e1;text-align:left;padding:9px;">#</th><th style="border-bottom:1px solid #d9e0e1;text-align:left;padding:9px;">Product or service</th><th style="border-bottom:1px solid #d9e0e1;text-align:left;padding:9px;">Description</th><th style="border-bottom:1px solid #d9e0e1;text-align:right;padding:9px;">Qty</th><th style="border-bottom:1px solid #d9e0e1;text-align:right;padding:9px;">Rate</th><th style="border-bottom:1px solid #d9e0e1;text-align:right;padding:9px;">Amount</th><th style="border-bottom:1px solid #d9e0e1;text-align:right;padding:9px;">VAT</th></tr></thead><tbody>
        ${items.map((item, index) => `<tr><td style="border-bottom:1px solid #e5ecec;padding:9px;">${index + 1}</td><td style="border-bottom:1px solid #e5ecec;padding:9px;"><strong>${esc(item.name)}</strong></td><td style="border-bottom:1px solid #e5ecec;padding:9px;">${esc(item.description || quote.premises || "")}</td><td style="border-bottom:1px solid #e5ecec;padding:9px;text-align:right;">${Number(item.quantity || 1)}</td><td style="border-bottom:1px solid #e5ecec;padding:9px;text-align:right;">${moneyText(item.unitCost || 0)}</td><td style="border-bottom:1px solid #e5ecec;padding:9px;text-align:right;">${moneyText(Number(item.quantity || 1) * Number(item.unitCost || 0))}</td><td style="border-bottom:1px solid #e5ecec;padding:9px;text-align:right;">${invoice.vatEnabled ? `${invoice.vatRate}%` : "0%"}</td></tr>`).join("")}
      </tbody></table>
      <div style="display:grid;gap:8px;justify-content:end;margin-top:20px;"><div style="display:grid;grid-template-columns:170px 130px;gap:18px;"><span>Subtotal</span><strong style="text-align:right;">${moneyText(invoice.subtotal)}</strong></div><div style="display:grid;grid-template-columns:170px 130px;gap:18px;"><span>VAT</span><strong style="text-align:right;">${moneyText(invoice.vatAmount)}</strong></div><div style="display:grid;grid-template-columns:170px 130px;gap:18px;border-top:1px solid #d9e0e1;padding-top:10px;font-size:20px;"><strong>Total</strong><strong style="text-align:right;">${moneyText(invoice.total)}</strong></div></div>
    </div>`;
  }

  function buildInvoiceFromForm(quote, form) {
    const totals = totalsForQuote(quote);
    return normalizeInvoice({
      id: form.invoiceNumber,
      invoiceNumber: form.invoiceNumber,
      quoteId: quote.id,
      clientId: quote.clientId,
      status: form.status || "Unpaid",
      subtotal: Number(totals.subtotal || 0),
      vatEnabled: Boolean(totals.vatEnabled),
      vatRate: Number(totals.vatRate || 0),
      vatAmount: Number(totals.vatAmount || 0),
      total: Number(totals.total || 0),
      createdAt: form.invoiceDate || today(),
      dueDate: form.dueDate || "",
      terms: form.terms || "Net 15",
      notes: form.notes || ""
    });
  }

  async function saveInvoiceToSupabase(invoice) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return { saved: false, reason: "not connected" };
    const body = {
      quote_id: invoice.quoteId,
      client_id: invoice.clientId,
      invoice_number: invoice.invoiceNumber,
      status: invoice.status,
      subtotal: invoice.subtotal,
      vat_enabled: invoice.vatEnabled,
      vat_rate: invoice.vatRate,
      vat_amount: invoice.vatAmount,
      total: invoice.total,
      invoice_html: invoice.html,
      sent_at: invoice.sentAt || null
    };
    try {
      const existing = await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(invoice.invoiceNumber)}&select=id`);
      if (existing?.length) await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(invoice.invoiceNumber)}`, { method: "PATCH", body });
      else await sbRequest("invoices", { method: "POST", body });
      return { saved: true };
    } catch (error) {
      return { saved: false, reason: error.message || "Supabase invoice save failed" };
    }
  }

  async function persistInvoice(quote, invoice, email = "", markSent = false) {
    const next = { ...invoice, status: markSent ? "Sent" : (invoice.status || "Unpaid"), sentAt: markSent ? new Date().toISOString() : invoice.sentAt };
    next.html = invoiceHtml(quote, next, email);
    const rows = invoices().filter((entry) => entry.invoiceNumber !== next.invoiceNumber && String(entry.quoteId) !== String(quote.id));
    rows.unshift(next);
    writeJson(invoiceStoreKey, rows);
    await saveInvoiceToSupabase(next);
    if (quote.status !== "Accepted" && typeof updateQuote === "function") updateQuote(quote.id, { status: "Accepted" });
    if (typeof window.wesetRepairBusinessChain === "function") window.wesetRepairBusinessChain();
    if (typeof window.wesetRefreshAccountingReports === "function") window.wesetRefreshAccountingReports();
    if (typeof render === "function") render();
    return next;
  }

  function recordQuoteSend(quote, email) {
    const rows = readJson(quoteSendStoreKey, []);
    rows.unshift({ id: crypto.randomUUID(), quoteId: quote.id, clientId: quote.clientId, sentAt: new Date().toISOString(), to: email, total: Number(totalsForQuote(quote).total || 0) });
    writeJson(quoteSendStoreKey, rows.slice(0, 500));
  }

  async function sendPayload(payload) {
    const auth = token();
    if (!auth) throw new Error("Email sender is missing the Supabase token. Refresh and sign in again.");
    const response = await fetch(edgeFunctionUrl, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth}` }, body: JSON.stringify(payload) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || "Email sender is not configured yet.");
    return data;
  }

  function documentEmailPayload(kind, quote) {
    const builder = kind === "Invoice" ? window.wesetInvoiceEmailPayload : window.wesetQuoteEmailPayload;
    if (typeof builder !== "function") throw new Error(`${kind} item data is not ready. Refresh the app and try again.`);
    const payload = builder(quote);
    if (!/^ITEM:/im.test(String(payload?.text || ""))) {
      throw new Error(`This ${kind.toLowerCase()} has no saved item lines. Edit it and add the items before sending.`);
    }
    return payload;
  }

  function replaceTextField(text, field, value) {
    const line = `${field}: ${value || ""}`;
    const pattern = new RegExp(`^${field}:.*$`, "im");
    return pattern.test(String(text || "")) ? String(text).replace(pattern, line) : `${line}\n${text || ""}`;
  }

  function quoteEmailHtml(quote, email) {
    const client = clientById(quote.clientId);
    const totals = totalsForQuote(quote);
    const pdf = typeof window.wesetQuoteInvoiceHtml === "function" ? window.wesetQuoteInvoiceHtml(quote) : invoiceHtml(quote, buildInvoiceFromForm(quote, { invoiceNumber: quoteRef(quote), invoiceDate: today(), dueDate: "", terms: "Quote", notes: "" }), email);
    const html = `<div style="margin:0;background:#eef5f4;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#1d2528;"><div style="max-width:720px;margin:0 auto;background:#fff;border:1px solid #d9e0e1;border-radius:8px;overflow:hidden;"><div style="background:#145c58;color:#fff;padding:22px 26px;"><img src="https://dirnfeldh-code.github.io/Weset/assets/weset-logo-live.jpg" alt="WeSet" style="display:block;max-width:190px;background:#fff;border-radius:6px;padding:4px;margin-bottom:16px;"><h1 style="margin:0;">Quote ${esc(quoteRef(quote))}</h1></div><div style="padding:24px 26px;"><p>Hello ${esc(client.contact || "")},</p><p>Please find your WeSet quote attached.</p><p><strong>Total quoted:</strong> ${moneyText(totals.total)}</p><p>Kind regards,<br>WeSet</p></div></div></div>`;
    return { html, pdf };
  }

  function ensureSendQuoteDialog() {
    let dialog = document.querySelector("#stageSendQuoteDialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "stageSendQuoteDialog";
    dialog.className = "stage-dialog";
    dialog.innerHTML = `<div class="stage-dialog-card"><div class="stage-dialog-head"><div><h2>Send quote</h2><p>Check the real quote data and choose the email address.</p></div><button class="icon-btn" data-stage-close type="button" aria-label="Close">x</button></div><div class="stage-dialog-body"><section class="stage-dialog-panel"><div class="stage-form-grid"><label class="span-2">Send to email<input id="stageQuoteEmail" type="email"></label><label class="span-2">Subject<input id="stageQuoteSubject"></label><label class="span-2">Message<textarea id="stageQuoteMessage"></textarea></label></div><div class="stage-warning" id="stageQuoteWarning" hidden></div></section><section class="stage-dialog-panel"><strong>Quote preview</strong><div class="stage-preview"><div class="stage-preview-inner" id="stageQuotePreview"></div></div></section></div><div class="stage-dialog-actions"><button class="secondary" data-stage-close type="button">Cancel</button><button class="primary" id="stageQuoteSendBtn" type="button">Send quote</button></div></div>`;
    document.body.appendChild(dialog);
    dialog.querySelectorAll("[data-stage-close]").forEach((button) => button.addEventListener("click", () => dialog.close()));
    dialog.querySelector("#stageQuoteEmail")?.addEventListener("input", updateQuotePreview);
    dialog.querySelector("#stageQuoteMessage")?.addEventListener("input", updateQuotePreview);
    dialog.querySelector("#stageQuoteSubject")?.addEventListener("input", updateQuotePreview);
    dialog.querySelector("#stageQuoteSendBtn")?.addEventListener("click", sendCurrentQuote);
    return dialog;
  }

  function openSendQuote(id) {
    const quote = quoteById(id);
    if (!quote) return;
    const client = clientById(quote.clientId);
    const dialog = ensureSendQuoteDialog();
    dialog.dataset.quoteId = quote.id;
    dialog.querySelector("#stageQuoteEmail").value = client.email || "";
    dialog.querySelector("#stageQuoteSubject").value = `WeSet quote ${quoteRef(quote)}`;
    dialog.querySelector("#stageQuoteMessage").value = `Hello ${client.contact || ""},\n\nPlease find your WeSet quote attached.\n\nKind regards,\nWeSet`;
    updateQuotePreview();
    dialog.showModal();
  }

  function updateQuotePreview() {
    const dialog = document.querySelector("#stageSendQuoteDialog");
    if (!dialog) return;
    const quote = quoteById(dialog.dataset.quoteId);
    if (!quote) return;
    const email = dialog.querySelector("#stageQuoteEmail")?.value.trim() || "";
    const parts = quoteEmailHtml(quote, email);
    dialog.querySelector("#stageQuotePreview").innerHTML = parts.pdf;
    const warning = dialog.querySelector("#stageQuoteWarning");
    warning.hidden = Boolean(email);
    warning.textContent = email ? "" : "Add the client email before sending.";
  }

  async function sendCurrentQuote() {
    const dialog = document.querySelector("#stageSendQuoteDialog");
    const quote = quoteById(dialog?.dataset.quoteId);
    if (!quote) return;
    const email = dialog.querySelector("#stageQuoteEmail")?.value.trim() || "";
    if (!email) return alert("Add the email address before sending the quote.");
    const subject = dialog.querySelector("#stageQuoteSubject")?.value.trim() || `WeSet quote ${quoteRef(quote)}`;
    const message = dialog.querySelector("#stageQuoteMessage")?.value.trim() || "Please find your quote attached.";
    const parts = quoteEmailHtml(quote, email);
    const button = dialog.querySelector("#stageQuoteSendBtn");
    const old = button.textContent;
    button.disabled = true;
    button.textContent = "Sending...";
    try {
      const documentPayload = documentEmailPayload("Quote", quote);
      await sendPayload({
        quoteId: quote.id,
        ...documentPayload,
        to: email,
        subject,
        html: documentPayload.html || parts.html,
        reference: quoteRef(quote),
        invoiceHtml: documentPayload.invoiceHtml || parts.pdf,
        emailMessage: message
      });
      recordQuoteSend(quote, email);
      if (typeof updateQuote === "function") updateQuote(quote.id, { status: "Sent" });
      dialog.close();
      alert(`Quote ${quoteRef(quote)} sent to ${email}.`);
    } catch (error) {
      alert(`Could not send quote yet: ${error.message || "Please check the email setup."}`);
    } finally {
      button.disabled = false;
      button.textContent = old;
    }
  }

  function ensureInvoiceDialog() {
    let dialog = document.querySelector("#stageInvoiceDialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "stageInvoiceDialog";
    dialog.className = "stage-dialog";
    dialog.innerHTML = `<div class="stage-dialog-card"><div class="stage-dialog-head"><div><h2>Create invoice</h2><p>Enter the real invoice details before it appears in reports.</p></div><button class="icon-btn" data-stage-close type="button" aria-label="Close">x</button></div><div class="stage-dialog-body"><section class="stage-dialog-panel"><div class="stage-form-grid"><label>Invoice number<input id="stageInvoiceNumber"></label><label>Invoice date<input id="stageInvoiceDate" type="date"></label><label>Due date<input id="stageInvoiceDueDate" type="date"></label><label>Terms<select id="stageInvoiceTerms"><option>Net 7</option><option selected>Net 15</option><option>Net 30</option><option>Due on receipt</option></select></label><label class="span-2">Send to email<input id="stageInvoiceEmail" type="email"></label><label class="span-2">Invoice notes<textarea id="stageInvoiceNotes"></textarea></label></div><div class="stage-warning" id="stageInvoiceWarning" hidden></div></section><section class="stage-dialog-panel"><strong>Invoice preview</strong><div class="stage-preview"><div class="stage-preview-inner" id="stageInvoicePreview"></div></div></section></div><div class="stage-dialog-actions"><button class="secondary" data-stage-close type="button">Cancel</button><button class="secondary" id="stageInvoiceSaveBtn" type="button">Save</button><button class="secondary" id="stageInvoicePrintBtn" type="button">Save and print PDF</button><button class="primary" id="stageInvoiceSendBtn" type="button">Save and send</button></div></div>`;
    document.body.appendChild(dialog);
    dialog.querySelectorAll("[data-stage-close]").forEach((button) => button.addEventListener("click", () => dialog.close()));
    ["#stageInvoiceNumber", "#stageInvoiceDate", "#stageInvoiceDueDate", "#stageInvoiceTerms", "#stageInvoiceEmail", "#stageInvoiceNotes"].forEach((selector) => dialog.querySelector(selector)?.addEventListener("input", updateInvoicePreview));
    dialog.querySelector("#stageInvoiceSaveBtn")?.addEventListener("click", () => saveCurrentInvoice("save"));
    dialog.querySelector("#stageInvoicePrintBtn")?.addEventListener("click", () => saveCurrentInvoice("print"));
    dialog.querySelector("#stageInvoiceSendBtn")?.addEventListener("click", () => saveCurrentInvoice("send"));
    return dialog;
  }

  function openInvoice(id) {
    const quote = quoteById(id);
    if (!quote) return;
    const client = clientById(quote.clientId);
    const existing = invoiceForQuote(quote.id);
    const dialog = ensureInvoiceDialog();
    dialog.dataset.quoteId = quote.id;
    dialog.querySelector("#stageInvoiceNumber").value = existing?.invoiceNumber || invoiceNumber(quote);
    dialog.querySelector("#stageInvoiceDate").value = String(existing?.createdAt || today()).slice(0, 10);
    dialog.querySelector("#stageInvoiceDueDate").value = existing?.dueDate || addDays(15);
    dialog.querySelector("#stageInvoiceTerms").value = existing?.terms || "Net 15";
    dialog.querySelector("#stageInvoiceEmail").value = client.email || "";
    dialog.querySelector("#stageInvoiceNotes").value = existing?.notes || "";
    updateInvoicePreview();
    dialog.showModal();
  }

  function currentInvoiceForm(dialog) {
    return {
      invoiceNumber: dialog.querySelector("#stageInvoiceNumber")?.value.trim() || "",
      invoiceDate: dialog.querySelector("#stageInvoiceDate")?.value || today(),
      dueDate: dialog.querySelector("#stageInvoiceDueDate")?.value || "",
      terms: dialog.querySelector("#stageInvoiceTerms")?.value || "Net 15",
      email: dialog.querySelector("#stageInvoiceEmail")?.value.trim() || "",
      notes: dialog.querySelector("#stageInvoiceNotes")?.value.trim() || ""
    };
  }

  function updateInvoicePreview() {
    const dialog = document.querySelector("#stageInvoiceDialog");
    if (!dialog) return;
    const quote = quoteById(dialog.dataset.quoteId);
    if (!quote) return;
    const form = currentInvoiceForm(dialog);
    const invoice = buildInvoiceFromForm(quote, form);
    invoice.html = invoiceHtml(quote, invoice, form.email);
    dialog.querySelector("#stageInvoicePreview").innerHTML = invoice.html;
    const warning = dialog.querySelector("#stageInvoiceWarning");
    warning.hidden = Boolean(form.invoiceNumber);
    warning.textContent = form.invoiceNumber ? "" : "Add an invoice number before saving.";
  }

  async function saveCurrentInvoice(mode) {
    const dialog = document.querySelector("#stageInvoiceDialog");
    const quote = quoteById(dialog?.dataset.quoteId);
    if (!quote) return;
    const form = currentInvoiceForm(dialog);
    if (!form.invoiceNumber) return alert("Add an invoice number before saving.");
    if (mode === "send" && !form.email) return alert("Add the email address before sending the invoice.");
    const invoice = buildInvoiceFromForm(quote, form);
    const button = mode === "send" ? dialog.querySelector("#stageInvoiceSendBtn") : mode === "print" ? dialog.querySelector("#stageInvoicePrintBtn") : dialog.querySelector("#stageInvoiceSaveBtn");
    const old = button.textContent;
    button.disabled = true;
    button.textContent = mode === "send" ? "Saving and sending..." : "Saving...";
    try {
      const saved = await persistInvoice(quote, invoice, form.email, mode === "send");
      if (mode === "send") {
        const documentPayload = documentEmailPayload("Invoice", quote);
        let documentText = replaceTextField(documentPayload.text, "REFERENCE", saved.invoiceNumber);
        documentText = replaceTextField(documentText, "DATE", String(saved.createdAt || today()).slice(0, 10));
        documentText = replaceTextField(documentText, "DUE_DATE", saved.dueDate || "");
        await sendPayload({
          quoteId: quote.id,
          ...documentPayload,
          to: form.email,
          subject: `WeSet invoice ${saved.invoiceNumber}`,
          text: documentText,
          reference: saved.invoiceNumber,
          invoiceHtml: saved.html
        });
        alert(`Invoice ${saved.invoiceNumber} saved and sent to ${form.email}.`);
      } else if (mode === "print") {
        alert(`Invoice ${saved.invoiceNumber} saved. The print window will open now.`);
        setTimeout(() => window.print(), 250);
      } else {
        alert(`Invoice ${saved.invoiceNumber} saved.`);
      }
      dialog.close();
    } catch (error) {
      alert(`Could not save invoice yet: ${error.message || "Please try again."}`);
    } finally {
      button.disabled = false;
      button.textContent = old;
    }
  }

  function replaceButtons() {
    document.querySelectorAll("[data-send-in-app]").forEach((button) => {
      button.dataset.stageSendQuote = button.dataset.sendInApp;
      button.removeAttribute("data-send-in-app");
      button.textContent = "Send quote";
      button.classList.add("primary");
    });
    document.querySelectorAll("[data-send-quote]").forEach((button) => {
      button.classList.add("stage-hidden");
      button.removeAttribute("data-send-quote");
    });
    document.querySelectorAll("[data-invoice-quote]").forEach((button) => {
      button.dataset.stageInvoiceQuote = button.dataset.invoiceQuote;
      button.removeAttribute("data-invoice-quote");
      const quote = quoteById(button.dataset.stageInvoiceQuote);
      button.textContent = invoiceForQuote(button.dataset.stageInvoiceQuote) ? "Open invoice" : "Create invoice";
      button.disabled = quote && !["Accepted", "Sent"].includes(quote.status || "Draft") && !invoiceForQuote(quote.id);
      if (button.disabled) button.title = "Mark the quote accepted before creating the invoice.";
    });
    document.querySelectorAll("[data-status]").forEach((button) => {
      const [quoteId, status] = String(button.dataset.status || "").split(":");
      const quote = quoteById(quoteId);
      const hasInvoice = Boolean(invoiceForQuote(quoteId));
      if (status === "Sent") button.remove();
      if (hasInvoice && ["Accepted", "Declined"].includes(status)) button.remove();
      if (status === "Accepted") button.textContent = "Mark accepted";
      if (status === "Declined") button.textContent = "Decline";
      if (quote?.status === status) button.remove();
    });
    document.querySelectorAll(".quote-card").forEach((card) => {
      if (card.querySelector(".stage-note")) return;
      const invoiceButton = card.querySelector("[data-stage-invoice-quote]");
      const quote = quoteById(invoiceButton?.dataset.stageInvoiceQuote || "");
      if (!quote) return;
      const note = document.createElement("p");
      note.className = "stage-note";
      note.textContent = invoiceForQuote(quote.id)
        ? "This quote has an invoice. Accepted/declined buttons are closed for this quote."
        : "Quote totals stay in pipeline only. Reports start when you create the real invoice.";
      (card.querySelector(".quote-record-actions") || card.querySelector(".card-actions") || card).appendChild(note);
    });
  }

  function scheduleTidy(delay = 0) {
    if (tidyQueued) return;
    tidyQueued = true;
    setTimeout(() => {
      tidyQueued = false;
      ensureStyles();
      replaceButtons();
    }, delay);
  }

  document.addEventListener("click", (event) => {
    const sendQuote = event.target.closest?.("[data-stage-send-quote]");
    const invoice = event.target.closest?.("[data-stage-invoice-quote]");
    if (sendQuote) {
      event.preventDefault();
      event.stopPropagation();
      openSendQuote(sendQuote.dataset.stageSendQuote);
    }
    if (invoice) {
      event.preventDefault();
      event.stopPropagation();
      const quote = quoteById(invoice.dataset.stageInvoiceQuote);
      if (quote && !["Accepted", "Sent"].includes(quote.status || "Draft") && !invoiceForQuote(quote.id)) {
        alert("Mark the quote accepted before creating an invoice. A quote is only pipeline until it is accepted.");
        return;
      }
      openInvoice(invoice.dataset.stageInvoiceQuote);
    }
    scheduleTidy(250);
  }, true);

  const oldRender = typeof render === "function" ? render : null;
  if (oldRender) render = function renderWithQuoteStages(...args) { const result = oldRender.apply(this, args); scheduleTidy(0); return result; };
  const oldRenderQuotes = typeof renderQuotes === "function" ? renderQuotes : null;
  if (oldRenderQuotes) renderQuotes = function renderQuotesWithQuoteStages(...args) { const result = oldRenderQuotes.apply(this, args); scheduleTidy(0); return result; };
  const observer = new MutationObserver(() => scheduleTidy(100));
  observer.observe(document.body, { childList: true, subtree: true });
  scheduleTidy(500);
})();


} catch (e) { console.warn("patch failed: quote-stage-workflow-fix.js", e); }
/* ---- quote-stage-strict-accepted-fix.js ---- */
try {
(() => {
  const STORE_KEYS = {
    quotes: "weset.quotes",
    invoices: "weset.invoices"
  };

  const readList = (key) => {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value : [];
    } catch (_) {
      return [];
    }
  };

  const normalizeStatus = (value) => String(value || "Draft").toLowerCase();

  const quoteById = (id) => readList(STORE_KEYS.quotes).find((quote) => String(quote.id) === String(id));

  const invoiceForQuote = (id) => {
    return readList(STORE_KEYS.invoices).find((invoice) => String(invoice.quote_id || invoice.quoteId) === String(id));
  };

  const setButtonState = (button, disabled, text, title) => {
    if (button.disabled !== disabled) button.disabled = disabled;
    if (text && button.textContent.trim() !== text) button.textContent = text;
    if ((button.title || "") !== (title || "")) button.title = title || "";
  };

  const enforceInvoiceStage = () => {
    document.querySelectorAll("[data-stage-invoice-quote]").forEach((button) => {
      const quoteId = button.dataset.stageInvoiceQuote;
      const quote = quoteById(quoteId);
      const invoice = invoiceForQuote(quoteId);
      if (!quote) return;

      if (invoice) {
        setButtonState(button, false, "Open invoice", "Open and amend this invoice.");
        return;
      }

      if (normalizeStatus(quote.status) !== "accepted") {
        setButtonState(button, true, "Create invoice", "Mark the quote accepted before creating an invoice.");
        return;
      }

      setButtonState(button, false, "Create invoice", "");
    });

    document.querySelectorAll("[data-status]").forEach((button) => {
      const action = button.dataset.status || "";
      const parts = action.split(":");
      if (parts.length < 2) return;
      const [quoteId, status] = parts;
      const hasInvoice = !!invoiceForQuote(quoteId);
      const normalized = normalizeStatus(status);

      if (normalized === "sent") {
        button.remove();
        return;
      }

      if (hasInvoice && ["accepted", "declined"].includes(normalized)) {
        button.remove();
      }
    });
  };

  const blockEarlyInvoiceCreation = (event) => {
    const button = event.target.closest?.("[data-stage-invoice-quote]");
    if (!button) return;

    const quoteId = button.dataset.stageInvoiceQuote;
    const quote = quoteById(quoteId);
    const invoice = invoiceForQuote(quoteId);
    if (!quote || invoice || normalizeStatus(quote.status) === "accepted") return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    enforceInvoiceStage();
    alert("Mark the quote as accepted before creating an invoice. Until then it stays as quote pipeline only, not real income in your reports.");
  };

  const schedule = (() => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(enforceInvoiceStage, 80);
    };
  })();

  window.addEventListener("click", blockEarlyInvoiceCreation, true);
  window.addEventListener("storage", schedule);
  document.addEventListener("click", schedule, true);

  const start = () => {
    enforceInvoiceStage();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-stage-invoice-quote", "data-status", "disabled", "title"]
    });
    setInterval(enforceInvoiceStage, 2500);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();

} catch (e) { console.warn("patch failed: quote-stage-strict-accepted-fix.js", e); }
/* ---- client-quote-workflow-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const paymentStoreKey = "weset.client.payments";
  const setupClientFlag = "weset.addClientFromQuote";

  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readJson(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function dateText(value) {
    if (!value) return "No date";
    if (typeof date === "function") return date(String(value).slice(0, 10));
    return String(value).slice(0, 10);
  }

  function quoteTotal(quote) {
    if (typeof quoteCosts === "function") return Number(quoteCosts(quote).total || 0);
    return (quote.items || []).reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitCost || item.unit_cost || 0), 0);
  }

  function getClientSafe(id) {
    if (typeof getClient === "function") return getClient(id);
    return (state.clients || []).find((client) => String(client.id) === String(id));
  }

  function ensureStyles() {
    if (document.querySelector("#clientQuoteWorkflowStyles")) return;
    const style = document.createElement("style");
    style.id = "clientQuoteWorkflowStyles";
    style.textContent = `
      .dashboard-quick-actions { align-items: center; background: #ffffff; border: 1px solid var(--line,#d9e0e1); border-radius: 8px; box-shadow: var(--shadow,0 18px 50px rgba(23,37,42,.08)); display: flex; gap: 12px; justify-content: space-between; margin: 0 0 18px; padding: 14px 16px; }
      .dashboard-quick-actions strong { display: block; font-size: 16px; }
      .dashboard-quick-actions .meta { margin-top: 3px; }
      .client-select-actions { align-items: end; display: grid; gap: 8px; grid-template-columns: minmax(0,1fr) auto; }
      .quote-field-note { color: var(--muted,#687478); font-size: 12px; font-weight: 600; margin: -2px 0 0; }
      .client-history-dialog { border: 0; border-radius: 10px; box-shadow: 0 24px 80px rgba(0,0,0,.22); max-height: calc(100vh - 18px); max-width: min(1180px, calc(100vw - 18px)); padding: 0; width: min(1180px, calc(100vw - 18px)); }
      .client-history-dialog::backdrop { background: rgba(10,31,34,.38); }
      .client-history-card { background: #fff; display: grid; gap: 14px; max-height: calc(100vh - 18px); overflow: auto; padding: 18px; }
      .client-history-grid { display: grid; gap: 12px; grid-template-columns: repeat(4, minmax(0,1fr)); }
      .client-history-stat { background: #f8fafb; border: 1px solid var(--line,#d9e0e1); border-radius: 8px; padding: 12px; }
      .client-history-stat span { color: var(--muted,#687478); display: block; font-size: 12px; font-weight: 800; text-transform: uppercase; }
      .client-history-stat strong { display: block; font-size: 20px; margin-top: 6px; }
      .client-history-section { border: 1px solid var(--line,#d9e0e1); border-radius: 8px; overflow: hidden; }
      .client-history-section h3 { background: #f8fafb; border-bottom: 1px solid var(--line,#d9e0e1); margin: 0; padding: 10px 12px; }
      .client-history-table { border-collapse: collapse; width: 100%; }
      .client-history-table th, .client-history-table td { border-bottom: 1px solid var(--line,#d9e0e1); padding: 10px; text-align: left; vertical-align: top; }
      .client-history-table th { color: var(--muted,#687478); font-size: 12px; text-transform: uppercase; }
      .client-row-actions { display: flex; flex-wrap: wrap; gap: 6px; }
      .client-row-actions button { min-height: 32px; padding: 6px 10px; }
      @media (max-width: 760px) { .dashboard-quick-actions, .client-select-actions { align-items: stretch; grid-template-columns: 1fr; flex-direction: column; } .client-history-grid { grid-template-columns: 1fr 1fr; } }
      @media (max-width: 520px) { .client-history-grid { grid-template-columns: 1fr; } }
    `;
    document.head.appendChild(style);
  }

  function openQuotesForClient(clientId = "") {
    if (typeof switchView === "function") switchView("quotes");
    setTimeout(() => {
      const select = document.querySelector("#quoteClient");
      if (select && clientId) {
        select.value = clientId;
        if (typeof getClient === "function" && typeof fillAddressFromText === "function") fillAddressFromText(getClient(clientId).site || "");
      }
      document.querySelector("#quoteForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }

  function addDashboardQuoteButton() {
    const dashboard = document.querySelector("#dashboardView");
    const metrics = document.querySelector("#metrics");
    if (!dashboard || !metrics || document.querySelector("#dashboardCreateQuoteAction")) return;
    const action = document.createElement("div");
    action.id = "dashboardCreateQuoteAction";
    action.className = "dashboard-quick-actions";
    action.innerHTML = `<div><strong>Create a new quote</strong><p class="meta">Start a quote from the dashboard, choose the client, add items, then save it to the quote pipeline.</p></div><button class="primary" id="dashboardNewQuoteBtn" type="button">Create quote</button>`;
    metrics.insertAdjacentElement("afterend", action);
    action.querySelector("#dashboardNewQuoteBtn")?.addEventListener("click", () => openQuotesForClient());
  }

  function improveQuoteClientSelector() {
    const select = document.querySelector("#quoteClient");
    if (!select || select.closest(".client-select-actions")) return;
    const label = select.closest("label");
    if (!label) return;
    const wrapper = document.createElement("div");
    wrapper.className = "client-select-actions";
    label.parentNode.insertBefore(wrapper, label);
    wrapper.appendChild(label);
    const button = document.createElement("button");
    button.className = "secondary";
    button.id = "quoteAddClientBtn";
    button.type = "button";
    button.textContent = "Add client";
    wrapper.appendChild(button);
    button.addEventListener("click", () => {
      sessionStorage.setItem(setupClientFlag, "1");
      if (typeof openClientDialog === "function") openClientDialog();
      else document.querySelector("#newClientBtn")?.click();
    });
  }

  function renameAreaCount() {
    const input = document.querySelector("#roomCount");
    const label = input?.closest("label");
    if (!input || !label || label.dataset.areaLabelFixed === "1") return;
    const textNode = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (textNode) textNode.textContent = "Areas or rooms to set up";
    else label.insertBefore(document.createTextNode("Areas or rooms to set up"), input);
    const note = document.createElement("p");
    note.className = "quote-field-note";
    note.textContent = "This records how many separate rooms, areas, or zones the setup covers.";
    input.insertAdjacentElement("afterend", note);
    label.dataset.areaLabelFixed = "1";
  }

  function selectNewestClientAfterSave() {
    const form = document.querySelector("#clientForm");
    if (!form || form.dataset.quoteClientHooked === "1") return;
    form.dataset.quoteClientHooked = "1";
    form.addEventListener("submit", () => {
      if (sessionStorage.getItem(setupClientFlag) !== "1") return;
      setTimeout(() => {
        sessionStorage.removeItem(setupClientFlag);
        if (typeof switchView === "function") switchView("quotes");
        const select = document.querySelector("#quoteClient");
        const newest = (state.clients || [])[state.clients.length - 1];
        if (select && newest?.id) {
          if (![...select.options].some((option) => option.value === newest.id) && typeof renderClientSelect === "function") renderClientSelect();
          select.value = newest.id;
          if (typeof fillAddressFromText === "function") fillAddressFromText(newest.site || "");
        }
      }, 650);
    }, true);
  }

  function clientInvoices(clientId) {
    const quotes = (state.quotes || []).filter((quote) => String(quote.clientId) === String(clientId));
    const quoteIds = new Set(quotes.map((quote) => String(quote.id)));
    return readJson(invoiceStoreKey, []).filter((invoice) => String(invoice.clientId || invoice.client_id) === String(clientId) || quoteIds.has(String(invoice.quoteId || invoice.quote_id)));
  }

  function clientPayments(clientId) {
    const invoiceNumbers = new Set(clientInvoices(clientId).map((invoice) => invoice.invoiceNumber || invoice.invoice_number || invoice.id));
    return readJson(paymentStoreKey, []).filter((payment) => String(payment.clientId || payment.client_id) === String(clientId) || invoiceNumbers.has(payment.invoiceNumber || payment.invoice_number));
  }

  function statusBadge(status) {
    const cls = String(status || "").replaceAll(" ", "-");
    return `<span class="badge ${esc(cls)}">${esc(status || "Unknown")}</span>`;
  }

  function openClientHistory(clientId) {
    const client = getClientSafe(clientId);
    if (!client) return alert("Client was not found.");
    const quotes = (state.quotes || []).filter((quote) => String(quote.clientId) === String(clientId));
    const invoices = clientInvoices(clientId);
    const payments = clientPayments(clientId);
    const accepted = quotes.filter((quote) => quote.status === "Accepted").length;
    const pending = quotes.filter((quote) => ["Draft", "Sent"].includes(quote.status)).length;
    const scheduled = quotes.filter((quote) => ["Scheduled", "In progress"].includes(quote.installStatus)).length;
    const sentInvoices = invoices.filter((invoice) => ["Sent", "Paid", "Part paid"].includes(invoice.status)).length;
    let dialog = document.querySelector("#clientHistoryDialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "clientHistoryDialog";
      dialog.className = "client-history-dialog";
      dialog.innerHTML = `<div class="client-history-card"><div class="panel-head"><div><h2 id="clientHistoryTitle">Client history</h2><p class="meta" id="clientHistoryMeta"></p></div><button class="icon-btn" id="closeClientHistoryBtn" type="button" aria-label="Close">x</button></div><div id="clientHistoryBody"></div></div>`;
      document.body.appendChild(dialog);
      dialog.querySelector("#closeClientHistoryBtn")?.addEventListener("click", () => dialog.close());
    }
    dialog.querySelector("#clientHistoryTitle").textContent = client.company || "Client history";
    dialog.querySelector("#clientHistoryMeta").textContent = [client.contact, client.email, client.phone, client.site].filter(Boolean).join(" | ");
    dialog.querySelector("#clientHistoryBody").innerHTML = `
      <div class="client-history-grid">
        <div class="client-history-stat"><span>Pending quotes</span><strong>${pending}</strong></div>
        <div class="client-history-stat"><span>Accepted quotes</span><strong>${accepted}</strong></div>
        <div class="client-history-stat"><span>Scheduled setups</span><strong>${scheduled}</strong></div>
        <div class="client-history-stat"><span>Payments received</span><strong>${moneyText(payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0))}</strong></div>
      </div>
      <section class="client-history-section"><h3>Quotes and setup work</h3><div class="table-wrap"><table class="client-history-table"><thead><tr><th>Quote</th><th>Status</th><th>Setup</th><th>Required</th><th>Total</th></tr></thead><tbody>${quotes.map((quote) => `<tr><td>${esc(quote.id)}</td><td>${statusBadge(quote.status)}</td><td>${statusBadge(quote.installStatus || "Not scheduled")}<p class="meta">${esc(quote.premises || "No setup address")}</p></td><td>${dateText(quote.requiredDate)}</td><td><strong>${moneyText(quoteTotal(quote))}</strong></td></tr>`).join("") || `<tr><td colspan="5"><div class="empty">No quotes for this client yet.</div></td></tr>`}</tbody></table></div></section>
      <section class="client-history-section"><h3>Invoices</h3><div class="table-wrap"><table class="client-history-table"><thead><tr><th>Invoice</th><th>Status</th><th>Quote</th><th>Created</th><th>Total</th></tr></thead><tbody>${invoices.map((invoice) => `<tr><td>${esc(invoice.invoiceNumber || invoice.invoice_number || invoice.id)}</td><td>${statusBadge(invoice.status)}</td><td>${esc(invoice.quoteId || invoice.quote_id || "")}</td><td>${dateText(invoice.createdAt || invoice.created_at)}</td><td><strong>${moneyText(invoice.total)}</strong></td></tr>`).join("") || `<tr><td colspan="5"><div class="empty">No invoices created for this client yet.</div></td></tr>`}</tbody></table></div></section>
      <section class="client-history-section"><h3>Payments</h3><div class="table-wrap"><table class="client-history-table"><thead><tr><th>Date</th><th>Invoice</th><th>Method</th><th>Reference</th><th>Amount</th></tr></thead><tbody>${payments.map((payment) => `<tr><td>${dateText(payment.date)}</td><td>${esc(payment.invoiceNumber || payment.invoice_number || "")}</td><td>${esc(payment.method || "")}</td><td>${esc(payment.reference || payment.notes || "")}</td><td><strong>${moneyText(payment.amount)}</strong></td></tr>`).join("") || `<tr><td colspan="5"><div class="empty">No payments recorded for this client yet.</div></td></tr>`}</tbody></table></div></section>
      <div class="dialog-actions"><button class="primary" data-history-new-quote="${esc(clientId)}" type="button">Create quote for this client</button></div>
    `;
    dialog.querySelector("[data-history-new-quote]")?.addEventListener("click", () => { dialog.close(); openQuotesForClient(clientId); });
    dialog.showModal();
  }

  function addClientHistoryButtons() {
    document.querySelectorAll("[data-new-quote]").forEach((quoteButton) => {
      const clientId = quoteButton.dataset.newQuote;
      const cell = quoteButton.closest("td") || quoteButton.parentElement;
      if (!cell || cell.querySelector(`[data-client-history="${CSS.escape(clientId)}"]`)) return;
      cell.classList.add("client-row-actions");
      const history = document.createElement("button");
      history.className = "ghost";
      history.type = "button";
      history.dataset.clientHistory = clientId;
      history.textContent = "History";
      cell.appendChild(history);
    });
  }

  document.addEventListener("click", (event) => {
    const historyButton = event.target.closest?.("[data-client-history]");
    if (historyButton) {
      event.preventDefault();
      event.stopPropagation();
      openClientHistory(historyButton.dataset.clientHistory);
    }
  }, true);

  const oldRenderDashboard = typeof renderDashboard === "function" ? renderDashboard : null;
  if (oldRenderDashboard) renderDashboard = function renderDashboardWithQuoteAction() { oldRenderDashboard(); addDashboardQuoteButton(); };

  const oldRenderClients = typeof renderClients === "function" ? renderClients : null;
  if (oldRenderClients) renderClients = function renderClientsWithHistory() { oldRenderClients(); addClientHistoryButtons(); };

  ensureStyles();
  setInterval(() => {
    addDashboardQuoteButton();
    improveQuoteClientSelector();
    renameAreaCount();
    selectNewestClientAfterSave();
    addClientHistoryButtons();
  }, 1000);
  setTimeout(() => {
    addDashboardQuoteButton();
    improveQuoteClientSelector();
    renameAreaCount();
    selectNewestClientAfterSave();
    addClientHistoryButtons();
  }, 250);

  window.wesetOpenClientHistory = openClientHistory;
})();

} catch (e) { console.warn("patch failed: client-quote-workflow-fix.js", e); }
/* ---- client-payments-fix.js ---- */
try {
(() => {
  const paymentStoreKey = "weset.client.payments";
  const invoiceStoreKey = "weset.invoices";
  const expenseVatStoreKey = "weset.expense.vat.records";
  const vatPaymentStoreKey = "weset.vat.payments";
  let paymentSaveNotice = "";

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function numberText(value) {
    return new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function dateValue(value) {
    return String(value || "").slice(0, 10);
  }

  function dateText(value) {
    const raw = dateValue(value);
    if (!raw) return "No date";
    if (typeof formatDate === "function") return formatDate(raw);
    if (typeof date === "function") return date(raw);
    return raw;
  }

  function clientById(id) {
    if (typeof getClient === "function") return getClient(id);
    return (state.clients || []).find((client) => String(client.id) === String(id)) || { company: "Client", contact: "" };
  }

  function invoiceRows() {
    return readJson(invoiceStoreKey, []).map((invoice) => ({
      invoiceNumber: invoice.invoiceNumber || invoice.invoice_number || invoice.id || "Invoice",
      quoteId: invoice.quoteId || invoice.quote_id || "",
      clientId: invoice.clientId || invoice.client_id || "",
      status: invoice.status || "Created",
      subtotal: Number(invoice.subtotal || 0),
      vatAmount: Number(invoice.vatAmount ?? invoice.vat_amount ?? 0),
      total: Number(invoice.total || 0),
      html: invoice.html || invoice.invoice_html || "",
      createdAt: invoice.createdAt || invoice.created_at || "",
      sentAt: invoice.sentAt || invoice.sent_at || "",
      paidAt: invoice.paidAt || invoice.paid_at || ""
    }));
  }

  function displayInvoiceNumber(invoice) {
    const current = invoice.invoiceNumber || invoice.invoice_number || invoice.id || "";
    const quoteId = invoice.quoteId || invoice.quote_id || "";
    const looksRaw = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(current || "")) || /^INV-[0-9a-f-]{20,}$/i.test(String(current || ""));
    if (looksRaw && quoteId && typeof window.wesetInvoiceReferenceForQuote === "function") return window.wesetInvoiceReferenceForQuote(quoteId);
    return current || "Invoice";
  }

  function saveInvoiceRows(invoices) {
    writeJson(invoiceStoreKey, invoices);
  }

  function payments() {
    return readJson(paymentStoreKey, []).map((payment) => ({
      id: payment.id || crypto.randomUUID(),
      date: payment.date || payment.payment_date || today(),
      clientId: payment.clientId || payment.client_id || "",
      invoiceNumber: payment.invoiceNumber || payment.invoice_number || "",
      amount: Number(payment.amount || 0),
      method: payment.method || "Bank transfer",
      reference: payment.reference || "",
      notes: payment.notes || ""
    }));
  }

  function savePayments(rows) {
    writeJson(paymentStoreKey, rows);
  }

  function invoicePaidAmount(invoiceNumber) {
    return payments().filter((payment) => payment.invoiceNumber === invoiceNumber).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  }

  function invoiceBalance(invoice) {
    return Number(invoice.total || 0) - invoicePaidAmount(invoice.invoiceNumber);
  }

  function saveLocalInvoiceStatus(invoiceNumber, status) {
    const invoices = invoiceRows().map((invoice) => invoice.invoiceNumber === invoiceNumber ? { ...invoice, status, paidAt: status === "Paid" ? new Date().toISOString() : invoice.paidAt } : invoice);
    saveInvoiceRows(invoices);
  }

  async function patchSupabaseInvoiceStatus(invoiceNumber, status) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(invoiceNumber)}`, { method: "PATCH", body: { status } });
  }

  async function savePaymentToSupabase(payment) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return { saved: false, reason: "not signed in" };
    try {
      await sbRequest("client_payments", {
        method: "POST",
        body: {
          payment_date: payment.date,
          client_id: payment.clientId || null,
          invoice_number: payment.invoiceNumber || null,
          amount: payment.amount,
          method: payment.method,
          reference: payment.reference,
          notes: payment.notes
        }
      });
      return { saved: true };
    } catch (error) {
      return { saved: false, reason: error.message || "create the client_payments table in Supabase" };
    }
  }

  function ensureStyles() {
    if (document.querySelector("#clientPaymentsFixStyles")) return;
    const style = document.createElement("style");
    style.id = "clientPaymentsFixStyles";
    style.textContent = `
      .client-payments-panel { margin-top: 14px; }
      .client-payment-form { display: grid; gap: 10px; grid-template-columns: repeat(4, minmax(130px, 1fr)); }
      .client-payment-form label { min-width: 0; }
      .client-payment-form input, .client-payment-form select { min-width: 0; width: 100%; }
      .client-payment-form .span-2 { grid-column: span 2; }
      .client-payment-form .span-4 { grid-column: 1 / -1; }
      .payment-summary-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); margin: 12px 0; }
      .payment-card { background: #f8fbfa; border: 1px solid var(--line, #d9e0e1); border-radius: 8px; display: grid; gap: 4px; min-height: 68px; padding: 10px; }
      .payment-card span { color: var(--muted, #687478); font-size: 12px; font-weight: 800; }
      .payment-card strong { align-self: end; font-size: 18px; line-height: 1.15; overflow-wrap: anywhere; }
      .payment-card.is-good { background: #e4f2ed; border-color: rgba(57, 181, 74, .3); }
      .payment-card.is-warn { background: #fff7ed; border-color: #fed7aa; }
      .client-payment-note { background: #eef5f4; border: 1px solid #d9e0e1; border-radius: 8px; color: #145c58; display: none; font-weight: 700; line-height: 1.35; margin-top: 10px; padding: 9px 10px; }
      .client-payment-note.is-visible { display: block; }
      .client-payment-note.is-warn { background: #fff7ed; border-color: #fed7aa; color: #7c2d12; }
      .payment-row-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
      .payment-row-actions button, .invoice-row-actions [data-record-invoice-payment] { border-radius: 7px !important; min-height: 34px; padding: 7px 10px !important; white-space: nowrap !important; }
      @media (max-width: 900px) { .client-payment-form { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (max-width: 620px) { .client-payment-form { grid-template-columns: 1fr; } .client-payment-form .span-2, .client-payment-form .span-4 { grid-column: 1; } .payment-row-actions { justify-content: flex-start; } }
    `;
    document.head.appendChild(style);
  }

  function ensurePanel() {
    const accounting = document.querySelector("#accountingView");
    if (!accounting || document.querySelector("#clientPaymentsPanel")) return;
    const panel = document.createElement("section");
    panel.className = "panel client-payments-panel";
    panel.id = "clientPaymentsPanel";
    panel.innerHTML = `
      <div class="panel-head"><div><h2>Client payments</h2><p class="meta">Record money received from clients and link it to an invoice when possible.</p></div><button class="secondary" id="exportClientPaymentsBtn" type="button">Export payments</button></div>
      <form class="client-payment-form" id="clientPaymentForm">
        <label>Date<input id="clientPaymentDate" type="date" required></label>
        <label>Client<select id="clientPaymentClient"></select></label>
        <label class="span-2">Invoice<select id="clientPaymentInvoice"></select></label>
        <label>Amount received<input id="clientPaymentAmount" type="number" step="0.01" required placeholder="0.00"></label>
        <label>Method<select id="clientPaymentMethod"><option>Bank transfer</option><option>Card</option><option>Cash</option><option>Cheque</option><option>Other</option></select></label>
        <label class="span-2">Reference<input id="clientPaymentReference" placeholder="Bank ref, receipt, note"></label>
        <label class="span-4">Notes<input id="clientPaymentNotes" placeholder="Optional payment note"></label>
        <button class="primary span-4" type="submit">Record payment</button>
      </form>
      <div class="client-payment-note" id="clientPaymentNotice"></div>
      <div class="payment-summary-grid" id="clientPaymentSummary"></div>
      <div class="report-table-wrap"><table><thead><tr><th>Date</th><th>Client</th><th>Invoice</th><th>Method</th><th>Reference</th><th>Amount</th><th></th></tr></thead><tbody id="clientPaymentsTable"></tbody></table></div>
    `;
    const reports = document.querySelector("#accountingReportsPanel");
    if (reports) reports.insertAdjacentElement("afterend", panel);
    else accounting.appendChild(panel);
    document.querySelector("#clientPaymentDate").value = today();
    document.querySelector("#clientPaymentForm")?.addEventListener("submit", recordPayment);
    document.querySelector("#clientPaymentInvoice")?.addEventListener("change", fillPaymentFromInvoice);
    document.querySelector("#clientPaymentClient")?.addEventListener("change", renderPaymentInvoiceOptions);
    document.querySelector("#exportClientPaymentsBtn")?.addEventListener("click", exportPayments);
  }

  function renderPaymentClientOptions() {
    const select = document.querySelector("#clientPaymentClient");
    if (!select) return;
    const current = select.value;
    select.innerHTML = `<option value="">Choose client</option>` + (state.clients || []).map((client) => `<option value="${escapeHtml(client.id)}">${escapeHtml(client.company || client.contact || client.email || "Client")}</option>`).join("");
    if ([...select.options].some((option) => option.value === current)) select.value = current;
  }

  function renderPaymentInvoiceOptions() {
    const select = document.querySelector("#clientPaymentInvoice");
    if (!select) return;
    const clientId = document.querySelector("#clientPaymentClient")?.value || "";
    const current = select.value;
    const invoices = invoiceRows().filter((invoice) => !clientId || invoice.clientId === clientId);
    select.innerHTML = `<option value="">No invoice / general payment</option>` + invoices.map((invoice) => {
      const balance = invoiceBalance(invoice);
      const label = `${displayInvoiceNumber(invoice)} - ${moneyText(balance)} outstanding`;
      return `<option value="${escapeHtml(invoice.invoiceNumber)}" data-client="${escapeHtml(invoice.clientId)}" data-balance="${Number(balance || 0)}">${escapeHtml(label)}</option>`;
    }).join("");
    if ([...select.options].some((option) => option.value === current)) select.value = current;
  }

  function fillPaymentFromInvoice() {
    const select = document.querySelector("#clientPaymentInvoice");
    const selected = select?.selectedOptions?.[0];
    if (!selected || !selected.value) return;
    const clientId = selected.dataset.client || "";
    const balance = Number(selected.dataset.balance || 0);
    if (clientId) document.querySelector("#clientPaymentClient").value = clientId;
    if (Number.isFinite(balance)) document.querySelector("#clientPaymentAmount").value = balance.toFixed(2);
  }

  function prefillFromInvoice(invoiceNumber) {
    const invoice = invoiceRows().find((entry) => entry.invoiceNumber === invoiceNumber);
    if (!invoice) return;
    ensurePanel();
    document.querySelector("[data-accounting-section='actions']")?.click();
    renderPaymentClientOptions();
    document.querySelector("#clientPaymentClient").value = invoice.clientId || "";
    renderPaymentInvoiceOptions();
    document.querySelector("#clientPaymentInvoice").value = invoice.invoiceNumber;
    document.querySelector("#clientPaymentAmount").value = Math.max(0, invoiceBalance(invoice)).toFixed(2);
    document.querySelector("#clientPaymentDate").value = today();
    document.querySelector("#clientPaymentsPanel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function recordPayment(event) {
    event.preventDefault();
    const payment = {
      id: crypto.randomUUID(),
      date: document.querySelector("#clientPaymentDate").value || today(),
      clientId: document.querySelector("#clientPaymentClient").value || "",
      invoiceNumber: document.querySelector("#clientPaymentInvoice").value || "",
      amount: Number(document.querySelector("#clientPaymentAmount").value || 0),
      method: document.querySelector("#clientPaymentMethod").value || "Bank transfer",
      reference: document.querySelector("#clientPaymentReference").value.trim(),
      notes: document.querySelector("#clientPaymentNotes").value.trim()
    };
    if (!payment.clientId && !payment.invoiceNumber) return showPaymentNotice("Choose a client or invoice before recording the payment.", true);
    if (!Number.isFinite(payment.amount) || payment.amount === 0) return showPaymentNotice("Enter the amount received. Use a negative amount only for a refund or correction.", true);
    savePayments([payment, ...payments()]);
    const invoice = invoiceRows().find((entry) => entry.invoiceNumber === payment.invoiceNumber);
    if (invoice && invoiceBalance(invoice) <= 0.005) {
      saveLocalInvoiceStatus(invoice.invoiceNumber, "Paid");
      patchSupabaseInvoiceStatus(invoice.invoiceNumber, "Paid").catch(() => {});
    }
    const supabase = await savePaymentToSupabase(payment);
    paymentSaveNotice = supabase.saved ? "Payment saved in the app and Supabase." : `Payment saved in the app. Supabase did not save it yet: ${supabase.reason}.`;
    document.querySelector("#clientPaymentForm")?.reset();
    document.querySelector("#clientPaymentDate").value = today();
    renderPayments();
    if (typeof renderAccounting === "function") setTimeout(renderAccounting, 0);
  }

  function deletePayment(id) {
    if (!confirm("Delete this payment record?")) return;
    savePayments(payments().filter((payment) => payment.id !== id));
    paymentSaveNotice = "Payment deleted in this app.";
    renderPayments();
    if (typeof renderAccounting === "function") setTimeout(renderAccounting, 0);
  }

  function showPaymentNotice(message, warn = false) {
    const notice = document.querySelector("#clientPaymentNotice");
    if (!notice) return;
    notice.textContent = message;
    notice.classList.toggle("is-visible", Boolean(message));
    notice.classList.toggle("is-warn", Boolean(warn));
  }

  function paymentTotals() {
    const rows = payments();
    const totalReceived = rows.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const invoices = invoiceRows().filter((invoice) => invoice.status !== "Cancelled");
    const invoiceTotal = invoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0);
    const allocated = rows.filter((payment) => payment.invoiceNumber).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const outstanding = invoices.reduce((sum, invoice) => sum + Math.max(0, invoiceBalance(invoice)), 0);
    return { totalReceived, invoiceTotal, allocated, outstanding };
  }

  function renderPaymentSummary() {
    const node = document.querySelector("#clientPaymentSummary");
    if (!node) return;
    const totals = paymentTotals();
    node.innerHTML = [["Client payments", totals.totalReceived, "is-good"], ["Allocated to invoices", totals.allocated], ["Invoice value", totals.invoiceTotal], ["Outstanding", totals.outstanding, totals.outstanding > 0 ? "is-warn" : "is-good"]]
      .map(([label, value, className]) => `<article class="payment-card ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></article>`).join("");
  }

  function renderPaymentTable() {
    const tbody = document.querySelector("#clientPaymentsTable");
    if (!tbody) return;
    tbody.innerHTML = payments().sort((a, b) => String(b.date).localeCompare(String(a.date))).map((payment) => {
      const client = clientById(payment.clientId);
      const invoice = invoiceRows().find((entry) => entry.invoiceNumber === payment.invoiceNumber);
      return `<tr><td>${dateText(payment.date)}</td><td>${escapeHtml(client.company || client.contact || "Client")}</td><td>${escapeHtml(invoice ? displayInvoiceNumber(invoice) : payment.invoiceNumber || "General")}</td><td>${escapeHtml(payment.method)}</td><td>${escapeHtml(payment.reference || payment.notes || "")}</td><td><strong>${moneyText(payment.amount)}</strong></td><td><div class="payment-row-actions"><button class="ghost danger" data-delete-client-payment="${escapeHtml(payment.id)}" type="button">Delete</button></div></td></tr>`;
    }).join("") || `<tr><td colspan="7"><div class="empty">No client payments recorded yet.</div></td></tr>`;
  }

  function enhanceInvoiceRows() {
    document.querySelectorAll(".invoice-row-actions").forEach((actions) => {
      const viewButton = actions.querySelector("[data-view-live-invoice]");
      if (!viewButton || actions.querySelector("[data-record-invoice-payment]")) return;
      const button = document.createElement("button");
      button.className = "secondary";
      button.type = "button";
      button.dataset.recordInvoicePayment = viewButton.dataset.viewLiveInvoice || "";
      button.textContent = "Payment";
      actions.insertBefore(button, actions.firstChild);
    });
  }

  function renderPayments() {
    ensureStyles();
    ensurePanel();
    renderPaymentClientOptions();
    renderPaymentInvoiceOptions();
    renderPaymentSummary();
    renderPaymentTable();
    enhanceInvoiceRows();
    showPaymentNotice(paymentSaveNotice, /did not save|choose|enter/i.test(paymentSaveNotice));
  }

  function reportFilters() {
    return {
      from: document.querySelector("#reportFromDate")?.value || "",
      to: document.querySelector("#reportToDate")?.value || "",
      category: document.querySelector("#reportCategoryFilter")?.value || "all"
    };
  }

  function inReportPeriod(value, filters) {
    const raw = dateValue(value);
    if (!raw) return true;
    if (filters.from && raw < filters.from) return false;
    if (filters.to && raw > filters.to) return false;
    return true;
  }

  function paymentReportTotals() {
    const filters = reportFilters();
    const invoices = invoiceRows().filter((invoice) => invoice.status !== "Cancelled" && (!filters.category || ["all", "Sales", "VAT"].includes(filters.category)));
    const periodPayments = payments().filter((payment) => inReportPeriod(payment.date, filters));
    const allPayments = payments();
    const cashReceived = periodPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const outstanding = invoices.reduce((sum, invoice) => sum + Math.max(0, Number(invoice.total || 0) - allPayments.filter((payment) => payment.invoiceNumber === invoice.invoiceNumber).reduce((paid, payment) => paid + Number(payment.amount || 0), 0)), 0);
    return { cashReceived, outstanding };
  }

  function enhanceReportsWithPayments() {
    const totals = paymentReportTotals();
    const summary = document.querySelector("#accountingReportSummary");
    if (summary && !summary.querySelector("[data-payment-card='cash']")) {
      summary.insertAdjacentHTML("beforeend", `<article class="report-mini-card is-total" data-payment-card="cash"><span>Cash received</span><strong>${moneyText(totals.cashReceived)}</strong></article><article class="report-mini-card ${totals.outstanding > 0 ? "is-total" : ""}" data-payment-card="ar"><span>Outstanding invoices</span><strong>${moneyText(totals.outstanding)}</strong></article>`);
    } else if (summary) {
      const cash = summary.querySelector("[data-payment-card='cash'] strong");
      const ar = summary.querySelector("[data-payment-card='ar'] strong");
      if (cash) cash.textContent = moneyText(totals.cashReceived);
      if (ar) ar.textContent = moneyText(totals.outstanding);
    }
    const balance = document.querySelector("#balanceSheetReport");
    if (balance) {
      const cashLine = [...balance.querySelectorAll(".report-line span")].find((span) => span.textContent === "Cash from paid invoices")?.parentElement;
      const arLine = [...balance.querySelectorAll(".report-line span")].find((span) => span.textContent === "Accounts receivable")?.parentElement;
      if (cashLine?.querySelector("strong")) cashLine.querySelector("strong").textContent = moneyText(totals.cashReceived);
      if (arLine?.querySelector("strong")) arLine.querySelector("strong").textContent = moneyText(totals.outstanding);
    }
  }

  function exportPayments() {
    downloadCsv(`weset-client-payments-${today()}.csv`, [["Date", "Client", "Invoice", "Method", "Reference", "Notes", "Amount"], ...payments().map((payment) => [payment.date, clientById(payment.clientId).company || "Client", payment.invoiceNumber || "General", payment.method, payment.reference, payment.notes, numberText(payment.amount)])]);
  }

  function downloadCsv(filename, rows) {
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function refresh() {
    renderPayments();
    enhanceReportsWithPayments();
  }

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) renderAccounting = function renderAccountingWithClientPayments() { oldRenderAccounting(); setTimeout(refresh, 0); };

  document.addEventListener("click", (event) => {
    const recordButton = event.target.closest?.("[data-record-invoice-payment]");
    const deleteButton = event.target.closest?.("[data-delete-client-payment]");
    if (recordButton) { event.preventDefault(); prefillFromInvoice(recordButton.dataset.recordInvoicePayment); }
    if (deleteButton) { event.preventDefault(); deletePayment(deleteButton.dataset.deleteClientPayment); }
    setTimeout(refresh, 250);
  }, true);

  document.addEventListener("change", (event) => {
    if (event.target?.matches?.("#reportFromDate, #reportToDate, #reportCategoryFilter")) setTimeout(enhanceReportsWithPayments, 50);
  }, true);

  setInterval(() => { enhanceInvoiceRows(); enhanceReportsWithPayments(); }, 1500);
  refresh();
})();

} catch (e) { console.warn("patch failed: client-payments-fix.js", e); }
/* ---- business-chain-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const paymentStoreKey = "weset.client.payments";
  const quoteSendStoreKey = "weset.quote.sends";
  let refreshQueued = false;

  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readJson(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function quoteTotal(quote) {
    if (typeof window.wesetQuoteTotals === "function") return Number(window.wesetQuoteTotals(quote).total || 0);
    if (typeof quoteCosts === "function") return Number(quoteCosts(quote).total || 0);
    return (quote.items || []).reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitCost || item.unit_cost || 0), 0);
  }

  function invoiceNumberOf(invoice) {
    return invoice.invoiceNumber || invoice.invoice_number || invoice.id || "";
  }

  function normalizeInvoice(invoice) {
    const number = invoiceNumberOf(invoice);
    return {
      ...invoice,
      id: invoice.id || number,
      invoiceNumber: number,
      quoteId: invoice.quoteId || invoice.quote_id || "",
      clientId: invoice.clientId || invoice.client_id || "",
      status: invoice.status || "Unpaid",
      subtotal: Number(invoice.subtotal || 0),
      vatAmount: Number(invoice.vatAmount ?? invoice.vat_amount ?? 0),
      total: Number(invoice.total || 0),
      html: invoice.html || invoice.invoice_html || "",
      createdAt: invoice.createdAt || invoice.created_at || "",
      sentAt: invoice.sentAt || invoice.sent_at || "",
      paidAt: invoice.paidAt || invoice.paid_at || ""
    };
  }

  function normalizePayment(payment) {
    return {
      ...payment,
      id: payment.id || crypto.randomUUID(),
      date: payment.date || payment.payment_date || today(),
      clientId: payment.clientId || payment.client_id || "",
      invoiceNumber: payment.invoiceNumber || payment.invoice_number || "",
      amount: Number(payment.amount || 0),
      method: payment.method || "Bank transfer",
      reference: payment.reference || "",
      notes: payment.notes || ""
    };
  }

  function invoices() {
    const map = new Map();
    readJson(invoiceStoreKey, []).map(normalizeInvoice).filter((invoice) => invoice.invoiceNumber).forEach((invoice) => {
      const old = map.get(invoice.invoiceNumber) || {};
      map.set(invoice.invoiceNumber, {
        ...old,
        ...invoice,
        createdAt: old.createdAt || invoice.createdAt,
        sentAt: invoice.sentAt || old.sentAt,
        paidAt: invoice.paidAt || old.paidAt,
        html: invoice.html || old.html
      });
    });
    return [...map.values()];
  }

  function payments() {
    const byId = new Set();
    const byMeaning = new Set();
    const rows = [];
    readJson(paymentStoreKey, []).map(normalizePayment).forEach((payment) => {
      const meaning = [payment.invoiceNumber, payment.date, Number(payment.amount || 0).toFixed(2), payment.method, payment.reference, payment.notes].join("|");
      if (byId.has(payment.id) || byMeaning.has(meaning)) return;
      byId.add(payment.id);
      byMeaning.add(meaning);
      rows.push(payment);
    });
    return rows;
  }

  function saveInvoices(rows) {
    writeJson(invoiceStoreKey, rows);
  }

  function savePayments(rows) {
    writeJson(paymentStoreKey, rows);
  }

  function paymentsForInvoice(invoiceNumber) {
    return payments().filter((payment) => payment.invoiceNumber === invoiceNumber).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  }

  function statusFromPayments(invoice) {
    if (invoice.status === "Cancelled") return "Cancelled";
    const total = Number(invoice.total || 0);
    const paid = paymentsForInvoice(invoice.invoiceNumber);
    if (total && paid >= total - 0.005) return "Paid";
    if (paid > 0) return "Part paid";
    if (invoice.sentAt || invoice.status === "Sent") return "Sent";
    return "Unpaid";
  }

  function repairChain() {
    const repairedInvoices = invoices().map((invoice) => {
      const status = statusFromPayments(invoice);
      return { ...invoice, status, paidAt: status === "Paid" ? (invoice.paidAt || new Date().toISOString()) : "" };
    });
    saveInvoices(repairedInvoices);
    savePayments(payments());
  }

  function quoteStats() {
    const quotes = state.quotes || [];
    const activeQuotes = quotes.filter((quote) => quote.status !== "Declined");
    const draft = activeQuotes.filter((quote) => quote.status === "Draft");
    const sent = activeQuotes.filter((quote) => quote.status === "Sent");
    const accepted = activeQuotes.filter((quote) => quote.status === "Accepted");
    return {
      count: activeQuotes.length,
      total: activeQuotes.reduce((sum, quote) => sum + quoteTotal(quote), 0),
      draftTotal: draft.reduce((sum, quote) => sum + quoteTotal(quote), 0),
      sentTotal: sent.reduce((sum, quote) => sum + quoteTotal(quote), 0),
      acceptedTotal: accepted.reduce((sum, quote) => sum + quoteTotal(quote), 0),
      draftCount: draft.length,
      sentCount: sent.length,
      acceptedCount: accepted.length
    };
  }

  function invoiceStats() {
    const rows = invoices();
    const paid = rows.filter((invoice) => statusFromPayments(invoice) === "Paid");
    const open = rows.filter((invoice) => !["Paid", "Cancelled"].includes(statusFromPayments(invoice)));
    return {
      total: rows.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
      paid: paid.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
      outstanding: open.reduce((sum, invoice) => sum + Math.max(0, Number(invoice.total || 0) - paymentsForInvoice(invoice.invoiceNumber)), 0),
      count: rows.length,
      paidCount: paid.length,
      openCount: open.length
    };
  }

  function paymentStats() {
    const rows = payments();
    return { count: rows.length, total: rows.reduce((sum, payment) => sum + Number(payment.amount || 0), 0) };
  }

  function preserveScroll(work) {
    const x = window.scrollX;
    const y = window.scrollY;
    const result = work();
    requestAnimationFrame(() => window.scrollTo(x, y));
    return result;
  }

  function ensureStyles() {
    if (document.querySelector("#businessChainFixStyles")) return;
    const style = document.createElement("style");
    style.id = "businessChainFixStyles";
    style.textContent = `
      .business-chain-panel { margin-top: 14px; }
      .business-chain-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); }
      .business-chain-card { background: #f8fbfa; border: 1px solid var(--line,#d9e0e1); border-radius: 8px; min-height: 82px; padding: 12px; }
      .business-chain-card span { color: var(--muted,#687478); display: block; font-size: 12px; font-weight: 900; text-transform: uppercase; }
      .business-chain-card strong { display: block; font-size: 20px; line-height: 1.15; margin-top: 6px; overflow-wrap: anywhere; }
      .business-chain-card small { color: var(--muted,#687478); display: block; font-weight: 700; margin-top: 5px; }
      .business-chain-card.is-total { background: #e4f2ed; border-color: rgba(57,181,74,.32); }
      .business-chain-filter { align-items: end; display: grid; gap: 10px; grid-template-columns: minmax(220px, 1fr) auto auto; margin-top: 12px; }
      .business-chain-filter select, .business-chain-filter button { min-height: 38px; }
      .business-chain-note { background: #eef5f4; border: 1px solid var(--line,#d9e0e1); border-radius: 8px; color: #145c58; font-weight: 800; margin-top: 10px; padding: 9px 10px; }
      @media (max-width: 720px) { .business-chain-filter { grid-template-columns: 1fr; } }
    `;
    document.head.appendChild(style);
  }

  function ensureAccountingSummary() {
    const accounting = document.querySelector("#accountingView");
    if (!accounting) return null;
    let panel = document.querySelector("#businessChainSummaryPanel");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "businessChainSummaryPanel";
      panel.className = "panel business-chain-panel";
      panel.innerHTML = `
        <div class="panel-head"><div><h2>Quote, invoice and payment chain</h2><p class="meta">Shows quoted work, real invoice records, real payments, and what is still outstanding.</p></div></div>
        <div class="business-chain-grid" id="businessChainSummaryCards"></div>
        <div class="business-chain-filter">
          <label>Client records<select id="businessChainClientSelect"></select></label>
          <button class="secondary" id="businessChainOpenClient" type="button">Open client chain</button>
          <button class="secondary" id="businessChainRefresh" type="button">Refresh chain</button>
        </div>
        <div class="business-chain-note" id="businessChainNote">Invoice paid status is calculated from payment records, not from a loose paid button.</div>
      `;
      const metrics = document.querySelector("#accountingMetrics");
      if (metrics) metrics.insertAdjacentElement("afterend", panel);
      else accounting.prepend(panel);
      panel.querySelector("#businessChainOpenClient")?.addEventListener("click", () => {
        const clientId = document.querySelector("#businessChainClientSelect")?.value || "";
        if (!clientId) return;
        if (typeof window.wesetOpenClientHistory === "function") window.wesetOpenClientHistory(clientId);
      });
      panel.querySelector("#businessChainRefresh")?.addEventListener("click", () => {
        repairChain();
        shallowRefresh("Chain refreshed from quotes, invoices and payments.");
      });
    }
    return panel;
  }

  function renderClientOptions() {
    const select = document.querySelector("#businessChainClientSelect");
    if (!select) return;
    const current = select.value;
    select.innerHTML = (state.clients || []).map((client) => `<option value="${esc(client.id)}">${esc(client.company || client.contact || client.email || "Client")}</option>`).join("") || `<option value="">No clients yet</option>`;
    if ([...select.options].some((option) => option.value === current)) select.value = current;
  }

  function renderAccountingSummary() {
    ensureStyles();
    ensureAccountingSummary();
    renderClientOptions();
    const quote = quoteStats();
    const invoice = invoiceStats();
    const payment = paymentStats();
    const cards = document.querySelector("#businessChainSummaryCards");
    if (!cards) return;
    cards.innerHTML = [
      ["Quotes", quote.total, `${quote.count} active quotes`, "is-total"],
      ["Sent quotes", quote.sentTotal, `${quote.sentCount} waiting for answer`, ""],
      ["Accepted quotes", quote.acceptedTotal, `${quote.acceptedCount} accepted works`, "is-total"],
      ["Invoices", invoice.total, `${invoice.count} invoice records`, ""],
      ["Paid invoices", invoice.paid, `${invoice.paidCount} fully paid`, "is-total"],
      ["Outstanding", invoice.outstanding, `${invoice.openCount} open invoices`, invoice.outstanding ? "" : "is-total"],
      ["Payments", payment.total, `${payment.count} payment records`, "is-total"]
    ].map(([label, value, note, className]) => `<article class="business-chain-card ${className}"><span>${esc(label)}</span><strong>${moneyText(value)}</strong><small>${esc(note)}</small></article>`).join("");
  }

  function recordQuoteSend(quoteId) {
    if (!quoteId) return;
    const quote = (state.quotes || []).find((entry) => String(entry.id) === String(quoteId));
    if (!quote) return;
    const rows = readJson(quoteSendStoreKey, []);
    rows.unshift({ id: crypto.randomUUID(), quoteId: quote.id, clientId: quote.clientId, sentAt: new Date().toISOString(), total: quoteTotal(quote) });
    writeJson(quoteSendStoreKey, rows.slice(0, 500));
  }

  function removeLoosePaidButtons() {
    document.querySelectorAll("[data-mark-invoice-paid], [data-mark-invoice-paid-workflow]").forEach((button) => {
      const number = button.dataset.markInvoicePaid || button.dataset.markInvoicePaidWorkflow || "";
      const replacement = document.createElement("button");
      replacement.className = "secondary";
      replacement.type = "button";
      replacement.dataset.recordInvoicePayment = number;
      replacement.textContent = "Record payment";
      button.replaceWith(replacement);
    });
  }

  function shallowRefresh(message = "") {
    preserveScroll(() => {
      renderAccountingSummary();
      removeLoosePaidButtons();
      if (message) {
        const note = document.querySelector("#businessChainNote");
        if (note) note.textContent = message;
      }
    });
  }

  function scheduleRefresh(delay = 0) {
    if (refreshQueued) return;
    refreshQueued = true;
    setTimeout(() => {
      refreshQueued = false;
      repairChain();
      shallowRefresh();
    }, delay);
  }

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) {
    renderAccounting = function renderAccountingWithBusinessChain() {
      oldRenderAccounting();
      setTimeout(() => preserveScroll(() => {
        repairChain();
        renderAccountingSummary();
        removeLoosePaidButtons();
      }), 0);
    };
  }

  const oldUpdateQuote = typeof updateQuote === "function" ? updateQuote : null;
  if (oldUpdateQuote) {
    updateQuote = function updateQuoteWithChain(id, patch) {
      const result = oldUpdateQuote(id, patch);
      if (patch?.status === "Sent") recordQuoteSend(id);
      scheduleRefresh(180);
      return result;
    };
  }

  document.addEventListener("click", (event) => {
    const confirm = event.target.closest?.("#sendPreviewConfirm");
    const sendQuote = event.target.closest?.("[data-send-quote]");
    const paid = event.target.closest?.("[data-mark-invoice-paid], [data-mark-invoice-paid-workflow]");
    const chainButton = event.target.closest?.("#businessChainRefresh, [data-record-invoice-payment], [data-send-stored-invoice], [data-invoice-quote]");
    if (confirm?.dataset.kind === "Quote") recordQuoteSend(confirm.dataset.quote);
    if (sendQuote?.dataset.sendQuote) recordQuoteSend(sendQuote.dataset.sendQuote);
    if (paid) {
      event.preventDefault();
      event.stopPropagation();
      const number = paid.dataset.markInvoicePaid || paid.dataset.markInvoicePaidWorkflow || "";
      paid.removeAttribute("data-mark-invoice-paid");
      paid.removeAttribute("data-mark-invoice-paid-workflow");
      paid.dataset.recordInvoicePayment = number;
      paid.textContent = "Record payment";
      paid.click();
    }
    if (chainButton || confirm || sendQuote || paid) scheduleRefresh(300);
  }, true);

  document.addEventListener("submit", (event) => {
    if (event.target?.matches?.("#clientPaymentForm, #quoteForm")) scheduleRefresh(600);
  }, true);
  window.addEventListener("storage", () => scheduleRefresh(50));

  window.wesetRepairBusinessChain = () => {
    repairChain();
    shallowRefresh("Business chain repaired: duplicate records removed and invoice status recalculated from payments.");
    return { quotes: quoteStats(), invoices: invoiceStats(), payments: paymentStats() };
  };

  setTimeout(() => { repairChain(); shallowRefresh("Quote totals, invoice records and client payments are linked here."); }, 650);
})();

} catch (e) { console.warn("patch failed: business-chain-fix.js", e); }
/* ---- chain-integrity-cleanup-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const paymentStoreKey = "weset.client.payments";
  let cleanupQueued = false;

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function invoiceNumberOf(invoice) {
    return invoice.invoiceNumber || invoice.invoice_number || invoice.id || "";
  }

  function quoteIdOf(invoice) {
    return invoice.quoteId || invoice.quote_id || "";
  }

  function clientIdOf(invoice) {
    return invoice.clientId || invoice.client_id || "";
  }

  function paymentInvoice(payment) {
    return payment.invoiceNumber || payment.invoice_number || "";
  }

  function normalizeInvoice(invoice) {
    const number = invoiceNumberOf(invoice);
    return {
      ...invoice,
      id: invoice.id || number,
      invoiceNumber: number,
      quoteId: quoteIdOf(invoice),
      clientId: clientIdOf(invoice),
      status: invoice.status || "Unpaid",
      subtotal: Number(invoice.subtotal || 0),
      vatEnabled: Boolean(invoice.vatEnabled ?? invoice.vat_enabled),
      vatRate: Number(invoice.vatRate ?? invoice.vat_rate ?? 0),
      vatAmount: Number(invoice.vatAmount ?? invoice.vat_amount ?? 0),
      total: Number(invoice.total || 0),
      html: invoice.html || invoice.invoice_html || "",
      createdAt: invoice.createdAt || invoice.created_at || "",
      sentAt: invoice.sentAt || invoice.sent_at || "",
      paidAt: invoice.paidAt || invoice.paid_at || ""
    };
  }

  function normalizePayment(payment) {
    return {
      ...payment,
      id: payment.id || crypto.randomUUID(),
      date: payment.date || payment.payment_date || new Date().toISOString().slice(0, 10),
      clientId: payment.clientId || payment.client_id || "",
      invoiceNumber: paymentInvoice(payment),
      amount: Number(payment.amount || 0),
      method: payment.method || "Bank transfer",
      reference: payment.reference || "",
      notes: payment.notes || ""
    };
  }

  function statusRank(status) {
    return { Cancelled: 5, Paid: 4, "Part paid": 3, Sent: 2, Unpaid: 1, Created: 1, Draft: 0 }[status] ?? 1;
  }

  function mergeInvoice(a, b) {
    const first = normalizeInvoice(a);
    const second = normalizeInvoice(b);
    const status = statusRank(second.status) >= statusRank(first.status) ? second.status : first.status;
    return {
      ...first,
      ...second,
      status,
      html: second.html || first.html,
      createdAt: first.createdAt || second.createdAt,
      sentAt: second.sentAt || first.sentAt,
      paidAt: second.paidAt || first.paidAt,
      subtotal: Number(second.subtotal || first.subtotal || 0),
      vatAmount: Number(second.vatAmount || first.vatAmount || 0),
      total: Number(second.total || first.total || 0)
    };
  }

  function uniqueInvoices() {
    const map = new Map();
    readJson(invoiceStoreKey, []).map(normalizeInvoice).filter((invoice) => invoice.invoiceNumber).forEach((invoice) => {
      map.set(invoice.invoiceNumber, map.has(invoice.invoiceNumber) ? mergeInvoice(map.get(invoice.invoiceNumber), invoice) : invoice);
    });
    return [...map.values()];
  }

  function uniquePayments() {
    const seenIds = new Set();
    const seenAuto = new Set();
    const rows = [];
    readJson(paymentStoreKey, []).map(normalizePayment).forEach((payment) => {
      if (seenIds.has(payment.id)) return;
      seenIds.add(payment.id);
      const autoKey = [payment.invoiceNumber, payment.date, Number(payment.amount || 0).toFixed(2), payment.method, payment.reference, payment.notes].join("|");
      const looksAutoDuplicate = payment.invoiceNumber && /marked paid from invoice workflow/i.test(payment.notes || "");
      if (looksAutoDuplicate && seenAuto.has(autoKey)) return;
      if (looksAutoDuplicate) seenAuto.add(autoKey);
      rows.push(payment);
    });
    return rows;
  }

  function paymentsForInvoice(invoiceNumber) {
    return uniquePayments().filter((payment) => payment.invoiceNumber === invoiceNumber).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  }

  function statusFromChain(invoice) {
    if (invoice.status === "Cancelled") return invoice.status;
    const total = Number(invoice.total || 0);
    const paid = paymentsForInvoice(invoice.invoiceNumber);
    if (total && paid >= total - 0.005) return "Paid";
    if (paid > 0) return "Part paid";
    if (invoice.sentAt || invoice.status === "Sent") return "Sent";
    return invoice.status === "Created" ? "Unpaid" : invoice.status || "Unpaid";
  }

  function repairStoredChain() {
    const invoices = uniqueInvoices().map((invoice) => {
      const status = statusFromChain(invoice);
      return { ...invoice, status, paidAt: status === "Paid" ? (invoice.paidAt || new Date().toISOString()) : invoice.paidAt };
    });
    const payments = uniquePayments();
    writeJson(invoiceStoreKey, invoices);
    writeJson(paymentStoreKey, payments);
  }

  function invoiceByNumber(number) {
    return uniqueInvoices().find((invoice) => invoice.invoiceNumber === number);
  }

  function invoiceStatus(number) {
    const invoice = invoiceByNumber(number);
    return invoice ? statusFromChain(invoice) : "";
  }

  function cleanInvoiceButtons() {
    document.querySelectorAll(".invoice-row-actions").forEach((actions) => {
      const viewButton = actions.querySelector("[data-view-live-invoice]");
      const number = viewButton?.dataset.viewLiveInvoice || actions.querySelector("[data-record-invoice-payment]")?.dataset.recordInvoicePayment || actions.querySelector("[data-send-stored-invoice]")?.dataset.sendStoredInvoice || "";
      if (!number) return;
      const status = invoiceStatus(number);
      actions.querySelectorAll("[data-mark-invoice-paid], [data-mark-invoice-paid-workflow]").forEach((button) => button.remove());
      const send = actions.querySelector("[data-send-stored-invoice]");
      const payment = actions.querySelector("[data-record-invoice-payment]");
      if (send && ["Sent", "Part paid", "Paid", "Cancelled"].includes(status)) send.remove();
      if (payment) {
        payment.textContent = status === "Part paid" ? "Add payment" : "Record payment";
        if (["Paid", "Cancelled"].includes(status)) payment.remove();
      }
      if (viewButton) viewButton.textContent = "View";
      actions.querySelectorAll("button").forEach((button) => {
        button.classList.toggle("danger", /delete|cancel/i.test(button.textContent));
        button.style.whiteSpace = "nowrap";
      });
    });
  }

  function cleanQuoteButtons() {
    document.querySelectorAll(".quote-card").forEach((card) => {
      const badge = card.querySelector(".badge")?.textContent?.trim() || "";
      card.querySelectorAll("[data-status]").forEach((button) => {
        const status = button.dataset.status?.split(":")[1] || "";
        if (status === badge) button.remove();
        if (badge === "Accepted" && ["Sent", "Declined"].includes(status)) button.remove();
        if (badge === "Declined" && ["Sent", "Accepted"].includes(status)) button.remove();
      });
    });
  }

  function exposeDebug() {
    window.wesetChainCheck = function wesetChainCheck() {
      const invoices = uniqueInvoices();
      const payments = uniquePayments();
      return {
        invoices: invoices.length,
        payments: payments.length,
        unpaidInvoices: invoices.filter((invoice) => statusFromChain(invoice) !== "Paid").length,
        invoiceNumbers: invoices.map((invoice) => invoice.invoiceNumber)
      };
    };
  }

  function cleanup() {
    repairStoredChain();
    cleanInvoiceButtons();
    cleanQuoteButtons();
    exposeDebug();
  }

  function scheduleCleanup(delay = 0) {
    if (cleanupQueued) return;
    cleanupQueued = true;
    setTimeout(() => {
      cleanupQueued = false;
      cleanup();
    }, delay);
  }

  document.addEventListener("click", () => scheduleCleanup(250), true);
  document.addEventListener("submit", () => scheduleCleanup(450), true);
  document.addEventListener("change", () => scheduleCleanup(250), true);
  window.addEventListener("storage", () => scheduleCleanup(50));
  setTimeout(cleanup, 600);
  setTimeout(cleanup, 1800);
})();

} catch (e) { console.warn("patch failed: chain-integrity-cleanup-fix.js", e); }
/* ---- accounting-upgrade-fix.js ---- */
try {
(() => {
  const categoryStoreKey = "weset.expense.categories";
  const vatPaymentStoreKey = "weset.vat.payments";
  const baseCategories = [
    "Supplier purchases",
    "Subcontractors",
    "Delivery",
    "Tools and equipment",
    "Software",
    "Marketing",
    "Travel",
    "Office overheads",
    "Other"
  ];
  let editingExpenseId = "";

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function dateText(value) {
    if (typeof formatDate === "function") return formatDate(value);
    if (typeof date === "function") return date(value);
    return value || "No date";
  }

  function storedCategories() {
    try { return JSON.parse(localStorage.getItem(categoryStoreKey) || "[]"); } catch { return []; }
  }

  function saveCategories(categories) {
    const clean = [...new Set(categories.map((category) => String(category || "").trim()).filter(Boolean))];
    localStorage.setItem(categoryStoreKey, JSON.stringify(clean));
  }

  function allCategories() {
    const fromExpenses = (state.expenses || []).map((expense) => expense.category).filter(Boolean);
    return [...new Set([...baseCategories, ...storedCategories(), ...fromExpenses])].sort((a, b) => a.localeCompare(b));
  }

  function vatPayments() {
    try { return JSON.parse(localStorage.getItem(vatPaymentStoreKey) || "[]"); } catch { return []; }
  }

  function saveVatPayments(payments) {
    localStorage.setItem(vatPaymentStoreKey, JSON.stringify(payments));
  }

  function ensureStyles() {
    if (document.querySelector("#accountingUpgradeStyles")) return;
    const style = document.createElement("style");
    style.id = "accountingUpgradeStyles";
    style.textContent = `
      .accounting-tools-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); margin-top: 14px; }
      .expense-category-list, .vat-payment-list, .vat-summary-list { display: grid; gap: 8px; }
      .expense-category-row, .vat-payment-row, .vat-summary-row { align-items: center; background: #f8fbfa; border: 1px solid var(--line, #d9e0e1); border-radius: 8px; display: flex; gap: 10px; justify-content: space-between; min-width: 0; padding: 9px 10px; }
      .expense-category-row span, .vat-payment-row span, .vat-summary-row span { min-width: 0; overflow-wrap: anywhere; }
      .expense-category-row button, .vat-payment-row button { flex: 0 0 auto; }
      .expense-category-form, .vat-payment-form { display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr) auto; }
      .vat-payment-form { grid-template-columns: 140px minmax(0, 1fr) auto; }
      .vat-summary-row strong { font-size: 17px; text-align: right; }
      .vat-summary-row.is-total { background: #e4f2ed; border-color: rgba(57, 181, 74, 0.3); }
      .vat-summary-row.is-warning { background: #fff7ed; border-color: #fed7aa; }
      .vat-summary-row.is-credit { background: #e7f1f6; border-color: rgba(20, 92, 88, 0.22); }
      .expense-editing-note { background: #e8f3f1; border: 1px solid rgba(20, 92, 88, 0.24); border-radius: 8px; color: #145c58; display: none; font-weight: 700; padding: 9px 10px; }
      .expense-editing-note.is-visible { display: block; }
      #cancelExpenseEditBtn { display: none; }
      #cancelExpenseEditBtn.is-visible { display: inline-flex; }
      #expensesTable .expense-row-actions { display: flex; gap: 8px; justify-content: flex-end; }
      #expensesTable .expense-row-actions button { min-width: 70px; white-space: nowrap !important; }
      @media (max-width: 760px) { .expense-category-form, .vat-payment-form { grid-template-columns: 1fr; } #expensesTable .expense-row-actions { justify-content: flex-start; } }
    `;
    document.head.appendChild(style);
  }

  function populateExpenseCategories(selected = "") {
    if (!els.expenseCategory) return;
    const current = selected || els.expenseCategory.value || "";
    els.expenseCategory.innerHTML = allCategories().map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
    if (current && !allCategories().includes(current)) els.expenseCategory.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(current)}">${escapeHtml(current)}</option>`);
    if (current) els.expenseCategory.value = current;
    els.expenseAmount?.removeAttribute("min");
  }

  function ensureExpenseEditControls() {
    if (!els.expenseForm || document.querySelector("#expenseEditNote")) return;
    els.expenseForm.insertAdjacentHTML("afterbegin", `<div class="span-2 expense-editing-note" id="expenseEditNote">Editing expense transaction. Save changes or cancel editing.</div>`);
    const submit = els.expenseForm.querySelector("button[type='submit']");
    if (submit) {
      submit.insertAdjacentHTML("beforebegin", `<button class="secondary span-2" id="cancelExpenseEditBtn" type="button">Cancel edit</button>`);
      document.querySelector("#cancelExpenseEditBtn")?.addEventListener("click", cancelExpenseEdit);
    }
  }

  function setExpenseEditMode(on) {
    const note = document.querySelector("#expenseEditNote");
    const cancel = document.querySelector("#cancelExpenseEditBtn");
    const submit = els.expenseForm?.querySelector("button[type='submit']");
    note?.classList.toggle("is-visible", Boolean(on));
    cancel?.classList.toggle("is-visible", Boolean(on));
    if (submit) submit.textContent = on ? "Save expense changes" : "Save expense";
  }

  function cancelExpenseEdit() {
    editingExpenseId = "";
    els.expenseForm?.reset();
    if (els.expenseDate) els.expenseDate.value = typeof todayPlus === "function" ? todayPlus(0) : new Date().toISOString().slice(0, 10);
    populateExpenseCategories();
    setExpenseEditMode(false);
  }

  function editExpense(id) {
    const expense = (state.expenses || []).find((entry) => entry.id === id);
    if (!expense || !els.expenseForm) return;
    editingExpenseId = id;
    populateExpenseCategories(expense.category || "Other");
    els.expenseDate.value = expense.date || "";
    els.expenseCategory.value = expense.category || "Other";
    els.expensePayee.value = expense.payee || "";
    els.expenseAmount.value = Number(expense.amount || 0);
    els.expenseNotes.value = expense.notes || "";
    setExpenseEditMode(true);
    els.expenseForm.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function saveEditedExpense(event) {
    if (!editingExpenseId) return false;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    const body = { expense_date: els.expenseDate.value, category: els.expenseCategory.value, payee: els.expensePayee.value.trim(), amount: Number(els.expenseAmount.value), notes: els.expenseNotes.value.trim() };
    let saved = { id: editingExpenseId, date: body.expense_date, category: body.category, payee: body.payee, amount: body.amount, notes: body.notes };
    if (typeof sbIsConnected === "function" && sbIsConnected() && typeof sbRequest === "function" && isUuid(editingExpenseId)) {
      const rows = await sbRequest(`expenses?id=eq.${editingExpenseId}`, { method: "PATCH", body });
      const row = Array.isArray(rows) ? rows[0] : null;
      if (row && typeof sbExpenseFromRow === "function") saved = sbExpenseFromRow(row);
    }
    state.expenses = (state.expenses || []).map((expense) => expense.id === editingExpenseId ? saved : expense);
    saveState();
    cancelExpenseEdit();
    renderAccounting();
    return true;
  }

  function renderExpensesTableWithEdit() {
    if (!els.expensesTable) return;
    els.expensesTable.innerHTML = [...(state.expenses || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).map((expense) => `<tr><td>${dateText(expense.date)}</td><td>${escapeHtml(expense.category || "Other")}</td><td>${escapeHtml(expense.payee || "")}${expense.notes ? `<p class="meta">${escapeHtml(expense.notes)}</p>` : ""}</td><td><strong>${moneyText(expense.amount || 0)}</strong></td><td><div class="expense-row-actions"><button class="secondary" data-edit-expense="${escapeHtml(expense.id)}" type="button">Edit</button><button class="ghost danger" data-delete-expense="${escapeHtml(expense.id)}" type="button">Delete</button></div></td></tr>`).join("") || `<tr><td colspan="5"><div class="empty">No expenses recorded yet.</div></td></tr>`;
  }

  function categoryIsUsed(category) { return (state.expenses || []).some((expense) => expense.category === category); }

  function ensureCategoryManager() {
    const accounting = document.querySelector("#accountingView");
    if (!accounting || document.querySelector("#expenseCategoryManager")) return;
    const panel = document.createElement("div");
    panel.className = "accounting-tools-grid";
    panel.innerHTML = `<section class="panel" id="expenseCategoryManager"><div class="panel-head"><h2>Expense categories</h2></div><form class="expense-category-form" id="expenseCategoryForm"><input id="newExpenseCategory" placeholder="New category name" aria-label="New expense category"><button class="secondary" type="submit">Add category</button></form><div class="expense-category-list" id="expenseCategoryList"></div></section><section class="panel" id="vatSummaryPanel"><div class="panel-head"><div><h2>VAT summary</h2><p class="meta">Estimated from invoices, quotes and expenses in the app. Negative values are allowed for refunds, credits and corrections.</p></div></div><div class="vat-summary-list" id="vatSummaryList"></div><form class="vat-payment-form" id="vatPaymentForm"><input id="vatPaymentDate" type="date" aria-label="VAT payment date"><input id="vatPaymentAmount" step="0.01" type="number" placeholder="Payment or adjustment" aria-label="VAT payment or adjustment amount"><button class="secondary" type="submit">Record VAT</button></form><div class="vat-payment-list" id="vatPaymentList"></div></section>`;
    accounting.appendChild(panel);
    document.querySelector("#expenseCategoryForm")?.addEventListener("submit", addExpenseCategory);
    document.querySelector("#vatPaymentForm")?.addEventListener("submit", addVatPayment);
    const dateInput = document.querySelector("#vatPaymentDate");
    if (dateInput && !dateInput.value) dateInput.value = new Date().toISOString().slice(0, 10);
  }

  function renderCategoryManager() {
    const list = document.querySelector("#expenseCategoryList");
    if (!list) return;
    list.innerHTML = allCategories().map((category) => {
      const used = categoryIsUsed(category);
      const isBase = baseCategories.includes(category);
      const canDelete = !isBase && !used;
      return `<div class="expense-category-row"><span>${escapeHtml(category)}${used ? " <small class='meta'>used</small>" : ""}</span>${canDelete ? `<button class="ghost danger" data-delete-category="${escapeHtml(category)}" type="button">Delete</button>` : `<span class="meta">${isBase ? "Default" : "In use"}</span>`}</div>`;
    }).join("");
  }

  function addExpenseCategory(event) {
    event.preventDefault();
    const input = document.querySelector("#newExpenseCategory");
    const value = input?.value.trim();
    if (!value) return;
    saveCategories([...storedCategories(), value]);
    input.value = "";
    populateExpenseCategories(value);
    renderCategoryManager();
  }

  function deleteExpenseCategory(category) {
    if (categoryIsUsed(category)) return alert("This category is used by an expense. Change that expense first, then delete the category.");
    saveCategories(storedCategories().filter((item) => item !== category));
    populateExpenseCategories();
    renderCategoryManager();
  }

  function invoiceVatTotal() {
    const invoices = (() => { try { return JSON.parse(localStorage.getItem("weset.invoices") || "[]"); } catch { return []; } })();
    const sentInvoices = invoices.filter((invoice) => invoice.status === "Sent" || invoice.sentAt);
    if (sentInvoices.length) return sentInvoices.reduce((sum, invoice) => sum + Number(invoice.vatAmount || 0), 0);
    return (state.quotes || []).filter((quote) => ["Sent", "Accepted"].includes(quote.status || "")).reduce((sum, quote) => {
      if (typeof window.wesetQuoteTotals === "function") return sum + Number(window.wesetQuoteTotals(quote).vatAmount || 0);
      return sum;
    }, 0);
  }

  function expenseVatEstimate() {
    return (state.expenses || []).reduce((sum, expense) => sum + (Number(expense.amount || 0) * 20 / 120), 0);
  }

  function renderVatSummary() {
    const list = document.querySelector("#vatSummaryList");
    const paymentList = document.querySelector("#vatPaymentList");
    if (!list || !paymentList) return;
    const salesVat = invoiceVatTotal();
    const inputVat = expenseVatEstimate();
    const netDue = salesVat - inputVat;
    const paid = vatPayments().reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const remaining = netDue - paid;
    const remainingLabel = remaining < 0 ? "VAT credit / overpaid" : "Remaining VAT to pay";
    list.innerHTML = `<div class="vat-summary-row"><span>VAT collected on sales</span><strong>${moneyText(salesVat)}</strong></div><div class="vat-summary-row"><span>Estimated VAT on expenses</span><strong>${moneyText(inputVat)}</strong></div><div class="vat-summary-row"><span>Net VAT position</span><strong>${moneyText(netDue)}</strong></div><div class="vat-summary-row"><span>VAT payments / adjustments</span><strong>${moneyText(paid)}</strong></div><div class="vat-summary-row ${remaining < 0 ? "is-credit" : remaining > 0 ? "is-warning" : "is-total"}"><span>${remainingLabel}</span><strong>${moneyText(remaining)}</strong></div><p class="meta">Use negative expenses, negative VAT payments, or negative quote/invoice lines for refunds, credits and corrections.</p>`;
    paymentList.innerHTML = vatPayments().map((payment) => `<div class="vat-payment-row"><span>${dateText(payment.date)} - ${moneyText(payment.amount)}</span><button class="ghost danger" data-delete-vat-payment="${escapeHtml(payment.id)}" type="button">Delete</button></div>`).join("") || `<div class="empty">No VAT payments or adjustments recorded yet.</div>`;
  }

  function addVatPayment(event) {
    event.preventDefault();
    const dateInput = document.querySelector("#vatPaymentDate");
    const amountInput = document.querySelector("#vatPaymentAmount");
    const amount = Number(amountInput?.value || 0);
    if (!Number.isFinite(amount) || amount === 0) return alert("Enter the VAT payment or adjustment amount. Use a negative number for a refund or correction.");
    saveVatPayments([{ id: crypto.randomUUID(), date: dateInput.value || new Date().toISOString().slice(0, 10), amount }, ...vatPayments()]);
    amountInput.value = "";
    renderVatSummary();
  }

  function deleteVatPayment(id) { saveVatPayments(vatPayments().filter((payment) => payment.id !== id)); renderVatSummary(); }

  function afterAccountingRender() {
    ensureStyles();
    ensureExpenseEditControls();
    ensureCategoryManager();
    populateExpenseCategories();
    renderExpensesTableWithEdit();
    renderCategoryManager();
    renderVatSummary();
    setExpenseEditMode(Boolean(editingExpenseId));
  }

  const oldRenderExpensesTable = typeof renderExpensesTable === "function" ? renderExpensesTable : null;
  if (oldRenderExpensesTable) renderExpensesTable = renderExpensesTableWithEdit;
  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) renderAccounting = function renderAccountingWithUpgrade() { oldRenderAccounting(); afterAccountingRender(); };

  document.addEventListener("submit", (event) => {
    if (event.target?.matches?.("#expenseForm") && editingExpenseId) saveEditedExpense(event).catch((error) => alert(`Could not update expense: ${error.message || "Please check Supabase and try again."}`));
  }, true);

  document.addEventListener("click", (event) => {
    const editButton = event.target.closest?.("[data-edit-expense]");
    const deleteCategoryButton = event.target.closest?.("[data-delete-category]");
    const deleteVatPaymentButton = event.target.closest?.("[data-delete-vat-payment]");
    if (editButton) { event.preventDefault(); event.stopPropagation(); editExpense(editButton.dataset.editExpense); }
    if (deleteCategoryButton) { event.preventDefault(); event.stopPropagation(); deleteExpenseCategory(deleteCategoryButton.dataset.deleteCategory); }
    if (deleteVatPaymentButton) { event.preventDefault(); event.stopPropagation(); deleteVatPayment(deleteVatPaymentButton.dataset.deleteVatPayment); }
  }, true);

  window.renderVatSummary = renderVatSummary;
  ensureStyles();
  afterAccountingRender();
})();

} catch (e) { console.warn("patch failed: accounting-upgrade-fix.js", e); }
/* ---- accounting-workspace-fix.js ---- */
try {
(() => {
  const sectionIds = ["records", "actions", "reports"];
  let organizeQueued = false;
  let lastQuoteSelectSignature = "";

  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function ensureStyles() {
    if (document.querySelector("#accountingWorkspaceFixStyles")) return;
    const style = document.createElement("style");
    style.id = "accountingWorkspaceFixStyles";
    style.textContent = `
      .accounting-workspace { display: grid; gap: 14px; margin-top: 16px; }
      .accounting-workspace-nav { align-items: center; background: #fff; border: 1px solid var(--line,#d9e0e1); border-radius: 8px; box-shadow: var(--shadow,0 18px 50px rgba(23,37,42,.08)); display: flex; flex-wrap: wrap; gap: 8px; padding: 10px; }
      .accounting-workspace-nav button { background: #edf2f3; color: var(--ink,#1d2528); min-height: 36px; }
      .accounting-workspace-nav button.is-active { background: var(--blue,#145c58); color: #fff; }
      .accounting-workspace-note { color: var(--muted,#687478); font-size: 13px; font-weight: 700; margin-left: auto; }
      .accounting-workspace-section { display: none; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); }
      .accounting-workspace-section.is-active { display: grid; }
      .accounting-workspace-section > .panel, .accounting-workspace-section > .accounting-tools-grid, .accounting-workspace-section > .accounting-grid { margin: 0 !important; min-width: 0; }
      .accounting-workspace-section .panel { align-self: start; }
      .accounting-create-invoice-panel .form-grid { align-items: end; }
      .accounting-create-invoice-panel .meta { margin-top: 8px; }
      .accounting-workspace-empty { background: #fff; border: 1px dashed var(--line,#d9e0e1); border-radius: 8px; color: var(--muted,#687478); padding: 18px; text-align: center; }
      #accountingRecordsSection #expenseForm { display: none !important; }
      #accountingActionsSection #clientPaymentsPanel .report-table-wrap { margin-top: 12px; }
      @media (max-width: 760px) { .accounting-workspace-note { margin-left: 0; width: 100%; } .accounting-workspace-section { grid-template-columns: 1fr; } }
    `;
    document.head.appendChild(style);
  }

  function ensureShell() {
    const accounting = document.querySelector("#accountingView");
    if (!accounting) return null;
    let shell = document.querySelector("#accountingWorkspaceShell");
    if (shell) return shell;
    shell = document.createElement("div");
    shell.id = "accountingWorkspaceShell";
    shell.className = "accounting-workspace";
    shell.innerHTML = `
      <div class="accounting-workspace-nav" role="tablist" aria-label="Accounting sections">
        <button class="is-active" data-accounting-section="records" type="button">Records</button>
        <button data-accounting-section="actions" type="button">Create / record</button>
        <button data-accounting-section="reports" type="button">Reports</button>
        <span class="accounting-workspace-note">Records are what already happened. Create / record is where you add new things. Reports are for totals and exports.</span>
      </div>
      <section class="accounting-workspace-section is-active" id="accountingRecordsSection" data-accounting-section-panel="records"></section>
      <section class="accounting-workspace-section" id="accountingActionsSection" data-accounting-section-panel="actions"></section>
      <section class="accounting-workspace-section" id="accountingReportsSection" data-accounting-section-panel="reports"></section>
    `;
    const metrics = document.querySelector("#accountingMetrics");
    if (metrics) metrics.insertAdjacentElement("afterend", shell);
    else accounting.prepend(shell);
    shell.addEventListener("click", (event) => {
      const button = event.target.closest("[data-accounting-section]");
      if (!button) return;
      switchSection(button.dataset.accountingSection);
    });
    return shell;
  }

  function switchSection(section) {
    if (!sectionIds.includes(section)) return;
    document.querySelectorAll("[data-accounting-section]").forEach((button) => button.classList.toggle("is-active", button.dataset.accountingSection === section));
    document.querySelectorAll("[data-accounting-section-panel]").forEach((panel) => panel.classList.toggle("is-active", panel.dataset.accountingSectionPanel === section));
  }

  function panelFor(selector) {
    const node = document.querySelector(selector);
    return node?.closest(".panel") || null;
  }

  function appendUnique(container, node) {
    if (!container || !node || node.parentElement === container) return;
    if (node.id && container.querySelector(`#${CSS.escape(node.id)}`)) return;
    container.appendChild(node);
  }

  function ensureCreateInvoicePanel(container) {
    if (!container || document.querySelector("#accountingCreateInvoicePanel")) return;
    const panel = document.createElement("section");
    panel.className = "panel accounting-create-invoice-panel";
    panel.id = "accountingCreateInvoicePanel";
    panel.innerHTML = `
      <div class="panel-head"><div><h2>Create invoice from quote</h2><p class="meta">Choose an accepted or draft quote, create a real invoice record, then send it or record payment.</p></div></div>
      <div class="form-grid">
        <label class="span-2">Quote<select id="accountingInvoiceQuoteSelect"></select></label>
        <button class="primary span-2" id="accountingCreateInvoiceBtn" type="button">Create invoice</button>
      </div>
      <p class="meta" id="accountingCreateInvoiceNote">Invoices created here are stored in Accounting and linked back to the client and quote.</p>
    `;
    container.prepend(panel);
    panel.querySelector("#accountingCreateInvoiceBtn")?.addEventListener("click", createInvoiceFromAccounting);
    populateInvoiceQuoteSelect();
  }

  function quoteLabel(quote) {
    const client = typeof getClient === "function" ? getClient(quote.clientId) : (state.clients || []).find((entry) => entry.id === quote.clientId);
    const total = typeof quoteCosts === "function" ? quoteCosts(quote).total : (quote.items || []).reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitCost || 0), 0);
    const amount = typeof formatMoney === "function" ? formatMoney(total) : typeof money === "function" ? money(total) : total;
    return `${quote.id} - ${client?.company || "Client"} - ${quote.status || "Draft"} - ${amount}`;
  }

  function populateInvoiceQuoteSelect() {
    const select = document.querySelector("#accountingInvoiceQuoteSelect");
    if (!select) return;
    const quotes = [...(state.quotes || [])].sort((a, b) => String(b.requiredDate || b.id).localeCompare(String(a.requiredDate || a.id)));
    const signature = quotes.map((quote) => `${quote.id}:${quote.status}:${quote.clientId}:${quote.requiredDate || ""}`).join("|");
    if (signature === lastQuoteSelectSignature && select.options.length) return;
    const current = select.value;
    select.innerHTML = quotes.map((quote) => `<option value="${esc(quote.id)}">${esc(quoteLabel(quote))}</option>`).join("") || `<option value="">No quotes available</option>`;
    if ([...select.options].some((option) => option.value === current)) select.value = current;
    lastQuoteSelectSignature = signature;
  }

  function createInvoiceFromAccounting() {
    const select = document.querySelector("#accountingInvoiceQuoteSelect");
    const quoteId = select?.value || "";
    const note = document.querySelector("#accountingCreateInvoiceNote");
    if (!quoteId) {
      if (note) note.textContent = "Create or choose a quote before creating an invoice.";
      return;
    }
    if (typeof window.wesetCreateStoredInvoice === "function") {
      const invoice = window.wesetCreateStoredInvoice(quoteId, "Unpaid");
      if (note) note.textContent = invoice ? `Invoice ${invoice.invoiceNumber} created. Open Records to view it or send it from the invoice row.` : "Could not create invoice from that quote.";
      if (typeof window.wesetRefreshAccountingReports === "function") window.wesetRefreshAccountingReports();
      scheduleOrganize();
      return;
    }
    if (note) note.textContent = "Invoice creator is still loading. Refresh the app and try again.";
  }

  function splitReportPanel(records, reports) {
    const reportPanel = document.querySelector("#accountingReportsPanel");
    if (!reportPanel) return;
    const liveGrid = reportPanel.querySelector(".accounting-live-grid");
    if (!liveGrid) {
      appendUnique(reports, reportPanel);
      return;
    }
    [...liveGrid.children].forEach((child) => {
      const heading = child.querySelector("h2")?.textContent?.trim().toLowerCase() || "";
      if (heading.includes("invoices")) appendUnique(records, child);
      else appendUnique(reports, child);
    });
    appendUnique(reports, reportPanel);
  }

  function organize() {
    ensureStyles();
    const shell = ensureShell();
    if (!shell) return;
    const records = document.querySelector("#accountingRecordsSection");
    const actions = document.querySelector("#accountingActionsSection");
    const reports = document.querySelector("#accountingReportsSection");
    ensureCreateInvoicePanel(actions);
    populateInvoiceQuoteSelect();

    appendUnique(actions, panelFor("#expenseForm"));
    appendUnique(actions, document.querySelector("#clientPaymentsPanel") || panelFor("#clientPaymentForm"));
    appendUnique(actions, document.querySelector("#expenseCategoryManager"));

    splitReportPanel(records, reports);

    appendUnique(records, panelFor("#salesTable"));
    appendUnique(records, panelFor("#expensesTable"));
    appendUnique(reports, panelFor("#accountsSummary"));
    appendUnique(reports, panelFor("#expenseBreakdown"));
    appendUnique(reports, panelFor("#monthlyAccounts"));
    appendUnique(reports, document.querySelector("#vatSummaryPanel"));

    [records, actions, reports].forEach((container) => {
      if (!container) return;
      const empty = container.querySelector(".accounting-workspace-empty");
      const hasContent = [...container.children].some((child) => !child.classList.contains("accounting-workspace-empty"));
      if (!hasContent && !empty) container.insertAdjacentHTML("beforeend", `<div class="accounting-workspace-empty">This area will fill when the accounting tools finish loading.</div>`);
      if (hasContent) empty?.remove();
    });
  }

  function scheduleOrganize(delay = 0) {
    if (organizeQueued) return;
    organizeQueued = true;
    setTimeout(() => {
      organizeQueued = false;
      const run = () => organize();
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
      else run();
    }, delay);
  }

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) renderAccounting = function renderAccountingWithWorkspace() {
    oldRenderAccounting();
    scheduleOrganize();
  };

  document.addEventListener("click", (event) => {
    if (!event.target.closest("#accountingView [data-accounting-section], #accountingView #accountingCreateInvoiceBtn, #accountingView [data-record-invoice-payment], #accountingView [data-delete-client-payment], #accountingView [data-delete-expense], #accountingView [data-edit-expense], #accountingView [data-delete-vat-payment], #accountingView [data-delete-category], #accountingView .accounting-inline-expand-btn")) return;
    scheduleOrganize(150);
  }, true);
  document.addEventListener("submit", () => scheduleOrganize(350), true);
  document.addEventListener("change", (event) => {
    if (event.target?.matches?.("#accountingInvoiceQuoteSelect, #reportFromDate, #reportToDate, #reportCategoryFilter")) return;
    scheduleOrganize(120);
  }, true);
  window.addEventListener("hashchange", () => scheduleOrganize(250));
  scheduleOrganize(250);
})();

} catch (e) { console.warn("patch failed: accounting-workspace-fix.js", e); }
/* ---- accounting-reports-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const expenseVatStoreKey = "weset.expense.vat.records";
  const vatPaymentStoreKey = "weset.vat.payments";
  const reportState = { invoices: [], source: "app", error: "" };

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function numberText(value) {
    return new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));
  }

  function dateValue(value) {
    return String(value || "").slice(0, 10);
  }

  function dateText(value) {
    const raw = dateValue(value);
    if (!raw) return "No date";
    if (typeof formatDate === "function") return formatDate(raw);
    if (typeof date === "function") return date(raw);
    return raw;
  }

  function quoteRefFromInvoice(invoice) {
    const quote = (state.quotes || []).find((entry) => String(entry.id) === String(invoice.quoteId));
    if (quote?.id) return quote.id;
    return invoice.quoteId || "No quote";
  }

  function getClientSafe(id) {
    if (typeof getClient === "function") return getClient(id);
    return (state.clients || []).find((client) => String(client.id) === String(id)) || { company: "Client", contact: "", email: "" };
  }

  function normalizeInvoice(row) {
    if (!row) return null;
    return {
      id: row.id || row.invoiceNumber || row.invoice_number || crypto.randomUUID(),
      invoiceNumber: row.invoiceNumber || row.invoice_number || row.id || "Invoice",
      quoteId: row.quoteId || row.quote_id || "",
      clientId: row.clientId || row.client_id || "",
      status: row.status || "Created",
      subtotal: Number(row.subtotal || 0),
      vatEnabled: Boolean(row.vatEnabled ?? row.vat_enabled),
      vatRate: Number(row.vatRate ?? row.vat_rate ?? 0),
      vatAmount: Number(row.vatAmount ?? row.vat_amount ?? 0),
      total: Number(row.total || 0),
      html: row.html || row.invoice_html || "",
      createdAt: row.createdAt || row.created_at || "",
      sentAt: row.sentAt || row.sent_at || "",
      paidAt: row.paidAt || row.paid_at || ""
    };
  }

  function localInvoices() {
    return readJson(invoiceStoreKey, []).map(normalizeInvoice).filter(Boolean);
  }

  function saveLocalInvoice(invoice) {
    const invoices = localInvoices().filter((entry) => entry.invoiceNumber !== invoice.invoiceNumber);
    invoices.unshift(invoice);
    writeJson(invoiceStoreKey, invoices);
  }

  function mergeInvoices(localRows, supabaseRows) {
    const map = new Map();
    [...localRows, ...supabaseRows].forEach((invoice) => {
      if (!invoice) return;
      const key = invoice.invoiceNumber || invoice.id;
      map.set(key, { ...(map.get(key) || {}), ...invoice });
    });
    return [...map.values()].sort((a, b) => String(b.sentAt || b.createdAt || "").localeCompare(String(a.sentAt || a.createdAt || "")));
  }

  async function loadInvoices() {
    const localRows = localInvoices();
    reportState.invoices = localRows;
    reportState.source = "app";
    reportState.error = "";
    renderReportsOnly();
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    try {
      const rows = await sbRequest("invoices?select=*&order=created_at.desc");
      const remoteRows = (rows || []).map(normalizeInvoice).filter(Boolean);
      reportState.invoices = mergeInvoices(localRows, remoteRows);
      reportState.source = "Supabase";
      reportState.error = "";
      renderReportsOnly();
    } catch (error) {
      reportState.source = "app";
      reportState.error = error.message || "Could not load invoices from Supabase.";
      renderReportsOnly();
    }
  }

  function expenseVatRecord(expense) {
    return readJson(expenseVatStoreKey, {})[expense.id] || {};
  }

  function expenseVatAmount(expense) {
    const record = expenseVatRecord(expense);
    if (!record.enabled) return 0;
    const amount = Number(expense.amount || 0);
    const rate = Number(record.rate || 20);
    return rate ? amount * rate / (100 + rate) : 0;
  }

  function vatPayments() {
    return readJson(vatPaymentStoreKey, []);
  }

  function allCategories() {
    const categories = new Set(["Sales", "VAT"]);
    (state.expenses || []).forEach((expense) => { if (expense.category) categories.add(expense.category); });
    return [...categories].sort((a, b) => a.localeCompare(b));
  }

  function currentFilters() {
    return {
      from: document.querySelector("#reportFromDate")?.value || "",
      to: document.querySelector("#reportToDate")?.value || "",
      category: document.querySelector("#reportCategoryFilter")?.value || "all"
    };
  }

  function inPeriod(value, filters) {
    const raw = dateValue(value);
    if (!raw) return true;
    if (filters.from && raw < filters.from) return false;
    if (filters.to && raw > filters.to) return false;
    return true;
  }

  function invoiceDate(invoice) {
    return invoice.paidAt || invoice.sentAt || invoice.createdAt || "";
  }

  function filteredInvoices(filters = currentFilters()) {
    if (filters.category && !["all", "Sales", "VAT"].includes(filters.category)) return [];
    return reportState.invoices.filter((invoice) => inPeriod(invoiceDate(invoice), filters));
  }

  function filteredExpenses(filters = currentFilters()) {
    return (state.expenses || []).filter((expense) => {
      if (!inPeriod(expense.date, filters)) return false;
      if (filters.category === "Sales") return false;
      if (filters.category === "VAT") return expenseVatAmount(expense) !== 0;
      if (filters.category && filters.category !== "all" && expense.category !== filters.category) return false;
      return true;
    });
  }

  function quoteDate(quote) {
    return quote.acceptedAt || quote.accepted_at || quote.updatedAt || quote.updated_at || quote.requiredDate || quote.required_date || quote.createdAt || quote.created_at || "";
  }

  function quoteFinancials(quote) {
    if (typeof window.wesetQuoteTotals === "function") return window.wesetQuoteTotals(quote);
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    const subtotal = Number(costs.total || 0);
    return { subtotal, vatAmount: 0, total: subtotal };
  }

  function acceptedQuoteSales(filters, allInvoices) {
    if (filters.category && !["all", "Sales", "VAT"].includes(filters.category)) return [];
    const invoicedQuoteIds = new Set(allInvoices
      .filter((invoice) => invoice.status !== "Cancelled")
      .map((invoice) => String(invoice.quoteId || ""))
      .filter(Boolean));
    return (state.quotes || [])
      .filter((quote) => quote.status === "Accepted")
      .filter((quote) => !invoicedQuoteIds.has(String(quote.id || "")))
      .filter((quote) => inPeriod(quoteDate(quote), filters))
      .map((quote) => ({ quote, ...quoteFinancials(quote) }));
  }

  function reportTotals(filters = currentFilters()) {
    const invoices = filteredInvoices(filters).filter((invoice) => invoice.status !== "Cancelled");
    const acceptedQuotes = acceptedQuoteSales(filters, reportState.invoices);
    const expenses = filteredExpenses(filters);
    const salesSubtotal = invoices.reduce((sum, invoice) => sum + Number(invoice.subtotal || 0), 0) + acceptedQuotes.reduce((sum, entry) => sum + Number(entry.subtotal || 0), 0);
    const salesVat = invoices.reduce((sum, invoice) => sum + Number(invoice.vatAmount || 0), 0) + acceptedQuotes.reduce((sum, entry) => sum + Number(entry.vatAmount || 0), 0);
    const salesTotal = invoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0) + acceptedQuotes.reduce((sum, entry) => sum + Number(entry.total || 0), 0);
    const expenseGross = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    const expenseVat = expenses.reduce((sum, expense) => sum + expenseVatAmount(expense), 0);
    const expenseNet = expenseGross - expenseVat;
    const paidVat = vatPayments().filter((payment) => inPeriod(payment.date, filters)).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const netVatDue = salesVat - expenseVat - paidVat;
    const unpaidInvoices = invoices.filter((invoice) => !["Paid", "Cancelled"].includes(invoice.status));
    const accountsReceivable = unpaidInvoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0);
    const paidInvoices = invoices.filter((invoice) => invoice.status === "Paid").reduce((sum, invoice) => sum + Number(invoice.total || 0), 0);
    const netProfit = salesSubtotal - expenseNet;
    return { invoices, acceptedQuotes, expenses, salesSubtotal, salesVat, salesTotal, expenseGross, expenseVat, expenseNet, paidVat, netVatDue, accountsReceivable, paidInvoices, netProfit };
  }

  function ensureStyles() {
    if (document.querySelector("#accountingReportsFixStyles")) return;
    const style = document.createElement("style");
    style.id = "accountingReportsFixStyles";
    style.textContent = `
      .accounting-live-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); margin-top: 14px; }
      .accounting-report-panel { min-width: 0; }
      .accounting-report-controls { align-items: end; display: grid; gap: 10px; grid-template-columns: repeat(4, minmax(130px, 1fr)); }
      .accounting-report-controls button { min-height: 40px; }
      .report-summary-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); margin-top: 12px; }
      .report-mini-card { background: #f8fbfa; border: 1px solid var(--line, #d9e0e1); border-radius: 8px; padding: 10px; }
      .report-mini-card span { color: var(--muted, #687478); display: block; font-size: 12px; font-weight: 800; }
      .report-mini-card strong { display: block; font-size: 18px; margin-top: 4px; overflow-wrap: anywhere; }
      .report-mini-card.is-total { background: #e4f2ed; border-color: rgba(57, 181, 74, 0.3); }
      .report-table-wrap { overflow: auto; width: 100%; }
      .report-table-wrap table { min-width: 760px; }
      .invoice-status-cell { align-items: center; display: flex; gap: 8px; flex-wrap: wrap; }
      .invoice-row-actions { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
      .invoice-row-actions button { min-width: 72px; white-space: nowrap !important; }
      .accounting-report-note { background: #eef5f4; border: 1px solid #d9e0e1; border-radius: 8px; color: #145c58; font-weight: 700; margin-top: 10px; padding: 9px 10px; }
      .accounting-report-note.is-warn { background: #fff7ed; border-color: #fed7aa; color: #7c2d12; }
      .report-line-list { display: grid; gap: 8px; margin-top: 10px; }
      .report-line { align-items: center; border-bottom: 1px solid var(--line, #d9e0e1); display: flex; gap: 12px; justify-content: space-between; padding: 8px 0; }
      .report-line strong { text-align: right; }
      .report-line.is-total { border-bottom: 0; font-size: 17px; font-weight: 900; }
      .report-dialog { border: 0; border-radius: 10px; box-shadow: 0 24px 80px rgba(0,0,0,.22); max-width: min(920px, calc(100vw - 28px)); width: 920px; }
      .report-dialog::backdrop { background: rgba(10, 31, 34, .38); }
      .report-dialog-body { max-height: min(72vh, 760px); overflow: auto; }
      @media (max-width: 900px) { .accounting-report-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      @media (max-width: 620px) { .accounting-report-controls { grid-template-columns: 1fr; } .invoice-row-actions { justify-content: flex-start; } }
    `;
    document.head.appendChild(style);
  }

  function ensureShell() {
    const accounting = document.querySelector("#accountingView");
    if (!accounting || document.querySelector("#accountingReportsPanel")) return;
    const section = document.createElement("section");
    section.className = "panel accounting-report-panel";
    section.id = "accountingReportsPanel";
    section.innerHTML = `
      <div class="panel-head"><div><h2>Live accounting reports</h2><p class="meta">Invoices, VAT, profit and balance sheet from the app data and Supabase when connected.</p></div><button class="secondary" id="refreshAccountingReportsBtn" type="button">Refresh</button></div>
      <div class="accounting-report-controls">
        <label>From<input id="reportFromDate" type="date"></label>
        <label>To<input id="reportToDate" type="date"></label>
        <label>Category<select id="reportCategoryFilter"></select></label>
        <button class="secondary" id="applyAccountingReportsBtn" type="button">Apply filters</button>
      </div>
      <div id="accountingReportSource" class="accounting-report-note"></div>
      <div class="report-summary-grid" id="accountingReportSummary"></div>
      <div class="accounting-live-grid">
        <section class="panel"><div class="panel-head"><h2>Invoices sent out</h2><button class="secondary" data-export-report="invoices" type="button">Export invoices</button></div><div class="report-table-wrap"><table><thead><tr><th>Invoice</th><th>Client</th><th>Quote</th><th>Date</th><th>Status</th><th>Subtotal</th><th>VAT</th><th>Total</th><th></th></tr></thead><tbody id="liveInvoicesTable"></tbody></table></div></section>
        <section class="panel"><div class="panel-head"><h2>Profit & loss</h2><button class="secondary" data-export-report="pl" type="button">Export P&L</button></div><div id="profitLossReport" class="report-line-list"></div></section>
        <section class="panel"><div class="panel-head"><h2>Balance sheet</h2><button class="secondary" data-export-report="balance" type="button">Export balance sheet</button></div><div id="balanceSheetReport" class="report-line-list"></div></section>
        <section class="panel"><div class="panel-head"><h2>VAT report</h2><button class="secondary" data-export-report="vat" type="button">Export VAT</button></div><div id="liveVatReport" class="report-line-list"></div></section>
      </div>
    `;
    accounting.appendChild(section);
    if (!document.querySelector("#invoicePreviewDialog")) {
      const dialog = document.createElement("dialog");
      dialog.id = "invoicePreviewDialog";
      dialog.className = "report-dialog";
      dialog.innerHTML = `<div class="panel-head"><h2 id="invoicePreviewTitle">Invoice</h2><button class="ghost" id="closeInvoicePreviewDialog" type="button">Close</button></div><div class="report-dialog-body" id="invoicePreviewBody"></div>`;
      document.body.appendChild(dialog);
      document.querySelector("#closeInvoicePreviewDialog")?.addEventListener("click", () => dialog.close());
    }
    document.querySelector("#refreshAccountingReportsBtn")?.addEventListener("click", loadInvoices);
    document.querySelector("#applyAccountingReportsBtn")?.addEventListener("click", renderReportsOnly);
    ["#reportFromDate", "#reportToDate", "#reportCategoryFilter"].forEach((selector) => document.querySelector(selector)?.addEventListener("change", renderReportsOnly));
  }

  function populateCategoryFilter() {
    const select = document.querySelector("#reportCategoryFilter");
    if (!select) return;
    const current = select.value || "all";
    const options = [`<option value="all">All categories</option>`, ...allCategories().map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`)];
    select.innerHTML = options.join("");
    select.value = [...select.options].some((option) => option.value === current) ? current : "all";
  }

  function renderSummary(totals) {
    const summary = document.querySelector("#accountingReportSummary");
    if (!summary) return;
    summary.innerHTML = [
      ["Recognised sales", totals.salesSubtotal],
      ["VAT collected", totals.salesVat],
      ["VAT on expenses", totals.expenseVat],
      ["Expenses net", totals.expenseNet],
      ["Profit", totals.netProfit, "is-total"],
      ["VAT still due", totals.netVatDue, totals.netVatDue > 0 ? "is-total" : ""]
    ].map(([label, value, className]) => `<article class="report-mini-card ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></article>`).join("");
  }

  function renderInvoiceTable(invoices) {
    const tbody = document.querySelector("#liveInvoicesTable");
    if (!tbody) return;
    tbody.innerHTML = invoices.map((invoice) => {
      const client = getClientSafe(invoice.clientId);
      return `<tr><td><strong>${escapeHtml(invoice.invoiceNumber)}</strong></td><td>${escapeHtml(client.company || client.contact || "Client")}</td><td>${escapeHtml(quoteRefFromInvoice(invoice))}</td><td>${dateText(invoiceDate(invoice))}</td><td><div class="invoice-status-cell"><span class="badge ${escapeHtml(String(invoice.status).replaceAll(" ", "-"))}">${escapeHtml(invoice.status)}</span></div></td><td>${moneyText(invoice.subtotal)}</td><td>${moneyText(invoice.vatAmount)}</td><td><strong>${moneyText(invoice.total)}</strong></td><td><div class="invoice-row-actions"><button class="secondary" data-view-live-invoice="${escapeHtml(invoice.invoiceNumber)}" type="button">View</button><button class="secondary" data-mark-invoice-paid="${escapeHtml(invoice.invoiceNumber)}" type="button">Paid</button></div></td></tr>`;
    }).join("") || `<tr><td colspan="9"><div class="empty">No invoices found for this period yet.</div></td></tr>`;
  }

  function renderProfitLoss(totals) {
    const node = document.querySelector("#profitLossReport");
    if (!node) return;
    node.innerHTML = [
      ["Sales before VAT", totals.salesSubtotal],
      ["Expense VAT removed", -totals.expenseVat],
      ["Expenses before VAT", -totals.expenseNet],
      ["Net profit / loss", totals.netProfit, "is-total"]
    ].map(([label, value, className]) => `<div class="report-line ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></div>`).join("");
  }

  function renderBalanceSheet(totals) {
    const node = document.querySelector("#balanceSheetReport");
    if (!node) return;
    const vatLiability = Math.max(0, totals.netVatDue);
    const vatAsset = Math.max(0, -totals.netVatDue);
    const totalAssets = totals.accountsReceivable + totals.paidInvoices + vatAsset;
    const totalLiabilities = vatLiability;
    const equity = totalAssets - totalLiabilities;
    node.innerHTML = [
      ["Cash from paid invoices", totals.paidInvoices],
      ["Accounts receivable", totals.accountsReceivable],
      ["VAT reclaimable / credit", vatAsset],
      ["Total assets", totalAssets, "is-total"],
      ["VAT payable", -vatLiability],
      ["Simple equity position", equity, "is-total"]
    ].map(([label, value, className]) => `<div class="report-line ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></div>`).join("") + `<p class="meta">Simple management balance sheet from app records. Your accountant can adjust this later for bank, payroll, loans, depreciation and year-end journals.</p>`;
  }

  function renderVatReport(totals) {
    const node = document.querySelector("#liveVatReport");
    if (!node) return;
    node.innerHTML = [
      ["Output VAT on invoices and accepted quotes", totals.salesVat],
      ["Input VAT on VAT-marked expenses", -totals.expenseVat],
      ["VAT payments / adjustments", -totals.paidVat],
      [totals.netVatDue < 0 ? "VAT credit" : "VAT to pay", totals.netVatDue, "is-total"]
    ].map(([label, value, className]) => `<div class="report-line ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></div>`).join("");
  }

  function renderSourceNote() {
    const note = document.querySelector("#accountingReportSource");
    if (!note) return;
    note.classList.toggle("is-warn", Boolean(reportState.error));
    note.textContent = reportState.error
      ? `Using app invoices only. Supabase could not load invoices: ${reportState.error}`
      : `Using ${reportState.source === "Supabase" ? "Supabase and app" : "app"} invoices plus accepted quotes. Invoiced quotes are counted only once.`;
  }

  function renderReportsOnly() {
    ensureStyles();
    ensureShell();
    populateCategoryFilter();
    const filters = currentFilters();
    const totals = reportTotals(filters);
    renderSourceNote();
    renderSummary(totals);
    renderInvoiceTable(totals.invoices);
    renderProfitLoss(totals);
    renderBalanceSheet(totals);
    renderVatReport(totals);
  }

  async function markInvoicePaid(invoiceNumber) {
    const invoice = reportState.invoices.find((entry) => entry.invoiceNumber === invoiceNumber);
    if (!invoice) return;
    const paidAt = new Date().toISOString();
    const updated = { ...invoice, status: "Paid", paidAt };
    saveLocalInvoice(updated);
    reportState.invoices = mergeInvoices(reportState.invoices.filter((entry) => entry.invoiceNumber !== invoiceNumber), [updated]);
    renderReportsOnly();
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return alert("Marked as paid in the app. Sign in to Supabase if you also want this saved to Supabase.");
    try {
      await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(invoiceNumber)}`, { method: "PATCH", body: { status: "Paid" } });
      alert(`${invoiceNumber} marked as paid in the app and Supabase.`);
    } catch (error) {
      alert(`Marked as paid in the app, but Supabase did not save it yet: ${error.message || "check the invoices table."}`);
    }
  }

  function viewInvoice(invoiceNumber) {
    const invoice = reportState.invoices.find((entry) => entry.invoiceNumber === invoiceNumber);
    if (!invoice) return;
    const dialog = document.querySelector("#invoicePreviewDialog");
    const title = document.querySelector("#invoicePreviewTitle");
    const body = document.querySelector("#invoicePreviewBody");
    if (!dialog || !body || !title) return;
    title.textContent = invoice.invoiceNumber;
    body.innerHTML = invoice.html || `<div class="empty">No designed invoice preview was stored for this invoice.</div>`;
    dialog.showModal();
  }

  function csvCell(value) {
    return `"${String(value ?? "").replaceAll('"', '""')}"`;
  }

  function downloadCsv(filename, rows) {
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportReport(type) {
    const filters = currentFilters();
    const totals = reportTotals(filters);
    const stamp = new Date().toISOString().slice(0, 10);
    if (type === "invoices") {
      downloadCsv(`weset-invoices-${stamp}.csv`, [["Invoice", "Client", "Quote", "Date", "Status", "Subtotal", "VAT", "Total"], ...totals.invoices.map((invoice) => [invoice.invoiceNumber, getClientSafe(invoice.clientId).company || "Client", quoteRefFromInvoice(invoice), dateValue(invoiceDate(invoice)), invoice.status, numberText(invoice.subtotal), numberText(invoice.vatAmount), numberText(invoice.total)])]);
      return;
    }
    if (type === "pl") {
      downloadCsv(`weset-profit-loss-${stamp}.csv`, [["Line", "Amount"], ["Sales before VAT", numberText(totals.salesSubtotal)], ["Expenses before VAT", numberText(totals.expenseNet)], ["Net profit / loss", numberText(totals.netProfit)]]);
      return;
    }
    if (type === "balance") {
      const vatLiability = Math.max(0, totals.netVatDue);
      const vatAsset = Math.max(0, -totals.netVatDue);
      downloadCsv(`weset-balance-sheet-${stamp}.csv`, [["Line", "Amount"], ["Cash from paid invoices", numberText(totals.paidInvoices)], ["Accounts receivable", numberText(totals.accountsReceivable)], ["VAT reclaimable / credit", numberText(vatAsset)], ["VAT payable", numberText(vatLiability)], ["Simple equity position", numberText(totals.paidInvoices + totals.accountsReceivable + vatAsset - vatLiability)]]);
      return;
    }
    downloadCsv(`weset-vat-report-${stamp}.csv`, [["Line", "Amount"], ["Output VAT on invoices and accepted quotes", numberText(totals.salesVat)], ["Input VAT on expenses", numberText(totals.expenseVat)], ["VAT payments / adjustments", numberText(totals.paidVat)], ["VAT due / credit", numberText(totals.netVatDue)]]);
  }

  function install() {
    ensureStyles();
    ensureShell();
    const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
    if (oldRenderAccounting) renderAccounting = function renderAccountingWithReports() { oldRenderAccounting(); renderReportsOnly(); };
    document.addEventListener("click", (event) => {
      const viewButton = event.target.closest?.("[data-view-live-invoice]");
      const paidButton = event.target.closest?.("[data-mark-invoice-paid]");
      const exportButton = event.target.closest?.("[data-export-report]");
      if (viewButton) { event.preventDefault(); viewInvoice(viewButton.dataset.viewLiveInvoice); }
      if (paidButton) { event.preventDefault(); markInvoicePaid(paidButton.dataset.markInvoicePaid); }
      if (exportButton) { event.preventDefault(); exportReport(exportButton.dataset.exportReport); }
    }, true);
    renderReportsOnly();
    loadInvoices();
  }

  window.wesetRefreshAccountingReports = loadInvoices;
  install();
})();


} catch (e) { console.warn("patch failed: accounting-reports-fix.js", e); }
/* ---- accounting-clean-layout-fix.js ---- */
try {
(() => {
  function ensureStyles() {
    if (document.querySelector("#accountingCleanLayoutFixStyles")) return;
    const style = document.createElement("style");
    style.id = "accountingCleanLayoutFixStyles";
    style.textContent = `
      #accountingView {
        gap: 14px;
      }
      #accountingReportsPanel {
        overflow: hidden;
      }
      #accountingReportsPanel .panel-head,
      #vatSummaryPanel .panel-head,
      #expenseCategoryManager .panel-head {
        align-items: start;
        gap: 12px;
      }
      #accountingReportsPanel .panel-head h2,
      #vatSummaryPanel .panel-head h2,
      #expenseCategoryManager .panel-head h2 {
        line-height: 1.2;
        margin: 0;
      }
      .accounting-report-controls label {
        min-width: 0;
      }
      .accounting-report-controls input,
      .accounting-report-controls select {
        min-width: 0;
        width: 100%;
      }
      .report-summary-grid {
        align-items: stretch;
      }
      .report-mini-card {
        display: grid;
        gap: 4px;
        min-height: 72px;
      }
      .report-mini-card strong {
        align-self: end;
        line-height: 1.15;
      }
      .accounting-live-grid > .panel {
        align-content: start;
        min-width: 0;
      }
      .report-line {
        min-height: 38px;
      }
      .report-line span,
      .vat-summary-row span {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .report-line strong,
      .vat-summary-row strong {
        flex: 0 0 auto;
        white-space: nowrap;
      }
      .vat-summary-list .meta,
      #balanceSheetReport .meta,
      #accountingReportSource {
        line-height: 1.35;
      }
      #accountingReportSource {
        margin-bottom: 0;
      }
      .expense-vat-preview {
        align-self: center;
        line-height: 1.35;
      }
      .expense-vat-note {
        background: #eef5f4;
        border-radius: 6px;
        display: inline-block !important;
        margin-top: 6px !important;
        padding: 3px 6px;
      }
      .invoice-row-actions,
      #expensesTable .expense-row-actions {
        align-items: center;
      }
      .invoice-row-actions button,
      #expensesTable .expense-row-actions button,
      .expense-vat-button {
        border-radius: 7px !important;
        min-height: 34px;
        padding: 7px 10px !important;
      }
      .report-table-wrap table th,
      .report-table-wrap table td {
        vertical-align: top;
      }
      .report-table-wrap table th:last-child,
      .report-table-wrap table td:last-child {
        min-width: 160px;
      }
      @media (min-width: 1120px) {
        .accounting-live-grid {
          grid-template-columns: minmax(520px, 1.45fr) minmax(320px, 1fr);
        }
        .accounting-live-grid > .panel:first-child {
          grid-row: span 3;
        }
      }
      @media (max-width: 760px) {
        #accountingReportsPanel .panel-head,
        #vatSummaryPanel .panel-head,
        #expenseCategoryManager .panel-head {
          align-items: stretch;
          display: grid;
        }
        #accountingReportsPanel .panel-head button,
        .accounting-live-grid .panel-head button {
          width: 100%;
        }
        .report-mini-card {
          min-height: 62px;
        }
        .report-line,
        .vat-summary-row {
          align-items: flex-start;
          display: grid;
          gap: 4px;
        }
        .report-line strong,
        .vat-summary-row strong {
          text-align: left;
          white-space: normal;
        }
        .report-table-wrap table {
          min-width: 700px;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function tidyVatHelpText() {
    document.querySelectorAll("#vatSummaryList .meta").forEach((node) => {
      if (node.dataset.cleanLayoutFixed) return;
      node.dataset.cleanLayoutFixed = "true";
      node.textContent = node.textContent.replace("Expense VAT is calculated as amount before VAT x VAT rate.", "Expense VAT uses the amount before VAT x VAT rate.");
    });
  }

  function refresh() {
    ensureStyles();
    tidyVatHelpText();
  }

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) renderAccounting = function renderAccountingWithCleanLayout() { oldRenderAccounting(); setTimeout(refresh, 0); };

  document.addEventListener("click", () => setTimeout(refresh, 150), true);
  document.addEventListener("input", refresh, true);
  refresh();
})();

} catch (e) { console.warn("patch failed: accounting-clean-layout-fix.js", e); }
/* ---- accounting-anti-jump-fix.js ---- */
try {
(() => {
  let lastPointerAt = 0;
  let heavyRefreshAllowedUntil = 0;

  function accountingIsOpen() {
    const view = document.querySelector("#accountingView");
    return location.hash === "#accounting" || view?.classList.contains("is-visible");
  }

  function rememberPointer(event) {
    lastPointerAt = Date.now();
    if (event.target?.closest?.("#businessChainRefresh, #refreshAccountingReportsBtn, #applyAccountingReportsBtn, [data-export-report]")) {
      heavyRefreshAllowedUntil = Date.now() + 1800;
    }
  }

  function recentPointer() {
    return Date.now() - lastPointerAt < 1600;
  }

  function heavyRefreshAllowed() {
    return Date.now() < heavyRefreshAllowedUntil;
  }

  function preserveScroll(work) {
    const x = window.scrollX;
    const y = window.scrollY;
    const active = document.activeElement;
    const result = work();
    requestAnimationFrame(() => {
      window.scrollTo(x, y);
      if (active && document.contains(active) && typeof active.focus === "function") {
        try { active.focus({ preventScroll: true }); } catch {}
      }
    });
    return result;
  }

  function softAccountingUpdate() {
    if (typeof window.wesetRepairBusinessChain === "function") {
      try { window.wesetRepairBusinessChain(); } catch {}
    }
  }

  document.addEventListener("pointerdown", rememberPointer, true);
  document.addEventListener("click", rememberPointer, true);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Tab" || event.key === "Enter" || event.key === " ") lastPointerAt = Date.now();
  }, true);

  const originalRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (originalRenderAccounting) {
    renderAccounting = function renderAccountingWithoutJump(...args) {
      if (accountingIsOpen() && recentPointer() && !heavyRefreshAllowed()) {
        softAccountingUpdate();
        return undefined;
      }
      return preserveScroll(() => originalRenderAccounting.apply(this, args));
    };
  }

  const originalRefreshReports = typeof window.wesetRefreshAccountingReports === "function" ? window.wesetRefreshAccountingReports : null;
  if (originalRefreshReports) {
    window.wesetRefreshAccountingReports = function refreshReportsWithoutJump(...args) {
      if (accountingIsOpen() && recentPointer() && !heavyRefreshAllowed()) return Promise.resolve(false);
      return preserveScroll(() => originalRefreshReports.apply(this, args));
    };
  }

  const originalScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function scrollIntoViewWithoutAccountingJump(...args) {
    if (accountingIsOpen() && recentPointer() && !this.closest?.("dialog")) return undefined;
    return originalScrollIntoView.apply(this, args);
  };

  window.wesetAllowAccountingRefresh = () => {
    heavyRefreshAllowedUntil = Date.now() + 1800;
    if (typeof renderAccounting === "function") renderAccounting();
  };
})();

} catch (e) { console.warn("patch failed: accounting-anti-jump-fix.js", e); }
/* ---- stop-blink-timers-fix.js ---- */
try {
(() => {
  function clearIdleTimers() {
    const highestId = window.setInterval(() => {}, 60000);
    for (let id = 1; id <= highestId; id += 1) window.clearInterval(id);
    window.clearInterval(highestId);
    document.body?.setAttribute("data-weset-idle-timers-cleared", "true");
  }

  function refreshAfterUserAction() {
    if (typeof window.wesetRefreshAccountingReports === "function") {
      try { window.wesetRefreshAccountingReports(); } catch {}
    }
  }

  document.addEventListener("click", () => setTimeout(refreshAfterUserAction, 250), true);
  document.addEventListener("submit", () => setTimeout(refreshAfterUserAction, 500), true);
  document.addEventListener("change", () => setTimeout(refreshAfterUserAction, 250), true);

  window.setTimeout(clearIdleTimers, 3200);
  window.setTimeout(clearIdleTimers, 7000);
})();

} catch (e) { console.warn("patch failed: stop-blink-timers-fix.js", e); }
/* ---- expense-vat-record-fix.js ---- */
try {
(() => {
  const storeKey = "weset.expense.vat.records";
  const defaultRate = 20;
  let editingExpenseId = "";

  function readStore() {
    try { return JSON.parse(localStorage.getItem(storeKey) || "{}"); } catch { return {}; }
  }

  function writeStore(records) {
    localStorage.setItem(storeKey, JSON.stringify(records));
  }

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function expenseById(id) {
    return (state.expenses || []).find((expense) => String(expense.id) === String(id));
  }

  function expenseVat(id) {
    const stored = readStore()[id] || {};
    return { enabled: Boolean(stored.enabled), rate: Number(stored.rate ?? defaultRate) };
  }

  function saveExpenseVat(id, settings) {
    if (!id) return;
    const records = readStore();
    records[id] = { enabled: Boolean(settings.enabled), rate: Number(settings.rate || defaultRate) };
    writeStore(records);
  }

  function vatAmountForExpense(expense) {
    const vat = expenseVat(expense.id);
    if (!vat.enabled) return 0;
    const amount = Number(expense.amount || 0);
    const rate = Number(vat.rate || 0);
    return rate ? amount * rate / (100 + rate) : 0;
  }

  function ensureStyles() {
    if (document.querySelector("#expenseVatRecordStyles")) return;
    const style = document.createElement("style");
    style.id = "expenseVatRecordStyles";
    style.textContent = `
      .expense-vat-controls { align-items: end; background: #f8fbfa; border: 1px solid var(--line, #d9e0e1); border-radius: 8px; display: grid; gap: 10px; grid-column: 1 / -1; grid-template-columns: minmax(160px, .7fr) minmax(120px, .45fr) minmax(0, 1fr); padding: 10px; }
      .expense-vat-controls .check-row { min-height: 40px; }
      .expense-vat-preview { color: #145c58; font-size: 13px; font-weight: 800; margin: 0; }
      .expense-vat-button { min-width: 94px !important; white-space: nowrap !important; }
      .expense-vat-button.is-on { background: #145c58 !important; color: #fff !important; }
      .expense-vat-note { color: #687478; display: block; font-size: 12px; margin-top: 4px; }
      @media (max-width: 760px) { .expense-vat-controls { grid-template-columns: 1fr; } }
    `;
    document.head.appendChild(style);
  }

  function currentFormVat() {
    return {
      enabled: Boolean(document.querySelector("#expenseVatEnabled")?.checked),
      rate: Number(document.querySelector("#expenseVatRate")?.value || defaultRate)
    };
  }

  function updateExpenseVatPreview() {
    const preview = document.querySelector("#expenseVatPreview");
    if (!preview) return;
    const amount = Number(document.querySelector("#expenseAmount")?.value || 0);
    const vat = currentFormVat();
    const vatAmount = vat.enabled && vat.rate ? amount * vat.rate / (100 + vat.rate) : 0;
    preview.textContent = vat.enabled ? `VAT recorded: ${moneyText(vatAmount)}` : "No VAT will be recorded for this expense.";
  }

  function ensureExpenseVatControls() {
    if (!els.expenseForm || document.querySelector("#expenseVatControls")) return;
    const notesLabel = document.querySelector("#expenseNotes")?.closest("label");
    const controls = document.createElement("section");
    controls.className = "expense-vat-controls";
    controls.id = "expenseVatControls";
    controls.innerHTML = `<label class="check-row"><input id="expenseVatEnabled" type="checkbox"> This expense has VAT</label><label>VAT rate %<input id="expenseVatRate" step="0.1" type="number" value="20"></label><p class="expense-vat-preview" id="expenseVatPreview">No VAT will be recorded for this expense.</p>`;
    if (notesLabel) notesLabel.insertAdjacentElement("beforebegin", controls);
    else els.expenseForm.appendChild(controls);
    controls.addEventListener("input", updateExpenseVatPreview, true);
    controls.addEventListener("change", updateExpenseVatPreview, true);
    document.querySelector("#expenseAmount")?.addEventListener("input", updateExpenseVatPreview, true);
    updateExpenseVatPreview();
  }

  function setFormExpenseVat(settings = {}) {
    ensureExpenseVatControls();
    const enabled = document.querySelector("#expenseVatEnabled");
    const rate = document.querySelector("#expenseVatRate");
    if (enabled) enabled.checked = Boolean(settings.enabled);
    if (rate) rate.value = Number(settings.rate ?? defaultRate);
    updateExpenseVatPreview();
  }

  function latestMatchingExpense(snapshot) {
    const expenses = state.expenses || [];
    return expenses.find((expense) => String(expense.date || "") === String(snapshot.date || "") && String(expense.payee || "") === String(snapshot.payee || "") && Number(expense.amount || 0) === Number(snapshot.amount || 0)) || expenses[0];
  }

  function captureExpenseSnapshot() {
    return {
      date: document.querySelector("#expenseDate")?.value || "",
      payee: document.querySelector("#expensePayee")?.value.trim() || "",
      amount: Number(document.querySelector("#expenseAmount")?.value || 0),
      vat: currentFormVat()
    };
  }

  function enhanceExpenseRows() {
    document.querySelectorAll("[data-edit-expense]").forEach((editButton) => {
      const id = editButton.dataset.editExpense;
      const actions = editButton.closest(".expense-row-actions");
      if (!id || !actions || actions.querySelector(`[data-toggle-expense-vat="${CSS.escape(id)}"]`)) return;
      const expense = expenseById(id);
      const vat = expenseVat(id);
      const button = document.createElement("button");
      button.className = `secondary expense-vat-button ${vat.enabled ? "is-on" : ""}`;
      button.dataset.toggleExpenseVat = id;
      button.type = "button";
      button.textContent = vat.enabled ? "VAT Yes" : "VAT No";
      button.title = vat.enabled && expense ? `VAT ${vat.rate}%: ${moneyText(vatAmountForExpense(expense))}` : "No VAT recorded for this expense";
      editButton.insertAdjacentElement("afterend", button);
      const payeeCell = actions.closest("tr")?.children?.[2];
      if (payeeCell && vat.enabled && !payeeCell.querySelector(".expense-vat-note")) payeeCell.insertAdjacentHTML("beforeend", `<span class="expense-vat-note">VAT ${vat.rate}% recorded: ${moneyText(vatAmountForExpense(expense))}</span>`);
    });
  }

  function toggleExpenseVat(id) {
    const expense = expenseById(id);
    if (!expense) return;
    const current = expenseVat(id);
    if (current.enabled) {
      saveExpenseVat(id, { enabled: false, rate: current.rate });
    } else {
      const input = prompt("VAT rate for this expense", String(current.rate || defaultRate));
      if (input === null) return;
      const rate = Number(input || defaultRate);
      saveExpenseVat(id, { enabled: true, rate: Number.isFinite(rate) ? rate : defaultRate });
    }
    if (typeof renderAccounting === "function") renderAccounting();
  }

  function expenseVatTotal() {
    return (state.expenses || []).reduce((sum, expense) => sum + vatAmountForExpense(expense), 0);
  }

  function invoiceVatTotal() {
    const invoices = (() => { try { return JSON.parse(localStorage.getItem("weset.invoices") || "[]"); } catch { return []; } })();
    const sentInvoices = invoices.filter((invoice) => invoice.status === "Sent" || invoice.sentAt);
    if (sentInvoices.length) return sentInvoices.reduce((sum, invoice) => sum + Number(invoice.vatAmount || 0), 0);
    return (state.quotes || []).filter((quote) => ["Sent", "Accepted"].includes(quote.status || "")).reduce((sum, quote) => {
      if (typeof window.wesetQuoteTotals === "function") return sum + Number(window.wesetQuoteTotals(quote).vatAmount || 0);
      return sum;
    }, 0);
  }

  function vatPayments() {
    try { return JSON.parse(localStorage.getItem("weset.vat.payments") || "[]"); } catch { return []; }
  }

  function renderExplicitVatSummary() {
    const list = document.querySelector("#vatSummaryList");
    const paymentList = document.querySelector("#vatPaymentList");
    if (!list || !paymentList) return;
    const salesVat = invoiceVatTotal();
    const inputVat = expenseVatTotal();
    const netDue = salesVat - inputVat;
    const paid = vatPayments().reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const remaining = netDue - paid;
    const remainingLabel = remaining < 0 ? "VAT credit / overpaid" : "Remaining VAT to pay";
    list.innerHTML = `<div class="vat-summary-row"><span>VAT collected on sales</span><strong>${moneyText(salesVat)}</strong></div><div class="vat-summary-row"><span>VAT recorded on expenses</span><strong>${moneyText(inputVat)}</strong></div><div class="vat-summary-row"><span>Net VAT position</span><strong>${moneyText(netDue)}</strong></div><div class="vat-summary-row"><span>VAT payments / adjustments</span><strong>${moneyText(paid)}</strong></div><div class="vat-summary-row ${remaining < 0 ? "is-credit" : remaining > 0 ? "is-warning" : "is-total"}"><span>${remainingLabel}</span><strong>${moneyText(remaining)}</strong></div><p class="meta">Expense VAT is counted only when you mark that expense as VAT Yes.</p>`;
  }

  function install() {
    ensureStyles();
    ensureExpenseVatControls();
    enhanceExpenseRows();
    renderExplicitVatSummary();
    const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
    if (oldRenderAccounting) renderAccounting = function renderAccountingWithExplicitExpenseVat() { oldRenderAccounting(); ensureExpenseVatControls(); enhanceExpenseRows(); renderExplicitVatSummary(); };
    try { window.renderVatSummary = renderExplicitVatSummary; renderVatSummary = renderExplicitVatSummary; } catch { window.renderVatSummary = renderExplicitVatSummary; }
  }

  document.addEventListener("click", (event) => {
    const editButton = event.target.closest?.("[data-edit-expense]");
    const toggleButton = event.target.closest?.("[data-toggle-expense-vat]");
    if (editButton) {
      editingExpenseId = editButton.dataset.editExpense || "";
      setTimeout(() => setFormExpenseVat(expenseVat(editingExpenseId)), 0);
    }
    if (toggleButton) {
      event.preventDefault();
      event.stopPropagation();
      toggleExpenseVat(toggleButton.dataset.toggleExpenseVat);
    }
  }, true);

  document.addEventListener("submit", (event) => {
    if (!event.target?.matches?.("#expenseForm")) return;
    const snapshot = captureExpenseSnapshot();
    const submittedEditId = editingExpenseId;
    setTimeout(() => {
      const expense = submittedEditId ? expenseById(submittedEditId) : latestMatchingExpense(snapshot);
      if (expense?.id) saveExpenseVat(expense.id, snapshot.vat);
      editingExpenseId = "";
      setFormExpenseVat({ enabled: false, rate: defaultRate });
      enhanceExpenseRows();
      renderExplicitVatSummary();
    }, 1000);
  }, true);

  document.addEventListener("input", (event) => {
    if (event.target?.matches?.("#expenseAmount, #expenseVatEnabled, #expenseVatRate")) updateExpenseVatPreview();
  }, true);

  install();
})();

} catch (e) { console.warn("patch failed: expense-vat-record-fix.js", e); }
/* ---- negative-calculation-fix.js ---- */
try {
(() => {
  function toNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function allowNegativeInputs() {
    [
      "#expenseAmount",
      "#vatPaymentAmount",
      "#quoteVatRate",
      "#itemUnitCost"
    ].forEach((selector) => document.querySelector(selector)?.removeAttribute("min"));

    document.querySelectorAll("[data-item-cost]").forEach((input) => input.removeAttribute("min"));
  }

  function signedQuoteCosts(quote) {
    const items = quote?.items || [];
    const supply = items
      .filter((item) => item.category !== "Services")
      .reduce((sum, item) => sum + toNumber(item.quantity || 1) * toNumber(item.unitCost), 0);
    const services = items
      .filter((item) => item.category === "Services")
      .reduce((sum, item) => sum + toNumber(item.quantity || 1) * toNumber(item.unitCost), 0);
    return { supply, services, total: supply + services };
  }

  if (typeof quoteCosts === "function") quoteCosts = signedQuoteCosts;

  if (typeof updateSelectedItemsFromInputs === "function") {
    updateSelectedItemsFromInputs = function updateSelectedItemsWithNegatives(event) {
      const id = event.target.dataset.itemQuantity || event.target.dataset.itemCost;
      if (!id) return;
      selectedQuoteItems = selectedQuoteItems.map((item) => item.id === id ? {
        ...item,
        quantity: event.target.dataset.itemQuantity ? toNumber(event.target.value || 0) : item.quantity,
        unitCost: event.target.dataset.itemCost ? toNumber(event.target.value || 0) : item.unitCost
      } : item);
      renderSelectedItems();
    };
  }

  if (typeof renderSelectedItems === "function") {
    const oldRenderSelectedItems = renderSelectedItems;
    renderSelectedItems = function renderSelectedItemsAllowingNegatives() {
      oldRenderSelectedItems();
      allowNegativeInputs();
    };
  }

  if (typeof renderAccounting === "function") {
    const oldRenderAccounting = renderAccounting;
    renderAccounting = function renderAccountingAllowingNegatives() {
      oldRenderAccounting();
      allowNegativeInputs();
      if (typeof renderVatSummary === "function") renderVatSummary();
    };
  }

  window.wesetSignedQuoteCosts = signedQuoteCosts;

  document.addEventListener("input", (event) => {
    if (event.target?.matches?.("#expenseAmount, #vatPaymentAmount, #quoteVatRate, [data-item-cost], #itemUnitCost")) {
      event.target.removeAttribute("min");
    }
  }, true);

  document.addEventListener("submit", (event) => {
    if (event.target?.matches?.("#vatPaymentForm")) {
      const amountInput = document.querySelector("#vatPaymentAmount");
      if (amountInput) amountInput.removeAttribute("min");
    }
  }, true);

  const style = document.createElement("style");
  style.textContent = `
    .is-negative-money {
      color: #a2413a !important;
    }
    .is-positive-money {
      color: #145c58 !important;
    }
  `;
  document.head.appendChild(style);

  function markNegativeMoney() {
    document.querySelectorAll(".vat-summary-row strong, .account-line strong, .breakdown-row strong, td strong, .metric strong").forEach((node) => {
      const text = node.textContent || "";
      const negative = text.includes("-") || text.includes("(£");
      node.classList.toggle("is-negative-money", negative);
      node.classList.toggle("is-positive-money", !negative && /£|%/.test(text));
    });
  }

  const observer = new MutationObserver(() => markNegativeMoney());
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  allowNegativeInputs();
  markNegativeMoney();
})();

} catch (e) { console.warn("patch failed: negative-calculation-fix.js", e); }
/* ---- vat-exclusive-calculation-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const expenseVatStoreKey = "weset.expense.vat.records";
  const vatPaymentStoreKey = "weset.vat.payments";

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function numberText(value) {
    return new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));
  }

  function invoiceRows() {
    return readJson(invoiceStoreKey, []).map((invoice) => ({
      invoiceNumber: invoice.invoiceNumber || invoice.invoice_number || invoice.id || "Invoice",
      quoteId: invoice.quoteId || invoice.quote_id || "",
      clientId: invoice.clientId || invoice.client_id || "",
      status: invoice.status || "Created",
      subtotal: Number(invoice.subtotal || 0),
      vatAmount: Number(invoice.vatAmount ?? invoice.vat_amount ?? 0),
      total: Number(invoice.total || 0),
      createdAt: invoice.createdAt || invoice.created_at || "",
      sentAt: invoice.sentAt || invoice.sent_at || "",
      paidAt: invoice.paidAt || invoice.paid_at || ""
    }));
  }

  function expenseVatRecord(expense) {
    return readJson(expenseVatStoreKey, {})[expense.id] || {};
  }

  function expenseVatAmount(expense) {
    const record = expenseVatRecord(expense);
    if (!record.enabled) return 0;
    const rate = Number(record.rate || 20);
    return Number(expense.amount || 0) * rate / 100;
  }

  function invoiceDate(invoice) {
    return String(invoice.paidAt || invoice.sentAt || invoice.createdAt || "").slice(0, 10);
  }

  function inPeriod(value, filters) {
    const raw = String(value || "").slice(0, 10);
    if (!raw) return true;
    if (filters.from && raw < filters.from) return false;
    if (filters.to && raw > filters.to) return false;
    return true;
  }

  function filters() {
    return {
      from: document.querySelector("#reportFromDate")?.value || "",
      to: document.querySelector("#reportToDate")?.value || "",
      category: document.querySelector("#reportCategoryFilter")?.value || "all"
    };
  }

  function filteredInvoices(current = filters()) {
    if (current.category && !["all", "Sales", "VAT"].includes(current.category)) return [];
    return invoiceRows().filter((invoice) => invoice.status !== "Cancelled" && inPeriod(invoiceDate(invoice), current));
  }

  function filteredExpenses(current = filters()) {
    return (state.expenses || []).filter((expense) => {
      if (!inPeriod(expense.date, current)) return false;
      if (current.category === "Sales") return false;
      if (current.category === "VAT") return expenseVatAmount(expense) !== 0;
      if (current.category && current.category !== "all" && expense.category !== current.category) return false;
      return true;
    });
  }

  function quoteDate(quote) {
    return String(quote.acceptedAt || quote.accepted_at || quote.updatedAt || quote.updated_at || quote.requiredDate || quote.required_date || quote.createdAt || quote.created_at || "").slice(0, 10);
  }

  function quoteFinancials(quote) {
    if (typeof window.wesetQuoteTotals === "function") return window.wesetQuoteTotals(quote);
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    const subtotal = Number(costs.total || 0);
    return { subtotal, vatAmount: 0, total: subtotal };
  }

  function acceptedQuoteSales(current, allInvoices) {
    if (current.category && !["all", "Sales", "VAT"].includes(current.category)) return [];
    const invoicedQuoteIds = new Set(allInvoices
      .filter((invoice) => invoice.status !== "Cancelled")
      .map((invoice) => String(invoice.quoteId || ""))
      .filter(Boolean));
    return (state.quotes || [])
      .filter((quote) => quote.status === "Accepted")
      .filter((quote) => !invoicedQuoteIds.has(String(quote.id || "")))
      .filter((quote) => inPeriod(quoteDate(quote), current))
      .map((quote) => ({ quote, ...quoteFinancials(quote) }));
  }

  function vatPayments(current = filters()) {
    return readJson(vatPaymentStoreKey, []).filter((payment) => inPeriod(payment.date, current));
  }

  function totals(current = filters()) {
    const invoices = filteredInvoices(current);
    const acceptedQuotes = acceptedQuoteSales(current, invoiceRows());
    const expenses = filteredExpenses(current);
    const salesSubtotal = invoices.reduce((sum, invoice) => sum + Number(invoice.subtotal || 0), 0) + acceptedQuotes.reduce((sum, entry) => sum + Number(entry.subtotal || 0), 0);
    const salesVat = invoices.reduce((sum, invoice) => sum + Number(invoice.vatAmount || 0), 0) + acceptedQuotes.reduce((sum, entry) => sum + Number(entry.vatAmount || 0), 0);
    const expenseNet = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    const expenseVat = expenses.reduce((sum, expense) => sum + expenseVatAmount(expense), 0);
    const paidVat = vatPayments(current).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const netVatDue = salesVat - expenseVat - paidVat;
    const paidInvoices = invoices.filter((invoice) => invoice.status === "Paid").reduce((sum, invoice) => sum + Number(invoice.total || 0), 0);
    const accountsReceivable = invoices.filter((invoice) => !["Paid", "Cancelled"].includes(invoice.status)).reduce((sum, invoice) => sum + Number(invoice.total || 0), 0);
    const netProfit = salesSubtotal - expenseNet;
    return { invoices, acceptedQuotes, expenses, salesSubtotal, salesVat, expenseNet, expenseVat, paidVat, netVatDue, paidInvoices, accountsReceivable, netProfit };
  }

  function updateExpenseVatPreview() {
    const preview = document.querySelector("#expenseVatPreview");
    if (!preview) return;
    const enabled = Boolean(document.querySelector("#expenseVatEnabled")?.checked);
    const amount = Number(document.querySelector("#expenseAmount")?.value || 0);
    const rate = Number(document.querySelector("#expenseVatRate")?.value || 20);
    const vatAmount = enabled ? amount * rate / 100 : 0;
    preview.textContent = enabled ? `VAT recorded: ${moneyText(vatAmount)} (${rate}% of ${moneyText(amount)})` : "No VAT will be recorded for this expense.";
  }

  function updateExpenseVatNotes() {
    document.querySelectorAll(".expense-vat-note").forEach((note) => note.remove());
    document.querySelectorAll("[data-toggle-expense-vat]").forEach((button) => {
      const id = button.dataset.toggleExpenseVat;
      const expense = (state.expenses || []).find((entry) => String(entry.id) === String(id));
      if (!expense) return;
      const record = expenseVatRecord(expense);
      if (!record.enabled) return;
      const payeeCell = button.closest("tr")?.children?.[2];
      if (payeeCell) payeeCell.insertAdjacentHTML("beforeend", `<span class="expense-vat-note">VAT ${Number(record.rate || 20)}% recorded: ${moneyText(expenseVatAmount(expense))}</span>`);
      button.title = `VAT ${Number(record.rate || 20)}%: ${moneyText(expenseVatAmount(expense))}`;
    });
  }

  function renderVatSummary() {
    const list = document.querySelector("#vatSummaryList");
    if (!list) return;
    const all = totals({ from: "", to: "", category: "all" });
    const remainingLabel = all.netVatDue < 0 ? "VAT credit / overpaid" : "Remaining VAT to pay";
    list.innerHTML = `<div class="vat-summary-row"><span>VAT collected on sales</span><strong>${moneyText(all.salesVat)}</strong></div><div class="vat-summary-row"><span>VAT recorded on expenses</span><strong>${moneyText(all.expenseVat)}</strong></div><div class="vat-summary-row"><span>Net VAT position</span><strong>${moneyText(all.salesVat - all.expenseVat)}</strong></div><div class="vat-summary-row"><span>VAT payments / adjustments</span><strong>${moneyText(all.paidVat)}</strong></div><div class="vat-summary-row ${all.netVatDue < 0 ? "is-credit" : all.netVatDue > 0 ? "is-warning" : "is-total"}"><span>${remainingLabel}</span><strong>${moneyText(all.netVatDue)}</strong></div><p class="meta">Expense VAT is calculated as amount before VAT x VAT rate. Example: ${moneyText(5000)} at 20% = ${moneyText(1000)} VAT.</p>`;
  }

  function renderReports() {
    const current = filters();
    const all = totals(current);
    const summary = document.querySelector("#accountingReportSummary");
    if (summary) {
      summary.innerHTML = [["Recognised sales", all.salesSubtotal], ["VAT collected", all.salesVat], ["VAT on expenses", all.expenseVat], ["Expenses net", all.expenseNet], ["Profit", all.netProfit, "is-total"], ["VAT still due", all.netVatDue, all.netVatDue > 0 ? "is-total" : ""]]
        .map(([label, value, className]) => `<article class="report-mini-card ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></article>`).join("");
    }
    const pl = document.querySelector("#profitLossReport");
    if (pl) {
      pl.innerHTML = [["Sales before VAT", all.salesSubtotal], ["Expenses before VAT", -all.expenseNet], ["Net profit / loss", all.netProfit, "is-total"]]
        .map(([label, value, className]) => `<div class="report-line ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></div>`).join("");
    }
    const balance = document.querySelector("#balanceSheetReport");
    if (balance) {
      const vatLiability = Math.max(0, all.netVatDue);
      const vatAsset = Math.max(0, -all.netVatDue);
      const totalAssets = all.paidInvoices + all.accountsReceivable + vatAsset;
      const equity = totalAssets - vatLiability;
      balance.innerHTML = [["Cash from paid invoices", all.paidInvoices], ["Accounts receivable", all.accountsReceivable], ["VAT reclaimable / credit", vatAsset], ["Total assets", totalAssets, "is-total"], ["VAT payable", -vatLiability], ["Simple equity position", equity, "is-total"]]
        .map(([label, value, className]) => `<div class="report-line ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></div>`).join("") + `<p class="meta">Simple management balance sheet from app records.</p>`;
    }
    const vat = document.querySelector("#liveVatReport");
    if (vat) {
      vat.innerHTML = [["Output VAT on invoices and accepted quotes", all.salesVat], ["Input VAT on VAT-marked expenses", -all.expenseVat], ["VAT payments / adjustments", -all.paidVat], [all.netVatDue < 0 ? "VAT credit" : "VAT to pay", all.netVatDue, "is-total"]]
        .map(([label, value, className]) => `<div class="report-line ${className || ""}"><span>${escapeHtml(label)}</span><strong>${moneyText(value)}</strong></div>`).join("");
    }
  }

  function csvCell(value) {
    return `"${String(value ?? "").replaceAll('"', '""')}"`;
  }

  function downloadCsv(filename, rows) {
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCorrectReport(type) {
    const all = totals(filters());
    const stamp = new Date().toISOString().slice(0, 10);
    if (type === "pl") return downloadCsv(`weset-profit-loss-${stamp}.csv`, [["Line", "Amount"], ["Sales before VAT", numberText(all.salesSubtotal)], ["Expenses before VAT", numberText(all.expenseNet)], ["Net profit / loss", numberText(all.netProfit)]]);
    if (type === "balance") {
      const vatLiability = Math.max(0, all.netVatDue);
      const vatAsset = Math.max(0, -all.netVatDue);
      return downloadCsv(`weset-balance-sheet-${stamp}.csv`, [["Line", "Amount"], ["Cash from paid invoices", numberText(all.paidInvoices)], ["Accounts receivable", numberText(all.accountsReceivable)], ["VAT reclaimable / credit", numberText(vatAsset)], ["VAT payable", numberText(vatLiability)], ["Simple equity position", numberText(all.paidInvoices + all.accountsReceivable + vatAsset - vatLiability)]]);
    }
    if (type === "vat") return downloadCsv(`weset-vat-report-${stamp}.csv`, [["Line", "Amount"], ["Output VAT on invoices and accepted quotes", numberText(all.salesVat)], ["Input VAT on expenses", numberText(all.expenseVat)], ["VAT payments / adjustments", numberText(all.paidVat)], ["VAT due / credit", numberText(all.netVatDue)]]);
  }

  function refresh() {
    updateExpenseVatPreview();
    updateExpenseVatNotes();
    renderVatSummary();
    renderReports();
  }

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) renderAccounting = function renderAccountingWithCorrectVat() { oldRenderAccounting(); setTimeout(refresh, 0); };

  document.addEventListener("input", (event) => {
    if (event.target?.matches?.("#expenseAmount, #expenseVatEnabled, #expenseVatRate, #reportFromDate, #reportToDate, #reportCategoryFilter")) setTimeout(refresh, 0);
  }, true);

  document.addEventListener("change", (event) => {
    if (event.target?.matches?.("#expenseAmount, #expenseVatEnabled, #expenseVatRate, #reportFromDate, #reportToDate, #reportCategoryFilter")) setTimeout(refresh, 0);
  }, true);

  document.addEventListener("click", (event) => {
    const exportButton = event.target.closest?.("[data-export-report]");
    if (exportButton && ["pl", "balance", "vat"].includes(exportButton.dataset.exportReport)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      exportCorrectReport(exportButton.dataset.exportReport);
      return;
    }
    if (event.target.closest?.("[data-toggle-expense-vat], [data-delete-expense], [data-mark-invoice-paid], #applyAccountingReportsBtn, #refreshAccountingReportsBtn")) setTimeout(refresh, 250);
  }, true);

  setInterval(refresh, 1500);
  refresh();
})();


} catch (e) { console.warn("patch failed: vat-exclusive-calculation-fix.js", e); }
/* ---- invoice-workflow-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const paymentStoreKey = "weset.client.payments";
  const edgeFunctionUrl = "https://xonmwexosjogdgmahrvr.supabase.co/functions/v1/send-quote-email";

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function quoteById(id) {
    return (state.quotes || []).find((quote) => String(quote.id) === String(id));
  }

  function clientById(id) {
    if (typeof getClient === "function") return getClient(id);
    return (state.clients || []).find((client) => String(client.id) === String(id)) || { company: "Client", contact: "", email: "" };
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function invoiceNumber(quote) {
    return `INV-${quoteRef(quote).replace(/^Q-?/i, "")}`;
  }

  function totalsForQuote(quote) {
    if (typeof window.wesetQuoteTotals === "function") return window.wesetQuoteTotals(quote);
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    return { subtotal: Number(costs.total || 0), vatEnabled: false, vatRate: 0, vatAmount: 0, total: Number(costs.total || 0) };
  }

  function invoiceHtmlForQuote(quote) {
    if (typeof window.wesetQuoteInvoiceHtml === "function") return window.wesetQuoteInvoiceHtml(quote);
    const client = clientById(quote.clientId);
    const totals = totalsForQuote(quote);
    return `<div><h1>Invoice ${escapeHtml(invoiceNumber(quote))}</h1><p>${escapeHtml(client.company || client.contact || "Client")}</p><p>Total: ${moneyText(totals.total)}</p></div>`;
  }

  function invoices() {
    return readJson(invoiceStoreKey, []).map((invoice) => ({
      id: invoice.id || invoice.invoiceNumber || invoice.invoice_number || "",
      invoiceNumber: invoice.invoiceNumber || invoice.invoice_number || invoice.id || "Invoice",
      quoteId: invoice.quoteId || invoice.quote_id || "",
      clientId: invoice.clientId || invoice.client_id || "",
      status: invoice.status || "Unpaid",
      subtotal: Number(invoice.subtotal || 0),
      vatEnabled: Boolean(invoice.vatEnabled ?? invoice.vat_enabled),
      vatRate: Number(invoice.vatRate ?? invoice.vat_rate ?? 0),
      vatAmount: Number(invoice.vatAmount ?? invoice.vat_amount ?? 0),
      total: Number(invoice.total || 0),
      html: invoice.html || invoice.invoice_html || "",
      createdAt: invoice.createdAt || invoice.created_at || "",
      sentAt: invoice.sentAt || invoice.sent_at || "",
      paidAt: invoice.paidAt || invoice.paid_at || ""
    }));
  }

  function saveInvoices(rows) {
    writeJson(invoiceStoreKey, rows);
  }

  function payments() {
    return readJson(paymentStoreKey, []);
  }

  function savePayments(rows) {
    writeJson(paymentStoreKey, rows);
  }

  function paidAmount(invoiceNumberValue) {
    return payments().filter((payment) => (payment.invoiceNumber || payment.invoice_number) === invoiceNumberValue).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  }

  function balanceDue(invoice) {
    return Number(invoice.total || 0) - paidAmount(invoice.invoiceNumber);
  }

  function buildInvoiceRecord(quote, existing = null, status = "Unpaid") {
    const totals = totalsForQuote(quote);
    const now = new Date().toISOString();
    return {
      ...(existing || {}),
      id: invoiceNumber(quote),
      invoiceNumber: invoiceNumber(quote),
      quoteId: quote.id,
      clientId: quote.clientId,
      status: existing?.status === "Paid" ? "Paid" : status,
      subtotal: Number(totals.subtotal || 0),
      vatEnabled: Boolean(totals.vatEnabled),
      vatRate: Number(totals.vatRate || 0),
      vatAmount: Number(totals.vatAmount || 0),
      total: Number(totals.total || 0),
      html: invoiceHtmlForQuote(quote),
      createdAt: existing?.createdAt || now,
      sentAt: existing?.sentAt || "",
      paidAt: existing?.paidAt || ""
    };
  }

  async function saveInvoiceToSupabase(invoice) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    const body = {
      quote_id: invoice.quoteId,
      client_id: invoice.clientId,
      invoice_number: invoice.invoiceNumber,
      status: invoice.status,
      subtotal: invoice.subtotal,
      vat_enabled: invoice.vatEnabled,
      vat_rate: invoice.vatRate,
      vat_amount: invoice.vatAmount,
      total: invoice.total,
      invoice_html: invoice.html,
      sent_at: invoice.sentAt || null
    };
    try {
      const existing = await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(invoice.invoiceNumber)}&select=id`);
      if (existing?.length) await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(invoice.invoiceNumber)}`, { method: "PATCH", body });
      else await sbRequest("invoices", { method: "POST", body });
    } catch (error) {
      console.warn("Invoice could not be saved to Supabase", error);
    }
  }

  function refreshAccounting(message = "Invoice records refreshed.") {
    if (typeof window.wesetRefreshInvoiceRecognition === "function") window.wesetRefreshInvoiceRecognition(message);
    if (typeof window.wesetRefreshAccountingReports === "function") window.wesetRefreshAccountingReports();
    if (typeof renderAccounting === "function") setTimeout(renderAccounting, 120);
  }

  function createInvoice(quoteId, status = "Unpaid") {
    const quote = quoteById(quoteId);
    if (!quote) return null;
    const number = invoiceNumber(quote);
    const rows = invoices();
    const existing = rows.find((invoice) => invoice.invoiceNumber === number) || null;
    const record = buildInvoiceRecord(quote, existing, status);
    const nextRows = rows.filter((invoice) => invoice.invoiceNumber !== number);
    nextRows.unshift(record);
    saveInvoices(nextRows);
    saveInvoiceToSupabase(record);
    refreshAccounting(`Invoice ${number} created and stored. You can now send it or record a payment.`);
    return record;
  }

  function updateInvoice(invoiceNumberValue, patch) {
    const rows = invoices().map((invoice) => invoice.invoiceNumber === invoiceNumberValue ? { ...invoice, ...patch } : invoice);
    saveInvoices(rows);
    const invoice = rows.find((entry) => entry.invoiceNumber === invoiceNumberValue);
    if (invoice) saveInvoiceToSupabase(invoice);
    refreshAccounting(`Invoice ${invoiceNumberValue} updated.`);
    return invoice;
  }

  function token() {
    if (typeof sbAnonKey !== "undefined" && sbAnonKey) return sbAnonKey;
    try { return JSON.parse(localStorage.getItem(sessionKey) || "{}").accessToken || ""; } catch { return ""; }
  }

  async function sendInvoice(invoiceNumberValue) {
    const invoice = invoices().find((entry) => entry.invoiceNumber === invoiceNumberValue);
    const quote = invoice ? quoteById(invoice.quoteId) : null;
    if (!invoice || !quote) throw new Error("Invoice or quote was not found.");
    const client = clientById(invoice.clientId || quote.clientId);
    if (!client.email) throw new Error("This client has no email address saved.");
    const payload = typeof window.wesetInvoiceEmailPayload === "function"
      ? window.wesetInvoiceEmailPayload(quote)
      : { to: client.email, subject: `Invoice ${invoice.invoiceNumber}`, text: `Invoice ${invoice.invoiceNumber}`, html: invoice.html, reference: invoice.invoiceNumber, invoiceHtml: invoice.html };
    const auth = token();
    if (!auth) throw new Error("Email sender is missing the Supabase token. Refresh and try again.");
    const response = await fetch(edgeFunctionUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth}` },
      body: JSON.stringify({ quoteId: quote.id, ...payload, reference: invoice.invoiceNumber, invoiceHtml: payload.invoiceHtml || invoice.html })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || "Email sender is not configured yet.");
    updateInvoice(invoice.invoiceNumber, { status: balanceDue(invoice) <= 0 ? "Paid" : "Sent", sentAt: new Date().toISOString() });
    if (typeof updateQuote === "function") updateQuote(quote.id, { status: "Sent" });
    alert(`Invoice ${invoice.invoiceNumber} sent to ${client.email}.`);
  }

  function recordPaymentForInvoice(invoiceNumberValue, amount = null) {
    const invoice = invoices().find((entry) => entry.invoiceNumber === invoiceNumberValue);
    if (!invoice) return null;
    const currentDue = balanceDue(invoice);
    const due = amount === null ? currentDue : Number(amount || 0);
    if (!Number.isFinite(due) || due === 0) return null;
    const payment = {
      id: crypto.randomUUID(),
      date: today(),
      clientId: invoice.clientId,
      invoiceNumber: invoice.invoiceNumber,
      amount: due,
      method: "Bank transfer",
      reference: `Invoice ${invoice.invoiceNumber}`,
      notes: "Marked paid from invoice workflow"
    };
    savePayments([payment, ...payments()]);
    const remaining = currentDue - due;
    const newStatus = remaining <= 0.005 ? "Paid" : "Part paid";
    updateInvoice(invoice.invoiceNumber, { status: newStatus, paidAt: newStatus === "Paid" ? new Date().toISOString() : invoice.paidAt });
    return payment;
  }

  function ensureStyles() {
    if (document.querySelector("#invoiceWorkflowFixStyles")) return;
    const style = document.createElement("style");
    style.id = "invoiceWorkflowFixStyles";
    style.textContent = `
      .invoice-created-dialog { border: 0; border-radius: 10px; box-shadow: 0 24px 80px rgba(0,0,0,.22); max-width: min(560px, calc(100vw - 24px)); padding: 0; width: 560px; }
      .invoice-created-dialog::backdrop { background: rgba(10,31,34,.38); }
      .invoice-created-card { background: #fff; border-radius: 10px; overflow: hidden; }
      .invoice-created-head { background: #145c58; color: #fff; padding: 18px 20px; }
      .invoice-created-head h2 { font-size: 20px; margin: 0; }
      .invoice-created-body { display: grid; gap: 10px; padding: 16px 20px; }
      .invoice-created-line { align-items: center; border-bottom: 1px solid var(--line,#d9e0e1); display: flex; justify-content: space-between; padding: 8px 0; }
      .invoice-created-actions { display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 0 20px 20px; }
      .invoice-created-actions button { min-height: 38px; width: 100%; }
      .invoice-workflow-badge { background: #e8f3f1; border-radius: 999px; color: #145c58; display: inline-flex; font-size: 12px; font-weight: 800; padding: 4px 8px; }
      .invoice-row-actions [data-send-stored-invoice], .invoice-row-actions [data-mark-invoice-paid-workflow] { border-radius: 7px !important; min-height: 34px; padding: 7px 10px !important; white-space: nowrap !important; }
      @media (max-width: 620px) { .invoice-created-actions { grid-template-columns: 1fr; } }
    `;
    document.head.appendChild(style);
  }

  function showCreatedDialog(invoice) {
    ensureStyles();
    let dialog = document.querySelector("#invoiceCreatedDialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "invoiceCreatedDialog";
      dialog.className = "invoice-created-dialog";
      dialog.innerHTML = `<div class="invoice-created-card"><div class="invoice-created-head"><h2>Invoice created</h2></div><div class="invoice-created-body" id="invoiceCreatedBody"></div><div class="invoice-created-actions"><button class="primary" id="sendCreatedInvoiceBtn" type="button">Send invoice</button><button class="secondary" id="payCreatedInvoiceBtn" type="button">Mark paid</button><button class="secondary" id="viewCreatedInvoiceBtn" type="button">View in accounting</button><button class="ghost" id="closeCreatedInvoiceBtn" type="button">Close</button></div></div>`;
      document.body.appendChild(dialog);
      dialog.querySelector("#closeCreatedInvoiceBtn")?.addEventListener("click", () => dialog.close());
      dialog.querySelector("#viewCreatedInvoiceBtn")?.addEventListener("click", () => { dialog.close(); location.hash = "#accounting"; refreshAccounting(); });
      dialog.querySelector("#sendCreatedInvoiceBtn")?.addEventListener("click", async () => {
        const button = dialog.querySelector("#sendCreatedInvoiceBtn");
        const oldText = button.textContent;
        button.disabled = true;
        button.textContent = "Sending...";
        try { await sendInvoice(dialog.dataset.invoiceNumber); dialog.close(); }
        catch (error) { alert(`Could not send invoice: ${error.message || "Please check email setup."}`); }
        finally { button.disabled = false; button.textContent = oldText; }
      });
      dialog.querySelector("#payCreatedInvoiceBtn")?.addEventListener("click", () => {
        recordPaymentForInvoice(dialog.dataset.invoiceNumber);
        dialog.close();
      });
    }
    dialog.dataset.invoiceNumber = invoice.invoiceNumber;
    dialog.querySelector("#invoiceCreatedBody").innerHTML = `<div class="invoice-created-line"><span>Invoice</span><strong>${escapeHtml(invoice.invoiceNumber)}</strong></div><div class="invoice-created-line"><span>Status</span><strong><span class="invoice-workflow-badge">${escapeHtml(invoice.status)}</span></strong></div><div class="invoice-created-line"><span>Total</span><strong>${moneyText(invoice.total)}</strong></div><p class="meta">The invoice is now stored in Accounting. You can send it now, leave it unpaid, or record the payment when the client pays.</p>`;
    dialog.showModal();
  }

  function enhanceInvoiceTableActions() {
    document.querySelectorAll(".invoice-row-actions").forEach((actions) => {
      const viewButton = actions.querySelector("[data-view-live-invoice]");
      if (!viewButton) return;
      const number = viewButton.dataset.viewLiveInvoice;
      if (!actions.querySelector("[data-send-stored-invoice]")) {
        const send = document.createElement("button");
        send.className = "secondary";
        send.type = "button";
        send.dataset.sendStoredInvoice = number;
        send.textContent = "Send";
        actions.insertBefore(send, actions.firstChild);
      }
      const oldPaid = actions.querySelector("[data-mark-invoice-paid]");
      if (oldPaid && !actions.querySelector("[data-mark-invoice-paid-workflow]")) {
        oldPaid.dataset.markInvoicePaidWorkflow = oldPaid.dataset.markInvoicePaid;
        oldPaid.textContent = "Mark paid";
      }
    });
  }

  document.addEventListener("click", (event) => {
    const createButton = event.target.closest?.("[data-invoice-quote]");
    if (!createButton) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    const invoice = createInvoice(createButton.dataset.invoiceQuote, "Unpaid");
    if (invoice) showCreatedDialog(invoice);
  }, true);

  document.addEventListener("click", async (event) => {
    const sendButton = event.target.closest?.("[data-send-stored-invoice]");
    const paidButton = event.target.closest?.("[data-mark-invoice-paid-workflow]");
    if (sendButton) {
      event.preventDefault();
      event.stopPropagation();
      const oldText = sendButton.textContent;
      sendButton.disabled = true;
      sendButton.textContent = "Sending...";
      try { await sendInvoice(sendButton.dataset.sendStoredInvoice); }
      catch (error) { alert(`Could not send invoice: ${error.message || "Please check email setup."}`); }
      finally { sendButton.disabled = false; sendButton.textContent = oldText; }
    }
    if (paidButton) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const payment = recordPaymentForInvoice(paidButton.dataset.markInvoicePaidWorkflow);
      if (payment) alert(`Payment recorded for ${paidButton.dataset.markInvoicePaidWorkflow}.`);
    }
  }, true);

  document.addEventListener("click", (event) => {
    if (event.target.closest?.("#sendPreviewConfirm")?.dataset.kind === "Invoice") {
      const quoteId = event.target.closest("#sendPreviewConfirm").dataset.quote;
      createInvoice(quoteId, "Sent");
    }
    setTimeout(enhanceInvoiceTableActions, 250);
  }, true);

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) renderAccounting = function renderAccountingWithInvoiceWorkflow() { oldRenderAccounting(); setTimeout(enhanceInvoiceTableActions, 0); };

  ensureStyles();
  setInterval(enhanceInvoiceTableActions, 1200);
  setTimeout(enhanceInvoiceTableActions, 500);

  window.wesetCreateStoredInvoice = createInvoice;
  window.wesetRecordInvoicePayment = recordPaymentForInvoice;
})();

} catch (e) { console.warn("patch failed: invoice-workflow-fix.js", e); }
/* ---- invoice-send-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const edgeFunctionUrl = "https://xonmwexosjogdgmahrvr.supabase.co/functions/v1/send-quote-email";

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const style = document.createElement("style");
  style.textContent = `
    .invoice-send-button {
      background: #145c58 !important;
      color: #fff !important;
    }
    .invoice-send-button[disabled],
    .invoice-save-button[disabled] {
      cursor: wait !important;
      opacity: 0.72 !important;
    }
    .invoice-notice {
      background: #e8f3f1;
      border: 1px solid rgba(20, 92, 88, 0.22);
      border-radius: 8px;
      color: #1d3f3d;
      font-size: 14px;
      margin: 10px 0;
      padding: 10px 12px;
    }
    .invoice-notice.is-warn {
      background: #fff7ed;
      border-color: #fed7aa;
      color: #7c2d12;
    }
    .quote-card .quote-record-actions {
      background: #f8fafb !important;
      border: 1px solid var(--line, #d9e0e1) !important;
      border-radius: 8px !important;
      display: grid !important;
      gap: 10px !important;
      padding: 10px !important;
    }
    .quote-action-panel {
      display: grid !important;
      gap: 8px !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      width: 100%;
    }
    .quote-action-panel > button {
      box-sizing: border-box !important;
      font-size: 12.5px !important;
      line-height: 1.15 !important;
      min-height: 36px !important;
      padding: 7px 9px !important;
      width: 100% !important;
    }
    .quote-action-group {
      align-items: stretch;
      display: grid;
      gap: 8px;
    }
    .quote-action-label {
      color: var(--muted, #687478);
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0;
      text-transform: uppercase;
    }
    .quote-action-row {
      display: grid;
      gap: 8px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .quote-action-row > button,
    .quote-action-row > a.as-link {
      min-height: 38px;
      width: 100%;
    }
    .quote-action-group.is-primary .quote-action-row {
      grid-template-columns: 1fr;
    }
    .quote-action-group.is-tools .quote-action-row {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .quote-card .quote-status-actions {
      background: #fff !important;
      border: 1px solid var(--line, #d9e0e1) !important;
      border-radius: 8px !important;
      display: grid !important;
      gap: 8px !important;
      grid-template-columns: 1fr !important;
      margin-top: 10px !important;
      padding: 10px !important;
    }
    .quote-card .quote-status-actions::before {
      color: var(--muted, #687478);
      content: "Move status";
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
    }
    .quote-card .quote-status-actions button {
      width: 100%;
    }
    .quote-card .ghost.danger {
      color: #a2413a !important;
    }
    button.status-live-current,
    button.is-current,
    .status-move-button.is-current {
      background: #145c58 !important;
      border-color: #145c58 !important;
      color: #fff !important;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16) !important;
    }
    button.status-live-current::after {
      content: " current";
      font-size: 11px;
      font-weight: 700;
      opacity: 0.8;
    }
    @media (min-width: 1180px) {
      .quote-action-panel { grid-template-columns: repeat(4, minmax(0, 1fr)) !important; }
    }
    @media (max-width: 620px) {
      .quote-action-row,
      .quote-action-group.is-tools .quote-action-row {
        grid-template-columns: 1fr;
      }
    }
  `;
  document.head.appendChild(style);

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function invoiceNumber(quote) {
    return `INV-${quoteRef(quote).replace(/^Q-?/i, "")}`;
  }

  function sessionToken() {
    try { return JSON.parse(localStorage.getItem(sessionKey) || "{}").accessToken || ""; } catch { return ""; }
  }

  function invoiceStore() {
    try { return JSON.parse(localStorage.getItem(invoiceStoreKey) || "[]"); } catch { return []; }
  }

  function saveInvoiceStore(invoices) {
    localStorage.setItem(invoiceStoreKey, JSON.stringify(invoices));
  }

  function getQuote(id) {
    return (state.quotes || []).find((entry) => entry.id === id);
  }

  function getClientSafe(quote) {
    return typeof getClient === "function" ? getClient(quote.clientId) : { company: "Client", contact: "", email: "" };
  }

  function totalsForQuote(quote) {
    if (typeof window.wesetQuoteTotals === "function") return window.wesetQuoteTotals(quote);
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    return { subtotal: costs.total || 0, vatEnabled: false, vatRate: 0, vatAmount: 0, total: costs.total || 0 };
  }

  function invoiceHtmlForQuote(quote) {
    if (typeof window.wesetQuoteInvoiceHtml === "function") return window.wesetQuoteInvoiceHtml(quote);
    const client = getClientSafe(quote);
    const totals = totalsForQuote(quote);
    return `<div><h1>Invoice ${escapeHtml(invoiceNumber(quote))}</h1><p>${escapeHtml(client.company || client.contact || "Client")}</p><p>Total due: ${moneyText(totals.total)}</p></div>`;
  }

  function invoiceRecord(quote, status = "Created") {
    const totals = totalsForQuote(quote);
    return {
      id: invoiceNumber(quote),
      invoiceNumber: invoiceNumber(quote),
      quoteId: quote.id,
      clientId: quote.clientId,
      status,
      subtotal: Number(totals.subtotal || 0),
      vatEnabled: Boolean(totals.vatEnabled),
      vatRate: Number(totals.vatRate || 0),
      vatAmount: Number(totals.vatAmount || 0),
      total: Number(totals.total || 0),
      html: invoiceHtmlForQuote(quote),
      createdAt: new Date().toISOString(),
      sentAt: status === "Sent" ? new Date().toISOString() : ""
    };
  }

  async function saveInvoiceToSupabase(record) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return { saved: false, reason: "not connected" };
    try {
      const body = {
        quote_id: record.quoteId,
        client_id: record.clientId,
        invoice_number: record.invoiceNumber,
        status: record.status,
        subtotal: record.subtotal,
        vat_enabled: record.vatEnabled,
        vat_rate: record.vatRate,
        vat_amount: record.vatAmount,
        total: record.total,
        invoice_html: record.html,
        sent_at: record.sentAt || null
      };
      const existing = await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(record.invoiceNumber)}&select=id`);
      if (existing?.length) {
        await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(record.invoiceNumber)}`, { method: "PATCH", body });
      } else {
        await sbRequest("invoices", { method: "POST", body });
      }
      return { saved: true };
    } catch (error) {
      console.warn("Invoice could not be saved to Supabase", error);
      return { saved: false, reason: error.message || "Supabase invoices table is not ready" };
    }
  }

  async function createInvoice(id, options = {}) {
    const quote = getQuote(id);
    if (!quote) return null;
    const record = invoiceRecord(quote, options.status || "Created");
    const invoices = invoiceStore().filter((entry) => entry.invoiceNumber !== record.invoiceNumber);
    invoices.unshift(record);
    saveInvoiceStore(invoices);
    const supabase = await saveInvoiceToSupabase(record);
    return { record, supabase };
  }

  function emailHtml(quote, record) {
    const client = getClientSafe(quote);
    return `<div style="margin:0;background:#eef5f4;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#1d2528;">
      <div style="max-width:720px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #d9e0e1;">
        <div style="background:#145c58;color:#ffffff;padding:22px 26px;">
          <img src="https://dirnfeldh-code.github.io/Weset/assets/weset-logo-live.jpg" alt="WeSet" style="display:block;max-width:190px;background:#ffffff;border-radius:6px;padding:4px;margin-bottom:16px;">
          <h1 style="margin:0;font-size:26px;">Invoice ${escapeHtml(record.invoiceNumber)}</h1>
          <p style="margin:8px 0 0;">For ${escapeHtml(client.company || client.contact || "your office setup")}</p>
        </div>
        <div style="padding:24px 26px;">
          <p>Hello ${escapeHtml(client.contact || "")},</p>
          <p>Your WeSet invoice is ready. The invoice is attached and the total due is shown below.</p>
          <div style="background:#e8f3f1;border-radius:8px;padding:16px;margin:18px 0;">
            <p style="margin:0 0 6px;"><strong>Quote:</strong> ${escapeHtml(quoteRef(quote))}</p>
            <p style="margin:0 0 6px;"><strong>Setup address:</strong> ${escapeHtml(quote.premises || "")}</p>
            <p style="margin:0;"><strong>Total due:</strong> ${moneyText(record.total)}</p>
          </div>
          <p>Kind regards,<br>WeSet</p>
        </div>
      </div>
    </div>`;
  }

  function emailText(quote, record) {
    const client = getClientSafe(quote);
    return `Hello ${client.contact || ""},\n\nYour WeSet invoice ${record.invoiceNumber} is ready.\n\nQuote: ${quoteRef(quote)}\nSetup address: ${quote.premises || ""}\nSubtotal: ${moneyText(record.subtotal)}\nVAT: ${moneyText(record.vatAmount)}\nTotal due: ${moneyText(record.total)}\n\nThe invoice is attached.\n\nKind regards,\nWeSet`;
  }

  async function sendInvoice(id, button = null) {
    const quote = getQuote(id);
    if (!quote) return;
    const client = getClientSafe(quote);
    if (!client.email) return alert("This client does not have an email address saved. Add the client email first, then send the invoice.");
    const token = sessionToken();
    if (!token) return alert("Please log in first. Sending invoice from the app needs your Supabase login session.");

    const oldText = button?.textContent || "Send invoice";
    if (button) { button.disabled = true; button.textContent = "Sending invoice..."; }
    try {
      const { record, supabase } = await createInvoice(id, { status: "Sent" });
      const response = await fetch(edgeFunctionUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          quoteId: quote.id,
          to: client.email,
          subject: `WeSet invoice ${record.invoiceNumber}`,
          text: emailText(quote, record),
          html: emailHtml(quote, record),
          reference: record.invoiceNumber,
          invoiceHtml: record.html
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || data.message || "Invoice email sender is not configured yet.");
      if (typeof updateQuote === "function") await updateQuote(quote.id, { status: "Sent" });
      const suffix = supabase.saved ? " It was also saved to Supabase." : " It was saved in the app; create the invoices table in Supabase to store invoice records there too.";
      alert(`Invoice ${record.invoiceNumber} sent to ${client.email}.${suffix}`);
    } catch (error) {
      alert(`Could not send invoice yet: ${error.message || "Please check the email setup and try again."}`);
    } finally {
      if (button) { button.disabled = false; button.textContent = oldText; }
    }
  }

  async function saveInvoiceOnly(id, button = null) {
    const oldText = button?.textContent || "Save invoice";
    if (button) { button.disabled = true; button.textContent = "Saving..."; }
    try {
      const result = await createInvoice(id, { status: "Created" });
      if (!result) return;
      const message = result.supabase.saved
        ? `Invoice ${result.record.invoiceNumber} created and saved to Supabase.`
        : `Invoice ${result.record.invoiceNumber} created in the app. Supabase did not save it yet: ${result.supabase.reason || "create the invoices table first."}`;
      alert(message);
    } finally {
      if (button) { button.disabled = false; button.textContent = oldText; }
    }
  }

  function enhanceInvoiceDialog(id) {
    const dialog = document.querySelector("#invoiceDialog");
    if (!dialog || dialog.dataset.invoiceEnhanced === id) return;
    dialog.dataset.invoiceEnhanced = id;
    const preview = dialog.querySelector("#invoicePreview");
    if (preview && !dialog.querySelector(".invoice-notice")) {
      preview.insertAdjacentHTML("beforebegin", `<div class="invoice-notice">Create the invoice first, then send it straight from the app. The email will include the designed WeSet message and an invoice attachment.</div>`);
    }
    const actions = dialog.querySelector(".dialog-actions");
    if (!actions) return;
    if (!actions.querySelector("[data-save-invoice]")) {
      actions.insertAdjacentHTML("afterbegin", `<button class="secondary invoice-save-button" data-save-invoice="${escapeHtml(id)}" type="button">Create invoice</button><button class="primary invoice-send-button" data-send-invoice="${escapeHtml(id)}" type="button">Create & send invoice</button>`);
    } else {
      actions.querySelector("[data-save-invoice]").dataset.saveInvoice = id;
      actions.querySelector("[data-send-invoice]").dataset.sendInvoice = id;
    }
  }

  function addInvoiceButtons() {
    document.querySelectorAll("[data-invoice-quote]").forEach((button) => {
      const id = button.dataset.invoiceQuote;
      if (!id || button.parentElement?.querySelector(`[data-send-invoice="${CSS.escape(id)}"]`)) return;
      const sendButton = document.createElement("button");
      sendButton.className = "primary invoice-send-button";
      sendButton.dataset.sendInvoice = id;
      sendButton.type = "button";
      sendButton.textContent = "Send invoice";
      button.insertAdjacentElement("afterend", sendButton);
    });
  }

  function makeActionGroup(label, className, buttons) {
    const group = document.createElement("div");
    group.className = `quote-action-group ${className}`.trim();
    const labelNode = document.createElement("div");
    labelNode.className = "quote-action-label";
    labelNode.textContent = label;
    const row = document.createElement("div");
    row.className = "quote-action-row";
    buttons.filter(Boolean).forEach((button) => row.appendChild(button));
    group.append(labelNode, row);
    return group;
  }

  function organizeQuoteActions() {
    document.querySelectorAll(".quote-record-actions").forEach((actions) => {
      const sendQuote = actions.querySelector("[data-stage-send-quote], [data-send-in-app]");
      const createInvoiceButton = actions.querySelector("[data-stage-invoice-quote], [data-invoice-quote]");
      const editButton = actions.querySelector("[data-edit-quote]");
      const deleteButton = actions.querySelector("[data-delete-quote]");
      if (!sendQuote && !createInvoiceButton && !editButton && !deleteButton) return;

      const panel = document.createElement("div");
      panel.className = "quote-action-panel";
      [sendQuote, createInvoiceButton, editButton, deleteButton].filter(Boolean).forEach((button) => panel.appendChild(button));
      actions.replaceChildren(panel);
    });
  }

  function statusFromDataset(button) {
    const raw = button.dataset.status || button.dataset.install || "";
    const parts = raw.split(":");
    if (parts.length < 2) return null;
    return { id: parts[0], status: parts.slice(1).join(":") };
  }

  function highlightStatusButtons() {
    document.querySelectorAll("[data-status], [data-install]").forEach((button) => {
      const info = statusFromDataset(button);
      if (!info) return;
      const quote = getQuote(info.id);
      const currentStatus = button.dataset.install ? quote?.installStatus : quote?.status;
      const isCurrent = currentStatus === info.status;
      button.classList.toggle("status-live-current", Boolean(isCurrent));
      button.setAttribute("aria-pressed", isCurrent ? "true" : "false");
    });
  }

  function refreshQuoteUi() {
    addInvoiceButtons();
    organizeQuoteActions();
    highlightStatusButtons();
  }

  const oldRenderQuotes = typeof renderQuotes === "function" ? renderQuotes : null;
  if (oldRenderQuotes) renderQuotes = function renderQuotesWithInvoices() { oldRenderQuotes(); refreshQuoteUi(); };
  const oldRenderDashboard = typeof renderDashboard === "function" ? renderDashboard : null;
  if (oldRenderDashboard) renderDashboard = function renderDashboardWithInvoices() { oldRenderDashboard(); refreshQuoteUi(); };
  const oldRenderInstallations = typeof renderInstallations === "function" ? renderInstallations : null;
  if (oldRenderInstallations) renderInstallations = function renderInstallationsWithStatusHighlight() { oldRenderInstallations(); highlightStatusButtons(); };

  document.addEventListener("click", (event) => {
    const invoicePreview = event.target.closest?.("[data-invoice-quote]");
    const saveButton = event.target.closest?.("[data-save-invoice]");
    const sendButton = event.target.closest?.("[data-send-invoice]");
    const statusButton = event.target.closest?.("[data-status], [data-install]");
    if (statusButton) setTimeout(highlightStatusButtons, 120);
    if (invoicePreview) {
      setTimeout(() => enhanceInvoiceDialog(invoicePreview.dataset.invoiceQuote), 0);
      return;
    }
    if (saveButton) {
      event.preventDefault();
      event.stopPropagation();
      saveInvoiceOnly(saveButton.dataset.saveInvoice, saveButton);
      return;
    }
    if (sendButton) {
      event.preventDefault();
      event.stopPropagation();
      sendInvoice(sendButton.dataset.sendInvoice, sendButton);
    }
  }, true);

  window.wesetCreateInvoice = createInvoice;
  window.wesetSendInvoice = sendInvoice;
  window.wesetHighlightStatusButtons = highlightStatusButtons;

  refreshQuoteUi();
})();


} catch (e) { console.warn("patch failed: invoice-send-fix.js", e); }
/* ---- invoice-recognition-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  let lastInvoiceSnapshot = localStorage.getItem(invoiceStoreKey) || "[]";
  let invoiceNotice = "";

  function invoiceCount() {
    try { return JSON.parse(localStorage.getItem(invoiceStoreKey) || "[]").length; } catch { return 0; }
  }

  function showInvoiceRecognitionNotice(message) {
    invoiceNotice = message || invoiceNotice;
    const panel = document.querySelector("#accountingReportsPanel");
    if (!panel || !invoiceNotice) return;
    let note = document.querySelector("#invoiceRecognitionNotice");
    if (!note) {
      note = document.createElement("div");
      note.id = "invoiceRecognitionNotice";
      note.className = "accounting-report-note";
      const source = document.querySelector("#accountingReportSource");
      if (source) source.insertAdjacentElement("afterend", note);
      else panel.insertAdjacentElement("afterbegin", note);
    }
    note.textContent = invoiceNotice;
  }

  function refreshAccountingInvoices(message = "Invoice records refreshed. New invoices are now available for reports and client payments.") {
    const before = invoiceCount();
    if (typeof window.wesetRefreshAccountingReports === "function") {
      window.wesetRefreshAccountingReports();
    }
    if (typeof renderAccounting === "function") {
      setTimeout(() => {
        renderAccounting();
        showInvoiceRecognitionNotice(message);
      }, 150);
    } else {
      showInvoiceRecognitionNotice(message);
    }
    setTimeout(() => {
      const after = invoiceCount();
      if (after >= before) showInvoiceRecognitionNotice(message);
    }, 400);
  }

  function checkInvoiceStorage() {
    const current = localStorage.getItem(invoiceStoreKey) || "[]";
    if (current === lastInvoiceSnapshot) return;
    lastInvoiceSnapshot = current;
    refreshAccountingInvoices();
  }

  function watchInvoiceButtons() {
    document.addEventListener("click", (event) => {
      if (!event.target.closest?.("[data-send-invoice], [data-save-invoice]")) return;
      setTimeout(checkInvoiceStorage, 500);
      setTimeout(checkInvoiceStorage, 1500);
      setTimeout(checkInvoiceStorage, 3000);
    }, true);
  }

  function wrapInvoiceApi() {
    if (typeof window.wesetCreateInvoice === "function" && !window.wesetCreateInvoice.__recognitionWrapped) {
      const originalCreate = window.wesetCreateInvoice;
      const wrappedCreate = async function createInvoiceAndRefresh(...args) {
        const result = await originalCreate.apply(this, args);
        lastInvoiceSnapshot = localStorage.getItem(invoiceStoreKey) || "[]";
        const invoiceNumber = result?.record?.invoiceNumber || "";
        refreshAccountingInvoices(invoiceNumber ? `Invoice ${invoiceNumber} is now recorded in invoices, reports and client payments.` : "Invoice is now recorded in invoices, reports and client payments.");
        return result;
      };
      wrappedCreate.__recognitionWrapped = true;
      window.wesetCreateInvoice = wrappedCreate;
    }
    if (typeof window.wesetSendInvoice === "function" && !window.wesetSendInvoice.__recognitionWrapped) {
      const originalSend = window.wesetSendInvoice;
      const wrappedSend = async function sendInvoiceAndRefresh(...args) {
        const result = await originalSend.apply(this, args);
        lastInvoiceSnapshot = localStorage.getItem(invoiceStoreKey) || "[]";
        refreshAccountingInvoices("Invoice send finished. Invoice records refreshed for accounting and payments.");
        return result;
      };
      wrappedSend.__recognitionWrapped = true;
      window.wesetSendInvoice = wrappedSend;
    }
  }

  window.wesetRefreshInvoiceRecognition = refreshAccountingInvoices;
  watchInvoiceButtons();
  wrapInvoiceApi();
  setInterval(() => { wrapInvoiceApi(); checkInvoiceStorage(); }, 1200);
  setTimeout(() => refreshAccountingInvoices("Invoice records are connected to accounting and client payments."), 800);
})();

} catch (e) { console.warn("patch failed: invoice-recognition-fix.js", e); }
/* ---- invoice-accounting-record-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";

  function readInvoices() {
    try { return JSON.parse(localStorage.getItem(invoiceStoreKey) || "[]"); } catch { return []; }
  }

  function saveInvoices(invoices) {
    localStorage.setItem(invoiceStoreKey, JSON.stringify(invoices));
  }

  function quoteById(id) {
    return (state.quotes || []).find((quote) => String(quote.id) === String(id));
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function invoiceNumber(quote) {
    return `INV-${quoteRef(quote).replace(/^Q-?/i, "")}`;
  }

  function totalsForQuote(quote) {
    if (typeof window.wesetQuoteTotals === "function") return window.wesetQuoteTotals(quote);
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    return { subtotal: Number(costs.total || 0), vatEnabled: false, vatRate: 0, vatAmount: 0, total: Number(costs.total || 0) };
  }

  function invoiceHtmlForQuote(quote) {
    if (typeof window.wesetQuoteInvoiceHtml === "function") return window.wesetQuoteInvoiceHtml(quote);
    return `<div><h1>Invoice ${invoiceNumber(quote)}</h1></div>`;
  }

  function invoiceRecord(quote, status = "Sent") {
    const totals = totalsForQuote(quote);
    const now = new Date().toISOString();
    return {
      id: invoiceNumber(quote),
      invoiceNumber: invoiceNumber(quote),
      quoteId: quote.id,
      clientId: quote.clientId,
      status,
      subtotal: Number(totals.subtotal || 0),
      vatEnabled: Boolean(totals.vatEnabled),
      vatRate: Number(totals.vatRate || 0),
      vatAmount: Number(totals.vatAmount || 0),
      total: Number(totals.total || 0),
      html: invoiceHtmlForQuote(quote),
      createdAt: now,
      sentAt: now
    };
  }

  async function saveInvoiceToSupabase(record) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    const body = {
      quote_id: record.quoteId,
      client_id: record.clientId,
      invoice_number: record.invoiceNumber,
      status: record.status,
      subtotal: record.subtotal,
      vat_enabled: record.vatEnabled,
      vat_rate: record.vatRate,
      vat_amount: record.vatAmount,
      total: record.total,
      invoice_html: record.html,
      sent_at: record.sentAt || null
    };
    try {
      const existing = await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(record.invoiceNumber)}&select=id`);
      if (existing?.length) await sbRequest(`invoices?invoice_number=eq.${encodeURIComponent(record.invoiceNumber)}`, { method: "PATCH", body });
      else await sbRequest("invoices", { method: "POST", body });
    } catch (error) {
      console.warn("Invoice accounting record could not be saved to Supabase", error);
    }
  }

  function refreshInvoiceAccounting(invoiceNumber) {
    if (typeof window.wesetRefreshInvoiceRecognition === "function") {
      window.wesetRefreshInvoiceRecognition(`Invoice ${invoiceNumber} is recorded in Accounting and ready for client payments.`);
    }
    if (typeof window.wesetRefreshAccountingReports === "function") window.wesetRefreshAccountingReports();
    if (typeof renderAccounting === "function") setTimeout(renderAccounting, 150);
  }

  function recordInvoiceForAccounting(quoteId, status = "Sent") {
    const quote = quoteById(quoteId);
    if (!quote) return null;
    const record = invoiceRecord(quote, status);
    const invoices = readInvoices().filter((invoice) => (invoice.invoiceNumber || invoice.invoice_number || invoice.id) !== record.invoiceNumber);
    invoices.unshift(record);
    saveInvoices(invoices);
    saveInvoiceToSupabase(record);
    refreshInvoiceAccounting(record.invoiceNumber);
    return record;
  }

  document.addEventListener("click", (event) => {
    const confirm = event.target.closest?.("#sendPreviewConfirm");
    if (!confirm || confirm.dataset.kind !== "Invoice") return;
    recordInvoiceForAccounting(confirm.dataset.quote, "Sent");
  }, true);

  document.addEventListener("click", (event) => {
    const sendButton = event.target.closest?.("[data-send-invoice]");
    if (!sendButton) return;
    setTimeout(() => {
      const quote = quoteById(sendButton.dataset.sendInvoice);
      if (!quote) return;
      const number = invoiceNumber(quote);
      const exists = readInvoices().some((invoice) => (invoice.invoiceNumber || invoice.invoice_number || invoice.id) === number);
      if (!exists) recordInvoiceForAccounting(quote.id, "Prepared");
    }, 1800);
  }, true);

  window.wesetRecordInvoiceForAccounting = recordInvoiceForAccounting;
})();

} catch (e) { console.warn("patch failed: invoice-accounting-record-fix.js", e); }
/* ---- invoice-chain-sync-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  let syncing = false;

  function readJson(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch (_) { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function normalizeInvoice(row) {
    if (!row) return null;
    return {
      ...row,
      id: row.id || row.invoiceNumber || row.invoice_number || "",
      invoiceNumber: row.invoiceNumber || row.invoice_number || row.id || "Invoice",
      quoteId: row.quoteId || row.quote_id || "",
      clientId: row.clientId || row.client_id || "",
      status: row.status || "Unpaid",
      subtotal: Number(row.subtotal || 0),
      vatEnabled: Boolean(row.vatEnabled ?? row.vat_enabled),
      vatRate: Number(row.vatRate ?? row.vat_rate ?? 0),
      vatAmount: Number(row.vatAmount ?? row.vat_amount ?? 0),
      total: Number(row.total || 0),
      html: row.html || row.invoice_html || "",
      createdAt: row.createdAt || row.created_at || "",
      sentAt: row.sentAt || row.sent_at || "",
      paidAt: row.paidAt || row.paid_at || "",
      dueDate: row.dueDate || row.due_date || "",
      terms: row.terms || "Net 15",
      notes: row.notes || ""
    };
  }

  function mergeInvoices(localRows, remoteRows) {
    const map = new Map();
    [...localRows, ...remoteRows].map(normalizeInvoice).filter(Boolean).forEach((invoice) => {
      const key = invoice.invoiceNumber || invoice.id;
      const existing = map.get(key) || {};
      map.set(key, { ...existing, ...invoice, html: invoice.html || existing.html || "" });
    });
    return [...map.values()].sort((a, b) => String(b.sentAt || b.createdAt || "").localeCompare(String(a.sentAt || a.createdAt || "")));
  }

  async function syncInvoicesToChain() {
    if (syncing) return;
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    syncing = true;
    try {
      const remote = await sbRequest("invoices?select=*&order=created_at.desc");
      const merged = mergeInvoices(readJson(invoiceStoreKey, []), remote || []);
      writeJson(invoiceStoreKey, merged);
      if (typeof window.wesetRepairBusinessChain === "function") window.wesetRepairBusinessChain();
      else if (typeof renderAccounting === "function") setTimeout(renderAccounting, 120);
      if (typeof window.wesetCleanQuoteReferences === "function") setTimeout(window.wesetCleanQuoteReferences, 180);
    } catch (error) {
      console.warn("Could not sync invoices into business chain", error);
    } finally {
      syncing = false;
    }
  }

  window.wesetSyncInvoicesToChain = syncInvoicesToChain;
  document.addEventListener("click", (event) => {
    if (!event.target.closest?.("[data-send-stored-invoice], [data-stage-invoice-quote], [data-record-invoice-payment], [data-mark-invoice-paid]")) return;
    setTimeout(syncInvoicesToChain, 800);
    setTimeout(syncInvoicesToChain, 2200);
  }, true);
  setTimeout(syncInvoicesToChain, 1200);
  setInterval(syncInvoicesToChain, 15000);
})();

} catch (e) { console.warn("patch failed: invoice-chain-sync-fix.js", e); }
/* ---- payment-visibility-fix.js ---- */
try {
(() => {
  function ensureStyles() {
    if (document.querySelector("#paymentVisibilityFixStyles")) return;
    const style = document.createElement("style");
    style.id = "paymentVisibilityFixStyles";
    style.textContent = `
      #accountingActionsSection #clientPaymentsPanel { display: block !important; }
      #accountingActionsSection #clientPaymentForm { display: grid !important; }
      #accountingActionsSection #clientPaymentSummary { display: grid !important; }
      #accountingActionsSection #clientPaymentsTable { display: table-row-group !important; }
      #accountingActionsSection .client-payments-panel { margin-top: 0 !important; }
      .payment-restore-shortcut { align-items: center; background: #eef5f4; border: 1px solid #d9e0e1; border-radius: 8px; display: flex; gap: 10px; justify-content: space-between; margin: 0 0 12px; padding: 10px 12px; }
      .payment-restore-shortcut strong { color: #145c58; }
      @media (max-width: 680px) { .payment-restore-shortcut { align-items: stretch; flex-direction: column; } }
    `;
    document.head.appendChild(style);
  }

  function showAccountingSection(section) {
    document.querySelectorAll("[data-accounting-section]").forEach((button) => button.classList.toggle("is-active", button.dataset.accountingSection === section));
    document.querySelectorAll("[data-accounting-section-panel]").forEach((panel) => panel.classList.toggle("is-active", panel.dataset.accountingSectionPanel === section));
  }

  function movePaymentsToActions() {
    ensureStyles();
    const actions = document.querySelector("#accountingActionsSection");
    const panel = document.querySelector("#clientPaymentsPanel");
    if (actions && panel && panel.parentElement !== actions) actions.appendChild(panel);
    const form = document.querySelector("#clientPaymentForm");
    const table = document.querySelector("#clientPaymentsTable");
    if (form) form.style.display = "grid";
    if (table) table.style.display = "table-row-group";
  }

  function addRecordsShortcut() {
    const records = document.querySelector("#accountingRecordsSection");
    if (!records || document.querySelector("#paymentRestoreShortcut")) return;
    const shortcut = document.createElement("div");
    shortcut.id = "paymentRestoreShortcut";
    shortcut.className = "payment-restore-shortcut";
    shortcut.innerHTML = `<strong>Need to record a payment?</strong><button class="secondary" type="button">Open payment form</button>`;
    records.prepend(shortcut);
    shortcut.querySelector("button")?.addEventListener("click", () => {
      showAccountingSection("actions");
      setTimeout(() => document.querySelector("#clientPaymentsPanel")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    });
  }

  function repair() {
    movePaymentsToActions();
    addRecordsShortcut();
  }

  document.addEventListener("click", () => setTimeout(repair, 120), true);
  document.addEventListener("submit", () => setTimeout(repair, 250), true);
  window.addEventListener("hashchange", () => setTimeout(repair, 250));
  setTimeout(repair, 250);
  setTimeout(repair, 1000);
  setTimeout(repair, 2500);
})();

} catch (e) { console.warn("patch failed: payment-visibility-fix.js", e); }
/* ---- status-updated-at-fix.js ---- */
try {
(() => {
  const updatedAtSql = `alter table public.quotes add column if not exists updated_at timestamptz default now();`;

  function isUpdatedAtError(error) {
    return /record\s+"new"\s+has\s+no\s+field\s+"updated_at"/i.test(String(error?.message || error || ""));
  }

  function explainUpdatedAtError() {
    return "Supabase needs one database fix before status changes can save online. In Supabase SQL Editor, run: " + updatedAtSql;
  }

  function saveStatusLocally(id, patch) {
    state.quotes = (state.quotes || []).map((quote) => quote.id === id ? { ...quote, ...patch } : quote);
    saveState();
    render();
  }

  async function updateQuoteWithUpdatedAtGuide(id, patch) {
    if (typeof sbIsConnected === "function" && sbIsConnected() && typeof sbRequest === "function" && typeof sbIsUuid === "function" && sbIsUuid(id) && patch.status) {
      try {
        await sbRequest(`quotes?id=eq.${id}`, { method: "PATCH", body: { status: patch.status } });
      } catch (error) {
        if (isUpdatedAtError(error)) {
          saveStatusLocally(id, patch);
          alert(explainUpdatedAtError() + " The quote was moved in this browser, but Supabase will not keep it online until the SQL is run.");
          return;
        }
        alert(`Could not update quote status in Supabase: ${error.message || "Please check Supabase and try again."}`);
        return;
      }
    }
    saveStatusLocally(id, patch);
  }

  window.wesetUpdatedAtFixSql = updatedAtSql;

  if (typeof updateQuote === "function") updateQuote = updateQuoteWithUpdatedAtGuide;

  if (typeof sbShowError === "function") {
    const oldShowError = sbShowError;
    sbShowError = function sbShowErrorWithUpdatedAtGuide(error) {
      if (isUpdatedAtError(error)) {
        alert(explainUpdatedAtError());
        return;
      }
      oldShowError(error);
    };
  }
})();

} catch (e) { console.warn("patch failed: status-updated-at-fix.js", e); }
/* ---- email-pdf-clean-fix.js ---- */
try {
(() => {
  const edgeFunctionUrl = "https://xonmwexosjogdgmahrvr.supabase.co/functions/v1/send-quote-email";
  const fallbackCompany = {
    name: "Easy office set up ltd",
    address1: "130 clapton common",
    address2: "London, London E5 9AG",
    vat: "VAT Registration No. 497601164",
    email: "accounts@weset.co.uk",
    phone: "+447380907868",
    terms: "Net 15",
    logoUrl: "assets/weset-logo-live.jpg"
  };
  const escapeHtml = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");

  function companyDetails() {
    if (typeof window.wesetGetCompanyDetails === "function") return { ...fallbackCompany, ...window.wesetGetCompanyDetails() };
    return { ...fallbackCompany, ...(window.wesetCompanyDetails || {}) };
  }

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function invoiceNumber(quote) {
    return `INV-${quoteRef(quote).replace(/^Q-?/i, "")}`;
  }

  function getClientSafe(quote) {
    return typeof getClient === "function" ? getClient(quote.clientId) : { company: "Client", contact: "", email: "" };
  }

  function quoteItemsSafe(quote) {
    if (typeof quoteItems === "function") return quoteItems(quote);
    return quote.items || [];
  }

  function totalsForQuote(quote) {
    if (typeof window.wesetQuoteTotals === "function") return window.wesetQuoteTotals(quote);
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    return { subtotal: costs.total || 0, vatEnabled: false, vatRate: 0, vatAmount: 0, total: costs.total || 0 };
  }

  function itemDescription(item, quote) {
    return item.description || item.notes || quote.notes || `Office setup for ${quote.premises || "client site"}`;
  }

  function itemRows(quote) {
    return quoteItemsSafe(quote).map((item, index) => {
      const qty = Number(item.quantity || 1);
      const rate = Number(item.unitCost || 0);
      return { index: index + 1, product: item.name || "Services", description: itemDescription(item, quote), qty, rate, amount: qty * rate };
    });
  }

  function safeDate(value) {
    return value || new Date().toISOString().slice(0, 10);
  }

  function documentHtml(kind, quote) {
    const company = companyDetails();
    const client = getClientSafe(quote);
    const totals = totalsForQuote(quote);
    const rows = itemRows(quote);
    const reference = kind === "Invoice" ? invoiceNumber(quote) : quoteRef(quote);
    const date = safeDate(quote.createdAt?.slice?.(0, 10));
    const dueDate = safeDate(quote.requiredDate || quote.dueDate);
    const title = kind.toUpperCase();
    return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1d2528;background:#ffffff;max-width:900px;margin:0 auto;padding:0;">
      <div style="display:grid;grid-template-columns:1.15fr .85fr;gap:24px;padding:42px 48px 22px;align-items:start;">
        <div><h1 style="color:#0d6f9f;font-size:20px;letter-spacing:2px;margin:0 0 8px;">${escapeHtml(title)}</h1><p style="font-size:12px;line-height:1.45;margin:0;"><strong>${escapeHtml(company.name)}</strong><br>${escapeHtml(company.address1)}<br>${escapeHtml(company.address2)}<br>${escapeHtml(company.vat)}</p></div>
        <div style="display:grid;grid-template-columns:1fr;gap:10px;justify-items:end;"><p style="font-size:12px;line-height:1.45;margin:0;text-align:left;width:100%;max-width:250px;">${escapeHtml(company.email)}<br>${escapeHtml(company.phone)}</p><div style="background:#eeeeee;border-radius:2px;padding:12px 18px;width:260px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.12);"><img src="${escapeHtml(company.logoUrl || fallbackCompany.logoUrl)}" alt="WeSet" style="display:block;width:100%;height:auto;"></div></div>
      </div>
      <div style="background:#eaf3fb;padding:22px 48px 28px;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:70px;margin-bottom:34px;"><div><h2 style="font-size:12px;margin:0 0 6px;">Bill to</h2><p style="font-size:13px;line-height:1.45;margin:0;">${escapeHtml(client.company || client.contact || "Client")}<br>${escapeHtml(client.contact || "")}<br>${escapeHtml(client.email || "")}</p></div><div><h2 style="font-size:12px;margin:0 0 6px;">Ship to</h2><p style="font-size:13px;line-height:1.45;margin:0;">${escapeHtml(client.company || client.contact || "Client")}<br>${escapeHtml(quote.premises || "")}</p></div></div>
        <div style="border-top:1px dashed #ccd7df;padding-top:24px;max-width:280px;"><h2 style="font-size:13px;margin:0 0 8px;">${escapeHtml(kind)} details</h2><p style="font-size:13px;line-height:1.55;margin:0;">${escapeHtml(kind)} no.: ${escapeHtml(reference)}<br>Terms: ${escapeHtml(company.terms || "Net 15")}<br>${escapeHtml(kind)} date: ${escapeHtml(date)}<br>Due date: ${escapeHtml(dueDate)}</p></div>
      </div>
      <div style="padding:30px 48px 34px;"><table style="border-collapse:collapse;width:100%;font-size:12px;"><thead><tr><th style="padding:10px 8px;text-align:left;width:30px;">#</th><th style="padding:10px 8px;text-align:left;width:27%;">Product or service</th><th style="padding:10px 8px;text-align:left;">Description</th><th style="padding:10px 8px;text-align:right;width:55px;">Qty</th><th style="padding:10px 8px;text-align:right;width:85px;">Rate</th><th style="padding:10px 8px;text-align:right;width:95px;">Amount</th><th style="padding:10px 8px;text-align:right;width:75px;">VAT</th></tr></thead><tbody>${rows.map((row) => `<tr><td style="border-top:1px solid #e2e6e8;padding:13px 8px;vertical-align:top;">${row.index}.</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;vertical-align:top;font-weight:700;line-height:1.45;">${escapeHtml(row.product)}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;vertical-align:top;line-height:1.45;">${escapeHtml(row.description)}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;text-align:right;vertical-align:top;">${row.qty}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;text-align:right;vertical-align:top;">${moneyText(row.rate)}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;text-align:right;vertical-align:top;">${moneyText(row.amount)}</td><td style="border-top:1px solid #e2e6e8;padding:13px 8px;text-align:right;vertical-align:top;">${totals.vatEnabled ? `${totals.vatRate}% S` : "No VAT"}</td></tr>`).join("") || `<tr><td colspan="7" style="border-top:1px solid #e2e6e8;padding:13px 8px;">Office setup services</td></tr>`}</tbody></table>
        <div style="display:grid;grid-template-columns:1fr 270px;gap:28px;margin-top:18px;align-items:start;"><div></div><div style="font-size:13px;"><div style="display:flex;justify-content:space-between;border-top:1px solid #e2e6e8;padding:10px 0;"><span>Subtotal</span><span>${moneyText(totals.subtotal)}</span></div><div style="display:flex;justify-content:space-between;border-top:1px solid #e2e6e8;padding:10px 0;"><span>Includes VAT @ ${totals.vatEnabled ? totals.vatRate : 0}%</span><span>${moneyText(totals.vatAmount)}</span></div><div style="display:flex;justify-content:space-between;border-top:1px solid #d2d9dd;padding:16px 0 0;font-size:16px;font-weight:800;"><span>Total</span><span>${moneyText(totals.total)}</span></div></div></div>
      </div>
    </div>`;
  }

  function designedEmail(kind, quote, options = {}) {
    const company = companyDetails();
    const client = getClientSafe(quote);
    const totals = totalsForQuote(quote);
    const reference = options.reference || (kind === "Invoice" ? invoiceNumber(quote) : quoteRef(quote));
    return `<div style="margin:0;background:#eef5f4;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#1d2528;"><div style="max-width:720px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden;border:1px solid #d9e0e1;"><div style="background:#145c58;color:#ffffff;padding:24px 28px;"><div style="display:inline-block;background:#ffffff;color:#145c58;border-radius:6px;padding:8px 12px;font-size:24px;font-weight:800;line-height:1;">WeSet</div><h1 style="font-size:26px;line-height:1.2;margin:18px 0 0;">${escapeHtml(kind)} ${escapeHtml(reference)}</h1><p style="margin:8px 0 0;color:#dce8ea;">Office setup, quoted clearly.</p></div><div style="padding:24px 28px;font-size:15px;line-height:1.6;"><p style="margin-top:0;">Hello ${escapeHtml(client.contact || "")},</p><p>${kind === "Invoice" ? "Your invoice is ready. The professional PDF invoice is attached." : "Your quote is ready. The professional PDF quote is attached."}</p><div style="background:#e8f3f1;border-radius:8px;margin:18px 0;padding:16px;"><p style="margin:0 0 6px;"><strong>Reference:</strong> ${escapeHtml(reference)}</p><p style="margin:0 0 6px;"><strong>Setup address:</strong> ${escapeHtml(quote.premises || "")}</p><p style="margin:0;"><strong>Total:</strong> ${moneyText(totals.total)}</p></div><p style="margin-bottom:0;">Kind regards,<br><strong>${escapeHtml(company.name || "WeSet")}</strong></p></div></div></div>`;
  }

  function structuredText(kind, quote) {
    const company = companyDetails();
    const client = getClientSafe(quote);
    const totals = totalsForQuote(quote);
    const reference = kind === "Invoice" ? invoiceNumber(quote) : quoteRef(quote);
    return [`DOC_TYPE: ${kind}`, `REFERENCE: ${reference}`, `QUOTE_REF: ${quoteRef(quote)}`, `DATE: ${new Date().toISOString().slice(0, 10)}`, `DUE_DATE: ${quote.requiredDate || ""}`, `FROM_COMPANY: ${company.name}`, `FROM_ADDRESS1: ${company.address1}`, `FROM_ADDRESS2: ${company.address2}`, `FROM_VAT: ${company.vat}`, `FROM_EMAIL: ${company.email}`, `FROM_PHONE: ${company.phone}`, `TERMS: ${company.terms || "Net 15"}`, `CLIENT_COMPANY: ${client.company || client.contact || "Client"}`, `CLIENT_CONTACT: ${client.contact || ""}`, `CLIENT_EMAIL: ${client.email || ""}`, `SHIP_TO: ${quote.premises || ""}`, ...itemRows(quote).map((row) => `ITEM: ${row.product} | DESC: ${row.description} | QTY: ${row.qty} | RATE: ${moneyText(row.rate)} | AMOUNT: ${moneyText(row.amount)} | VAT: ${totals.vatEnabled ? `${totals.vatRate}% S` : "No VAT"}`), `SUBTOTAL: ${moneyText(totals.subtotal)}`, `VAT_LABEL: Includes VAT @ ${totals.vatEnabled ? totals.vatRate : 0}%`, `VAT_AMOUNT: ${moneyText(totals.vatAmount)}`, `TOTAL: ${moneyText(totals.total)}`, "", `Hello ${client.contact || ""},`, `Your ${kind.toLowerCase()} ${reference} is ready. The PDF is attached.`, "Kind regards,", company.name || "WeSet"].join("\n");
  }

  window.wesetQuoteInvoiceHtml = (quote) => documentHtml("Quote", quote);
  window.wesetQuoteEmailPayload = (quote) => {
    const client = getClientSafe(quote);
    const reference = quoteRef(quote);
    return { to: client.email || "", subject: `Quote ${reference}`, text: structuredText("Quote", quote), html: designedEmail("Quote", quote, { reference }), reference, invoiceHtml: documentHtml("Quote", quote) };
  };
  window.wesetInvoiceEmailPayload = (quote) => {
    const client = getClientSafe(quote);
    const reference = invoiceNumber(quote);
    return { to: client.email || "", subject: `Invoice ${reference}`, text: structuredText("Invoice", quote), html: designedEmail("Invoice", quote, { reference }), reference, invoiceHtml: documentHtml("Invoice", quote) };
  };

  function functionToken() {
    if (typeof sbAnonKey !== "undefined" && sbAnonKey) return sbAnonKey;
    try { return JSON.parse(localStorage.getItem(sessionKey) || "{}").accessToken || ""; } catch { return ""; }
  }

  window.wesetSendCleanEmail = async (kind, quoteId) => {
    const quote = (state.quotes || []).find((entry) => entry.id === quoteId);
    if (!quote) throw new Error("Quote was not found in the app.");
    const payload = kind === "Invoice" && typeof window.wesetInvoiceEmailPayload === "function" ? window.wesetInvoiceEmailPayload(quote) : window.wesetQuoteEmailPayload(quote);
    if (!payload.to) throw new Error("This client does not have an email address saved.");
    const token = functionToken();
    if (!token) throw new Error("The email sender is missing the Supabase anon token. Refresh the app and try again.");
    const response = await fetch(edgeFunctionUrl, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ quoteId: quote.id, ...payload }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || "Email sender is not configured yet.");
    if (typeof updateQuote === "function") await updateQuote(quote.id, { status: "Sent" });
    return data;
  };
})();

} catch (e) { console.warn("patch failed: email-pdf-clean-fix.js", e); }
/* ---- ui-email-fix.js ---- */
try {
(() => {
  const edgeFunctionUrl = "https://xonmwexosjogdgmahrvr.supabase.co/functions/v1/send-quote-email";

  const style = document.createElement("style");
  style.textContent = `
    dialog {
      border: 0 !important;
      border-radius: 8px !important;
      margin: auto !important;
      max-height: min(96dvh, calc(100vh - 10px)) !important;
      max-width: min(1180px, calc(100vw - 10px)) !important;
      overflow: hidden !important;
      padding: 0 !important;
      width: min(1180px, calc(100vw - 10px)) !important;
    }
    dialog .dialog-card { max-height: min(96dvh, calc(100vh - 10px)) !important; overflow: auto !important; overscroll-behavior: contain !important; padding: 16px !important; width: 100% !important; }
    dialog .panel-head:first-child { background: #fff !important; border-bottom: 1px solid var(--line, #d9e0e1) !important; margin: -16px -16px 12px !important; padding: 12px 16px !important; position: sticky !important; top: -16px !important; z-index: 5 !important; }
    dialog .dialog-actions { background: #fff !important; border-top: 1px solid var(--line, #d9e0e1) !important; bottom: -16px !important; margin: 8px -16px -16px !important; padding: 12px 16px !important; position: sticky !important; z-index: 4 !important; }
    dialog .email-preview { max-height: 46dvh !important; overflow: auto !important; }
    dialog #quoteEmailText { min-height: 140px !important; max-height: 26dvh !important; }
    .send-in-app-button { background: #145c58 !important; color: #fff !important; }
    .send-in-app-button[disabled] { cursor: wait !important; opacity: 0.72 !important; }
    @media (max-width: 700px) {
      dialog { border-radius: 0 !important; height: 100dvh !important; max-height: 100dvh !important; max-width: 100vw !important; width: 100vw !important; }
      dialog .dialog-card, dialog .dialog-card.wide, dialog .dialog-card.client-dialog-card, dialog .dialog-card.email-dialog { border-radius: 0 !important; grid-template-columns: 1fr !important; height: 100dvh !important; max-height: 100dvh !important; width: 100vw !important; }
      dialog .dialog-card .form-grid, dialog .dialog-card.wide .form-grid, dialog .dialog-card.client-dialog-card, dialog .address-grid, dialog .permission-grid, dialog .selected-item { grid-template-columns: 1fr !important; }
      dialog .span-2, dialog .dialog-card.client-dialog-card .address-builder, dialog .dialog-card.client-dialog-card button[type="submit"] { grid-column: 1 / -1 !important; }
      dialog .dialog-actions, dialog .card-actions { align-items: stretch !important; flex-direction: column !important; }
      dialog .dialog-actions > *, dialog .card-actions > * { width: 100% !important; }
    }
  `;
  document.head.appendChild(style);

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function moneyText(value) {
    if (typeof formatMoney === "function") return formatMoney(value);
    if (typeof money === "function") return money(value);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(value || 0);
  }

  function dateText(value) {
    if (typeof formatDate === "function") return formatDate(value);
    if (typeof date === "function") return date(value);
    return value || "No date";
  }

  function fallbackEmail(quote) {
    const client = typeof getClient === "function" ? getClient(quote.clientId) : {};
    const costs = typeof quoteCosts === "function" ? quoteCosts(quote) : { total: 0 };
    const items = typeof quoteItems === "function" ? quoteItems(quote) : (quote.items || []);
    const lines = items.map((item) => `- ${item.quantity || 1} x ${item.name || "Item"} at ${moneyText(item.unitCost || 0)}`).join("\n");
    const reference = quoteRef(quote);
    const subject = `WeSet quote ${reference}`;
    const text = `Hello ${client.contact || ""},\n\nThank you for asking WeSet to quote for your office setup.\n\nQuote reference: ${reference}\nSetup address: ${quote.premises || ""}\nRequired date: ${dateText(quote.requiredDate)}\n\nItems:\n${lines || "Items listed in the quote."}\n\nTotal estimate: ${moneyText(costs.total)}\n\nKind regards,\nWeSet`;
    return { to: client.email || "", subject, text, html: "", reference };
  }

  function quoteEmail(quote) {
    const client = typeof getClient === "function" ? getClient(quote.clientId) : {};
    const payload = typeof window.wesetQuoteEmailPayload === "function" ? window.wesetQuoteEmailPayload(quote) : fallbackEmail(quote);
    return { ...payload, to: payload.to || client.email || "" };
  }

  function functionToken() {
    if (typeof sbAnonKey !== "undefined" && sbAnonKey) return sbAnonKey;
    try { return JSON.parse(localStorage.getItem(sessionKey) || "{}").accessToken || ""; } catch { return ""; }
  }

  async function sendQuoteInApp(id, button = null) {
    const quote = (state.quotes || []).find((entry) => entry.id === id);
    if (!quote) return;
    const email = quoteEmail(quote);
    if (!email.to) return alert("This client does not have an email address saved. Add the client email first, then send the quote.");
    const token = functionToken();
    if (!token) return alert("The email sender is missing the Supabase anon token. Refresh the app and try again.");

    const oldText = button?.textContent || "Send from app";
    if (button) { button.disabled = true; button.textContent = "Sending..."; }
    try {
      const response = await fetch(edgeFunctionUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ quoteId: quote.id, to: email.to, subject: email.subject, text: email.text, html: email.html, reference: email.reference, invoiceHtml: typeof window.wesetQuoteInvoiceHtml === "function" ? window.wesetQuoteInvoiceHtml(quote) : email.html })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || data.message || "Email sender is not configured yet.");
      alert(`Quote email sent to ${email.to}.`);
      if (typeof updateQuote === "function") updateQuote(quote.id, { status: "Sent" });
    } catch (error) {
      alert(`Could not send straight from the app yet: ${error.message || "Email service is not configured."}\n\nIf you just updated the Edge Function, redeploy it in Supabase so it can accept designed HTML and attachments.`);
    } finally {
      if (button) { button.disabled = false; button.textContent = oldText; }
    }
  }

  function addDirectEmailButtons() {
    document.querySelectorAll("[data-send-quote]").forEach((button) => {
      const id = button.dataset.sendQuote;
      if (!id || button.parentElement?.querySelector(`[data-send-in-app="${CSS.escape(id)}"]`)) return;
      const sendButton = document.createElement("button");
      sendButton.className = "primary send-in-app-button";
      sendButton.dataset.sendInApp = id;
      sendButton.type = "button";
      sendButton.textContent = "Send from app";
      button.insertAdjacentElement("beforebegin", sendButton);
    });
  }

  function enhanceEmailDialog() {
    const link = document.querySelector("#emailQuoteLink");
    if (!link) return;
    link.textContent = "Open email app";
  }

  const oldRenderQuotes = typeof renderQuotes === "function" ? renderQuotes : null;
  if (oldRenderQuotes) renderQuotes = function renderQuotesWithEmail() { oldRenderQuotes(); addDirectEmailButtons(); enhanceEmailDialog(); };
  const oldRenderDashboard = typeof renderDashboard === "function" ? renderDashboard : null;
  if (oldRenderDashboard) renderDashboard = function renderDashboardWithEmail() { oldRenderDashboard(); addDirectEmailButtons(); enhanceEmailDialog(); };

  document.addEventListener("click", (event) => {
    const sendButton = event.target.closest?.("[data-send-in-app]");
    if (!sendButton) return;
    event.preventDefault();
    event.stopPropagation();
    sendQuoteInApp(sendButton.dataset.sendInApp, sendButton);
  }, true);

  const oldShowQuoteEmail = typeof showQuoteEmail === "function" ? showQuoteEmail : null;
  if (oldShowQuoteEmail) showQuoteEmail = function showQuoteEmailAndEnhance(id) { oldShowQuoteEmail(id); enhanceEmailDialog(); };

  if (typeof render === "function") render();
  addDirectEmailButtons();
  enhanceEmailDialog();
})();

} catch (e) { console.warn("patch failed: ui-email-fix.js", e); }
/* ---- send-preview-confirm-fix.js ---- */
try {
(() => {
  const edgeFunctionUrl = "https://xonmwexosjogdgmahrvr.supabase.co/functions/v1/send-quote-email";

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const style = document.createElement("style");
  style.textContent = `
    .send-preview-dialog { border:0 !important; border-radius:8px !important; max-height:min(96dvh,calc(100vh - 16px)) !important; max-width:min(1160px,calc(100vw - 16px)) !important; padding:0 !important; width:min(1160px,calc(100vw - 16px)) !important; }
    .send-preview-card { background:#fff; border-radius:8px; display:grid; max-height:min(96dvh,calc(100vh - 16px)); overflow:hidden; }
    .send-preview-head,.send-preview-actions { align-items:center; background:#fff; display:flex; gap:10px; justify-content:space-between; padding:14px 16px; }
    .send-preview-head { border-bottom:1px solid var(--line,#d9e0e1); }
    .send-preview-head h2 { font-size:18px; margin:0; }
    .send-preview-head p { color:var(--muted,#687478); margin:4px 0 0; }
    .send-preview-body { display:grid; gap:14px; grid-template-columns:minmax(0,.92fr) minmax(0,1.08fr); max-height:calc(96dvh - 138px); overflow:auto; padding:16px; }
    .send-preview-panel { border:1px solid var(--line,#d9e0e1); border-radius:8px; display:grid; gap:10px; min-width:0; overflow:hidden; }
    .send-preview-panel h3 { background:#f8fbfa; border-bottom:1px solid var(--line,#d9e0e1); font-size:14px; margin:0; padding:10px 12px; }
    .send-preview-meta { display:grid; gap:8px; padding:12px; }
    .send-preview-meta div { display:grid; gap:3px; }
    .send-preview-meta span { color:var(--muted,#687478); font-size:11px; font-weight:800; text-transform:uppercase; }
    .send-preview-meta strong,.send-preview-meta p { margin:0; overflow-wrap:anywhere; }
    .send-preview-email,.send-preview-attachment { background:#eef5f4; max-height:58dvh; overflow:auto; padding:12px; }
    .send-preview-email-frame,.send-preview-attachment-frame { background:#fff; border:1px solid #d9e0e1; border-radius:8px; box-shadow:0 8px 22px rgba(18,35,39,.08); margin:0 auto; max-width:760px; overflow:hidden; }
    .send-preview-warning { background:#fff7ed; border:1px solid #fed7aa; border-radius:8px; color:#7c2d12; font-weight:700; margin:0; padding:10px 12px; }
    .send-preview-actions { border-top:1px solid var(--line,#d9e0e1); flex-wrap:wrap; }
    .send-preview-actions button { min-height:36px; }
    .send-preview-confirm[disabled] { cursor:wait !important; opacity:.72 !important; }
    @media (max-width:760px) {
      .send-preview-dialog { border-radius:0 !important; height:100dvh !important; max-height:100dvh !important; max-width:100vw !important; width:100vw !important; }
      .send-preview-card { border-radius:0; height:100dvh; max-height:100dvh; }
      .send-preview-body { grid-template-columns:1fr; max-height:calc(100dvh - 152px); padding:12px; }
      .send-preview-email,.send-preview-attachment { max-height:none; }
      .send-preview-actions { align-items:stretch; display:grid; grid-template-columns:1fr; }
      .send-preview-actions button { width:100%; }
    }
  `;
  document.head.appendChild(style);

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => entry.id === quote?.id);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function getQuote(id) {
    return (state.quotes || []).find((entry) => entry.id === id);
  }

  function getClientSafe(quote) {
    return (state.clients || []).find((client) => client.id === quote?.clientId)
      || (typeof getClient === "function" ? getClient(quote?.clientId) : null)
      || { company: "Client", contact: "", email: "" };
  }

  function moneyText(value) {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));
  }

  function companyDetails() {
    if (typeof window.wesetGetCompanyDetails === "function") return window.wesetGetCompanyDetails();
    return window.wesetCompanyDetails || { name: "WeSet", address1: "", address2: "", vat: "", email: "", phone: "", terms: "Net 15" };
  }

  function quoteDetails(kind, quote) {
    const saved = typeof window.wesetGetQuoteDocumentDetails === "function"
      ? window.wesetGetQuoteDocumentDetails(kind, quote)
      : null;
    let rows = Array.isArray(saved?.rows) ? saved.rows.filter((row) => row?.product || Number(row?.rate || 0)) : [];
    if (!rows.length) {
      rows = (Array.isArray(quote?.items) ? quote.items : []).map((item) => ({
        product: item.name || "Item or service",
        description: item.documentDescription || item.description || item.notes || quote.notes || quote.premises || "",
        qty: Number(item.quantity || 1),
        rate: Number(item.unitCost || 0),
        vat: ""
      }));
    }

    const vat = typeof window.wesetQuoteTotals === "function" ? window.wesetQuoteTotals(quote) : {};
    const storedSubtotal = Number(quote?.supplyTotal || 0) + Number(quote?.servicesTotal || 0) || Number(quote?.storedTotal || 0);
    if (!rows.length && storedSubtotal) {
      rows = [{
        product: "Quoted office setup",
        description: quote.notes || `Office setup for ${quote.premises || "client site"}`,
        qty: 1,
        rate: storedSubtotal,
        vat: ""
      }];
    }

    const subtotal = rows.reduce((sum, row) => sum + Number(row.qty || 0) * Number(row.rate || 0), 0);
    const vatEnabled = saved ? !/^includes vat @ 0%$/i.test(String(saved.vatLabel || "")) : Boolean(vat.vatEnabled);
    const vatRate = Number(vat.vatRate || String(saved?.vatLabel || "").match(/[\d.]+/)?.[0] || 0);
    const vatAmount = saved?.vatAmount != null ? Number(saved.vatAmount || 0) : (vatEnabled ? subtotal * vatRate / 100 : 0);
    const reference = saved?.reference || (kind === "Invoice" ? `INV-${quoteRef(quote).replace(/^Q-?/i, "")}` : quoteRef(quote));
    return {
      reference,
      issueDate: saved?.issueDate || new Date().toISOString().slice(0, 10),
      dueDate: saved?.dueDate || quote.requiredDate || "",
      billTo: saved?.billTo || "",
      shipTo: saved?.shipTo || quote.premises || "",
      rows,
      subtotal,
      vatRate,
      vatAmount,
      total: subtotal + vatAmount,
      vatLabel: saved?.vatLabel || `VAT @ ${vatEnabled ? vatRate : 0}%`
    };
  }

  function structuredText(kind, quote, details, client) {
    const company = companyDetails();
    const billTo = String(details.billTo || "").split("\n");
    return [
      `DOC_TYPE: ${kind}`,
      `REFERENCE: ${details.reference}`,
      `QUOTE_REF: ${quoteRef(quote)}`,
      `DATE: ${details.issueDate}`,
      `DUE_DATE: ${details.dueDate}`,
      `FROM_COMPANY: ${company.name || "WeSet"}`,
      `FROM_ADDRESS1: ${company.address1 || ""}`,
      `FROM_ADDRESS2: ${company.address2 || ""}`,
      `FROM_VAT: ${company.vat || ""}`,
      `FROM_EMAIL: ${company.email || ""}`,
      `FROM_PHONE: ${company.phone || ""}`,
      `TERMS: ${company.terms || "Net 15"}`,
      `CLIENT_COMPANY: ${billTo[0] || client.company || client.contact || "Client"}`,
      `CLIENT_CONTACT: ${billTo[1] || client.contact || ""}`,
      `CLIENT_EMAIL: ${billTo[2] || client.email || ""}`,
      `SHIP_TO: ${String(details.shipTo || "").replace(/\n/g, ", ")}`,
      ...details.rows.map((row) => `ITEM: ${row.product || "Item or service"} | DESC: ${row.description || ""} | QTY: ${Number(row.qty || 1)} | RATE: ${moneyText(row.rate)} | AMOUNT: ${moneyText(Number(row.qty || 1) * Number(row.rate || 0))} | VAT: ${row.vat || details.vatLabel}`),
      `SUBTOTAL: ${moneyText(details.subtotal)}`,
      `VAT_LABEL: ${details.vatLabel}`,
      `VAT_AMOUNT: ${moneyText(details.vatAmount)}`,
      `TOTAL: ${moneyText(details.total)}`,
      "",
      `Hello ${client.contact || ""},`,
      `Your ${kind.toLowerCase()} ${details.reference} is ready. The PDF is attached.`,
      "Kind regards,",
      company.name || "WeSet"
    ].join("\n");
  }

  function documentHtml(kind, quote, details, client) {
    const company = companyDetails();
    const rows = details.rows.map((row, index) => `<tr>
      <td>${index + 1}</td><td><strong>${escapeHtml(row.product || "Item or service")}</strong></td>
      <td>${escapeHtml(row.description || "")}</td><td style="text-align:right">${Number(row.qty || 1)}</td>
      <td style="text-align:right">${moneyText(row.rate)}</td><td style="text-align:right">${moneyText(Number(row.qty || 1) * Number(row.rate || 0))}</td>
      <td style="text-align:right">${escapeHtml(row.vat || details.vatLabel)}</td>
    </tr>`).join("");
    return `<div style="background:#fff;color:#1d2528;font-family:Arial,Helvetica,sans-serif;margin:0 auto;max-width:900px;padding:36px 42px;">
      <div style="display:flex;justify-content:space-between;gap:24px;"><div><h1 style="color:#0d6f9f;font-size:22px;margin:0 0 10px;">${escapeHtml(kind.toUpperCase())}</h1><strong>${escapeHtml(company.name || "WeSet")}</strong><p>${escapeHtml(company.address1 || "")}<br>${escapeHtml(company.address2 || "")}<br>${escapeHtml(company.vat || "")}</p></div><div><strong>${escapeHtml(details.reference)}</strong><p>${escapeHtml(company.email || "")}<br>${escapeHtml(company.phone || "")}</p></div></div>
      <div style="background:#eaf3fb;display:grid;gap:24px;grid-template-columns:1fr 1fr;margin:20px -42px;padding:22px 42px;"><div><strong>Bill to</strong><p>${escapeHtml(client.company || client.contact || "Client")}<br>${escapeHtml(client.contact || "")}<br>${escapeHtml(client.email || "")}</p></div><div><strong>Ship to</strong><p>${escapeHtml(String(details.shipTo || "")).replace(/\n/g, "<br>")}</p></div></div>
      <table style="border-collapse:collapse;font-size:12px;width:100%;"><thead><tr><th>#</th><th>Product or service</th><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th><th>VAT</th></tr></thead><tbody>${rows}</tbody></table>
      <div style="margin-left:auto;margin-top:20px;width:280px;"><p style="display:flex;justify-content:space-between;"><span>Subtotal</span><strong>${moneyText(details.subtotal)}</strong></p><p style="display:flex;justify-content:space-between;"><span>${escapeHtml(details.vatLabel)}</span><strong>${moneyText(details.vatAmount)}</strong></p><p style="border-top:1px solid #ccd5d8;display:flex;font-size:17px;justify-content:space-between;padding-top:12px;"><strong>Total</strong><strong>${moneyText(details.total)}</strong></p></div>
    </div>`;
  }

  function fallbackPayload(kind, quote) {
    const client = getClientSafe(quote);
    const details = quoteDetails(kind, quote);
    const reference = details.reference;
    const html = `<div style="margin:0;background:#eef5f4;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#1d2528;"><div style="max-width:720px;margin:0 auto;background:#ffffff;border-radius:8px;border:1px solid #d9e0e1;overflow:hidden;"><div style="background:#145c58;color:#fff;padding:24px 28px;"><div style="display:inline-block;background:#fff;color:#145c58;border-radius:6px;padding:8px 12px;font-size:24px;font-weight:800;">WeSet</div><h1 style="margin:18px 0 0;font-size:26px;">${escapeHtml(kind)} ${escapeHtml(reference)}</h1></div><div style="padding:24px 28px;"><p>Hello ${escapeHtml(client.contact || "")},</p><p>Your WeSet ${kind.toLowerCase()} is ready. The PDF is attached.</p><p>Kind regards,<br><strong>WeSet</strong></p></div></div></div>`;
    const text = structuredText(kind, quote, details, client);
    return { to: client.email || "", subject: `WeSet ${kind.toLowerCase()} ${reference}`, text, html, reference, invoiceHtml: documentHtml(kind, quote, details, client) };
  }

  function payloadFor(kind, quote) {
    const complete = fallbackPayload(kind, quote);
    const generated = kind === "Invoice" && typeof window.wesetInvoiceEmailPayload === "function"
      ? window.wesetInvoiceEmailPayload(quote)
      : kind === "Quote" && typeof window.wesetQuoteEmailPayload === "function"
        ? window.wesetQuoteEmailPayload(quote)
        : null;
    if (!generated) return complete;
    const hasItems = /^ITEM:/im.test(String(generated.text || ""));
    return {
      ...complete,
      ...generated,
      text: hasItems ? generated.text : complete.text,
      invoiceHtml: generated.invoiceHtml || complete.invoiceHtml
    };
  }

  function token() {
    if (typeof sbAnonKey !== "undefined" && sbAnonKey) return sbAnonKey;
    try { return JSON.parse(localStorage.getItem(sessionKey) || "{}").accessToken || ""; } catch { return ""; }
  }

  function ensureDialog() {
    let dialog = document.querySelector("#sendPreviewDialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "sendPreviewDialog";
    dialog.className = "send-preview-dialog";
    dialog.innerHTML = `<div class="send-preview-card">
      <div class="send-preview-head"><div><h2 id="sendPreviewTitle">Preview before sending</h2><p id="sendPreviewSub">Check what the client will receive.</p></div><button class="icon-btn" id="sendPreviewClose" type="button" aria-label="Close">x</button></div>
      <div class="send-preview-body">
        <section class="send-preview-panel"><h3>Email details</h3><div class="send-preview-meta" id="sendPreviewMeta"></div></section>
        <section class="send-preview-panel"><h3>Email design preview</h3><div class="send-preview-email"><div class="send-preview-email-frame" id="sendPreviewEmail"></div></div></section>
        <section class="send-preview-panel" style="grid-column:1 / -1;"><h3>Attached PDF preview</h3><div class="send-preview-attachment"><div class="send-preview-attachment-frame" id="sendPreviewAttachment"></div></div></section>
      </div>
      <div class="send-preview-actions"><button class="secondary" id="sendPreviewCancel" type="button">Go back</button><button class="primary send-preview-confirm" id="sendPreviewConfirm" type="button">Confirm & send</button></div>
    </div>`;
    document.body.appendChild(dialog);
    dialog.querySelector("#sendPreviewClose")?.addEventListener("click", () => dialog.close());
    dialog.querySelector("#sendPreviewCancel")?.addEventListener("click", () => dialog.close());
    return dialog;
  }

  function openPreview(kind, id) {
    const quote = getQuote(id);
    if (!quote) return;
    const client = getClientSafe(quote);
    const payload = payloadFor(kind, quote);
    if (!/^ITEM:/im.test(String(payload.text || ""))) throw new Error("This quote has no saved items or prices. Edit the quote and add at least one item before sending it.");
    const dialog = ensureDialog();
    dialog.querySelector("#sendPreviewTitle").textContent = kind === "Invoice" ? "Preview invoice email" : "Preview quote email";
    dialog.querySelector("#sendPreviewSub").textContent = "This is what the client will receive before you confirm sending.";
    dialog.querySelector("#sendPreviewMeta").innerHTML = `${!payload.to ? `<p class="send-preview-warning">This client has no email address saved. Add the email before sending.</p>` : ""}
      <div><span>To</span><strong>${escapeHtml(payload.to || "Missing client email")}</strong></div>
      <div><span>Client</span><strong>${escapeHtml(client.company || client.contact || "Client")}</strong></div>
      <div><span>Subject</span><strong>${escapeHtml(payload.subject || "")}</strong></div>
      <div><span>Reference</span><strong>${escapeHtml(payload.reference || quoteRef(quote))}</strong></div>
      <div><span>Attachment</span><p>${kind === "Invoice" ? "Designed invoice PDF" : "Designed quote PDF"}</p></div>`;
    dialog.querySelector("#sendPreviewEmail").innerHTML = payload.html || "";
    dialog.querySelector("#sendPreviewAttachment").innerHTML = payload.invoiceHtml || payload.html || "";
    const confirm = dialog.querySelector("#sendPreviewConfirm");
    confirm.textContent = kind === "Invoice" ? "Confirm & send invoice" : "Confirm & send quote";
    confirm.dataset.kind = kind;
    confirm.dataset.quote = id;
    confirm.disabled = !payload.to;
    dialog.showModal();
  }

  async function send(kind, id, button) {
    const quote = getQuote(id);
    if (!quote) throw new Error("Quote was not found in the app.");
    const payload = payloadFor(kind, quote);
    if (!payload.to) throw new Error("This client does not have an email address saved.");
    const auth = token();
    if (!auth) throw new Error("The email sender is missing the Supabase anon token. Refresh the app and try again.");
    const response = await fetch(edgeFunctionUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth}` },
      body: JSON.stringify({ quoteId: quote.id, ...payload })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || "Email sender is not configured yet.");
    if (typeof updateQuote === "function") await updateQuote(quote.id, { status: "Sent" });
    alert(`${kind} email sent to ${payload.to}.`);
  }

  window.addEventListener("click", (event) => {
    const quoteButton = event.target.closest?.("[data-send-in-app]");
    const invoiceButton = event.target.closest?.("[data-send-invoice]");
    if (!quoteButton && !invoiceButton) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    openPreview(invoiceButton ? "Invoice" : "Quote", invoiceButton?.dataset.sendInvoice || quoteButton?.dataset.sendInApp);
  }, true);

  document.addEventListener("click", async (event) => {
    const confirm = event.target.closest?.("#sendPreviewConfirm");
    if (!confirm) return;
    event.preventDefault();
    const dialog = document.querySelector("#sendPreviewDialog");
    const oldText = confirm.textContent;
    confirm.disabled = true;
    confirm.textContent = confirm.dataset.kind === "Invoice" ? "Sending invoice..." : "Sending quote...";
    try {
      await send(confirm.dataset.kind || "Quote", confirm.dataset.quote, confirm);
      dialog?.close();
      if (typeof render === "function") render();
    } catch (error) {
      alert(`Could not send yet: ${error.message || "Please check the email setup and try again."}`);
    } finally {
      confirm.disabled = false;
      confirm.textContent = oldText;
    }
  });

  window.wesetOpenSendPreview = (type, id) => openPreview(type === "invoice" ? "Invoice" : "Quote", id);
})();


} catch (e) { console.warn("patch failed: send-preview-confirm-fix.js", e); }
/* ---- expand-window-fix.js ---- */
try {
(() => {
  const expandedClass = "weset-expanded-window";
  const bodyLockedClass = "weset-window-expanded-open";
  const backdropClass = "weset-expanded-backdrop";

  function ensureStyles() {
    if (document.querySelector("#expandWindowFixStyles")) return;
    const style = document.createElement("style");
    style.id = "expandWindowFixStyles";
    style.textContent = `
      body.${bodyLockedClass} { overflow: hidden; }
      .${backdropClass} { background: rgba(17, 34, 38, .42); bottom: 0; left: 0; position: fixed; right: 0; top: 0; z-index: 9996; }
      .weset-expand-btn { align-items: center; background: #edf2f3; border: 0; border-radius: 6px; color: #145c58; cursor: pointer; display: inline-flex; font: inherit; font-size: 12px; font-weight: 800; justify-content: center; min-height: 32px; padding: 0 10px; white-space: nowrap; }
      .weset-expand-btn:hover { background: #dfe9ea; }
      .panel-head .weset-expand-btn { margin-left: auto; }
      .weset-expandable-window { min-width: 0; }
      .weset-expandable-window > .table-wrap, .weset-expandable-window .report-table-wrap, .weset-expandable-window .catalog-list, .weset-expandable-window .list, .weset-expandable-window .timeline, .weset-expandable-window .install-board, .weset-expandable-window .selected-items { max-height: min(62vh, 720px); overflow: auto; }
      .${expandedClass} { background: #fff !important; border: 1px solid #d8e2e3 !important; border-radius: 10px !important; bottom: 18px !important; box-shadow: 0 24px 90px rgba(0,0,0,.24) !important; display: block !important; left: max(18px, calc((100vw - 1280px) / 2)) !important; margin: 0 !important; max-height: calc(100vh - 36px) !important; max-width: 1280px !important; overflow: auto !important; padding: 18px !important; position: fixed !important; right: max(18px, calc((100vw - 1280px) / 2)) !important; top: 18px !important; transform: none !important; width: auto !important; z-index: 9997 !important; }
      .${expandedClass} > .table-wrap, .${expandedClass} .report-table-wrap, .${expandedClass} .catalog-list, .${expandedClass} .list, .${expandedClass} .timeline, .${expandedClass} .install-board, .${expandedClass} .selected-items { max-height: calc(100vh - 150px) !important; overflow: auto !important; }
      .${expandedClass} table { min-width: 900px; }
      dialog.${expandedClass} { border: 0 !important; height: auto !important; max-height: calc(100vh - 36px) !important; max-width: 1280px !important; padding: 0 !important; width: calc(100vw - 36px) !important; }
      dialog.${expandedClass} .dialog-card, dialog.${expandedClass} .client-history-card, dialog.${expandedClass} .invoice-created-card { border-radius: 10px !important; max-height: calc(100vh - 36px) !important; max-width: 1280px !important; overflow: auto !important; width: 100% !important; }
      .weset-expanded-toolbar { align-items: center; background: #145c58; border-radius: 8px; color: #fff; display: none; gap: 10px; justify-content: space-between; margin: 0 0 14px; padding: 10px 12px; position: sticky; top: 0; z-index: 2; }
      .${expandedClass} > .weset-expanded-toolbar { display: flex; }
      .weset-expanded-toolbar strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .weset-expanded-toolbar button { background: #fff; color: #145c58; min-height: 34px; }
      @media (max-width: 720px) {
        .weset-expand-btn { min-height: 34px; padding: 0 8px; }
        .${expandedClass} { border-radius: 8px !important; bottom: 10px !important; left: 10px !important; max-height: calc(100vh - 20px) !important; padding: 12px !important; right: 10px !important; top: 10px !important; }
        dialog.${expandedClass} { max-height: calc(100vh - 20px) !important; width: calc(100vw - 20px) !important; }
        dialog.${expandedClass} .dialog-card, dialog.${expandedClass} .client-history-card, dialog.${expandedClass} .invoice-created-card { max-height: calc(100vh - 20px) !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function titleFor(node) {
    return node.querySelector("h1,h2,h3")?.textContent?.trim() || node.getAttribute("aria-label") || "Details";
  }

  function ensureBackdrop() {
    let backdrop = document.querySelector(`.${backdropClass}`);
    if (backdrop) return backdrop;
    backdrop = document.createElement("div");
    backdrop.className = backdropClass;
    backdrop.addEventListener("click", closeExpanded);
    document.body.appendChild(backdrop);
    return backdrop;
  }

  function closeExpanded() {
    document.querySelectorAll(`.${expandedClass}`).forEach((node) => {
      node.classList.remove(expandedClass);
      node.querySelector(":scope > .weset-expanded-toolbar")?.remove();
      node.querySelectorAll(":scope .weset-expand-btn").forEach((button) => button.textContent = "Expand");
    });
    document.querySelector(`.${backdropClass}`)?.remove();
    document.body.classList.remove(bodyLockedClass);
  }

  function openExpanded(node) {
    closeExpanded();
    ensureBackdrop();
    node.classList.add(expandedClass);
    document.body.classList.add(bodyLockedClass);
    if (!node.querySelector(":scope > .weset-expanded-toolbar")) {
      const toolbar = document.createElement("div");
      toolbar.className = "weset-expanded-toolbar";
      toolbar.innerHTML = `<strong>${titleFor(node)}</strong><button type="button">Close expanded view</button>`;
      toolbar.querySelector("button")?.addEventListener("click", closeExpanded);
      node.prepend(toolbar);
    }
    node.querySelectorAll(":scope .weset-expand-btn").forEach((button) => button.textContent = "Close expanded view");
  }

  function toggleExpanded(node) {
    if (node.classList.contains(expandedClass)) closeExpanded();
    else openExpanded(node);
  }

  function addButtonToPanel(panel) {
    if (!panel || panel.dataset.expandReady === "1") return;
    const head = panel.querySelector(":scope > .panel-head") || panel.querySelector(".panel-head");
    if (!head) return;
    panel.classList.add("weset-expandable-window");
    panel.dataset.expandReady = "1";
    const button = document.createElement("button");
    button.className = "weset-expand-btn";
    button.type = "button";
    button.textContent = "Expand";
    button.title = "Expand this area inside the app";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleExpanded(panel);
    });
    head.appendChild(button);
  }

  function addButtonToDialog(dialog) {
    if (!dialog || dialog.dataset.expandReady === "1") return;
    const head = dialog.querySelector(".panel-head");
    if (!head) return;
    dialog.dataset.expandReady = "1";
    const button = document.createElement("button");
    button.className = "weset-expand-btn";
    button.type = "button";
    button.textContent = "Expand";
    button.title = "Expand this window inside the app";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleExpanded(dialog);
    });
    const closeButton = head.querySelector(".icon-btn, .ghost, button[aria-label='Close']");
    if (closeButton) head.insertBefore(button, closeButton);
    else head.appendChild(button);
  }

  function install() {
    ensureStyles();
    document.querySelectorAll(".panel").forEach(addButtonToPanel);
    document.querySelectorAll("dialog").forEach(addButtonToDialog);
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.querySelector(`.${expandedClass}`)) closeExpanded();
  });

  const observer = new MutationObserver(() => {
    if (window.requestIdleCallback) requestIdleCallback(install, { timeout: 500 });
    else setTimeout(install, 100);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(install, 250);
  setTimeout(install, 1200);
})();

} catch (e) { console.warn("patch failed: expand-window-fix.js", e); }
/* ---- app-fit-screen-fix.js ---- */
try {
(() => {
  const style = document.createElement("style");
  style.textContent = `
    html,
    body {
      min-height: 100%;
      overflow-x: hidden !important;
    }

    .app-shell {
      grid-template-columns: minmax(212px, 240px) minmax(0, 1fr) !important;
      height: 100dvh !important;
      min-height: 100dvh !important;
      overflow: hidden !important;
    }

    .sidebar {
      gap: 16px !important;
      max-height: 100dvh !important;
      overflow: auto !important;
      padding: 18px !important;
    }

    .brand-mark.full-logo {
      max-width: 218px !important;
    }

    .nav {
      gap: 6px !important;
    }

    .nav-item {
      min-height: 38px !important;
      padding: 6px 10px !important;
    }

    .sidebar-card {
      gap: 8px !important;
      padding: 12px !important;
    }

    .main {
      height: 100dvh !important;
      overflow: auto !important;
      padding: 18px !important;
    }

    .topbar {
      align-items: flex-start !important;
      gap: 12px !important;
      margin-bottom: 14px !important;
    }

    .top-actions {
      align-items: flex-end !important;
      gap: 8px !important;
    }

    .search {
      width: min(300px, 34vw) !important;
    }

    .metrics {
      gap: 10px !important;
      grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)) !important;
      margin-bottom: 14px !important;
    }

    .metric {
      padding: 12px !important;
    }

    .metric strong {
      font-size: 24px !important;
      margin-top: 4px !important;
    }

    .dashboard-grid,
    .work-grid,
    .accounting-grid {
      align-items: start !important;
      gap: 14px !important;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)) !important;
    }

    .accounting-grid.lower {
      margin-top: 14px !important;
    }

    .panel {
      padding: 14px !important;
    }

    .panel-head {
      align-items: flex-start !important;
      gap: 8px !important;
      margin-bottom: 12px !important;
    }

    .list,
    .timeline,
    .install-board,
    .catalog-list,
    .accounts-summary,
    .breakdown-list {
      gap: 10px !important;
      min-width: 0 !important;
    }

    .table-wrap {
      max-width: 100% !important;
      overflow: auto !important;
    }

    #clientsView .table-wrap,
    #usersView .table-wrap,
    #accountingView .table-wrap,
    #quotesView .table-wrap,
    #installationsView .table-wrap {
      max-height: calc(100dvh - 250px) !important;
    }

    table {
      min-width: 680px !important;
    }

    #usersView table,
    #accountingView table {
      min-width: 620px !important;
    }

    th,
    td {
      padding: 10px 8px !important;
    }

    .catalog-list {
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)) !important;
    }

    .catalog-item {
      gap: 10px !important;
      grid-template-columns: minmax(0, 1fr) minmax(160px, 190px) !important;
      padding: 10px !important;
    }

    #itemsView .panel {
      max-height: calc(100dvh - 132px) !important;
      overflow: hidden !important;
    }

    #itemsView .catalog-list {
      align-content: start !important;
      display: grid !important;
      gap: 9px !important;
      grid-template-columns: 1fr !important;
      max-height: calc(100dvh - 210px) !important;
      overflow: auto !important;
      padding-right: 3px !important;
    }

    #itemsView .catalog-item,
    #itemsView .item-catalog-row {
      align-items: center !important;
      background: #ffffff !important;
      border: 1px solid #dfe8e5 !important;
      border-radius: 8px !important;
      box-shadow: 0 4px 14px rgba(18, 35, 39, 0.055) !important;
      display: grid !important;
      gap: 12px !important;
      grid-template-columns: minmax(0, 1fr) minmax(132px, 160px) minmax(150px, 176px) !important;
      min-height: 94px !important;
      padding: 12px 14px !important;
      width: 100% !important;
    }

    #itemsView .item-catalog-main {
      display: grid !important;
      gap: 4px !important;
      min-width: 0 !important;
    }

    #itemsView .item-catalog-main h3 {
      font-size: 15px !important;
      line-height: 1.2 !important;
      margin: 0 !important;
    }

    #itemsView .item-description,
    #itemsView .item-code-line {
      line-height: 1.32 !important;
      margin: 0 !important;
    }

    #itemsView .item-description {
      color: #34464a !important;
    }

    #itemsView .item-code-line {
      color: #687478 !important;
      font-size: 12px !important;
    }

    #itemsView .item-catalog-price {
      align-items: flex-start !important;
      display: grid !important;
      gap: 4px !important;
      justify-items: start !important;
      min-width: 0 !important;
    }

    #itemsView .item-catalog-price strong {
      color: #122327 !important;
      font-size: 18px !important;
      line-height: 1.15 !important;
    }

    #itemsView .item-catalog-price .badge {
      max-width: 148px !important;
    }

    #itemsView .item-catalog-actions {
      align-items: center !important;
      display: grid !important;
      gap: 7px !important;
      grid-template-columns: 1fr 1fr !important;
      justify-self: stretch !important;
    }

    #itemsView .item-catalog-actions button {
      min-height: 34px !important;
      padding: 0 10px !important;
      width: 100% !important;
    }

    #itemsView .item-catalog-actions .danger {
      color: #a2413a !important;
    }

    .quote-status-board {
      gap: 10px !important;
      grid-template-columns: repeat(auto-fit, minmax(236px, 1fr)) !important;
    }

    .quote-status-column {
      max-height: calc(100dvh - 226px) !important;
      overflow: auto !important;
      padding: 10px !important;
    }

    .quote-card,
    .install-card,
    .client-mini {
      padding: 10px !important;
    }

    .quote-card .quote-record-actions,
    .quote-card .quote-status-actions,
    .card-actions,
    .dialog-actions,
    .address-actions {
      gap: 6px !important;
    }

    .quote-action-row,
    .quote-action-group.is-tools .quote-action-row {
      grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)) !important;
    }

    .form-grid,
    .address-grid,
    .permission-grid,
    .options {
      gap: 10px !important;
    }

    .address-builder,
    .item-builder,
    fieldset {
      padding: 10px !important;
    }

    .selected-items {
      max-height: 34dvh !important;
      overflow: auto !important;
      padding-right: 2px !important;
    }

    .selected-item {
      gap: 8px !important;
      grid-template-columns: minmax(0, 1.35fr) 84px 104px 94px 34px !important;
      padding: 8px !important;
    }

    dialog {
      max-height: calc(100dvh - 16px) !important;
      max-width: min(1120px, calc(100vw - 16px)) !important;
    }

    .dialog-card,
    dialog > div,
    .modal-card {
      max-height: calc(100dvh - 16px) !important;
      overflow: auto !important;
      padding: 14px !important;
    }

    .dialog-card.wide {
      width: min(1060px, calc(100vw - 16px)) !important;
    }

    .dialog-card.email-dialog {
      width: min(1160px, calc(100vw - 16px)) !important;
    }

    .dialog-card.client-dialog-card {
      width: min(900px, calc(100vw - 16px)) !important;
    }

    .email-preview {
      max-height: 48dvh !important;
    }

    .send-preview-dialog,
    .doc-edit-dialog {
      height: min(96dvh, calc(100vh - 16px)) !important;
      max-height: min(96dvh, calc(100vh - 16px)) !important;
      max-width: min(1160px, calc(100vw - 16px)) !important;
      width: min(1160px, calc(100vw - 16px)) !important;
    }

    .send-preview-card,
    .doc-edit-card {
      height: 100% !important;
      max-height: 100% !important;
      overflow: hidden !important;
    }

    .send-preview-body,
    .doc-edit-body {
      max-height: none !important;
      min-height: 0 !important;
      overflow: auto !important;
    }

    .send-preview-email,
    .send-preview-attachment,
    .doc-edit-preview {
      max-height: none !important;
      min-height: 0 !important;
      overflow: auto !important;
    }

    .send-preview-attachment-frame,
    .doc-edit-preview-frame {
      max-width: min(100%, 820px) !important;
    }

    .send-preview-attachment-frame > div,
    .doc-edit-preview-frame > div {
      transform-origin: top center !important;
    }

    .doc-edit-lines {
      max-height: 32dvh !important;
      overflow: auto !important;
    }

    .doc-edit-line {
      grid-template-columns: minmax(140px, .9fr) minmax(180px, 1.3fr) 64px 92px 92px 34px !important;
    }

    .status-badge,
    .badge,
    [class*="badge"] {
      flex: 0 0 auto !important;
      max-width: 150px !important;
    }

    @media (max-width: 1180px) {
      .dashboard-grid,
      .work-grid,
      .accounting-grid {
        grid-template-columns: 1fr !important;
      }

      .quote-status-column {
        max-height: none !important;
      }
    }

    @media (max-width: 980px) {
      .app-shell {
        grid-template-columns: 1fr !important;
        height: auto !important;
        min-height: 100dvh !important;
        overflow: visible !important;
      }

      .sidebar {
        max-height: none !important;
        overflow: visible !important;
      }

      .main {
        height: auto !important;
        min-height: 100dvh !important;
        overflow: visible !important;
      }

      .search {
        width: 100% !important;
      }

      .top-actions {
        align-items: stretch !important;
        width: 100% !important;
      }

      #itemsView .panel,
      #itemsView .catalog-list {
        max-height: none !important;
        overflow: visible !important;
      }
    }

    @media (max-width: 760px) {
      .main,
      .sidebar {
        padding: 14px !important;
      }

      .metrics,
      .dashboard-grid,
      .work-grid,
      .accounting-grid,
      .catalog-list,
      .quote-status-board,
      .install-board,
      .form-grid,
      .address-grid,
      .permission-grid,
      .options,
      .dialog-card.wide .form-grid,
      .dialog-card.client-dialog-card {
        grid-template-columns: 1fr !important;
      }

      .span-2,
      .address-grid label:first-child {
        grid-column: 1 / -1 !important;
      }

      .catalog-item,
      .selected-item,
      .doc-edit-line,
      #itemsView .catalog-item,
      #itemsView .item-catalog-row {
        grid-template-columns: 1fr !important;
      }

      #itemsView .item-catalog-actions {
        grid-template-columns: 1fr 1fr !important;
      }

      table {
        min-width: 640px !important;
      }

      .send-preview-dialog,
      .doc-edit-dialog {
        border-radius: 0 !important;
        height: 100dvh !important;
        max-height: 100dvh !important;
        max-width: 100vw !important;
        width: 100vw !important;
      }

      .send-preview-body,
      .doc-edit-body {
        grid-template-columns: 1fr !important;
      }

      .send-preview-actions,
      .doc-edit-actions {
        align-items: stretch !important;
        display: grid !important;
        grid-template-columns: 1fr !important;
      }

      .send-preview-actions button,
      .doc-edit-actions button,
      .card-actions button,
      .dialog-actions button {
        width: 100% !important;
      }
    }
  `;
  document.head.appendChild(style);
})();

} catch (e) { console.warn("patch failed: app-fit-screen-fix.js", e); }
/* ---- document-fit-screen-fix.js ---- */
try {
(() => {
  const style = document.createElement("style");
  style.textContent = `
    .send-preview-dialog,
    .doc-edit-dialog {
      height: min(96dvh, calc(100vh - 16px)) !important;
      max-height: min(96dvh, calc(100vh - 16px)) !important;
    }

    .send-preview-card,
    .doc-edit-card {
      height: 100% !important;
      grid-template-rows: auto minmax(0, 1fr) auto !important;
    }

    .send-preview-body,
    .doc-edit-body {
      min-height: 0 !important;
      overflow: auto !important;
    }

    .send-preview-body {
      grid-template-columns: minmax(260px, 0.68fr) minmax(360px, 1fr) !important;
      padding: 12px !important;
    }

    .send-preview-panel {
      min-height: 0 !important;
    }

    .send-preview-email,
    .send-preview-attachment {
      max-height: none !important;
      min-height: 0 !important;
      overflow: auto !important;
      padding: 10px !important;
    }

    .send-preview-email-frame {
      max-width: min(720px, 100%) !important;
      width: 100% !important;
    }

    .send-preview-attachment-frame {
      align-items: flex-start !important;
      background: #eef5f4 !important;
      border: 0 !important;
      box-shadow: none !important;
      display: flex !important;
      justify-content: center !important;
      max-width: 100% !important;
      overflow: visible !important;
      width: 100% !important;
    }

    .send-preview-attachment-frame > div {
      border: 1px solid #d9e0e1 !important;
      box-shadow: 0 8px 22px rgba(18, 35, 39, 0.08) !important;
      flex: 0 0 auto !important;
      max-width: 900px !important;
      transform-origin: top center !important;
      width: min(900px, 100%) !important;
    }

    @media (max-width: 1180px) and (min-width: 761px) {
      .send-preview-body {
        grid-template-columns: 300px minmax(0, 1fr) !important;
      }
      .send-preview-attachment-frame > div {
        transform: scale(0.82) !important;
        width: 900px !important;
        margin-bottom: -110px !important;
      }
      .send-preview-email-frame {
        transform: scale(0.92) !important;
        transform-origin: top center !important;
        margin-bottom: -24px !important;
      }
    }

    @media (max-width: 980px) and (min-width: 761px) {
      .send-preview-body {
        grid-template-columns: 260px minmax(0, 1fr) !important;
      }
      .send-preview-attachment-frame > div {
        transform: scale(0.70) !important;
        margin-bottom: -170px !important;
      }
      .send-preview-email-frame {
        transform: scale(0.86) !important;
        margin-bottom: -44px !important;
      }
    }

    @media (min-width: 1280px) {
      .send-preview-dialog {
        max-width: min(1240px, calc(100vw - 20px)) !important;
        width: min(1240px, calc(100vw - 20px)) !important;
      }
      .send-preview-body {
        grid-template-columns: 330px minmax(0, 1fr) !important;
      }
    }

    @media (max-width: 760px) {
      .send-preview-dialog,
      .doc-edit-dialog {
        height: 100dvh !important;
        max-height: 100dvh !important;
      }
      .send-preview-body {
        grid-template-columns: 1fr !important;
      }
      .send-preview-attachment-frame {
        justify-content: flex-start !important;
        overflow-x: auto !important;
      }
      .send-preview-attachment-frame > div {
        min-width: 780px !important;
        transform: scale(0.74) !important;
        transform-origin: top left !important;
        margin-bottom: -170px !important;
      }
      .send-preview-email-frame {
        max-width: 100% !important;
        transform: none !important;
      }
    }

    @media (max-height: 760px) and (min-width: 761px) {
      .send-preview-head,
      .send-preview-actions,
      .doc-edit-head,
      .doc-edit-actions {
        padding: 10px 14px !important;
      }
      .send-preview-body {
        gap: 10px !important;
        max-height: calc(96dvh - 106px) !important;
      }
      .send-preview-attachment-frame > div {
        transform: scale(0.66) !important;
        margin-bottom: -210px !important;
      }
      .send-preview-email-frame {
        transform: scale(0.82) !important;
        margin-bottom: -58px !important;
      }
    }
  `;
  document.head.appendChild(style);
})();

} catch (e) { console.warn("patch failed: document-fit-screen-fix.js", e); }
/* ---- design-cleanup-fix.js ---- */
try {
(() => {
  const style = document.createElement("style");
  style.textContent = `
    :root {
      --clean-shadow: 0 10px 28px rgba(18, 35, 39, 0.07);
      --clean-shadow-small: 0 4px 14px rgba(18, 35, 39, 0.06);
    }

    body {
      background:
        linear-gradient(145deg, rgba(57, 181, 74, 0.16), rgba(20, 92, 88, 0.10) 48%, rgba(255, 255, 255, 0.42)),
        #eef6f1 !important;
    }

    .app-shell {
      background:
        linear-gradient(145deg, rgba(57, 181, 74, 0.20), rgba(20, 92, 88, 0.12) 46%, rgba(255, 255, 255, 0.40)),
        #eef6f1 !important;
    }

    .main {
      padding: clamp(16px, 2.2vw, 28px) !important;
    }

    .topbar,
    .card-top,
    .toolbar,
    .card-actions,
    .top-actions {
      gap: 10px !important;
      min-width: 0 !important;
    }

    .topbar,
    .top-actions,
    .card-actions {
      flex-wrap: wrap !important;
    }

    .topbar h1,
    .panel h2,
    .quote-card h3,
    .client-mini h3,
    .catalog-item h3,
    .install-card h3 {
      letter-spacing: 0 !important;
      min-width: 0 !important;
      overflow-wrap: anywhere !important;
    }

    .topbar h1 {
      font-size: clamp(24px, 2.4vw, 32px) !important;
      line-height: 1.15 !important;
      margin-bottom: 4px !important;
    }

    .panel h2 {
      font-size: 18px !important;
      line-height: 1.25 !important;
    }

    .quote-card h3,
    .client-mini h3,
    .catalog-item h3,
    .install-card h3 {
      font-size: 15px !important;
      line-height: 1.25 !important;
      margin: 0 !important;
    }

    .panel,
    .metric,
    .quote-card,
    .client-mini,
    .catalog-item,
    .install-card,
    .modal-card,
    .dialog-card,
    dialog > div,
    .invoice-notice,
    .quote-record-actions,
    .quote-status-actions {
      border-color: #dfe8e5 !important;
      border-radius: 8px !important;
      box-shadow: var(--clean-shadow-small) !important;
      min-width: 0 !important;
    }

    .panel,
    .modal-card,
    .dialog-card,
    dialog > div {
      box-shadow: var(--clean-shadow) !important;
    }

    .panel {
      padding: clamp(14px, 1.6vw, 20px) !important;
    }

    .metric,
    .quote-card,
    .client-mini,
    .catalog-item,
    .install-card {
      overflow: hidden !important;
    }

    .quote-status-board {
      align-items: start !important;
      gap: 14px !important;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)) !important;
      width: 100% !important;
    }

    .quote-status-column {
      gap: 10px !important;
      min-width: 0 !important;
      padding: 10px !important;
    }

    .quote-card {
      display: grid !important;
      gap: 10px !important;
      padding: 12px !important;
    }

    .quote-card p,
    .quote-card div,
    .quote-card span,
    .meta,
    .muted,
    td,
    th {
      min-width: 0 !important;
      overflow-wrap: anywhere !important;
    }

    .card-top {
      align-items: start !important;
      display: grid !important;
      grid-template-columns: minmax(0, 1fr) auto !important;
    }

    .badge,
    .status-badge,
    [class*="badge"] {
      align-items: center !important;
      border-radius: 999px !important;
      display: inline-flex !important;
      font-size: 12px !important;
      font-weight: 800 !important;
      line-height: 1.1 !important;
      max-width: 160px !important;
      min-height: 24px !important;
      overflow: hidden !important;
      padding: 5px 9px !important;
      text-overflow: ellipsis !important;
      white-space: nowrap !important;
    }

    button,
    a.as-link,
    input,
    select,
    textarea {
      max-width: 100% !important;
    }

    button,
    a.as-link {
      line-height: 1.15 !important;
      min-width: 0 !important;
      text-align: center !important;
      white-space: normal !important;
      word-break: normal !important;
      overflow-wrap: anywhere !important;
    }

    input,
    select,
    textarea {
      min-height: 38px !important;
    }

    textarea {
      line-height: 1.35 !important;
    }

    .quote-card .quote-record-actions {
      background: #f8fbfa !important;
      gap: 8px !important;
      padding: 8px !important;
    }

    .quote-action-panel {
      gap: 8px !important;
      grid-template-columns: 1fr !important;
    }

    .quote-action-group {
      gap: 6px !important;
      min-width: 0 !important;
    }

    .quote-action-label,
    .quote-card .quote-status-actions::before {
      color: #5e6d70 !important;
      font-size: 10px !important;
      line-height: 1.2 !important;
    }

    .quote-action-row,
    .quote-action-group.is-tools .quote-action-row {
      gap: 6px !important;
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    }

    .quote-action-row > button,
    .quote-action-row > a.as-link,
    .card-actions button,
    .card-actions a.as-link {
      font-size: 13px !important;
      min-height: 34px !important;
      padding: 6px 9px !important;
      width: 100% !important;
    }

    .quote-card .quote-status-actions {
      background: #ffffff !important;
      gap: 6px !important;
      margin-top: 8px !important;
      padding: 8px !important;
    }

    .quote-card .quote-status-actions button,
    .status-move-button {
      font-size: 12px !important;
      min-height: 32px !important;
      padding: 5px 8px !important;
      width: 100% !important;
    }

    button.status-live-current,
    button.is-current,
    .status-move-button.is-current {
      background: #145c58 !important;
      border: 1px solid #145c58 !important;
      color: #ffffff !important;
      box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16), 0 3px 10px rgba(20,92,88,0.16) !important;
    }

    button.status-live-current::after {
      content: "" !important;
      display: none !important;
    }

    .quote-money-lines {
      background: #f8fbfa !important;
      border-radius: 8px !important;
      margin: 0 !important;
      padding: 8px !important;
    }

    .quote-money-lines div {
      gap: 10px !important;
    }

    .status-rail,
    .kanban-column,
    .items-grid,
    .clients-grid,
    .dashboard-grid,
    .work-grid,
    .accounting-grid,
    .metrics {
      gap: 14px !important;
    }

    table {
      table-layout: fixed !important;
      width: 100% !important;
    }

    th,
    td {
      line-height: 1.35 !important;
      vertical-align: top !important;
    }

    dialog,
    .modal,
    .inside-window {
      padding: 12px !important;
    }

    dialog .dialog-card,
    dialog > div,
    .modal-card,
    .inside-window > div {
      max-height: calc(100vh - 32px) !important;
      max-width: min(980px, calc(100vw - 24px)) !important;
      overflow: auto !important;
      width: 100% !important;
    }

    .form-grid,
    .fields-grid,
    .quote-form-grid {
      gap: 12px !important;
    }

    .form-grid > *,
    .fields-grid > *,
    .quote-form-grid > * {
      min-width: 0 !important;
    }

    @media (min-width: 920px) {
      .quote-action-panel {
        grid-template-columns: 1fr !important;
      }
    }

    @media (max-width: 900px) {
      .app-shell {
        grid-template-columns: 1fr !important;
        overflow: visible !important;
      }

      .sidebar {
        gap: 14px !important;
        padding: 16px !important;
        position: relative !important;
      }

      .nav {
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      }

      .nav-item {
        min-height: 40px !important;
      }

      .main {
        padding: 16px !important;
      }

      .topbar,
      .top-actions {
        display: grid !important;
        grid-template-columns: 1fr !important;
        width: 100% !important;
      }

      .top-actions > *,
      .search,
      .search input {
        width: 100% !important;
      }

      .metrics,
      .dashboard-grid,
      .work-grid,
      .accounting-grid {
        grid-template-columns: 1fr !important;
      }
    }

    @media (max-width: 620px) {
      .quote-status-board {
        grid-template-columns: 1fr !important;
      }

      .quote-action-row,
      .quote-action-group.is-tools .quote-action-row {
        grid-template-columns: 1fr !important;
      }

      .card-top {
        grid-template-columns: 1fr !important;
      }

      .badge,
      .status-badge,
      [class*="badge"] {
        justify-self: start !important;
        max-width: 100% !important;
      }

      .card-actions {
        display: grid !important;
        grid-template-columns: 1fr !important;
      }

      .nav {
        grid-template-columns: 1fr !important;
      }

      .panel {
        padding: 14px !important;
      }
    }
  `;
  document.head.appendChild(style);
})();

} catch (e) { console.warn("patch failed: design-cleanup-fix.js", e); }
/* ---- readability-actions-fix.js ---- */
try {
(() => {
  let tidyQueued = false;

  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function quoteById(id) {
    return (state.quotes || []).find((quote) => String(quote.id) === String(id));
  }

  function clientById(id) {
    if (typeof getClient === "function") return getClient(id);
    return (state.clients || []).find((client) => String(client.id) === String(id)) || null;
  }

  function clientName(client) {
    return String(client?.company || client?.contact || client?.email || "Client").trim() || "Client";
  }

  function quoteRef(quote) {
    const raw = String(quote?.id || "");
    if (/^Q-\d+/i.test(raw)) return raw.toUpperCase();
    const quotes = state.quotes || [];
    const index = quotes.findIndex((entry) => String(entry.id) === raw);
    return `Q-${index >= 0 ? 1001 + Math.max(0, quotes.length - 1 - index) : 1001}`;
  }

  function quoteTotal(quote) {
    if (typeof window.wesetQuoteTotals === "function") return Number(window.wesetQuoteTotals(quote).total || 0);
    if (typeof quoteCosts === "function") return Number(quoteCosts(quote).total || 0);
    return (quote.items || []).reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitCost || item.unit_cost || 0), 0);
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function quoteIdFromCard(card) {
    const statusButton = card.querySelector("[data-status]")?.dataset.status || "";
    if (statusButton) return statusButton.split(":")[0];
    return card.querySelector("[data-send-quote], [data-edit-quote], [data-delete-quote], [data-invoice-quote]")?.dataset.sendQuote
      || card.querySelector("[data-edit-quote]")?.dataset.editQuote
      || card.querySelector("[data-delete-quote]")?.dataset.deleteQuote
      || card.querySelector("[data-invoice-quote]")?.dataset.invoiceQuote
      || "";
  }

  function ensureStyles() {
    if (document.querySelector("#readabilityActionsFixStyles")) return;
    const style = document.createElement("style");
    style.id = "readabilityActionsFixStyles";
    style.textContent = `
      .clean-record-title { display: grid; gap: 3px; line-height: 1.2; }
      .clean-record-title strong { color: var(--ink,#1d2528); font-size: 16px; overflow-wrap: anywhere; }
      .clean-record-ref { color: var(--muted,#687478); display: block; font-size: 12px; font-weight: 800; letter-spacing: 0; text-transform: none; }
      .quote-card h3, .catalog-item h3, td strong { line-height: 1.22; }
      .card-actions, .invoice-row-actions, .quote-record-actions, .item-catalog-actions, .client-row-actions, .payment-row-actions, .expense-row-actions { align-items: center !important; display: flex !important; flex-wrap: wrap !important; gap: 7px !important; justify-content: flex-start !important; }
      .card-actions button, .invoice-row-actions button, .quote-record-actions button, .item-catalog-actions button, .client-row-actions button, .payment-row-actions button, .expense-row-actions button { border-radius: 7px !important; min-height: 34px !important; padding: 7px 10px !important; white-space: nowrap !important; width: auto !important; }
      .invoice-row-actions button, .report-table-wrap td:last-child button { min-width: 72px; }
      .report-table-wrap table, .table-wrap table { border-collapse: collapse; }
      .report-table-wrap td, .report-table-wrap th, .table-wrap td, .table-wrap th { line-height: 1.35; vertical-align: top; }
      .report-table-wrap td:not(:last-child), .table-wrap td:not(:last-child) { overflow-wrap: anywhere; }
      .badge { max-width: 100%; overflow-wrap: anywhere; white-space: normal !important; }
      .clean-hidden-action { display: none !important; }
      @media (max-width: 760px) { .card-actions button, .invoice-row-actions button, .quote-record-actions button, .client-row-actions button { flex: 1 1 auto; } }
    `;
    document.head.appendChild(style);
  }

  function renameButton(button) {
    if (!button || button.dataset.cleanActionFixed === "1") return;
    const text = button.textContent.trim().toLowerCase();
    if (button.matches("[data-send-quote]") || text === "prepare email") button.textContent = "Send quote";
    if (button.matches("[data-send-stored-invoice]") || text === "send") button.textContent = "Send invoice";
    if (button.matches("[data-record-invoice-payment]") || text === "payment" || text === "mark paid" || text === "paid") button.textContent = "Record payment";
    if (text === "accept") button.textContent = "Mark accepted";
    if (text === "decline") button.textContent = "Decline";
    if (text === "quote") button.textContent = "New quote";
    if (text === "history") button.textContent = "Client records";
    if (button.matches("[data-view-live-invoice]") || text === "view") button.textContent = "View";
    button.dataset.cleanActionFixed = "1";
  }

  function cleanQuoteCards() {
    document.querySelectorAll(".quote-card").forEach((card) => {
      const id = quoteIdFromCard(card);
      const quote = quoteById(id);
      if (quote) {
        const client = clientById(quote.clientId);
        const title = card.querySelector("h3");
        if (title && title.dataset.cleanTitleFixed !== quote.id) {
          title.classList.add("clean-record-title");
          title.innerHTML = `<strong>${esc(clientName(client))}</strong><span class="clean-record-ref">Quote ${esc(quoteRef(quote))} | ${esc(moneyText(quoteTotal(quote)))}</span>`;
          title.dataset.cleanTitleFixed = quote.id;
        }
      }
      card.querySelectorAll("[data-status]").forEach((button) => {
        const target = button.dataset.status?.split(":")[1] || "";
        if (target === "Sent") button.remove();
        else renameButton(button);
      });
      card.querySelectorAll("button").forEach(renameButton);
    });
  }

  function cleanClientRows() {
    document.querySelectorAll("[data-new-quote]").forEach((button) => renameButton(button));
    document.querySelectorAll("[data-client-history]").forEach((button) => renameButton(button));
  }

  function cleanSalesRows() {
    const tbody = document.querySelector("#salesTable");
    if (!tbody) return;
    [...tbody.querySelectorAll("tr")].forEach((row) => {
      const first = row.cells?.[0];
      const clientCell = row.cells?.[1];
      if (!first || first.dataset.cleanRefFixed === "1") return;
      const raw = first.textContent.trim();
      const quote = quoteById(raw);
      if (!quote) return;
      first.innerHTML = `<strong>${esc(quoteRef(quote))}</strong><span class="clean-record-ref">Quote record</span>`;
      if (clientCell && !clientCell.textContent.trim()) clientCell.textContent = clientName(clientById(quote.clientId));
      first.dataset.cleanRefFixed = "1";
    });
  }

  function cleanInvoiceRows() {
    document.querySelectorAll(".invoice-row-actions").forEach((actions) => {
      actions.querySelectorAll("[data-mark-invoice-paid], [data-mark-invoice-paid-workflow]").forEach((button) => {
        const invoiceNumber = button.dataset.markInvoicePaid || button.dataset.markInvoicePaidWorkflow || "";
        button.removeAttribute("data-mark-invoice-paid");
        button.removeAttribute("data-mark-invoice-paid-workflow");
        button.dataset.recordInvoicePayment = invoiceNumber;
      });
      actions.querySelectorAll("button").forEach((button) => {
        renameButton(button);
        const label = button.textContent.trim().toLowerCase();
        if (label === "mark sent" || label === "paid") button.remove();
      });
    });

    const table = document.querySelector("#liveInvoicesTable");
    if (!table) return;
    [...table.querySelectorAll("tr")].forEach((row) => {
      const numberCell = row.cells?.[0];
      const clientCell = row.cells?.[1];
      const quoteCell = row.cells?.[2];
      if (!numberCell || numberCell.dataset.cleanInvoiceFixed === "1") return;
      const number = numberCell.textContent.trim();
      const client = clientCell?.textContent.trim() || "Client";
      const quote = quoteCell?.textContent.trim() || "Quote";
      numberCell.innerHTML = `<strong>${esc(client)}</strong><span class="clean-record-ref">Invoice ${esc(number)} | ${esc(quote)}</span>`;
      numberCell.dataset.cleanInvoiceFixed = "1";
    });
  }

  function cleanReportButtons() {
    document.querySelectorAll("[data-export-report='pl']").forEach((button) => { button.textContent = "Export P&L"; });
    document.querySelectorAll("[data-export-report='balance']").forEach((button) => { button.textContent = "Export balance sheet"; });
    document.querySelectorAll("[data-export-report='vat']").forEach((button) => { button.textContent = "Export VAT"; });
    document.querySelectorAll("[data-export-report='invoices']").forEach((button) => { button.textContent = "Export invoices"; });
    document.querySelectorAll("button").forEach(renameButton);
  }

  function tidy() {
    tidyQueued = false;
    ensureStyles();
    cleanQuoteCards();
    cleanClientRows();
    cleanSalesRows();
    cleanInvoiceRows();
    cleanReportButtons();
  }

  function scheduleTidy(delay = 0) {
    if (tidyQueued) return;
    tidyQueued = true;
    setTimeout(tidy, delay);
  }

  const oldRender = typeof render === "function" ? render : null;
  if (oldRender) render = function renderWithReadableActions(...args) { const result = oldRender.apply(this, args); scheduleTidy(0); return result; };

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) renderAccounting = function renderAccountingWithReadableActions(...args) { const result = oldRenderAccounting.apply(this, args); scheduleTidy(0); return result; };

  document.addEventListener("click", () => scheduleTidy(120), true);
  document.addEventListener("change", () => scheduleTidy(120), true);
  const observer = new MutationObserver(() => scheduleTidy(120));
  observer.observe(document.body, { childList: true, subtree: true });
  scheduleTidy(350);
})();

} catch (e) { console.warn("patch failed: readability-actions-fix.js", e); }
/* ---- delete-button-layout-fix.js ---- */
try {
(() => {
  const style = document.createElement("style");
  style.textContent = `
    button.danger,
    .danger,
    [data-delete-item],
    [data-delete-client],
    [data-delete-quote],
    [data-delete-expense],
    [data-delete-invoice],
    [data-remove-item] {
      align-items: center !important;
      border: 1px solid rgba(162, 65, 58, 0.18) !important;
      border-radius: 6px !important;
      color: #a2413a !important;
      display: inline-flex !important;
      flex: 0 0 auto !important;
      font-size: 13px !important;
      justify-content: center !important;
      line-height: 1 !important;
      min-height: 34px !important;
      min-width: 72px !important;
      overflow: hidden !important;
      padding: 0 10px !important;
      text-align: center !important;
      white-space: nowrap !important;
      word-break: normal !important;
      overflow-wrap: normal !important;
    }

    button.danger:hover,
    [data-delete-item]:hover,
    [data-delete-client]:hover,
    [data-delete-quote]:hover,
    [data-delete-expense]:hover,
    [data-delete-invoice]:hover {
      background: #f8e7e4 !important;
    }

    .item-catalog-actions,
    .quote-record-actions,
    .card-actions,
    td:last-child {
      align-items: center !important;
    }

    #itemsView .item-catalog-actions {
      display: flex !important;
      flex-wrap: nowrap !important;
      gap: 8px !important;
      justify-content: flex-end !important;
    }

    #itemsView .item-catalog-actions button {
      width: auto !important;
    }

    #itemsView [data-edit-item],
    #itemsView [data-delete-item] {
      min-width: 78px !important;
    }

    .selected-item [data-remove-item] {
      border-radius: 50% !important;
      height: 34px !important;
      min-width: 34px !important;
      padding: 0 !important;
      width: 34px !important;
    }

    td [data-delete-expense] {
      min-width: 74px !important;
    }

    @media (max-width: 760px) {
      #itemsView .item-catalog-actions {
        justify-content: stretch !important;
      }

      #itemsView .item-catalog-actions button {
        flex: 1 1 0 !important;
        width: 100% !important;
      }
    }
  `;
  document.head.appendChild(style);
})();

} catch (e) { console.warn("patch failed: delete-button-layout-fix.js", e); }
/* ---- quote-reference-clean-fix.js ---- */
try {
(() => {
  const quoteMapKey = "weset.quote.references";
  const invoiceStoreKey = "weset.invoices";
  const uuidPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;

  const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
  const isFriendlyQuote = (value) => /^Q-\d+$/i.test(String(value || ""));

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch (_) { return fallback; }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function quotes() {
    if (typeof state !== "undefined" && Array.isArray(state.quotes)) return state.quotes;
    return readJson("weset.quotes", []);
  }

  function existingQuoteNumber(quote) {
    const values = [quote?.quoteNumber, quote?.quote_number, quote?.reference, quote?.ref, quote?.number, quote?.id];
    const found = values.map((value) => String(value || "").trim().toUpperCase()).find(isFriendlyQuote);
    return found || "";
  }

  function highestNumber(map) {
    return Object.values(map).reduce((max, value) => {
      const number = Number(String(value || "").replace(/\D/g, ""));
      return Number.isFinite(number) ? Math.max(max, number) : max;
    }, 1000);
  }

  function nextReference(map) {
    return `Q-${highestNumber(map) + 1}`;
  }

  function assignReference(id, map = null) {
    const saved = map || buildReferenceMap(false);
    const key = String(id || "");
    if (!key) return "";
    if (isFriendlyQuote(key)) return key.toUpperCase();
    if (!saved[key]) {
      saved[key] = nextReference(saved);
      writeJson(quoteMapKey, saved);
    }
    return saved[key];
  }

  function buildReferenceMap(save = true) {
    const saved = readJson(quoteMapKey, {});
    const map = { ...saved };
    const rows = [...quotes()];
    let highest = highestNumber(map);

    rows.forEach((quote) => {
      const id = String(quote?.id || "");
      if (!id) return;
      const friendly = existingQuoteNumber(quote);
      if (friendly) {
        map[id] = friendly;
        highest = Math.max(highest, Number(friendly.replace(/\D/g, "")) || highest);
      }
    });

    rows
      .filter((quote) => quote?.id && !map[String(quote.id)])
      .sort((a, b) => String(a.createdAt || a.created_at || a.requiredDate || a.id).localeCompare(String(b.createdAt || b.created_at || b.requiredDate || b.id)))
      .forEach((quote) => {
        highest += 1;
        map[String(quote.id)] = `Q-${highest}`;
      });

    if (save) writeJson(quoteMapKey, map);
    return map;
  }

  function quoteReference(input) {
    const quote = typeof input === "object" && input ? input : quotes().find((entry) => String(entry.id) === String(input));
    const id = String(quote?.id || input || "");
    if (isFriendlyQuote(id)) return id.toUpperCase();
    const map = buildReferenceMap();
    return map[id] || assignReference(id, map) || "Q-1001";
  }

  function invoiceReferenceForQuoteId(id) {
    return `INV-${quoteReference(id).replace(/^Q-?/i, "")}`;
  }

  function replaceReferences(value) {
    let text = String(value ?? "");
    const map = buildReferenceMap();
    const unknown = [...new Set(text.match(uuidPattern) || [])];
    unknown.forEach((id) => assignReference(id, map));
    Object.entries(map).forEach(([id, ref]) => {
      if (!id || !ref) return;
      text = text.replaceAll(`INV-${id}`, `INV-${ref.replace(/^Q-?/i, "")}`);
      text = text.replaceAll(`Quote ${id}`, `Quote ${ref}`);
      text = text.replaceAll(id, ref);
    });
    return text.replace(uuidPattern, (match) => map[match] || assignReference(match, map) || match);
  }

  function repairInvoiceNumbers() {
    const rows = readJson(invoiceStoreKey, []);
    if (!Array.isArray(rows) || !rows.length) return;
    let changed = false;
    const repaired = rows.map((invoice) => {
      const quoteId = invoice.quoteId || invoice.quote_id || "";
      const current = String(invoice.invoiceNumber || invoice.invoice_number || invoice.id || "");
      if (!quoteId || !isUuid(quoteId)) return invoice;
      const friendly = invoiceReferenceForQuoteId(quoteId);
      if (current === friendly) return invoice;
      if (!isUuid(current) && !/^INV-[0-9a-f-]{20,}$/i.test(current)) return invoice;
      changed = true;
      return { ...invoice, id: friendly, invoiceNumber: friendly, invoice_number: friendly };
    });
    if (changed) writeJson(invoiceStoreKey, repaired);
  }

  function cleanTextNode(node) {
    const next = replaceReferences(node.nodeValue);
    if (next !== node.nodeValue) node.nodeValue = next;
  }

  function cleanVisibleInputs() {
    document.querySelectorAll("input, textarea").forEach((field) => {
      const id = String(field.id || "");
      const name = String(field.name || "");
      const safeVisibleReferenceField = /invoice|quote|subject|message|reference|search/i.test(`${id} ${name}`);
      if (!safeVisibleReferenceField) return;
      const next = replaceReferences(field.value);
      if (next !== field.value) field.value = next;
    });
  }

  function cleanDocument() {
    buildReferenceMap();
    repairInvoiceNumbers();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "OPTION"].includes(parent.tagName)) return NodeFilter.FILTER_REJECT;
        return uuidPattern.test(node.nodeValue || "") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(cleanTextNode);
    cleanVisibleInputs();
  }

  const schedule = (() => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(cleanDocument, 90);
    };
  })();

  window.wesetQuoteReference = quoteReference;
  window.wesetInvoiceReferenceForQuote = invoiceReferenceForQuoteId;
  window.wesetCleanQuoteReferences = cleanDocument;

  const oldNextQuoteId = typeof nextQuoteId === "function" ? nextQuoteId : null;
  if (oldNextQuoteId) {
    nextQuoteId = function friendlyNextQuoteId() {
      const map = buildReferenceMap();
      return nextReference(map);
    };
  }

  const observer = new MutationObserver(schedule);
  if (document.body) observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener("input", schedule, true);
  document.addEventListener("click", () => setTimeout(cleanDocument, 150), true);
  window.addEventListener("storage", schedule);
  setTimeout(cleanDocument, 300);
  setTimeout(cleanDocument, 1200);
})();

} catch (e) { console.warn("patch failed: quote-reference-clean-fix.js", e); }
/* ---- app-final-cleanup-fix.js ---- */
try {
(() => {
  const sessionKeyName = typeof sessionKey !== "undefined" ? sessionKey : "we-set-session";
  const invoiceStoreKey = "weset.invoices";

  function hasSession() {
    try {
      const session = JSON.parse(localStorage.getItem(sessionKeyName) || "null");
      return Boolean(session?.accessToken || session?.id || session?.email);
    } catch (_) {
      return false;
    }
  }

  function readJson(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch (_) { return fallback; }
  }

  function invoiceForQuote(quoteId) {
    return readJson(invoiceStoreKey, []).find((invoice) => String(invoice.quoteId || invoice.quote_id) === String(quoteId));
  }

  function ensureStyles() {
    if (document.querySelector("#appFinalCleanupStyles")) return;
    const style = document.createElement("style");
    style.id = "appFinalCleanupStyles";
    style.textContent = `
      .app-shell { min-width: 0; }
      .panel, .quote-card, .catalog-item, .install-card { overflow: hidden; }
      .panel-head { align-items: flex-start; gap: 12px; }
      .panel-head > div { min-width: 0; }
      .panel-head h2, .panel-head h3, .quote-card h3, .catalog-item h3 { overflow-wrap: anywhere; }
      .card-actions, .invoice-row-actions, .quote-record-actions, .stage-action-row { align-items: center; display: flex; flex-wrap: wrap; gap: 7px; }
      .card-actions button, .invoice-row-actions button, .quote-record-actions button, .stage-action-row button { border-radius: 7px !important; min-height: 34px !important; padding: 7px 10px !important; width: auto !important; }
      .ghost.danger, button.danger { border-color: #f0c4c4 !important; color: #9b1c1c !important; }
      .ghost.danger:hover, button.danger:hover { background: #fff1f1 !important; }
      .table-wrap, .report-table-wrap { overflow: auto; width: 100%; }
      table { table-layout: auto; }
      td, th { vertical-align: top; }
      td:last-child, th:last-child { min-width: 150px; }
      .badge { max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
      .cleanup-hidden { display: none !important; }
      .clean-muted-action { opacity: .82; }
      .clean-primary-action { background: #145c58 !important; color: #fff !important; }
      .invoice-row-actions [data-record-invoice-payment] { font-weight: 800; }
      #businessChainRefresh { display: none !important; }
      #loginScreen.is-hidden, #loginScreen.cleanup-hidden { display: none !important; }
      .view.is-visible { min-width: 0; }
      @media (max-width: 760px) {
        .topbar, .panel-head { align-items: stretch; flex-direction: column; }
        .topbar-actions, .card-actions, .invoice-row-actions, .quote-record-actions { display: grid; grid-template-columns: 1fr; width: 100%; }
        .topbar-actions button, .card-actions button, .invoice-row-actions button, .quote-record-actions button { width: 100% !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function cleanupLoginOverlay() {
    const login = document.querySelector("#loginScreen");
    if (!login || !hasSession()) return;
    login.classList.add("is-hidden", "cleanup-hidden");
    const error = document.querySelector("#loginError");
    if (error && /defaultCatalog is not defined/i.test(error.textContent || "")) error.textContent = "";
  }

  function cleanupInvoiceActions() {
    document.querySelectorAll(".invoice-row-actions, td:last-child").forEach((container) => {
      const paymentButtons = [...container.querySelectorAll("[data-record-invoice-payment], [data-mark-invoice-paid], [data-mark-invoice-paid-workflow]")];
      const seen = new Set();
      paymentButtons.forEach((button) => {
        const invoice = button.dataset.recordInvoicePayment || button.dataset.markInvoicePaid || button.dataset.markInvoicePaidWorkflow || "";
        if (!invoice) return;
        button.removeAttribute("data-mark-invoice-paid");
        button.removeAttribute("data-mark-invoice-paid-workflow");
        button.dataset.recordInvoicePayment = invoice;
        button.textContent = "Record payment";
        button.classList.add("secondary");
        if (seen.has(invoice)) button.remove();
        seen.add(invoice);
      });

      const sendButtons = [...container.querySelectorAll("[data-send-stored-invoice]")];
      const sent = new Set();
      sendButtons.forEach((button) => {
        const invoice = button.dataset.sendStoredInvoice || "";
        button.textContent = "Send invoice";
        button.classList.add("secondary");
        if (sent.has(invoice)) button.remove();
        sent.add(invoice);
      });

      const viewButtons = [...container.querySelectorAll("[data-view-live-invoice]")];
      const viewed = new Set();
      viewButtons.forEach((button) => {
        const invoice = button.dataset.viewLiveInvoice || "";
        button.textContent = "View invoice";
        button.classList.add("secondary");
        if (viewed.has(invoice)) button.remove();
        viewed.add(invoice);
      });
    });
  }

  function normalizeOldQuoteButtons() {
    document.querySelectorAll("[data-send-in-app]").forEach((button) => {
      button.dataset.stageSendQuote = button.dataset.sendInApp;
      button.removeAttribute("data-send-in-app");
      button.textContent = "Send quote";
      button.classList.add("clean-primary-action");
    });

    document.querySelectorAll("[data-invoice-quote]").forEach((button) => {
      const quoteId = button.dataset.invoiceQuote;
      button.dataset.stageInvoiceQuote = quoteId;
      button.removeAttribute("data-invoice-quote");
      button.textContent = invoiceForQuote(quoteId) ? "Open invoice" : "Create invoice";
      button.classList.add("secondary");
    });

    document.querySelectorAll("[data-send-invoice]").forEach((button) => button.remove());
    document.querySelectorAll('[data-edit-document][data-document-kind="Invoice"]').forEach((button) => button.remove());

    document.querySelectorAll("[data-edit-document][data-document-kind='Quote'], [data-edit-document][data-document-kind=Quote]").forEach((button) => {
      button.textContent = "Edit quote";
      button.classList.add("secondary");
      const quoteId = button.dataset.editDocument;
      document.querySelectorAll(`[data-edit-quote="${CSS.escape(quoteId)}"]`).forEach((oldButton) => oldButton.remove());
    });
  }

  function cleanupQuoteActions() {
    normalizeOldQuoteButtons();
    document.querySelectorAll("[data-send-quote], .stage-hidden").forEach((button) => {
      if (/prepare email/i.test(button.textContent || "")) button.remove();
    });
    document.querySelectorAll("[data-status]").forEach((button) => {
      const [quoteId, rawStatus] = String(button.dataset.status || "").split(":");
      const status = String(rawStatus || "").toLowerCase();
      if (status === "sent") button.remove();
      if (invoiceForQuote(quoteId) && ["accepted", "declined"].includes(status)) button.remove();
      if (status === "accepted") button.textContent = "Mark accepted";
      if (status === "declined") button.textContent = "Decline";
    });
    document.querySelectorAll("[data-stage-send-quote]").forEach((button) => {
      button.textContent = "Send quote";
      button.classList.add("clean-primary-action");
    });
    document.querySelectorAll("[data-stage-invoice-quote]").forEach((button) => {
      if (/open invoice/i.test(button.textContent || "")) button.textContent = "Open invoice";
      else button.textContent = "Create invoice";
    });
  }

  function cleanupPendingQuoteActions() {
    document.querySelectorAll("#pendingQuotes .quote-card").forEach((card) => {
      card.querySelector(".quote-record-actions")?.remove();
      card.querySelectorAll("button").forEach((button) => {
        const status = String(button.dataset.status || "").split(":").pop()?.toLowerCase() || "";
        if (status === "accepted") {
          button.textContent = "Accept";
          button.classList.add("primary");
          return;
        }
        if (status === "declined") {
          button.textContent = "Decline";
          button.classList.add("secondary");
          return;
        }
        button.remove();
      });
      card.querySelectorAll(".stage-note, .clean-action-note, .quote-action-panel").forEach((node) => node.remove());
    });
  }

  function cleanupUserActions() {
    document.querySelectorAll('[data-delete-user="owner"], [data-delete-user="info@weset.co.uk"]').forEach((button) => button.remove());
    document.querySelectorAll("#usersTable [data-delete-user]").forEach((button) => {
      button.textContent = "Delete user";
      button.classList.add("danger");
    });
    document.querySelectorAll("#usersTable [data-edit-user]").forEach((button) => {
      button.textContent = "Edit user";
    });
  }

  function cleanupItemActions() {
    document.querySelectorAll("[data-edit-item]").forEach((button) => {
      button.textContent = "Edit";
      button.classList.add("secondary");
    });
    document.querySelectorAll("[data-delete-item]").forEach((button) => {
      button.textContent = "Delete";
      button.classList.add("danger");
    });
  }

  function cleanupAccountingActions() {
    const refresh = document.querySelector("#businessChainRefresh");
    if (refresh) refresh.remove();
    const openClient = document.querySelector("#businessChainOpenClient");
    if (openClient && /no clients yet/i.test(document.querySelector("#businessChainClientSelect")?.textContent || "")) openClient.classList.add("cleanup-hidden");
    document.querySelectorAll("[data-export-report]").forEach((button) => {
      button.classList.add("secondary");
    });
  }

  function cleanupDialogHeaders() {
    document.querySelectorAll("dialog .panel-head, dialog .stage-dialog-head").forEach((head) => {
      const expand = head.querySelector(".weset-expand-btn");
      const close = head.querySelector("button[aria-label='Close'], .icon-btn");
      if (expand && close && expand.nextElementSibling !== close) head.insertBefore(expand, close);
    });
  }

  function runCleanup() {
    ensureStyles();
    cleanupLoginOverlay();
    cleanupInvoiceActions();
    cleanupQuoteActions();
    cleanupPendingQuoteActions();
    cleanupUserActions();
    cleanupItemActions();
    cleanupAccountingActions();
    cleanupDialogHeaders();
    if (typeof window.wesetCleanQuoteReferences === "function") window.wesetCleanQuoteReferences();
  }

  const cleanupObserverOptions = { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "data-status", "data-record-invoice-payment", "data-mark-invoice-paid", "data-send-in-app", "data-invoice-quote"] };
  let cleanupObserver = null;
  let cleanupRunning = false;
  function runCleanupNow() {
    if (cleanupRunning) return;
    cleanupRunning = true;
    cleanupObserver?.disconnect();
    try {
      runCleanup();
    } finally {
      cleanupRunning = false;
      if (document.body && cleanupObserver) cleanupObserver.observe(document.body, cleanupObserverOptions);
    }
  }

  const schedule = (() => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(runCleanup, 120);
    };
  })();

  document.addEventListener("click", () => setTimeout(runCleanup, 180), true);
  document.addEventListener("input", schedule, true);
  window.addEventListener("hashchange", () => setTimeout(runCleanup, 250));
  window.addEventListener("storage", schedule);

  cleanupObserver = new MutationObserver(runCleanupNow);
  if (document.body) cleanupObserver.observe(document.body, cleanupObserverOptions);
  runCleanupNow();
  setTimeout(runCleanupNow, 1200);
})();


} catch (e) { console.warn("patch failed: app-final-cleanup-fix.js", e); }
/* ---- logout-fix.js ---- */
try {
(() => {
  const SESSION_KEY = typeof sessionKey !== "undefined" ? sessionKey : "we-set-session";

  function clearAuthStorage() {
    try {
      localStorage.removeItem(SESSION_KEY);
      Object.keys(localStorage).forEach((key) => {
        const lower = key.toLowerCase();
        if (lower.includes("supabase") || lower.startsWith("sb-") || lower.includes("auth-token")) {
          localStorage.removeItem(key);
        }
      });
    } catch {}
  }

  function hasSavedLogin() {
    try {
      const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "{}");
      return Boolean(saved?.accessToken && saved?.refreshToken);
    } catch {
      return false;
    }
  }

  function ensureLogoutStyles() {
    if (document.querySelector("#wesetLogoutFixStyles")) return;
    const style = document.createElement("style");
    style.id = "wesetLogoutFixStyles";
    style.textContent = `
      body.weset-logged-out .app-shell,
      body.weset-logged-out #logoutBtn {
        display: none !important;
      }
      body.weset-logged-out #loginScreen {
        display: flex !important;
      }
    `;
    document.head.appendChild(style);
  }

  function setLoggedOutView(message = "") {
    const login = document.querySelector("#loginScreen");
    const shell = document.querySelector(".app-shell");
    const error = document.querySelector("#loginError");

    ensureLogoutStyles();
    document.body.classList.add("weset-logged-out");
    document.body.classList.remove("weset-logged-in");
    login?.classList.remove("is-hidden", "cleanup-hidden");
    login?.removeAttribute("aria-hidden");
    if (shell) {
      shell.style.display = "none";
      shell.setAttribute("aria-hidden", "true");
    }
    if (error && message) {
      error.textContent = message;
      error.style.color = "#157a5b";
    }
  }

  function setLoggedInView() {
    const login = document.querySelector("#loginScreen");
    const shell = document.querySelector(".app-shell");
    document.body.classList.add("weset-logged-in");
    document.body.classList.remove("weset-logged-out");
    login?.setAttribute("aria-hidden", "true");
    if (shell) {
      shell.style.display = "";
      shell.removeAttribute("aria-hidden");
    }
  }

  function syncAuthView() {
    if (hasSavedLogin()) setLoggedInView();
    else setLoggedOutView();
  }

  function logout(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
    }
    clearAuthStorage();
    setLoggedOutView("You have been logged out.");
  }

  function installLogoutHandler() {
    document.addEventListener("click", (event) => {
      const button = event.target?.closest?.("#logoutBtn");
      if (!button) return;
      logout(event);
    }, true);
  }

  const originalUpdateAuthView = typeof updateAuthView === "function" ? updateAuthView : null;
  if (originalUpdateAuthView && !window.wesetLogoutFixWrapped) {
    window.wesetLogoutFixWrapped = true;
    updateAuthView = function updateAuthViewWithLogoutGuard(...args) {
      const result = originalUpdateAuthView.apply(this, args);
      setTimeout(syncAuthView, 0);
      return result;
    };
  }

  window.wesetLogout = logout;
  installLogoutHandler();
  setTimeout(syncAuthView, 100);
  setTimeout(syncAuthView, 800);
})();


} catch (e) { console.warn("patch failed: logout-fix.js", e); }
/* ---- supabase-auth-guard.js ---- */
try {
(() => {
  const SESSION_KEY = typeof sessionKey !== "undefined" ? sessionKey : "we-set-session";
  const SECURITY_RELEASE = "20260628-securelogin2";
  let verificationPromise = null;
  let verifiedToken = "";
  window.wesetSecurityRelease = SECURITY_RELEASE;

  function readSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function hasSupabaseCredentials(session = readSession()) {
    return Boolean(
      session.accessToken &&
      session.refreshToken &&
      session.securityRelease === SECURITY_RELEASE
    );
  }

  function installStyles() {
    if (document.querySelector("#wesetSupabaseAuthGuardStyles")) return;
    const style = document.createElement("style");
    style.id = "wesetSupabaseAuthGuardStyles";
    style.textContent = `
      body:not(.weset-auth-verified) .app-shell,
      body.weset-auth-checking .app-shell,
      body.weset-auth-required .app-shell {
        display: none !important;
      }
      body.weset-auth-required #loginScreen {
        display: flex !important;
      }
    `;
    document.head.appendChild(style);
  }

  function setMessage(message, ok = false) {
    const target = document.querySelector("#loginError");
    if (!target) return;
    target.textContent = message;
    target.style.color = ok ? "#157a5b" : "";
  }

  function lockApp(message = "Sign in with your Supabase email and password to continue.", clearSession = false) {
    if (clearSession) {
      try { localStorage.removeItem(SESSION_KEY); } catch {}
    }
    verifiedToken = "";
    window.wesetSupabaseAuthVerified = false;
    document.body.classList.remove("weset-auth-checking", "weset-auth-verified", "weset-logged-in");
    document.body.classList.add("weset-auth-required", "weset-logged-out");
    const login = document.querySelector("#loginScreen");
    login?.classList.remove("is-hidden", "cleanup-hidden");
    login?.removeAttribute("aria-hidden");
    setMessage(message);
  }

  function unlockApp() {
    window.wesetSupabaseAuthVerified = true;
    document.body.classList.remove("weset-auth-checking", "weset-auth-required", "weset-logged-out");
    document.body.classList.add("weset-auth-verified", "weset-logged-in");
    const login = document.querySelector("#loginScreen");
    login?.classList.add("is-hidden");
    login?.setAttribute("aria-hidden", "true");
    setMessage("");
  }

  async function requestSupabaseUser(token) {
    const response = await fetch(`${sbUrl}/auth/v1/user`, {
      headers: {
        apikey: sbAnonKey,
        Authorization: `Bearer ${token}`
      }
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.msg || data.message || "Supabase rejected this session.");
    }
    return response.json();
  }

  async function verifySession(force = false) {
    const session = readSession();
    if (!hasSupabaseCredentials(session)) {
      lockApp("Sign in with your Supabase email and password to continue.", true);
      return false;
    }
    if (!force && verifiedToken === session.accessToken && window.wesetSupabaseAuthVerified) return true;
    if (verificationPromise) return verificationPromise;

    document.body.classList.add("weset-auth-checking");
    verificationPromise = (async () => {
      let current = session;
      try {
        const user = await requestSupabaseUser(current.accessToken);
        verifiedToken = current.accessToken;
        unlockApp();
        return user;
      } catch {
        if (typeof window.wesetRefreshSupabaseSession === "function") {
          const refreshed = await window.wesetRefreshSupabaseSession();
          current = readSession();
          if (refreshed && hasSupabaseCredentials(current)) {
            try {
              const user = await requestSupabaseUser(current.accessToken);
              verifiedToken = current.accessToken;
              unlockApp();
              return user;
            } catch {}
          }
        }
        lockApp("Your Supabase session is invalid or expired. Please sign in again.", true);
        return false;
      } finally {
        verificationPromise = null;
      }
    })();
    return verificationPromise;
  }

  installStyles();
  if (!hasSupabaseCredentials()) lockApp(undefined, true);
  else document.body.classList.add("weset-auth-checking");

  const originalUpdateAuthView = typeof updateAuthView === "function" ? updateAuthView : null;
  if (originalUpdateAuthView) {
    updateAuthView = function updateAuthViewWithSupabaseGuard(...args) {
      const session = readSession();
      if (!hasSupabaseCredentials(session)) {
        lockApp(undefined, true);
        return;
      }
      if (verifiedToken === session.accessToken && window.wesetSupabaseAuthVerified) {
        const result = originalUpdateAuthView.apply(this, args);
        unlockApp();
        return result;
      }
      verifySession().then((valid) => {
        if (!valid) return;
        originalUpdateAuthView.apply(this, args);
        unlockApp();
      });
    };
  }

  document.addEventListener("submit", (event) => {
    if (event.target?.id !== "loginForm") return;
    setTimeout(() => verifySession(true).then((valid) => {
      if (valid && typeof updateAuthView === "function") updateAuthView();
    }), 350);
  }, true);

  window.wesetVerifySupabaseSession = () => verifySession(true);
  setTimeout(() => verifySession(), 0);

  async function securityHeartbeat() {
    if (!hasSupabaseCredentials()) {
      lockApp("Your previous login is no longer valid. Please sign in again.", true);
      return;
    }
    if (typeof window.wesetRefreshSupabaseSession === "function") {
      const refreshed = await window.wesetRefreshSupabaseSession();
      if (!refreshed) {
        lockApp("Your Supabase session has ended. Please sign in again.", true);
        return;
      }
    }
    await verifySession(true);
  }

  window.addEventListener("storage", (event) => {
    if (event.key === SESSION_KEY && !hasSupabaseCredentials()) lockApp(undefined, false);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) securityHeartbeat();
  });
  setInterval(securityHeartbeat, 60000);
})();


} catch (e) { console.warn("patch failed: supabase-auth-guard.js", e); }
/* ---- app-settings-fix.js ---- */
try {
(() => {
  const storageKey = "weset.company.details";
  const defaults = {
    ownerName: "",
    ownerEmail: "",
    ownerPhone: "",
    name: "Easy office set up ltd",
    address1: "130 clapton common",
    address2: "London, London E5 9AG",
    vat: "VAT Registration No. 497601164",
    email: "accounts@weset.co.uk",
    phone: "+447380907868",
    terms: "Net 15",
    logoUrl: "assets/weset-logo-live.jpg"
  };

  const esc = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readDetails() {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(storageKey) || "{}") }; }
    catch { return { ...defaults }; }
  }

  function saveDetails(details) {
    const clean = { ...defaults, ...details };
    localStorage.setItem(storageKey, JSON.stringify(clean));
    window.wesetCompanyDetails = clean;
    return clean;
  }

  async function saveSupabase(details) {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") {
      return { saved: false, reason: "Supabase is not connected yet" };
    }
    try {
      const rows = await sbRequest("app_settings?key=eq.company_profile&select=id,key,value");
      const body = { key: "company_profile", value: details };
      if (rows?.length) await sbRequest("app_settings?key=eq.company_profile", { method: "PATCH", body });
      else await sbRequest("app_settings", { method: "POST", body });
      return { saved: true };
    } catch (error) {
      return { saved: false, reason: error.message || "Create the app_settings table in Supabase first" };
    }
  }

  async function loadSupabase() {
    if (typeof sbIsConnected !== "function" || !sbIsConnected() || typeof sbRequest !== "function") return;
    try {
      const rows = await sbRequest("app_settings?key=eq.company_profile&select=value");
      if (rows?.[0]?.value) saveDetails(rows[0].value);
    } catch {}
  }

  function ensureStyles() {
    if (document.querySelector("#appSettingsStyles")) return;
    const style = document.createElement("style");
    style.id = "appSettingsStyles";
    style.textContent = `
      .app-settings-button {
        white-space: nowrap !important;
      }
      .topbar .header-icon-tools {
        align-items: center;
        display: flex;
        gap: 8px;
        margin-right: 12px;
      }
      .topbar > .header-title-wrap {
        min-width: 0;
      }
      .topbar .app-icon-action {
        align-items: center !important;
        border-radius: 8px !important;
        display: inline-flex !important;
        height: 38px !important;
        justify-content: center !important;
        min-height: 38px !important;
        min-width: 38px !important;
        padding: 0 !important;
        width: 38px !important;
      }
      .topbar .app-icon-action svg {
        display: block;
        height: 18px;
        width: 18px;
      }
      .topbar .app-icon-action .button-text {
        border: 0;
        clip: rect(0 0 0 0);
        height: 1px;
        margin: -1px;
        overflow: hidden;
        padding: 0;
        position: absolute;
        white-space: nowrap;
        width: 1px;
      }
      .app-settings-dialog {
        border: 0;
        border-radius: 8px;
        box-shadow: 0 24px 70px rgba(18, 35, 39, .24);
        max-height: min(94dvh, 860px);
        max-width: min(860px, calc(100vw - 24px));
        padding: 0;
        width: min(860px, calc(100vw - 24px));
      }
      .app-settings-dialog::backdrop { background: rgba(13, 25, 28, .42); }
      .app-settings-card { background: #fff; display: grid; max-height: min(94dvh, 860px); overflow: hidden; }
      .app-settings-head,
      .app-settings-actions {
        align-items: center;
        background: #fff;
        display: flex;
        gap: 10px;
        justify-content: space-between;
        padding: 14px 16px;
      }
      .app-settings-head { border-bottom: 1px solid var(--line, #d9e0e1); }
      .app-settings-head h2 { font-size: 18px; margin: 0; }
      .app-settings-head p { color: var(--muted, #687478); margin: 4px 0 0; }
      .app-settings-body { display: grid; gap: 16px; overflow: auto; padding: 16px; }
      .app-settings-section { border: 1px solid var(--line, #d9e0e1); border-radius: 8px; display: grid; gap: 12px; padding: 12px; }
      .app-settings-section h3 { font-size: 14px; margin: 0; }
      .app-settings-grid { display: grid; gap: 10px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .app-settings-grid label { min-width: 0; }
      .app-settings-grid input { width: 100%; }
      .app-settings-grid .span-2 { grid-column: 1 / -1; }
      .app-settings-status { color: #145c58; font-size: 13px; font-weight: 800; margin: 0; }
      .app-settings-status.is-warn { color: #7c2d12; }
      .app-settings-actions { border-top: 1px solid var(--line, #d9e0e1); flex-wrap: wrap; }
      @media (max-width: 720px) {
        .topbar .header-icon-tools {
          align-self: flex-start;
          margin: 0 0 8px;
        }
        .app-settings-grid { grid-template-columns: 1fr; }
        .app-settings-grid .span-2 { grid-column: 1; }
        .app-settings-actions { align-items: stretch; display: grid; grid-template-columns: 1fr; }
        .app-settings-actions button { width: 100%; }
      }
    `;
    document.head.appendChild(style);
  }

  function field(name, label, value, attrs = "", wide = false) {
    return `<label class="${wide ? "span-2" : ""}">${esc(label)}<input id="appSetting_${esc(name)}" ${attrs} value="${esc(value)}"></label>`;
  }

  function dialogHtml(details) {
    return `<div class="app-settings-card">
      <div class="app-settings-head">
        <div><h2>Settings</h2><p>Owner and company details used across the app, quotes, invoices, emails and PDFs.</p></div>
        <button class="icon-btn" id="closeAppSettingsBtn" type="button" aria-label="Close">x</button>
      </div>
      <form id="appSettingsForm">
        <div class="app-settings-body">
          <section class="app-settings-section">
            <h3>App owner</h3>
            <div class="app-settings-grid">
              ${field("ownerName", "Owner name", details.ownerName)}
              ${field("ownerEmail", "Owner email", details.ownerEmail, 'type="email"')}
              ${field("ownerPhone", "Owner phone", details.ownerPhone)}
            </div>
          </section>
          <section class="app-settings-section">
            <h3>Company details</h3>
            <div class="app-settings-grid">
              ${field("name", "Company name", details.name, "required")}
              ${field("email", "Accounts email", details.email, 'type="email" required')}
              ${field("phone", "Company phone", details.phone)}
              ${field("terms", "Payment terms", details.terms)}
              ${field("address1", "Address line 1", details.address1)}
              ${field("address2", "Address line 2", details.address2)}
              ${field("vat", "VAT / registration details", details.vat, "", true)}
              ${field("logoUrl", "Logo URL", details.logoUrl, "", true)}
            </div>
          </section>
          <p class="app-settings-status" id="appSettingsStatus">Ready to save.</p>
        </div>
        <div class="app-settings-actions">
          <button class="secondary" id="cancelAppSettingsBtn" type="button">Cancel</button>
          <button class="primary" type="submit">Save settings</button>
        </div>
      </form>
    </div>`;
  }

  function ensureDialog() {
    if (document.querySelector("#appSettingsDialog")) return;
    const dialog = document.createElement("dialog");
    dialog.id = "appSettingsDialog";
    dialog.className = "app-settings-dialog";
    document.body.appendChild(dialog);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeSettings();
    });
  }

  function refreshAccountingCompanyPanel(details) {
    const map = {
      companyName: details.name,
      companyEmail: details.email,
      companyPhone: details.phone,
      companyTerms: details.terms,
      companyAddress1: details.address1,
      companyAddress2: details.address2,
      companyVat: details.vat,
      companyLogoUrl: details.logoUrl
    };
    Object.entries(map).forEach(([id, value]) => {
      const input = document.querySelector(`#${id}`);
      if (input) input.value = value || "";
    });
    const status = document.querySelector("#companySettingsStatus");
    if (status) {
      status.textContent = "Saved from Settings";
      status.className = "badge Complete";
    }
  }

  function openSettings() {
    ensureStyles();
    ensureDialog();
    const dialog = document.querySelector("#appSettingsDialog");
    const details = readDetails();
    dialog.innerHTML = dialogHtml(details);
    dialog.querySelector("#closeAppSettingsBtn")?.addEventListener("click", closeSettings);
    dialog.querySelector("#cancelAppSettingsBtn")?.addEventListener("click", closeSettings);
    dialog.querySelector("#appSettingsForm")?.addEventListener("submit", saveFromSettings);
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeSettings() {
    const dialog = document.querySelector("#appSettingsDialog");
    if (!dialog) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  async function saveFromSettings(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const status = form.querySelector("#appSettingsStatus");
    const value = (name) => form.querySelector(`#appSetting_${name}`)?.value.trim() || "";
    const details = saveDetails({
      ownerName: value("ownerName"),
      ownerEmail: value("ownerEmail"),
      ownerPhone: value("ownerPhone"),
      name: value("name"),
      email: value("email"),
      phone: value("phone"),
      terms: value("terms"),
      address1: value("address1"),
      address2: value("address2"),
      vat: value("vat"),
      logoUrl: value("logoUrl") || defaults.logoUrl
    });
    refreshAccountingCompanyPanel(details);
    if (status) {
      status.textContent = "Saved in this app. Syncing to Supabase...";
      status.classList.remove("is-warn");
    }
    const supabase = await saveSupabase(details);
    if (status) {
      status.textContent = supabase.saved ? "Saved to Supabase." : `Saved in this app. Supabase did not save yet: ${supabase.reason}.`;
      status.classList.toggle("is-warn", !supabase.saved);
    }
    if (typeof renderAccounting === "function") setTimeout(renderAccounting, 80);
  }

  function ensureButton() {
    const actions = document.querySelector(".top-actions");
    const topbar = document.querySelector(".topbar");
    if (!actions || !topbar) return;

    const title = topbar.firstElementChild;
    if (title && !title.classList.contains("header-title-wrap")) title.classList.add("header-title-wrap");

    let tools = document.querySelector(".header-icon-tools");
    if (!tools) {
      tools = document.createElement("div");
      tools.className = "header-icon-tools";
      topbar.insertBefore(tools, title || topbar.firstChild);
    }

    let settings = document.querySelector("#appSettingsBtn");
    if (!settings) {
      settings = document.createElement("button");
      settings.id = "appSettingsBtn";
      settings.type = "button";
      settings.addEventListener("click", openSettings);
    }
    settings.className = "secondary app-settings-button app-icon-action";
    settings.setAttribute("aria-label", "Settings");
    settings.setAttribute("title", "Settings");
    settings.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M19.4 13.5a7.9 7.9 0 0 0 0-3l2-1.5-2-3.4-2.4 1a8 8 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.6A8 8 0 0 0 7 6.6l-2.4-1-2 3.4 2 1.5a7.9 7.9 0 0 0 0 3l-2 1.5 2 3.4 2.4-1a8 8 0 0 0 2.6 1.5L10 21.5h4l.4-2.6a8 8 0 0 0 2.6-1.5l2.4 1 2-3.4-2-1.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span class="button-text">Settings</span>`;
    tools.appendChild(settings);

    const logout = document.querySelector("#logoutBtn");
    if (logout) {
      logout.className = "secondary app-icon-action";
      logout.setAttribute("aria-label", "Log out");
      logout.setAttribute("title", "Log out");
      logout.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 5H5.8A1.8 1.8 0 0 0 4 6.8v10.4A1.8 1.8 0 0 0 5.8 19H10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M14 8l4 4-4 4M18 12H9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="button-text">Log out</span>`;
      tools.appendChild(logout);
    }
  }

  function install() {
    ensureStyles();
    ensureDialog();
    ensureButton();
    loadSupabase();
    window.wesetOpenSettings = openSettings;
    const oldRender = typeof render === "function" ? render : null;
    if (oldRender && !window.wesetAppSettingsWrappedRender) {
      window.wesetAppSettingsWrappedRender = true;
      render = function renderWithAppSettings(...args) {
        const result = oldRender.apply(this, args);
        setTimeout(ensureButton, 0);
        return result;
      };
    }
  }

  install();
})();

} catch (e) { console.warn("patch failed: app-settings-fix.js", e); }
/* ---- supabase-accounting-sync-fix.js ---- */
try {
(() => {
  const VERSION = "20260622-accounting-sync2";
  const keys = {
    company: "weset.company.details",
    invoices: "weset.invoices",
    payments: "weset.client.payments",
    categories: "weset.expense.categories",
    expenseVat: "weset.expense.vat.records",
    vatPayments: "weset.vat.payments"
  };
  const baseCategories = new Set([
    "Supplier purchases",
    "Subcontractors",
    "Delivery",
    "Tools and equipment",
    "Software",
    "Marketing",
    "Travel",
    "Office overheads",
    "Other"
  ]);
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const pending = new Set();
  let applyingRemote = false;
  let syncing = false;
  let remoteLoaded = false;
  let lastMessage = "";
  const missingOptionalTables = new Set();

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
    catch { return fallback; }
  }

  function writeJson(key, value) {
    applyingRemote = true;
    try { localStorage.setItem(key, JSON.stringify(value)); }
    finally { applyingRemote = false; }
  }

  function isConnected() {
    return typeof sbIsConnected === "function" && sbIsConnected() && typeof sbRequest === "function";
  }

  function notify(message, warn = false) {
    lastMessage = message || "";
    const panel = document.querySelector("#accountingSyncStatus");
    if (panel) {
      panel.textContent = lastMessage || "Accounting sync ready.";
      panel.classList.toggle("is-warn", Boolean(warn));
    }
  }

  function ensureStatusPanel() {
    const accounting = document.querySelector("#accountingView");
    if (!accounting || document.querySelector("#accountingSyncStatus")) return;
    const status = document.createElement("div");
    status.id = "accountingSyncStatus";
    status.className = "accounting-sync-status";
    status.textContent = lastMessage || "Accounting sync ready.";
    accounting.prepend(status);
  }

  function ensureStyles() {
    if (document.querySelector("#accountingSyncStyles")) return;
    const style = document.createElement("style");
    style.id = "accountingSyncStyles";
    style.textContent = `
      .accounting-sync-status {
        background:#e8f3f1;
        border:1px solid rgba(20,92,88,.22);
        border-radius:8px;
        color:#145c58;
        font-size:13px;
        font-weight:800;
        margin:0 0 12px;
        padding:9px 11px;
      }
      .accounting-sync-status.is-warn {
        background:#fff7ed;
        border-color:#fed7aa;
        color:#7c2d12;
      }
    `;
    document.head.appendChild(style);
  }

  function normalizeInvoice(row) {
    if (!row) return null;
    return {
      id: row.id || row.invoiceNumber || row.invoice_number || "",
      invoiceNumber: row.invoiceNumber || row.invoice_number || row.id || "Invoice",
      quoteId: row.quoteId || row.quote_id || "",
      clientId: row.clientId || row.client_id || "",
      status: row.status || "Unpaid",
      subtotal: Number(row.subtotal || 0),
      vatEnabled: Boolean(row.vatEnabled ?? row.vat_enabled),
      vatRate: Number(row.vatRate ?? row.vat_rate ?? 0),
      vatAmount: Number(row.vatAmount ?? row.vat_amount ?? 0),
      total: Number(row.total || 0),
      html: row.html || row.invoice_html || "",
      dueDate: row.dueDate || row.due_date || "",
      terms: row.terms || "",
      notes: row.notes || "",
      createdAt: row.createdAt || row.created_at || "",
      sentAt: row.sentAt || row.sent_at || "",
      paidAt: row.paidAt || row.paid_at || ""
    };
  }

  function invoiceBody(invoice) {
    return {
      invoice_number: invoice.invoiceNumber || invoice.invoice_number,
      quote_id: uuidPattern.test(String(invoice.quoteId || invoice.quote_id || "")) ? (invoice.quoteId || invoice.quote_id) : null,
      client_id: uuidPattern.test(String(invoice.clientId || invoice.client_id || "")) ? (invoice.clientId || invoice.client_id) : null,
      status: invoice.status || "Unpaid",
      subtotal: Number(invoice.subtotal || 0),
      vat_enabled: Boolean(invoice.vatEnabled ?? invoice.vat_enabled),
      vat_rate: Number(invoice.vatRate ?? invoice.vat_rate ?? 0),
      vat_amount: Number(invoice.vatAmount ?? invoice.vat_amount ?? 0),
      total: Number(invoice.total || 0),
      invoice_html: invoice.html || invoice.invoice_html || "",
      due_date: String(invoice.dueDate || invoice.due_date || "").slice(0, 10) || null,
      terms: invoice.terms || null,
      notes: invoice.notes || null,
      sent_at: invoice.sentAt || invoice.sent_at || null,
      paid_at: invoice.paidAt || invoice.paid_at || null
    };
  }

  function normalizePayment(row) {
    if (!row) return null;
    return {
      id: row.id || crypto.randomUUID(),
      date: row.date || row.payment_date || new Date().toISOString().slice(0, 10),
      clientId: row.clientId || row.client_id || "",
      invoiceNumber: row.invoiceNumber || row.invoice_number || "",
      amount: Number(row.amount || 0),
      method: row.method || "Bank transfer",
      reference: row.reference || "",
      notes: row.notes || ""
    };
  }

  function paymentBody(payment) {
    return {
      id: uuidPattern.test(String(payment.id || "")) ? payment.id : undefined,
      payment_date: payment.date || payment.payment_date || new Date().toISOString().slice(0, 10),
      client_id: uuidPattern.test(String(payment.clientId || payment.client_id || "")) ? (payment.clientId || payment.client_id) : null,
      invoice_number: payment.invoiceNumber || payment.invoice_number || null,
      amount: Number(payment.amount || 0),
      method: payment.method || null,
      reference: payment.reference || null,
      notes: payment.notes || null
    };
  }

  function mergeBy(rows, keyFn) {
    const map = new Map();
    rows.filter(Boolean).forEach((row) => {
      const key = keyFn(row);
      if (!key) return;
      map.set(key, { ...(map.get(key) || {}), ...row });
    });
    return [...map.values()];
  }

  function missingTable(error, table) {
    const text = String(error?.message || error || "").toLowerCase();
    return text.includes(`public.${table}`) || (text.includes("schema cache") && text.includes(table));
  }

  async function optionalTableRequest(path, table, fallback = []) {
    try {
      return await sbRequest(path, { silent: true });
    } catch (error) {
      if (!missingTable(error, table)) throw error;
      missingOptionalTables.add(table);
      return fallback;
    }
  }

  async function upsertByQuery(table, query, body) {
    const existing = await sbRequest(`${table}?${query}&select=*`);
    if (existing?.length) return sbRequest(`${table}?${query}`, { method: "PATCH", body });
    return sbRequest(table, { method: "POST", body });
  }

  async function loadRemote() {
    if (!isConnected()) {
      notify("Accounting sync is waiting for Supabase sign-in. Local records still show on this device.", true);
      return;
    }
    missingOptionalTables.clear();
    try {
      const [settings, invoices, payments, categories, expenseVatRows, vatPayments] = await Promise.all([
        sbRequest("app_settings?key=eq.company_profile&select=value"),
        sbRequest("invoices?select=*&order=created_at.desc"),
        sbRequest("client_payments?select=*&order=payment_date.desc"),
        sbRequest("expense_categories?select=name&order=name.asc"),
        optionalTableRequest("expense_vat_records?select=*&order=updated_at.desc", "expense_vat_records"),
        sbRequest("vat_payments?select=*&order=payment_date.desc")
      ]);

      if (settings?.[0]?.value) writeJson(keys.company, settings[0].value);

      const mergedInvoices = mergeBy([
        ...readJson(keys.invoices, []).map(normalizeInvoice),
        ...(invoices || []).map(normalizeInvoice)
      ], (invoice) => invoice.invoiceNumber);
      writeJson(keys.invoices, mergedInvoices);

      const mergedPayments = mergeBy([
        ...readJson(keys.payments, []).map(normalizePayment),
        ...(payments || []).map(normalizePayment)
      ], (payment) => payment.id);
      writeJson(keys.payments, mergedPayments);

      const localCategories = readJson(keys.categories, []);
      const remoteCategories = (categories || []).map((row) => row.name).filter(Boolean);
      writeJson(keys.categories, [...new Set([...localCategories, ...remoteCategories])].filter((name) => !baseCategories.has(name)));

      const vatMap = { ...readJson(keys.expenseVat, {}) };
      (expenseVatRows || []).forEach((row) => {
        if (row.expense_id) vatMap[row.expense_id] = { enabled: Boolean(row.enabled), rate: Number(row.rate || 20) };
      });
      writeJson(keys.expenseVat, vatMap);

      writeJson(keys.vatPayments, (vatPayments || []).map((row) => ({
        id: row.id || crypto.randomUUID(),
        date: row.payment_date || row.date || new Date().toISOString().slice(0, 10),
        amount: Number(row.amount || 0),
        notes: row.notes || ""
      })));

      remoteLoaded = true;
      notify(missingOptionalTables.has("expense_vat_records")
        ? "Accounting is connected. Expense VAT choices remain on this device until the expense_vat_records table is created in Supabase."
        : "Accounting sync connected to Supabase.", missingOptionalTables.size > 0);
      if (typeof renderAccounting === "function") setTimeout(renderAccounting, 80);
    } catch (error) {
      notify(`Accounting sync needs Supabase tables: ${error.message || "run the accounting SQL script."}`, true);
    }
  }

  async function syncCompany() {
    const details = readJson(keys.company, null);
    if (!details) return;
    await upsertByQuery("app_settings", "key=eq.company_profile", { key: "company_profile", value: details });
  }

  async function syncInvoices() {
    const rows = readJson(keys.invoices, []).map(normalizeInvoice).filter((invoice) => invoice?.invoiceNumber);
    for (const invoice of rows) {
      await upsertByQuery("invoices", `invoice_number=eq.${encodeURIComponent(invoice.invoiceNumber)}`, invoiceBody(invoice));
    }
  }

  async function syncPayments() {
    const rows = readJson(keys.payments, []).map(normalizePayment).filter(Boolean);
    if (remoteLoaded) {
      const localIds = new Set(rows.map((payment) => String(payment.id || "")).filter((id) => uuidPattern.test(id)));
      const remoteRows = await sbRequest("client_payments?select=id");
      for (const remote of remoteRows || []) {
        if (remote.id && !localIds.has(String(remote.id))) await sbRequest(`client_payments?id=eq.${encodeURIComponent(remote.id)}`, { method: "DELETE" });
      }
    }
    for (const payment of rows) {
      const body = paymentBody(payment);
      if (body.id) await upsertByQuery("client_payments", `id=eq.${encodeURIComponent(body.id)}`, body);
      else await sbRequest("client_payments", { method: "POST", body });
    }
  }

  async function syncCategories() {
    const categories = readJson(keys.categories, []).filter(Boolean);
    if (remoteLoaded) {
      const localNames = new Set(categories);
      const remoteRows = await sbRequest("expense_categories?select=name");
      for (const remote of remoteRows || []) {
        if (remote.name && !baseCategories.has(remote.name) && !localNames.has(remote.name)) {
          await sbRequest(`expense_categories?name=eq.${encodeURIComponent(remote.name)}`, { method: "DELETE" });
        }
      }
    }
    for (const name of categories) await upsertByQuery("expense_categories", `name=eq.${encodeURIComponent(name)}`, { name });
  }

  async function syncExpenseVat() {
    const records = readJson(keys.expenseVat, {});
    try {
      for (const [expenseId, record] of Object.entries(records)) {
        if (!uuidPattern.test(String(expenseId))) continue;
        await upsertByQuery("expense_vat_records", `expense_id=eq.${encodeURIComponent(expenseId)}`, {
          expense_id: expenseId,
          enabled: Boolean(record?.enabled),
          rate: Number(record?.rate || 20),
          updated_at: new Date().toISOString()
        });
      }
    } catch (error) {
      if (missingTable(error, "expense_vat_records")) {
        throw new Error("The Supabase expense_vat_records table is missing. Run the WeSet expense VAT SQL in Supabase SQL Editor.");
      }
      throw error;
    }
  }

  async function syncVatPayments() {
    const rows = readJson(keys.vatPayments, []);
    if (remoteLoaded) {
      const localIds = new Set(rows.map((payment) => String(payment.id || "")).filter((id) => uuidPattern.test(id)));
      const remoteRows = await sbRequest("vat_payments?select=id");
      for (const remote of remoteRows || []) {
        if (remote.id && !localIds.has(String(remote.id))) await sbRequest(`vat_payments?id=eq.${encodeURIComponent(remote.id)}`, { method: "DELETE" });
      }
    }
    for (const payment of rows) {
      const body = {
        id: uuidPattern.test(String(payment.id || "")) ? payment.id : undefined,
        payment_date: payment.date || payment.payment_date || new Date().toISOString().slice(0, 10),
        amount: Number(payment.amount || 0),
        notes: payment.notes || null
      };
      if (body.id) await upsertByQuery("vat_payments", `id=eq.${encodeURIComponent(body.id)}`, body);
      else await sbRequest("vat_payments", { method: "POST", body });
    }
  }

  async function flush() {
    if (syncing || !pending.size) return;
    if (!isConnected()) {
      notify("Accounting changes saved on this device. Sign in to save them to Supabase.", true);
      return;
    }
    syncing = true;
    const tasks = [...pending];
    pending.clear();
    try {
      if (tasks.includes(keys.company)) await syncCompany();
      if (tasks.includes(keys.invoices)) await syncInvoices();
      if (tasks.includes(keys.payments)) await syncPayments();
      if (tasks.includes(keys.categories)) await syncCategories();
      if (tasks.includes(keys.expenseVat)) await syncExpenseVat();
      if (tasks.includes(keys.vatPayments)) await syncVatPayments();
      notify("Accounting changes saved to Supabase.");
    } catch (error) {
      tasks.forEach((key) => pending.add(key));
      notify(`Accounting saved locally, but Supabase did not save yet: ${error.message || "check the tables."}`, true);
    } finally {
      syncing = false;
    }
  }

  function queue(key) {
    if (applyingRemote || !Object.values(keys).includes(key)) return;
    pending.add(key);
    clearTimeout(window.wesetAccountingSyncTimer);
    window.wesetAccountingSyncTimer = setTimeout(flush, 500);
  }

  function wrapLocalStorage() {
    if (window.wesetAccountingSyncWrappedStorage) return;
    window.wesetAccountingSyncWrappedStorage = true;
    const original = localStorage.setItem.bind(localStorage);
    localStorage.setItem = function setItemWithAccountingSync(key, value) {
      const result = original(key, value);
      queue(key);
      return result;
    };
  }

  function refreshUi() {
    ensureStyles();
    ensureStatusPanel();
  }

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting && !window.wesetAccountingSyncWrappedRender) {
    window.wesetAccountingSyncWrappedRender = true;
    renderAccounting = function renderAccountingWithSupabaseSync(...args) {
      const result = oldRenderAccounting.apply(this, args);
      setTimeout(refreshUi, 0);
      return result;
    };
  }

  window.wesetSyncAccountingToSupabase = flush;
  window.wesetLoadAccountingFromSupabase = loadRemote;
  window.wesetAccountingSyncVersion = VERSION;
  wrapLocalStorage();
  refreshUi();
  setTimeout(loadRemote, 1000);
})();


} catch (e) { console.warn("patch failed: supabase-accounting-sync-fix.js", e); }
/* ---- button-polish-fix.js ---- */
try {
(() => {
  function ensureStyles() {
    if (document.querySelector("#buttonPolishFixStyles")) return;
    const style = document.createElement("style");
    style.id = "buttonPolishFixStyles";
    style.textContent = `
      button, .button, .primary, .secondary, .ghost, .icon-btn {
        box-sizing: border-box !important;
        max-width: 100% !important;
        min-width: 0 !important;
        overflow-wrap: anywhere !important;
        text-align: center !important;
        white-space: normal !important;
      }
      .topbar-actions button, .panel-head button, .card-actions button, .quote-record-actions button,
      .invoice-row-actions button, .stage-action-row button, .catalog-item .card-actions button,
      #clientsTable button, #expensesTable button, #usersTable button {
        font-size: 13px !important;
        line-height: 1.15 !important;
        min-height: 34px !important;
        padding: 7px 10px !important;
      }
      .panel-head button { min-width: 64px !important; }
      .icon-btn { aspect-ratio: 1 / 1; min-width: 34px !important; width: 34px !important; }
      .card-actions, .quote-record-actions, .invoice-row-actions, .stage-action-row, .catalog-item .card-actions {
        align-items: center !important;
        display: flex !important;
        flex-wrap: wrap !important;
        gap: 7px !important;
      }
      .card-actions button, .quote-record-actions button, .stage-action-row button, .catalog-item .card-actions button {
        flex: 0 1 auto !important;
      }
      .invoice-row-actions { justify-content: flex-start !important; min-width: 0 !important; }
      .invoice-row-actions button { flex: 0 1 auto !important; }
      #clientsTable td:last-child, #usersTable td:last-child, #expensesTable td:last-child,
      #liveInvoicesTable td:last-child { min-width: 170px !important; }
      #clientsTable td:last-child > *, #usersTable td:last-child > *, #expensesTable td:last-child > *,
      #liveInvoicesTable td:last-child > * { display: flex; flex-wrap: wrap; gap: 6px; }
      .quote-card .stage-note { line-height: 1.35 !important; }
      .weset-expand-btn { font-size: 12px !important; min-width: 64px !important; white-space: nowrap !important; }
      @media (max-width: 760px) {
        .card-actions, .quote-record-actions, .stage-action-row, .catalog-item .card-actions, .invoice-row-actions {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          width: 100% !important;
        }
        .card-actions button, .quote-record-actions button, .stage-action-row button, .catalog-item .card-actions button, .invoice-row-actions button {
          width: 100% !important;
        }
        .topbar-actions {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          width: 100% !important;
        }
        .topbar-actions button, .topbar-actions input { width: 100% !important; }
        .panel-head { gap: 8px !important; }
        .panel-head > button, .panel-head > .weset-expand-btn { align-self: flex-start !important; width: auto !important; }
        #clientsTable, #clientsTable thead, #clientsTable tbody, #clientsTable tr, #clientsTable th, #clientsTable td,
        #usersTable, #usersTable thead, #usersTable tbody, #usersTable tr, #usersTable th, #usersTable td {
          display: block !important;
          width: 100% !important;
        }
        #clientsTable thead, #usersTable thead { display: none !important; }
        #clientsTable tr, #usersTable tr {
          border: 1px solid var(--line,#d9e0e1) !important;
          border-radius: 8px !important;
          margin: 0 0 10px !important;
          padding: 10px !important;
        }
        #clientsTable td, #usersTable td {
          border: 0 !important;
          padding: 5px 0 !important;
        }
        #clientsTable td:last-child, #usersTable td:last-child { min-width: 0 !important; }
        #clientsTable td:last-child, #usersTable td:last-child { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; gap: 7px !important; }
        #clientsTable td:last-child button, #usersTable td:last-child button { width: 100% !important; }
      }
    `;
    document.head.appendChild(style);
  }

  const labels = [
    ["Find from postcode", "Find postcode"],
    ["Check Google Maps", "Check maps"],
    ["Save quote request", "Save quote"],
    ["Create quote request", "New quote"],
    ["Create new item", "New item"],
    ["Open payment form", "Record payment"],
    ["Open client chain", "Client history"],
    ["Mark accepted", "Accept"],
    ["Create invoice", "Invoice"],
    ["Open invoice", "Invoice"],
    ["Send invoice", "Send"],
    ["View invoice", "View"],
    ["Edit quote", "Edit"],
    ["Edit user", "Edit"]
  ];

  function polishLabels() {
    document.querySelectorAll("button").forEach((button) => {
      const current = button.textContent.trim().replace(/\s+/g, " ");
      const match = labels.find(([from]) => current === from);
      if (match) button.textContent = match[1];
      if (button.dataset.stageSendQuote) button.textContent = "Send quote";
      if (button.dataset.recordInvoicePayment) button.textContent = "Payment";
      if (button.dataset.deleteQuote || button.dataset.deleteItem || button.dataset.deleteClient || button.dataset.deleteUser) button.textContent = "Delete";
      if (button.dataset.editItem || button.dataset.editClient || button.dataset.editExpense || button.dataset.editUser) button.textContent = "Edit";
      if (button.dataset.clientHistory) button.textContent = "History";
    });
  }

  function groupLooseActionButtons() {
    document.querySelectorAll("#clientsTable td:last-child, #usersTable td:last-child, #expensesTable td:last-child").forEach((cell) => {
      if (cell.querySelector(":scope > .button-polish-row")) return;
      const buttons = [...cell.children].filter((child) => child.tagName === "BUTTON");
      if (buttons.length < 2) return;
      const row = document.createElement("div");
      row.className = "button-polish-row";
      buttons[0].before(row);
      buttons.forEach((button) => row.appendChild(button));
    });
  }

  function run() {
    ensureStyles();
    polishLabels();
    groupLooseActionButtons();
  }

  const schedule = (() => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(run, 80);
    };
  })();

  document.addEventListener("click", () => setTimeout(run, 150), true);
  document.addEventListener("input", schedule, true);
  window.addEventListener("hashchange", () => setTimeout(run, 200));
  const observer = new MutationObserver(schedule);
  if (document.body) observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  setTimeout(run, 250);
  setTimeout(run, 1200);
  setInterval(run, 4000);
})();
} catch (e) { console.warn("patch failed: button-polish-fix.js", e); }
/* ---- button-polish-final-fix.js ---- */
try {
(() => {
  function ensureStyles() {
    if (document.querySelector("#buttonPolishFinalFixStyles")) return;
    const style = document.createElement("style");
    style.id = "buttonPolishFinalFixStyles";
    style.textContent = `
      .button-polish-row {
        align-items: center !important;
        display: flex !important;
        flex-wrap: wrap !important;
        gap: 7px !important;
        width: 100% !important;
      }
      .button-polish-row button { flex: 0 1 auto !important; min-width: 72px !important; }
      @media (max-width: 760px) {
        .button-polish-row {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        }
        .button-polish-row button { min-width: 0 !important; width: 100% !important; }
        #liveInvoicesTable, #liveInvoicesTable thead, #liveInvoicesTable tbody, #liveInvoicesTable tr, #liveInvoicesTable th, #liveInvoicesTable td,
        #expensesTable, #expensesTable thead, #expensesTable tbody, #expensesTable tr, #expensesTable th, #expensesTable td,
        #salesTable, #salesTable thead, #salesTable tbody, #salesTable tr, #salesTable th, #salesTable td,
        #monthlyAccounts, #monthlyAccounts thead, #monthlyAccounts tbody, #monthlyAccounts tr, #monthlyAccounts th, #monthlyAccounts td {
          display: block !important;
          width: 100% !important;
        }
        #liveInvoicesTable thead, #expensesTable thead, #salesTable thead, #monthlyAccounts thead { display: none !important; }
        #liveInvoicesTable tr, #expensesTable tr, #salesTable tr, #monthlyAccounts tr {
          border: 1px solid var(--line,#d9e0e1) !important;
          border-radius: 8px !important;
          margin: 0 0 10px !important;
          padding: 10px !important;
        }
        #liveInvoicesTable td, #expensesTable td, #salesTable td, #monthlyAccounts td {
          border: 0 !important;
          padding: 5px 0 !important;
        }
        #liveInvoicesTable td:last-child, #expensesTable td:last-child, #salesTable td:last-child, #monthlyAccounts td:last-child {
          min-width: 0 !important;
        }
        #liveInvoicesTable .invoice-row-actions, #expensesTable td:last-child, #salesTable td:last-child, #monthlyAccounts td:last-child {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          gap: 7px !important;
          width: 100% !important;
        }
        #liveInvoicesTable .invoice-row-actions button, #expensesTable td:last-child button, #salesTable td:last-child button, #monthlyAccounts td:last-child button {
          min-width: 0 !important;
          width: 100% !important;
        }
        #clientsTable td:last-child .button-polish-row, #usersTable td:last-child .button-polish-row {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          width: 100% !important;
        }
        #clientsTable td:last-child .button-polish-row button, #usersTable td:last-child .button-polish-row button {
          min-width: 0 !important;
          width: 100% !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function wrapActionCell(cell) {
    if (!cell || cell.querySelector(":scope > .button-polish-row")) return;
    const buttons = [...cell.children].filter((child) => child.tagName === "BUTTON");
    if (buttons.length < 2) return;
    const row = document.createElement("div");
    row.className = "button-polish-row";
    buttons[0].before(row);
    buttons.forEach((button) => row.appendChild(button));
  }

  function normalizeButtons() {
    document.querySelectorAll("#clientsTable td:last-child, #usersTable td:last-child, #expensesTable td:last-child, #salesTable td:last-child, #monthlyAccounts td:last-child").forEach(wrapActionCell);
    document.querySelectorAll("#liveInvoicesTable .invoice-row-actions button, #expensesTable td:last-child button, #clientsTable td:last-child button, #usersTable td:last-child button").forEach((button) => {
      button.style.minWidth = "0";
    });
  }

  function run() {
    ensureStyles();
    normalizeButtons();
  }

  const schedule = (() => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(run, 80);
    };
  })();

  document.addEventListener("click", () => setTimeout(run, 120), true);
  window.addEventListener("hashchange", () => setTimeout(run, 180));
  const observer = new MutationObserver(schedule);
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(run, 250);
  setTimeout(run, 1200);
})();

} catch (e) { console.warn("patch failed: button-polish-final-fix.js", e); }
/* ---- button-table-card-fix.js ---- */
try {
(() => {
  function ensureStyles() {
    if (document.querySelector("#buttonTableCardFixStyles")) return;
    const style = document.createElement("style");
    style.id = "buttonTableCardFixStyles";
    style.textContent = `
      @media (max-width: 760px) {
        .table-wrap {
          overflow-x: visible !important;
        }
        .table-wrap table, .table-wrap thead, .table-wrap tbody, .table-wrap tr, .table-wrap th, .table-wrap td,
        #clientsTable, #clientsTable tbody,
        #usersTable, #usersTable tbody,
        #liveInvoicesTable, #liveInvoicesTable tbody,
        #expensesTable, #expensesTable tbody,
        #salesTable, #salesTable tbody,
        #monthlyAccounts, #monthlyAccounts tbody {
          box-sizing: border-box !important;
          display: block !important;
          width: 100% !important;
        }
        .table-wrap thead {
          display: none !important;
        }
        .table-wrap tr, #clientsTable tr, #usersTable tr, #liveInvoicesTable tr, #expensesTable tr, #salesTable tr, #monthlyAccounts tr {
          border: 1px solid var(--line, #d9e0e1) !important;
          border-radius: 8px !important;
          display: grid !important;
          gap: 8px !important;
          grid-template-columns: minmax(0, 1fr) !important;
          margin: 0 0 10px !important;
          padding: 10px !important;
          width: 100% !important;
        }
        .table-wrap td, #clientsTable td, #usersTable td, #liveInvoicesTable td, #expensesTable td, #salesTable td, #monthlyAccounts td {
          border: 0 !important;
          box-sizing: border-box !important;
          display: block !important;
          min-width: 0 !important;
          padding: 4px 0 !important;
          width: 100% !important;
        }
        .table-wrap td:last-child,
        #clientsTable td:last-child, #usersTable td:last-child, #liveInvoicesTable td:last-child, #expensesTable td:last-child, #salesTable td:last-child, #monthlyAccounts td:last-child,
        #clientsTable .client-row-actions, #usersTable .user-row-actions {
          display: grid !important;
          gap: 8px !important;
          grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)) !important;
          min-width: 0 !important;
          width: 100% !important;
        }
        .table-wrap .card-actions,
        #clientsTable .client-row-actions .card-actions, #usersTable .user-row-actions .card-actions,
        #liveInvoicesTable .invoice-row-actions, #expensesTable td:last-child .button-polish-row {
          display: grid !important;
          gap: 8px !important;
          grid-column: 1 / -1 !important;
          grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)) !important;
          width: 100% !important;
        }
        .table-wrap button,
        #clientsTable button, #usersTable button, #liveInvoicesTable button, #expensesTable button, #salesTable button, #monthlyAccounts button {
          box-sizing: border-box !important;
          justify-content: center !important;
          min-height: 36px !important;
          min-width: 0 !important;
          padding-left: 12px !important;
          padding-right: 12px !important;
          white-space: nowrap !important;
          width: 100% !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function run() {
    ensureStyles();
  }

  const observer = new MutationObserver(run);
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(run, 200);
  setTimeout(run, 1000);
})();

} catch (e) { console.warn("patch failed: button-table-card-fix.js", e); }
/* ---- app-quality-cleanup-fix.js ---- */
try {
(() => {
  function ensureStyles() {
    if (document.querySelector("#appQualityCleanupStyles")) return;
    const style = document.createElement("style");
    style.id = "appQualityCleanupStyles";
    style.textContent = `
      .login-card > p:last-child {
        display: none !important;
      }
      button {
        max-width: 100%;
        overflow-wrap: normal;
        text-align: center;
      }
      button:not(.app-icon-action):not(.icon-btn) {
        min-height: 36px;
      }
      .top-actions button,
      .card-actions button,
      .quote-record-actions button,
      .invoice-row-actions button,
      .payment-row-actions button,
      .expense-row-actions button,
      .item-catalog-actions button,
      .client-row-actions button,
      .dialog-actions button,
      .send-preview-actions button,
      .doc-edit-actions button,
      .stage-action-row button {
        border-radius: 7px !important;
        flex: 0 1 auto;
        line-height: 1.15;
        min-width: 0 !important;
        white-space: normal !important;
      }
      .card-actions,
      .quote-record-actions,
      .invoice-row-actions,
      .payment-row-actions,
      .expense-row-actions,
      .item-catalog-actions,
      .client-row-actions,
      .dialog-actions,
      .send-preview-actions,
      .doc-edit-actions,
      .stage-action-row {
        align-items: center !important;
        display: flex !important;
        flex-wrap: wrap !important;
        gap: 7px !important;
      }
      .status-move-button.is-current,
      .accounting-workspace-nav button.is-active {
        box-shadow: inset 0 0 0 1px rgba(255,255,255,.28);
      }
      button.danger,
      .ghost.danger {
        background: #fff !important;
        border-color: #efc7c7 !important;
        color: #9b1c1c !important;
      }
      button.danger:hover,
      .ghost.danger:hover {
        background: #fff1f1 !important;
      }
      button[disabled] {
        cursor: not-allowed !important;
        opacity: .58 !important;
      }
      .clean-hidden {
        display: none !important;
      }
      .clean-action-note {
        color: var(--muted,#687478);
        font-size: 12px;
        font-weight: 700;
        line-height: 1.35;
        margin-top: 6px;
      }
      .panel-head button {
        flex-shrink: 0;
      }
      @media (max-width: 760px) {
        .card-actions,
        .quote-record-actions,
        .invoice-row-actions,
        .payment-row-actions,
        .expense-row-actions,
        .item-catalog-actions,
        .client-row-actions,
        .dialog-actions,
        .send-preview-actions,
        .doc-edit-actions,
        .stage-action-row {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          width: 100% !important;
        }
        .card-actions button,
        .quote-record-actions button,
        .invoice-row-actions button,
        .payment-row-actions button,
        .expense-row-actions button,
        .item-catalog-actions button,
        .client-row-actions button,
        .dialog-actions button,
        .send-preview-actions button,
        .doc-edit-actions button,
        .stage-action-row button {
          width: 100% !important;
        }
      }
      @media (max-width: 480px) {
        .card-actions,
        .quote-record-actions,
        .invoice-row-actions,
        .payment-row-actions,
        .expense-row-actions,
        .item-catalog-actions,
        .client-row-actions,
        .dialog-actions,
        .send-preview-actions,
        .doc-edit-actions,
        .stage-action-row {
          grid-template-columns: 1fr !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function label(button, text) {
    if (!button || !text || button.textContent.trim() === text) return;
    button.textContent = text;
  }

  function normalizeButtonLabels() {
    document.querySelectorAll("button").forEach((button) => {
      const text = button.textContent.trim().replace(/\s+/g, " ");
      const lower = text.toLowerCase();

      if (lower === "send from app" || lower === "prepare email") label(button, "Send quote");
      if (lower === "confirm & send") label(button, "Send now");
      if (lower === "go back") label(button, "Back");
      if (lower === "save and print pdf") label(button, "Save & PDF");
      if (lower === "print / save pdf") label(button, "PDF");
      if (lower === "copy invoice text") label(button, "Copy");
      if (lower === "apply filters") label(button, "Apply");
      if (lower === "export balance sheet") label(button, "Export balance");
      if (lower === "create / record") label(button, "Create & record");
      if (lower === "open payment form") label(button, "Record payment");
      if (lower === "paid" || lower === "mark paid" || lower === "payment") label(button, "Record payment");
      if (lower === "view invoice") label(button, "View");
      if (lower === "delete user") label(button, "Delete");
      if (lower === "edit user") label(button, "Edit");

      if (button.matches("[data-delete-quote], [data-delete-item], [data-delete-user], [data-delete-expense], [data-delete-client-payment], [data-delete-vat-payment], [data-delete-category]")) {
        button.classList.add("danger");
      }
      if (button.matches("[data-stage-send-quote], [data-send-in-app]")) {
        label(button, "Send quote");
        button.classList.add("primary");
      }
      if (button.matches("[data-stage-invoice-quote], [data-invoice-quote]") && !/open invoice/i.test(button.textContent)) {
        label(button, "Create invoice");
      }
      if (button.matches("[data-record-invoice-payment], [data-mark-invoice-paid], [data-mark-invoice-paid-workflow]")) {
        label(button, "Record payment");
      }
    });
  }

  function removeConfusingOldControls() {
    document.querySelectorAll("[data-send-quote]").forEach((button) => {
      if (/prepare email/i.test(button.textContent || "")) button.remove();
    });
    document.querySelectorAll(".login-card > p").forEach((paragraph) => {
      if (/login:\s*info@weset\.co\.uk/i.test(paragraph.textContent || "")) paragraph.remove();
    });
  }

  function deDuplicateActions() {
    document.querySelectorAll(".card-actions, .quote-record-actions, .invoice-row-actions, .payment-row-actions, .expense-row-actions, .item-catalog-actions, .client-row-actions").forEach((group) => {
      const seen = new Set();
      [...group.querySelectorAll("button")].forEach((button) => {
        const key = [
          button.dataset.stageSendQuote && `send-quote:${button.dataset.stageSendQuote}`,
          button.dataset.sendInApp && `send-quote:${button.dataset.sendInApp}`,
          button.dataset.stageInvoiceQuote && `invoice:${button.dataset.stageInvoiceQuote}`,
          button.dataset.invoiceQuote && `invoice:${button.dataset.invoiceQuote}`,
          button.dataset.recordInvoicePayment && `payment:${button.dataset.recordInvoicePayment}`,
          button.dataset.markInvoicePaid && `payment:${button.dataset.markInvoicePaid}`,
          button.dataset.viewLiveInvoice && `view-invoice:${button.dataset.viewLiveInvoice}`,
          button.dataset.deleteQuote && `delete-quote:${button.dataset.deleteQuote}`,
          button.dataset.editQuote && `edit-quote:${button.dataset.editQuote}`,
          button.dataset.editDocument && `edit-document:${button.dataset.editDocument}:${button.dataset.documentKind || ""}`,
          button.textContent.trim()
        ].filter(Boolean)[0];
        if (!key) return;
        if (seen.has(key)) button.remove();
        else seen.add(key);
      });
    });
  }

  function addDisabledNotes() {
    document.querySelectorAll("[data-stage-invoice-quote][disabled]").forEach((button) => {
      const card = button.closest(".quote-card");
      if (!card || card.querySelector(".clean-action-note")) return;
      button.insertAdjacentHTML("afterend", `<span class="clean-action-note">Accept the quote before creating an invoice.</span>`);
    });
  }

  function makeCloseButtonsConsistent() {
    document.querySelectorAll("dialog button[aria-label='Close'], dialog .icon-btn").forEach((button) => {
      if (!button.getAttribute("aria-label")) button.setAttribute("aria-label", "Close");
      if (!button.getAttribute("title")) button.setAttribute("title", "Close");
      if (button.textContent.trim().toLowerCase() === "x") button.textContent = "x";
    });
  }

  function cleanup() {
    ensureStyles();
    removeConfusingOldControls();
    normalizeButtonLabels();
    deDuplicateActions();
    addDisabledNotes();
    makeCloseButtonsConsistent();
  }

  const schedule = (() => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(cleanup, 90);
    };
  })();

  document.addEventListener("input", schedule, true);
  window.addEventListener("hashchange", () => setTimeout(cleanup, 160));
  if (document.body) new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  setTimeout(cleanup, 120);
  setTimeout(cleanup, 900);
})();

} catch (e) { console.warn("patch failed: app-quality-cleanup-fix.js", e); }
/* ---- accounting-records-clean-fix.js ---- */
try {
(() => {
  const invoiceStoreKey = "weset.invoices";
  const paymentStoreKey = "weset.client.payments";

  const escapeHtml = (value) => String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  function readJson(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); } catch { return fallback; }
  }

  function moneyText(value) {
    const amount = Number(value || 0);
    if (typeof formatMoney === "function") return formatMoney(amount);
    if (typeof money === "function") return money(amount);
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 2 }).format(amount);
  }

  function dateText(value) {
    const raw = String(value || "").slice(0, 10);
    if (!raw) return "No date";
    if (typeof formatDate === "function") return formatDate(raw);
    if (typeof date === "function") return date(raw);
    return raw;
  }

  function clientById(id) {
    if (typeof getClient === "function") return getClient(id);
    return (state.clients || []).find((client) => String(client.id) === String(id)) || { company: "Client", contact: "" };
  }

  function quoteRef(invoice) {
    const quoteId = invoice.quoteId || invoice.quote_id || "";
    const quote = (state.quotes || []).find((entry) => String(entry.id) === String(quoteId));
    if (quote?.id && typeof window.wesetQuoteReference === "function") return window.wesetQuoteReference(quote);
    if (quoteId && typeof window.wesetQuoteReference === "function") return window.wesetQuoteReference(quoteId);
    if (quote?.id && /^Q-\d+/i.test(String(quote.id))) return String(quote.id).toUpperCase();
    return quoteId || "No quote";
  }

  function invoiceDate(invoice) {
    return invoice.paidAt || invoice.paid_at || invoice.sentAt || invoice.sent_at || invoice.createdAt || invoice.created_at || "";
  }

  function isUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
  }

  function invoiceNumber(invoice) {
    const current = invoice.invoiceNumber || invoice.invoice_number || invoice.id || "";
    const quoteId = invoice.quoteId || invoice.quote_id || "";
    if ((!current || isUuid(current) || /^INV-[0-9a-f-]{20,}$/i.test(String(current))) && quoteId && typeof window.wesetInvoiceReferenceForQuote === "function") {
      return window.wesetInvoiceReferenceForQuote(quoteId);
    }
    return current || "Invoice";
  }

  function normalInvoice(invoice) {
    return {
      ...invoice,
      invoiceNumber: invoiceNumber(invoice),
      clientId: invoice.clientId || invoice.client_id || "",
      status: invoice.status || "Unpaid",
      subtotal: Number(invoice.subtotal || 0),
      vatAmount: Number(invoice.vatAmount ?? invoice.vat_amount ?? 0),
      total: Number(invoice.total || 0)
    };
  }

  function paymentsForInvoice(number) {
    return readJson(paymentStoreKey, []).filter((payment) => (payment.invoiceNumber || payment.invoice_number) === number)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  }

  function statusFor(invoice) {
    if (invoice.status === "Cancelled") return "Cancelled";
    const paid = paymentsForInvoice(invoice.invoiceNumber);
    if (invoice.total && paid >= invoice.total - 0.005) return "Paid";
    if (paid > 0) return "Part paid";
    return invoice.status || "Unpaid";
  }

  function ensureStyles() {
    if (document.querySelector("#accountingRecordsCleanFixStyles")) return;
    const style = document.createElement("style");
    style.id = "accountingRecordsCleanFixStyles";
    style.textContent = `
      #paymentRestoreShortcut { display: none !important; }
      #accountingRecordsSection .payment-restore-shortcut { display: none !important; }
      .weset-expanded-backdrop {
        background: rgba(11, 24, 28, .38) !important;
      }
      dialog::backdrop,
      .report-dialog::backdrop,
      .client-history-dialog::backdrop,
      .invoice-created-dialog::backdrop,
      .stage-dialog::backdrop,
      .app-settings-dialog::backdrop {
        background: rgba(11, 24, 28, .42) !important;
      }
      .weset-expanded-window,
      dialog.weset-expanded-window {
        background: #fff !important;
        box-shadow: 0 20px 58px rgba(10, 24, 28, 0.22) !important;
        filter: none !important;
        opacity: 1 !important;
      }
      .weset-expanded-window .panel,
      .weset-expanded-window .report-table-wrap,
      .weset-expanded-window table,
      .weset-expanded-window tbody,
      .weset-expanded-window tr,
      .weset-expanded-window td {
        background-color: #fff !important;
        filter: none !important;
        opacity: 1 !important;
      }
      .weset-expanded-toolbar {
        background: #edf2f3 !important;
        color: #145c58 !important;
        border: 1px solid #d9e0e1 !important;
      }
      .weset-expanded-toolbar button {
        background: #fff !important;
        border: 1px solid #d9e0e1 !important;
        color: #145c58 !important;
      }
      #accountingReportsPanel .panel-head > .weset-expand-btn,
      #accountingRecordsSection .panel-head > .weset-expand-btn,
      #liveInvoicesTable.closest-panel-placeholder {
        display: none !important;
      }
      .accounting-inline-expand-btn {
        background: #edf2f3;
        border: 0;
        border-radius: 7px;
        color: #145c58;
        cursor: pointer;
        font: inherit;
        font-size: 12px;
        font-weight: 900;
        min-height: 34px;
        padding: 0 10px;
        white-space: nowrap;
      }
      .accounting-inline-expand-btn:hover { background: #dfe9ea; }
      .accounting-inline-expanded .report-table-wrap,
      .accounting-inline-expanded .table-wrap {
        max-height: none !important;
        overflow: auto !important;
      }
      #accountingWorkspaceShell .panel.accounting-inline-expanded,
      #accountingWorkspaceShell .accounting-tools-grid.accounting-inline-expanded,
      #accountingWorkspaceShell .accounting-grid.accounting-inline-expanded {
        grid-column: 1 / -1;
      }
      #accountingWorkspaceShell .panel.accounting-inline-expanded .report-table-wrap,
      #accountingWorkspaceShell .panel.accounting-inline-expanded .table-wrap,
      #accountingWorkspaceShell .panel.accounting-inline-expanded .expense-category-list,
      #accountingWorkspaceShell .panel.accounting-inline-expanded .vat-payment-list,
      #accountingWorkspaceShell .panel.accounting-inline-expanded .vat-summary-list {
        max-height: none !important;
        overflow: auto !important;
      }
      #liveInvoicesTable tr.accounting-invoice-row {
        border-bottom: 1px solid var(--line, #d9e0e1);
      }
      #liveInvoicesTable td {
        line-height: 1.35;
      }
      .invoice-main-cell {
        display: grid;
        gap: 3px;
        min-width: 150px;
      }
      .invoice-main-cell strong,
      .invoice-client-cell strong {
        color: var(--ink, #1d2528);
      }
      .invoice-client-cell {
        display: grid;
        gap: 3px;
        min-width: 150px;
      }
      .invoice-money-cell {
        white-space: nowrap;
      }
      .invoice-row-actions {
        align-items: center !important;
        display: flex !important;
        flex-wrap: wrap !important;
        gap: 7px !important;
        justify-content: flex-start !important;
        min-width: 190px;
      }
      .invoice-row-actions button {
        border-radius: 7px !important;
        flex: 0 0 auto !important;
        font-size: 13px !important;
        font-weight: 850 !important;
        min-height: 34px !important;
        min-width: 58px !important;
        padding: 7px 10px !important;
        white-space: nowrap !important;
        width: auto !important;
      }
      .invoice-row-actions [data-record-invoice-payment] {
        background: #145c58 !important;
        color: #fff !important;
      }
      .invoice-detail-text {
        color: var(--muted, #687478);
        display: block;
        font-size: 12px;
        font-weight: 750;
        overflow-wrap: anywhere;
      }
      @media (max-width: 760px) {
        #liveInvoicesTable tr.accounting-invoice-row {
          display: grid !important;
          gap: 8px;
          grid-template-columns: 1fr;
        }
        #liveInvoicesTable tr.accounting-invoice-row td {
          display: grid !important;
          gap: 3px;
          padding: 7px 0 !important;
        }
        #liveInvoicesTable tr.accounting-invoice-row td::before {
          color: var(--muted, #687478);
          content: attr(data-label);
          font-size: 11px;
          font-weight: 900;
          text-transform: uppercase;
        }
        .invoice-row-actions {
          min-width: 0;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function removePaymentShortcut() {
    document.querySelector("#paymentRestoreShortcut")?.remove();
    document.querySelectorAll(".payment-restore-shortcut").forEach((node) => node.remove());
  }

  function addInlineExpand(panel) {
    if (!panel || panel.dataset.accountingInlineExpandReady === "1") return;
    const head = panel.querySelector(":scope > .panel-head") || panel.querySelector(".panel-head");
    if (!head) return;
    head.querySelectorAll(".weset-expand-btn").forEach((button) => button.remove());
    panel.dataset.accountingInlineExpandReady = "1";
    const button = document.createElement("button");
    button.className = "accounting-inline-expand-btn";
    button.type = "button";
    button.textContent = "Show all";
    button.title = "Expand this records box in place";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      panel.classList.toggle("accounting-inline-expanded");
      button.textContent = panel.classList.contains("accounting-inline-expanded") ? "Show less" : "Show all";
    });
    head.appendChild(button);
  }

  function addAccountingExpanders() {
    document.querySelectorAll("#accountingWorkspaceShell .panel").forEach((panel) => {
      if (panel.id === "accountingCreateInvoicePanel") return;
      addInlineExpand(panel);
    });
  }

  function invoiceFromRow(row) {
    const viewButton = row.querySelector("[data-view-live-invoice]");
    const number = viewButton?.dataset.viewLiveInvoice || row.querySelector("[data-record-invoice-payment]")?.dataset.recordInvoicePayment || "";
    if (!number) return null;
    return readJson(invoiceStoreKey, []).map(normalInvoice).find((invoice) => invoice.invoiceNumber === number) || null;
  }

  function rebuildInvoiceRow(row) {
    if (row.dataset.accountingRecordClean === "1") return;
    const invoice = invoiceFromRow(row);
    if (!invoice) return;
    row.dataset.accountingRecordClean = "1";
    row.classList.add("accounting-invoice-row");
    const client = clientById(invoice.clientId);
    const number = escapeHtml(invoice.invoiceNumber);
    const status = statusFor(invoice);
    const paid = paymentsForInvoice(invoice.invoiceNumber);
    const due = Math.max(0, Number(invoice.total || 0) - paid);
    const canSend = !["Sent", "Part paid", "Paid", "Cancelled"].includes(status);
    const canPay = !["Paid", "Cancelled"].includes(status);
    row.innerHTML = `
      <td data-label="Invoice"><span class="invoice-main-cell"><strong>${number}</strong><span class="invoice-detail-text">${dateText(invoiceDate(invoice))}</span></span></td>
      <td data-label="Client"><span class="invoice-client-cell"><strong>${escapeHtml(client.company || client.contact || "Client")}</strong><span class="invoice-detail-text">${escapeHtml(client.email || client.phone || "")}</span></span></td>
      <td data-label="Quote">${escapeHtml(quoteRef(invoice))}</td>
      <td data-label="Status"><span class="badge ${escapeHtml(String(status).replaceAll(" ", "-"))}">${escapeHtml(status)}</span></td>
      <td data-label="Subtotal" class="invoice-money-cell">${moneyText(invoice.subtotal)}</td>
      <td data-label="VAT" class="invoice-money-cell">${moneyText(invoice.vatAmount)}</td>
      <td data-label="Total" class="invoice-money-cell"><strong>${moneyText(invoice.total)}</strong><span class="invoice-detail-text">Due: ${moneyText(due)}</span></td>
      <td data-label="Actions"><div class="invoice-row-actions">
        ${canSend ? `<button class="secondary" data-send-stored-invoice="${number}" type="button">Send</button>` : ""}
        ${canPay ? `<button class="secondary" data-record-invoice-payment="${number}" type="button">Pay</button>` : ""}
        <button class="secondary" data-view-live-invoice="${number}" type="button">View</button>
      </div></td>
    `;
  }

  function cleanInvoiceTable() {
    const table = document.querySelector("#liveInvoicesTable");
    if (!table) return;
    const panel = table.closest(".panel");
    panel?.querySelectorAll(":scope > .panel-head .weset-expand-btn").forEach((button) => button.remove());
    addInlineExpand(panel);
    panel?.querySelector(".report-table-wrap")?.style.setProperty("max-height", "min(58vh, 680px)");
    table.querySelectorAll("tr").forEach(rebuildInvoiceRow);
    const headRow = table.closest("table")?.querySelector("thead tr");
    if (headRow && headRow.dataset.accountingRecordClean !== "1") {
      headRow.dataset.accountingRecordClean = "1";
      headRow.innerHTML = "<th>Invoice</th><th>Client</th><th>Quote</th><th>Status</th><th>Subtotal</th><th>VAT</th><th>Total</th><th>Actions</th>";
    }
  }

  function cleanPaymentButtons() {
    document.querySelectorAll("[data-record-invoice-payment]").forEach((button) => {
      button.textContent = "Pay";
      button.title = "Record a payment for this invoice";
    });
    document.querySelectorAll("[data-mark-invoice-paid], [data-mark-invoice-paid-workflow]").forEach((button) => {
      button.textContent = "Pay";
      const number = button.dataset.markInvoicePaid || button.dataset.markInvoicePaidWorkflow || "";
      if (number) button.dataset.recordInvoicePayment = number;
      button.removeAttribute("data-mark-invoice-paid");
      button.removeAttribute("data-mark-invoice-paid-workflow");
    });
    document.querySelectorAll(".invoice-row-actions button").forEach((button) => {
      if (/record payment|payment|mark paid|paid/i.test(button.textContent.trim())) button.textContent = "Pay";
      if (button.matches("[data-view-live-invoice]")) button.textContent = "View";
      if (button.matches("[data-send-stored-invoice]")) button.textContent = "Send";
    });
  }

  function refresh() {
    ensureStyles();
    removePaymentShortcut();
    cleanInvoiceTable();
    cleanPaymentButtons();
    addAccountingExpanders();
  }

  const oldRenderAccounting = typeof renderAccounting === "function" ? renderAccounting : null;
  if (oldRenderAccounting) {
    renderAccounting = function renderAccountingWithCleanRecords() {
      oldRenderAccounting();
      setTimeout(refresh, 0);
      setTimeout(refresh, 250);
    };
  }

  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-send-stored-invoice], [data-record-invoice-payment], [data-view-live-invoice], .accounting-inline-expand-btn")) return;
    setTimeout(refresh, 120);
  }, true);
  document.addEventListener("submit", () => setTimeout(refresh, 250), true);
  document.addEventListener("change", () => setTimeout(refresh, 120), true);
  window.addEventListener("hashchange", () => setTimeout(refresh, 250));
  setTimeout(refresh, 300);
  setTimeout(refresh, 1200);
})();

} catch (e) { console.warn("patch failed: accounting-records-clean-fix.js", e); }
/* ---- app-professional-polish-fix.js ---- */
try {
(() => {
  function ensureStyles() {
    if (document.querySelector("#appProfessionalPolishStyles")) return;
    const style = document.createElement("style");
    style.id = "appProfessionalPolishStyles";
    style.textContent = `
      body {
        font-family: Arial, Helvetica, sans-serif;
        text-rendering: optimizeLegibility;
      }
      p, span, strong, small, label, td, th, h1, h2, h3, h4, button, input, select, textarea {
        hyphens: manual !important;
        overflow-wrap: break-word !important;
        word-break: normal !important;
      }
      button,
      .badge,
      .nav-item,
      .accounting-workspace-nav button,
      .invoice-row-actions button,
      .quote-record-actions button,
      .card-actions button,
      .dialog-actions button,
      .send-preview-actions button {
        overflow-wrap: normal !important;
        text-wrap: balance;
        word-break: normal !important;
      }
      button {
        box-shadow: none;
        letter-spacing: 0 !important;
        transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
      }
      button:hover:not([disabled]) {
        box-shadow: 0 3px 10px rgba(23, 37, 42, .07);
      }
      button:active:not([disabled]) {
        transform: none;
      }
      .view {
        min-width: 0;
      }
      .panel,
      .metric-card,
      .quote-card,
      .catalog-item,
      .client-history-section,
      .business-chain-card,
      .report-mini-card,
      .payment-card {
        border-color: rgba(20, 92, 88, .14) !important;
        box-shadow: 0 10px 26px rgba(23, 37, 42, .07) !important;
      }
      .panel {
        background: rgba(255, 255, 255, .96) !important;
      }
      .panel-head {
        align-items: flex-start;
        gap: 12px;
      }
      .panel-head h1,
      .panel-head h2,
      .panel-head h3 {
        line-height: 1.18;
        margin: 0;
      }
      .panel-head .meta,
      .meta {
        line-height: 1.38;
      }
      .table-wrap,
      .report-table-wrap {
        border-radius: 8px;
      }
      table {
        border-collapse: separate;
        border-spacing: 0;
      }
      th {
        color: #365358;
        font-size: 12px;
        letter-spacing: 0 !important;
        line-height: 1.25;
        white-space: nowrap;
      }
      td {
        line-height: 1.38;
      }
      tr {
        background: #fff;
      }
      tr + tr td {
        border-top-color: rgba(20, 92, 88, .12) !important;
      }
      .badge {
        align-items: center;
        border: 1px solid rgba(20, 92, 88, .12);
        display: inline-flex;
        line-height: 1.15;
        min-height: 24px;
        white-space: nowrap;
      }
      dialog {
        background: #fff !important;
        border: 1px solid rgba(20, 92, 88, .16) !important;
        border-radius: 10px !important;
        box-shadow: 0 20px 58px rgba(10, 24, 28, .24) !important;
        color: var(--ink, #1d2528);
        overflow: hidden;
        padding: 0 !important;
        width: fit-content !important;
      }
      dialog > .dialog-card,
      dialog > .client-history-card,
      dialog > .invoice-created-card,
      dialog > .stage-dialog-card,
      dialog > .app-settings-card {
        box-sizing: border-box;
        margin: 0 !important;
        max-width: calc(100vw - 18px) !important;
      }
      dialog > .dialog-card:not(.wide):not(.email-dialog):not(.client-dialog-card) {
        width: min(960px, calc(100vw - 18px)) !important;
      }
      dialog > .dialog-card.wide {
        width: min(1060px, calc(100vw - 18px)) !important;
      }
      dialog > .dialog-card.email-dialog {
        width: min(1160px, calc(100vw - 18px)) !important;
      }
      dialog > .dialog-card.client-dialog-card {
        width: min(900px, calc(100vw - 18px)) !important;
      }
      dialog::backdrop,
      .report-dialog::backdrop,
      .client-history-dialog::backdrop,
      .invoice-created-dialog::backdrop,
      .stage-dialog::backdrop,
      .app-settings-dialog::backdrop {
        background: rgba(11, 24, 28, .42) !important;
        backdrop-filter: none;
      }
      .dialog-card,
      .client-history-card,
      .invoice-created-card,
      .stage-dialog-card,
      .app-settings-card {
        background: #fff !important;
        border-radius: 10px !important;
        overflow: hidden;
      }
      dialog .panel-head,
      .stage-dialog-head,
      .app-settings-head {
        background: #fff !important;
      }
      .dialog-card > *:not(.panel-head),
      .client-history-card > *:not(.panel-head),
      .invoice-created-body,
      .stage-dialog-body,
      .report-dialog-body,
      .app-settings-body {
        background: #fff;
      }
      .report-dialog-body,
      .client-history-body,
      .stage-dialog-body,
      .app-settings-body {
        border-top: 1px solid rgba(20, 92, 88, .12);
      }
      .weset-expanded-window {
        background: #fff !important;
        border: 1px solid rgba(20, 92, 88, .16) !important;
        box-shadow: 0 20px 58px rgba(10, 24, 28, .22) !important;
      }
      .weset-expanded-window > .table-wrap,
      .weset-expanded-window .report-table-wrap,
      .weset-expanded-window .catalog-list,
      .weset-expanded-window .list,
      .weset-expanded-window .timeline,
      .weset-expanded-window .install-board,
      .weset-expanded-window .selected-items {
        background: #fff;
        border: 1px solid rgba(20, 92, 88, .12);
        border-radius: 8px;
      }
      .weset-expanded-toolbar {
        background: #e8f3f1 !important;
        border: 1px solid rgba(20, 92, 88, .16) !important;
        color: #145c58 !important;
      }
      .weset-expanded-toolbar button {
        background: #fff !important;
        border: 1px solid rgba(20, 92, 88, .16) !important;
        color: #145c58 !important;
      }
      input, select, textarea {
        border-color: rgba(20, 92, 88, .2) !important;
        border-radius: 7px !important;
      }
      input:focus, select:focus, textarea:focus {
        box-shadow: 0 0 0 3px rgba(57, 181, 74, .16);
        outline: 1px solid rgba(20, 92, 88, .35);
      }
      .card-actions,
      .quote-record-actions,
      .invoice-row-actions,
      .payment-row-actions,
      .expense-row-actions,
      .item-catalog-actions,
      .client-row-actions,
      .dialog-actions,
      .send-preview-actions,
      .doc-edit-actions,
      .stage-action-row {
        gap: 8px !important;
      }
      @media (max-width: 760px) {
        .panel {
          padding: 14px !important;
        }
        .panel-head {
          display: grid !important;
        }
        th {
          white-space: normal;
        }
        button {
          text-wrap: wrap;
        }
        dialog {
          max-width: calc(100vw - 18px) !important;
          width: calc(100vw - 18px) !important;
        }
        dialog > .dialog-card,
        dialog > .dialog-card.wide,
        dialog > .dialog-card.email-dialog,
        dialog > .dialog-card.client-dialog-card {
          width: 100% !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function tidyTextNodes() {
    document.querySelectorAll("button, th, .badge, .meta, td, h1, h2, h3").forEach((node) => {
      if (node.childElementCount) return;
      const clean = node.textContent.replace(/\s+/g, " ").trim();
      if (clean && clean !== node.textContent) node.textContent = clean;
    });
  }

  function polish() {
    ensureStyles();
    tidyTextNodes();
  }

  const schedule = (() => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(polish, 80);
    };
  })();

  document.addEventListener("input", schedule, true);
  window.addEventListener("hashchange", () => setTimeout(polish, 160));
  if (document.body) new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  setTimeout(polish, 100);
  setTimeout(polish, 900);
})();

} catch (e) { console.warn("patch failed: app-professional-polish-fix.js", e); }
