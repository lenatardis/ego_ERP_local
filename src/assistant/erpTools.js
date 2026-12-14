// Demo build: the AI assistant's lookups in the ERP (workspace POSSIBLE_MIGRATION_PLAN.md, "Assistant only").
// The assistant function (ego_assistant) declares these tools, each for the roles whose menu shows its pages;
// Gemini asks for them and the chat runs them here, in the visitor's browser, against the same mock API the pages
// use – so answers come from this visitor's demo data. The runner refuses a tool the role doesn't have.
//
// Rules (the model's output is untrusted): arguments are checked, everything is read only (GET requests), results
// are small, and text people typed (comments, payment purposes) is never part of a result. Each result has
// ready-made `lines` in the current language: the model copies them. A tool returns `{ result, links }`; links are
// this app's routes, built here, never from the model's text.

import { getAccessToken, getUserId } from '../api/authStorage';
import { t } from '../i18n';
// the demo catalog's Ukrainian → English names (the mock backend translates catalog names with it too)
import { CATALOG_EN, localizeCatalogText } from '../mocks/shared/catalog/en';

const API = '/admin_panel/api/v1';
const MAX_LINES = 15;

/** Which roles may run which tool – the same pages their menu shows (Navigation.jsx). */
export const ERP_TOOL_ROLES = {
    crm_bills: ['admin', 'accountant'],
    bank_payments: ['admin', 'accountant'],
    prices: ['admin', 'accountant'],
    vendors: ['admin', 'accountant', 'storekeeper'],
    arrivals: ['admin', 'storekeeper'],
    stock: ['admin', 'storekeeper', 'cutter', 'sewer', 'packer'],
    production: ['admin', 'cutter', 'sewer', 'packer'],
};

/** The assistant's role id of the logged-in user (the ERP's groups; no group = the administrator). */
export const erpRole = (groups) => {
    const g = Array.isArray(groups) ? groups : [];
    if (g.includes('Закрійник')) return 'cutter';
    if (g.includes('Швачка') || g.includes('Швея')) return 'sewer';
    if (g.includes('Пакувальник')) return 'packer';
    if (g.includes('Комірник')) return 'storekeeper';
    if (g.includes('Бухгалтер')) return 'accountant';
    if (g.includes('Менеджер')) return 'manager';
    return 'admin';
};

class Unavailable extends Error {}

/** GET from the mock API; null for 404. A non-JSON answer means MSW lost its worker (mswRecovery shows a notice). */
const api = async (path) => {
    const response = await fetch(`${API}${path}`, {
        headers: { Authorization: `Bearer ${getAccessToken()}`, Accept: 'application/json' },
    });
    if (!(response.headers.get('content-type') || '').includes('application/json')) throw new Unavailable();
    if (response.status === 404) return null;
    if (!response.ok) throw new Unavailable();
    return response.json();
};

