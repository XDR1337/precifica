"use strict";
/* Precifica Web - Lista de materiais (documento para enviar) e controle de estoque (entradas, saidas, saldo). */
const { h, btn, card, kpis, table, seg } = P;
const { fnum, money, num, M } = P;

const qtd = (v) => num(v, Math.abs(v - Math.round(v)) < 1e-9 ? 0 : 2);
const dataBR = (f) => {
  const d = P.parseDateBR(f);
  if (!d) throw new Error("Data inválida. Use o formato dd/mm/aaaa.");
  return d;
};

// ====================================================================== LISTA DE MATERIAIS
const ITEM = [
  { key: "descricao", label: "Descrição do material", kind: "textarea", required: true, span: 2, help: "Pode usar várias linhas (ex.: detalhes da caixa)." },
  { key: "unidade", label: "Un.", kind: "list", listKey: "unidades" },
  { key: "quantidade", label: "Quantidade", kind: "num", min: 0, required: true },
];

/** Numero no formato dd_mm_aa_001_MAT, o mesmo que a empresa ja usa nas listas feitas a mao. */
function proximoNumero(db, iso) {
  const base = `${iso.slice(8, 10)}_${iso.slice(5, 7)}_${iso.slice(2, 4)}_`;
  const n = db.all("listas").map((l) => (String(l.numero).startsWith(base) ? parseInt(String(l.numero).slice(base.length), 10) || 0 : 0));
  return base + String(Math.max(0, ...n) + 1).padStart(3, "0") + "_MAT";
}

/** Cadastro de clientes + clientes das propostas que nao foram salvos nele (um por nome). */
function clientesConhecidos(db) {
  const por = new Map(), junta = (nome, contato, rua, bairro, cidade) => {
    const k = String(nome || "").trim().toLowerCase();
    if (k && !por.has(k)) por.set(k, { nome: nome.trim(), contato: contato || "", local: [rua, bairro, cidade].filter(Boolean).join(" - ") });
  };
  for (const c of db.all("clientes")) junta(c.nome, c.contato, c.endereco, c.bairro, c.cidade);
  for (const p of db.all("propostas")) junta(p.cliente_nome, p.aos_cuidados, p.cliente_endereco, p.cliente_bairro, p.cliente_cidade);
  return [...por.values()].sort((a, b) => a.nome.localeCompare(b.nome));
}

