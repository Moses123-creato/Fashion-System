<script setup lang="ts">
interface Props {
  productId: string;
  productName: string;
}

const props = defineProps<Props>();

// Lets the page refresh its list once files have landed.
const emit = defineEmits<{ complete: [] }>();

interface Queued {
  file: File;
  /** The bytes that actually get sent — compressed when possible. */
  outFile: File;
  originalSize: number;
  progress: number;
  state: 'pending' | 'compressing' | 'uploading' | 'done' | 'error';
  message?: string;
  savedBytes?: number;
  dimensions?: string;
}

function isVideoType(type: string) {
  return type === 'video/mp4' || type === 'video/webm';
}

/** Images are compressed first, so the guard applies to the compressed size. */
const MAX_COMPRESSED_BYTES = 2_000_000;
/** Video cannot be usefully compressed in a browser, so its limit stays small. */
const MAX_VIDEO_BYTES = 4_000_000;

const ACCEPTED = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
];

const queue = ref<Queued[]>([]);
const visibility = ref<'public' | 'private'>('public');
const isDragging = ref(false);
const inputRef = ref<HTMLInputElement | null>(null);

// Guard against the browser firing both `drop` and `click` on some drops.
let dragDepth = 0;

function onDragEnter() {
  dragDepth += 1;
  isDragging.value = true;
}

function onDragLeave() {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) isDragging.value = false;
}

function openPicker() {
  inputRef.value?.click();
}

function addFiles(list: FileList | File[] | null) {
  if (!list) return;

  for (const file of Array.from(list)) {
    const type = (file.type || '').toLowerCase();

    if (!ACCEPTED.includes(type)) {
      queue.value.push({
        file,
        outFile: file,
        originalSize: file.size,
        progress: 0,
        state: 'error',
        message: file.type
          ? `Unsupported format (${file.type})`
          : 'This file type is not supported',
      });
      continue;
    }

    // Video has no compression path, so it must fit as-is.
    if (isVideoType(type) && file.size > MAX_VIDEO_BYTES) {
      queue.value.push({
        file,
        outFile: file,
        originalSize: file.size,
        progress: 0,
        state: 'error',
        message: `Video too large — ${formatBytes(file.size)} (max ${formatBytes(MAX_VIDEO_BYTES)})`,
      });
      continue;
    }

    queue.value.push({
      file,
      outFile: file,
      originalSize: file.size,
      progress: 0,
      state: 'pending',
    });
  }
}

function onDrop(event: DragEvent) {
  dragDepth = 0;
  isDragging.value = false;
  addFiles(event.dataTransfer?.files ?? null);
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement;
  addFiles(input.files);
  // Reset so re-picking the same file still fires `change`.
  input.value = '';
}

function removeAt(index: number) {
  queue.value.splice(index, 1);
}

/**
 * XMLHttpRequest rather than fetch: fetch gives no upload-progress events, and
 * a progress bar is the difference between "is it stuck?" and confidence.
 */
async function prepare(entry: Queued) {
  const type = (entry.file.type || '').toLowerCase();

  // Videos are not compressed — see useImageCompress for why.
  if (isVideoType(type)) return;

  entry.state = 'compressing';
  const result = await compressImage(entry.file);

  entry.outFile = result.file;
  entry.savedBytes = result.originalSize - result.compressedSize;
  if (result.width && result.height) {
    entry.dimensions = `${result.width}×${result.height}`;
  }

  // A compressed image still over the limit is rejected here rather than after
  // a slow upload round-trip.
  if (entry.outFile.size > MAX_COMPRESSED_BYTES) {
    entry.state = 'error';
    entry.message = `Still too large after compressing (${formatBytes(entry.outFile.size)})`;
  } else {
    entry.state = 'pending';
  }
}

