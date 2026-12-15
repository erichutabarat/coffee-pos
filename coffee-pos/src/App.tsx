import { useState, useEffect, useRef } from 'react'
import type { FormEvent, ChangeEvent } from 'react'
import { BrowserRouter, Routes, Route, NavLink, Navigate, Outlet, Link } from 'react-router-dom'
import { useStore, totals, rp, CATS } from './store'
import type { AdjustType, Category, Order, PayMethod, Product, Role } from './types'

const fmt = (d: string) => new Date(d).toLocaleString('id-ID')

/* ---------- Auth + layout ---------- */
const Guard = ({ roles }: { roles?: Role[] }) => {
  const user = useStore((s) => s.user)
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />
  return <><Nav /><Outlet /></>
}

function Nav() {
  const { user, logout, shift } = useStore()
  if (!user) return null
  return (
    <nav>
      <NavLink to="/" end>Register</NavLink>
      <NavLink to="/orders">Orders</NavLink>
      <NavLink to="/shift">Shift</NavLink>
      {user.role === 'admin' && <>
        <NavLink to="/admin/dashboard">Dashboard</NavLink>
        <NavLink to="/admin/products">Products</NavLink>
        <NavLink to="/admin/stock">Stock</NavLink>
      </>}
      <span className="sp" />
      <span>{user.name} · {shift ? 'Shift open' : 'No shift'}</span>
      <button className="ghost" style={{ color: 'inherit' }} onClick={logout}>Sign out</button>
    </nav>
  )
}

function Login() {
  const { login, user } = useStore()
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState('')
  if (user) return <Navigate to="/" replace />
  return (
    <form className="login" onSubmit={(e: FormEvent) => { e.preventDefault(); login(u, p) || setErr('Wrong username or PIN.') }}>
      <h1>Coffee POS</h1>
      <input placeholder="Username (admin / kasir)" value={u} onChange={(e) => setU(e.target.value)} autoFocus />
      <input type="password" placeholder="PIN (1234 / 0000)" value={p} onChange={(e) => setP(e.target.value)} />
      {err && <span className="err">{err}</span>}
      <button>Sign in</button>
    </form>
  )
}

/* ---------- Receipt (80mm print layout) ---------- */
const Receipt = ({ o, onClose }: { o: Order; onClose: () => void }) => (
  <div className="modal"><div className="sheet">
    <div className="receipt">
      <div style={{ textAlign: 'center' }}><b>COFFEE &amp; SNACK</b><br />{o.id}<br />{fmt(o.date)}<br />Cashier: {o.cashier}</div>
      <hr />
      {o.items.map((i) => (
        <div key={i.id}>
          <div className="row"><span>{i.qty}x {i.name}</span><span>{rp(i.price * i.qty * (1 - i.disc / 100))}</span></div>
          {i.note && <div>  * {i.note}</div>}
        </div>
      ))}
      <hr />
      <div className="row"><span>Subtotal</span><span>{rp(o.sub)}</span></div>
      {o.discount > 0 && <div className="row"><span>Discount</span><span>-{rp(o.discount)}</span></div>}
      <div className="row"><span>PPN 11%</span><span>{rp(o.tax)}</span></div>
      <div className="row"><b>TOTAL</b><b>{rp(o.total)}</b></div>
      <div className="row"><span>{o.method}</span><span>{rp(o.paid)}</span></div>
      <div className="row"><span>Change</span><span>{rp(o.change)}</span></div>
      <p style={{ textAlign: 'center' }}>{o.status === 'VOIDED' ? '*** VOIDED ***' : 'Thank you!'}</p>
    </div>
    <div className="row"><button onClick={() => window.print()}>Print</button><button className="ghost" onClick={onClose}>Close</button></div>
  </div></div>
)

