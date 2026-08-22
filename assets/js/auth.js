/* ===== Autenticação fictícia — porta o useAuthStore do React. Chave "au-auth" =====
   Qualquer e-mail/senha não vazios entram; o par sugerido na tela de login é
   leiloeiro@martelo.com / demo123 e é dele a área do leiloeiro. */
(function (global) {
  const KEY = 'au-auth';

  const DEMO_CREDENTIALS = { email: 'leiloeiro@martelo.com', password: 'demo123' };

  let user = null;
  const listeners = new Set();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && p.user) user = p.user;
    } catch (_) {}
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ user: user }));
    } catch (_) {}
  }

  function emit() {
    persist();
    Array.from(listeners).forEach((cb) => cb(user));
  }

  function subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  const getUser = () => user;
  const isAuthenticated = () => user !== null;

  function login(email, password) {
    return new Promise((resolve) => {
      setTimeout(() => {
        if (!email || !password) return resolve(false);
        const isDemo = email === DEMO_CREDENTIALS.email;
        const raw = email.split('@')[0].replace(/[._-]/g, ' ') || 'Leiloeiro';
        const name = isDemo ? 'Cláudia Bertelli' : raw.charAt(0).toUpperCase() + raw.slice(1);
        user = {
          id: 1,
          name: name,
          email: email,
          role: 'Leiloeira oficial',
          organization: 'Martelo Leilões',
          registration: 'JUCESP 1.284',
        };
        emit();
        resolve(true);
      }, 500);
    });
  }

  function register(name, email, password) {
    return new Promise((resolve) => {
      setTimeout(() => {
        if (!name || !email || !password) return resolve(false);
        user = { id: 1, name: name, email: email, role: 'Preposto', organization: '', registration: '' };
        emit();
        resolve(true);
      }, 500);
    });
  }

  function logout() {
    user = null;
    emit();
  }

  function updateProfile(patch) {
    if (!user) return;
    user = Object.assign({}, user, patch);
    emit();
  }

  /** Guarda das páginas do /app: manda para o login com o retorno na query. */
  function requireAuth(redirectTo) {
    if (isAuthenticated()) return true;
    const target = redirectTo || location.pathname.split('/').pop() || 'app.html';
    location.replace('login.html?redirect=' + encodeURIComponent(target));
    return false;
  }

  load();

  global.Auth = {
    DEMO_CREDENTIALS: DEMO_CREDENTIALS,
    getUser: getUser,
    isAuthenticated: isAuthenticated,
    subscribe: subscribe,
    login: login,
    register: register,
    logout: logout,
    updateProfile: updateProfile,
    requireAuth: requireAuth,
  };
})(window);
