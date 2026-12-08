// Web Worker del simulador: juega las partidas sin bloquear la página y va avisando de cuántas lleva.
// { cards, cmds, opts } → tu mazo solo; { players: [{ cards, cmds }, …], opts } → contra rivales.
import { simulateSolo, simulateMulti } from "./sim.js";

self.onmessage = e => {
  const { cards, cmds, players, opts } = e.data || {};
  const progress = done => self.postMessage({ progress: done });
  try {
    const result = players ? simulateMulti(players, opts, progress) : simulateSolo(cards, cmds, opts, progress);
    self.postMessage({ result, multi: !!players });
  } catch (err) {
    self.postMessage({ error: String(err && err.message || err) });
  }
};
