<script setup>
import { computed } from 'vue'
import { withBase } from 'vitepress'

const props = defineProps({
  title: { type: String, required: true },
  link: { type: String, required: true },
  cover: { type: String, default: '' },
  tagline: { type: String, default: '' },
  tags: { type: Array, default: () => [] },
  repo: { type: String, default: '' }
})

const href = computed(() => withBase(props.link))
const coverSrc = computed(() => (props.cover ? withBase(props.cover) : ''))
</script>

<template>
  <div class="project-card">
    <a :href="href" class="cover" :class="{ empty: !coverSrc }">
      <img v-if="coverSrc" :src="coverSrc" :alt="title" loading="lazy" />
      <span v-else>{{ title }}</span>
    </a>
    <div class="body">
      <h3><a :href="href">{{ title }}</a></h3>
      <p v-if="tagline" class="tagline">{{ tagline }}</p>
      <ul v-if="tags.length" class="tags">
        <li v-for="t in tags" :key="t">{{ t }}</li>
      </ul>
      <div class="links">
        <a :href="href">查看项目 →</a>
        <a v-if="repo" :href="repo" target="_blank" rel="noreferrer">GitHub ↗</a>
      </div>
    </div>
  </div>
</template>

<style scoped>
.project-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  overflow: hidden;
  background: var(--vp-c-bg-soft);
  transition: border-color 0.25s, transform 0.25s;
}
.project-card:hover {
  border-color: var(--vp-c-brand-1);
  transform: translateY(-2px);
}
.cover {
  display: block;
  aspect-ratio: 16 / 9;
  background: linear-gradient(135deg, #1b1f27, #2c3340);
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.cover.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2rem;
  font-weight: 700;
  color: var(--vp-c-text-2);
  text-decoration: none;
}
.body {
  padding: 16px 20px 20px;
}
.body h3 {
  margin: 0 0 6px;
  font-size: 1.25rem;
}
.body h3 a {
  color: var(--vp-c-text-1);
  text-decoration: none;
}
.tagline {
  margin: 0 0 12px;
  color: var(--vp-c-text-2);
  font-size: 0.92rem;
  line-height: 1.6;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 14px;
  padding: 0;
  list-style: none;
}
.tags li {
  margin: 0;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.78rem;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}
.links {
  display: flex;
  gap: 16px;
  font-size: 0.9rem;
  font-weight: 500;
}
</style>
