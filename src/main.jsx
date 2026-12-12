import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import logo from "./assets/shop-logo.jpg";
import "./style.css";

const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
const OWNER = "lokesh3rlmkld@gmail.com";
const PAGE = 50;
const STATUSES = ["present", "absent", "half_day", "leave"];
const WAGE_FACTOR = { present: 1, half_day: 0.5, absent: 0, leave: 0 };

const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };
const monthNow = () => today().slice(0, 7);
const dayOf = (s) => (s ? String(s).slice(0, 10) : "");
const money = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const defaults = {
  shop_name: "The Boys Fashion Hub",
  instagram_id: "theboysfashionhub07",
  shop_phone: "9676069067",
  owner_phone: "9676069067",
  address: "Uravakonda, Opposite MRO Office, 1st Floor, Shop No. 14",
  bill_footer: "Thank you for shopping with us!",
  low_stock_threshold: 3,
};

// Days until the next occurrence of a yyyy-mm-dd birthday (0 = today).
function daysUntil(birthday) {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  const d = new Date(birthday + "T00:00:00");
  let next = new Date(t.getFullYear(), d.getMonth(), d.getDate());
  if (next < t) next = new Date(t.getFullYear() + 1, d.getMonth(), d.getDate());
  return Math.round((next - t) / 864e5);
}

// Reads every row, page by page, so records beyond 1,000 or 1,500 still load.
async function fetchAll(table, order) {
  let out = [];
  let from = 0;
  for (;;) {
    const r = await db.from(table).select("*").order(order || "id", { ascending: false }).range(from, from + 999);
    if (r.error) return { data: out, error: r.error };
    out = out.concat(r.data || []);
    if (!r.data || r.data.length < 1000) return { data: out };
    from += 1000;
  }
}

