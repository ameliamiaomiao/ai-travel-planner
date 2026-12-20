/* Tile provider for the day map. Swap the URL here to change providers later.
   English OpenStreetMap tiles stay in place for now. */
(function (root) {
  var TILES = {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }
  };
  function stopRole(item) {
    var title = String(item && item.title || '');
    if (item && (item.kind === 'flight' || item.flight || item.flightDirection || /airport|\bhnl\b|land at|leave for the airport|uber to hnl/i.test(title))) return 'airport';
    if (item && (item.kind === 'stay' || /check[- ]?in|check[- ]?out|free time at|downtime|get ready/i.test(title))) return 'hotel';
    return 'stop';
  }
  function numberStops(items) {
    var n = 0;
    return (items || []).map(function (item) {
      var role = stopRole(item);
      return {item: item, role: role, number: role === 'stop' ? ++n : null, badge: role === 'hotel' ? '🏨' : role === 'airport' ? '✈️' : String(n)};
    });
  }
  function add(map, onError) {
    if (!root.L || !map) return null;
    var layer = root.L.tileLayer(TILES.url, TILES.options);
    if (onError) layer.on('tileerror', onError);
    layer.addTo(map);
    return layer;
  }
  root.GoNowMapTiles = {url: TILES.url, options: TILES.options, add: add, stopRole: stopRole, numberStops: numberStops};
})(typeof window === 'undefined' ? globalThis : window);
