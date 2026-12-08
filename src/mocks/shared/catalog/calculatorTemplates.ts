// Seed data for the bedding templates section (Шаблони постільної білизни, /calculator/* endpoints)
// and the CRM fabric (product) types it uses. The original backend is unavailable; records are taken
// from screenshots of the original admin panel, shapes mirror what the Templates/* pages read.
// Served by src/mocks/handlers/calculatorTemplates.ts.
//
// Relations are stored by id (`type_id`, `part_ids`, `kit_size_id`, `fabric_type_id`, `component_ids`)
// and expanded when a response is built, so renames propagate across pages.
// Option parts are numbered per `type` ('component' | 'kit'), as in the original API.

import { toIso } from './vendors';
import { APP_BASE_URL } from '../../appBaseUrl';
import type { IsoDateTime } from '../types';

/** Which fabric sides a component type is sewn from. */
export type MonoFabricType = 'A' | 'B' | 'AB';
export type OptionPartType = 'component' | 'kit';

/** A CRM product (fabric) type: сатин, бязь, полікотон – what kit / component templates are made for. */
export interface ProductType {
    id: number;
    type: string;
    is_available: boolean;
}

export interface ComponentType {
    id: number;
    name: string;
    mono_fabric_type: MonoFabricType;
    image: string;
    created: IsoDateTime;
    deleted_at: IsoDateTime | null;
}

/** Numbered per `type`: component part 1 and kit part 1 are different records. */
export interface OptionPart {
    id: number;
    name: string;
    type: OptionPartType;
    created: IsoDateTime;
    deleted_at: IsoDateTime | null;
}

interface Timestamps {
    created: IsoDateTime;
    modified: IsoDateTime;
    deleted_at: IsoDateTime | null;
}

export interface ComponentOptionTemplate extends Timestamps {
    id: number;
    name: string;
    description: string;
    /** Component type id. */
    type_id: number;
    part_ids: number[];
}

export interface KitOptionTemplate extends Timestamps {
    id: number;
    name: string;
    description: string;
    image: string;
    part_ids: number[];
}

export interface ComponentTemplate extends Timestamps {
    id: number;
    name: string;
    short_name: string;
    size: string;
    /** Component type id. */
    type_id: number;
    /** Product type id. */
    fabric_type_id: number;
    fabric_a_count: number;
    fabric_b_count: number;
    image: string;
}

export interface KitSize extends Timestamps {
    id: number;
    name: string;
    short_name: string;
}

export interface KitTemplate extends Timestamps {
    id: number;
    name: string;
    short_name: string;
    /** Extra fabric in decimetres, as a string (the API's name). */
    additional_fabric_consumption_price: string;
    kit_size_id: number;
    /** Product type id. */
    fabric_type_id: number;
    /** One id per piece: Наволочка ×2 -> [1, 1, ...]. */
    component_ids: number[];
    image: string;
}

const at = (y: number, m: number, d: number, h = 10, min = 0) => toIso(new Date(y, m - 1, d, h, min, 0));

// ---- Photos (public/demo/media/) ----

const media = (path: string) => `${APP_BASE_URL}demo/media/${path}.jpg`;

const PILLOWCASE_IMAGE = media('component-types/pillowcase');
const SHEET_IMAGE = media('component-types/sheet');
const DUVET_IMAGE = media('component-types/duvet-cover');

const TYPE_IMAGES: Record<number, string> = { 1: PILLOWCASE_IMAGE, 2: SHEET_IMAGE, 3: DUVET_IMAGE };

// the 5x7 / 7x7 components have their own photos; the other sizes show their type's photo
const SIZED_COMPONENT_IMAGES: Record<number, Record<string, string>> = {
    1: { '5×7': media('components/pillowcase-5x7'), '7×7': media('components/pillowcase-7x7') },
    2: { '5×7': media('components/sheet'), '7×7': media('components/sheet') },
    3: { '5×7': media('components/duvet-cover'), '7×7': media('components/duvet-cover') },
};
const componentImage = (type_id: number, size: string) => SIZED_COMPONENT_IMAGES[type_id][size] ?? TYPE_IMAGES[type_id];

// satin kits show the satin photo of their pillowcase size; other fabrics have no photo
const kitImage = (name: string) => (!name.startsWith('Satin') ? ''
    : name.endsWith('5x7') ? media('kits/satin-5x7')
        : name.endsWith('7x7') ? media('kits/satin-7x7') : '');

// ---- CRM fabric types (GET /api/v1/products/type/), shared with the Ego CRM demo ----

export const DEMO_PRODUCT_TYPES: ProductType[] = [
    { id: 1, type: 'сатин', is_available: true },
    { id: 2, type: 'бязь', is_available: true },
    { id: 3, type: 'полікотон', is_available: true },
];

// ---- Типи компонентів. `mono_fabric_type`: A | B | AB ----

