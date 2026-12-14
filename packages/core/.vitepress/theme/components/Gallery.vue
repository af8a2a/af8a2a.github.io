<script setup>
import { withBase } from 'vitepress'

// items: [{ src: '/images/...', title: '...', desc: '...' }]
defineProps({
  items: { type: Array, required: true },
  columns: { type: Number, default: 2 }
})
</script>

<template>
  <div class="gallery" :style="{ '--cols': columns }">
    <figure v-for="item in items" :key="item.src">
      <a :href="withBase(item.src)" target="_blank" rel="noreferrer">
        <img :src="withBase(item.src)" :alt="item.title || ''" loading="lazy" />
      </a>
      <figcaption v-if="item.title || item.desc">
        <strong v-if="item.title">{{ item.title }}</strong>
        <span v-if="item.desc">{{ item.desc }}</span>
      </figcaption>
    </figure>
  </div>
</template>

<style scoped>
.gallery {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  gap: 16px;
  margin: 20px 0;
}
@media (max-width: 640px) {
  .gallery {
    grid-template-columns: 1fr;
  }
}
figure {
  margin: 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  overflow: hidden;
  background: var(--vp-c-bg-soft);
}
img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
}
figcaption {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 14px;
  font-size: 0.85rem;
  line-height: 1.5;
  color: var(--vp-c-text-2);
}
figcaption strong {
  color: var(--vp-c-text-1);
}
</style>
