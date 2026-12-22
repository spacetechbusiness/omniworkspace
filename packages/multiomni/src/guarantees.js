/**
 * Which answers are proven exact and which are estimates, and where normal structures still win.
 * Same table as the Python library (multiomniandrometocs), extended with the JS-only families.
 */
export const GUARANTEES = {
  ap_term: 'exact', ap_sum: 'exact', ap_power_sum: 'exact', ap_range_sum: 'exact', ap_omni_sum: 'exact',
  ap_midpoint_power_sum: 'exact', ap_variance: 'exact', ap_count_le: 'exact', ap_index_of: 'exact', ladder_sum: 'exact',
  gp_term: 'exact', gp_sum: 'exact', gp_power_sum: 'exact', gp_product: 'exact', gp_omni_sum: 'exact', gp_index_of: 'exact',
  gp_log_abs_product: 'estimate: float logarithm',
  hp_term: 'exact', hp_sum_exact: 'exact, but O(n): adds every term', harmonic_exact: 'exact, but O(X)',
  hp_sum: 'estimate: relative error about 1e-12 (digamma / Hurwitz zeta)',
  harmonic_approx: 'estimate: Euler-Maclaurin, error below the first dropped term',
  cube_volume: 'exact', cube_surface: 'exact', cross_polytope_volume: 'exact', shape_faces: 'exact',
  ball_volume_exact_parts: 'exact (rational times a power of pi)', ball_volume: 'estimate: float (pi)',
  simplex_volume: 'estimate: float (square root)',
  'OmniSegment.powerSum': `exact for AP, GP, POLY, CYC, RAW; HP exact up to 2048 terms, estimate beyond`,
  'MultiOmni.rangeSumExact': 'exact when every segment involved is exact',
  'MultiOmni.rangeSum': 'float of the exact closed forms; RAW pieces use float prefix sums',
  'MultiOmni.kthSmallest': 'exact', 'MultiOmni.indexOf': 'exact', 'MultiOmni.countLE': 'exact',
  'MultiOmni.fromValues': 'lossless: toList() returns exactly the values given',
  encodeTable: 'lossless at the cell level, verified by decoding during encode',
  encodeStroke: 'lossy with a bound: |dx|,|dy| <= tol, |dt| <= h/2',
  boxSum: 'exact', 'OmniTensor.box': 'exact', gridPaths: 'exact', 'OmniChainGraph.chainDist': 'exact',
  irregularToDaily: 'gap totals exact; daily values are an AP estimate of the real days',
  fitAP: 'estimate of the values; totals of powers 1 and 2 match',
  piecewiseFit: 'lossy with a bound: every value within +-tol',
  correlation: 'float; closed form on polynomial pieces, term by term elsewhere',
};

export const WHERE_NORMAL_WINS = [
  'Random or noisy data: segments ~ values (K close to N), so there is nothing to compress.',
  'A single lookup: a plain array index is faster than locating a segment.',
  'A prefix-sum array that is already built answers a range sum in fewer steps (book: 179 ns vs 2.4 us).',
  'Single push, pop, enqueue or dequeue: a native array does these faster.',
  'Many scattered range updates: a lazy segment tree beats splitting segments.',
  'Many lookups of arbitrary values: a hash set is O(1) after it is built.',
  'Graphs that are not grids (roads, social networks): use BFS, Dijkstra, adjacency lists.',
  'HP sums: no finite closed form; exact answers cost O(n), fast answers are estimates.',
  'GP with huge n: constant formula calls, but the integers themselves get very long.',
  'Finding the structure in raw data costs one O(N) scan; the gains come after that.',
];

export function guarantee(name) {
  return GUARANTEES[name] ?? 'not listed';
}