/* ---------- Register ---------- */
function Pay({ total, onDone, onClose }: { total: number; onDone: (o: Order) => void; onClose: () => void }) {
  const checkout = useStore((s) => s.checkout)
  const [m, setM] = useState<PayMethod>('Cash'), [paid, setPaid] = useState<number | string>(total)
  const amt = m === 'Cash' ? +paid : total
  return (
    <div className="modal"><div className="sheet">
      <h2>Pay {rp(total)}</h2>
      <div className="tabs">{(['Cash', 'QRIS', 'Card'] as PayMethod[]).map((x) => <button key={x} className={m === x ? 'on' : ''} onClick={() => setM(x)}>{x}</button>)}</div>
      {m === 'Cash' ? <>
        <input type="number" value={paid} onChange={(e) => setPaid(e.target.value)} />
        <div className="tabs">{[total, 50000, 100000].map((v) => <button key={v} onClick={() => setPaid(v)}>{rp(v)}</button>)}</div>
        <p>Change: <b>{rp(Math.max(0, amt - total))}</b></p>
      </> : <p>Confirm once the customer's {m} payment has gone through.</p>}
      <div className="row"><button className="ghost" onClick={onClose}>Back</button>
        <button disabled={amt < total} onClick={() => onDone(checkout(m, amt))}>Complete payment</button></div>
    </div></div>
  )
}

function Register() {
  const S = useStore()
  const { products, cart, cartDisc, held, shift } = S
  const [cat, setCat] = useState('All'), [q, setQ] = useState(''), [dq, setDq] = useState('')
  const [pay, setPay] = useState(false), [done, setDone] = useState<Order | null>(null)
  const buf = useRef(''), last = useRef(0)

  useEffect(() => { const t = setTimeout(() => setDq(q), 200); return () => clearTimeout(t) }, [q])

  // Barcode scanner: fast keystrokes ending in Enter, matched against SKU
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (['INPUT', 'SELECT'].includes((e.target as HTMLElement).tagName)) return
      const t = Date.now(); if (t - last.current > 60) buf.current = ''; last.current = t
      if (e.key === 'Enter') {
        const p = useStore.getState().products.find((x) => x.sku === buf.current)
        if (p) useStore.getState().add(p)
        buf.current = ''
      } else if (e.key.length === 1) buf.current += e.key
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const list = products.filter((p) => (cat === 'All' || p.cat === cat) && (p.name + p.sku).toLowerCase().includes(dq.toLowerCase()))
  const t = totals(cart, cartDisc)

  return (
    <div className="pos">
      <section className="menu">
        <input placeholder="Search by name or SKU" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="tabs">{['All', ...CATS].map((c) => <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}</div>
        <div className="grid">
          {list.map((p) => (
            <button key={p.id} className="tile" disabled={p.stock <= 0} onClick={() => S.add(p)}>
              <b>{p.name}</b><span>{rp(p.price)}</span>
              {p.stock <= 0 ? <span className="badge out">Out of stock</span> : p.stock <= p.min && <span className="badge">Only {p.stock} left</span>}
            </button>
          ))}
        </div>
      </section>

      <aside className="cart">
        <div className="row"><h2 style={{ margin: 0 }}>Current order</h2><button className="ghost" onClick={S.clear} disabled={!cart.length}>Clear</button></div>
        {held.length > 0 && <div className="tabs" style={{ margin: 0 }}>{held.map((h, i) => (
          <button key={h.id} className="ghost" disabled={cart.length > 0} title={cart.length ? 'Hold or clear the current order first' : ''} onClick={() => S.resume(h.id)}>Resume #{i + 1} ({h.cart.length})</button>))}</div>}
        <div className="lines">
          {!cart.length && <p>Tap a product to start an order.</p>}
          {cart.map((i) => (
            <div className="line" key={i.id}>
              <div className="row"><b>{i.name}</b><span>{rp(i.price * i.qty * (1 - i.disc / 100))}</span></div>
              <div className="row">
                <span><button className="ghost" onClick={() => S.patch(i.id, { qty: i.qty - 1 })}>−</button> {i.qty} <button className="ghost" onClick={() => S.patch(i.id, { qty: Math.min(i.qty + 1, products.find((p) => p.id === i.id)?.stock ?? i.qty) })}>+</button></span>
                <input style={{ width: 80 }} type="number" min="0" max="100" value={i.disc} onChange={(e) => S.patch(i.id, { disc: Math.min(100, +e.target.value || 0) })} aria-label="Item discount percent" title="Item discount %" />
              </div>
              <input placeholder="Note (less sugar, no ice…)" value={i.note} onChange={(e) => S.patch(i.id, { note: e.target.value })} />
            </div>
          ))}
        </div>
        <div className="row"><span>Order discount %</span><input style={{ width: 80 }} type="number" value={cartDisc} onChange={(e) => S.setCartDisc(e.target.value)} /></div>
        <div className="row"><span>Subtotal</span><span>{rp(t.sub)}</span></div>
        {t.discount > 0 && <div className="row"><span>Discount</span><span>−{rp(t.discount)}</span></div>}
        <div className="row"><span>PPN 11%</span><span>{rp(t.tax)}</span></div>
        <div className="row grand"><span>Total</span><span>{rp(t.total)}</span></div>
        <div className="row"><button className="ghost" onClick={S.hold} disabled={!cart.length}>Hold</button>
          <button style={{ flex: 1 }} disabled={!cart.length || !shift} onClick={() => setPay(true)}>Pay</button></div>
        {!shift && <span className="err">Open a shift to take payments. <Link to="/shift">Open shift</Link></span>}
      </aside>

      {pay && <Pay total={t.total} onClose={() => setPay(false)} onDone={(o) => { setPay(false); setDone(o) }} />}
      {done && <Receipt o={done} onClose={() => setDone(null)} />}
    </div>
  )
}

/* ---------- Orders ---------- */
function Orders() {
  const { orders, user, voidOrder } = useStore()
  const [q, setQ] = useState(''), [day, setDay] = useState(''), [view, setView] = useState<Order | null>(null)
  const rows = orders.filter((o) => (user?.role === 'admin' || o.cashier === user?.name)
    && (o.id + o.cashier + o.method).toLowerCase().includes(q.toLowerCase()) && (!day || o.date.startsWith(day)))
  return (
    <div className="page">
      <h1>Orders</h1>
      <div className="row" style={{ marginBottom: '.8rem' }}>
        <input placeholder="Search invoice, cashier, payment" value={q} onChange={(e) => setQ(e.target.value)} />
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: 180 }} />
      </div>
      <table>
        <thead><tr><th>Invoice</th><th>Date</th><th>Cashier</th><th>Payment</th><th>Total</th><th>Status</th><th /></tr></thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.id}><td>{o.id}</td><td>{fmt(o.date)}</td><td>{o.cashier}</td><td>{o.method}</td><td>{rp(o.total)}</td><td>{o.status}</td>
              <td><button className="ghost" onClick={() => setView(o)}>Receipt</button>{' '}
                {user?.role === 'admin' && o.status === 'COMPLETED' && <button className="danger" onClick={() => confirm(`Void ${o.id}? Stock will be restored.`) && voidOrder(o.id)}>Void</button>}</td></tr>
          ))}
          {!rows.length && <tr><td colSpan={7}>No orders match. Completed sales will show up here.</td></tr>}
        </tbody>
      </table>
      {view && <Receipt o={view} onClose={() => setView(null)} />}
    </div>
  )
}

