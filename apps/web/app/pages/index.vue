<script setup lang="ts">
const {
  public: { businessName },
} = useRuntimeConfig();
useHead({ title: 'Vitrine em breve' });
</script>

<template>
  <main class="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
    <h1 class="text-4xl font-bold">{{ businessName }}</h1>
    <p class="text-lg text-muted">Vitrine em breve</p>
  </main>
</template>
