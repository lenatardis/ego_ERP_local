// Record shapes shared by the ERP and CRM demos – the data contract between the two apps (workspace CLAUDE.md,
// "Cross-app contract"). ONE FILE, KEPT IDENTICAL IN BOTH REPOS, like the rest of src/mocks/shared/.
//
// Shared collections (localStorage `ego-demo:shared:<name>`) start from the seed (./seed.ts, ./catalog/) and keep
// these shapes; each app's handlers expand them into the response shapes its pages read.

/** Local date-time without zone, as the original API sent it: 'YYYY-MM-DDTHH:mm:ss' (seed `toIso`). */
export type IsoDateTime = string;
/** Money as the original API sent it: a decimal string with two places, '1234.00'. */
export type Money = string;
/** A seeded PRNG: numbers in [0, 1), the same sequence on every load. */
export type Rng = () => number;

// ---- Orders, customers, bills: owned by the CRM, edited in both apps ----

export type OrderStatus = 'NEW' | 'OPENED' | 'IN_PRODUCTION' | 'SHIPMENT_READY' | 'DELIVERED';
/** `IN_PROG` – "В обробці": the only status in which the CRM lets bills and the cart be edited. `NONE` – a new order. */
export type PaymentStatus = 'NONE' | 'IN_PROG' | 'PAY_WAIT' | 'NOT_PAID' | 'PAID';
/** As the CRM's order-status page derives it from the bills: IBAN → REQ, ONLINE → ONLINE, TAX → POSTPAID. */
export type PaymentType = 'REQ' | 'ONLINE' | 'POSTPAID';
/** PERC – a percentage, VAL – an amount in UAH. */
export type DiscountType = 'NONE' | 'PERC' | 'VAL';

export interface OrderPayment {
    id: number;
    status: PaymentStatus;
    type: PaymentType | null;
    amount: Money | null;
    final_amount: Money | null;
    discount_type: DiscountType;
    discount_amount: number;
    post_paid_amount: Money | null;
    receipt_url: string | null;
}

export interface Order {
    id: number;
    created: IsoDateTime;
    modified: IsoDateTime;
    status: OrderStatus;
    is_general: boolean;
    /** The main order of a suborder; null for a main order. */
    general_order_id: number | null;
    is_immediate: boolean;
    is_favourite: boolean;
    comment: string | null;
    /** The customer's link: `orders/?order=<order_hash>`. */
    order_hash: string;
    /** null only while a new order made in the CRM has no manager yet (the form sends it at once). */
    manager_id: number | null;
    customer_id: number | null;
    source_id: number | null;
    payment: OrderPayment | null;
}

/** Seed customers have every field; one made in the CRM starts with nulls until the manager fills them in. */
export interface Customer {
    id: number;
    first_name: string | null;
    last_name: string | null;
    middle_name: string | null;
    /** +380XXXXXXXXX */
    phone: string | null;
    username: string | null;
    url: string | null;
}

export type BillType = 'IBAN' | 'ONLINE' | 'TAX';
export type BillMethod = 'PREPAYMENT' | 'FULL' | 'POSTPAID';
export type BillStatus = 'PAY_WAIT' | 'PAID' | 'NOT_PAID';
/** The accountant's decision on a customer's receipt ("CRM платежі" in the ERP, Статус in the CRM). */
export type ReceiptApproval = 'IN_PROC' | 'APPROVED' | 'DECLINED';

export interface ProviderPayment {
    type: 'monobank' | 'wayforpay';
    /** The provider's invoice id. */
    order_id: string;
    invoice_url: string;
}

