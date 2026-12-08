import { http, HttpResponse, type JsonBodyType } from 'msw';
import { API, AUTH_API, withAuth, isSet, toBoolOrUndefined, paginate, notFound, imageFileToUrl, jsonBody } from './utils';
import { getCollection, saveCollection, nextId } from '../db';
import {
    DEMO_PRODUCT_TYPES,
    DEMO_COMPONENT_TYPES,
    DEMO_OPTION_PARTS,
    DEMO_COMPONENT_OPTION_TEMPLATES,
    DEMO_KIT_OPTION_TEMPLATES,
    DEMO_COMPONENT_TEMPLATES,
    DEMO_KIT_SIZES,
    DEMO_KIT_TEMPLATES,
    type ComponentOptionTemplate,
    type ComponentTemplate,
    type ComponentType,
    type KitOptionTemplate,
    type KitSize,
    type KitTemplate,
    type OptionPart,
    type OptionPartType,
    type ProductType,
} from '../data/calculatorTemplates';
import { toIso } from '../data/vendors';
import { localizeCatalogText } from '../shared/catalog/en';

// Bedding templates section (Шаблони постільної білизни). Response shapes follow the original API,
// as consumed by the Templates/* pages:
//   GET  /api/v1/products/type/ (CRM)               -> [{ id, type, is_available }]  (fabric types, no pagination)
//   /calculator/component-types/                    -> { component_types, ... }            POST/PATCH: FormData
//   /calculator/option-parts/?type=component|kit    -> { option_parts, ... }               POST/PATCH: JSON { name, type }
//                                                      DELETE needs ?type= (400 without it, like the original)
//   /calculator/component-option-templates/         -> { component_option_templates, ... } POST/PATCH: JSON
//   /calculator/kit-option-templates/               -> { kit_option_templates, ... }       POST/PATCH: FormData
//   /calculator/component-templates/                -> { component_templates, ... }        POST/PATCH: FormData
//   /calculator/kit-sizes/                          -> { kit_sizes, ... }                  POST/PATCH: JSON
//   /calculator/kit-templates/                      -> { kit_templates, ... }              POST/PATCH: FormData
// Lists also carry total_count / total_pages / current_page and sort newest-created first.
// Deletes are soft (deleted_at); related records keep pointing to a deleted record and receive it with its
// deleted_at (the option pages hide deleted parts). Changes are persisted in the visitor's browser (src/mocks/db.ts).

// exported for the prices handler (Ціни lists kits / components / options with their prices)
export const C = {
    productTypes: 'crmProductTypes',
    componentTypes: 'componentTypes',
    optionParts: 'optionParts',
    componentOptions: 'componentOptionTemplates',
    kitOptions: 'kitOptionTemplates',
    componentTemplates: 'componentTemplates',
    kitSizes: 'kitSizes',
    kitTemplates: 'kitTemplates',
} as const;

/** The record type of each template collection (fabric types are never created or deleted here). */
interface TemplateRecords {
    crmProductTypes: ProductType & { deleted_at?: null };
    /** The seed has no `modified`; one created or edited here gets it. */
    componentTypes: ComponentType & { modified?: string };
    optionParts: OptionPart;
    componentOptionTemplates: ComponentOptionTemplate;
    kitOptionTemplates: KitOptionTemplate;
    componentTemplates: ComponentTemplate;
    kitSizes: KitSize;
    kitTemplates: KitTemplate;
}
type CollectionName = keyof TemplateRecords;
/** The collections edited through crud() (fabric types are read-only, option parts have their own handlers). */
type EditableCollection = Exclude<CollectionName, 'crmProductTypes' | 'optionParts'>;
type Errors = Record<string, string[]>;

const SEEDS: { [K in CollectionName]: TemplateRecords[K][] } = {
    [C.productTypes]: DEMO_PRODUCT_TYPES,
    [C.componentTypes]: DEMO_COMPONENT_TYPES,
    [C.optionParts]: DEMO_OPTION_PARTS,
    [C.componentOptions]: DEMO_COMPONENT_OPTION_TEMPLATES,
    [C.kitOptions]: DEMO_KIT_OPTION_TEMPLATES,
    [C.componentTemplates]: DEMO_COMPONENT_TEMPLATES,
    [C.kitSizes]: DEMO_KIT_SIZES,
    [C.kitTemplates]: DEMO_KIT_TEMPLATES,
};

