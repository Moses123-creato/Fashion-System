<script setup lang="ts">
import type { ProductMedia } from '~~/server/database/schema';

interface MediaGroup {
  productId: string;
  productName: string;
  productType: string | null;
  sku: string;
  items: ProductMedia[];
}

interface MediaResponse {
  scope: string;
  total: number;
  productCount: number;
  groups: MediaGroup[];
}

type Tab = 'public' | 'private' | 'trash';

const toast = useToast();

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
// 'public'  → customer-facing, may reach the storefront
// 'private' → internal reference only, never published
// 'trash'   → soft-deleted, still fully restorable
//
// There is deliberately no action anywhere on this page that promotes a private
// item to public. Demoting is safe; promoting would defeat the point of the
// internal shelf.
const TABS: { key: Tab; label: string; hint: string }[] = [
  { key: 'public', label: 'Storefront', hint: 'Photos customers can see' },
  { key: 'private', label: 'Internal', hint: 'Staff reference only' },
  { key: 'trash', label: 'Trash', hint: 'Deleted, but restorable' },
];

const activeTab = ref<Tab>('public');
const search = ref('');
const busyId = ref<string | null>(null);

const { data, refresh } = await useFetch<MediaResponse>('/api/media', {
  query: computed(() => ({ scope: activeTab.value })),
  watch: [activeTab],
});

const groups = computed<MediaGroup[]>(() => data.value?.groups ?? []);
const isTrash = computed(() => activeTab.value === 'trash');

// ---------------------------------------------------------------------------
// Filtering
// ---------------------------------------------------------------------------
// Search is client-side: the list is bounded per product and the response is
// already grouped, so a round-trip per keystroke would be wasted work.
const visibleGroups = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return groups.value;
  return groups.value
    .map((g) => ({
      ...g,
      items: g.items.filter((i) =>
        (i.url || i.r2Key || '').toLowerCase().includes(q)
      ),
    }))
    .filter((g) => g.items.length > 0);
});

const isFiltered = computed(() => search.value.trim().length > 0);

// ---------------------------------------------------------------------------
// Empty-library bootstrap
// ---------------------------------------------------------------------------
// Product cards are derived from media, so a brand-new account has none — and
// the "Add" tile that lives on each card would be unreachable. That is a dead
// end: you could never upload a first photo. So when a shelf holds nothing, we
// fall back to listing every product with an Add tile and nothing else.
interface ProductLite {
  id: string;
  name: string;
  sku: string | null;
}

const allProducts = ref<ProductLite[]>([]);
const productsLoaded = ref(false);

const libraryEmpty = computed(
  () => groups.value.length === 0 && !isFiltered.value && !isTrash.value
);

async function loadProducts() {
  if (productsLoaded.value) return;
  try {
    const list = await $fetch<any[]>('/api/products');
    allProducts.value = list.map((p) => ({ id: p.id, name: p.name, sku: p.sku }));
  } catch {
    allProducts.value = [];
  }
  productsLoaded.value = true;
}

// Only fetch the fallback list when it will actually be rendered.
watch(libraryEmpty, (empty) => { if (empty) loadProducts(); }, { immediate: true });

// Products that already hold media in this tab keep their real card.
const seedGroups = computed<MediaGroup[]>(() =>
  allProducts.value
    .filter((p) => !groups.value.some((g) => g.productId === p.id))
    .map((p) => ({
      productId: p.id,
      productName: p.name,
      productType: null,
      sku: p.sku ?? '—',
      items: [],
    }))
);

const shownGroups = computed<MediaGroup[]>(() =>
  libraryEmpty.value ? seedGroups.value : visibleGroups.value
);

// ---------------------------------------------------------------------------
// Upload media
// ---------------------------------------------------------------------------
// Real drag-and-drop upload. Bytes go to `media_blobs` (D1) for now and are
// served back through /api/media/file/:id, so the storefront only ever depends
// on that one URL — swapping the bytes to Cloudflare R2 later changes nothing a
// client can see.
const uploadTarget = ref<{ productId: string; productName: string } | null>(null);

function openUpload(productId: string, productName: string) {
  uploadTarget.value = { productId, productName };
}

function closeUpload() {
  uploadTarget.value = null;
}

// Child uploads finished successfully — pull the new rows in.
async function onUploaded() {
  toast.success('Upload complete', 'Your files are saved and live.');
  await refresh();
}