function editarLista(lista) {
  const db = P.app.db;
  const l = lista || { data: P.todayISO(), numero: proximoNumero(db, P.todayISO()) };
  let itens = P.json(l.itens_json, []);
  const CAMPOS = [
    { key: "numero", label: "Documento nº", required: true }, { key: "data", label: "Data (dd/mm/aaaa)", required: true },
    { key: "cliente_nome", label: "Cliente", required: true }, { key: "aos_cuidados", label: "A/C" },
    { key: "endereco", label: "Endereço / local" }, { key: "responsavel", label: "Responsável" },
    { key: "titulo", label: "Referência (opcional)", span: 2, placeholder: "Ex.: Painel de emergência 32 A" },
    { key: "obs", label: "Observações (saem no fim do documento)", kind: "textarea", span: 2 }];
  const els = {}, grid = h("div", { class: "fg" });
  for (const f of CAMPOS) {
    els[f.key] = P.inp(f, f.key === "data" ? P.fmtDate(l.data) : l[f.key]);
    grid.append(P.field(f, els[f.key]));
  }
  const box = h("div"), err = h("div", { class: "err", role: "alert" });
  const draw = () => box.replaceChildren(table([{ key: "n", label: "Item" }, { key: "descricao", label: "Material", pri: true }, { key: "unidade", label: "Un." }, { key: "quantidade", label: "Qtd", align: "r", fmt: qtd }],
    itens.map((it, i) => ({ ...it, i, n: i + 1 })), { onOpen: (r) => editarItem(r.i), empty: "Nenhum material. Toque em “+ Material”." }));
  const editarItem = async (i) => {
    const extra = [{ text: "Remover", kind: "danger-ghost", fn: () => { itens.splice(i, 1); draw(); } }];
    if (i) extra.push({ text: "▲ Subir", fn: () => { itens.splice(i - 1, 0, ...itens.splice(i, 1)); draw(); } });
    const v = await P.ask("Material", ITEM, itens[i], { extra, wide: true });
    if (v) { itens[i] = v; draw(); }
  };
  const novoItem = async () => {
    const v = await P.ask("Novo material", ITEM, { unidade: "Unidade", quantidade: 1 }, { ok: "Adicionar", wide: true });
    if (v) { itens.push(v); draw(); }
  };
  const doCatalogo = async () => {
    const rows = [...db.all("estoque").map((r) => ({ nome: r.nome, unidade: r.unidade, origem: "Estoque" })), ...db.all("insumos").map((r) => ({ nome: r.descricao, unidade: r.unidade, origem: "Insumos" }))];
    const r = await P.pick("Adicionar do cadastro", [{ key: "nome", label: "Material", pri: true }, { key: "unidade", label: "Un." }, { key: "origem", label: "Cadastro" }], rows);
    if (!r) return;
    const v = await P.ask("Material", ITEM, { descricao: r.nome, unidade: r.unidade, quantidade: 1 }, { ok: "Adicionar", wide: true });
    if (v) { itens.push(v); draw(); }
  };
  const doCliente = async () => {
    const r = await P.pick("Escolher cliente", [{ key: "nome", label: "Cliente", pri: true }, { key: "contato", label: "A/C" }, { key: "local", label: "Endereço" }], clientesConhecidos(db),
      { sub: "Clientes cadastrados e os que já aparecem nas propostas." });
    if (!r) return;
    els.cliente_nome.value = r.nome; els.endereco.value = r.local; els.aos_cuidados.value = r.contato;
  };
  grid.prepend(h("div", { class: "span2" }, btn("☺ Puxar cliente do cadastro", doCliente, "secondary")));
  let m;
  const salvar = (pdf) => {
    let v;
    try {
      v = {};
      for (const f of CAMPOS) {
        v[f.key] = P.fieldValue(f, els[f.key]);
        if (f.required && !v[f.key]) throw new Error(`Preencha o campo “${f.label}”.`);
      }
      v.data = dataBR(v.data);
      if (!itens.length) throw new Error("Adicione pelo menos um material.");
    } catch (e) { err.textContent = e.message; err.scrollIntoView({ block: "nearest" }); return; }
    const id = db.save("listas", { ...v, id: l.id, itens_json: JSON.stringify(itens) });
    m.close();
    P.app.changed("Lista salva");
    if (pdf) P.app.openDoc(P.docs.materials(P.app.engine.cfg, db.get("listas", id)));
  };
  draw();
  m = P.modal({ title: lista ? "Lista de materiais" : "Nova lista de materiais", cls: "wide", dismiss: false,
    body: [grid, h("div", { class: "bar" }, h("span", { class: "grow" }), btn("+ Do cadastro", doCatalogo, "secondary"), btn("+ Material", novoItem)), box, err],
    footer: [h("span", { class: "grow" }), btn("Salvar", () => salvar(false), "secondary"), btn("Salvar e gerar PDF", () => salvar(true))] });
}

P.definePage("Listas de materiais", {
  subtitle: "Monte a lista de materiais de um serviço e envie em PDF, com o logotipo e as cores da empresa. Toque em uma lista para abrir.",
  state: { q: "" },
  actions: () => [btn("+ Nova lista", () => editarLista())],
  render(pg) {
    return P.crud(pg, { state: this.state, empty: "Nenhuma lista. Toque em “+ Nova lista”.", searchText: "Pesquisar lista…", searchKeys: ["numero", "cliente_nome", "titulo"],
      rows: (p) => p.db.all("listas").map((l) => ({ ...l, data_txt: P.fmtDate(l.data), n: P.json(l.itens_json, []).length })),
      columns: [{ key: "cliente_nome", label: "Cliente", pri: true }, { key: "titulo", label: "Referência" }, { key: "numero", label: "Documento", hm: true }, { key: "data_txt", label: "Data" }, { key: "n", label: "Itens", align: "r" }],
      edit: (r) => this.acoes(r) });
  },
  acoes(r) {
    const db = P.app.db;
    P.menu(`${r.numero} – ${r.cliente_nome}`, [
      { text: "Abrir / editar", fn: () => editarLista(db.get("listas", r.id)) },
      { text: "Gerar PDF", fn: () => P.app.openDoc(P.docs.materials(P.app.engine.cfg, db.get("listas", r.id))) },
      { text: "Duplicar", fn: () => { const c = db.get("listas", r.id); delete c.id; editarLista({ ...c, data: P.todayISO(), numero: proximoNumero(db, P.todayISO()) }); } },
      { text: "Excluir", kind: "danger", fn: async () => { if (await P.confirm("Excluir lista", `Excluir a lista ${r.numero}?`, "Excluir", true)) { db.remove("listas", r.id); P.app.changed("Lista excluída"); } } }]);
  },
});

