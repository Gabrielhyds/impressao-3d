<script setup lang="ts">
import { pt_br } from '@nuxt/ui/locale';

const {
  public: { businessName },
} = useRuntimeConfig();
useHead({
  titleTemplate: (title) => (title ? `${title} · ${businessName}` : businessName),
});
</script>

<template>
  <UApp :locale="pt_br">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