export const col = <K extends CollectionName>(name: K): TemplateRecords[K][] => getCollection(name, SEEDS[name]);
const findIn = <K extends CollectionName>(name: K, id: unknown): TemplateRecords[K] | undefined =>
    col(name).find((x) => x.id === Number(id));
const findActiveIn = <K extends CollectionName>(name: K, id: unknown): TemplateRecords[K] | undefined =>
    col(name).find((x) => x.id === Number(id) && !x.deleted_at);

const PART_TYPES: unknown[] = ['component', 'kit'];
const MONO_FABRIC_TYPES: unknown[] = ['A', 'B', 'AB'];
const MAX_NAME = 100;
const MAX_SHORT = 10;

const findPart = (id: unknown, type: unknown) => col(C.optionParts).find((p) => p.id === Number(id) && p.type === type);
const nextPartId = (type: unknown) => nextId(col(C.optionParts).filter((p) => p.type === type));

const newestFirst = (a: { created: string; id: number }, b: { created: string; id: number }) => b.created.localeCompare(a.created) || b.id - a.id;
const lower = (v: unknown) => (isSet(v) ? String(v).trim().toLowerCase() : '');
// English version: catalog names match in English too ("double" finds Двоспальний)
const includesText = (value: unknown, search: string) => String(localizeCatalogText(String(value ?? '')) + ' ' + String(value ?? '')).toLowerCase().includes(search);
const toIds = (v: string | null) => (isSet(v) ? String(v).split(',').map(Number).filter(Number.isFinite) : []);
const now = () => toIso(new Date());

const badRequest = (errors: Errors) => HttpResponse.json(errors, { status: 400 });
const noContent = () => new HttpResponse(null, { status: 204 });

const listResponse = <T extends { created: string; id: number }>(key: string, items: T[], q: URLSearchParams, serialize: (item: T) => JsonBodyType) => {
    const { slice, totalPages, current } = paginate(items.sort(newestFirst), q.get('page'), q.get('page_size'));
    return HttpResponse.json({
        [key]: slice.map(serialize),
        total_count: items.length,
        total_pages: totalPages,
        current_page: current,
    });
};

/** Shared list filters: is_deleted + text search on the given fields (query param name = field name). */
const baseFilter = (q: URLSearchParams, textFields: string[]) => {
    const isDeleted = toBoolOrUndefined(q.get('is_deleted'));
    const texts = textFields.map((f) => [f, lower(q.get(f))]).filter(([, v]) => v);
    return (item: { deleted_at?: string | null }) => {
        if (isDeleted !== undefined && !!item.deleted_at !== isDeleted) return false;
        return texts.every(([f, v]) => includesText((item as Record<string, unknown>)[f], v));
    };
};

// ---- validation (DRF error format { field: [message] }) ----

const blank = ['This field may not be blank.'];
const tooLong = (n: number) => [`Ensure this field has no more than ${n} characters.`];
const missing = (v: unknown) => [`Invalid pk "${v}" - object does not exist.`];

const checkText = (errors: Errors, field: string, value: unknown, max: number, required = true) => {
    const s = String(value ?? '').trim();
    if (required && !s) errors[field] = blank;
    else if (s.length > max) errors[field] = tooLong(max);
};

const checkRef = (errors: Errors, field: string, collection: CollectionName, id: unknown) => {
    if (!findActiveIn(collection, id)) errors[field] = missing(id);
};

const checkParts = (errors: Errors, partIds: number[], type: OptionPartType) => {
    const bad = partIds.find((id) => !findPart(id, type) || findPart(id, type)!.deleted_at);
    if (bad !== undefined) errors.part = missing(bad);
};

const result = (errors: Errors) => (Object.keys(errors).length ? errors : null);