export const DEMO_COMPONENT_TYPES: ComponentType[] = [
    { id: 1, name: 'Наволочка', mono_fabric_type: 'A', image: PILLOWCASE_IMAGE, created: at(2025, 11, 3), deleted_at: null },
    { id: 2, name: 'Простирадло', mono_fabric_type: 'A', image: SHEET_IMAGE, created: at(2025, 11, 3, 10, 5), deleted_at: null },
    { id: 3, name: 'Підковдра', mono_fabric_type: 'AB', image: DUVET_IMAGE, created: at(2025, 11, 3, 10, 10), deleted_at: null },
];

// ---- Частини опцій ----

export const DEMO_OPTION_PARTS: OptionPart[] = [
    { id: 1, name: 'Собачка', type: 'component', created: at(2025, 12, 1), deleted_at: null },
    { id: 2, name: 'Накладка', type: 'component', created: at(2025, 12, 2), deleted_at: null },
    { id: 4, name: 'Застібачка', type: 'component', created: at(2026, 2, 10), deleted_at: null },
    { id: 1, name: 'Собачка', type: 'kit', created: at(2025, 12, 1, 11), deleted_at: null },
];

// ---- Опції компонентів. Shown newest-created first: 7, 1, 4, 3 ----

export const DEMO_COMPONENT_OPTION_TEMPLATES: ComponentOptionTemplate[] = [
    { id: 3, name: 'Одношарове з текстурою', description: 'Одношарова накладка для простирадла', type_id: 3, part_ids: [], created: at(2025, 12, 10) },
    { id: 4, name: 'Протектор', description: 'Додатковий Протектор для підковдри', type_id: 2, part_ids: [], created: at(2025, 12, 12) },
    { id: 1, name: 'Замок', description: 'Замок для наволочки', type_id: 1, part_ids: [1], created: at(2025, 12, 14) },
    { id: 7, name: 'Вушка', description: 'Вушка до наволочки', type_id: 1, part_ids: [4], created: at(2026, 2, 12) },
].map((o) => ({ ...o, modified: o.created, deleted_at: null }));

// ---- Опції комплектів (no screenshots of this page survived: illustrative records) ----

export const DEMO_KIT_OPTION_TEMPLATES: KitOptionTemplate[] = [
    { id: 1, name: 'Подарункове пакування', description: 'Комплект у подарунковій коробці зі стрічкою', image: '', part_ids: [], created: at(2026, 1, 12) },
    { id: 2, name: 'Сумка-чохол', description: 'Тканинна сумка для зберігання комплекту', image: '', part_ids: [1], created: at(2026, 1, 14) },
    { id: 3, name: 'Прокладка', description: '', image: '', part_ids: [], created: at(2026, 1, 16) },
    { id: 4, name: 'Чохол на матрац', description: 'Стьобаний чохол на матрац з тканини комплекту', image: media('kit-options/mattress-cover'), part_ids: [], created: at(2026, 1, 20) },
].map((o) => ({ ...o, modified: o.created, deleted_at: null }));

// ---- Компоненти. Shown newest-created first: 6, 5, 11, 12, 9, 7, 10, 8, 4, 3, 2, 1 ----

// [id, name, short_name, size, type_id]
const COMPONENT_SPECS: [id: number, name: string, short_name: string, size: string, type_id: number][] = [
    [1, 'Наволочка 5x7', 'Нав 5x7', '5×7', 1],
    [2, 'Підковдра 5x7', 'Ков 5x7', '5×7', 3],
    [3, 'Простирадло 5x7', 'Прос 5x7', '5×7', 2],
    [4, 'Наволочка 7x7', 'Нав 7x7', '7×7', 1],
    [8, 'Простирадло 150x215', 'Пст 150215', '150x215', 2],
    [10, 'Простирадло 200x220', 'Прт 200220', '200x220', 2],
    [7, 'Підковдра 150x215', 'Ков 150215', '150x215', 3],
    [9, 'Підковдра 180x215', 'Ков 180215', '180x215', 3],
    [12, 'Простирадло 220x240', 'Прт 220240', '220x240', 2],
    [11, 'Підковдра 200x215', 'Ков 200215', '200x215', 3],
    [5, 'Підковдра 7x7', 'Ков 7x7', '7×7', 3],
    [6, 'Простирадло 7x7', 'Прос 7x7', '7×7', 2],
];

export const DEMO_COMPONENT_TEMPLATES: ComponentTemplate[] = COMPONENT_SPECS.map(([id, name, short_name, size, type_id], i) => ({
    id,
    name,
    short_name,
    size,
    type_id,
    fabric_type_id: 1, // сатин
    fabric_a_count: 1,
    fabric_b_count: 1,
    image: componentImage(type_id, size),
    created: at(2025, 12, 15, 9 + i),
    modified: at(2025, 12, 15, 9 + i),
    deleted_at: null,
}));

// ---- Розміри комплектів. Shown newest-created first: 5, 4, 3, 2, 1 ----

