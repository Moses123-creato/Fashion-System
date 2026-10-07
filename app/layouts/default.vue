<script setup lang="ts">
const { loggedIn } = useUserSession();
const { railOffsetClass, hydrate } = useSidebar();

// Restore the persisted rail state before first paint of the shell.
onMounted(() => hydrate());
</script>

<template>
  <!-- Main layout when authenticated. The sidebar is fixed on the left, so the
       content column is offset by the rail width (264px expanded / 64px rail). -->
  <div v-if="loggedIn" class="h-screen overflow-hidden bg-background">
    <AppSidebar />

    <div
      class="flex h-screen flex-col overflow-hidden transition-[margin] duration-200 ease-out"
      :class="railOffsetClass"
    >
      <AppHeader />

      <main class="flex-1 overflow-auto">
        <div class="mx-auto w-full max-w-[1400px] px-5 py-6">
          <slot />
        </div>
      </main>
    </div>
  </div>
</template>