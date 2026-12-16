// Simulacao por mes (core.js).  Uso: node web/test/mes_test.js  (depois de python web/test/parity_gen.py)
const fs = require("fs"), path = require("path"), assert = require("assert");
global.addEventListener = () => {}; global.document = { addEventListener() {} }; global.localStorage = { getItem: () => null, setItem() {} };
const P = {}; global.P = P;
new Function("P", fs.readFileSync(path.join(__dirname, "out", "seed_for_test.js"), "utf8"))(P);
new Function("P", fs.readFileSync(path.join(__dirname, "..", "src", "core.js"), "utf8"))(P);

const db = new P.Database("t");
const id = db.save("servicos", { nome: "A", previsao: 5 });
const ler = () => db.get("servicos", id).previsao;
const atual = db.mes();
db.selecionarMes("2000-01");
assert.strictEqual(ler(), 0);                                   // mes novo comeca zerado
db.save("servicos", { id, previsao: 2 });
assert.strictEqual(ler(), 2);
db.selecionarMes(atual);
assert.strictEqual(ler(), 5);                                   // o que ja existia ficou no mes atual
const novo = db.save("servicos", { nome: "B", previsao: 3 });
assert.strictEqual(db.all("servicos").find((r) => r.id === novo).previsao, 3);
db.selecionarMes("2000-02"); db.copiarMes("2000-01");
assert.strictEqual(ler(), 2);
db.updateAll("servicos", { previsao: 0 });
assert.strictEqual(ler(), 0);
db.selecionarMes("2000-01");
assert.strictEqual(ler(), 2);                                   // zerar mexe so no mes escolhido
const ex = db._setUid("servicos", db.save("servicos", { nome: "C", previsao: 7 }), "ex-C");
assert.strictEqual(db.get("servicos", ex).previsao, 7);         // exemplo carregado com mes escolhido
console.log("ok");
