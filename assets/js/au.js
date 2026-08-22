/* ===== Namespace AU — porta os stores de domínio do React =====

   AU      -> pregões, lotes, lances, tetos automáticos, participantes e
              arremates. Chave "au-data". CRUD, dar lance, cancelar lance,
              encerrar lote e o robô de lance automático.
   Watch   -> lotes acompanhados e ids dos lances do visitante. Chave "au-watch".
   Ticker  -> relógio compartilhado da página: UM ÚNICO setInterval de 1s para
              a página inteira, ligado quando o primeiro cronômetro assina e
              desligado quando o último sai. A home tem 9 cronômetros e todos
              leem daqui — um temporizador por card travaria a lista.

   Regras que este vertical precisa acertar e que moram aqui:
   - o lance só entra se alcançar `lance atual + incremento` (ou o preço inicial
     quando ainda não houve lance) — e o erro devolve o mínimo exato;
   - o preço atual nunca é gravado no lote: sai sempre do maior lance válido,
     então cancelar um lance recalcula preço, "ganhando" e o arremate;
   - preço de reserva não atingido encerra o lote sem venda e o valor da reserva
     nunca é revelado;
   - a comissão é amount * commissionPercent / 100 e o total = valor + comissão. */
(function (global) {
  const STORAGE_KEY = 'au-data';
  const WATCH_KEY = 'au-watch';

  /* A semente nasce com datas relativas a "agora": guardada por muito tempo,
     todos os lotes já estariam vencidos. Depois de 4 h ela é refeita. */
  const SEED_TTL_MS = 4 * 3600000;

  const nextId = (list) => (list.length ? Math.max.apply(null, list.map((i) => i.id)) + 1 : 1);

  // ---- Relógio único da página ------------------------------------------

  let now = Date.now();
  let timer = null;
  const tickListeners = new Set();

  function tick() {
    now = Date.now();
    Array.from(tickListeners).forEach((fn) => {
      try {
        fn(now);
      } catch (_) {}
    });
  }

  function subscribeTick(fn) {
    tickListeners.add(fn);
    if (timer === null) timer = setInterval(tick, 1000);
    return () => {
      tickListeners.delete(fn);
      if (tickListeners.size === 0 && timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
  }

  const Ticker = {
    now: () => now,
    subscribe: subscribeTick,
    /* Quantos assinantes existem — usado nos testes de fumaça. */
    count: () => tickListeners.size,
    hasTimer: () => timer !== null,
  };

  // ---- Store de domínio --------------------------------------------------

  function seed() {
    return Data.seedData();
  }

  let state = seed();
  const listeners = new Set();

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (!p || !p.lots) return;
      // Semente velha = cronômetros todos vencidos: melhor recomeçar.
      if (!p.seededAt || Date.now() - p.seededAt > SEED_TTL_MS) return;
      state = {
        categories: p.categories || state.categories,
        auctioneers: p.auctioneers || state.auctioneers,
        auctions: p.auctions || state.auctions,
        lots: p.lots || state.lots,
        bids: p.bids || state.bids,
        autoBids: p.autoBids || state.autoBids,
        bidders: p.bidders || state.bidders,
        awards: p.awards || state.awards,
        seededAt: p.seededAt,
      };
    } catch (_) {}
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function emit() {
    persist();
    Array.from(listeners).forEach((cb) => {
      try {
        cb(state);
      } catch (_) {}
    });
  }

  const get = () => state;

  function subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function set(patch) {
    state = Object.assign({}, state, patch);
    emit();
  }

  // ---- Robô de lance automático -----------------------------------------

  /*
   * Enquanto houver um teto de outro participante acima do lance atual, o robô
   * cobre pelo incremento mínimo. Devolve a lista nova e os lances criados —
   * é com esses que a caixa de lance avisa "você foi coberto".
   */
  function runAutoBids(lot, bids, autoBids) {
    const created = [];
    let list = bids;
    let id = nextId(list);

    for (let guard = 0; guard < 12; guard++) {
      const top = Query.topBid(list, lot.id);
      if (!top) break;

      const candidate = autoBids
        .filter(
          (a) =>
            a.lotId === lot.id &&
            a.bidderId !== top.bidderId &&
            a.maxAmount >= top.amount + lot.increment
        )
        .sort((a, b) => b.maxAmount - a.maxAmount)[0];
      if (!candidate) break;

      const amount = Math.min(candidate.maxAmount, top.amount + lot.increment);
      const bid = {
        id: id++,
        lotId: lot.id,
        bidderId: candidate.bidderId,
        amount: amount,
        at: new Date(Date.now() + (created.length + 1) * 1000).toISOString(),
        auto: true,
        canceled: false,
      };
      list = list.concat([bid]);
      created.push(bid);
    }

    return { bids: list, created: created };
  }

  /* Encerra um lote a partir dos lances válidos. Reserva não atingida = sem venda. */
  function settleLot(lot, bids, auction, at) {
    const top = Query.topBid(bids, lot.id);

    if (!top || (lot.reservePrice !== null && top.amount < lot.reservePrice)) {
      return { lot: Object.assign({}, lot, { status: 'sem-lance' }), award: null };
    }

    return {
      lot: Object.assign({}, lot, { status: 'arrematado' }),
      award: {
        lotId: lot.id,
        bidderId: top.bidderId,
        amount: top.amount,
        at: at,
        commission: Query.commissionOf(top.amount, auction.commissionPercent),
        payment: 'pendente',
        paidAt: null,
      },
    };
  }

  // ---- Pregões -----------------------------------------------------------

  function saveAuction(patch) {
    const list = state.auctions;
    if (patch.id) {
      const updated = list.map((a) => (a.id === patch.id ? Object.assign({}, a, patch) : a));
      set({ auctions: updated });
      return updated.find((a) => a.id === patch.id);
    }
    const title = patch.title != null ? patch.title : 'Novo pregão';
    const id = nextId(list);
    const created = {
      id: id,
      slug: patch.slug || Query.slugify(title) || 'pregao-' + id,
      title: title,
      description: patch.description != null ? patch.description : '',
      notice: patch.notice != null ? patch.notice : [],
      status: patch.status != null ? patch.status : 'agendado',
      opensAt: patch.opensAt != null ? patch.opensAt : new Date().toISOString(),
      closesAt: patch.closesAt != null ? patch.closesAt : new Date(Date.now() + 7 * 86400000).toISOString(),
      commissionPercent: patch.commissionPercent != null ? patch.commissionPercent : 5,
      auctioneerId: patch.auctioneerId != null ? patch.auctioneerId : (state.auctioneers[0] || {}).id || 1,
      categoryIds: patch.categoryIds != null ? patch.categoryIds : [],
      paymentTerms: patch.paymentTerms != null ? patch.paymentTerms : [],
      location: patch.location != null ? patch.location : '',
      coverSeed: patch.coverSeed || 'pregao-' + Query.slugify(title),
    };
    set({ auctions: list.concat([created]) });
    return created;
  }

  function removeAuction(id) {
    const lotIds = state.lots.filter((l) => l.auctionId === id).map((l) => l.id);
    set({
      auctions: state.auctions.filter((a) => a.id !== id),
      lots: state.lots.filter((l) => l.auctionId !== id),
      bids: state.bids.filter((b) => lotIds.indexOf(b.lotId) === -1),
      autoBids: state.autoBids.filter((a) => lotIds.indexOf(a.lotId) === -1),
      awards: state.awards.filter((a) => lotIds.indexOf(a.lotId) === -1),
    });
  }

  // ---- Lotes -------------------------------------------------------------

  function saveLot(patch) {
    const list = state.lots;
    if (patch.id) {
      const updated = list.map((l) => (l.id === patch.id ? Object.assign({}, l, patch) : l));
      set({ lots: updated });
      return updated.find((l) => l.id === patch.id);
    }
    const title = patch.title != null ? patch.title : 'Novo lote';
    const auctionId = patch.auctionId != null ? patch.auctionId : (state.auctions[0] || {}).id || 1;
    const siblings = list.filter((l) => l.auctionId === auctionId);
    const id = nextId(list);
    const auction = state.auctions.find((a) => a.id === auctionId);
    const created = {
      id: id,
      slug: patch.slug || Query.slugify(title) || 'lote-' + id,
      auctionId: auctionId,
      number: patch.number != null ? patch.number : siblings.length + 1,
      title: title,
      description: patch.description != null ? patch.description : '',
      report: patch.report != null ? patch.report : '',
      categoryId: patch.categoryId != null ? patch.categoryId : (state.categories[0] || {}).id || 1,
      seeds: patch.seeds != null ? patch.seeds : ['lote-' + Query.slugify(title)],
      startPrice: patch.startPrice != null ? patch.startPrice : 1000,
      increment: patch.increment != null ? patch.increment : 100,
      reservePrice: patch.reservePrice != null ? patch.reservePrice : null,
      closesAt:
        patch.closesAt != null
          ? patch.closesAt
          : (auction && auction.closesAt) || new Date(Date.now() + 7 * 86400000).toISOString(),
      status: patch.status != null ? patch.status : 'aberto',
      views: patch.views != null ? patch.views : 0,
      watchers: patch.watchers != null ? patch.watchers : 0,
    };
    set({ lots: list.concat([created]) });
    return created;
  }

  function removeLot(id) {
    set({
      lots: state.lots.filter((l) => l.id !== id),
      bids: state.bids.filter((b) => b.lotId !== id),
      autoBids: state.autoBids.filter((a) => a.lotId !== id),
      awards: state.awards.filter((a) => a.lotId !== id),
    });
  }

  // ---- Lances ------------------------------------------------------------

  /*
   * placeBid({ lotId, bidderId, amount, maxAmount }) -> BidResult
   * `{ ok:false, error:'below-minimum', minimum }` é o caminho que a caixa de
   * lance usa para dizer o valor exato exigido, em moeda.
   */
  function placeBid(input) {
    const lotId = input.lotId;
    const bidderId = input.bidderId;
    const amount = input.amount;
    const maxAmount = input.maxAmount != null ? input.maxAmount : null;

    const lot = state.lots.find((l) => l.id === lotId);
    if (!lot) return { ok: false, error: 'closed' };

    const auction = state.auctions.find((a) => a.id === lot.auctionId);
    if (!auction) return { ok: false, error: 'closed' };

    const closed =
      lot.status !== 'aberto' ||
      auction.status !== 'aberto' ||
      new Date(lot.closesAt).getTime() <= Date.now();
    if (closed) return { ok: false, error: 'closed' };

    const bidder = state.bidders.find((b) => b.id === bidderId);
    if (bidder && bidder.blocked) return { ok: false, error: 'blocked' };
    if (bidder && bidder.auctionIds.indexOf(auction.id) === -1) return { ok: false, error: 'not-enabled' };

    // Regra central: alcançar o lance atual + incremento (ou o preço inicial).
    const minimum = Query.minimumBid(lot, state.bids);
    if (amount < minimum) return { ok: false, error: 'below-minimum', minimum: minimum };

    if (bidder && bidder.limit != null && amount > bidder.limit) {
      return { ok: false, error: 'over-limit', limit: bidder.limit };
    }

    const bid = {
      id: nextId(state.bids),
      lotId: lotId,
      bidderId: bidderId,
      amount: amount,
      at: new Date().toISOString(),
      auto: false,
      canceled: false,
    };

    let autoBids = state.autoBids;
    if (maxAmount != null && maxAmount >= amount) {
      const existing = autoBids.find((a) => a.lotId === lotId && a.bidderId === bidderId);
      autoBids = existing
        ? autoBids.map((a) => (a === existing ? Object.assign({}, a, { maxAmount: maxAmount }) : a))
        : autoBids.concat([
            {
              id: nextId(autoBids),
              lotId: lotId,
              bidderId: bidderId,
              maxAmount: maxAmount,
              createdAt: new Date().toISOString(),
            },
          ]);
    }

    const result = runAutoBids(lot, state.bids.concat([bid]), autoBids);
    set({ bids: result.bids, autoBids: autoBids });
    return { ok: true, bid: bid, autoBids: result.created };
  }

  function cancelBid(bidId) {
    const target = state.bids.find((b) => b.id === bidId);
    if (!target || target.canceled) return;

    const bids = state.bids.map((b) => (b.id === bidId ? Object.assign({}, b, { canceled: true }) : b));
    const lot = state.lots.find((l) => l.id === target.lotId);
    if (!lot) {
      set({ bids: bids });
      return;
    }

    // O preço atual é derivado, então cancelar já basta para recalculá-lo. Se o
    // lote estava arrematado, o arremate também é refeito.
    if (lot.status !== 'arrematado') {
      set({ bids: bids });
      return;
    }

    const auction = state.auctions.find((a) => a.id === lot.auctionId);
    const settled = settleLot(lot, bids, auction, lot.closesAt);
    const previous = state.awards.find((a) => a.lotId === lot.id);

    set({
      bids: bids,
      lots: state.lots.map((l) => (l.id === lot.id ? settled.lot : l)),
      awards: settled.award
        ? state.awards.some((a) => a.lotId === lot.id)
          ? state.awards.map((a) =>
              a.lotId === lot.id
                ? Object.assign({}, settled.award, {
                    payment: previous ? previous.payment : 'pendente',
                    paidAt: previous ? previous.paidAt : null,
                  })
                : a
            )
          : state.awards.concat([settled.award])
        : state.awards.filter((a) => a.lotId !== lot.id),
    });
  }

  function setAutoBid(lotId, bidderId, maxAmount) {
    const list = state.autoBids;
    if (maxAmount === null) {
      set({ autoBids: list.filter((a) => !(a.lotId === lotId && a.bidderId === bidderId)) });
      return;
    }
    const existing = list.find((a) => a.lotId === lotId && a.bidderId === bidderId);
    set({
      autoBids: existing
        ? list.map((a) => (a === existing ? Object.assign({}, a, { maxAmount: maxAmount }) : a))
        : list.concat([
            {
              id: nextId(list),
              lotId: lotId,
              bidderId: bidderId,
              maxAmount: maxAmount,
              createdAt: new Date().toISOString(),
            },
          ]),
    });
  }

  function autoBidOf(lotId, bidderId) {
    return state.autoBids.find((a) => a.lotId === lotId && a.bidderId === bidderId);
  }

  // ---- Encerramento ------------------------------------------------------

  function closeLot(lotId) {
    const lot = state.lots.find((l) => l.id === lotId);
    if (!lot || lot.status !== 'aberto') return;
    const auction = state.auctions.find((a) => a.id === lot.auctionId);
    const settled = settleLot(lot, state.bids, auction, new Date().toISOString());
    set({
      lots: state.lots.map((l) => (l.id === lotId ? settled.lot : l)),
      awards: settled.award
        ? state.awards.filter((a) => a.lotId !== lotId).concat([settled.award])
        : state.awards,
    });
  }

  /* Encerra tudo que já venceu; devolve os ids dos lotes encerrados agora. */
  function settleDue(at) {
    const nowMs = at != null ? at : Date.now();
    const closed = [];
    const atIso = new Date(nowMs).toISOString();

    // 1) Pregões agendados que chegaram na hora de abrir.
    let auctions = state.auctions.map((a) =>
      a.status === 'agendado' && new Date(a.opensAt).getTime() <= nowMs
        ? Object.assign({}, a, { status: 'aberto' })
        : a
    );

    // 2) Lotes vencidos de pregões abertos.
    const openAuctions = auctions.filter((a) => a.status === 'aberto').map((a) => a.id);
    let lots = state.lots;
    let awards = state.awards;

    for (const lot of state.lots) {
      if (lot.status !== 'aberto') continue;
      if (openAuctions.indexOf(lot.auctionId) === -1) continue;
      if (new Date(lot.closesAt).getTime() > nowMs) continue;

      const auction = auctions.find((a) => a.id === lot.auctionId);
      const settled = settleLot(lot, state.bids, auction, atIso);
      lots = lots.map((l) => (l.id === lot.id ? settled.lot : l));
      if (settled.award) awards = awards.filter((a) => a.lotId !== lot.id).concat([settled.award]);
      closed.push(lot.id);
    }

    // 3) Pregão cujo prazo terminou e não tem mais lote aberto.
    auctions = auctions.map((a) => {
      if (a.status !== 'aberto') return a;
      const stillOpen = lots.some((l) => l.auctionId === a.id && l.status === 'aberto');
      const finished = new Date(a.closesAt).getTime() <= nowMs;
      return !stillOpen && finished ? Object.assign({}, a, { status: 'encerrado' }) : a;
    });

    const auctionsChanged = auctions.some(
      (a, i) => a.status !== (state.auctions[i] ? state.auctions[i].status : undefined)
    );
    if (!closed.length && !auctionsChanged) return [];

    set({ lots: lots, awards: awards, auctions: auctions });
    return closed;
  }

  // ---- Participantes e arremates -----------------------------------------

  function saveBidder(patch) {
    const list = state.bidders;
    if (patch.id) {
      const updated = list.map((b) => (b.id === patch.id ? Object.assign({}, b, patch) : b));
      set({ bidders: updated });
      return updated.find((b) => b.id === patch.id);
    }
    const created = {
      id: nextId(list),
      name: patch.name != null ? patch.name : 'Novo participante',
      email: patch.email != null ? patch.email : '',
      avatar: patch.avatar != null ? patch.avatar : '',
      document: patch.document != null ? patch.document : '',
      joinedAt: patch.joinedAt != null ? patch.joinedAt : new Date().toISOString(),
      limit: patch.limit != null ? patch.limit : null,
      blocked: patch.blocked != null ? patch.blocked : false,
      auctionIds: patch.auctionIds != null ? patch.auctionIds : [],
    };
    set({ bidders: list.concat([created]) });
    return created;
  }

  function toggleBlocked(id) {
    set({
      bidders: state.bidders.map((b) => (b.id === id ? Object.assign({}, b, { blocked: !b.blocked }) : b)),
    });
  }

  function toggleEnrollment(bidderId, auctionId) {
    set({
      bidders: state.bidders.map((b) =>
        b.id === bidderId
          ? Object.assign({}, b, {
              auctionIds:
                b.auctionIds.indexOf(auctionId) !== -1
                  ? b.auctionIds.filter((id) => id !== auctionId)
                  : b.auctionIds.concat([auctionId]).sort((x, y) => x - y),
            })
          : b
      ),
    });
  }

  function setPayment(lotId, payment) {
    set({
      awards: state.awards.map((a) =>
        a.lotId === lotId
          ? Object.assign({}, a, {
              payment: payment,
              paidAt: payment === 'pago' ? a.paidAt || new Date().toISOString() : null,
            })
          : a
      ),
    });
  }

  function reset() {
    state = seed();
    emit();
  }

  // ---- Store do visitante (acompanhar / meus lances) ----------------------

  let watch = { watched: [3, 10, 16], myBidIds: [] };
  const watchListeners = new Set();

  function loadWatch() {
    try {
      const raw = localStorage.getItem(WATCH_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && Array.isArray(p.watched)) watch.watched = p.watched;
      if (p && Array.isArray(p.myBidIds)) watch.myBidIds = p.myBidIds;
    } catch (_) {}
  }

  function emitWatch() {
    try {
      localStorage.setItem(WATCH_KEY, JSON.stringify(watch));
    } catch (_) {}
    Array.from(watchListeners).forEach((cb) => cb(watch));
  }

  const Watch = {
    get: () => watch,
    subscribe(cb) {
      watchListeners.add(cb);
      return () => watchListeners.delete(cb);
    },
    toggleWatch(lotId) {
      watch = Object.assign({}, watch, {
        watched:
          watch.watched.indexOf(lotId) !== -1
            ? watch.watched.filter((id) => id !== lotId)
            : watch.watched.concat([lotId]),
      });
      emitWatch();
    },
    isWatched: (lotId) => watch.watched.indexOf(lotId) !== -1,
    rememberBid(bidId) {
      if (watch.myBidIds.indexOf(bidId) !== -1) return;
      watch = Object.assign({}, watch, { myBidIds: watch.myBidIds.concat([bidId]) });
      emitWatch();
    },
    isMine: (bidId) => watch.myBidIds.indexOf(bidId) !== -1,
    clear() {
      watch = { watched: [], myBidIds: [] };
      emitWatch();
    },
  };

  load();
  /* Grava a semente já na primeira visita: é o carimbo `seededAt` que o TTL de
     4 h compara depois, então ele precisa existir antes de qualquer mutação. */
  persist();
  loadWatch();

  global.AU = {
    VISITOR_BIDDER_ID: Data.VISITOR_BIDDER_ID,
    SEED_TTL_MS: SEED_TTL_MS,
    get: get,
    subscribe: subscribe,
    saveAuction: saveAuction,
    removeAuction: removeAuction,
    saveLot: saveLot,
    removeLot: removeLot,
    placeBid: placeBid,
    cancelBid: cancelBid,
    setAutoBid: setAutoBid,
    autoBidOf: autoBidOf,
    closeLot: closeLot,
    settleDue: settleDue,
    saveBidder: saveBidder,
    toggleBlocked: toggleBlocked,
    toggleEnrollment: toggleEnrollment,
    setPayment: setPayment,
    reset: reset,
    settleLot: settleLot,
  };
  global.Watch = Watch;
  global.Ticker = Ticker;
})(window);