// ---------------------------------------------------------------------------
// Item actions
// ---------------------------------------------------------------------------
function isVideo(item: ProductMedia) {
  return item.kind === 'video';
}

async function makeMain(group: MediaGroup, item: ProductMedia) {
  busyId.value = item.id;
  try {
    const ordered = group.items.map((i) => i.id);
    const next = [item.id, ...ordered.filter((id) => id !== item.id)];

    await $fetch('/api/media/reorder', {
      method: 'POST',
      body: { productId: group.productId, orderedIds: next },
    });

    toast.success('Set as main', `${item.url?.split('/').pop() || 'File'} is now first.`);
    await refresh();
  } catch (error: any) {
    toast.error('Could not reorder', error?.data?.message || 'Please try again.');
  } finally {
    busyId.value = null;
  }
}

async function makeInternal(item: ProductMedia) {
  busyId.value = item.id;
  try {
    await $fetch(`/api/media/${item.id}`, {
      method: 'PATCH',
      body: { visibility: 'private' },
    });

    toast.success('Moved to Internal', 'It will no longer appear on the storefront.');
    await refresh();
  } catch (error: any) {
    toast.error('Could not move', error?.data?.message || 'Please try again.');
  } finally {
    busyId.value = null;
  }
}

// Delete is always soft. The file itself is never touched, which is what makes
// the Trash tab recoverable.
async function moveToTrash(item: ProductMedia) {
  busyId.value = item.id;
  try {
    await $fetch(`/api/media/${item.id}`, { method: 'DELETE' });

    toast.success(
      'Moved to Trash',
      'Nothing was erased — you can restore it any time.'
    );
    await refresh();
  } catch (error: any) {
    toast.error('Could not delete', error?.data?.message || 'Please try again.');
  } finally {
    busyId.value = null;
  }
}

async function restore(item: ProductMedia) {
  busyId.value = item.id;
  try {
    await $fetch(`/api/media/${item.id}/restore`, { method: 'POST' });

    toast.success('Restored', 'The file is back where it was.');
    await refresh();
  } catch (error: any) {
    toast.error('Could not restore', error?.data?.message || 'Please try again.');
  } finally {
    busyId.value = null;
  }
}

// ---------------------------------------------------------------------------
// Permanent delete
// ---------------------------------------------------------------------------
// Guarded by typing the product name, so a stray click cannot destroy a photo.
const purgeTarget = ref<{ id: string; productName: string } | null>(null);
const purgeConfirm = ref('');
const isPurging = ref(false);

function openPurge(item: ProductMedia, group: MediaGroup) {
  purgeTarget.value = { id: item.id, productName: group.productName };
  purgeConfirm.value = '';
}

function closePurge() {
  purgeTarget.value = null;
  purgeConfirm.value = '';
}

const purgeMatches = computed(
  () =>
    purgeTarget.value !== null &&
    purgeConfirm.value.trim() === purgeTarget.value.productName.trim()
);

