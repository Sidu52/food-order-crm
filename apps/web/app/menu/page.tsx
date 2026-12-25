"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { ApiError, categoriesApi, productsApi } from "@/lib/api";
import {
  formatPaiseToInput,
  formatPaiseToInr,
  parseInrToPaise,
} from "@/lib/currency";
import { MANAGEMENT_ROLES } from "@/lib/roles";
import type { Category, Product } from "@/lib/types";

type MenuTab = "products" | "categories";
type AvailabilityFilter = "all" | "available" | "unavailable";

interface ProductFormState {
  name: string;
  categoryId: string;
  priceInr: string;
  description: string;
  imageUrl: string;
  isAvailable: boolean;
}

const INITIAL_PRODUCT_FORM: ProductFormState = {
  name: "",
  categoryId: "",
  priceInr: "",
  description: "",
  imageUrl: "",
  isAvailable: true,
};

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.message) {
    return err.message;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

function sortCategories(items: Category[]): Category[] {
  return [...items].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) {
      return a.sortOrder - b.sortOrder;
    }
    return a.name.localeCompare(b.name);
  });
}

export default function MenuPage() {
  const [activeTab, setActiveTab] = useState<MenuTab>("products");

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Product filters
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [availabilityFilter, setAvailabilityFilter] =
    useState<AvailabilityFilter>("all");

  // Product modal state
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] =
    useState<ProductFormState>(INITIAL_PRODUCT_FORM);
  const [productFormError, setProductFormError] = useState<string | null>(null);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);

  // Category create form state
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategorySortOrder, setNewCategorySortOrder] = useState("0");
  const [newCategoryActive, setNewCategoryActive] = useState(true);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);

  // Category inline edit state
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editCategoryName, setEditCategoryName] = useState("");
  const [editCategorySortOrder, setEditCategorySortOrder] = useState("0");
  const [busyCategoryId, setBusyCategoryId] = useState<string | null>(null);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const category of categories) {
      map.set(category.id, category.name);
    }
    return map;
  }, [categories]);

  const sortedCategories = useMemo(
    () => sortCategories(categories),
    [categories]
  );

  const showSuccess = useCallback((message: string) => {
    setSuccessBanner(message);
    setErrorBanner(null);
  }, []);

  const loadCategories = useCallback(async () => {
    setIsLoadingCategories(true);
    try {
      const data = await categoriesApi.list();
      setCategories(sortCategories(data));
    } catch (err) {
      setErrorBanner(getErrorMessage(err, "Failed to load categories."));
    } finally {
      setIsLoadingCategories(false);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setIsLoadingProducts(true);
    try {
      const isAvailable =
        availabilityFilter === "all"
          ? undefined
          : availabilityFilter === "available";
      const data = await productsApi.list({
        search: searchQuery || undefined,
        categoryId: categoryFilter || undefined,
        isAvailable,
      });
      setProducts(data);
    } catch (err) {
      setErrorBanner(getErrorMessage(err, "Failed to load products."));
    } finally {
      setIsLoadingProducts(false);
    }
  }, [searchQuery, categoryFilter, availabilityFilter]);

  useEffect(() => {
    let active = true;

    async function hydrateCategories() {
      try {
        const data = await categoriesApi.list();
        if (!active) return;
        setCategories(sortCategories(data));
      } catch (err) {
        if (!active) return;
        setErrorBanner(getErrorMessage(err, "Failed to load categories."));
      } finally {
        if (active) {
          setIsLoadingCategories(false);
        }
      }
    }

    void hydrateCategories();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrateProducts() {
      try {
        const isAvailable =
          availabilityFilter === "all"
            ? undefined
            : availabilityFilter === "available";
        const data = await productsApi.list({
          search: searchQuery || undefined,
          categoryId: categoryFilter || undefined,
          isAvailable,
        });
        if (!active) return;
        setProducts(data);
      } catch (err) {
        if (!active) return;
        setErrorBanner(getErrorMessage(err, "Failed to load products."));
      } finally {
        if (active) {
          setIsLoadingProducts(false);
        }
      }
    }

    void hydrateProducts();

    return () => {
      active = false;
    };
  }, [searchQuery, categoryFilter, availabilityFilter]);

  // Product modal handlers
  function openCreateProductModal() {
    setEditingProduct(null);
    setProductForm({
      ...INITIAL_PRODUCT_FORM,
      categoryId: sortedCategories[0]?.id ?? "",
    });
    setProductFormError(null);
    setIsProductModalOpen(true);
  }

  function openEditProductModal(product: Product) {
    setEditingProduct(product);
    setProductForm({
      name: product.name,
      categoryId: product.categoryId,
      priceInr: formatPaiseToInput(product.pricePaise),
      description: product.description ?? "",
      imageUrl: product.imageUrl ?? "",
      isAvailable: product.isAvailable,
    });
    setProductFormError(null);
    setIsProductModalOpen(true);
  }

  function closeProductModal() {
    if (isSavingProduct) return;
    setIsProductModalOpen(false);
    setEditingProduct(null);
    setProductFormError(null);
  }

  async function handleProductSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProductFormError(null);

    const trimmedName = productForm.name.trim();
    if (trimmedName.length < 2) {
      setProductFormError("Product name must be at least 2 characters.");
      return;
    }

    if (!productForm.categoryId) {
      setProductFormError("Please select a category.");
      return;
    }

    const pricePaise = parseInrToPaise(productForm.priceInr);
    if (pricePaise === null) {
      setProductFormError(
        "Enter a valid non-negative price in ₹ (up to 2 decimal places)."
      );
      return;
    }

    const payload = {
      name: trimmedName,
      categoryId: productForm.categoryId,
      pricePaise,
      description: productForm.description.trim() || undefined,
      imageUrl: productForm.imageUrl.trim() || undefined,
      isAvailable: productForm.isAvailable,
    };

    setIsSavingProduct(true);
    try {
      if (editingProduct) {
        await productsApi.update(editingProduct.id, payload);
        showSuccess(`Updated "${trimmedName}".`);
      } else {
        await productsApi.create(payload);
        showSuccess(`Created "${trimmedName}".`);
      }
      setIsProductModalOpen(false);
      setEditingProduct(null);
      await loadProducts();
    } catch (err) {
      setProductFormError(
        getErrorMessage(err, "Unable to save product. Please try again.")
      );
    } finally {
      setIsSavingProduct(false);
    }
  }

  async function handleToggleProductAvailability(product: Product) {
    setBusyProductId(product.id);
    setErrorBanner(null);
    try {
      await productsApi.update(product.id, {
        isAvailable: !product.isAvailable,
      });
      showSuccess(
        `"${product.name}" marked as ${
          !product.isAvailable ? "available" : "unavailable"
        }.`
      );
      await loadProducts();
    } catch (err) {
      setErrorBanner(
        getErrorMessage(err, "Failed to update product availability.")
      );
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleArchiveProduct(product: Product) {
    setBusyProductId(product.id);
    setErrorBanner(null);
    try {
      await productsApi.archive(product.id);
      setConfirmArchiveId(null);
      showSuccess(`Archived "${product.name}".`);
      await loadProducts();
    } catch (err) {
      setErrorBanner(getErrorMessage(err, "Failed to archive product."));
    } finally {
      setBusyProductId(null);
    }
  }

  // Category handlers
  async function handleCreateCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorBanner(null);

    const trimmedName = newCategoryName.trim();
    if (trimmedName.length < 2) {
      setErrorBanner("Category name must be at least 2 characters.");
      return;
    }

    const parsedSortOrder = Number(newCategorySortOrder);
    if (!Number.isInteger(parsedSortOrder) || parsedSortOrder < 0) {
      setErrorBanner("Sort order must be a non-negative integer.");
      return;
    }

    setIsCreatingCategory(true);
    try {
      await categoriesApi.create({
        name: trimmedName,
        sortOrder: parsedSortOrder,
        isActive: newCategoryActive,
      });
      setNewCategoryName("");
      setNewCategorySortOrder("0");
      setNewCategoryActive(true);
      showSuccess(`Created category "${trimmedName}".`);
      await loadCategories();
    } catch (err) {
      setErrorBanner(getErrorMessage(err, "Failed to create category."));
    } finally {
      setIsCreatingCategory(false);
    }
  }

  function startEditCategory(category: Category) {
    setEditingCategoryId(category.id);
    setEditCategoryName(category.name);
    setEditCategorySortOrder(String(category.sortOrder));
  }

  function cancelEditCategory() {
    setEditingCategoryId(null);
    setEditCategoryName("");
    setEditCategorySortOrder("0");
  }

  async function handleSaveCategoryEdit(category: Category) {
    const trimmedName = editCategoryName.trim();
    if (trimmedName.length < 2) {
      setErrorBanner("Category name must be at least 2 characters.");
      return;
    }

    const parsedSortOrder = Number(editCategorySortOrder);
    if (!Number.isInteger(parsedSortOrder) || parsedSortOrder < 0) {
      setErrorBanner("Sort order must be a non-negative integer.");
      return;
    }

    setBusyCategoryId(category.id);
    setErrorBanner(null);
    try {
      await categoriesApi.update(category.id, {
        name: trimmedName,
        sortOrder: parsedSortOrder,
      });
      cancelEditCategory();
      showSuccess(`Updated category "${trimmedName}".`);
      await loadCategories();
    } catch (err) {
      setErrorBanner(getErrorMessage(err, "Failed to update category."));
    } finally {
      setBusyCategoryId(null);
    }
  }

  async function handleToggleCategoryActive(category: Category) {
    setBusyCategoryId(category.id);
    setErrorBanner(null);
    try {
      await categoriesApi.update(category.id, {
        isActive: !category.isActive,
      });
      showSuccess(
        `Category "${category.name}" ${
          !category.isActive ? "activated" : "deactivated"
        }.`
      );
      await loadCategories();
    } catch (err) {
      setErrorBanner(getErrorMessage(err, "Failed to update category status."));
    } finally {
      setBusyCategoryId(null);
    }
  }

  return (
    <AppShell
      title="Menu Management"
      subtitle="Manage categories, dishes, pricing (₹), and availability"
      allowedRoles={MANAGEMENT_ROLES}
    >
      <div className="space-y-6">
        {/* Feedback Banners */}
        {errorBanner ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-medium underline underline-offset-2 hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {successBanner ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
            <span>{successBanner}</span>
            <button
              type="button"
              onClick={() => setSuccessBanner(null)}
              className="text-xs font-medium underline underline-offset-2 hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* Tabs & Summary Row */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shadow-sm w-fit">
            <button
              type="button"
              onClick={() => setActiveTab("products")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                activeTab === "products"
                  ? "bg-amber-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              Products ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("categories")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                activeTab === "categories"
                  ? "bg-amber-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              Categories ({sortedCategories.length})
            </button>
          </div>

          {activeTab === "products" ? (
            <button
              type="button"
              onClick={openCreateProductModal}
              disabled={sortedCategories.length === 0}
              title={
                sortedCategories.length === 0
                  ? "Create at least one category first"
                  : undefined
              }
              className="inline-flex items-center justify-center rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-amber-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              + Add Product
            </button>
          ) : null}
        </div>

        {/* PRODUCTS TAB */}
        {activeTab === "products" ? (
          <section className="space-y-4">
            {/* Filters */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="menu-search"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Search products
                  </label>
                  <input
                    id="menu-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by dish name..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="menu-category-filter"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="menu-category-filter"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  >
                    <option value="">All categories</option>
                    {sortedCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="menu-availability-filter"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Availability
                  </label>
                  <select
                    id="menu-availability-filter"
                    value={availabilityFilter}
                    onChange={(e) =>
                      setAvailabilityFilter(e.target.value as AvailabilityFilter)
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  >
                    <option value="all">All statuses</option>
                    <option value="available">Available only</option>
                    <option value="unavailable">Unavailable only</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Products Table */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
              {isLoadingProducts ? (
                <div className="flex items-center justify-center py-14 text-sm text-slate-500 dark:text-slate-400 gap-3">
                  <div className="h-5 w-5 rounded-full border-2 border-amber-500/30 border-t-amber-600 animate-spin" />
                  Loading products...
                </div>
              ) : products.length === 0 ? (
                <div className="py-14 px-6 text-center">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    No products found
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {sortedCategories.length === 0
                      ? "Start by creating a category in the Categories tab."
                      : "Try adjusting your filters or add a new menu item."}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-950/60 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3">Product</th>
                        <th className="px-5 py-3">Category</th>
                        <th className="px-5 py-3">Price</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {products.map((product) => {
                        const isBusy = busyProductId === product.id;
                        const categoryLabel =
                          product.categoryName ||
                          categoryMap.get(product.categoryId) ||
                          "Uncategorized";

                        return (
                          <tr
                            key={product.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="px-5 py-4 align-middle">
                              <div className="flex items-center gap-3">
                                {product.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={product.imageUrl}
                                    alt={product.name}
                                    className="h-10 w-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                  />
                                ) : (
                                  <div className="h-10 w-10 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/50 flex items-center justify-center text-xs font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                                    {product.name.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {product.name}
                                  </p>
                                  {product.description ? (
                                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                                      {product.description}
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                            <td className="px-5 py-4 align-middle text-slate-700 dark:text-slate-300">
                              {categoryLabel}
                            </td>
                            <td className="px-5 py-4 align-middle font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {formatPaiseToInr(product.pricePaise)}
                            </td>
                            <td className="px-5 py-4 align-middle whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                                  product.isAvailable
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                                    : "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    product.isAvailable
                                      ? "bg-emerald-500"
                                      : "bg-slate-400"
                                  }`}
                                />
                                {product.isAvailable ? "Available" : "Unavailable"}
                              </span>
                            </td>
                            <td className="px-5 py-4 align-middle text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditProductModal(product)}
                                  disabled={isBusy}
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleProductAvailability(product)
                                  }
                                  disabled={isBusy}
                                  className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/40 px-2.5 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70 disabled:opacity-50"
                                >
                                  {product.isAvailable
                                    ? "Mark Unavailable"
                                    : "Mark Available"}
                                </button>
                                {confirmArchiveId === product.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleArchiveProduct(product)
                                      }
                                      disabled={isBusy}
                                      className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmArchiveId(null)}
                                      disabled={isBusy}
                                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmArchiveId(product.id)}
                                    disabled={isBusy}
                                    className="rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                                  >
                                    Archive
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        ) : null}

        {/* CATEGORIES TAB */}
        {activeTab === "categories" ? (
          <section className="space-y-4">
            {/* Create Category Form */}
            <form
              onSubmit={(e) => void handleCreateCategory(e)}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm"
            >
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Create Category
              </h2>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <label
                    htmlFor="new-category-name"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Category Name
                  </label>
                  <input
                    id="new-category-name"
                    type="text"
                    required
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="e.g. Starters, Main Course, Beverages"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="new-category-sort"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Sort Order
                  </label>
                  <input
                    id="new-category-sort"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={newCategorySortOrder}
                    onChange={(e) => setNewCategorySortOrder(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
                <div className="sm:col-span-2 flex items-center h-10">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCategoryActive}
                      onChange={(e) => setNewCategoryActive(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    Active
                  </label>
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={isCreatingCategory}
                    className="w-full rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 transition-colors disabled:opacity-60"
                  >
                    {isCreatingCategory ? "Creating..." : "Create Category"}
                  </button>
                </div>
              </div>
            </form>

            {/* Categories List */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
              {isLoadingCategories ? (
                <div className="flex items-center justify-center py-14 text-sm text-slate-500 dark:text-slate-400 gap-3">
                  <div className="h-5 w-5 rounded-full border-2 border-amber-500/30 border-t-amber-600 animate-spin" />
                  Loading categories...
                </div>
              ) : sortedCategories.length === 0 ? (
                <div className="py-14 px-6 text-center">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    No categories yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Create your first menu category above.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    <thead className="bg-slate-50 dark:bg-slate-950/60 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3">Sort</th>
                        <th className="px-5 py-3">Name</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {sortedCategories.map((category) => {
                        const isEditing = editingCategoryId === category.id;
                        const isBusy = busyCategoryId === category.id;

                        return (
                          <tr
                            key={category.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="px-5 py-3.5 align-middle w-28">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  value={editCategorySortOrder}
                                  onChange={(e) =>
                                    setEditCategorySortOrder(e.target.value)
                                  }
                                  className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                />
                              ) : (
                                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                                  #{category.sortOrder}
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 align-middle">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editCategoryName}
                                  onChange={(e) =>
                                    setEditCategoryName(e.target.value)
                                  }
                                  className="w-full max-w-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                />
                              ) : (
                                <span className="font-medium text-slate-900 dark:text-slate-100">
                                  {category.name}
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 align-middle">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                                  category.isActive
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                                    : "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    category.isActive
                                      ? "bg-emerald-500"
                                      : "bg-slate-400"
                                  }`}
                                />
                                {category.isActive ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 align-middle text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleSaveCategoryEdit(category)
                                      }
                                      disabled={isBusy}
                                      className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={cancelEditCategory}
                                      disabled={isBusy}
                                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => startEditCategory(category)}
                                      disabled={isBusy}
                                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleToggleCategoryActive(category)
                                      }
                                      disabled={isBusy}
                                      className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/40 px-2.5 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70 disabled:opacity-50"
                                    >
                                      {category.isActive ? "Deactivate" : "Activate"}
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        ) : null}
      </div>

      {/* Create / Edit Product Modal */}
      {isProductModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
              <h2
                id="product-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingProduct ? "Edit Product" : "Add New Product"}
              </h2>
              <button
                type="button"
                onClick={closeProductModal}
                disabled={isSavingProduct}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close modal"
              >
                <svg
                  aria-hidden="true"
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <form
              onSubmit={(e) => void handleProductSubmit(e)}
              className="p-6 space-y-4"
            >
              {productFormError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                  {productFormError}
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="product-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Product Name *
                </label>
                <input
                  id="product-name"
                  type="text"
                  required
                  value={productForm.name}
                  onChange={(e) =>
                    setProductForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="e.g. Paneer Butter Masala"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="product-category"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Category *
                  </label>
                  <select
                    id="product-category"
                    required
                    value={productForm.categoryId}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        categoryId: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  >
                    <option value="">Select category</option>
                    {sortedCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="product-price"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Price (₹) *
                  </label>
                  <input
                    id="product-price"
                    type="text"
                    inputMode="decimal"
                    required
                    value={productForm.priceInr}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        priceInr: e.target.value,
                      }))
                    }
                    placeholder="199.00"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="product-description"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Description
                </label>
                <textarea
                  id="product-description"
                  rows={2}
                  value={productForm.description}
                  onChange={(e) =>
                    setProductForm((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="Optional short description for staff"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="product-image"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Image URL (optional)
                </label>
                <input
                  id="product-image"
                  type="url"
                  value={productForm.imageUrl}
                  onChange={(e) =>
                    setProductForm((prev) => ({
                      ...prev,
                      imageUrl: e.target.value,
                    }))
                  }
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={productForm.isAvailable}
                  onChange={(e) =>
                    setProductForm((prev) => ({
                      ...prev,
                      isAvailable: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                Available for ordering
              </label>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={closeProductModal}
                  disabled={isSavingProduct}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 transition-colors disabled:opacity-60"
                >
                  {isSavingProduct
                    ? "Saving..."
                    : editingProduct
                      ? "Save Changes"
                      : "Create Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