// ---- FormData helpers ----

const fdText = (fd: FormData, key: string) => (fd.has(key) ? String(fd.get(key)) : undefined);

const fdIdList = (fd: FormData, key: string) => {
    if (!fd.has(key)) return undefined;
    try {
        const arr = JSON.parse(String(fd.get(key)));
        return Array.isArray(arr) ? arr.map(Number).filter(Number.isFinite) : [];
    } catch {
        return [];
    }
};

/** Reads an uploaded `image` file; undefined when the request did not send one (keep the old image). */
const fdImage = async (fd: FormData) => {
    const file = fd.get('image');
    return file instanceof File && file.size > 0 ? imageFileToUrl(file) : undefined;
};

// ---- serializers: related records are expanded from their ids ----

const ref = (record: object | undefined, fields: string[]) => (record
    ? Object.fromEntries(['id', ...fields, 'deleted_at'].map((f) => [f, (record as Record<string, unknown>)[f]]))
    : null);

const serializeProductTypeRef = (id: number) => ref(findIn(C.productTypes, id), ['type']);
const serializeComponentType = (t: ComponentType) => ({ ...t });
const serializePart = (p: OptionPart) => ({ id: p.id, name: p.name, type: p.type, created: p.created, deleted_at: p.deleted_at });
const expandParts = (ids: number[], type: OptionPartType) =>
    ids.map((id) => findPart(id, type)).filter((p): p is OptionPart => !!p).map(serializePart);

const serializeComponentOption = ({ type_id, part_ids, ...o }: ComponentOptionTemplate) => ({
    ...o,
    type: ref(findIn(C.componentTypes, type_id), ['name', 'mono_fabric_type', 'image']),
    part: expandParts(part_ids, 'component'),
});

const serializeKitOption = ({ part_ids, ...o }: KitOptionTemplate) => ({ ...o, part: expandParts(part_ids, 'kit') });

const serializeComponentTemplate = ({ type_id, fabric_type_id, ...t }: ComponentTemplate) => ({
    ...t,
    type: ref(findIn(C.componentTypes, type_id), ['name']),
    fabric_type: serializeProductTypeRef(fabric_type_id),
});

const serializeKitSize = (s: KitSize) => ({ ...s });

const serializeKitTemplate = ({ kit_size_id, fabric_type_id, component_ids, ...k }: KitTemplate) => ({
    ...k,
    template: ref(findIn(C.kitSizes, kit_size_id), ['name', 'short_name']),
    fabric_type: serializeProductTypeRef(fabric_type_id),
    component_size: [...component_ids],
});

// ---- generic CRUD for the simple collections ----

/**
 * GET list / POST / PATCH / DELETE for a collection.
 * `read(request)` turns the request body into a plain patch, `validate(merged)` returns DRF errors or null,
 * `apply(record, patch)` copies the patch onto the record.
 */
interface CrudConfig<K extends EditableCollection> {
    path: string;
    collection: K;
    listKey: string;
    textFilters: string[];
    extraFilter?: (q: URLSearchParams) => (item: TemplateRecords[K]) => boolean;
    serialize: (item: TemplateRecords[K]) => JsonBodyType;
    read: (request: Request) => Promise<Record<string, unknown>>;
    /** Gets the record as it would be saved: defaults or the stored record, with the patch on top. */
    validate: (merged: TemplateRecords[K]) => Errors | null;
    apply: (record: object, patch: Record<string, unknown>) => void;
    defaults: Record<string, unknown>;
}

/** Defaults or a stored record with a patch on top: the collection's record shape (validate() checks the values). */
const draft = <K extends EditableCollection>(fields: object) => fields as TemplateRecords[K];

