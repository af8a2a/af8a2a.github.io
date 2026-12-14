<script setup>
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'

// All home page content comes from the `portfolio:` frontmatter in content/index.md.
const { frontmatter } = useData()
const p = computed(() => frontmatter.value.portfolio || {})
const hero = computed(() => p.value.hero || {})
const reel = computed(() => hero.value.showreel || {})

const isExternal = (url) => /^(https?:)?\/\//.test(url)
const href = (url) => (url && !isExternal(url) ? withBase(url) : url)
const target = (url) => (isExternal(url) ? '_blank' : undefined)
</script>

<template>
  <div class="portfolio">
    <!-- Hero -->
    <section class="hero panel">
      <p v-if="hero.eyebrow" class="eyebrow">{{ hero.eyebrow }}</p>
      <h1 class="headline">{{ hero.title }}</h1>
      <p v-if="hero.tags?.length" class="tags">
        <template v-for="(t, i) in hero.tags" :key="t">
          <span v-if="i" class="dot">·</span>{{ t }}
        </template>
      </p>

      <div class="showreel" :class="{ playable: reel.video || reel.embed }">
        <iframe
          v-if="reel.embed"
          :src="reel.embed"
          allowfullscreen
          frameborder="0"
          scrolling="no"
        />
        <video
          v-else-if="reel.video"
          :src="href(reel.video)"
          :poster="href(reel.poster)"
          controls
          playsinline
          preload="metadata"
        />
        <template v-else>
          <img v-if="reel.poster" :src="href(reel.poster)" alt="" class="poster" />
          <div class="reel-label">
            <span class="play" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" /></svg>
            </span>
            <span>{{ reel.label || 'Showreel' }}</span>
          </div>
        </template>
      </div>
    </section>

    <!-- Featured projects -->
    <section v-if="p.projects?.length">
      <h2 class="section-title">{{ p.projectsTitle || 'Featured Projects' }}</h2>
      <div class="projects">
        <a v-for="proj in p.projects" :key="proj.title" :href="href(proj.link)" class="project panel">
          <div class="cover">
            <img v-if="proj.cover" :src="href(proj.cover)" :alt="proj.title" loading="lazy" />
            <!-- Fallback illustration until a real screenshot is available -->
            <svg v-else viewBox="0 0 400 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
              <rect width="400" height="180" fill="#5a6a7c" />
              <circle cx="290" cy="45" r="26" fill="#e3cc9a" />
              <path d="M0 110 L70 55 L140 95 L215 35 L300 90 L400 60 V180 H0Z" fill="#3e5054" />
              <path d="M0 135 L90 95 L180 125 L280 90 L400 115 V180 H0Z" fill="#2e4144" />
              <path d="M0 150 Q100 125 200 140 T400 140 V180 H0Z" fill="#567f86" />
              <path d="M0 162 Q100 140 200 156 T400 152" stroke="#c9d6dc" stroke-width="2" fill="none" />
            </svg>
          </div>
          <h3>{{ proj.title }}</h3>
          <p>{{ proj.subtitle }}</p>
        </a>
      </div>
    </section>

    <!-- Case studies -->
    <section v-if="p.caseStudies?.length">
      <h2 class="section-title">{{ p.caseStudiesTitle || 'Selected Technical Case Studies' }}</h2>
      <div class="cases">
        <component
          :is="c.link ? 'a' : 'div'"
          v-for="c in p.caseStudies"
          :key="c.title"
          :href="href(c.link)"
          :target="target(c.link)"
          class="case panel"
          :class="{ disabled: !c.link }"
        >
          <span class="case-title">{{ c.title }}</span>
          <span class="case-meta">{{ c.link ? c.project : (c.project || 'Coming soon') }}</span>
        </component>
      </div>
    </section>

    <!-- Footer links -->
    <nav v-if="p.links?.length" class="links">
      <span v-for="(l, i) in p.links" :key="l.text" class="link-item">
        <span v-if="i" class="dot">·</span>
        <a :href="href(l.link)" :target="target(l.link)" :rel="target(l.link) ? 'noreferrer' : undefined">{{ l.text }}</a>
      </span>
    </nav>
  </div>
</template>

