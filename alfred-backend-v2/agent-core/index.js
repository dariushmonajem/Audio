const { interpret } = require('./interpret');
const compose = require('./compose');
const { parseReceiptText } = require('./receipt');
const categories = require('./categories');
const dates = require('./dates');
const { parseAmount, normalize } = require('./persian');

/**
 * The agent is a pair of functions:
 *   interpret(text, ctx) -> Promise<{ intent, ... }>   (the "decision")
 *   compose.*            -> Persian reply text
 * Pass a custom `interpret` (LLM / JEV API client) to replace the rule engine;
 * it only has to honour the same return shape.
 */
function createAgent({ interpret: customInterpret } = {}) {
  return { interpret: customInterpret || interpret, compose };
}

module.exports = { createAgent, interpret, compose, parseReceiptText, parseAmount, normalize, ...categories, ...dates };