// ====================================================================== ESTOQUE
const PRODUTO = [
  { key: "nome", label: "Produto", required: true, span: 2 },
  { key: "codigo", label: "Código" }, { key: "categoria", label: "Categoria", kind: "list", listKey: "categorias" },
  { key: "unidade", label: "Unidade", kind: "list", listKey: "unidades" }, { key: "minimo", label: "Estoque mínimo", kind: "num", min: 0 },
  { key: "preco_venda", label: "Preço de venda (R$)", kind: "money", min: 0 },
];
const PAGAMENTOS = ["PIX", "Dinheiro", "Cartão de débito", "Cartão de crédito", "Boleto", "Transferência"];
const usados = (db, campo) => db.all("estoque_mov").map((x) => x[campo]).filter(Boolean);

const STATUS = { sem: ["Sem estoque", "neg"], repor: ["Repor", "warn"], ok: ["OK", null] };

const resumos = (db) => {
  const movs = db.all("estoque_mov");
  return db.all("estoque").map((p) => ({ ...p, ...P.estoqueResumo(p, movs) }));
};

/** Entrada (compra) ou saida (venda/uso) de um produto. */
async function movimentar(tipo, itemId, mov) {
  const db = P.app.db, p = resumos(db).find((x) => x.id === itemId), entrada = tipo === "entrada";
  const campos = [
    { key: "qtd", label: `Quantidade (${p.unidade})`, kind: "num", min: 0, required: true }, { key: "valor_unit", label: entrada ? "Custo unitário (R$)" : "Valor unitário (R$)", kind: "money", min: 0 },
    { key: "data", label: "Data (dd/mm/aaaa)", required: true }, { key: "documento", label: "Nota / documento" },
    { key: "pessoa", label: entrada ? "Fornecedor" : "Cliente / destino", span: 2 }];
  if (!entrada) campos.push({ key: "forma_pagamento", label: "Forma de pagamento", kind: "combo", options: [...new Set([...PAGAMENTOS, ...usados(db, "forma_pagamento")])] },
    { key: "vendedor", label: "Vendedor", kind: "combo", options: [...new Set([...db.all("equipe").map((e) => e.nome), ...usados(db, "vendedor")])] });
  const extra = mov ? [{ text: "Excluir", kind: "danger-ghost", fn: async () => { if (await P.confirm("Excluir lançamento", "O saldo do produto é recalculado. Excluir?", "Excluir", true)) { db.remove("estoque_mov", mov.id); P.app.changed("Lançamento excluído"); } } }] : [];
  const ini = mov ? { ...mov, data: P.fmtDate(mov.data) } : { data: P.fmtDate(P.todayISO()), valor_unit: entrada ? p.custo_medio : p.preco_venda };
  const v = await P.ask(`${entrada ? "Entrada" : "Saída"} – ${p.nome}`, campos, ini, { extra, ok: "Lançar", sub: `Saldo atual: ${qtd(p.saldo)} ${p.unidade}` });
  if (!v) return;
  try { v.data = dataBR(v.data); } catch (e) { return P.info("Verifique o lançamento", e.message, "warn"); }
  if (!(v.qtd > 0)) return P.info("Verifique o lançamento", "Informe uma quantidade maior que zero.", "warn");
  const disponivel = p.saldo + (mov && !entrada ? mov.qtd : 0);
  if (!entrada && v.qtd > disponivel && !(await P.confirm("Estoque insuficiente", `Há ${qtd(disponivel)} ${p.unidade} em estoque. Lançar a saída mesmo assim (o saldo fica negativo)?`, "Lançar", true))) return;
  db.save("estoque_mov", { ...v, id: mov && mov.id, item_id: itemId, tipo });
  P.app.changed(entrada ? "Entrada lançada" : "Saída lançada");
}

