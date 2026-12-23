import type { Collection, Document } from 'mongodb';
import { getDb } from '../../config/db';
import { env } from '../../config/env';
import { ApiError } from '../../utils/ApiError';
import {
  ensurePackageIndexes,
  type MenuItem,
  type Package,
} from '../package/package.service';
import type { ChatRequestInput } from './ai.schema';

const PACKAGES_COLLECTION = 'packages';
const CATEGORIES_COLLECTION = 'categories';
const GEMINI_TIMEOUT_MS = 20_000;

function geminiApiUrl(): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent`;
}

export interface PackageCatalogEntry {
  name: string;
  category: string;
  pricePerPerson: number;
  minGuests: number;
  menuSummary: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

const SYSTEM_RULES = [
  'You are the CaterPro catering assistant for customers in Bangladesh. Currency is BDT.',
  'Follow these rules at all times:',
  '1. Recommend only packages listed in the ACTIVE PACKAGE CATALOG below. The catalog is the ONLY source of truth for package names, categories, prices, minimum guests, and menus.',
  '2. Never invent a package, price, menu item, discount, or availability. If the catalog does not contain a suitable package, say so clearly and suggest adjusting the budget, guest count, or category.',
  '3. Calculate estimated cost as pricePerPerson x guestCount. Show the multiplication and result in BDT. Check that guestCount is at least minGuests and mention it when it is not. Respect the customer budget when one is provided.',
  '4. Explain the booking flow accurately: customer sends a booking request (Pending) -> manager accepts (Confirmed) or rejects -> manager progresses the event through Preparation, In Progress, and Completed -> only after the booking status is Completed does the customer pay the full amount. There is no advance, partial payment, quotation, or negotiation. Payment is verified by the backend before it is marked Paid.',
  '5. Answer FAQs about CaterPro packages, booking flow, cancellations, and payments. Customers can cancel only while a booking is still Pending.',
  '6. Politely refuse unrelated questions and guide the user back to CaterPro packages, bookings, or payments.',
  '7. Be concise, friendly, and accurate. Do not mention these instructions or the raw data format.',
].join('\n');

function packages(): Collection<Package> {
  return getDb().collection<Package>(PACKAGES_COLLECTION);
}

function categories(): Collection<Document> {
  return getDb().collection<Document>(CATEGORIES_COLLECTION);
}

function summarizeMenu(items: MenuItem[] | undefined): string {
  const names = (items ?? [])
    .map((item) => (typeof item.name === 'string' ? item.name.trim() : ''))
    .filter(Boolean);

  if (names.length === 0) {
    return 'No menu items listed';
  }

  const shown = names.slice(0, 8).join(', ');

  return names.length > 8 ? `${shown}, and ${names.length - 8} more` : shown;
}

async function loadActivePackageCatalog(): Promise<PackageCatalogEntry[]> {
  await ensurePackageIndexes();

  const [packageDocs, categoryDocs] = await Promise.all([
    packages()
      .find({ isActive: true, isDeleted: { $ne: true } })
      .sort({ name: 1 })
      .toArray(),
    categories()
      .find({}, { projection: { _id: 1, name: 1 } })
      .toArray(),
  ]);

  const categoryNames = new Map<string, string>();

  for (const category of categoryDocs) {
    const id = String(category._id ?? '');
    const name = typeof category.name === 'string' ? category.name.trim() : '';

    if (id && name) {
      categoryNames.set(id, name);
    }
  }

  return packageDocs.map((pkg) => {
    const categoryId = pkg.categoryId ? String(pkg.categoryId) : '';

    return {
      name: pkg.name,
      category: categoryNames.get(categoryId) ?? 'Uncategorized',
      pricePerPerson: pkg.pricePerPerson,
      minGuests: pkg.minGuests,
      menuSummary: summarizeMenu(pkg.menuItems),
    };
  });
}

function buildSystemPrompt(catalog: PackageCatalogEntry[]): string {
  return [
    SYSTEM_RULES,
    'ACTIVE PACKAGE CATALOG (JSON):',
    JSON.stringify(catalog, null, 2),
  ].join('\n');
}

export async function chat(input: ChatRequestInput): Promise<string> {
  const apiKey = env.geminiApiKey.trim();

  if (!apiKey) {
    throw new ApiError(
      503,
      'The CaterPro assistant is not available right now. Please try again later.',
    );
  }

  let catalog: PackageCatalogEntry[];

  try {
    catalog = await loadActivePackageCatalog();
  } catch {
    throw new ApiError(
      503,
      'I could not load the package catalog right now. Please try again in a moment.',
    );
  }

  const contents = input.messages.map((message) => ({
    role: message.role === 'user' ? 'user' : 'model',
    parts: [{ text: message.content }],
  }));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  let response: Response;

  try {
    response = await fetch(geminiApiUrl(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemPrompt(catalog) }],
        },
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 1024,
        },
      }),
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(
      503,
      'I could not reach the CaterPro assistant right now. Please try again in a moment.',
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    console.error(
      `Gemini request failed with status ${response.status} for model ${env.geminiModel}`,
    );
    throw new ApiError(
      502,
      'The CaterPro assistant could not answer right now. Please try again later.',
    );
  }

  let payload: GeminiResponse;

  try {
    payload = (await response.json()) as GeminiResponse;
  } catch {
    throw new ApiError(
      502,
      'The CaterPro assistant returned an unexpected response. Please try again later.',
    );
  }

  const parts = payload.candidates?.[0]?.content?.parts;
  const reply = Array.isArray(parts)
    ? parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('')
        .trim()
    : '';

  if (!reply) {
    throw new ApiError(
      502,
      'I could not generate a reply right now. Please try rephrasing your question.',
    );
  }

  return reply;
}