export interface PaymentBill {
    id: number;
    order_id: number;
    /** null until the manager fills a bill made in the CRM. */
    type: BillType | null;
    method: BillMethod;
    status: BillStatus;
    /** The bill's amount (the original API's name, for every method). */
    prepayment_amount: Money | null;
    /** When the bill was issued; null for a bill made in the CRM until the manager fills it. */
    prepayment_datetime: IsoDateTime | null;
    paid_datetime: IsoDateTime | null;
    /** The bank statement line (`payment_id`) that paid it – the ERP's "Оплата замовлень" link. */
    payment_id: string | null;
    receipt_id: string | null;
    /** Fiscal receipt of an online payment. */
    receipt_url: string | null;
    /** The customer's transfer screenshot (a demo asset path, see resolveDemoAsset). */
    customer_receipt: string | null;
    customer_receipt_approved: ReceiptApproval | null;
    provider_payment: ProviderPayment | null;
    /** The CRM bill card's "Коментар" (the seed has none; the ERP never reads it). */
    comment?: string | null;
}

// ---- Production: owned by the ERP, read by the CRM ----

/** The ERP's manufacturing stages, in order. */
export type ProductionStage =
    | 'awaitingCutting' | 'onCut' | 'awaitingSewing' | 'onSewing'
    | 'awaitingPackaging' | 'onPackaging' | 'shipmentReady' | 'delivered';
export type ProductionStatus =
    | 'AWAITING_CUTTING' | 'ON_CUT' | 'AWAITING_SEWING' | 'ON_SEWING'
    | 'AWAITING_PACKAGING' | 'ON_PACKAGING' | 'SHIPMENT_READY' | 'DELIVERED';

/** A record of the shared `production` collection: which CRM cart line a manufacturing order makes, and how far it is. */
export interface ProductionRecord {
    id: number;
    order_id: number;
    order_product_id: number | null;
    status: ProductionStatus;
}

// ---- Cart lines (CRM-private, seeded here because the seed's money follows them) ----

export interface KitComponentLine {
    component_template_id: number;
    option: number[];
    comment: string | null;
    custom_size: string | null;
    mono_fabric_type: string | null;
    is_custom: boolean;
}

export interface KitLine {
    fabric_id: number;
    /** null for a kit put together from added components only. */
    kit_template_id: number | null;
    is_split: boolean;
    /** Template price + options, as the CRM calculator charges it. */
    price: number;
    comment: string | null;
    custom_size: string | null;
    /** Kit option template ids. */
    option: number[];
    additional_fabric_consumption_count: number;
    components: KitComponentLine[];
}

export interface WarehouseItemLine {
    product_id: number;
    /** The product variant (warehouse item type). */
    type_id: number;
    price: number;
    source_id: number | null;
}

/** One cart line: a kit or a warehouse item (the other is null). */
export type CartLine =
    | { warehouse_item: null; kit: KitLine }
    | { warehouse_item: WarehouseItemLine; kit: null };

export type OrderProduct = CartLine & {
    id: number;
    order_id: number;
    created: IsoDateTime;
};

// ---- Pricing: sources, pricelists, prices – owned by the ERP, read live by the CRM ----

/** What a price belongs to – the API's `owner` field. */
export type PriceOwner =
    | 'warehouse_item_type'
    | 'kit_template'
    | 'kit_option_template'
    | 'kit_component_template'
    | 'component_option_template';

export type PricelistStatus = 'ACTIVE' | 'DEPRECATED';

export interface Pricelist {
    id: number;
    title: string;
    description: string;
    status: PricelistStatus;
    /** The list every source falls back to ("Стандартний список"). */
    is_default: boolean;
    created: IsoDateTime;
    modified: IsoDateTime;
    deleted_at: IsoDateTime | null;
}

/** An order (lead) source; its orders are priced from its pricelist. */
export interface Source {
    id: number;
    name: string;
    prices_list_id: number;
    /** The original panel's figure, seed sources only (the ERP counts the real orders). */
    orders_count?: number;
    created: IsoDateTime;
    modified: IsoDateTime;
    deleted_at: IsoDateTime | null;
}

export interface Price {
    id: number;
    owner: PriceOwner;
    owner_id: number;
    prices_list_id: number;
    price: Money;
    manager_id: number | null;
}