async function editarProduto(r) {
  const db = P.app.db;
  const extra = r ? [{ text: "Excluir", kind: "danger-ghost", fn: async () => { if (await P.confirm("Excluir produto", `Excluir “${r.nome}” e todos os lançamentos dele?`, "Excluir", true)) { db.remove("estoque", r.id); P.app.changed("Produto excluído"); } } }] : [];
  const campos = r ? PRODUTO : [...PRODUTO, { key: "inicial", label: "Quantidade que já tem hoje", kind: "num", min: 0 }, { key: "custo", label: "Custo unitário (R$)", kind: "money", min: 0 }];
  const v = await P.ask(r ? "Editar produto" : "Novo produto do estoque", campos, r || { unidade: "Unidade" }, { extra });
  if (!v) return;
  const id = db.save("estoque", { ...v, id: r && r.id });
  if (v.inicial > 0) db.save("estoque_mov", { item_id: id, tipo: "entrada", data: P.todayISO(), qtd: v.inicial, valor_unit: v.custo, pessoa: "Estoque inicial" });
  P.app.changed("Produto salvo");
}

/** Ultimos 6 meses de compras e vendas; vendas por produto, pagamento e vendedor. Saidas sem valor (uso) nao entram nas roscas. */
function graficos(movs, lst) {
  const hoje = P.todayISO().slice(0, 7), meses = [-5, -4, -3, -2, -1, 0].map((n) => P.somaMes(hoje, n));
  const rotulos = meses.map((m) => `${P.nomeMes(m).slice(0, 3)}/${m.slice(2, 4)}`);
  const porMes = (tipo) => meses.map((m) => movs.filter((x) => x.tipo === tipo && String(x.data).startsWith(m)).reduce((a, x) => a + x.qtd * x.valor_unit, 0));
  const barras = (titulo, tipo, cor) => card(P.cardTitle(titulo, "Últimos 6 meses"), h("div", { html: P.chart.bars(rotulos, porMes(tipo), meses.map(() => cor)) }));
  const vendas = movs.filter((x) => x.tipo === "saida" && x.qtd * x.valor_unit > 0);
  const rosca = (titulo, nome) => {
    const tot = {};
    for (const x of vendas) { const k = nome(x) || "Não informado"; tot[k] = (tot[k] || 0) + x.qtd * x.valor_unit; }
    const ord = Object.entries(tot).sort((a, b) => b[1] - a[1]);
    if (ord.length > 6) ord.splice(5, ord.length, ["Outros", ord.slice(5).reduce((a, x) => a + x[1], 0)]);
    const cores = [P.colors.PRIMARY, P.colors.NAVY, P.colors.GREEN, P.colors.STEEL, P.colors.RED, "#94A3B8"];
    return card(P.cardTitle(titulo, "Valor vendido, todo o período"), h("div", { html: P.chart.donut(ord.map(([label, value], i) => ({ label, value, color: cores[i] }))) }));
  };
  const nomes = new Map(lst.map((p) => [p.id, p.nome]));
  return [barras("Vendas por mês", "saida", P.colors.PRIMARY), barras("Compras por mês", "entrada", P.colors.NAVY),
    rosca("Produtos mais vendidos", (x) => nomes.get(x.item_id)), rosca("Formas de pagamento", (x) => x.forma_pagamento), rosca("Vendas por vendedor", (x) => x.vendedor)];
}

