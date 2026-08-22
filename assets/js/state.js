/* ===== Store de interface — porta o useUiStore do React. Chave "au-ui" =====
   Tema, sidebar, toasts, banner de cookies e a preferência grade/lista da
   vitrine de lotes. Persiste só o que o React persiste (partialize). */
(function (global) {
  const KEY = 'au-ui';

  const defaults = {
    darkMode: false,
    sidebarCollapsed: false,
    sidebarMobileOpen: false,
    toasts: [],
    cookiesAccepted: false,
    showCookieBanner: false,
    lotView: 'grid',
  };

  let state = Object.assign({}, defaults);
  let toastId = 0;
  const listeners = new Set();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p.darkMode === 'boolean') state.darkMode = p.darkMode;
      if (typeof p.sidebarCollapsed === 'boolean') state.sidebarCollapsed = p.sidebarCollapsed;
      if (typeof p.cookiesAccepted === 'boolean') state.cookiesAccepted = p.cookiesAccepted;
      if (p.lotView === 'grid' || p.lotView === 'list') state.lotView = p.lotView;
    } catch (_) {}
  }

  function persist() {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({
          darkMode: state.darkMode,
          sidebarCollapsed: state.sidebarCollapsed,
          cookiesAccepted: state.cookiesAccepted,
          lotView: state.lotView,
        })
      );
    } catch (_) {}
  }

  function emit() {
    persist();
    Array.from(listeners).forEach((cb) => cb(state));
  }

  function get() {
    return state;
  }

  function subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function applyTheme() {
    const root = document.documentElement;
    if (state.darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }

  function setDarkMode(val) {
    state = Object.assign({}, state, { darkMode: !!val });
    applyTheme();
    emit();
  }

  function toggleDarkMode() {
    setDarkMode(!state.darkMode);
  }

  function toggleSidebar() {
    state = Object.assign({}, state, { sidebarCollapsed: !state.sidebarCollapsed });
    emit();
  }

  function toggleSidebarMobile(val) {
    state = Object.assign({}, state, {
      sidebarMobileOpen: val !== undefined ? !!val : !state.sidebarMobileOpen,
    });
    emit();
  }

  function setLotView(view) {
    state = Object.assign({}, state, { lotView: view === 'list' ? 'list' : 'grid' });
    emit();
  }

  function notify(message, type, duration) {
    const id = ++toastId;
    const toast = {
      id: id,
      message: message,
      type: type || 'info',
      duration: duration != null ? duration : 4000,
    };
    state = Object.assign({}, state, { toasts: state.toasts.concat([toast]) });
    emit();
    setTimeout(() => dismissToast(id), toast.duration);
    return id;
  }

  const notifySuccess = (m) => notify(m, 'success');
  const notifyError = (m) => notify(m, 'error');
  const notifyWarning = (m) => notify(m, 'warning');

  function dismissToast(id) {
    if (!state.toasts.some((t) => t.id === id)) return;
    state = Object.assign({}, state, { toasts: state.toasts.filter((t) => t.id !== id) });
    emit();
  }

  function acceptCookies() {
    state = Object.assign({}, state, { cookiesAccepted: true, showCookieBanner: false });
    emit();
  }

  function declineCookies() {
    state = Object.assign({}, state, { cookiesAccepted: false, showCookieBanner: false });
    emit();
  }

  function openCookieBanner() {
    state = Object.assign({}, state, { showCookieBanner: true });
    emit();
  }

  function closeCookieBanner() {
    state = Object.assign({}, state, { showCookieBanner: false });
    emit();
  }

  load();
  applyTheme();

  global.State = {
    get: get,
    subscribe: subscribe,
    applyTheme: applyTheme,
    setDarkMode: setDarkMode,
    toggleDarkMode: toggleDarkMode,
    toggleSidebar: toggleSidebar,
    toggleSidebarMobile: toggleSidebarMobile,
    setLotView: setLotView,
    notify: notify,
    notifySuccess: notifySuccess,
    notifyError: notifyError,
    notifyWarning: notifyWarning,
    dismissToast: dismissToast,
    acceptCookies: acceptCookies,
    declineCookies: declineCookies,
    openCookieBanner: openCookieBanner,
    closeCookieBanner: closeCookieBanner,
  };
})(window);
