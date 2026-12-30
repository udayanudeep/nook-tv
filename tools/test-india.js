// Run with node tools/test-india.js. No network or API key needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../web/data.js', 'utf8');

function feed(region, apps, slot = 0) {
  const requests = [], cache = {};
  const providers = ['Zee5', 'aha', 'Sony Liv', 'Amazon MX Player', 'Netflix', 'Zee5 Amazon Channel']
    .map((provider_name, i) => ({provider_name, provider_id: i + 1}));
  let id = 100;
  function result(url) {
    requests.push(url);
    const path = url.pathname;
    if (path.endsWith('/watch/providers/movie')) return {results: providers};
    if (path.endsWith('/discover/movie')) {
      if (url.searchParams.get('with_original_language') === 'ml') return null;
      const film = n => ({id: n, title: 'Film ' + n, backdrop_path: '/image'});
      return {results: [film(1), film(++id)]};
    }
    if (path.includes('/movie/') && !path.includes('/trending/')) {
      return {original_language: 'te', 'watch/providers': {results: {
        IN: {flatrate: [providers[4]], rent: [providers[1]], ads: [providers[3]]},
        US: {flatrate: [providers[4]]}
      }}};
    }
    return {results: []};
  }
  class Request {
    open(method, url) { this.url = new URL(url); }
    setRequestHeader() {}
    send() {
      const data = this.url.hostname === 'api.themoviedb.org' && result(this.url);
      this.status = data ? 200 : 503;
      this.responseText = JSON.stringify(data);
      this.readyState = 4;
      this.onreadystatechange();
    }
  }
  const context = {
    window: {CONFIG: {tmdbRegion: region, tmdbKey: 'test', showCrypto: false}},
    Date: class extends Date { static now() { return 21600000 * (17000 + slot); } },
    navigator: {}, TV: {zone: () => ''}, I18N: {lang: 'en', base: 'en', locale: () => 'en-US'},
    XMLHttpRequest: Request, localStorage: {setItem: (k, v) => { cache[k] = JSON.parse(v); }}
  };
  vm.runInNewContext(source, context);
  const data = context.Data;
  data.setApps(apps.map((title, id) => ({title, id: String(id)})));
  data.refresh();
  return {requests, data, picks: cache['fmtv.recs'].picks};
}

const apps = ['ZEE5: Movies', 'aha', 'SonyLIV', 'MX Player'];
const {data, requests, picks} = feed('IN', apps);
assert.equal(data.recsError(), '');
assert.equal(picks.length, 10); // One failed query and one shared title.
assert.equal(new Set(picks.map(p => p.id)).size, picks.length);
assert.equal(data.picks('movie').length, 3);
for (const film of data.picks('movie')) {
  assert.equal(film.meta, 'Telugu · Amazon MX Player');
  assert.equal(data.appFor(film.app).title, 'MX Player');
}
const queries = requests.filter(u => u.pathname.endsWith('/discover/movie'));
assert(queries.every(u => u.searchParams.get('watch_region') === 'IN'));
assert(queries.every(u => u.searchParams.get('with_watch_monetization_types') === 'flatrate|free|ads'));
assert.equal(queries[0].searchParams.get('with_watch_providers'), '1|2|3|4');
const languages = new Set();
for (let slot = 0; slot < 3; slot++) {
  for (const u of feed('IN', apps, slot).requests) {
    const lang = u.searchParams.get('with_original_language');
    if (lang) languages.add(lang);
  }
}
assert.equal(languages.size, 17);
const us = feed('US', ['Netflix']);
assert(us.requests.some(u => u.pathname.endsWith('/trending/movie/week')));
assert(us.requests.every(u => !u.searchParams.has('with_original_language')));
assert.equal(us.data.picks('movie')[0].meta, 'Netflix');
console.log('Movie recommendation checks passed.');
