export const KP_DASHBOARD_DEFAULT_PAGE_SIZE = 25;
export const KP_DASHBOARD_MAX_PAGE_SIZE = 100;

export type KpPageWindow = {
  skip: number;
  take: number;
};

export type KpPageRequest = KpPageWindow & {
  page: number;
  pageSize: number;
};

export type KpPageResult<T> = {
  items: T[];
  totalItems: number;
};

type RepeatableReadTransaction<Transaction> = <Result>(
  operation: (transaction: Transaction) => Promise<Result>,
  options: { isolationLevel: "RepeatableRead" },
) => Promise<Result>;

type KpPageQueries<Transaction, Item> = {
  count(transaction: Transaction): Promise<number>;
  findMany(transaction: Transaction, window: KpPageWindow): Promise<Item[]>;
};

export type KpPageMetadata = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

export type KpPageRequestError = "INVALID_PAGE" | "INVALID_PAGE_SIZE";
export type ParsedKpPageRequest =
  | { ok: true; value: KpPageRequest }
  | { ok: false; code: KpPageRequestError };

function positiveInteger(value: string | null) {
  if (value === null || !/^[1-9]\d*$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function parseKpPageRequest(
  search: URLSearchParams,
  pageParameter = "page",
): ParsedKpPageRequest {
  const pageValues = search.getAll(pageParameter);
  const sharedPageValues = search.getAll("page");
  const pageSizeValues = search.getAll("pageSize");
  if (pageValues.length > 1 || sharedPageValues.length > 1 || pageSizeValues.length > 1) {
    return { ok: false, code: pageSizeValues.length > 1 ? "INVALID_PAGE_SIZE" : "INVALID_PAGE" };
  }

  const pageSize = pageSizeValues.length === 0
    ? KP_DASHBOARD_DEFAULT_PAGE_SIZE
    : positiveInteger(pageSizeValues[0]);
  if (pageSize === null || pageSize > KP_DASHBOARD_MAX_PAGE_SIZE) {
    return { ok: false, code: "INVALID_PAGE_SIZE" };
  }

  const rawPage = pageValues[0] ?? search.get("page") ?? "1";
  const page = positiveInteger(rawPage);
  if (page === null) return { ok: false, code: "INVALID_PAGE" };

  const skip = (page - 1) * pageSize;
  if (!Number.isSafeInteger(skip) || !Number.isSafeInteger(skip + pageSize)) {
    return { ok: false, code: "INVALID_PAGE" };
  }

  return { ok: true, value: { page, pageSize, skip, take: pageSize } };
}

export function getKpPageMetadata(
  request: KpPageRequest,
  totalItems: number,
): KpPageMetadata {
  if (!Number.isSafeInteger(totalItems) || totalItems < 0) {
    throw new Error("KP pagination total must be a non-negative safe integer.");
  }
  const totalPages = Math.max(1, Math.ceil(totalItems / request.pageSize));
  return {
    page: request.page,
    pageSize: request.pageSize,
    totalItems,
    totalPages,
    hasNextPage: request.page < totalPages,
    hasPreviousPage: request.page > 1,
  };
}

export function paginateKpItems<T>(
  items: readonly T[],
  request: KpPageRequest,
): KpPageResult<T> {
  return {
    items: items.slice(request.skip, request.skip + request.take),
    totalItems: items.length,
  };
}

export function readKpPageSnapshot<Transaction, Item>(
  transaction: RepeatableReadTransaction<Transaction>,
  window: KpPageWindow,
  queries: KpPageQueries<Transaction, Item>,
): Promise<KpPageResult<Item>> {
  return transaction(async (snapshot) => {
    const totalItems = await queries.count(snapshot);
    const items = window.skip >= totalItems
      ? []
      : await queries.findMany(snapshot, window);
    return { items, totalItems };
  }, { isolationLevel: "RepeatableRead" });
}