const money = (value, currency = t('грн')) => {
    const n = Number(value);
    return `${Number.isFinite(n) ? Math.round(n * 100) / 100 : 0} ${currency}`;
};
const isoDate = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('.') : '');
const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[’'`"]/g, '').trim();
const text = (value, max = 80) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const person = (p) => [p?.first_name, p?.last_name].filter(Boolean).join(' ');

const capped = (lines, max = MAX_LINES) => (lines.length > max
    ? [...lines.slice(0, max), t('…і ще {{count}}', { count: lines.length - max })]
    : lines);

/** A loose stem, so plurals and cases match ("blankets" → blanke, "ковдри" → ковдр). */
const stem = (word) => (word.length > 6 ? word.slice(0, -2) : word.length > 4 ? word.slice(0, -1) : word);

let pairs = null; // one-word catalog names [uk, en], normalized, built once
/** A word as given and in the other language (the model may pass "сатин" while the API answers "Satin"). */
const variants = (word) => {
    const raw = String(word ?? '').trim();
    const capital = raw.charAt(0).toUpperCase() + raw.slice(1);
    pairs ??= Object.entries(CATALOG_EN).map(([uk, en]) => [norm(uk), norm(en)]).filter(([uk, en]) => !/\s/.test(uk + en));
    const w = norm(raw);
    const forms = w.length > 3 ? pairs.filter(([uk, en]) => uk.startsWith(stem(w)) || en.startsWith(stem(w))).flat() : [];
    return [...new Set([raw, localizeCatalogText(raw), localizeCatalogText(capital), ...forms].map(norm).filter(Boolean))];
};
/** Every word of the query, in either language, loosely, somewhere in the names. */
const matcher = (query) => {
    const words = text(query, 60).split(/\s+/).filter(Boolean);
    return (...names) => {
        const haystack = norm(names.join(' '));
        return words.every((word) => variants(word).some((w) => haystack.includes(stem(w))));
    };
};

// ---- labels, as the pages show them

const BILL_TYPE = () => ({ ONLINE: t('Онлайн'), IBAN: 'IBAN', TAX: t('Накладений платіж') });
const BILL_METHOD = () => ({ FULL: t('Повна оплата'), PREPAYMENT: t('Передплата'), POSTPAID: t('Післяплата') });
const BILL_STATUS = () => ({ PAY_WAIT: t('Очікує оплати'), PAID: t('Оплачено'), NOT_PAID: t('Не оплачено'), REFUND: t('Повернення') });
const RECEIPT = () => ({ IN_PROC: t('На розгляді'), APPROVED: t('Підтверджено'), DECLINED: t('Відхилено') });
const STAGE = () => ({
    NEW: t('Нове'), IN_PROGRESS: t('В роботі'), COMPLETED: t('Завершено'),
    AWAITING_CUTTING: t('Очікує крійки'), ON_CUT: t('На крійці'),
    AWAITING_SEWING: t('Очікує пошиття'), ON_SEWING: t('На пошитті'),
    AWAITING_PACKAGING: t('Очікує пакування'), ON_PACKAGING: t('На пакуванні'), IS_PACKED: t('Запаковано'),
    SHIPMENT_READY: t('Готово до відправки'), DELIVERED: t('Доставлено'),
});

// ---- crm_bills

const BILL_FILTERS = {
    awaiting: 'status=PAY_WAIT',
    paid: 'status=PAID',
    not_paid: 'status=NOT_PAID',
    receipt_review: 'receipt_approved=IN_PROC',
    receipt_declined: 'receipt_approved=DECLINED',
    not_linked: 'is_linked=false',
};

const billLine = (b) => {
    const receipt = RECEIPT()[b.customer_receipt_approved];
    return [
        t('Рахунок {{id}}', { id: b.id }),
        t('CRM замовлення №{{id}}', { id: b.order }),
        money(b.prepayment_amount),
        BILL_TYPE()[b.type] || t('тип не вказано'),
        BILL_METHOD()[b.method] || '',
        BILL_STATUS()[b.status] || b.status,
        receipt ? t('квитанція клієнта: {{state}}', { state: receipt }) : '',
        b.paid_datetime ? t('оплачено {{date}}', { date: isoDate(b.paid_datetime) }) : '',
    ].filter(Boolean).join(' · ');
};

const crmBills = async ({ filter, order, search } = {}) => {
    const params = ['page=1', 'page_size=10'];
    if (BILL_FILTERS[filter]) params.push(BILL_FILTERS[filter]);
    const orderId = Number(order);
    const q = Number.isInteger(orderId) && orderId > 0 ? String(orderId) : text(search, 60);
    if (q) params.push(`search=${encodeURIComponent(q)}`);
    const data = await api(`/accounting/payment_bill/?${params.join('&')}`);
    const bills = (data?.results ?? []).filter((b) => !orderId || b.order === orderId);
    if (!bills.length) return { result: { found: 0, lines: [t('Рахунків не знайдено')] }, links: [{ path: '/payment-for-crm', label: t('CRM платежі') }] };
    const count = orderId ? bills.length : data.count;
    const lines = bills.map(billLine);
    if (count > bills.length) lines.push(t('Знайдено {{count}}, показано {{shown}} найновіших', { count, shown: bills.length }));
    return {
        result: { found: count, lines },
        links: [
            { path: '/payment-for-crm', label: t('CRM платежі') },
            ...(bills.length === 1 ? [{ path: `/crm-payment-info/${bills[0].id}`, label: t('Рахунок {{id}}', { id: bills[0].id }) }] : []),
        ],
    };
};

// ---- bank_payments

const paymentLine = (p) => [
    t('Платіж {{id}}', { id: p.id }),
    String(p.datetime ?? '').includes('T') ? isoDate(p.datetime) : p.datetime,
    `${p.operation === 'EXPENSE' ? '−' : ''}${money(p.amount, p.currency === 'UAH' ? t('грн') : p.currency)}`,
    text(p.counterparty),
    p.is_linked ? t('прив’язаний до рахунку') : t('не прив’язаний'),
].filter(Boolean).join(' · ');

const bankPayments = async ({ linked, amount, payment } = {}) => {
    const id = Number(payment);
    if (Number.isInteger(id) && id > 0) {
        const one = await api(`/accounting/private/${id}/`);
        if (!one) return { result: { found: 0, lines: [t('Платіж {{id}} не знайдено', { id })] } };
        const lines = [paymentLine(one)];
        if (!one.is_linked) {
            const matches = await api(`/accounting/payment_bill/coincidence?privatbank_payment_id=${id}`);
            (matches?.results ?? []).slice(0, 5).forEach((m) => (m.payment_bills ?? []).forEach((b) => lines.push(
                t('Можливий рахунок {{bill}}: CRM замовлення №{{order}}, {{customer}}, {{amount}}, збіг {{score}}%', {
                    bill: b.id, order: m.order_id, customer: text(m.customer), amount: money(b.prepayment_amount), score: b.similarity,
                }),
            )));
            if (lines.length === 1) lines.push(t('Схожих рахунків не знайдено'));
        }
        return { result: { found: 1, lines: capped(lines) }, links: [{ path: `/privatPaymentInfo/${id}`, label: t('Платіж {{id}}', { id }) }] };
    }
    const params = ['page=1', 'page_size=10'];
    if (linked === true || linked === false) params.push(`is_linked=${linked}`);
    if (Number(amount) > 0) params.push(`amount=${Number(amount)}`);
    const data = await api(`/accounting/private?${params.join('&')}`);
    const list = (data?.results ?? []).slice(0, 10);
    if (!list.length) return { result: { found: 0, lines: [t('Платежів не знайдено')] } };
    const lines = list.map(paymentLine);
    if (data.count > list.length) lines.push(t('Знайдено {{count}}, показано {{shown}} найновіших', { count: data.count, shown: list.length }));
    return { result: { found: data.count, lines }, links: [{ path: '/payment-for-orders', label: t('Оплата замовлень') }] };
};

// ---- production

const productionLine = (o) => {
    const what = o.kit
        ? `${text(o.kit.name)} (${text(o.kit.type)})`
        : [text(o.warehouse_item?.name), o.warehouse_item?.size].filter(Boolean).join(' ');
    const workers = [
        o.cutter?.employee && t('закрійник {{name}}', { name: person(o.cutter.employee) }),
        o.sewer?.employee && t('швачка {{name}}', { name: person(o.sewer.employee) }),
        o.packer?.employee && t('пакувальник {{name}}', { name: person(o.packer.employee) }),
    ].filter(Boolean).join(', ');
    return [
        t('Виробниче замовлення {{id}}', { id: o.id }),
        o.order?.id ? t('CRM замовлення №{{id}}', { id: o.order.id }) : '',
        what,
        STAGE()[o.status] || o.status,
        workers,
        isoDate(o.created),
    ].filter(Boolean).join(' · ');
};

const STAGE_FILTERS = ['AWAITING_CUTTING', 'ON_CUT', 'AWAITING_SEWING', 'ON_SEWING', 'AWAITING_PACKAGING', 'ON_PACKAGING', 'SHIPMENT_READY', 'DELIVERED'];

const production = async ({ stage, order, mine } = {}) => {
    const params = ['page=1', 'page_size=50'];
    if (STAGE_FILTERS.includes(stage)) params.push(`status=${stage}`);
    if (mine === true && getUserId()) params.push(`user=${encodeURIComponent(getUserId())}`);
    const orderId = Number(order);
    if (Number.isInteger(orderId) && orderId > 0) params.push(`search=${orderId}`);
    const data = await api(`/employees/workdesk/manufacturing/?${params.join('&')}`);
    const list = (data?.results ?? []).filter((o) => !(orderId > 0) || o.order?.id === orderId);
    if (!list.length) return { result: { found: 0, lines: [t('Виробничих замовлень не знайдено')] }, links: [{ path: '/orders', label: t('Замовлення') }] };
    const lines = list.slice(0, 12).map(productionLine);
    // a count per stage, for "how many are waiting for …"
    const byStage = list.reduce((acc, o) => ({ ...acc, [o.status]: (acc[o.status] || 0) + 1 }), {});
    lines.push(t('Разом {{count}}: {{stages}}', {
        count: list.length,
        stages: Object.entries(byStage).map(([s, n]) => `${STAGE()[s] || s} – ${n}`).join(', '),
    }));
    return { result: { found: list.length, lines: capped(lines, 13) }, links: [{ path: '/orders', label: t('Замовлення') }] };
};

// ---- stock

const allPages = async (path, key, max = 6) => {
    const sep = path.includes('?') ? '&' : '?';
    const first = await api(`${path}${sep}page=1`);
    const pages = Math.min(Number(first?.total_pages) || 1, max);
    const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => api(`${path}${sep}page=${i + 2}`)));
    return [first, ...rest].flatMap((page) => page?.[key] ?? []);
};

