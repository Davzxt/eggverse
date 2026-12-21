/* Games play in the Eggverse Player (/client/). The classic player stays here for ?classic=1. */
(function () {
  var q = new URLSearchParams(location.search);
  if (q.get('classic') !== '1') location.replace('/client/' + location.search);
})();
