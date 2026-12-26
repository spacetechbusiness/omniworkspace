/**
 * NAHM / NAHAI: Neural Architecture for Human–Machine and Human–AI interaction.
 * See docs/NAHM-NAHAI.md.
 */
export { INTENT_GRAMMAR, GRAMMAR_BY_ID, CLASS_IDS, SLOTS, OPENINGS, CLOSINGS, expandLexicon, fillCanonical, LEXICON_STATS } from './lexicon.js';
export { IntentModel, getModel, resetModel, trainingSet, features, fnv1a, words, DEFAULTS as MODEL_DEFAULTS } from './model.js';
export { ContextEngine, resolveSign, suggestBreak, stripPolite, Ring, RULES_MIN, OVERRIDE_MIN, OVERRIDE_MARGIN, OVERRIDABLE, MODEL_MIN, MODEL_MARGIN, MEMORY_SIZE } from './context.js';