async function confirmPurge() {
  const target = purgeTarget.value;
  if (!target || !purgeMatches.value) return;

  isPurging.value = true;
  try {
    await $fetch(`/api/media/${target.id}/purge`, {
      method: 'POST',
      body: { confirm: purgeConfirm.value },
    });

    toast.success('Deleted forever', 'This cannot be undone.');
    closePurge();
    await refresh();
  } catch (error: any) {
    toast.error('Could not delete', error?.data?.message || 'Please try again.');
  } finally {
    isPurging.value = false;
  }
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
function formatSize(bytes: number | null) {
  if (!bytes) return null;
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatAge(date: string | Date | null) {
  if (!date) return null;
  const then = new Date(date).getTime();
  const days = Math.floor((Date.now() - then) / 86_400_000);

  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return `${Math.floor(days / 30)} month${days >= 60 ? 's' : ''} ago`;
}

function fileLabel(item: ProductMedia) {
  if (!item.url) return item.r2Key.split('/').pop() || 'Pending upload';
  try {
    return decodeURIComponent(new URL(item.url).pathname.split('/').pop() || 'File');
  } catch {
    return item.r2Key.split('/').pop() || 'File';
  }
}

</script>

<template>
  <div class="space-y-6">
    <!-- Page header -->
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-gray-900">Media</h1>
        <p class="mt-1 text-sm text-gray-500">
          Photos and video for your products. Deleting never erases a file.
        </p>
      </div>
    </div>

    <!-- Tabs -->
    <div class="border-b border-gray-200">
      <nav class="-mb-px flex gap-1 overflow-x-auto" role="tablist">
        <button
          v-for="tab in TABS"
          :key="tab.key"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.key"
          :title="tab.hint"
          class="whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors"
          :class="
            activeTab === tab.key
              ? 'border-primary-600 text-primary-700'
              : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
          "
          @click="activeTab = tab.key"
        >
          {{ tab.label }}
        </button>
      </nav>
    </div>

    <!-- Search -->
    <div v-if="!isTrash" class="max-w-sm">
      <UiInput
        v-model="search"
        type="search"
        placeholder="Search by file name…"
        aria-label="Search media"
      />
    </div>


    <!-- Empty trash -->
    <UiEmptyState
      v-if="isTrash && groups.length === 0"
      title="Trash is empty"
      description="Deleted photos land here and stay recoverable."
    >
      <template #icon>
        <Icon name="lucide:trash-2" class="h-5 w-5" />
      </template>
    </UiEmptyState>

    <!-- No search matches -->
    <div
      v-else-if="isFiltered && visibleGroups.length === 0"
      class="rounded-lg border border-gray-200 bg-surface px-6 py-12 text-center"
    >
      <p class="text-sm text-gray-500">
        No files match “{{ search }}”.
      </p>
    </div>

    <!-- Product groups -->
    <div v-else class="space-y-4">
      <!-- Shown when a shelf has no files yet, so there is always a way to add
           the first one. -->
      <p
        v-if="libraryEmpty"
        class="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600"
      >
        <template v-if="activeTab === 'private'">
          No internal photos yet. Use these for labels, fabric weave and zip
          details — they will never reach customers.
        </template>
        <template v-else>
          No storefront photos yet. Add the first one from any product below.
        </template>
      </p>

      <article
        v-for="group in shownGroups"
        :key="group.productId"
        class="rounded-lg border border-gray-200 bg-surface"
      >
        <!-- Product header -->
        <header
          class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3"
        >
          <div class="min-w-0">
            <h2 class="truncate text-sm font-semibold text-gray-900">
              {{ group.productName }}
            </h2>
            <p class="truncate font-mono text-xs text-gray-500">
              {{ group.sku }}
              <span class="font-sans">·</span>
              {{ group.items.length }}
              {{ group.items.length === 1 ? 'file' : 'files' }}
            </p>
          </div>

          <UiButton
            v-if="!isTrash"
            size="sm"
            variant="secondary"
            @click="openUpload(group.productId, group.productName)"
          >
            <Icon name="lucide:plus" class="mr-1.5 h-4 w-4" />
            Add
          </UiButton>
        </header>

        <!-- Thumbnails -->
        <div class="flex flex-wrap gap-3 p-4">
          <div
            v-for="item in group.items"
            :key="item.id"
            class="relative w-36 overflow-hidden rounded-md border border-gray-200 bg-gray-50"
            :class="busyId === item.id ? 'opacity-50' : ''"
          >
            <!-- Preview -->
            <div class="relative aspect-square w-full">
              <img
                v-if="item.url && !isVideo(item)"
                :src="item.url"
                :alt="fileLabel(item)"
                loading="lazy"
                class="h-full w-full object-cover"
                @error="($event.target as HTMLImageElement).style.visibility = 'hidden'"
              />
              <div
                v-else-if="item.url && isVideo(item)"
                class="flex h-full w-full items-center justify-center bg-gray-100"
              >
                <Icon name="lucide:play" class="h-7 w-7 text-white/85" />
              </div>
              <div
                v-else
                class="flex h-full w-full flex-col items-center justify-center gap-1 text-gray-400"
              >
                <Icon name="lucide:clock" class="h-5 w-5" />
                <span class="text-[10px]">Pending</span>
              </div>

              <!-- Primary badge -->
              <span
                v-if="group.items[0]?.id === item.id"
                class="absolute left-1 top-1 rounded bg-gray-50/90 px-1.5 py-0.5 text-[10px] font-medium text-gray-900"
              >
                Main
              </span>

              <!-- Spinner while mutating -->
              <div
                v-if="busyId === item.id"
                class="absolute inset-0 flex items-center justify-center bg-surface/60"
              >
                <Icon name="lucide:loader-circle" class="h-5 w-5 animate-spin text-gray-700" />
              </div>
            </div>

            <!-- Meta + actions
                 Actions live inline rather than in an absolute overlay. An
                 overlay sat on top of the filename, and hover-revealed controls
                 are unreachable on touch devices. -->
            <div class="flex items-center justify-between gap-1 border-t border-gray-200 px-1.5 py-1.5">
              <div class="min-w-0 space-y-0.5 pl-0.5">
                <p class="truncate text-[11px] text-gray-600" :title="fileLabel(item)">
                  {{ fileLabel(item) }}
                </p>
                <p v-if="isTrash" class="text-[10px] text-gray-400">
                  Deleted {{ formatAge(item.deletedAt) }}
                </p>
                <p v-else-if="formatSize(item.sizeBytes)" class="text-[10px] text-gray-400">
                  {{ formatSize(item.sizeBytes) }}
                </p>
              </div>

              <div class="flex shrink-0 items-center gap-0.5">
                <template v-if="!isTrash">
                  <button
                    v-if="group.items[0]?.id !== item.id"
                    type="button"
                    title="Set as main photo"
                    class="shrink-0 rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                    @click="makeMain(group, item)"
                  >
                    <Icon name="lucide:star" class="h-3.5 w-3.5" />
                  </button>

                  <!-- Internal items have no promote action, by design. -->
                  <button
                    v-if="item.visibility === 'public'"
                    type="button"
                    title="Move to Internal (stops it being public)"
                    class="shrink-0 rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                    @click="makeInternal(item)"
                  >
                    <Icon name="lucide:eye-off" class="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    title="Move to Trash (recoverable)"
                    class="shrink-0 rounded p-1 text-gray-500 hover:bg-red-50 hover:text-red-600"
                    @click="moveToTrash(item)"
                  >
                    <Icon name="lucide:trash-2" class="h-3.5 w-3.5" />
                  </button>
                </template>

                <template v-else>
                  <button
                    type="button"
                    title="Restore this file"
                    class="shrink-0 rounded p-1 text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                    @click="restore(item)"
                  >
                    <Icon name="lucide:rotate-ccw" class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete forever"
                    class="shrink-0 rounded p-1 text-gray-500 hover:bg-red-50 hover:text-red-600"
                    @click="openPurge(item, group)"
                  >
                    <Icon name="lucide:flame" class="h-3.5 w-3.5" />
                  </button>
                </template>
              </div>
            </div>
          </div>

          <!-- Add tile -->
          <button
            v-if="!isTrash"
            type="button"
            class="flex w-36 flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-gray-300 text-gray-400 transition-colors hover:border-gray-400 hover:text-gray-600"
            :class="group.items[0] ? 'aspect-square' : 'min-h-[7rem]'"
            :aria-label="`Add media to ${group.productName}`"
            @click="openUpload(group.productId, group.productName)"
          >
            <Icon name="lucide:image-plus" class="h-5 w-5" />
            <span class="text-[11px]">Add</span>
          </button>
        </div>
      </article>
    </div>

    <!-- Upload modal -->
    <UiModal
      :open="uploadTarget !== null"
      title="Upload photos"
      description="Drop images straight from your device."
      size="md"
      @update:open="closeUpload"
    >
      <MediaUploader
        v-if="uploadTarget"
        :key="uploadTarget.productId"
        :product-id="uploadTarget.productId"
        :product-name="uploadTarget.productName"
        @complete="onUploaded"
      />

      <template #footer>
        <UiButton variant="ghost" @click="closeUpload">Done</UiButton>
      </template>
    </UiModal>

    <!-- Permanent delete confirm -->
    <UiModal
      :open="purgeTarget !== null"
      title="Delete this file forever?"
      description="This cannot be undone. The file will not be recoverable."
      size="sm"
      @update:open="closePurge"
    >
      <p class="text-sm text-gray-600">
        Type the product name to confirm:
        <span class="font-semibold text-gray-900">{{ purgeTarget?.productName }}</span>
      </p>
      <UiInput
        v-model="purgeConfirm"
        class="mt-2"
        placeholder="Type the product name"
        @keyup.enter="confirmPurge"
      />

      <template #footer>
        <UiButton variant="ghost" @click="closePurge">Keep it</UiButton>
        <UiButton
          variant="destructive"
          :disabled="!purgeMatches || isPurging"
          @click="confirmPurge"
        >
          {{ isPurging ? 'Deleting…' : 'Delete forever' }}
        </UiButton>
      </template>
    </UiModal>
  </div>
</template>