// Groups sale items into product or category rows with units, revenue and cost.
function escapeHtml(value) { return String(value ?? "").replace(/[&<>\"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c])); }

function breakdown(rows, keyOf) {
  const m = {};
  for (const i of rows) {
    const k = keyOf(i) || "Unknown";
    const g = m[k] || (m[k] = { units: 0, revenue: 0, cogs: 0 });
    const qty = Number(i.quantity || 0);
    g.units += qty;
    g.revenue += i.line_total != null ? Number(i.line_total) : Number(i.unit_price || 0) * qty;
    g.cogs += Number(i.unit_cost_snapshot || 0) * qty;
  }
  return Object.entries(m).sort((a, b) => b[1].revenue - a[1].revenue);
}

// Shared pager: call at top level of App, render `pager` under the list.
function usePager(list) {
  const [p, setP] = useState(0);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(p, pages - 1);
  const rows = list.slice(cur * PAGE, cur * PAGE + PAGE);
  const pager = (
    <div className="pager">
      <button className="light" disabled={cur === 0} onClick={() => setP(cur - 1)}>Prev</button>
      <span> Page {cur + 1} of {pages} · {list.length} records </span>
      <button className="light" disabled={cur >= pages - 1} onClick={() => setP(cur + 1)}>Next</button>
    </div>
  );
  return { rows, pager };
}

function App() {
  const [session, setSession] = useState(null);
  const [page, setPage] = useState("Dashboard");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState(OWNER);
  const [settings, setSettings] = useState(defaults);
  const [products, setProducts] = useState([]);
  const [variants, setVariants] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [sales, setSales] = useState([]);
  const [items, setItems] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [moves, setMoves] = useState([]);
  const [staff, setStaff] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({});
  const [edit, setEdit] = useState(null);
  const [draft, setDraft] = useState([{ size: "", colour: "", purchase_cost: 0, selling_price: 0 }]);
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState("");
  const [discount, setDiscount] = useState(0);
  const [paid, setPaid] = useState(0);
  const [method, setMethod] = useState("cash");
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());
  const [attDate, setAttDate] = useState(today());
  const [attMonth, setAttMonth] = useState(monthNow());
  const [historyCustomer, setHistoryCustomer] = useState("");
  const [lastBill, setLastBill] = useState(null);

  const set = (k, v) => setForm((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    db.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = db.auth.onAuthStateChange((_, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) {
      load();
      try { setCart(JSON.parse(localStorage.getItem("tbfh-cart-" + session.user.id) || "[]")); } catch {}
    }
  }, [session]);

  useEffect(() => {
    if (session) localStorage.setItem("tbfh-cart-" + session.user.id, JSON.stringify(cart));
  }, [cart, session]);

  async function load() {
    setBusy(true);
    const specs = [
      ["products", setProducts, "created_at"],
      ["product_variants", setVariants, "created_at"],
      ["customers", setCustomers, "created_at"],
      ["sales", setSales, "created_at"],
      ["sale_items", setItems, null], // sale_items has no created_at column
      ["expenses", setExpenses, "created_at"],
      ["inventory_movements", setMoves, "created_at"],
      ["staff", setStaff, "created_at"],
      ["attendance", setAttendance, "created_at"],
      ["categories", setCategories, "created_at"],
    ];
    const results = await Promise.all(specs.map(([t, , o]) => fetchAll(t, o)));
    results.forEach((r, i) => {
      specs[i][1](r.data);
      if (r.error) setMsg(r.error.message);
    });
    const q = await db.from("store_settings").select("*").maybeSingle();
    if (q.data) setSettings({ ...defaults, ...q.data });
    setBusy(false);
  }

  async function act(fn) {
    setBusy(true);
    setMsg("");
    try { await fn(); setMsg("Saved successfully."); }
    catch (e) { setMsg(e.message || "Save failed"); }
    finally { setBusy(false); }
  }

  async function login(e) {
    e.preventDefault();
    if (email.trim().toLowerCase() !== OWNER) { setMsg("Owner email only."); return; }
    const r = await db.auth.signInWithOtp({ email: OWNER, options: { emailRedirectTo: location.origin } });
    setMsg(r.error?.message || "Secure sign-in link sent.");
  }

  // ---- derived data ----
  const threshold = Number(settings.low_stock_threshold ?? 3);

  const stock = useMemo(() => {
    const a = {};
    moves.forEach((m) => { a[m.variant_id] = (a[m.variant_id] || 0) + Number(m.quantity_change); });
    return a;
  }, [moves]);

  const list = products.map((p) => ({ ...p, variants: variants.filter((v) => v.product_id === p.id) }));
  const subtotal = cart.reduce((a, x) => a + x.price * x.qty, 0);
  const total = Math.max(0, subtotal - Number(discount || 0));

  const variantById = Object.fromEntries(variants.map((v) => [v.id, v]));
  const productById = Object.fromEntries(products.map((p) => [p.id, p]));
  const categoryName = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  const categoryOf = (i) => categoryName[productById[variantById[i.variant_id]?.product_id]?.category_id] || "Uncategorised";
  const staffName = (id) => staff.find((s) => s.id === id)?.full_name || "Unknown";

  const paidSales = sales.filter((s) => s.payment_status === "paid" && !s.cancelled_at);
  const periodSales = paidSales.filter((s) => dayOf(s.sold_at) >= from && dayOf(s.sold_at) <= to);
  const saleIds = new Set(periodSales.map((s) => s.id));
  const periodItems = items.filter((i) => saleIds.has(i.sale_id));
  const rev = periodSales.reduce((a, s) => a + Number(s.total || 0), 0);
  const cogs = periodItems.reduce((a, i) => a + Number(i.unit_cost_snapshot || 0) * Number(i.quantity || 0), 0);
  const periodExpenses = expenses.filter((e) => dayOf(e.spent_at) >= from && dayOf(e.spent_at) <= to);
  const ex = periodExpenses.reduce((a, e) => a + Number(e.amount || 0), 0);
  const periodAttendance = attendance.filter((a) => dayOf(a.attendance_date) >= from && dayOf(a.attendance_date) <= to);
  const wages = periodAttendance.reduce((t, a) => {
    const s = staff.find((x) => x.id === a.staff_id);
    return t + Number(s?.daily_wage || 0) * (WAGE_FACTOR[a.status] ?? 0);
  }, 0);
  const net = rev - cogs - ex - wages;

  const byProduct = breakdown(periodItems, (i) => i.product_name_snapshot);
  const byCategory = breakdown(periodItems, categoryOf);
  const expByCategory = Object.entries(
    periodExpenses.reduce((m, e) => { const k = e.category || "Other"; m[k] = (m[k] || 0) + Number(e.amount || 0); return m; }, {})
  ).sort((a, b) => b[1] - a[1]);

  const upcoming = customers
    .filter((c) => c.birthday)
    .map((c) => ({ ...c, inDays: daysUntil(dayOf(c.birthday)) }))
    .sort((a, b) => a.inDays - b.inDays);
  const bday7 = upcoming.filter((c) => c.inDays <= 7);
  const bday30 = upcoming.filter((c) => c.inDays <= 30);
  const birthdayText = (c) => `${c.name} · ${c.phone || "no phone"} · ${dayOf(c.birthday).slice(5)} · ${c.inDays === 0 ? "Today" : "in " + c.inDays + " days"}`;

  const historySales = sales.filter((s) => s.customer_id === historyCustomer);
  const historyPaid = historySales.filter((s) => s.payment_status === "paid" && !s.cancelled_at);
  const historySpent = historyPaid.reduce((a, s) => a + Number(s.total || 0), 0);

  const monthAttendance = attendance.filter((a) => dayOf(a.attendance_date).slice(0, 7) === attMonth);
  const monthSummary = staff.map((s) => {
    const rows = monthAttendance.filter((a) => a.staff_id === s.id);
    const count = (st) => rows.filter((a) => a.status === st).length;
    return {
      s,
      present: count("present"),
      half: count("half_day"),
      absent: count("absent"),
      leave: count("leave"),
      wage: rows.reduce((t, a) => t + Number(s.daily_wage || 0) * (WAGE_FACTOR[a.status] ?? 0), 0),
    };
  });
  const monthHistory = monthAttendance
    .slice()
    .sort((a, b) => String(b.attendance_date).localeCompare(String(a.attendance_date)));

  // Pagers must be called before the login early return, in the same order every render.
  const salesP = usePager(sales);
  const customersP = usePager(customers);
  const movesP = usePager(moves);
  const expensesP = usePager(expenses);
  const historyP = usePager(monthHistory);

  // ---- actions ----
  async function saveProduct(e) {
    e.preventDefault();
    await act(async () => {
      let cat = categories.find((c) => c.name.toLowerCase() === (form.category || "").toLowerCase());
      if (form.category && !cat) {
        const r = await db.from("categories").insert({ owner_id: session.user.id, name: form.category }).select().single();
        if (r.error) throw r.error;
        cat = r.data;
      }
      const payload = {
        owner_id: session.user.id,
        name: form.name,
        sku: form.sku || null,
        brand: form.brand || null,
        category_id: cat?.id || null,
        active: form.active !== "false",
      };
      let id = edit?.id;
      if (id) {
        const r = await db.from("products").update(payload).eq("id", id);
        if (r.error) throw r.error;
      } else {
        const r = await db.from("products").insert(payload).select().single();
        if (r.error) throw r.error;
        id = r.data.id;
      }
      for (const v of draft.filter((v) => v.size || v.colour || Number(v.selling_price) > 0)) {
        const variantPayload = {
          owner_id: session.user.id,
          product_id: id,
          size: v.size || null,
          colour: v.colour || null,
          purchase_cost: Number(v.purchase_cost || 0),
          selling_price: Number(v.selling_price || 0),
        };
        const r = v.id
          ? await db.from("product_variants").update(variantPayload).eq("id", v.id).eq("product_id", id)
          : await db.from("product_variants").insert(variantPayload);
        if (r.error) throw r.error;
      }
      setEdit(null);
      setForm({});
      setDraft([{ size: "", colour: "", purchase_cost: 0, selling_price: 0 }]);
      await load();
    });
  }

  async function checkout() {
    if (!cart.length) throw Error("Cart is empty");
    if (cart.some((x) => !Number.isInteger(Number(x.qty)) || Number(x.qty) <= 0)) throw Error("Every item quantity must be a positive whole number.");
    if (!Number.isFinite(Number(discount)) || Number(discount) < 0 || Number(discount) > subtotal) throw Error("Discount must be between ₹0 and the subtotal.");
    if (!Number.isFinite(Number(paid)) || Number(paid) < 0 || Number(paid) > total) throw Error("Amount received must be between ₹0 and the bill total.");
    const r = await db.rpc("checkout_bill", {
      p_customer_id: customer || null,
      p_discount: +discount,
      p_payment: +paid,
      p_method: method,
      p_notes: null,
      p_items: cart.map((x) => ({ variant_id: x.variant_id, quantity: x.qty })),
    });
    if (r.error) throw Error(`Checkout failed (${r.error.code || "database error"}): ${r.error.message}${r.error.details ? " — " + r.error.details : ""}${r.error.hint ? " — " + r.error.hint : ""}`);
    setCart([]);
    setDiscount(0);
    setPaid(0);
    setCustomer("");
    await load();
    const saved = await db.from("sales").select("*").eq("bill_number", r.data.bill_number).maybeSingle();
    setLastBill(saved.data || null);
    setMsg("Bill saved: " + r.data.bill_number);
  }

  async function markAttendance(staffId, status) {
    const old = attendance.find((a) => a.staff_id === staffId && dayOf(a.attendance_date) === attDate);
    const r = old
      ? await db.from("attendance").update({ status }).eq("id", old.id)
      : await db.from("attendance").insert({ owner_id: session.user.id, staff_id: staffId, attendance_date: attDate, status });
    if (r.error) throw r.error;
    await load();
  }

  function receiptText(s) {
    const c = customers.find((x) => x.id === s.customer_id);
    return [
      settings.shop_name,
      settings.address,
      "Phone: " + settings.shop_phone,
      "Instagram: @" + settings.instagram_id,
      "Bill: " + s.bill_number,
      "Date: " + s.sold_at,
      "Customer: " + (c?.name || "Walk-in"),
      ...items.filter((i) => i.sale_id === s.id).map((i) => i.product_name_snapshot + " × " + i.quantity + " — " + money(i.unit_price * i.quantity)),
      "TOTAL: " + money(s.total),
      settings.bill_footer,
    ].join("\n");
  }

  // ---- Bill as image (PNG), drawn on a canvas: no server needed ----
  function loadLogo() {
    return new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = logo;
    });
  }

  async function billCanvas(s) {
    const its = items.filter((i) => i.sale_id === s.id);
    const c = customers.find((x) => x.id === s.customer_id);
    const img = await loadLogo();
    const W = 640, pad = 36;
    const logoH = img ? 120 : 0;
    const logoW = img ? (img.width / img.height) * logoH : 0;
    const H = 660 + its.length * 34;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#111111";
    const rule = (yy) => { g.strokeStyle = "#999999"; g.beginPath(); g.moveTo(pad, yy); g.lineTo(W - pad, yy); g.stroke(); };

    let y = pad;
    if (img) { g.drawImage(img, (W - logoW) / 2, y, logoW, logoH); y += logoH + 16; }
    g.textAlign = "center";
    g.font = "bold 28px Arial";
    g.fillText(settings.shop_name, W / 2, y + 24);
    y += 40;
    g.font = "16px Arial";
    [settings.address, "Phone: " + settings.shop_phone, "Instagram: @" + settings.instagram_id].forEach((t) => {
      g.fillText(t, W / 2, y + 16);
      y += 24;
    });
    y += 12;
    rule(y); y += 14;

    g.textAlign = "left";
    g.font = "16px Arial";
    g.fillText("Bill: " + s.bill_number, pad, y + 16);
    g.textAlign = "right";
    g.fillText(dayOf(s.sold_at), W - pad, y + 16);
    g.textAlign = "left";
    y += 26;
    g.fillText("Customer: " + (c?.name || "Walk-in"), pad, y + 16);
    y += 30;
    rule(y); y += 14;

    g.font = "bold 16px Arial";
    g.fillText("Item", pad, y + 16);
    g.textAlign = "right";
    g.fillText("Qty × Price", W - pad - 130, y + 16);
    g.fillText("Amount", W - pad, y + 16);
    g.textAlign = "left";
    y += 28;
    g.font = "16px Arial";
    for (const i of its) {
      const label = i.product_name_snapshot + (i.variant_label_snapshot ? " (" + i.variant_label_snapshot + ")" : "");
      g.fillText(label, pad, y + 16);
      g.textAlign = "right";
      g.fillText(i.quantity + " × " + money(i.unit_price), W - pad - 130, y + 16);
      g.fillText(money(i.line_total != null ? i.line_total : Number(i.unit_price) * Number(i.quantity)), W - pad, y + 16);
      g.textAlign = "left";
      y += 34;
    }
    y += 8;
    rule(y); y += 14;

    const amountRow = (label, value, bold) => {
      g.font = (bold ? "bold " : "") + "18px Arial";
      g.textAlign = "left";
      g.fillText(label, pad, y + 18);
      g.textAlign = "right";
      g.fillText(value, W - pad, y + 18);
      y += 30;
    };
    amountRow("Subtotal", money(s.subtotal));
    amountRow("Discount", money(s.discount));
    amountRow("Total", money(s.total), true);

    g.font = "16px Arial";
    g.textAlign = "center";
    g.fillText("Payment: " + (s.payment_status || "-"), W / 2, y + 16);
    y += 40;
    g.fillText(settings.bill_footer, W / 2, y + 16);
    return canvas;
  }

  async function billBlob(s) {
    const canvas = await billCanvas(s);
    return new Promise((res) => canvas.toBlob(res, "image/png"));
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function saveBillImage(s) {
    const blob = await billBlob(s);
    downloadBlob(blob, s.bill_number + ".png");
  }

  // Phone numbers become WhatsApp format: 10 digits get the India code 91.
  function waNumber(p) {
    let d = String(p || "").replace(/\D/g, "");
    if (d.length === 10) d = "91" + d;
    return d;
  }

  async function sendBill(s) {
    const c = customers.find((x) => x.id === s.customer_id);
    const phone = c?.phone || prompt("Customer WhatsApp number (10 digits)");
    if (!phone) return;
    const blob = await billBlob(s);
    const file = new File([blob], s.bill_number + ".png", { type: "image/png" });
    const caption = receiptText(s);

    // Phone: opens the share sheet with the image attached. Choose WhatsApp, then the customer.
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: s.bill_number, text: caption });
      } catch (e) {
        if (e.name !== "AbortError") throw e;
      }
      return;
    }

    // Computer: save the image and open WhatsApp with the bill text, then attach the image.
    downloadBlob(blob, file.name);
    window.open("https://wa.me/" + waNumber(phone) + "?text=" + encodeURIComponent(caption), "_blank");
    setMsg("Image downloaded. Attach it in the WhatsApp chat that just opened.");
  }

  function printBill(s) {
    const w = window.open("", "_blank");
    if (!w) return;
    const safeItems = items.filter((i) => i.sale_id === s.id).map((i) => `<p>${escapeHtml(i.product_name_snapshot)} × ${escapeHtml(i.quantity)} — ${escapeHtml(money(i.line_total ?? Number(i.unit_price) * Number(i.quantity)))}</p>`).join("");
    w.document.write(`<html><body style="font:14px Arial;padding:20px;text-align:center"><img src="${escapeHtml(logo)}" style="width:190px"><h2>${escapeHtml(settings.shop_name)}</h2><p>${escapeHtml(settings.address)}<br>Phone: ${escapeHtml(settings.shop_phone)}<br>@${escapeHtml(settings.instagram_id)}</p><hr><p>Bill ${escapeHtml(s.bill_number)}<br>${escapeHtml(s.sold_at)}</p>${safeItems}<h2>${escapeHtml(money(s.total))}</h2><p>${escapeHtml(settings.bill_footer)}</p><script>onload=()=>print()</script></body></html>`);
    w.document.close();
  }

  const nav = ["Dashboard", "Products", "Billing", "Inventory", "Customers", "Customer History", "Sales", "Expenses", "Staff & Attendance", "Profit & Loss", "Shop Settings"];

  if (!session) {
    return (
      <div className="login">
        <form onSubmit={login}>
          <img src={logo} />
          <h1>Private owner portal</h1>
          <label>Owner email</label>
          <input value={email} onChange={(e) => setEmail(e.target.value)} />
          <button>Send secure sign-in link</button>
          {msg}
        </form>
      </div>
    );
  }

  return (
    <div className="app">
      <aside>
        <img src={logo} />
        <b>THE BOYS FASHION HUB</b>
        <nav>
          {nav.map((n) => (
            <button key={n} className={page === n ? "active" : ""} onClick={() => setPage(n)}>{n}</button>
          ))}
        </nav>
        <button onClick={() => db.auth.signOut()}>Sign out</button>
      </aside>
      <main>
        <header>
          <h1>{page}</h1>
          <button className="light" onClick={load}>Refresh</button>
        </header>
        {msg && <p className="notice">{msg}</p>}
        {busy && <p>Saving…</p>}

        {page === "Dashboard" && (
          <>
            <div className="stats">
              <Stat label="Today's paid sales" value={money(paidSales.filter((s) => dayOf(s.sold_at) === today()).reduce((a, s) => a + Number(s.total || 0), 0))} />
              <Stat label="Month revenue" value={money(paidSales.filter((s) => dayOf(s.sold_at).slice(0, 7) === monthNow()).reduce((a, s) => a + Number(s.total || 0), 0))} />
              <Stat label="Period profit" value={money(net)} />
              <Stat label="Active products" value={products.filter((p) => p.active).length} />
            </div>
            <section>
              <h2>Birthdays in the next 7 days</h2>
              {bday7.length === 0 && <p className="muted">None.</p>}
              {bday7.map((c) => <p key={c.id}>{birthdayText(c)}</p>)}
            </section>
            <section>
              <h2>Birthdays in the next 30 days</h2>
              {bday30.length === 0 && <p className="muted">None.</p>}
              {bday30.map((c) => <p key={c.id}>{birthdayText(c)}</p>)}
            </section>
            <section>
              <h2>Low stock (at or below {threshold})</h2>
              {variants.filter((v) => (stock[v.id] || 0) <= threshold).map((v) => (
                <p key={v.id}>{productById[v.product_id]?.name} · {v.size} {v.colour} · {stock[v.id] || 0}</p>
              ))}
            </section>
          </>
        )}

        {page === "Products" && (
          <>
            <section>
              <h2>{edit ? "Edit product" : "Add product"}</h2>
              <form onSubmit={saveProduct} className="form">
                {[["name", "Product name"], ["sku", "SKU"], ["brand", "Brand"], ["category", "Category"]].map(([k, l]) => (
                  <Field key={k} label={l}><input required={k === "name"} value={form[k] || ""} onChange={(e) => set(k, e.target.value)} /></Field>
                ))}
                <Field label="Status">
                  <select value={form.active || "true"} onChange={(e) => set("active", e.target.value)}>
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </Field>
                <div className="wide">
                  <h3>Variants: size, colour, cost, selling price</h3>
                  {draft.map((v, i) => (
                    <div className="variant" key={i}>
                      {["size", "colour", "purchase_cost", "selling_price"].map((k) => (
                        <input key={k} placeholder={k} value={v[k]} onChange={(e) => setDraft((a) => a.map((x, j) => (i === j ? { ...x, [k]: e.target.value } : x)))} />
                      ))}
                    </div>
                  ))}
                  <button type="button" className="light" onClick={() => setDraft((a) => [...a, { size: "", colour: "", purchase_cost: 0, selling_price: 0 }])}>Add variant</button>
                </div>
                <button>Save product</button>
              </form>
            </section>
            <section>
              <h2>Products</h2>
              <table>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}<small>{p.sku} · {p.brand}</small></td>
                      <td>{p.variants.map((v) => <div key={v.id}>{v.size} {v.colour} · {money(v.selling_price)}</div>)}</td>
                      <td>{p.active ? "Active" : "Inactive"}</td>
                      <td>
                        <button className="link" onClick={() => { setEdit(p); setForm({ name: p.name, sku: p.sku || "", brand: p.brand || "", category: categoryName[p.category_id] || "", active: String(p.active) }); setDraft(p.variants.map((v) => ({ id: v.id, size: v.size || "", colour: v.colour || "", purchase_cost: v.purchase_cost || 0, selling_price: v.selling_price || 0 }))); }}>Edit</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}

        {page === "Billing" && (
          <div className="columns">
            <section>
              <h2>Products</h2>
              {list.filter((p) => p.active).map((p) => (
                <article key={p.id}>
                  <b>{p.name}</b>
                  {p.variants.map((v) => (
                    <button key={v.id} className="light" disabled={(stock[v.id] || 0) <= 0} onClick={() => setCart((a) => a.some((x) => x.variant_id === v.id) ? a.map((x) => x.variant_id === v.id ? { ...x, qty: x.qty + 1 } : x) : [...a, { variant_id: v.id, name: p.name, label: v.size + " " + v.colour, price: +v.selling_price, qty: 1 }])}>
                      {v.size} {v.colour} · {money(v.selling_price)} · Stock {stock[v.id] || 0}
                    </button>
                  ))}
                </article>
              ))}
            </section>
            <section>
              <h2>Cart</h2>
              <Field label="Customer">
                <select value={customer} onChange={(e) => setCustomer(e.target.value)}>
                  <option value="">Walk-in</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              {cart.map((x) => (
                <p key={x.variant_id}>
                  {x.name} {x.label} {money(x.price)}{" "}
                  <input type="number" min="1" step="1" className="qty" value={x.qty} onChange={(e) => setCart((a) => a.map((y) => (y.variant_id === x.variant_id ? { ...y, qty: e.target.value === "" ? "" : Math.max(1, Math.floor(Number(e.target.value))) } : y)))} />
                  <button className="link" onClick={() => setCart((a) => a.filter((y) => y.variant_id !== x.variant_id))}>×</button>
                </p>
              ))}
              <Field label="Discount"><input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
              <Field label="Amount received"><input type="number" value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>
              <Field label="Method">
                <select value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option>cash</option><option>upi</option><option>card</option><option>other</option>
                </select>
              </Field>
              <h2>Total {money(total)}</h2>
              <button onClick={() => act(checkout)} disabled={!cart.length}>Save bill</button>
              {lastBill && (
                <div className="notice">
                  Bill {lastBill.bill_number} saved.{" "}
                  <button onClick={() => act(() => saveBillImage(lastBill))}>Save image</button>{" "}
                  <button onClick={() => sendBill(lastBill).catch((e) => setMsg(e.message))}>Send on WhatsApp</button>
                </div>
              )}
            </section>
          </div>
        )}

        {page === "Inventory" && (
          <>
            <section>
              <h2>Stock adjustment</h2>
              <form className="form" onSubmit={(e) => {
                e.preventDefault();
                act(async () => {
                  const r = await db.rpc("adjust_stock", { p_variant_id: form.variant_id, p_quantity_change: +form.qty, p_reason: form.reason, p_movement_type: "adjustment" });
                  if (r.error) throw r.error;
                  setForm({});
                  await load();
                });
              }}>
                <Field label="Variant">
                  <select value={form.variant_id || ""} onChange={(e) => set("variant_id", e.target.value)}>
                    <option value="">Choose…</option>
                    {variants.map((v) => <option key={v.id} value={v.id}>{productById[v.product_id]?.name} {v.size} {v.colour}</option>)}
                  </select>
                </Field>
                <Field label="Qty +in / -out"><input type="number" value={form.qty || 1} onChange={(e) => set("qty", e.target.value)} /></Field>
                <Field label="Reason"><input value={form.reason || ""} onChange={(e) => set("reason", e.target.value)} /></Field>
                <button>Save movement</button>
              </form>
            </section>
            <section>
              <h2>Stock balances (low stock at or below {threshold})</h2>
              {variants.map((v) => (
                <p key={v.id} className={(stock[v.id] || 0) <= threshold ? "low" : ""}>
                  {productById[v.product_id]?.name} {v.size} {v.colour} — {stock[v.id] || 0}
                </p>
              ))}
            </section>
            <section>
              <h2>Movement log</h2>
              {movesP.pager}
              {movesP.rows.map((m) => <p key={m.id}>{dayOf(m.created_at)} · {m.quantity_change} · {m.reason}</p>)}
            </section>
          </>
        )}

        {page === "Customers" && (
          <>
            <section>
              <h2>Add customer</h2>
              <form className="form" onSubmit={(e) => {
                e.preventDefault();
                act(async () => {
                  const r = await db.from("customers").insert({
                    owner_id: session.user.id,
                    name: form.name,
                    phone: form.phone,
                    birthday: form.birthday || null,
                    marketing_consent: !!form.marketing_consent,
                    notes: form.notes,
                  });
                  if (r.error) throw r.error;
                  setForm({});
                  await load();
                });
              }}>
                {["name", "phone", "birthday", "notes"].map((k) => (
                  <Field key={k} label={k}><input type={k === "birthday" ? "date" : "text"} value={form[k] || ""} onChange={(e) => set(k, e.target.value)} /></Field>
                ))}
                <label><input type="checkbox" checked={!!form.marketing_consent} onChange={(e) => set("marketing_consent", e.target.checked)} /> Marketing consent</label>
                <button>Save customer</button>
              </form>
            </section>
            <section>
              <h2>Customer list</h2>
              {customersP.pager}
              {customersP.rows.map((c) => (
                <p key={c.id}>
                  {c.name} · {c.phone} · {dayOf(c.birthday) || "no birthday"} · {sales.filter((s) => s.customer_id === c.id).length} bills
                </p>
              ))}
            </section>
          </>
        )}

        {page === "Customer History" && (
          <>
            <section>
              <h2>Choose customer</h2>
              <Field label="Customer">
                <select value={historyCustomer} onChange={(e) => setHistoryCustomer(e.target.value)}>
                  <option value="">Choose…</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
                </select>
              </Field>
            </section>
            {historyCustomer && (
              <>
                <div className="stats">
                  <Stat label="Bills" value={historySales.length} />
                  <Stat label="Total spent (paid)" value={money(historySpent)} />
                  <Stat label="Last bill" value={historySales[0] ? dayOf(historySales[0].sold_at) : "—"} />
                </div>
                <section>
                  <h2>Bills and products</h2>
                  {historySales.length === 0 && <p className="muted">No bills yet.</p>}
                  {historySales.map((s) => (
                    <article key={s.id}>
                      <b>{s.bill_number}</b> · {dayOf(s.sold_at)} · {s.payment_status}{s.cancelled_at ? " (cancelled)" : ""} · Total {money(s.total)}{" "}
                        <button className="link" onClick={() => act(() => saveBillImage(s))}>Image</button>
                        <button className="link" onClick={() => sendBill(s).catch((e) => setMsg(e.message))}>WhatsApp</button>
                      <table>
                        <tbody>
                          {items.filter((i) => i.sale_id === s.id).map((i) => (
                            <tr key={i.id}>
                              <td>{i.product_name_snapshot}<small>{i.variant_label_snapshot}</small></td>
                              <td>× {i.quantity}</td>
                              <td>{money(i.unit_price)}</td>
                              <td>{money(i.line_total ?? Number(i.unit_price) * Number(i.quantity))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </article>
                  ))}
                </section>
              </>
            )}
          </>
        )}

        {page === "Sales" && (
          <section>
            <h2>Saved bills</h2>
            {salesP.pager}
            <table>
              <tbody>
                {salesP.rows.map((s) => (
                  <tr key={s.id}>
                    <td>{s.bill_number}</td>
                    <td>{dayOf(s.sold_at)}</td>
                    <td>{customers.find((c) => c.id === s.customer_id)?.name || "Walk-in"}</td>
                    <td>{money(s.total)}</td>
                    <td>{s.payment_status}{s.cancelled_at ? " · cancelled" : ""}</td>
                    <td>
                      <button className="link" onClick={() => printBill(s)}>Print</button>
                      <button className="link" onClick={() => act(() => saveBillImage(s))}>Image</button>
                      <button className="link" onClick={() => sendBill(s).catch((e) => setMsg(e.message))}>WhatsApp</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {page === "Expenses" && (
          <>
            <section>
              <h2>Add expense</h2>
              <form className="form" onSubmit={(e) => {
                e.preventDefault();
                act(async () => {
                  const r = await db.from("expenses").insert({
                    owner_id: session.user.id,
                    category: form.category,
                    description: form.description,
                    amount: +form.amount,
                    spent_at: form.date || today(),
                  });
                  if (r.error) throw r.error;
                  setForm({});
                  await load();
                });
              }}>
                {["category", "description", "amount", "date"].map((k) => (
                  <Field key={k} label={k}><input type={k === "date" ? "date" : "text"} value={form[k] || ""} onChange={(e) => set(k, e.target.value)} /></Field>
                ))}
                <button>Save expense</button>
              </form>
            </section>
            <section>
              <h2>Expense list</h2>
              {expensesP.pager}
              {expensesP.rows.map((e) => <p key={e.id}>{dayOf(e.spent_at)} · {e.category} · {money(e.amount)}</p>)}
            </section>
          </>
        )}

        {page === "Staff & Attendance" && (
          <>
            <section>
              <h2>Add staff</h2>
              <form className="form" onSubmit={(e) => {
                e.preventDefault();
                act(async () => {
                  const r = await db.from("staff").insert({
                    owner_id: session.user.id,
                    full_name: form.full_name,
                    phone: form.phone,
                    role: form.role,
                    daily_wage: Number(form.daily_wage || 0),
                  });
                  if (r.error) throw r.error;
                  setForm({});
                  await load();
                });
              }}>
                {["full_name", "phone", "role"].map((k) => (
                  <Field key={k} label={k}><input value={form[k] || ""} onChange={(e) => set(k, e.target.value)} /></Field>
                ))}
                <Field label="daily wage (₹)"><input type="number" value={form.daily_wage || ""} onChange={(e) => set("daily_wage", e.target.value)} /></Field>
                <button>Add staff</button>
              </form>
            </section>
            <section>
              <h2>Mark attendance</h2>
              <Field label="Date"><input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} /></Field>
              {staff.length === 0 && <p className="muted">No staff yet.</p>}
              {staff.map((s) => {
                const rec = attendance.find((a) => a.staff_id === s.id && dayOf(a.attendance_date) === attDate);
                return (
                  <p key={s.id}>
                    <b>{s.full_name}</b>{" "}
                    {STATUSES.map((st) => (
                      <button key={st} className={"light tiny" + (rec?.status === st ? " active" : "")} onClick={() => act(() => markAttendance(s.id, st))}>{st}</button>
                    ))}
                  </p>
                );
              })}
            </section>
            <section>
              <h2>Monthly summary</h2>
              <Field label="Month"><input type="month" value={attMonth} onChange={(e) => setAttMonth(e.target.value)} /></Field>
              <table>
                <thead><tr><th>Staff</th><th>Present</th><th>Half day</th><th>Absent</th><th>Leave</th><th>Wages</th></tr></thead>
                <tbody>
                  {monthSummary.map((r) => (
                    <tr key={r.s.id}>
                      <td>{r.s.full_name}</td><td>{r.present}</td><td>{r.half}</td><td>{r.absent}</td><td>{r.leave}</td><td>{money(r.wage)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section>
              <h2>Attendance history for {attMonth}</h2>
              {historyP.pager}
              {historyP.rows.map((a) => <p key={a.id}>{dayOf(a.attendance_date)} · {staffName(a.staff_id)} · {a.status}</p>)}
            </section>
          </>
        )}

        {page === "Profit & Loss" && (
          <>
            <section className="form">
              <Field label="From"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
              <Field label="To"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            </section>
            <div className="stats">
              <Stat label="Paid bill revenue" value={money(rev)} />
              <Stat label="Cost of goods" value={money(cogs)} />
              <Stat label="Expenses" value={money(ex)} />
              <Stat label="Staff wages" value={money(wages)} />
              <Stat label="Net profit" value={money(net)} />
            </div>
            <section>
              <h2>By product</h2>
              <table>
                <thead><tr><th>Product</th><th>Units</th><th>Revenue</th><th>Cost</th><th>Gross profit</th></tr></thead>
                <tbody>
                  {byProduct.map(([name, g]) => (
                    <tr key={name}><td>{name}</td><td>{g.units}</td><td>{money(g.revenue)}</td><td>{money(g.cogs)}</td><td>{money(g.revenue - g.cogs)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section>
              <h2>By category</h2>
              <table>
                <thead><tr><th>Category</th><th>Units</th><th>Revenue</th><th>Cost</th><th>Gross profit</th></tr></thead>
                <tbody>
                  {byCategory.map(([name, g]) => (
                    <tr key={name}><td>{name}</td><td>{g.units}</td><td>{money(g.revenue)}</td><td>{money(g.cogs)}</td><td>{money(g.revenue - g.cogs)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section>
              <h2>Expenses by category</h2>
              {expByCategory.length === 0 && <p className="muted">No expenses in this period.</p>}
              {expByCategory.map(([name, amt]) => <p key={name}>{name} · {money(amt)}</p>)}
            </section>
          </>
        )}

        {page === "Shop Settings" && (
          <section>
            <h2>Receipt details (editable)</h2>
            <img className="logoPreview" src={logo} />
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                const r = await db.from("store_settings").upsert({
                  ...settings,
                  owner_id: session.user.id,
                  low_stock_threshold: Number(settings.low_stock_threshold) || 3,
                });
                if (r.error) throw r.error;
                await load();
              });
            }}>
              {Object.keys(defaults).map((k) => (
                <Field key={k} label={k.replace(/_/g, " ")}>
                  <input type={k === "low_stock_threshold" ? "number" : "text"} value={settings[k] ?? ""} onChange={(e) => setSettings((s) => ({ ...s, [k]: e.target.value }))} />
                </Field>
              ))}
              <button>Save settings</button>
            </form>
            <p className="muted">Replace src/assets/shop-logo.jpg to change the bill logo.</p>
          </section>
        )}

        <footer>{settings.shop_name} · Private owner portal</footer>
      </main>
    </div>
  );
}

function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function Stat({ label, value }) {
  return <section className="stat"><small>{label}</small><strong>{value}</strong></section>;
}

createRoot(document.getElementById("root")).render(<App />);