const fabricLine = (f) => t('Тканина {{name}} ({{type}}): нових рулонів {{rolls}} ({{length}} м), відкритих залишок {{opened}} м', {
    name: text(f.name), type: text(f.type?.type), rolls: f.new_fabricrolls_remainder ?? 0,
    length: f.new_length_remainder ?? 0, opened: f.opened_length_remainder ?? 0,
});

const productLine = (p, withPlaces) => {
    const variants = (p.types ?? []).map((v) => {
        const size = v.size ? `${v.size.width}x${v.size.length}` : '';
        const places = withPlaces
            ? (v.units ?? []).filter((u) => u.current_quantity > 0).map((u) => `${text(u.cell?.rack?.warehouse?.name)} ${text(u.cell?.rack?.name)}-${u.cell?.number}: ${u.current_quantity}`).join(', ')
            : '';
        return `${[size, text(v.color?.name)].filter(Boolean).join(' ')} – ${v.quantity ?? 0} ${t('шт')}${places ? ` (${places})` : ''}`;
    });
    return `${text(p.name)} (${text(p.category?.name)}): ${variants.join('; ')}`;
};

const stock = async ({ query } = {}) => {
    const matches = matcher(query);
    const hasQuery = !!text(query);
    const [fabrics, products] = await Promise.all([
        allPages('/warehouses/fabrics/', 'fabrics'),
        allPages('/warehouses/warehouse-item-templates/', 'warehouse_item_templates'),
    ]);
    const foundFabrics = fabrics.filter((f) => matches(f.name, f.type?.type));
    const foundProducts = products.filter((p) => matches(p.name, p.category?.name));
    const lines = [
        ...foundProducts.map((p) => t('Товар: {{line}}', { line: productLine(p, hasQuery && foundProducts.length <= 3) })),
        ...(hasQuery
            ? foundFabrics.map(fabricLine)
            // no search: new rolls and metres per fabric type instead of every fabric
            : Object.entries(foundFabrics.reduce((acc, f) => {
                const key = f.type?.type;
                acc[key] = acc[key] || { rolls: 0, length: 0 };
                acc[key].rolls += Number(f.new_fabricrolls_remainder) || 0;
                acc[key].length += Number(f.new_length_remainder) || 0;
                return acc;
            }, {})).map(([type, s]) => t('Тканини {{type}}: нових рулонів {{rolls}}, {{length}} м', { type: text(type), rolls: s.rolls, length: s.length }))),
    ];
    if (!lines.length) return { result: { found: 0, lines: [t('Нічого не знайдено')] } };
    return {
        result: { lines: capped(lines, 25) },
        links: [
            ...(foundFabrics.length ? [{ path: '/storage', label: t('Тканини') }] : []),
            ...(foundProducts.length ? [{ path: '/storage-product', label: t('Готова продукція') }] : []),
        ],
    };
};