const crud = <K extends EditableCollection>({
    path, collection, listKey, textFilters, extraFilter, serialize, read, validate, apply, defaults,
}: CrudConfig<K>) => [
    http.get(`${API}${path}`, withAuth(({ request }) => {
        const q = new URL(request.url).searchParams;
        const matches = baseFilter(q, textFilters);
        const extra = extraFilter ? extraFilter(q) : () => true;
        const items = col(collection).filter((x) => matches(x) && extra(x));
        return listResponse(listKey, items, q, serialize);
    })),

    http.post(`${API}${path}`, withAuth(async ({ request }) => {
        const patch = await read(request);
        const errors = validate(draft<K>({ ...defaults, ...patch }));
        if (errors) return badRequest(errors);

        const ts = now();
        const record = draft<K>({ id: nextId(col(collection)), ...defaults, created: ts, modified: ts, deleted_at: null });
        apply(record, patch);
        col(collection).push(record);
        saveCollection(collection);

        return HttpResponse.json(serialize(record), { status: 201 });
    })),

    http.patch(`${API}${path}:id/`, withAuth(async ({ request, params }) => {
        const record = findActiveIn(collection, params.id);
        if (!record) return notFound();

        const patch = await read(request);
        const errors = validate(draft<K>({ ...record, ...patch }));
        if (errors) return badRequest(errors);

        apply(record, patch);
        record.modified = now();
        saveCollection(collection);

        return HttpResponse.json(serialize(record));
    })),

    http.delete(`${API}${path}:id/`, withAuth(({ params }) => {
        const record = findActiveIn(collection, params.id);
        if (!record) return notFound();

        record.deleted_at = now();
        saveCollection(collection);
        return noContent();
    })),
];

/** Copies the defined keys of a patch onto a record (trimming strings). */
const assignDefined = (record: object, patch: Record<string, unknown>) => {
    Object.entries(patch).forEach(([key, value]) => {
        if (value !== undefined) (record as Record<string, unknown>)[key] = typeof value === 'string' ? value.trim() : value;
    });
};

const withoutUndefined = (obj: Record<string, unknown>) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

