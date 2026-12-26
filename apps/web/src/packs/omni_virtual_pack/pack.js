/**
 * omni_virtual_pack: the virtual omni lattice on live data. Boxes and their keys come first, from
 * one rule (expected time = start + step × position, summed over the dimensions); real values drop
 * into their boxes by formula; memory follows in pages of 256 boxes, only where values landed; the
 * MultiOmni store answers totals, means and slopes, checked against plain adding.
 */
export default {
  id: 'virtual',
  name: 'omni_virtual_pack',
  label: 'Virtual pack',
  icon: '⬚',
  aliases: ['virtual omni', 'virtual lattice', 'lattice live', 'virtual layer'],
  blurb: 'Virtual omni lattice, live: boxes and keys first, then real values from live feeds (ISS, earthquakes, weather, coin prices) or your own link, then storage only where values landed.',
  apps: {
    vlattice: { label: 'Virtual lattice', icon: '⬚', group: 'data', load: () => import('./VirtualLatticeApp.jsx').then((m) => m.VirtualLatticeApp) },
  },
  intents: ['vlattice'],
};
