export type Role = 'admin' | 'cashier'
export type Category = 'Coffee' | 'Non-Coffee' | 'Snack'
export type PayMethod = 'Cash' | 'QRIS' | 'Card'
export type AdjustType = 'RESTOCK' | 'WASTE' | 'OPNAME'

export interface User { name: string; role: Role }
export interface Product { id: string; name: string; cat: Category; price: number; cost: number; stock: number; min: number; sku: string }
export interface CartLine { id: string; name: string; price: number; qty: number; note: string; disc: number }
export interface Totals { sub: number; discount: number; tax: number; total: number }
export interface Order extends Totals {
    id: string; date: string; cashier: string; items: CartLine[]; cartDisc: number
    method: PayMethod; paid: number; change: number; status: 'COMPLETED' | 'VOIDED'
}
export interface HeldOrder { id: number; cart: CartLine[]; cartDisc: number }
export interface Shift { start: string; float: number; cashier: string }
export interface ClosedShift extends Shift { end: string; expected: number; counted: number; diff: number }
export interface StockLog { date: string; product: string; type: AdjustType; delta: number; note: string; by: string }