// ---- prices

const PRICE_KINDS = [
    { flag: '', label: () => t('Товар') },
    { flag: 'is_kit=true', label: () => t('Комплект') },
    { flag: 'is_kit_component=true', label: () => t('Компонент') },
    { flag: 'is_kit_option=true', label: () => t('Опція комплекту') },
    { flag: 'is_kit_component_option=true', label: () => t('Опція компонента') },
];

const prices = async ({ item, price_list: priceList } = {}) => {
    const lists = (await api('/warehouses/prices-lists/'))?.prices_lists ?? [];
    const listName = (id) => text(lists.find((l) => l.id === id)?.title) || `#${id}`;
    const listLine = (l) => t('Прайслист "{{title}}"{{tags}}: джерела – {{sources}}', {
        title: text(l.title),
        tags: [l.is_default ? t(', основний') : '', l.status !== 'ACTIVE' ? t(', неактивний') : ''].join(''),
        sources: (l.sources ?? []).map((s) => text(s.name)).join(', ') || '–',
    });

    if (!text(item)) {
        const wanted = text(priceList) ? lists.filter((l) => matcher(priceList)(l.title)) : lists;
        if (!wanted.length) return { result: { error: 'Unknown price list', price_lists: lists.map((l) => l.title).join(', ') } };
        return { result: { lines: capped(wanted.map(listLine)) }, links: [{ path: '/pricelist', label: t('Прайслісти') }] };
    }

    const matches = matcher(item);
    const rows = (await Promise.all(PRICE_KINDS.map(async (kind) => {
        const data = await api(`/warehouses/prices/items/?page_size=200${kind.flag ? `&${kind.flag}` : ''}`);
        return (data?.items ?? []).map((row) => ({ ...row, kind: kind.label() }));
    }))).flat().filter((row) => matches(row.name, row.type, row.size, row.fabric_type));
    const onlyList = text(priceList) ? lists.find((l) => matcher(priceList)(l.title)) : null;
    if (text(priceList) && !onlyList) return { result: { error: 'Unknown price list', price_lists: lists.map((l) => l.title).join(', ') } };
    // with a price list: only what has a price in it
    if (onlyList) rows.splice(0, rows.length, ...rows.filter((row) => (row.prices ?? []).some((p) => p.prices_list_id === onlyList.id)));
    if (!rows.length) return { result: { found: 0, lines: [t('Нічого не знайдено')] } };

    const lines = rows.slice(0, 12).map((row) => {
        const own = (row.prices ?? []).filter((p) => !onlyList || p.prices_list_id === onlyList.id);
        const sell = own.map((p) => `${listName(p.prices_list_id)} – ${money(p.price)}`).join('; ') || t('ціни немає');
        const cost = row.cost_price?.auto_calculation?.uah;
        return t('{{kind}} {{name}}{{details}}: {{prices}}{{cost}}', {
            kind: row.kind,
            name: text(row.name),
            details: [row.size, row.fabric_type].filter(Boolean).length ? ` (${[row.size, row.fabric_type].filter(Boolean).join(', ')})` : '',
            prices: sell,
            cost: Number(cost) > 0 ? t('; собівартість {{cost}}', { cost: money(cost) }) : '',
        });
    });
    if (rows.length > 12) lines.push(t('…і ще {{count}}', { count: rows.length - 12 }));
    // the model once read 5x7 / 7x7 as "density and number of pillowcases": say what they are
    if (lines.some((line) => /[57]\s*[x×]\s*7/.test(line))) lines.push(t('5x7 і 7x7 у назві комплекту – розмір наволочок у ньому (Наволочка 5x7 або 7x7).'));
    return { result: { found: rows.length, lines }, links: [{ path: '/newPrices', label: t('Ціни') }] };
};