<style scoped>
.portfolio {
  --pf-panel: #eef1f5;
  --pf-panel-2: #e4e8ee;
  --pf-border: rgba(60, 70, 90, 0.18);
  /* Same width/padding as the VitePress navbar so edges line up. */
  max-width: 1440px;
  margin: 0 auto;
  padding: 24px 32px 48px;
}
.dark .portfolio {
  --pf-panel: #1f2735;
  --pf-panel-2: #262d38;
  --pf-border: rgba(160, 175, 200, 0.22);
}

.panel {
  border-radius: 10px;
  background: var(--pf-panel-2);
}

/* Hero */
.hero {
  padding: 28px 28px 24px;
  background: var(--pf-panel);
}
.eyebrow {
  margin: 0 0 10px;
  font-size: 0.95rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--vp-c-text-2);
}
.headline {
  margin: 0 0 10px;
  font-size: clamp(1.8rem, 4vw, 2.6rem);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.01em;
  color: var(--vp-c-text-1);
}
.tags {
  margin: 0 0 22px;
  color: var(--vp-c-text-2);
}
.dot {
  margin: 0 0.5em;
  opacity: 0.7;
}

.showreel {
  position: relative;
  aspect-ratio: 4 / 1;
  border: 1px solid var(--pf-border);
  border-radius: 8px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.12);
}
.showreel.playable {
  aspect-ratio: 16 / 9;
  border: none;
}
.showreel iframe,
.showreel video,
.showreel .poster {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.showreel .poster {
  object-position: center top;
  filter: brightness(0.6) saturate(0.9);
}
/* Label sits in the bottom-left corner so it doesn't cover the subject. */
.reel-label {
  position: absolute;
  left: 16px;
  bottom: 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 14px 6px 6px;
  border-radius: 999px;
  background: rgba(15, 17, 21, 0.65);
  backdrop-filter: blur(6px);
  color: #e6ebf2;
  font-size: 0.95rem;
}
.play {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: #d5dde8;
}
.play svg {
  width: 16px;
  height: 16px;
  margin-left: 2px;
  fill: #1f2735;
}

/* Sections */
section + section {
  margin-top: 8px;
}
.section-title {
  margin: 28px 0 14px;
  font-size: 1.35rem;
  font-weight: 500;
  color: var(--vp-c-text-1);
  border: none;
  padding: 0;
}

/* Projects */
.projects {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.project {
  display: block;
  padding: 10px 10px 18px;
  color: inherit;
  text-decoration: none;
  transition: transform 0.2s, box-shadow 0.2s;
}
.project:hover {
  transform: translateY(-2px);
  box-shadow: 0 0 0 1px var(--vp-c-brand-1);
}
.cover {
  aspect-ratio: 9 / 4;
  border-radius: 6px;
  overflow: hidden;
  background: #151a22;
}
.cover img,
.cover svg {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.project h3 {
  margin: 16px 0 6px;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--vp-c-text-1);
}
.project p {
  margin: 0;
  color: var(--vp-c-text-2);
}

/* Case studies */
.cases {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.case {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  min-height: 66px;
  padding: 12px 14px;
  color: var(--vp-c-text-1);
  text-decoration: none;
  transition: background 0.2s, box-shadow 0.2s;
}
a.case:hover {
  box-shadow: 0 0 0 1px var(--vp-c-brand-1);
}
.case-title {
  font-size: 0.95rem;
  font-weight: 500;
}
.case-meta {
  font-size: 0.78rem;
  color: var(--vp-c-text-3);
}
.case.disabled {
  opacity: 0.6;
}

/* Footer links */
.links {
  margin-top: 28px;
  padding-top: 22px;
  border-top: 1px solid var(--pf-border);
  font-size: 1.05rem;
  color: var(--vp-c-text-2);
}
.link-item {
  white-space: nowrap;
}
.links a {
  display: inline-block;
  white-space: nowrap;
  color: var(--vp-c-text-1);
  text-decoration: none;
}
.links a:hover {
  color: var(--vp-c-brand-1);
}

@media (max-width: 959px) {
  .portfolio {
    padding: 16px 24px 40px;
  }
}
@media (max-width: 480px) {
  .cases {
    grid-template-columns: 1fr !important;
  }
}
@media (max-width: 768px) {
  .hero {
    padding: 20px;
  }
  .projects {
    grid-template-columns: 1fr;
  }
  .cases {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .showreel:not(.playable) {
    aspect-ratio: 2 / 1;
  }
}
</style>
