/**
 * @omni/multiomni: Kumaran Kanniappan's omnidimensional and multi-omnidimensional formulas
 * (AP, GP, HP, geometry), multi-omni segments, hybrid data structures and algorithms. Andrometocs.
 *
 *   import { MultiOmni, apOmniSum } from '@omni/multiomni';
 *   apOmniSum(3, 2, 2, 3, 2).toString();          // '968'  exact
 *   const m = MultiOmni.fromValues(values);       // raw values -> rules + exceptions
 *   m.rangeSum(10, 5000, 3);                      // three closed-form steps
 */
export * from './rational.js';
export * from './powsum.js';
export * from './formulas.js';
export * from './segment.js';
export { MultiOmni } from './multi.js';
export * from './dsa.js';
export * from './omnifit.js';
export * from './analysis.js';
export * from './codec.js';
export * from './virtual.js';
export * from './guarantees.js';
export * from './rolling.js';

export const VERSION = '1.0.0';
