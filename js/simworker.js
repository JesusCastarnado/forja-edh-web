// Web Worker del simulador: juega las partidas sin bloquear la página y va avisando de cuántas lleva.
import { simulateSolo } from "./sim.js";

self.onmessage = e => {
  const { cards, cmds, opts } = e.data || {};
  try {
    const result = simulateSolo(cards, cmds, opts, done => self.postMessage({ progress: done }));
    self.postMessage({ result });
  } catch (err) {
    self.postMessage({ error: String(err && err.message || err) });
  }
};