export const DEMO_KIT_SIZES: KitSize[] = ([
    [1, 'Полуторний', '1.5'],
    [2, 'Двоспальний', '2.0'],
    [3, 'Євро', 'Є'],
    [4, 'Євро Макс', 'Є max'],
    [5, 'Сімейний', '7,Я'],
] as [id: number, name: string, short_name: string][]).map(([id, name, short_name]) => ({
    id,
    name,
    short_name,
    created: at(2025, 12, 20, 10 + id),
    modified: at(2025, 12, 20, 10 + id),
    deleted_at: null,
}));

// ---- Комплекти. 1, 2, 16, 27 are from screenshots, the rest are illustrative (follow the same naming). ----
// `component_ids` repeats an id once per piece (Наволочка ×2 -> [1, 1, ...]), as the original API did.

export const DEMO_KIT_TEMPLATES: KitTemplate[] = ([
    {
        id: 1,
        name: 'Satin Полуторний 5x7',
        short_name: 'sat1.5 5×7',
        additional_fabric_consumption_price: '3',
        kit_size_id: 1,
        fabric_type_id: 1,
        component_ids: [1, 1, 7, 8],
        image: kitImage('Satin Полуторний 5x7'),
        created: at(2025, 12, 22),
    },
    {
        id: 2,
        name: 'Satin Полуторний 7x7',
        short_name: 'sat1.5 7×7',
        additional_fabric_consumption_price: '0',
        kit_size_id: 1,
        fabric_type_id: 1,
        component_ids: [4, 4, 7, 8],
        image: kitImage('Satin Полуторний 7x7'),
        created: at(2025, 12, 23),
    },
    // [id, name, short_name, additional_fabric_consumption_price, kit_size_id, fabric_type_id, component_ids, created]
    ...([
        [3, 'Satin Двоспальний 5x7', 'sat2.0 5×7', '2', 2, 1, [1, 1, 9, 10], at(2025, 12, 23, 14)],
        [4, 'Satin Двоспальний 7x7', 'sat2.0 7×7', '2', 2, 1, [4, 4, 9, 10], at(2025, 12, 24)],
        [5, 'Satin Євро 5x7', 'satЄ 5×7', '2', 3, 1, [1, 1, 11, 12], at(2025, 12, 24, 15)],
        [6, 'Satin Євро 7x7', 'satЄ 7×7', '2', 3, 1, [4, 4, 11, 12], at(2025, 12, 25)],
        [7, 'Satin Євро Макс 7x7', 'satЄmax7×7', '4', 4, 1, [4, 4, 4, 4, 11, 12], at(2025, 12, 25, 16)],
        [8, 'Satin Сімейний 5x7', 'sat7,Я 5x7', '3', 5, 1, [1, 1, 7, 7, 10], at(2025, 12, 26)],
        [10, 'Bazz Полуторний 5x7', 'baz1.5 5×7', '0', 1, 2, [1, 1, 7, 8], at(2025, 12, 27)],
        [11, 'Bazz Двоспальний 7x7', 'baz2.0 7×7', '0', 2, 2, [4, 4, 9, 10], at(2025, 12, 27, 13)],
        [12, 'Bazz Євро 5x7', 'bazЄ 5×7', '1', 3, 2, [1, 1, 11, 12], at(2025, 12, 28)],
    ] as [number, string, string, string, number, number, number[], IsoDateTime][]).map(([id, name, short_name, additional_fabric_consumption_price, kit_size_id, fabric_type_id, component_ids, created]) => ({
        id, name, short_name, additional_fabric_consumption_price, kit_size_id, fabric_type_id, component_ids,
        image: kitImage(name),
        created,
    })),
    {
        id: 16,
        name: 'Bazz Сімейний 5x7',
        short_name: 'baz7,Я 5x7',
        additional_fabric_consumption_price: '0',
        kit_size_id: 5,
        fabric_type_id: 2,
        component_ids: [1, 1, 7, 7, 10],
        image: '',
        created: at(2025, 12, 29),
    },
    {
        id: 27,
        name: 'Polikoton Двоспальний 5x7',
        short_name: 'pol2.0 5×7',
        additional_fabric_consumption_price: '1',
        kit_size_id: 2,
        fabric_type_id: 3,
        component_ids: [1, 1, 9, 10],
        image: '',
        created: at(2026, 1, 5),
    },
    {
        id: 20,
        name: 'Polikoton Полуторний 7x7',
        short_name: 'pol1.5 7×7',
        additional_fabric_consumption_price: '1',
        kit_size_id: 1,
        fabric_type_id: 3,
        component_ids: [4, 4, 7, 8],
        image: '',
        created: at(2025, 12, 30),
    },
    {
        id: 21,
        name: 'Polikoton Євро 7x7',
        short_name: 'polЄ 7×7',
        additional_fabric_consumption_price: '1',
        kit_size_id: 3,
        fabric_type_id: 3,
        component_ids: [4, 4, 11, 12],
        image: '',
        created: at(2025, 12, 31),
    },
] as Omit<KitTemplate, 'modified' | 'deleted_at'>[]).map((k) => ({ ...k, modified: k.created, deleted_at: null }));