function uploadOne(entry: Queued) {
  return new Promise<void>((resolve) => {
    const form = new FormData();
    form.append('productId', props.productId);
    form.append('visibility', visibility.value);
    form.append('files', entry.outFile);

    const xhr = new XMLHttpRequest();
    entry.state = 'uploading';
    entry.progress = 0;

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        entry.progress = Math.round((e.loaded / e.total) * 100);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        entry.progress = 100;
        entry.state = 'done';
      } else {
        let message = 'Upload failed';
        try {
          const body = JSON.parse(xhr.responseText);
          message = body?.message || message;
        } catch {
          /* keep default */
        }
        entry.state = 'error';
        entry.message = message;
      }
      resolve();
    };

    xhr.onerror = () => {
      entry.state = 'error';
      entry.message = 'Network error — check your connection';
      resolve();
    };

    xhr.open('POST', '/api/media/upload');
    xhr.send(form);
  });
}

const isUploading = computed(() =>
  queue.value.some((q) => q.state === 'uploading')
);

const doneCount = computed(
  () => queue.value.filter((q) => q.state === 'done').length
);

const errorCount = computed(
  () => queue.value.filter((q) => q.state === 'error').length
);

async function uploadAll() {
  const pending = queue.value
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => q.state === 'pending');

  // Sequential on purpose: parallel requests fight over the shared position
  // cursor and the demo only ever has a few files.
  for (const { q } of pending) {
    await prepare(q);
    if (q.state === 'error') continue;
    await uploadOne(q);
  }

  // Only claim success when every queued file actually landed — a silent
  // partial success would show "done" while files are missing.
  const allGood = queue.value.every((q) => q.state === 'done');
  if (allGood && queue.value.length > 0) {
    emit('complete');
  }
}

function clearFinished() {
  queue.value = queue.value.filter((q) => q.state !== 'done');
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}
</script>