// ---- vendors

const vendors = async ({ query, with_debt: withDebt } = {}) => {
    const list = await allPages('/vendor-invoices/vendors/?page_size=50', 'vendors', 3);
    const matches = matcher(query);
    const found = list
        .filter((v) => !text(query) || matches(v.full_name))
        .filter((v) => withDebt !== true || !v.dept?.dept_paid_off);
    if (!found.length) return { result: { found: 0, lines: [t('Постачальників не знайдено')] } };
    const lines = found.map((v) => (v.dept?.dept_paid_off
        ? t('{{name}}: боргу немає', { name: text(v.full_name) })
        : t('{{name}}: борг {{uah}} / {{usd}}', { name: text(v.full_name), uah: money(v.dept?.uah), usd: money(v.dept?.usd, '$') })));
    return {
        result: { found: found.length, lines: capped(lines, 20) },
        links: [{ path: '/vendorList', label: t('Баланс') }, { path: '/vendorManagement', label: t('Постачальники') }],
    };
};

// ---- arrivals

const arrivals = async ({ vendor } = {}) => {
    const data = await api('/warehouses/fabric-arrivals/?page=1&page_size=50');
    const matches = matcher(vendor);
    const list = (data?.fabric_arrivals ?? []).filter((a) => !text(vendor) || matches(a.vendor?.full_name));
    if (!list.length) return { result: { found: 0, lines: [t('Надходжень не знайдено')] } };
    const lines = list.slice(0, 10).map((a) => {
        const rolls = (a.fabric_rolls ?? []).reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);
        const units = (a.warehouse_item_units ?? []).flatMap((g) => g.units ?? []).reduce((sum, u) => sum + (Number(u.quantity) || 0), 0);
        return t('Надходження {{doc}} від {{date}}: {{vendor}}, {{uah}} ({{usd}}), рулонів {{rolls}}, одиниць товару {{units}}, прийняв {{receiver}}', {
            doc: text(a.document_num) || `#${a.id}`, date: a.arrival_date, vendor: text(a.vendor?.full_name),
            uah: money(a.uah_amount), usd: money(a.usd_amount, '$'), rolls, units, receiver: person(a.receiver) || '–',
        });
    });
    if (list.length > 10) lines.push(t('…і ще {{count}}', { count: list.length - 10 }));
    return { result: { found: list.length, lines }, links: [{ path: '/arrivalList', label: t('Надходження') }] };
};

// ---- the runner

const TOOLS = { crm_bills: crmBills, bank_payments: bankPayments, production, stock, prices, vendors, arrivals };

/** Runs a tool the assistant asked for, if the role has it: `{ result, links }`, never throws. */
export const runErpTool = async (name, args, role) => {
    const tool = TOOLS[name];
    if (!tool || !ERP_TOOL_ROLES[name]?.includes(role)) return { result: { error: 'This tool is not available for your role.' } };
    const safeArgs = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    try {
        return await tool(safeArgs);
    } catch (error) {
        return { result: { error: error instanceof Unavailable ? 'Data unavailable' : 'Lookup failed' } };
    }
};

/** Help passages link to ERP paths (the knowledge base's page keys are paths); only plain routes. */
export const erpHelpPath = (page) => (typeof page === 'string' && /^\/[a-zA-Z-]+$/.test(page) ? page : null);
