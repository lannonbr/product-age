import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat.js";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { JSONFilePreset } from "lowdb/node";

dayjs.extend(customParseFormat);

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataPath = join(__dirname, "..", "data", "products.json");

// Format used for purchase dates written to products.json, matching the
// hand-written entries (ex: "January 1, 2024")
const STORED_DATE_FORMAT = "MMMM D, YYYY";
const INPUT_DATE_FORMAT = "YYYY-MM-DD";
const PRICE_PATTERN = /^(?:\d+|\d*\.\d{1,2})$/;

class ValidationError extends Error {
  statusCode = 400;
}

let dbPromise;

function getDb() {
  if (!dbPromise) {
    mkdirSync(dirname(dataPath), { recursive: true });
    dbPromise = JSONFilePreset(dataPath, []);
  }
  return dbPromise;
}

function repairProductIds(products) {
  const counts = new Map();
  for (const { id } of products) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  let changed = false;
  for (const product of products) {
    const { id } = product;
    // Retire ambiguous IDs so a stale request can't target the wrong row.
    if (typeof id !== "string" || !id.trim() || counts.get(id) > 1) {
      product.id = randomUUID();
      changed = true;
    }
  }
  return changed;
}

// Every database access goes through this queue so a read can never land in
// the middle of another request's read-modify-write.
let queue = Promise.resolve();

function withDb(fn) {
  const result = queue.then(async () => {
    const db = await getDb();
    // Re-read so hand edits to products.json show up without a restart
    await db.read();

    if (repairProductIds(db.data)) {
      await db.write();
    }

    return fn(db);
  });
  queue = result.catch(() => {});
  return result;
}

function daysToFormatted(days) {
  let innerDays = days;
  let years = 0;
  if (innerDays > 365) {
    years = Math.floor(innerDays / 365);
    innerDays = innerDays % 365;
  }

  return { days: innerDays, years };
}

async function getProducts() {
  // Clone so the computed fields below are never written back to disk
  let products = await withDb((db) => structuredClone(db.data));

  products = products.sort((a, b) => {
    return dayjs(a.purchaseDate).diff(dayjs(b.purchaseDate));
  });

  let avgDays = 0;

  products = products.map((product) => {
    let days = dayjs().diff(dayjs(product.purchaseDate), "days");
    const originalDays = days;

    let { days: modDays, years } = daysToFormatted(days);

    product.days = originalDays;
    avgDays += originalDays;
    product.age = `${years != 0 ? years + " years," : ""} ${modDays} days`;
    product.purchaseDateValue = dayjs(product.purchaseDate).format(
      INPUT_DATE_FORMAT,
    );

    // If the days remainder is above 335 days (1 year - 30 days) set the class to 'close'
    // but if it is exactly 0, set it to 'anniv'
    product.annivClass = modDays > 335 ? "close" : "";
    product.annivClass = modDays === 0 ? "anniv" : product.annivClass;

    product.weeklyCost = (product.purchasePrice / (originalDays / 7)).toFixed(
      2,
    );
    product.monthlyCost = (product.purchasePrice / (originalDays / 30)).toFixed(
      2,
    );
    if (originalDays < 30) {
      product.monthlyCost = product.purchasePrice;
    }
    if (originalDays < 7) {
      product.weeklyCost = product.purchasePrice;
    }

    return product;
  });

  avgDays = products.length ? Math.floor(avgDays / products.length) : 0;

  let { days: modDays, years } = daysToFormatted(avgDays);

  let avgDaysStr = `${years != 0 ? years + " years," : ""} ${modDays} days`;

  return { products, avgDays: avgDaysStr };
}

// Validates user input and returns the fields to store
function parseProductInput(input) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name) {
    throw new ValidationError("A product name is required");
  }

  const purchaseDate = dayjs(
    typeof input.purchaseDate === "string" ? input.purchaseDate : "",
    [INPUT_DATE_FORMAT, STORED_DATE_FORMAT],
    true,
  );
  if (!purchaseDate.isValid()) {
    throw new ValidationError("A valid purchase date is required");
  }

  const price = input.purchasePrice;
  if (
    (typeof price !== "string" && typeof price !== "number") ||
    !PRICE_PATTERN.test(String(price).trim()) ||
    !Number.isFinite(Number(price))
  ) {
    throw new ValidationError(
      "The purchase price must be zero or greater with at most two decimal places",
    );
  }

  return { name, purchaseDate, purchasePrice: Number(price) };
}

function findIndexOrThrow(products, id) {
  const index = products.findIndex((product) => product.id === id);
  if (index === -1) {
    const error = new Error("Product not found");
    error.statusCode = 404;
    throw error;
  }
  return index;
}

async function addProduct(input) {
  const { name, purchaseDate, purchasePrice } = parseProductInput(input);
  const product = {
    id: randomUUID(),
    name,
    purchaseDate: purchaseDate.format(STORED_DATE_FORMAT),
    purchasePrice,
  };

  await withDb((db) => db.update((products) => products.push(product)));

  return product;
}

async function updateProduct(id, input) {
  const { name, purchaseDate, purchasePrice } = parseProductInput(input);

  return withDb(async (db) => {
    const index = findIndexOrThrow(db.data, id);
    const existing = db.data[index];

    const product = {
      ...existing,
      name,
      // Keep the original string if the date itself didn't change
      purchaseDate: purchaseDate.isSame(dayjs(existing.purchaseDate), "day")
        ? existing.purchaseDate
        : purchaseDate.format(STORED_DATE_FORMAT),
      purchasePrice,
    };

    await db.update((products) => {
      products[index] = product;
    });

    return product;
  });
}

async function deleteProduct(id) {
  await withDb(async (db) => {
    const index = findIndexOrThrow(db.data, id);
    await db.update((products) => {
      products.splice(index, 1);
    });
  });
}

export { getProducts, addProduct, updateProduct, deleteProduct };