P.definePage("Estoque", {
  subtitle: "Entradas, saídas e saldo dos materiais. O custo médio vem das entradas. Toque em um produto para lançar.",
  state: { q: "", aba: "Produtos", mes: "" },
  actions: () => [btn("Relatório (PDF)", () => P.app.openDoc(P.docs.stock(P.app.engine.cfg, resumos(P.app.db))), "secondary"), btn("+ Novo produto", () => editarProduto())],
  render(pg) {
    const st = this.state, lst = resumos(pg.db), mes = P.todayISO().slice(0, 7);
    const movs = pg.db.all("estoque_mov"), doMes = movs.filter((x) => String(x.data).startsWith(mes));
    const soma = (tipo) => doMes.filter((x) => x.tipo === tipo).reduce((a, x) => a + x.qtd * x.valor_unit, 0);
    const k = kpis([{ title: "Valor em estoque", value: money(lst.reduce((a, x) => a + x.valor, 0)), sub: `${lst.length} produto(s), pelo custo médio` },
      { title: "Para repor", value: String(lst.filter((x) => x.status !== "ok").length), sub: "sem estoque ou no mínimo" },
      { title: "Entradas no mês", value: money(soma("entrada")) }, { title: "Saídas no mês", value: money(soma("saida")) }]);
    const tabs = seg(["Produtos", "Lançamentos", "Gráficos"], st.aba, (v) => { st.aba = v; pg.rerender(); });
    let corpo;
    if (st.aba === "Produtos") {
      corpo = P.crud(pg, { state: st, empty: "Nenhum produto. Toque em “+ Novo produto”.", searchText: "Pesquisar produto…", searchKeys: ["nome", "codigo", "categoria"],
        rows: () => lst.map((r) => ({ ...r, status_txt: STATUS[r.status][0], _tag: STATUS[r.status][1] })),
        columns: [{ key: "nome", label: "Produto", pri: true }, { key: "codigo", label: "Código", hm: true }, { key: "categoria", label: "Categoria", hm: true },
          { key: "entradas", label: "Entradas", align: "r", fmt: qtd, hm: true }, { key: "saidas", label: "Saídas", align: "r", fmt: qtd, hm: true },
          { key: "saldo", label: "Saldo", align: "r", fmt: (v, r) => `${qtd(v)} ${r.unidade}` }, { key: "custo_medio", label: "Custo médio", align: "r", fmt: M }, { key: "status_txt", label: "Situação" }],
        edit: (r) => P.menu(r.nome, [{ text: "⬇ Entrada (compra)", fn: () => movimentar("entrada", r.id) }, { text: "⬆ Saída (venda ou uso)", fn: () => movimentar("saida", r.id) },
          { text: "Editar cadastro", fn: () => editarProduto(pg.db.get("estoque", r.id)) }], `Saldo: ${qtd(r.saldo)} ${r.unidade}`) });
    } else if (st.aba === "Gráficos") {
      corpo = graficos(movs, lst);
    } else {
      const nomes = new Map(lst.map((p) => [p.id, p.nome]));
      const meses = [...new Set(movs.map((x) => String(x.data).slice(0, 7)))].sort().reverse();
      const sel = h("select", { class: "in", "aria-label": "Mês" }, h("option", { value: "", text: "Todos os meses" }), meses.map((x) => h("option", { value: x, text: P.nomeMes(x) })));
      sel.value = st.mes = meses.includes(st.mes) ? st.mes : "";
      sel.style.width = "auto";
      sel.addEventListener("change", () => { st.mes = sel.value; pg.rerender(); });
      corpo = [h("div", { class: "bar" }, sel), card(table([{ key: "produto", label: "Produto", pri: true }, { key: "data_txt", label: "Data" }, { key: "tipo_txt", label: "Tipo" }, { key: "qtd", label: "Qtd", align: "r", fmt: qtd },
        { key: "total", label: "Total", align: "r", fmt: M }, { key: "pessoa", label: "Fornecedor / cliente" }, { key: "forma_pagamento", label: "Pagamento" }, { key: "vendedor", label: "Vendedor" }, { key: "documento", label: "Documento", hm: true }],
        movs.filter((x) => !st.mes || x.data.startsWith(st.mes)).map((x) => ({ ...x, produto: nomes.get(x.item_id) || "?", data_txt: P.fmtDate(x.data), tipo_txt: x.tipo === "entrada" ? "Entrada" : "Saída", total: x.qtd * x.valor_unit })),
        { onOpen: (r) => movimentar(r.tipo, r.item_id, pg.db.get("estoque_mov", r.id)), empty: "Nenhum lançamento." }))];
    }
    return [k, h("div", { class: "bar" }, tabs), ...[].concat(corpo)];
  },
});
