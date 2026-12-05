import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AdjustType, CartLine, Category, ClosedShift, HeldOrder, Order, PayMethod, Product, Shift, StockLog, Totals, User } from './types'

export const TAX = 0.11 // PPN 11%
export const CATS: Category[] = ['Coffee', 'Non-Coffee', 'Snack']
export const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID')
export const totals = (cart: CartLine[], cd = 0): Totals => {
    const sub = cart.reduce((a, i) => a + i.price * i.qty * (1 - i.disc / 100), 0)
    const discount = (sub * cd) / 100
    const tax = (sub - discount) * TAX
    return { sub, discount, tax, total: Math.round(sub - discount + tax) }
}

// Demo users. Replace login() with POST /api/auth/login and keep the JWT.
const USERS: (User & { username: string; pin: string })[] = [
    { username: 'admin', pin: '1234', name: 'Admin', role: 'admin' },
    { username: 'kasir', pin: '0000', name: 'Kasir 1', role: 'cashier' },
]
const P = (name: string, cat: Category, price: number, cost: number, stock: number, sku: string): Product => ({ id: sku, name, cat, price, cost, stock, min: 10, sku })
const seed: Product[] = [
    P('Espresso', 'Coffee', 18000, 5000, 60, 'CF001'), P('Americano', 'Coffee', 22000, 6000, 60, 'CF002'),
    P('Caffe Latte', 'Coffee', 28000, 9000, 50, 'CF003'), P('Cappuccino', 'Coffee', 28000, 9000, 50, 'CF004'),
    P('Kopi Susu Aren', 'Coffee', 25000, 8000, 50, 'CF005'), P('Matcha Latte', 'Non-Coffee', 30000, 11000, 30, 'NC001'),
    P('Chocolate', 'Non-Coffee', 27000, 9000, 30, 'NC002'), P('Croissant', 'Snack', 22000, 9000, 12, 'SN001'),
    P('French Fries', 'Snack', 20000, 7000, 25, 'SN002'), P('Banana Bread', 'Snack', 18000, 6000, 8, 'SN003'),
    P('Cheese Toast', 'Snack', 24000, 9000, 15, 'SN004'),
]
const now = () => new Date().toISOString()

interface State {
    user: User | null; products: Product[]; cart: CartLine[]; cartDisc: number; held: HeldOrder[]
    orders: Order[]; shift: Shift | null; shifts: ClosedShift[]; logs: StockLog[]
    login: (u: string, p: string) => boolean
    logout: () => void
    add: (p: Product) => void
    patch: (id: string, d: Partial<CartLine>) => void
    setCartDisc: (v: number | string) => void
    clear: () => void
    hold: () => void
    resume: (id: number) => void
    checkout: (method: PayMethod, paid: number) => Order
    voidOrder: (id: string) => void
    saveProduct: (p: Product) => void
    removeProduct: (id: string) => void
    adjust: (id: string, type: AdjustType, qty: number, note: string) => void
    openShift: (f: number | string) => void
    closeShift: (counted: number) => void
}

export const useStore = create<State>()(persist((set, get) => ({
    user: null, products: seed, cart: [], cartDisc: 0, held: [], orders: [], shift: null, shifts: [], logs: [],

    login: (u, p) => {
        const x = USERS.find((y) => y.username === u && y.pin === p)
        if (x) set({ user: { name: x.name, role: x.role } })
        return !!x
    },
    logout: () => set({ user: null }),

    add: (p) => set((s) => {
        if (p.stock <= 0) return s
        const i = s.cart.find((c) => c.id === p.id)
        if (i && i.qty >= p.stock) return s
        return {
            cart: i ? s.cart.map((c) => (c.id === p.id ? { ...c, qty: c.qty + 1 } : c))
                : [...s.cart, { id: p.id, name: p.name, price: p.price, qty: 1, note: '', disc: 0 }]
        }
    }),
    patch: (id, d) => set((s) => ({ cart: s.cart.map((c) => (c.id === id ? { ...c, ...d } : c)).filter((c) => c.qty > 0) })),
    setCartDisc: (v) => set({ cartDisc: Math.min(100, Math.max(0, +v || 0)) }),
    clear: () => set({ cart: [], cartDisc: 0 }),
    hold: () => set((s) => s.cart.length ? { held: [...s.held, { id: Date.now(), cart: s.cart, cartDisc: s.cartDisc }], cart: [], cartDisc: 0 } : s),
    resume: (id) => set((s) => {
        const h = s.held.find((x) => x.id === id)
        if (!h) return s
        return { held: s.held.filter((x) => x.id !== id), cart: h.cart, cartDisc: h.cartDisc }
    }),

    // Swap for POST /api/orders; the Go backend should decrement stock in one transaction.
    checkout: (method, paid) => {
        const s = get(), t = totals(s.cart, s.cartDisc)
        const order: Order = {
            id: 'INV-' + String(s.orders.length + 1).padStart(5, '0'), date: now(), cashier: s.user!.name,
            items: s.cart, cartDisc: s.cartDisc, ...t, method, paid, change: Math.max(0, paid - t.total), status: 'COMPLETED'
        }
        set({
            orders: [order, ...s.orders], cart: [], cartDisc: 0,
            products: s.products.map((p) => { const i = s.cart.find((c) => c.id === p.id); return i ? { ...p, stock: p.stock - i.qty } : p })
        })
        return order
    },
    // Swap for POST /api/orders/:id/void (restores stock atomically on the server).
    voidOrder: (id) => set((s) => {
        const o = s.orders.find((x) => x.id === id)
        if (!o || o.status !== 'COMPLETED') return s
        return {
            orders: s.orders.map((x) => (x.id === id ? { ...x, status: 'VOIDED' } : x)),
            products: s.products.map((p) => { const i = o.items.find((c) => c.id === p.id); return i ? { ...p, stock: p.stock + i.qty } : p })
        }
    }),

    saveProduct: (p) => set((s) => ({ products: s.products.some((x) => x.id === p.id) ? s.products.map((x) => (x.id === p.id ? p : x)) : [...s.products, p] })),
    removeProduct: (id) => set((s) => ({ products: s.products.filter((x) => x.id !== id) })),
    adjust: (id, type, qty, note) => set((s) => {
        const p = s.products.find((x) => x.id === id)
        if (!p) return s
        const delta = type === 'OPNAME' ? qty - p.stock : type === 'RESTOCK' ? qty : -qty
        return {
            products: s.products.map((x) => (x.id === id ? { ...x, stock: x.stock + delta } : x)),
            logs: [{ date: now(), product: p.name, type, delta, note, by: s.user!.name }, ...s.logs]
        }
    }),

    openShift: (f) => set((s) => ({ shift: { start: now(), float: +f, cashier: s.user!.name } })),
    closeShift: (counted) => set((s) => {
        const shift = s.shift
        if (!shift) return s
        const cash = s.orders.filter((o) => o.status === 'COMPLETED' && o.method === 'Cash' && o.date >= shift.start).reduce((a, o) => a + o.total, 0)
        const expected = shift.float + cash
        return { shifts: [{ ...shift, end: now(), expected, counted, diff: counted - expected }, ...s.shifts], shift: null }
    }),
}), { name: 'coffee-pos' }))