/* ---------- Shift ---------- */
function Shift() {
  const { shift, shifts, openShift, closeShift } = useStore()
  const [v, setV] = useState('')
  return (
    <div className="page">
      <h1>Cash drawer</h1>
      {!shift ? (
        <div className="sheet"><label>Starting cash float</label><input type="number" value={v} onChange={(e) => setV(e.target.value)} />
          <button disabled={v === ''} onClick={() => { openShift(v); setV('') }}>Open shift</button></div>
      ) : (
        <div className="sheet"><p>Open since {fmt(shift.start)} · float {rp(shift.float)}</p>
          <label>Counted cash in drawer</label><input type="number" value={v} onChange={(e) => setV(e.target.value)} />
          <button className="danger" disabled={v === ''} onClick={() => { closeShift(+v); setV('') }}>Close shift</button></div>
      )}
      <h2>Past shifts</h2>
      <table>
        <thead><tr><th>Cashier</th><th>Closed</th><th>Expected</th><th>Counted</th><th>Difference</th></tr></thead>
        <tbody>{shifts.map((s) => <tr key={s.end}><td>{s.cashier}</td><td>{fmt(s.end)}</td><td>{rp(s.expected)}</td><td>{rp(s.counted)}</td><td className={s.diff ? 'err' : ''}>{rp(s.diff)}</td></tr>)}
          {!shifts.length && <tr><td colSpan={5}>No closed shifts yet.</td></tr>}</tbody>
      </table>
    </div>
  )
}

