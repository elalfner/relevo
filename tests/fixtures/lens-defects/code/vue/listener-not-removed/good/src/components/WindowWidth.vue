<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const width = ref(window.innerWidth);

function update() {
  width.value = window.innerWidth;
}

onMounted(() => window.addEventListener('resize', update));
onUnmounted(() => window.removeEventListener('resize', update));
</script>
<template>
  <p>{{ t('window.width', { width }) }}</p>
</template>
