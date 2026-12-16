// Saldo do estoque e juncao das tabelas novas.  Uso: node web/test/estoque_test.js  (depois de python web/test/parity_gen.py)
const fs = require("fs"), path = require("path"), assert = require("assert");
global.addEventListener = () => {}; global.document = { addEventListener() {} }; global.localStorage = { getItem: () => null, setItem() {} };
const P = {}; global.P = P;
new Function("P", fs.readFileSync(path.join(__dirname, "out", "seed_for_test.js"), "utf8"))(P);
new Function("P", fs.readFileSync(path.join(__dirname, "..", "src", "core.js"), "utf8"))(P);

const a = new P.Database("a");
const id = a.save("estoque", { nome: "Disjuntor", minimo: 2 });
a.save("estoque_mov", { item_id: id, tipo: "entrada", data: "2026-01-02", qtd: 4, valor_unit: 10 });
a.save("estoque_mov", { item_id: id, tipo: "entrada", data: "2026-01-03", qtd: 4, valor_unit: 20 });
a.save("estoque_mov", { item_id: id, tipo: "saida", data: "2026-01-04", qtd: 6, valor_unit: 40 });
let r = P.estoqueResumo(a.get("estoque", id), a.all("estoque_mov"));
assert.deepStrictEqual([r.saldo, r.custo_medio, r.valor, r.status], [2, 15, 30, "repor"]);
a.save("listas", { numero: "01", data: "2026-01-02", cliente_nome: "X", itens_json: "[]" });

const b = new P.Database("b");                                   // outro aparelho recebe tudo, com ids proprios
b.save("estoque", { nome: "Outro" });
b.mergeRemote(a.snapshot());
const d = b.all("estoque", (x) => x.nome === "Disjuntor")[0];
assert.strictEqual(P.estoqueResumo(d, b.all("estoque_mov")).saldo, 2);
assert.strictEqual(b.all("listas").length, 1);
a.remove("estoque", id);                                         // excluir o produto leva os lancamentos
assert.strictEqual(a.all("estoque_mov").length, 0);
b.mergeRemote(a.snapshot());
assert.strictEqual(b.all("estoque_mov").length, 0);
console.log("ok");