export const calculatorTemplateHandlers = [
    // fabric types live in the CRM (shared with the Ego CRM demo); no pagination
    http.get(`${AUTH_API}/products/type/`, withAuth(() =>
        HttpResponse.json(col(C.productTypes).map((t) => ({ ...t })))
    )),

    // ---- Типи компонентів ----
    ...crud({
        path: '/calculator/component-types/',
        collection: C.componentTypes,
        listKey: 'component_types',
        textFilters: ['name'],
        serialize: serializeComponentType,
        defaults: { name: '', mono_fabric_type: 'A', image: '' },
        read: async (request) => {
            const fd = await request.formData();
            return withoutUndefined({
                name: fdText(fd, 'name'),
                mono_fabric_type: fdText(fd, 'mono_fabric_type'),
                image: await fdImage(fd),
            });
        },
        validate: (t) => {
            const errors: Errors = {};
            checkText(errors, 'name', t.name, MAX_NAME);
            if (!MONO_FABRIC_TYPES.includes(t.mono_fabric_type)) {
                errors.mono_fabric_type = [`"${t.mono_fabric_type}" is not a valid choice.`];
            }
            return result(errors);
        },
        apply: assignDefined,
    }),

    // ---- Частини опцій: two id spaces (component / kit), the request's `type` picks one ----
    http.get(`${API}/calculator/option-parts/`, withAuth(({ request }) => {
        const q = new URL(request.url).searchParams;
        const matches = baseFilter(q, ['name']);
        const type = isSet(q.get('type')) ? q.get('type')!.trim() : '';
        const items = col(C.optionParts).filter((p) => matches(p) && (!type || p.type === type));
        return listResponse('option_parts', items, q, serializePart);
    })),

    // `id` is honoured when free: OptionParts.jsx moves a part to the other type as delete + create with the same id
    http.post(`${API}/calculator/option-parts/`, withAuth(async ({ request }) => {
        const payload = await jsonBody<{ id?: unknown; name?: string; type?: OptionPartType }>(request);
        const errors: Errors = {};
        checkText(errors, 'name', payload.name, MAX_NAME);
        if (!PART_TYPES.includes(payload.type)) errors.type = [`"${payload.type ?? ''}" is not a valid choice.`];
        if (result(errors)) return badRequest(errors);

        const wanted = Number(payload.id);
        const id = Number.isInteger(wanted) && wanted > 0 && !findPart(wanted, payload.type)
            ? wanted
            : nextPartId(payload.type);
        // validated above: name and type are set
        const part: OptionPart = { id, name: payload.name!.trim(), type: payload.type!, created: now(), deleted_at: null };
        col(C.optionParts).push(part);
        saveCollection(C.optionParts);

        return HttpResponse.json(serializePart(part), { status: 201 });
    })),

    http.patch(`${API}/calculator/option-parts/:id/`, withAuth(async ({ request, params }) => {
        const payload = await jsonBody<{ name?: string; type?: OptionPartType }>(request);
        const part = findPart(params.id, payload.type);
        if (!part || part.deleted_at) return notFound();

        const errors: Errors = {};
        checkText(errors, 'name', payload.name ?? part.name, MAX_NAME);
        if (result(errors)) return badRequest(errors);

        if (payload.name !== undefined) part.name = String(payload.name).trim();
        saveCollection(C.optionParts);

        return HttpResponse.json(serializePart(part));
    })),

    http.delete(`${API}/calculator/option-parts/:id/`, withAuth(({ request, params }) => {
        const type = new URL(request.url).searchParams.get('type');
        if (!PART_TYPES.includes(type)) return badRequest({ type: ["Can't delete option part if type isn't known"] });

        const part = findPart(params.id, type);
        if (!part || part.deleted_at) return notFound();

        part.deleted_at = now();
        saveCollection(C.optionParts);
        return noContent();
    })),

    // ---- Опції компонентів ----
    ...crud({
        path: '/calculator/component-option-templates/',
        collection: C.componentOptions,
        listKey: 'component_option_templates',
        textFilters: ['name'],
        extraFilter: (q) => {
            const typeIds = toIds(q.get('type_ids'));
            const partIds = toIds(q.get('part_ids'));
            return (o) =>
                (!typeIds.length || typeIds.includes(o.type_id))
                && (!partIds.length || o.part_ids.some((id) => partIds.includes(id)));
        },
        serialize: serializeComponentOption,
        defaults: { name: '', description: '', type_id: null, part_ids: [] },
        read: async (request) => {
            const p = await jsonBody<{ name?: string; description?: string; type?: unknown; part?: unknown[] }>(request);
            return withoutUndefined({
                name: p.name,
                description: p.description,
                type_id: p.type !== undefined ? Number(p.type) : undefined,
                part_ids: Array.isArray(p.part) ? p.part.map(Number) : undefined,
            });
        },
        validate: (o) => {
            const errors: Errors = {};
            checkText(errors, 'name', o.name, MAX_NAME);
            checkText(errors, 'description', o.description, MAX_NAME, false);
            checkRef(errors, 'type', C.componentTypes, o.type_id);
            checkParts(errors, o.part_ids, 'component');
            return result(errors);
        },
        apply: assignDefined,
    }),

    // ---- Опції комплектів ----
    ...crud({
        path: '/calculator/kit-option-templates/',
        collection: C.kitOptions,
        listKey: 'kit_option_templates',
        textFilters: ['name'],
        serialize: serializeKitOption,
        defaults: { name: '', description: '', image: '', part_ids: [] },
        read: async (request) => {
            const fd = await request.formData();
            return withoutUndefined({
                name: fdText(fd, 'name'),
                description: fdText(fd, 'description'),
                part_ids: fdIdList(fd, 'part'),
                image: await fdImage(fd),
            });
        },
        validate: (o) => {
            const errors: Errors = {};
            checkText(errors, 'name', o.name, MAX_NAME);
            checkText(errors, 'description', o.description, MAX_NAME, false);
            checkParts(errors, o.part_ids, 'kit');
            return result(errors);
        },
        apply: assignDefined,
    }),

    // ---- Компоненти ----
    ...crud({
        path: '/calculator/component-templates/',
        collection: C.componentTemplates,
        listKey: 'component_templates',
        textFilters: ['name', 'short_name'],
        extraFilter: (q) => {
            const typeId = isSet(q.get('type_id')) ? Number(q.get('type_id')) : null;
            const fabricTypeId = isSet(q.get('fabric_type_id')) ? Number(q.get('fabric_type_id')) : null;
            return (t) =>
                (typeId == null || t.type_id === typeId)
                && (fabricTypeId == null || t.fabric_type_id === fabricTypeId);
        },
        serialize: serializeComponentTemplate,
        defaults: {
            name: '', short_name: '', size: '', type_id: null, fabric_type_id: null,
            fabric_a_count: null, fabric_b_count: null, image: '',
        },
        read: async (request) => {
            const fd = await request.formData();
            const int = (key: string) => (fd.has(key) ? Number(fd.get(key)) : undefined);
            return withoutUndefined({
                name: fdText(fd, 'name'),
                short_name: fdText(fd, 'short_name'),
                size: fdText(fd, 'size'),
                fabric_a_count: int('fabric_a_count'),
                fabric_b_count: int('fabric_b_count'),
                type_id: int('type'),
                fabric_type_id: int('fabric_type'),
                image: await fdImage(fd),
            });
        },
        validate: (t) => {
            const errors: Errors = {};
            checkText(errors, 'name', t.name, MAX_NAME);
            checkText(errors, 'short_name', t.short_name, MAX_SHORT);
            checkText(errors, 'size', t.size, MAX_SHORT, false);
            checkRef(errors, 'type', C.componentTypes, t.type_id);
            checkRef(errors, 'fabric_type', C.productTypes, t.fabric_type_id);
            return result(errors);
        },
        apply: assignDefined,
    }),

    // ---- Розміри комплектів ----
    ...crud({
        path: '/calculator/kit-sizes/',
        collection: C.kitSizes,
        listKey: 'kit_sizes',
        textFilters: ['name', 'short_name'],
        serialize: serializeKitSize,
        defaults: { name: '', short_name: '' },
        read: async (request) => {
            const p = await jsonBody<{ name?: string; short_name?: string }>(request);
            return withoutUndefined({ name: p.name, short_name: p.short_name });
        },
        validate: (s) => {
            const errors: Errors = {};
            checkText(errors, 'name', s.name, MAX_NAME);
            checkText(errors, 'short_name', s.short_name, MAX_SHORT);
            return result(errors);
        },
        apply: assignDefined,
    }),

    // ---- Комплекти ----
    ...crud({
        path: '/calculator/kit-templates/',
        collection: C.kitTemplates,
        listKey: 'kit_templates',
        textFilters: ['name', 'short_name'],
        serialize: serializeKitTemplate,
        defaults: {
            name: '', short_name: '', additional_fabric_consumption_price: '0',
            kit_size_id: null, fabric_type_id: null, component_ids: [], image: '',
        },
        read: async (request) => {
            const fd = await request.formData();
            return withoutUndefined({
                name: fdText(fd, 'name'),
                short_name: fdText(fd, 'short_name'),
                additional_fabric_consumption_price: fdText(fd, 'additional_fabric_consumption_price'),
                component_ids: fdIdList(fd, 'component_size'),
                kit_size_id: fd.has('template') ? Number(fd.get('template')) : undefined,
                fabric_type_id: fd.has('fabric_type') ? Number(fd.get('fabric_type')) : undefined,
                image: await fdImage(fd),
            });
        },
        validate: (k) => {
            const errors: Errors = {};
            checkText(errors, 'name', k.name, MAX_NAME);
            checkText(errors, 'short_name', k.short_name, MAX_SHORT);
            checkText(errors, 'additional_fabric_consumption_price', k.additional_fabric_consumption_price, MAX_SHORT, false);
            checkRef(errors, 'template', C.kitSizes, k.kit_size_id);
            checkRef(errors, 'fabric_type', C.productTypes, k.fabric_type_id);
            const bad = k.component_ids.find((id) => !findActiveIn(C.componentTemplates, id));
            if (bad !== undefined) errors.component_size = missing(bad);
            return result(errors);
        },
        apply: assignDefined,
    }),
];