/* ---------- Admin: products ---------- */
type Draft = { [K in keyof Product]: Product[K] | string }
const blank: Draft = { id: '', name: '', cat: 'Coffee', price: 0, cost: 0, stock: 0, min: 10, sku: '' }
function Products() {
  const { products, saveProduct, removeProduct } = useStore()
  const [f, setF] = useState<Draft | null>(null)
  const set = (k: keyof Product) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(f && { ...f, [k]: e.target.value })
  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!f) return
    saveProduct({ ...f, id: String(f.id || f.sku), cat: f.cat as Category, price: +f.price, cost: +f.cost, stock: +f.stock, min: +f.min })
    setF(null)
  }
  return (
    <div className="page">
      <div className="row"><h1>Products</h1><button onClick={() => setF(blank)}>Add product</button></div>
      <table>
        <thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>Price</th><th>Cost</th><th>Margin</th><th>Stock</th><th /></tr></thead>
        <tbody>{products.map((p) => (
          <tr key={p.id}><td>{p.sku}</td><td>{p.name}</td><td>{p.cat}</td><td>{rp(p.price)}</td><td>{rp(p.cost)}</td>
            <td>{Math.round((1 - p.cost / p.price) * 100)}%</td><td className={p.stock <= p.min ? 'err' : ''}>{p.stock}</td>
            <td><button className="ghost" onClick={() => setF(p)}>Edit</button>{' '}<button className="danger" onClick={() => confirm(`Delete ${p.name}?`) && removeProduct(p.id)}>Delete</button></td></tr>))}</tbody>
      </table>
      {f && <div className="modal"><form className="sheet" onSubmit={save}>
        <h2>{f.id ? 'Edit product' : 'New product'}</h2>
        <input required placeholder="Name" value={f.name} onChange={set('name')} />
        <input required placeholder="SKU / barcode" value={f.sku} onChange={set('sku')} disabled={!!f.id} />
        <select value={f.cat} onChange={set('cat')}>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
        <input type="number" min="0" placeholder="Price" value={f.price} onChange={set('price')} />
        <input type="number" min="0" placeholder="Cost price" value={f.cost} onChange={set('cost')} />
        <input type="number" min="0" placeholder="Stock" value={f.stock} onChange={set('stock')} />
        <input type="number" min="0" placeholder="Low-stock threshold" value={f.min} onChange={set('min')} />
        <div className="row"><button type="button" className="ghost" onClick={() => setF(null)}>Cancel</button><button>Save product</button></div>
      </form></div>}
    </div>
  )
}

