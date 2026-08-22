/* ===== i18n leve — dicionário por idioma + plural CLDR por Intl.PluralRules =====

   O fetch usa caminho RELATIVO de propósito ("assets/i18n/x.json"). Caminho
   absoluto quebra o template quando ele é servido de uma subpasta — foi o que
   deixou uma leva inteira de prévias em branco. Não troque por "/assets/...".

   Plural: as chaves seguem o padrão do i18next v21+ (`chave_one` / `chave_other`),
   os mesmos 480 pares dos três JSON do React. A escolha do sufixo sai do
   `Intl.PluralRules` do idioma ativo, então `1 lote` / `2 lotes` em pt-BR e en,
   `1 lote` / `2 lotes` em es, com a mesma regra do CLDR que o i18next usa.
   Chave de persistência: "au-lang". */
(function (global) {
  const LANGUAGES = [
    { code: 'pt-BR', label: 'Português', flag: '🇧🇷' },
    { code: 'en', label: 'English', flag: '🇺🇸' },
    { code: 'es', label: 'Español', flag: '🇪🇸' },
  ];

  const STORAGE_KEY = 'au-lang';
  const FALLBACK = 'pt-BR';

  let dict = {};
  let current = (function () {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && LANGUAGES.some((l) => l.code === saved)) return saved;
    } catch (_) {}
    // Detecção pelo navegador, igual ao LanguageDetector do React.
    try {
      const nav = (navigator.language || FALLBACK).toLowerCase();
      if (nav.indexOf('pt') === 0) return 'pt-BR';
      if (nav.indexOf('es') === 0) return 'es';
      if (nav.indexOf('en') === 0) return 'en';
    } catch (_) {}
    return FALLBACK;
  })();

  const readyCallbacks = [];
  let isReady = false;

  /** Cache de Intl.PluralRules por idioma — criar um por chamada é caro. */
  const pluralCache = {};
  function pluralRules(lang) {
    if (!pluralCache[lang]) {
      try {
        pluralCache[lang] = new Intl.PluralRules(lang);
      } catch (_) {
        pluralCache[lang] = new Intl.PluralRules(FALLBACK);
      }
    }
    return pluralCache[lang];
  }

  function lookup(key) {
    return key.split('.').reduce((o, k) => (o && o[k] != null ? o[k] : undefined), dict);
  }

  /**
   * t(key, opts?) — interpola {{var}} e resolve plural quando `opts.count` existe.
   * Com `count`, tenta `<key>_<categoria CLDR>` (one/other/many/few/two/zero),
   * cai para `<key>_other` e só então para a chave nua.
   */
  function t(key, opts) {
    opts = opts || {};
    let v;
    if (opts.count != null) {
      const category = pluralRules(current).select(Number(opts.count));
      v = lookup(key + '_' + category);
      if (typeof v !== 'string') v = lookup(key + '_other');
    }
    if (typeof v !== 'string') v = lookup(key);
    if (typeof v !== 'string') {
      return typeof opts === 'string' ? opts : opts.defaultValue != null ? opts.defaultValue : key;
    }
    return v.replace(/\{\{(\w+)\}\}/g, (m, name) =>
      opts[name] != null ? String(opts[name]) : m
    );
  }

  /** tArr(key) — devolve um valor de array, ou [] se não existir. */
  function tArr(key) {
    const v = lookup(key);
    return Array.isArray(v) ? v : [];
  }

  function apply(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach((el) => {
      const v = lookup(el.getAttribute('data-i18n'));
      if (typeof v === 'string') el.textContent = v;
    });
    scope.querySelectorAll('[data-i18n-ph]').forEach((el) => {
      const v = lookup(el.getAttribute('data-i18n-ph'));
      if (typeof v === 'string') el.setAttribute('placeholder', v);
    });
    scope.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const v = lookup(el.getAttribute('data-i18n-title'));
      if (typeof v === 'string') el.setAttribute('title', v);
    });
  }

  async function load(lang) {
    try {
      const res = await fetch('assets/i18n/' + lang + '.json');
      dict = await res.json();
    } catch (_) {
      dict = {};
    }
    document.documentElement.lang = lang;
    apply(document);
    isReady = true;
    document.dispatchEvent(new CustomEvent('i18n:changed', { detail: { lang: lang } }));
    while (readyCallbacks.length) readyCallbacks.shift()();
  }

  async function setLang(lang) {
    current = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (_) {}
    await load(lang);
  }

  function whenReady(cb) {
    if (isReady) cb();
    else readyCallbacks.push(cb);
  }

  global.I18n = {
    LANGUAGES: LANGUAGES,
    t: t,
    tArr: tArr,
    apply: apply,
    setLang: setLang,
    whenReady: whenReady,
    getLang: () => current,
    isReady: () => isReady,
    init: () => load(current),
  };

  global.I18n.init();
})(window);