<template>
  <div class="space-y-4">
    <!-- Visibility choice -->
    <div>
      <label class="mb-1.5 block text-sm font-medium text-gray-700">
        These files will be visible to
      </label>
      <div class="flex gap-2">
        <button
          type="button"
          class="flex-1 rounded-md border px-3 py-2 text-left text-sm transition-colors"
          :class="
            visibility === 'public'
              ? 'border-primary-600 bg-primary-950'
              : 'border-gray-300 hover:bg-gray-100'
          "
          @click="visibility = 'public'"
        >
          <span
            class="block font-medium"
            :class="visibility === 'public' ? 'text-primary-400' : 'text-gray-700'"
          >
            Storefront
          </span>
          <span class="mt-0.5 block text-xs text-gray-500">
            Customers will see these
          </span>
        </button>

        <button
          type="button"
          class="flex-1 rounded-md border px-3 py-2 text-left text-sm transition-colors"
          :class="
            visibility === 'private'
              ? 'border-primary-600 bg-primary-950'
              : 'border-gray-300 hover:bg-gray-100'
          "
          @click="visibility = 'private'"
        >
          <span
            class="block font-medium"
            :class="visibility === 'private' ? 'text-primary-400' : 'text-gray-700'"
          >
            Internal
          </span>
          <span class="mt-0.5 block text-xs text-gray-500">
            Staff only — never published
          </span>
        </button>
      </div>
    </div>

    <!-- Drop zone -->
    <div
      class="flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors"
      :class="
        isDragging
          ? 'border-primary-600 bg-primary-950'
          : 'border-gray-300 hover:border-gray-400'
      "
      @dragenter.prevent="onDragEnter"
      @dragover.prevent
      @dragleave.prevent="onDragLeave"
      @drop.prevent="onDrop"
    >
      <span
        class="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100"
        :class="isDragging ? 'text-primary-400' : 'text-gray-500'"
      >
        <Icon name="lucide:upload" class="h-5 w-5" />
      </span>

      <p class="mt-3 text-sm font-medium text-gray-900">
        Drop {{ productName }} photos here
      </p>
      <p class="mt-1 text-xs text-gray-500">
        JPG, PNG, WebP or GIF · photos are made smaller automatically
      </p>

      <UiButton class="mt-4" variant="secondary" size="sm" @click="openPicker">
        Choose files
      </UiButton>

      <input
        ref="inputRef"
        type="file"
        multiple
        accept="image/*,video/mp4,video/webm"
        class="hidden"
        @change="onPick"
      />
    </div>

    <!-- Queue -->
    <div v-if="queue.length" class="space-y-2">
      <div class="flex items-center justify-between">
        <p class="text-xs font-medium text-gray-500">
          {{ queue.length }}
          {{ queue.length === 1 ? 'file' : 'files' }} ready
          <template v-if="doneCount"> · {{ doneCount }} uploaded</template>
          <template v-if="errorCount"> · {{ errorCount }} failed</template>
        </p>
        <button
          v-if="doneCount"
          type="button"
          class="text-xs text-gray-500 hover:text-gray-700"
          @click="clearFinished"
        >
          Clear finished
        </button>
      </div>

      <ul class="space-y-2">
        <li
          v-for="(entry, index) in queue"
          :key="`${entry.file.name}-${index}`"
          class="rounded-md border border-gray-200 bg-surface px-3 py-2"
        >
          <div class="flex items-center justify-between gap-3">
            <p class="min-w-0 flex-1 truncate text-sm text-gray-700">
              {{ entry.file.name }}
              <span class="ml-1 text-xs text-gray-500">
                {{ formatBytes(entry.savedBytes ? entry.originalSize - entry.savedBytes : entry.originalSize) }}
              </span>
              <span
                v-if="entry.savedBytes && entry.savedBytes > 0"
                class="ml-1 text-xs font-medium text-success"
                :title="`Compressed from ${formatBytes(entry.originalSize)}`"
              >
                ↓ {{ Math.round((entry.savedBytes / entry.originalSize) * 100) }}%
              </span>
              <span v-if="entry.dimensions" class="ml-1 text-xs text-gray-500">
                {{ entry.dimensions }}
              </span>
            </p>

            <span
              class="shrink-0 text-xs"
              :class="{
                'text-success': entry.state === 'done',
                'text-destructive': entry.state === 'error',
                'text-gray-500':
                  entry.state === 'pending' ||
                  entry.state === 'uploading' ||
                  entry.state === 'compressing',
              }"
            >
              <template v-if="entry.state === 'done'">Uploaded</template>
              <template v-else-if="entry.state === 'error'">Failed</template>
              <template v-else-if="entry.state === 'compressing'">
                Compressing…
              </template>
              <template v-else-if="entry.state === 'uploading'">
                {{ entry.progress }}%
              </template>
              <template v-else-if="entry.savedBytes && entry.savedBytes > 0">
                {{ formatBytes(entry.originalSize) }} → {{ formatBytes(entry.savedBytes ? entry.originalSize - entry.savedBytes : entry.originalSize) }}
              </template>
              <template v-else>Waiting</template>
            </span>

            <button
              v-if="entry.state === 'pending' || entry.state === 'error'"
              type="button"
              title="Remove"
              class="shrink-0 rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              @click="removeAt(index)"
            >
              <Icon name="lucide:x" class="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            v-if="entry.state === 'uploading'"
            class="mt-2 h-1 overflow-hidden rounded-full bg-gray-100"
          >
            <div
              class="h-full rounded-full bg-primary-600 transition-all"
              :style="{ width: `${entry.progress}%` }"
            />
          </div>

          <p v-if="entry.message" class="mt-1 text-xs text-destructive">
            {{ entry.message }}
          </p>
        </li>
      </ul>

      <div class="flex justify-end">
        <UiButton
          :disabled="isUploading || !queue.some((q) => q.state === 'pending')"
          @click="uploadAll"
        >
          <Icon
            :name="isUploading ? 'lucide:loader-circle' : 'lucide:upload'"
            class="mr-1.5 h-4 w-4"
            :class="isUploading ? 'animate-spin' : ''"
          />
          {{
            isUploading
              ? 'Uploading…'
              : `Upload ${queue.filter((q) => q.state === 'pending').length || ''} file${queue.filter((q) => q.state === 'pending').length === 1 ? '' : 's'}`
          }}
        </UiButton>
      </div>
    </div>
  </div>
</template>