/* ---------- Admin: stock adjustments ---------- */
function Stock() {
  const { products, logs, adjust } = useStore()
  const [id, setId] = useState(''), [type, setType] = useState<AdjustType>('RESTOCK'), [qty, setQty] = useState(''), [note, setNote] = useState('')
  const [low, setLow] = useState(false)
  const submit = (e: FormEvent) => { e.preventDefault(); adjust(id, type, +qty, note); setQty(''); setNote('') }
  return (
    <div className="page">
      <h1>Stock</h1>
      <form className="row" onSubmit={submit} style={{ marginBottom: '1rem', alignItems: 'stretch' }}>
        <select required value={id} onChange={(e) => setId(e.target.value)}><option value="">Product…</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.stock})</option>)}</select>
        <select value={type} onChange={(e) => setType(e.target.value as AdjustType)}>
          <option value="RESTOCK">Restock from supplier</option><option value="WASTE">Damaged / expired</option><option value="OPNAME">Stock count (set to)</option></select>
        <input required type="number" min="0" placeholder="Qty" value={qty} onChange={(e) => setQty(e.target.value)} style={{ width: 100 }} />
        <input placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        <button>Record</button>
      </form>
      <label><input type="checkbox" style={{ width: 'auto' }} checked={low} onChange={(e) => setLow(e.target.checked)} /> Show low stock only</label>
      <table>
        <thead><tr><th>Product</th><th>Stock</th><th>Minimum</th></tr></thead>
        <tbody>{products.filter((p) => !low || p.stock <= p.min).map((p) => <tr key={p.id}><td>{p.name}</td><td className={p.stock <= p.min ? 'err' : ''}>{p.stock}</td><td>{p.min}</td></tr>)}</tbody>
      </table>
      <h2>Adjustment log</h2>
      <table>
        <thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Change</th><th>Note</th><th>By</th></tr></thead>
        <tbody>{logs.map((l, i) => <tr key={i}><td>{fmt(l.date)}</td><td>{l.product}</td><td>{l.type}</td><td>{l.delta > 0 ? '+' : ''}{l.delta}</td><td>{l.note}</td><td>{l.by}</td></tr>)}
          {!logs.length && <tr><td colSpan={6}>No adjustments yet.</td></tr>}</tbody>
      </table>
    </div>
  )
}

/* ---------- Admin: dashboard ---------- */
function Dashboard() {
  const orders = useStore((s) => s.orders).filter((o) => o.status === 'COMPLETED')
  const today = new Date().toDateString()
  const td = orders.filter((o) => new Date(o.date).toDateString() === today)
  const rev = td.reduce((a, o) => a + o.total, 0)
  const top: Record<string, number> = {}; orders.forEach((o) => o.items.forEach((i: { name: string | number; qty: number }) => (top[i.name] = (top[i.name] || 0) + i.qty)))
  const days = [...Array(7)].map((_, k) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - k))
    return { l: d.toLocaleDateString('en', { weekday: 'short' }), v: orders.filter((o) => new Date(o.date).toDateString() === d.toDateString()).reduce((a, o) => a + o.total, 0) }
  })
  const max = Math.max(...days.map((d) => d.v), 1)
  return (
    <div className="page">
      <h1>Dashboard</h1>
      <div className="stats">
        <div className="stat">Revenue today<b>{rp(rev)}</b></div>
        <div className="stat">Orders today<b>{td.length}</b></div>
        <div className="stat">Average order<b>{rp(td.length ? rev / td.length : 0)}</b></div>
      </div>
      <h2>Last 7 days</h2>
      <div className="bars">{days.map((d) => <div key={d.l} title={rp(d.v)}><i style={{ height: `${(d.v / max) * 100}%` }} />{d.l}</div>)}</div>
      <h2>Top sellers</h2>
      <table><tbody>{Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, q]) => <tr key={n}><td>{n}</td><td>{q} sold</td></tr>)}
        {!orders.length && <tr><td>Sales will appear here after the first checkout.</td></tr>}</tbody></table>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Guard />}>
          <Route path="/" element={<Register />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/shift" element={<Shift />} />
        </Route>
        <Route element={<Guard roles={['admin']} />}>
          <Route path="/admin/dashboard" element={<Dashboard />} />
          <Route path="/admin/products" element={<Products />} />
          <Route path="/admin/stock" element={<Stock />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}